# The intelligence encoders run on ONNX, not torch

SPEC-ID: SPEC-ADDON-221
SPEC-ID: SPEC-ADDON-222

Approval:

<!--
Leave the Approval line empty. After a human approves this spec, the approval step
writes `Approval: <commit sha> <name> <date>` here (the name may contain spaces) and
moves the ledger row in docs/specs/INDEX.md to approved. A spec that defines several behaviors gives each its own
SPEC-ID and its own ledger row.
-->

## Summary

The intelligence container is one `uvicorn` process that holds every model. On the
development machine it idles at 1,108 MB, all of it anonymous heap (measured 2026-12-20 with
`/proc/1/smaps_rollup`; the file cache is 18 MB). A fresh process shows where it goes:

| Step (fresh process, RSS) | MB |
|---|---|
| Python start | 9 |
| `import onnxruntime` | 37 |
| `import torch` | 211 |
| `import sentence_transformers` (pulls `transformers`) | 427 |
| load `cl-nagoya/ruri-v3-30m` (190 MB on disk) | 605 |
| load the SigLIP 2 text tower (the CLIP query encoder) | 747, then 1,078 after the first query |

Python never returns an imported `torch` to the OS, and a model loaded through it keeps its
fp32 copy, so the idle-unload settings (`memory.*_idle_unload`) cannot bring the process below
the torch floor. Adding memory is not a fix: that was the owner's decision when SPEC-ADDON-207
moved the scene vectors to int8, because Litloft must run on smaller machines than the one it
was written on.

This change moves the two encoders that every search and every index job uses onto ONNX
Runtime, in two pull requests, each merged on its own:

- **SPEC-ADDON-221, text embedding.** `embed_query`, `embed_passages` and `embed_texts` run an
  ONNX copy of the configured text embedding model, for the five models the allowlist
  `_MODEL_DIMS` in `app/workers/embedder.py` admits (ruri-v3 30m, 130m, 310m;
  granite-embedding 97m, 311m; each a Transformer followed by mean or CLS pooling).
- **SPEC-ADDON-222, SigLIP 2.** `embed_text_clip` and `embed_image` run ONNX copies of the
  text tower and the vision tower, for the four SigLIP 2 ids `_is_siglip_model` accepts. The
  text tower's token table is 750 MB of its 1,077 MB and a query reads a few dozen rows of
  it, so the table stays a memory-mapped array outside the graph.

Each ONNX copy (an "artifact") is built once on the user's machine, in a one-shot child
process started by the server's startup task, from the model files already in the Hugging
Face cache. It is installed only if it reproduces the torch encoder's vectors on a fixed set
of probes (cosine at least 0.99999, a score movement of at most 0.0045). The vectors keep the
same dimension and normalisation, so nothing in the index is rewritten.

**No call ever waits for a build.** A call that finds a ready artifact uses it. A call that
does not, uses the in-process torch code exactly as today. So the first process after the
upgrade behaves as today while the build runs (about 10 seconds a model), switches to ONNX
for the calls after it, and releases the torch model it had loaded. The torch library stays
imported until the process restarts; the next start loads no torch for these encoders. A
model that cannot be converted, fails the probes, or cannot be built on a small machine keeps
running on torch, so the worst case is no change.

**What this does not reach.** BLIP captioning (on by default: `models.blip` is
`Salesforce/blip-image-captioning-base`, and it runs for every new picture and for a video's
first frame), WhisperX alignment and any legacy `open_clip` model still import torch in the
server process when they are first used. A process that has run one of them holds the torch
floor (about 0.4 GB) again. So under the default configuration the saving holds until the
first new picture or video is indexed in that process, and the whole server becomes
torch-free only with a later specification that moves BLIP and the aligner into a separate
process. That one needs its own design: a request protocol, a handle for the decoded
waveform, what each caller gets when the child dies, and how job scopes keep models loaded.

Measured 2026-12-20, fresh process, 2 intra-op threads, ONNX Runtime 1.21.0 with the CPU
memory arena disabled (the arena alone cost 280 MB for the SigLIP text body: 718 MB to 440 MB):

| Encoder | torch (now) | ONNX fp32 | Query time |
|---|---|---|---|
| text, `ruri-v3-30m` | 654 MB | 337 MB | 47 ms to 2 ms |
| SigLIP 2 text tower | 1,078 MB | 440 MB (body 327 MB + mapped table) | 140 ms to 59 ms |
| SigLIP 2 vision tower | not isolated | 354 MB file | 222 to 245 ms per frame |

Building an artifact needs torch, `onnx` and the model in one process. Measured the same day,
one artifact per process, the model files already cached:

