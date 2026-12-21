# The intelligence encoders run on ONNX, not torch

SPEC-ID: SPEC-ADDON-221
SPEC-ID: SPEC-ADDON-222

Approval: sha256:d52a7b89c7ce2290948839b097c67c133c4e67208777fc4fc1015b4a54329874 Yuichi Senga 2026-12-20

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
Runtime, in two pull requests:

- **SPEC-ADDON-221, text embedding.** `embed_query`, `embed_passages` and `embed_texts` run an
  ONNX copy of the configured text embedding model, for the five models the allowlist
  `_MODEL_DIMS` in `app/workers/embedder.py` admits (ruri-v3 30m, 130m, 310m;
  granite-embedding 97m, 311m; each a Transformer followed by mean or CLS pooling).
- **SPEC-ADDON-222, SigLIP 2.** `embed_text_clip` and `embed_image` run ONNX copies of the
  text tower and the vision tower, for the SigLIP 2 ids listed in `_CLIP_DIMS` in
  `app/workers/clip.py`. The text tower's token table is 750 MB of its 1,077 MB and a query
  reads a few dozen rows of it, so the table stays a memory-mapped array outside the graph.

Each ONNX copy (an "artifact") is built once on the user's machine, in a one-shot child
process started by the server's startup task, from the model files already in the Hugging
Face cache. It is installed only if it reproduces the torch encoder's vectors on a fixed set
of probes (cosine at least 0.99999). The vectors keep the same dimension and normalisation,
so nothing in the index is rewritten.

**No call ever waits for a build.** A call that finds a ready artifact uses it. A call that
does not, uses the in-process torch code exactly as today. So the first process after the
upgrade behaves as today while the build runs (about 10 seconds a model), switches to ONNX
for the calls after it, and releases the torch model it had loaded. The torch library stays
imported until the process restarts; the next start loads no torch for these encoders. A
model that cannot be converted, fails the probes, or cannot be built on a small machine keeps
running on torch, so the worst case is no change.

**The saving needs both phases.** With 221 alone the process still imports torch for SigLIP,
and the ruri torch model (about 227 MB over the torch floor) is replaced by an ONNX session of
about the same size, so the process does not get smaller. The saving appears when 222 removes
the torch floor and the 1 GB SigLIP text tower. The two are written, reviewed and merged as
two pull requests, and are meant to be released together.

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
memory arena disabled (the arena alone cost 280 MB for the SigLIP text body: 718 MB to 440 MB).
The live text model is `ruri-v3-30m`; the default of `search-config.yml.example` is
`granite-embedding-97m`, which was probed for agreement but not measured for memory:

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
`ruri-v3-30m` and SigLIP artifacts take 1,572 MB on disk; with granite 97m as the text model,
1,802 MB (371 MB for it). The build requirements for granite 97m and the larger text models
are in item 3; R-5 checks the 97m and the 311m ones against a real build.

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
another within 0.0045 could change rank, and a score within 0.0045 of `min_score_text` or
`min_score_image_query` could cross it.

int8 quantisation was measured and rejected: on queries whose verbatim text exists in the index
it kept 93% of the matches the torch path found, lost all of them for 4 of 105 queries, and
moved a fifth of the top-10 (overlap 0.81). Only fp32 is built.

## Phases

| | SPEC-ADDON-221 | SPEC-ADDON-222 |
|---|---|---|
| Encoders | `embed_texts`, `embed_query`, `embed_passages` | `embed_text_clip`, `embed_image`, `load_image_model` |
| Artifact `kind` | `text`; the validity check of item 4 accepts only this kind, and `build.py` accepts only `--part text` | adds `siglip` (`text_body.onnx`, `tokens.npy`, `vision.onnx`) and `--part siglip-text`, `siglip-vision` |
| Runner and config | the whole runner, the lock, status files, the gate, `models.onnx_encoders`; skips `models.clip` with an INFO line | adds the `models.clip` pass |
| Idle RSS | no saving by itself (Summary); R-5 records the figure | R-5 records the figure for both phases; pass line in item 10 |
| Invariants | I1 to I10 for text | I1 to I10 for SigLIP; the Revises section |
| Docs | `docs/addons/intelligence.md` lines 129, 710 to 728, 872, 906; `installation.md` line 10; `configuration.md` | lines 239 and 838; the "stay resident" comment at `search-config.yml.example` 637; the BLIP sentence |
| Submodule pointer | bumped once | bumped once |

The format number `1` and the `meta.json` and status shapes of item 4 are fixed by 221 and
carry 222's keys from the start, so 222 adds no format number.

## Required items

### 1. Normal flow

**Build (221 for the text model, 222 for the CLIP model).**