| Artifact | Time | Peak RSS |
|---|---|---|
| `ruri-v3-30m` text | 9 s | 1,865 MB |
| SigLIP 2 text | 7 s | 2,706 MB |
| SigLIP 2 vision | 6 s | 2,192 MB |

(All three in one process peaked at 3,679 MB, so each part is built by its own process.) The
three artifacts take 1,572 MB on disk. The text models `130m`, `310m` and
granite `311m` were not measured; the build requirement for them is a formula (item 3) that
R-5 checks against a real build of granite `311m`.

Agreement with the torch path, on this machine (aarch64):

- `ruri-v3-30m`: 300 queries made from real transcript chunks, cosine 1.00000 minimum, once
  the input is stripped as `SentenceTransformer` strips it (without that, `"Thank you "`
  scored 0.953: the ONNX graph equalled the model; the difference was the whitespace);
  20 passages of 800 to 1,700 characters, 1.000000. Exporting the SentenceTransformer's own
  Transformer module is what matches; a separately loaded `AutoModel` did not on one early test.
- `granite-embedding-97m`: five probes including a padded batch, 1.00000.
- SigLIP 2 text: 308 texts with identical token ids, cosine 1.0, and 300 caption-to-source-image
  searches over 65,218 stored frame vectors gave hit@1 0.413 and hit@10 0.620 on both paths.
- SigLIP 2 vision: 40 stored frames, cosine 1.000000 minimum; the numpy preprocessing matched
  the processor's `pixel_values` exactly (maximum difference 0).

For unit vectors a score `q . v` moves by at most `sqrt(2 (1 - c))` when a vector moves to
cosine `c`: 0.0045 at 0.99999 and 0.014 at 0.9999. Every measured agreement is 1.00000
(hidden states differ by about 1e-5), so the bound is a guard against a broken export, not a
tolerance the real path uses. It does not promise bit-identical scores: a result tied with
another within 0.0045 could change rank, and scores near `min_score_text` or
`min_score_image_query` could cross it.

int8 quantisation was measured and rejected: on queries whose verbatim text exists in the index
it kept 93% of the matches the torch path found, lost all of them for 4 of 105 queries, and
moved a fifth of the top-10 (overlap 0.81). Only fp32 is built.

## Phases

| | SPEC-ADDON-221 | SPEC-ADDON-222 |
|---|---|---|
| Encoders | `embed_texts`, `embed_query`, `embed_passages` | `embed_text_clip`, `embed_image`, `load_image_model` |
| Artifact `kind` in `meta.json` | `text` | `siglip` |
| Runner | the whole `app/encoders/` package except `siglip.py` and the SigLIP part of `build.py`; the runner skips `models.clip` with an INFO line | adds `siglip.py`, the SigLIP parts, and the `models.clip` pass |
| Build requirement (item 3) | 3.5 GiB memory for the 30m/97m models | 3.5 GiB memory |
| Disk | 140 MB (`ruri-v3-30m`) to 371 MB (granite 97m) | 1,432 MB |
| Idle RSS expected (R-5 records the figure) | about 0.3 GB less | 0.8 GB or less with both phases |
| Invariants | I1 to I9 for text; I10 for text | I1, I3, I3b, I4 to I10 for SigLIP; the Revises section |
| Docs | the text rows below | the CLIP rows below |

The format number `1` and the `meta.json` and status shapes of item 4 are fixed by 221 and
carry 222's keys from the start, so 222 adds no format number.

## Required items

### 1. Normal flow

**Build (221 for the text model, 222 for the CLIP model).**

1. At startup, after the databases are ready and when `models.onnx_encoders` is true (the
   default), a background task takes the build lock (item 3), then goes through
   `models.text_embedding` and, in 222, `models.clip`, one model at a time. A model that is not in the supported tables (the five text ids in `_MODEL_DIMS`; the four
   SigLIP ids that `_is_siglip_model` accepts) is skipped by name, without starting a process.
   The task never blocks the event loop: the child is run with `asyncio` subprocess calls.
2. Under `<model_cache_dir>/onnx/<format>/` (the format is `1`), the task deletes leftover
   `.tmp-*` directories, then for each model looks at the model's directory
   `<name>/` (the model id with `/` as `--`) and at its status file `<name>.status.json`:
   - **ready**: the directory is valid by the rules of item 4. A ready directory is never
     deleted or rebuilt. A status file that sits beside it is deleted.
   - **not to be retried**: the directory is not ready, the status file is `rejected`, or it
     is `failed` or `interrupted` with `attempts` of 3 or more, and the library versions in it
     equal the current ones. One WARNING says so and how to retry (delete the file).
   - **otherwise**, a directory that exists but is not ready is deleted, a status of
     `building` is rewritten as `interrupted` with `attempts` one higher, and a build starts
     if the gate of item 3 passes.
   - A model whose files are not in the Hugging Face cache is skipped: one WARNING, no status
     file, no build. The server's own loader downloads the model on first use as today, and a
     later start builds. This is how a first install and a changed `models.text_embedding`
     are handled.
3. The build lock is `<model_cache_dir>/onnx/<format>/.lock`, taken with `fcntl.flock`
   without waiting and held for the whole pass. A process that cannot take it logs one INFO
   line and does nothing else: it deletes nothing and starts no child, so two stacks on one
   `data/` never destroy each other's build. A build starts only if the volume has at least
   4 GiB free and the memory available is at least the figure for the model: 3.5 GiB for
   `ruri-v3-30m`, `ruri-v3-130m`, granite 97m and every SigLIP 2 id; for `ruri-v3-310m` and
   granite 311m, `3 GiB + 2 x` the fp32 weight size. "Memory available" is the smaller of
   `MemAvailable` in `/proc/meminfo` and, where the container has a limit (cgroup v2
   `memory.max`, else v1 `memory.limit_in_bytes`), the limit minus the `anon` figure of
   `memory.stat`. Otherwise one WARNING names the figure, nothing is written, and the next
   start tries again.
4. The task writes the status file as `building`, then runs one child per part:
   `python -m app.encoders.build --part <text | siglip-text | siglip-vision> --model <id> --out <tmp>`,
   with `subprocess`'s spawn (never `fork`, which would copy ONNX Runtime's threads),
   `HF_HUB_OFFLINE=1`, and a limit of 600 seconds for each child. The last 200 lines of its
   output go into the log. A SigLIP 2 artifact has two parts, built one after the other into the
   same `<tmp>`.
5. The child loads the model from the Hugging Face cache with the loader the server uses
   today (the SentenceTransformer's own Transformer module for text; `SiglipTextModel` and
   `SiglipVisionModel` for SigLIP), exports to `<tmp>`, copies the tokenizer's
   `tokenizer.json` beside it, and reads from the model's own files what the encoder will need
   (the keys of item 4). It then encodes the probes with the torch path and with the files it
   just wrote, through the same encoder code the server runs, and compares.
6. When every part passes, `meta.json` is written into `<tmp>` as the last file (atomically),
   `<tmp>` is renamed to the model's directory in one `os.replace`, and then the status file
   is deleted. When a part fails or misses a probe, `<tmp>` is deleted and the status file is
   rewritten as `failed` or `rejected` with the reason, the lowest cosine and `attempts` one
   higher. An INFO line records the outcome, the time and the lowest cosine. A child that
   exits non-zero or is killed by a signal while the server lives is a `failed` build
   (reason `exit <n>` or `signal <n>`).
7. At shutdown a build in progress is terminated, its `<tmp>` and its status file are
   deleted (a clean stop is not a failure), and the lock is released.

**Encode (221, 222).**

8. `embed_texts` takes strings that already carry their prefix, and adds none. It strips each
   (Python `str.strip()`, as `SentenceTransformer` does), tokenises with `tokenizers`,
   truncates to `max_seq_length` keeping the special tokens, and runs the texts in batches of
   at most 32 rows and at most 16,384 padded tokens (rows times the longest of the batch),
   sorted by length, with an attention mask. It pools as `meta.json` says and returns the rows
   in the input order, L2-normalised, float32. `embed_query` (behind its LRU cache) and
   `embed_passages` add the model's query or passage prefix once and call it. Padding and
   truncation are set on each call; the `Tokenizer` object is not changed after it is loaded.
9. `embed_text_clip` (behind its LRU cache) tokenises the query to 64 ids padded and
   truncated as the processor does, looks the ids up in the memory-mapped token table, and
   runs the body session. `embed_image` converts to RGB, resizes to `image_size` with
   `resample`, scales to 0..1, normalises with `mean` and `std`, and runs the vision session.
   Both return L2-normalised float32 vectors. `load_image_model()` loads the vision session (and
   so raises what the torch path raises if it cannot), and is what the `.loft` fetch calls.
   `memory.clip_image_idle_unload` releases the vision session as it releases the full torch
   model today, never during an `embed_image` call; its last-use time is stamped when the
   session is loaded and when each call ends.
10. `EMBEDDING_DIM` and `CLIP_DIM` are set from `meta.json` when an ONNX encoder loads, and
    keep their static values before. Every session is created with the CPU memory arena and
    memory pattern disabled and 2 intra-op threads.