1. At startup, after the databases are ready, a background task runs when
   `models.onnx_encoders` is true (the default). The task never blocks the event loop: the
   child is run with `asyncio` subprocess calls. In a `finally` it does what a clean shutdown
   does (step 8), so a task that raises leaves nothing behind.
2. It takes the build lock (item 3), deletes leftover `.tmp-*` directories under
   `<model_cache_dir>/onnx/1/`, then handles `models.text_embedding` and, in 222,
   `models.clip`, one model at a time, in this order. Each rule applies only if the earlier
   ones did not end the model's turn:
   1. A model that is not in the supported tables (the five text ids in `_MODEL_DIMS`; the
      SigLIP ids in `_CLIP_DIMS`) is skipped: INFO, no process, nothing written.
   2. **Ready.** The model's directory `<name>/` (the model id with `/` as `--`) is valid by
      the rules of item 4. A status file beside it is deleted. Nothing else is done: a ready
      directory is never deleted or rebuilt.
   3. **Not to be retried.** The status file `<name>.status.json` exists and its `versions`
      equal the current ones, and its state is `rejected` or its `attempts` is 3 or more. A
      state of `building` here is a leftover of a build that was killed (an interrupted
      attempt); it is read like `failed` with the same `attempts`. One WARNING says so and how
      to retry (delete the file).
      A status whose `versions` differ is read as absent.
   4. **Gate.** The conditions of item 3 are met. If not, one WARNING names the figure and
      nothing is written or deleted.
   5. **Build.** A directory that exists but is not valid is deleted. The status file is
      written as `building` with `attempts` one higher than the old one (0 if absent or read
      as absent), and the children of step 4 run.
   The task reads the Hugging Face cache only for `refs/main` (item 4) and, for the three large
   text models, the size of the weight file (item 3); a large model whose weight file is
   absent is skipped with a WARNING (`not cached`), nothing written. Whether the files are
   all there and loadable offline is found by the child (step 5).
3. The build lock is `<model_cache_dir>/onnx/1/.lock`, taken with `fcntl.flock` without
   waiting and held for the whole pass. A process that cannot take it logs one INFO line and
   does nothing else: it starts no child and deletes and writes nothing, so two stacks on one
   `data/` never destroy each other's build; its encoders use a directory that is already valid but it never installs one,
   and a model with no valid directory stays on torch until its next start, because the
   "ready" record of item 12 is made once per process. The gate (rule 2.4): the
   volume of `onnx/` has at least 4 GiB free, and the memory available is at least the
   figure for the model: 3.5 GiB for `ruri-v3-30m`, granite 97m and every SigLIP 2 id; for
   `ruri-v3-130m`, `ruri-v3-310m` and granite 311m, `3 GiB + 2 x` the size of the model's
   weight file in the cache's snapshot (`model.safetensors`, else `pytorch_model.bin`). "Memory
   available" is `MemAvailable` in `/proc/meminfo`, or, where the container has a limit
   (cgroup v2 `memory.max`; v1 `memory.limit_in_bytes`; `max` or a value above the host's
   memory means none), the smaller of that and the limit minus `anon` of cgroup v2
   `memory.stat` (v1: `rss`). A reader that fails or finds no key falls back to the next
   source; if none works the gate fails with a WARNING and the task goes on to the next model.