**Which path a call takes (221, 222).**

11. The first call for a model in a process looks at the directory (item 4's validity check,
    which reads `meta.json` and the file sizes) and records "ready" or "not ready" in memory;
    the startup task records "ready" the moment its own build installs the directory, and
    changes nothing else. A call that finds "ready" takes the encoder's lock, creates its
    session or sessions once, and only then releases the torch model object of that encoder
    (its module globals are set to `None`; a call in flight on torch keeps its own
    reference and finishes). The loader of the torch path re-reads "ready" under the same
    lock, so a thread that chose torch before the switch cannot load the torch model again.
    A call that finds "not ready" takes the torch path. The path never goes from ONNX back to
    torch within a process. For SigLIP the two towers and the table are one unit: if any of
    them cannot be created, the model stays on torch for the process, and the torch text tower
    is loaded as it is today.

### 2. Failure cases

| Step | What goes wrong | What happens |
|---|---|---|
| Start | `models.onnx_encoders` is false (or a string `false`) | no task; no artifact is loaded; every call takes the torch path |
| Start | the model is not in the supported tables, or is a 222 model while only 221 is merged | skipped by name; torch path as today |
| Start | another process holds the build lock | INFO; this process builds and deletes nothing; its calls still use a ready artifact or torch |
| Start | the task raises (cannot write the status file, cannot read the memory figure, cannot spawn) | one ERROR with the traceback; the task ends; the server and every call carry on on torch or a ready artifact |
| Build | model files are not in the Hugging Face cache | WARNING; no status file; the next start tries again (item 1.2) |
| Build | not enough free disk or memory, or the volume is unwritable | WARNING; nothing written; the next start tries again |
| Build | the export raises, `onnx` is missing, or the disk fills | `<tmp>` deleted; status `failed` with the reason |
| Build | a probe is below 0.99999 | `<tmp>` deleted; status `rejected` naming the probe and its cosine |
| Build | the child exceeds 600 s, exits non-zero, or is killed by a signal | `<tmp>` deleted; status `failed` (`timeout`, `exit <n>`, `signal <n>`) |
| Build | the server is killed (SIGKILL, OOM, power) | `<tmp>` and status `building` remain; the next start deletes `<tmp>` and rewrites the status as `interrupted` |
| Build | a second model needs a build | strictly sequential: one child at a time |
| Start | `meta.json` missing, torn or unreadable, or for another model, kind, format, snapshot, `onnxruntime` version or machine, or a listed file missing or of another size | not ready; the directory is deleted at that start and rebuilt (subject to a status file) |
| Start | the status file is torn or unreadable | treated as absent |
| Load | a session cannot be created from a ready directory, or the token table cannot be mapped | WARNING; that model takes the torch path for the process; nothing is written or deleted, so the same WARNING appears at each start until the owner deletes the directory |
| Encode | a session raises on one input | the exception reaches the caller as the torch path's would; no per-call fallback |
| Call | the artifact is not ready, or is being built | the torch path answers at once; nothing waits |

### 3. States

- **Artifact, per model**, changed only by the startup task:
  `absent` -> `building` -> `ready`; `building` -> `rejected` or `failed`; `building` ->
  `interrupted` (found at the next start, or deleted at a clean shutdown, which returns it to
  `absent`); `ready` -> `absent` (the start-time check fails and deletes it).
  `rejected` goes back to `absent` only when a library version changes or the status file is
  deleted; `failed` and `interrupted` do the same after the third attempt, and are retried at
  each start before that.
- **Encoder path, per model, per process**: `torch` -> `onnx` once, never back. A model with no
  ready artifact stays `torch` for the process. Within `onnx`, the SigLIP vision session is
  `loaded` -> `released` (idle) -> `loaded` (next call); the text session, the token table and
  the SigLIP text session stay loaded.
- **Child**: `not running` -> `running` -> `not running`. At most one per machine.
- Not allowed: a build started by anything but the startup task holding the lock; two builds
  of one model; a status file changed by anything but the task; a call that waits for a build;
  `onnx` -> `torch` in a process; a ready directory deleted while a session maps it.

### 4. Data read and written

- `<model_cache_dir>/onnx/1/` (`model_cache_dir` is `<intelligence data dir>/models`, so
  `data/addons/intelligence/models/onnx/1/`) holds `.lock`, `.tmp-*`, `<name>.status.json` and
  `<name>/`. Only the startup task and its child write there. The encoders read.
- `<name>/` for kind `text`: `model.onnx` (and its external data file if the exporter makes
  one), `tokenizer.json`, `meta.json`. For kind `siglip`: `text_body.onnx`, `tokens.npy`,
  `vision.onnx`, `tokenizer.json`, `meta.json`.
- `meta.json`: `format` (1), `kind` (`text` or `siglip`), `model` (id), `snapshot` (the Hugging
  Face commit directory name the child loaded, or null), `onnxruntime` (version), `machine`
  (`platform.machine()`), `files` (name to size in bytes), `dim`; for `text`: `pooling`
  (`mean` or `cls`), `normalize`, `max_seq_length`; for `siglip`: `max_length` (64),
  `image_size`, `resample`, `mean`, `std`. Valid means: all keys present; `format`, `kind`,
  `model`, `onnxruntime` and `machine` equal the current ones; `dim` equals the static table
  entry for the model; `snapshot` equals the cache's current snapshot when the cache has one;
  every listed file exists with its size.
- `<name>.status.json`: `state` (`building`, `failed`, `rejected`, `interrupted`), `reason`,
  `lowest_cosine` (or null), `started` (ISO time), `attempts` (integer), and `versions`
  (`onnxruntime`, `torch`, `transformers`, `sentence_transformers`, `onnx`). It is written
  atomically (write beside it, `os.replace`).
- The Hugging Face cache: read only. The child runs offline and writes nothing to it.
- `search.db`, `data.db` and every vector table: not touched.
- Disk: the three default artifacts take 1,572 MB (token table 750 MB, SigLIP text body
  327 MB, vision 354 MB, `ruri-v3-30m` 140 MB; 371 MB for granite 97m). The directory of a
  model the owner switched away from stays, so switching back needs no build. Other format
  numbers are never deleted by this version.

### 5. External services

None. The child runs offline. `onnx` and `ml_dtypes` are image dependencies imported only by
the child.

### 6. Authorization

None. No endpoint is added or changed; the Internal API is untouched.

### 7. Effect on existing features

Every caller of the encoders keeps the same function names and return types: search and
`/find`, Ask retrieval and citations, `tag_knn`, metadata and transcript indexing, frame OCR
and frame-text backfill, image query search, Visual Index, scene search, CLIP concepts
(`clip_concepts.py` encodes its presets once per process and keeps them), and the `.loft`
fetch's `load_image_model` check (`loft_media.py` lines 302 and 640). Evaluation tools in
`app/evals` import torch themselves. Whisper (CTranslate2), the Haas recogniser (sherpa-onnx)
and OCR (RapidOCR) do not use torch and are untouched. BLIP, the aligner and a legacy
`open_clip` model are not touched. SPEC-ADDON-207's `vec_clip_frame` table and its int8 scan
are not touched. `indexer.py` still calls `check_idle_unload`.

A model change (`embedding-overrides.json`) rebuilds the text index on the torch path at that
start, as today, because the new model has no artifact yet; the start after it is the first
that can use one.

Tests that pin the state this change moves are rewritten to keep what they guard:
`tests/test_clip_image_idle_unload.py` (SPEC-ADDON-049 I6, now over the vision session as well
as the full model), `tests/test_ml_imports.py`, and the `SentenceTransformer` fakes in
`tests/conftest.py`. The pull request names the property each keeps.

### 8. Error behavior

An operator sees, per model, one INFO line when an artifact becomes ready or is found ready at
start (`backend=onnx`, build seconds, lowest probe cosine), and one WARNING when a supported
model stays on torch (`backend=torch` and the reason: status file contents, gate figure, load
failure, cache missing). A model skipped because it is unsupported is one INFO line. A user
sees nothing, and a failed build never fails a request.

### 9. User-visible behavior

- Search results come from vectors that agree with the torch path to cosine 0.99999 (see the
  Summary for what that does and does not promise).