4. The children, one per part: `python -m app.encoders.build --part <text | siglip-text |
   siglip-vision> --model <id> --out <tmp>` where `<tmp>` is `.tmp-<name>-<pid>`, started with
   spawn (never `fork`, which would copy ONNX Runtime's threads), with `HF_HUB_OFFLINE=1`, a
   limit of 600 seconds each, and its last 200 output lines logged. A SigLIP 2 artifact has two
   parts built one after the other into the same `<tmp>`.
5. A child loads the model from the Hugging Face cache with the loader the server uses today
   (the SentenceTransformer's own Transformer module for text; `SiglipTextModel` or
   `SiglipVisionModel`), exports into `<tmp>`, copies the tokenizer's `tokenizer.json`
   beside it, encodes the probes with the torch path and with the files it just wrote through
   the same encoder code the server runs, and compares. It reports its outcome as one JSON
   line on stdout and in `<tmp>/part-<part>.json`: `outcome` (`ok`, `rejected`, `failed`,
   `not_cached`), `reason`, `lowest_cosine`, `seconds`, the `snapshot` directory name it
   loaded, and what the encoder will need (`dim`, `pooling`, `normalize`, `max_seq_length`;
   or `max_length`, `image_size`, `resample`, `mean`, `std`). `not_cached` is a load failure
   in offline mode (the files are absent or partial): the server's own loader downloads them
   on first use as today, and a later start builds.
6. The task reads the outcomes, and treats a part whose `lowest_cosine` is below 0.99999 as
   `rejected` whatever its `outcome` says (the comparison is a pure function of two vectors in
   `probes.py`, which CI tests). If every part is `ok`, it merges the part files into
   `meta.json` (adding `format`, `kind`, `model`, `onnxruntime`, `machine`, `files` with the
   sizes it reads from disk, `build_seconds` and `lowest_cosine`), deletes the part files,
   writes `meta.json` last and atomically, renames `<tmp>` to the model's directory in one
   `os.replace`, and deletes the status file. Otherwise it deletes `<tmp>` and rewrites the
   status: `rejected` (a probe below 0.99999, naming it), `failed` (the reason: the child's
   `failed` outcome, `timeout`, `exit <n>`, `signal <n>`, no readable outcome), keeping
   `attempts`; for `not_cached` it restores the `attempts` it had before the build (deleting
   the file if that was 0), and logs a WARNING. The log lines are those of item 8.
7. After the last model the task releases the lock and ends.
8. At a clean shutdown, or when the task raises, a running child is terminated, `<tmp>` is
   deleted, a status of `building` is restored to the `attempts` it had before the build
   (the file is deleted if that was 0), and the lock is released. A clean stop is not a
   failed attempt.

**Encode (221, 222).**

9. `embed_texts` takes strings that already carry their prefix, and adds none. It strips each
   (Python `str.strip()`, as `SentenceTransformer` does) and tokenises with `tokenizers`, whose
   `Tokenizer` is given its truncation (`max_seq_length`, keeping the special tokens) once, at
   load, before it is shared, and is never configured again. Padding is done by the encoder
   in numpy, to the longest row of the batch, with an attention mask. Rows are processed
   sorted by length in batches of at most 32 rows and at most 16,384 padded tokens
   (rows times the longest); a row longer than that on its own is a batch of one. It pools as
   `meta.json` says and returns the rows in the input order, L2-normalised, float32.
   `embed_query` (behind its LRU cache) and `embed_passages` add the model's query or passage
   prefix once and call it.
10. `embed_text_clip` (behind its LRU cache) tokenises the query to 64 ids padded and
    truncated as the processor does, looks the ids up in the memory-mapped token table, and
    runs the body session. `embed_image` (one image per call) converts to RGB, resizes to
    `image_size` with `resample`, scales to 0..1, normalises with `mean` and `std`, and runs
    the vision session. Both return L2-normalised float32 vectors. `load_image_model()`
    creates the vision session (and raises what the torch path raises if it cannot), and is what
    the `.loft` fetch calls. `memory.clip_image_idle_unload` releases the vision session as it
    releases the full torch model today, never during an `embed_image` call; its last-use time
    is stamped when the session is created and when each call ends.
11. `EMBEDDING_DIM` and `CLIP_DIM` are set from `meta.json` when an ONNX encoder loads, and
    keep their static values before (the two agree by I4). Every session is created with the CPU memory arena and
    memory pattern disabled and 2 intra-op threads.

**Which path a call takes (221, 222).**

12. There are three encoders: text embedding (one session), the CLIP text encoder (the body
    session and the mapped table) and the CLIP image encoder (the vision session). Each has its
    own lock. A torch loader holds its encoder's lock for the whole load, and takes the
    legacy lock of `clip.py` or `embedder.py` inside it, never the other way round; the
    switch and the creation of a session take the encoder's lock, so a switch waits for a torch
    load already running and no torch load can finish after it. The ONNX path keeps its own
    in-flight count for the vision session under the image encoder's lock; the torch path keeps
    using `_lock` and its counter. The first call for a model in a process reads the directory
    (item 4's validity check) and records "ready" or "not ready"; the startup task records
    "ready" the moment its own build installs the directory. A call that finds "ready" takes its
    encoder's lock, creates the encoder's session once, and only then drops the torch model
    object of that encoder (module globals set to `None`; a call in flight on torch keeps its
    reference and finishes). If that first creation fails, the record becomes "torch for the
    process" for that encoder, one WARNING is logged, and the encoder takes the torch path; the
    image encoder's torch path then loads only the processor, not the torch text tower, when the
    CLIP text encoder is on ONNX. A call that finds "not ready" or "torch for the process" takes
    the torch path. An encoder that has created its session once never goes back to torch in a
    process: a later failure (the vision session after an idle release) raises to the caller.
    The vision session is created on the first `embed_image` or `load_image_model` call, not at
    the switch of the text encoder.

### 2. Failure cases

| Step | What goes wrong | What happens |
|---|---|---|
| Start | `models.onnx_encoders` is false | no task; no artifact is loaded; every call takes the torch path |
| Start | the model is not in the supported tables, or is a 222 model while only 221 is merged | skipped by name with an INFO; torch path as today |
| Start | another process holds the build lock | one INFO; this process starts no child and deletes and writes nothing; its encoders use a valid directory if one exists, else stay on torch until its next start |
| Start | the task raises (cannot write the status file, cannot spawn) | one ERROR with the traceback; the cleanup of step 8 runs; the server and every call carry on |
| Build | the model files are not in the Hugging Face cache, or only partly | the child reports `not_cached`; WARNING; the attempt is not counted; the next start tries again |
| Build | the gate fails: not enough free disk or memory, or the readers fail | WARNING; nothing written; the next start tries again |
| Build | the export raises, `onnx` is missing, or the disk fills | `<tmp>` deleted; status `failed` with the reason |
| Build | a probe is below 0.99999 | `<tmp>` deleted; status `rejected` naming the probe and its cosine |
| Build | the child exceeds 600 s, exits non-zero without an outcome, or is killed by a signal | `<tmp>` deleted; status `failed` (`timeout`, `exit <n>`, `signal <n>`) |
| Build | the server is killed (SIGKILL, OOM, power) | `<tmp>` and status `building` remain; the next start counts it as an attempt (rule 2.3) |
| Build | a second model needs a build | strictly sequential: one child at a time |
| Start | `meta.json` missing, torn or unreadable, or for another model, kind, format, snapshot, `onnxruntime` version or machine; or `dim` differing from the static table; or a listed file missing or of another size | not ready; handled by rules 2.3 to 2.5 |
| Start | the status file is torn or unreadable | read as absent |
| Load | the first session of an encoder cannot be created from a ready directory, or the token table cannot be mapped | one WARNING per process and encoder; that encoder takes the torch path for the process; nothing is written or deleted, so the same WARNING appears at each start until the owner deletes the directory |
| Encode | the vision session cannot be created again after an idle release, or a session raises on one input | the exception reaches the caller as the torch path's would; no per-call fallback |
| Call | the artifact is not ready, or is being built | the torch path answers at once; nothing waits |

### 3. States

- **Artifact, per model**, changed only by the startup task:
  `absent` -> `building` -> `ready`; `building` -> `rejected` or `failed`; a `building` left
  by a kill is an interrupted attempt and counts like `failed`; `building` -> its earlier state
  (clean shutdown, task raising, `not_cached`); `invalid` -> `absent` (a directory that is not
  valid is deleted under rule 2.5). `rejected`, and `failed` or a leftover `building` with 3
  attempts, go back to retryable only when a library version changes or the status file is
  deleted by hand; `failed` and a leftover `building` with fewer attempts are retried at each
  start.
- **Encoder path, per encoder, per process**: `torch` -> `onnx` once, never back. An encoder
  with no ready artifact stays `torch`. Within `onnx` the vision session is `absent` -> `loaded`
  (first call) -> `released` (idle) -> `loaded` (next call); the text session, the CLIP text
  session and the mapped table stay loaded once created.
- **Child**: `not running` -> `running` -> `not running`. At most one per data directory.
- Not allowed: a build started by anything but the startup task holding the lock; two builds
  of one model; a status file changed by anything but the task; a call that waits for a build;
  `onnx` -> `torch` in a process; a ready directory deleted while a session maps it.

### 4. Data read and written

- `<model_cache_dir>/onnx/1/` (`model_cache_dir` is `<intelligence data dir>/models`, so
  `data/addons/intelligence/models/onnx/1/`) holds `.lock`, `.tmp-*`, `<name>.status.json` and
  `<name>/`. The startup task writes there, and its children write only into `<tmp>`. The
  encoders read.
- `<name>/` for kind `text`: `model.onnx` (and its external data file if the exporter makes
  one), `tokenizer.json`, `meta.json`. For kind `siglip`: `text_body.onnx`, `tokens.npy`,
  `vision.onnx`, `tokenizer.json`, `meta.json`.
- `meta.json`: `format` (1), `kind` (`text` or `siglip`), `model` (id), `snapshot` (the Hugging
  Face snapshot directory name the child loaded), `onnxruntime` (version), `machine`
  (`platform.machine()`), `files` (name to size in bytes), `dim`, `build_seconds`,
  `lowest_cosine`; for `text`: `pooling` (`mean` or `cls`), `normalize`, `max_seq_length`;
  for `siglip`: `max_length` (64), `image_size`, `resample`, `mean`, `std`. Valid means: all keys
  present; `format`, `kind` (one this phase builds), `model`, `onnxruntime` and `machine` equal
  the current ones; `dim` equals the static table entry for the model; `snapshot` equals the
  directory `refs/main` names in the model's cache folder, when that exists; every listed file
  exists with its size. A cache folder with no `refs/main` skips only the snapshot test.
- `<name>.status.json`: `state` (`building`, `failed`, `rejected`), `reason`,
  `lowest_cosine` (or null), `started` (ISO time), `attempts` (integer), and `versions`
  (`onnxruntime`, `torch`, `transformers`, `sentence_transformers`, `onnx`), read with
  `importlib.metadata` without importing them. It is written atomically (write beside it,
  `os.replace`).
- The Hugging Face cache: read only. The children run offline and write nothing to it.
- `search.db` and the other databases: not touched by this change.
- Disk: 140 to 371 MB for a text model, 1,431 MB for the SigLIP artifact. The directory of a
  model the owner switched away from stays, so switching back needs no build. Other format
  numbers are never deleted by this version.

### 5. External services

None. The children run offline. `onnx` and `ml_dtypes` are image dependencies imported only
by the children.

### 6. Authorization

None. No endpoint is added or changed; the Internal API is untouched.

### 7. Effect on existing features

Every caller of the encoders keeps the same function names and return types: search and
`/find`, Ask retrieval and citations, `tag_knn`, metadata and transcript indexing, frame OCR
and frame-text backfill, `image_query.py` (the one caller outside `workers/` that builds its
own prefix for `embed_texts`), image query search, Visual Index, scene search, CLIP concepts
(`clip_concepts.py` encodes its presets once per process and keeps them), and the `.loft`
fetch's `load_image_model` check (`loft_media.py` lines 302 and 640). Evaluation tools in
`app/evals` import torch themselves. Whisper (CTranslate2), the Haas recogniser (sherpa-onnx)
and OCR (RapidOCR) do not use torch and are untouched. BLIP, the aligner and a legacy
`open_clip` model are not touched, and neither is `ml_imports.py`'s guard against concurrent
first imports: `blip.py` and `aligner.py` import without it today, and that stays. SPEC-ADDON-207's
`vec_clip_frame` table and its int8 scan are not touched. `indexer.py` still calls
`check_idle_unload`.

A model change (`embedding-overrides.json`) rebuilds the text index on the torch path at that
start, as today, because the new model has no artifact yet; the process that builds one switches to it for the
calls after the build.

Tests that pin the state this change moves are rewritten to keep what they guard:
`tests/test_clip_image_idle_unload.py` (SPEC-ADDON-049 I6, now over the vision session as well
as the full model), `tests/test_ml_imports.py`, and the `SentenceTransformer` fakes in
`tests/conftest.py`. The pull request names the property each keeps.

### 8. Error behavior

An operator sees, per model: one INFO line when the build installs an artifact (the outcome,
`build_seconds`, `lowest_cosine`); one WARNING for each build outcome `rejected`, `failed` and
`not_cached`, and for a model that is not to be retried or fails the gate (the reason, the
status file contents or the gate figure); one INFO line, from the first call in any process that
switches an encoder, `backend=onnx` with `build_seconds` and `lowest_cosine` from `meta.json`;
and one WARNING per process and encoder when the first session cannot be created
(`backend=torch`). A model skipped because it is unsupported, and a process that lost the lock,
are one INFO line each. A user sees nothing, and a
failed build never fails a request.

### 9. User-visible behavior

- Search results come from vectors that agree with the torch path to cosine 0.99999 (see the
  Summary for what that does and does not promise).
- After the upgrade the first process behaves as before while the artifacts build (about 10
  seconds a model on the development machine; the machine needs 3.5 GiB of available memory
  and 4 GiB of free disk for it, on top of the server's own use); the next process is lighter.
  Nothing a user does changes, and no request waits.
- The intelligence container uses less memory in a process that has not run a BLIP caption
  (on by default for every new picture and for a video's first frame) or an alignment, and only
  once both phases are in. With one of them it keeps the 0.4 GB torch floor until the follow-up
  specification.
- The models directory grows by 0.14 to 1.8 GB depending on the models. A machine that cannot
  spare the disk or the memory of item 3 for the build stays as it is.
- One new setting, `models.onnx_encoders` (bool, default true; the strings `true` and `false`
  are accepted as bools, any other value is a WARNING and the default). Documentation: the
  pages and lines in the Phases table.

### 10. Non-functional

- Memory. R-5 measures, with the default models, in a process with no BLIP caption or
  alignment run, after one text query and one CLIP query on the torch path and then on the ONNX
  path, in the same container: the idle RSS, the peak RSS of one batch of 32 rows of
  the longest passage the indexer produces, and of one 2,500-token passage. Pass line for both
  phases merged: idle RSS on the ONNX path at most 0.9 GB. 221 alone has no pass line (Summary).
  The build child peaks at 1.9 to 2.7 GB for the measured models and runs alone.
- Time. A query is no slower than today (47 ms to 2 ms; 140 ms to 59 ms). The ONNX vision
  tower measured 245 ms a frame against 222 ms. Bulk text indexing runs on 2 threads where
  torch used every core; R-5 measures passages per second for the default text model on both
  paths on the same machine. Pass line: the ONNX rate is at least half the torch rate; below
  that the owner decides whether the thread count (a constant in `store.py`) is raised.
- Concurrency. The sessions and the loaded `Tokenizer` are shared across the server's threads
  without a lock around inference; the encoder keeps no per-call state on them. Creating a
  session and switching from torch happen under the encoder's own lock, and the idle check of
  `indexer.py` takes only the image encoder's lock and finds it free while sessions of other
  encoders are created.
- Platforms. The numbers come from aarch64 in a container on a Mac. The probes run on the
  user's own machine at build time, and `meta.json` pins the machine type and the
  `onnxruntime` version, so another CPU or a library upgrade rebuilds and is checked again.
- Privacy and cost: no change.

## Probes

Fixed in `app/encoders/probes.py`. Text probes. For a text embedding model each is encoded alone and then all together as one
padded batch, each with the model's query prefix and with its passage prefix. For a SigLIP id
each is encoded alone, without a prefix. The same set is used for every model:

1. `猫が走っているシーン`  2. `Thank you ` (trailing space)  3. `  leading and trailing  `
4. `全角スペース` followed by U+3000, and the same led by U+3000  5. `line one\nline two\n`
6. `👩🏽‍💻 🇯🇵 e\u0301` (an emoji with a modifier and a ZWJ sequence, a flag, a combining mark)
7. `Rewriting the app in SwiftUI を始めた` (mixed script)  8. `2024-12-20 #12 (v1.0)`
9. `The Quick BROWN fox` and its lowercase  10. `` (empty) and ` ` (one space)
11. the sentence `今日は晴れていて、散歩に出かけた。` repeated until it is 2,500 tokens long
for the model's tokenizer.

Image probes (random content from the seed 20261220, built in memory, each encoded alone): RGB
640x360 gradient with noise; RGBA with a transparent half; palette (`P`) 100x100; grayscale
(`L`) 300x200; CMYK 128x128; 8x8; 2000x50; 256x256.

## Touch points

All paths are inside the `addons/intelligence` repository unless marked core.

- `app/workers/embedder.py`: the ONNX path next to the torch path; `embed_texts` stays
  prefix-free; the allowlist `_MODEL_DIMS`, `EMBEDDING_DIM` and the prefix rules stay.
- `app/workers/clip.py`: `embed_text_clip`, `embed_image`, `load_image_model`,
  `check_idle_unload`, `unload_full_model`, `_ensure_siglip_text_loaded`,
  `_ensure_siglip_full_loaded`; the support list is the SigLIP entries of `_CLIP_DIMS`
  (`_is_siglip_model` is a prefix test used only to pick the loader); the `open_clip` path is
  not changed. Callers that need no edit and are the surface to test: `loft_media.py` (302,
  640), `indexer.py` (2585), `clip_concepts.py` (131), `image_query.py` (147; `embed_image` at 266), and the `embed_image` callers `clip.py` (1265, 1310, 1439), `loft_media.py` (396).
- `app/workers/ml_imports.py`: called only by the torch path and the build child.
- New `app/encoders/` with `__init__.py`: `store.py` (paths, lock, `meta.json`, status files,
  validity, the gate, the thread constant), `text.py`, `siglip.py` (222), `probes.py`,
  `runner.py` (the startup task, with its spawn, clock, free-disk, memory and library-version
  readers as module functions a test can patch), `build.py` (the child's entry), and `_real.py`
  (the only place that creates sessions and the only module besides `build.py` that imports
  `onnxruntime`, `tokenizers`, `onnx`, `torch` and the exporter; those imports are inside the
  functions that need them, never at the top, because the server imports `_real.py`).
- `app/main.py`: starting the task after the databases are ready, and its cleanup at shutdown.
- `app/config.py`, `search-config.yml.example`: `models.onnx_encoders`, with the bool parse of
  item 9 (`ModelConfig(**...)` coerces nothing today).
- `requirements.txt`: `onnx` and `ml_dtypes`, pinned (opset 17, the TorchScript exporter, as the
  measured build used).
- `tests/`: store, status-file, lock, gate, runner and encoder tests over fakes (a numpy fake
  session and a fake tokenizer passed in); the import-hygiene test; the rewritten tests named
  in item 7; `conftest.py` stubs `tokenizers` and `onnx` as it stubs `onnxruntime`;
  `test_listing_call_inventory.py` (SPEC-ADDON-001 I7), whose table gains the one
  directory listing of the `.tmp-*` cleanup (reading `refs/main` is a file read). Tests that read
  `search-config.yml.example` (`test_image_ocr_status.py:168`,
  `test_spec_addon_144_scene_fill.py:317`) are checked.
- Core: `docs/addons/intelligence.md`, `docs/getting-started/installation.md`,
  `docs/reference/configuration.md` (lines in the Phases table), core's `docs/specs/INDEX.md`,
  and the `addons/intelligence` submodule pointer.
- Files written on a user's machine: `<model_cache_dir>/onnx/`.
- Rules passed through: `.claude/rules/backend-conventions.md` (`import app.config as config`,
  atomic writes with `os.replace`), `.claude/rules/design-decisions.md` ("Addons:
  implementation discipline": no core code changes; compose files are not edited).
- No protected path is edited. `addons/intelligence/Dockerfile` and `Dockerfile.test` are not
  edited. The test image has no `torch`, `onnxruntime` or `tokenizers`, so CI runs the logic
  over fakes, and `_real.py` and `build.py` are the lines CI cannot reach. The coverage floor
  lives in the CI step (`PYTEST_ADDOPTS`, as `pytest.ini:10-14` says), and the population rules
  in `.coveragerc` and `scripts/check-coverage-population.py` (the script is duplicated in sibling
  repositories); the floor tolerates a fall of 0.0108 points only. A few hundred lines that CI
  cannot reach therefore need one of: (a) listing `build.py` and the session-constructing lines
  of `_real.py` in `.coveragerc`'s omit list (and in the population script and its sibling
  copies), (b) running them in CI by editing `Dockerfile.test` (CRITICAL), (c) lowering the
  floor in the CI step (CRITICAL). This is the human's decision (question in the approval
  request); `_real.py` is kept to the session constructors and the exporter calls either way.

## Invariants

I1. (221 for the text probes, 222 for the SigLIP probes) An artifact is installed only when
its ONNX encoder returns, for every probe in the Probes section, a vector whose cosine with the
torch path's is at least 0.99999; a build that misses one probe installs nothing under the
model's directory name and writes status `rejected`.
I2. (221) `embed_texts` adds no prefix; `embed_query(t)` equals row 0 of `embed_texts` of the
query prefix plus `t`, and `embed_passages` likewise with the passage prefix; a text with
whitespace that `str.strip()` removes at the ends of the prefixed string (U+3000 and a newline
included) gives the same vector as without it, to cosine 0.99999.
I3. (221) For any list of texts, each result row is in the order of the input and equals, to
cosine 0.99999, the result of encoding that text alone; the same holds for lists longer than 32
rows, lists whose padded size passes 16,384 tokens, and duplicates; and no call of the session
receives more than 32 rows or more than 16,384 padded tokens, except one row that is longer
than that on its own.
I3b. (221, 222) Calls made at the same time from several threads, with items of different
lengths (texts; single images; CLIP queries), return what the same calls made one after another
return, to cosine 0.99999.
I4. (221, 222) With a ready artifact, startup leaves the same vector tables, the same
dimensions and the same rows queued for re-embedding as with `models.onnx_encoders` false: no
vector is rewritten, queued or deleted because of the encoder, and no table or column is added;
and an artifact whose `dim` differs from the static table entry is not ready.
I5. (221, 222) A session is created only from a directory that is valid by item 4, and a build
that stops at any step leaves nothing under a model's directory name.
I6. (221, 222) A call made while the artifact is not ready, or with the model unsupported,
`models.onnx_encoders` false, or the build failed, rejected or skipped, returns what the code
before this change returns for the same input and does not wait for any build; startup
completes, and the first request is answered, without waiting for any build.
I6b. (221, 222) A build starts only when the volume has at least 4 GiB free and the memory
available is at least the figure of item 3 for the model; when it does not start, nothing is
written or deleted under `onnx/1/` except `onnx/1/` and `.lock` themselves, the leftover
`.tmp-*` cleanup, and the deletion of a status file that sits beside a ready directory; and a
ready directory is never deleted or rebuilt by any start.
I7. (221, 222) Only the startup task, holding `.lock`, starts a child, one at a time per data
directory, and only it creates, rewrites or deletes anything under `onnx/1/` (a child writes
only into its own `<tmp>`); an encoder call starts no process and writes nothing there; no
deletion reaches outside `onnx/1/`; the Hugging Face cache is not written by the build.
I7b. (221, 222) After a clean shutdown, or after the task raises, no child is running, no
`.tmp-*` remains, the lock is released, and a status that read `building` has the `attempts` it
had before that build.
I8. (221, 222) A model whose status is `rejected`, or `failed` or a leftover `building` with `attempts` of 3
or more, is not built by a start whose `onnxruntime`, `torch`,
`transformers`, `sentence-transformers` and `onnx` versions equal those the status file records;
when any of them differs the status is read as absent; a `failed` status or a leftover
`building` below 3 attempts is built again at the next start that passes the gate and the lock.
I9. (221, 222) Every ONNX Runtime session created by `app/encoders/` has the CPU memory arena
and the memory pattern disabled and 2 intra-op threads; while an encoder is on ONNX it has at
most one session (the vision session being none while released), and no torch model of that
encoder is loaded again in the process.
I9b. (221, 222) `models.onnx_encoders` is true only for the bool true or the string `true` and
false only for the bool false or the string `false`, any other value giving a WARNING and true;
`EMBEDDING_DIM` takes `dim` from `meta.json` when the ONNX text encoder loads (checked with a
model whose dimension is not the starting value 384).
I10. (221, 222) In a fresh interpreter that imports the real modules with the artifact ready,
`models.blip` empty and no alignment job, and calls each encoder of the phase (221: `embed_query`
and `embed_passages` and no CLIP call; 222: also `embed_text_clip` and `embed_image`), none of
`torch`, `transformers`, `sentence_transformers`, `onnx` and `ml_dtypes` is in `sys.modules`.

How each is checked. CI has no `torch`, `onnxruntime` or `tokenizers`, and `conftest.py` stubs
`torch` and `transformers`, so CI checks over fakes (a numpy fake session, a fake tokenizer):
I2 and I3's order, split and prefix rules; I3b's concurrency; I4 to I9b; and a static check
that no module of `app/encoders/` imports a heavy library at the top. R-5 checks I1, the
numeric parts of I2 and I3, and I10 with the real libraries, by a script in a fresh interpreter
inside the intelligence container, and by the server's RSS.

## Revises

SPEC-ADDON-049 I6. `search_images` and `find_segments` called without the new arguments return the same results in the same order as before that change, except that hits whose scores differ by less than 0.0045 may swap and a hit whose score is within 0.0045 of a score floor may fall on the other side of it (SPEC-ADDON-222 I1), and `/search`, `/search/images` and `/search/scene-segments` answer as before under that same exception, scores differing by at most 0.0045 and the score-dependent gates (`score_cutoff_margin`, `score_gap_threshold`, `score_cutoff_ratio` and the flat-set test) being allowed to fall on the other side of their threshold within that margin; the SigLIP image encoder (the full model on the torch path, the vision session on the ONNX path) is released after `clip_image_idle_unload` idle seconds and never while an `embed_image` call runs, the next `embed_image` after a release returns a vector equal, to cosine 0.99999, to the one before it for the same image, and the text encoder is never released by it; the release of the torch full model when the image encoder switches to ONNX drops only the module's reference, and a call in flight keeps its own and finishes.

## Checked, no action

- **int8, or fp16 for the table.** int8 is measured and rejected above. An fp16 token table
  would halve 750 MB on disk but was not measured against the probes; it can be a later format
  number.
- **Waiting for a build instead of taking the torch path.** A search is cut at 28 to 30 s by
  core's proxy, an image query holds its single slot (SPEC-ADDON-049 I12) and a fetch its
  single slot (SPEC-ADDON-117), and a wait longer than the build leaves the encoder on torch for
  the whole process. Never waiting avoids all of them: the cost is that the first process after
  the upgrade keeps torch.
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
- **A kernel kill of the server during the first build.** The gate is read once before each
  build, so a server that grows after it can still be the process the kernel kills; that is
  the killed-server row of the failure table, and three such starts stop the retries.
- **Two stacks on one `data/` running different images.** Different `onnxruntime` versions or
  machines would judge each other's directory invalid and rebuild alternately. Two stacks on
  one `data/` are not supported (CLAUDE.md), and the lock keeps the damage to one pass.
- **A truncation probe at `max_seq_length`.** 8,192 and 32,768 tokens would take minutes of
  torch time to exceed; the encoder truncates with the same rule and chunks are about 1,000
  characters. A single row longer than the 16,384-token batch cap is a batch of one.
- **Sessions of OCR, sherpa-onnx and faster-whisper's VAD.** They are not created by
  `app/encoders/`, so I9 does not reach them.
- **A model unsupported by name but loadable by the builder.** The `e5` prefix fallback in
  `embedder.py` is for an out-of-allowlist override that the admin API does not admit; it is
  not a supported model here and takes the torch path.
- **A status endpoint showing the backend.** The log lines are enough for the operator and for
  R-5; an endpoint would need `docs/reference/api.md` and a second look at the Internal API
  rules.
- **The unguarded first import of `transformers` by `blip.py` and `aligner.py`.** Not made worse
  by this change; `ml_imports.py` keeps guarding the encoders' torch path.
- **A latent bug in the torch path.** `_ensure_siglip_full_loaded` in `clip.py` assigns
  `_siglip_full_last_used` without declaring it global, so a fresh load keeps the old
  timestamp. It is outside this change; the ONNX session stamps its own last-use time (item 10).
- **A Hugging Face snapshot that changes every start.** `meta.json` records the snapshot name
  and a different one in the cache makes the artifact not ready; a repository that moved once
  is rebuilt once, and one that changed at every start is not a case that exists.