- After the upgrade the first process behaves as before while the artifacts build (about 10
  seconds a model on the development machine, needing 2 to 3 GB free for that time, on top of
  the server's own use); the next process is lighter. Nothing a user does changes, and no
  request waits.
- The intelligence container uses less memory in a process that has not run a BLIP caption
  (on by default for every new picture and for a video's first frame) or an alignment. With
  one of them it keeps the 0.4 GB torch floor until the follow-up specification.
- The models directory grows by 0.1 to 1.6 GB depending on the models. A machine that cannot
  spare 4 GiB of disk, or the memory of item 3, for the build stays as it is.
- One new setting, `models.onnx_encoders` (bool, default true; the strings `true` and `false`
  are accepted as bools, any other value is a WARNING and the default). Documentation: the
  pages and lines in the touch points.

### 10. Non-functional

- Memory. With the default models built and no BLIP caption or alignment run in the process,
  the server process at idle after one text query and one CLIP query is expected to be about
  0.8 GB against about 1.7 GB now; R-5 records the real figure for each phase. The build
  child peaks at 1.9 to 2.7 GB (Summary table) and runs alone.
- Peak of one encode call: bounded by the batch limits of item 8 (32 rows, 16,384 padded
  tokens); R-5 measures the peak of one maximal batch and of one 2,500-token passage and
  records it beside the idle figure.
- Time. A query is no slower than today (47 ms to 2 ms; 140 ms to 59 ms). The ONNX vision
  tower measured 245 ms a frame against 222 ms. Bulk text indexing runs on 2 threads where
  torch used every core; it has not been measured, so R-5 measures passages per second for the
  default text model on both paths and records the ratio.
- Concurrency. The sessions and the loaded `Tokenizer` are shared across the server's threads
  without a lock around inference; the encoder keeps no per-call state on them. The switch
  to ONNX and the creation of the sessions happen under one lock per encoder.
- Platforms. The numbers come from aarch64 in a container on a Mac. The probes run on the
  user's own machine at build time, and `meta.json` pins the machine type and the
  `onnxruntime` version, so another CPU or a library upgrade rebuilds and is checked again.
- Privacy and cost: no change.

## Probes

Fixed in `app/encoders/probes.py`. Text probes, each encoded alone, and then all together as one
padded batch (each with the model's query prefix and with its passage prefix; the SigLIP
probes without a prefix). The same set is used for every text model and every SigLIP id:

1. `猫が走っているシーン`  2. `Thank you ` (trailing space)  3. `  leading and trailing  `
4. `全角スペース` followed by U+3000 (and `　` leading)  5. `line one\nline two\n`
6. `👩🏽‍💻 🇯🇵 e\u0301` (an emoji with a modifier and a ZWJ sequence, a flag, a combining mark)
7. `Rewriting the app in SwiftUI を始めた` (mixed script)  8. `2024-12-20 #12 (v1.0)`
9. `The Quick BROWN fox` and its lowercase  10. the sentence `今日は晴れていて、散歩に出かけた。`
repeated until it is 2,500 tokens long for the model's tokenizer.

Image probes (random content from the seed 20261220, built in memory, each encoded alone and
all together): RGB 640x360 gradient with noise; RGBA with a transparent half; palette (`P`)
100x100; grayscale (`L`) 300x200; CMYK 128x128; 8x8; 2000x50; 256x256.

## Touch points

All paths are inside the `addons/intelligence` repository unless marked core.

- `app/workers/embedder.py`: the ONNX path next to the torch path; `embed_texts` stays
  prefix-free; the allowlist `_MODEL_DIMS`, `EMBEDDING_DIM` and the prefix rules stay.
- `app/workers/clip.py`: `embed_text_clip`, `embed_image`, `load_image_model`,
  `check_idle_unload`, `unload_full_model`, `_ensure_siglip_text_loaded`,
  `_ensure_siglip_full_loaded`; the `open_clip` path is not changed. Callers that need no
  edit and are the surface to test: `loft_media.py` (302, 640), `indexer.py` (2585),
  `clip_concepts.py` (131).
- `app/workers/ml_imports.py`: called only by the torch path and the build child.
- New `app/encoders/` with `__init__.py`: `store.py` (paths, lock, `meta.json`, status files,
  validity, the gate), `text.py`, `siglip.py` (222), `probes.py`, `runner.py` (the startup
  task, with its spawn, clock, free-disk, memory and library-version readers as module
  functions a test can patch), `build.py` (the child's entry), and `_real.py` (the only
  module that imports `onnxruntime`, `tokenizers`, `onnx`, `torch` and the exporter, and the
  only place that creates sessions; every other module takes them as arguments or imports them
  inside the function that needs them).
- `app/main.py`: starting the task after the databases are ready, and terminating the child
  and releasing the lock at shutdown.
- `app/config.py`, `search-config.yml.example`: `models.onnx_encoders`. The example's comment
  at line 637 (the CLIP and text encoders "stay resident") is made true.
- `requirements.txt`: `onnx` and `ml_dtypes`, pinned (the exporter and opset stay what the
  measured build used: opset 17, TorchScript exporter).
- `tests/`: store, status-file, gate, runner and encoder tests over fakes (a numpy fake
  session and a fake tokenizer passed in); the import-hygiene test; the rewritten tests named
  in item 7; `conftest.py` stubs `tokenizers` and `onnx` the way it stubs `onnxruntime`. Tests
  that read `search-config.yml.example` (`test_image_ocr_status.py:168`,
  `test_spec_addon_144_scene_fill.py:317`) are checked.
- Core: `docs/addons/intelligence.md` (line 129, the first start downloads the models: the
  build, its disk and memory; lines 239 and 838, "stay resident", now true only per phase; the
  `models` block lines 710 to 728: `models.onnx_encoders`; line 872, a model change rebuilds
  the text index on torch at that start; line 906, the out-of-memory row: the build's
  requirement and how to retry a rejected model; a sentence that BLIP and alignment bring the
  torch floor back), `docs/getting-started/installation.md` line 10 (the 5 GB disk
  figure), `docs/reference/configuration.md` (the `models` row), core's `docs/specs/INDEX.md`,
  and the `addons/intelligence` submodule pointer, once per phase.
- Files written on a user's machine: `<model_cache_dir>/onnx/`.
- Rules passed through: `.claude/rules/backend-conventions.md` (`import app.config as config`,
  atomic writes with `os.replace`), `.claude/rules/design-decisions.md` ("Addons:
  implementation discipline": no core code changes; compose files are not edited).
- No protected path is edited. `addons/intelligence/Dockerfile` and `Dockerfile.test` are not
  edited. The test image has no `torch`, `onnxruntime` or `tokenizers`, so CI runs the logic
  over fakes, and `_real.py` and the child's `build.py` are the lines CI cannot reach; the
  floor in `pytest.ini` is not moved. Where those lines are counted is decided by the human
  (question in the approval request).

## Invariants

I1. (221 for the text probes, 222 for the SigLIP probes) An artifact is installed only when
its ONNX encoder returns, for every probe in the Probes section, a vector whose cosine with the
torch path's is at least 0.99999; a build that misses one probe installs nothing under the
model's directory name and writes status `rejected`.
I2. (221) `embed_texts` adds no prefix; `embed_query(t)` equals row 0 of `embed_texts` of the
query prefix plus `t`, and `embed_passages` likewise with the passage prefix; a text with
whitespace that `str.strip()` removes at the ends of the prefixed string (U+3000 and a newline
included) gives the same vector as without it, to cosine 0.99999.
I3. (221, 222) For any list of texts or images, each result row is in the order of the input,
and equals, to cosine 0.99999, the result of encoding that item alone; the same holds for
batches longer than 32 rows and for duplicates.
I3b. (221, 222) Calls made at the same time from several threads, with items of different
lengths, return what the same calls made one after another return, to cosine 0.99999.
I4. (221, 222) An artifact whose `dim` differs from the static table entry for its model is
not ready; starting the upgraded server against an existing `search.db` and `data.db` changes
neither file: no vector is rewritten, queued or deleted, and no table or column is added.
I5. (221, 222) A session is created only from a directory that is valid by item 4 (all keys,
the model, kind, format, snapshot, `onnxruntime` version and machine equal, every listed file of
its size); a build that stops at any step leaves nothing under a model's directory name.
I6. (221, 222) A call made while the artifact is not ready, or with the model unsupported,
`models.onnx_encoders` false, or the build failed, rejected or skipped, returns what the code
before this change returns for the same input and does not wait for any build; the server's
startup completes, and its first request is answered, without waiting for any build.
I7. (221, 222) Only the startup task, holding `.lock`, starts a child, one at a time on the
machine, and only it creates, rewrites or deletes anything under `onnx/<format>/` (its
`.tmp-*`, a model's directory, a status file); an encoder call starts no process and writes
nothing there; no deletion reaches outside `onnx/<format>/`; the Hugging Face cache is not
written by the build; a clean shutdown leaves no child running, no `.tmp-*` and no `building`
status behind.
I8. (221, 222) A model whose status is `rejected`, or `failed` or `interrupted` with `attempts`
of 3 or more, is not built by a start whose `onnxruntime`, `torch`, `transformers`,
`sentence-transformers` and `onnx` versions equal those the status file records, and is built
when any of them differs; a `failed` or `interrupted` status below 3 attempts is built again at
the next start.
I9. (221, 222) Every ONNX Runtime session created by `app/encoders/` has the CPU memory arena
and the memory pattern disabled and 2 intra-op threads; after the switch there is exactly one
session per encoder (one for the text model; the text body and the vision session for
SigLIP), and no torch model of that encoder is loaded again in the process.
I10. (221, 222) In a fresh interpreter with the artifact ready, with BLIP and alignment off,
after startup and a call of each encoder of the phase (text: `embed_query`, `embed_passages`;
CLIP: `embed_text_clip`, `embed_image`), none of `torch`, `transformers`, `sentence_transformers`,
`onnx` and `ml_dtypes` is in `sys.modules`.

How each is checked: I1, I2, I3, I3b and I10 need the real libraries, so CI checks them over
fakes (a numpy fake session, a fake tokenizer: the order, the batch splits, the prefix and
strip rules, the gate comparison, and an import-graph check of `app/encoders/` that no module
other than `_real.py` and `build.py` imports a heavy library at the top), and R-5 checks them
for real in a fresh interpreter. I4 to I9 are checked in CI with fakes and temporary
directories; I9's session options are read from the arguments passed to the session
constructor.

## Revises

SPEC-ADDON-049 I6. `search_images` and `find_segments` called without the new arguments return
the same results, in the same order, as before that change, to the score tolerance of SPEC-ADDON-221 and 222 I3, and
`/search`, `/search/images` and `/search/scene-segments` answer exactly as before; the SigLIP
image encoder (the full model on the torch path, the vision session on the ONNX path) is
released after `clip_image_idle_unload` idle seconds and never while an `embed_image` call
runs, the next `embed_image` after a release returns a vector equal, to cosine 0.99999, to
the one before it for the same image, and the text encoder is never released by it. The
release of the torch full model when the encoder switches to ONNX drops only the module's
reference; a call in flight keeps its own and finishes.

(This is made in 222. 221 changes no part of it.)

## Checked, no action

- **int8, or fp16 for the table.** int8 is measured and rejected above. An fp16 token table
  would halve 750 MB on disk but was not measured against the probes; it can be a later format
  number.
- **Waiting for a build instead of taking the torch path.** The first review raised that a
  search is cut at 28 to 30 s by core's proxy, that an image query holds its single slot
  (SPEC-ADDON-049 I12) and a fetch its single slot (SPEC-ADDON-117), and that a wait longer
  than the build leaves the encoder on torch for the whole process. Never waiting avoids all of
  them: the cost is that the first process after the upgrade keeps torch.
- **Moving BLIP and WhisperX alignment out of the server process.** A later specification (see
  the Summary for what it must settle, including `blip.generate_caption` returning `None` and
  `align_span`'s outcomes under SPEC-ADDON-070 I13).
- **Cloud embeddings for the query.** Search must answer without a network round trip and
  without sending the query out, and the index and the query must come from the same model.
- **Unloading torch in place.** Measured: the import alone holds 400 MB that Python does not
  return, and the unload settings cannot reach it.
- **A second compose service for the worker.** `docker-compose.yml` is not edited, and users
  assemble their own override; a one-shot child in the same container needs nothing from them.
- **`fork` for the child.** The server has threads and ONNX Runtime pools; a spawned
  interpreter is clean.
- **Prebuilt ONNX files shipped with the project.** There is no place to host them and the
  probes make a local build safe. If the memory requirement keeps small machines on torch,
  shipping is a later change; a lower export peak is another.
- **A failed load that leaves the directory in place.** Corruption that keeps the file sizes
  is not found by the start-time check, and a mapping or memory failure is not corruption.
  Having a call delete the directory or write a status would break I7. The cost is one WARNING
  at each start until the owner deletes the directory.
- **A child killed by the kernel while the server lives.** The task sees a signal exit, deletes
  `<tmp>` and writes `failed`; that is the same path as any other failed build, and three such
  starts stop the retries. The gate of item 3 is read once before each build, so a server that
  grows after it can still be the process the kernel kills; that case is the `interrupted`
  row.
- **A truncation probe at `max_seq_length`.** 8,192 and 32,768 tokens would take minutes of
  torch time to exceed; the encoder truncates with the same rule and chunks are about 1,000
  characters.
- **Sessions of OCR, sherpa-onnx and faster-whisper's VAD.** They are not created by
  `app/encoders/`, so I9 does not reach them.
- **A model unsupported by name but loadable by the builder.** The `e5` prefix fallback in
  `embedder.py` is for an out-of-allowlist override that the admin API does not admit; it is
  not a supported model here and takes the torch path.
- **A status endpoint showing the backend.** The log lines are enough for the operator and for
  R-5; an endpoint would need `docs/reference/api.md` and a second look at the Internal API
  rules.
- **The ONNX vision tower being no faster than torch.** Indexing throughput is not a goal; the
  bulk text rate is measured in R-5.
- **A latent bug in the torch path.** `_ensure_siglip_full_loaded` in `clip.py` assigns
  `_siglip_full_last_used` without declaring it global, so a fresh load keeps the old
  timestamp. It is outside this change; the ONNX session stamps its own last-use time at load
  and at the end of each call (item 9).
- **Staleness of an artifact whose Hugging Face repo changed.** `meta.json` records the
  snapshot directory name; a different snapshot in the cache makes the directory not ready.
  With no cache entry the artifact is used as it is.
