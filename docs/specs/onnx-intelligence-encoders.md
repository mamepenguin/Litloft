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
the torch floor, and every user of the addon pays it. Adding memory is not a fix: that was the
owner's decision when SPEC-ADDON-207 moved the scene vectors to int8, because Litloft must run
on smaller machines than the one it was written on.

This change moves the two encoders that every search and every index job uses onto ONNX
Runtime, in two pull requests:

- **SPEC-ADDON-221, text embedding.** `embed_query`, `embed_passages` and `embed_texts` run an
  ONNX copy of the configured text embedding model, for the five models the allowlist in
  `app/workers/embedder.py` admits (ruri-v3 30m, 130m, 310m; granite-embedding 97m, 311m;
  all a Transformer followed by mean or CLS pooling).
- **SPEC-ADDON-222, SigLIP 2.** `embed_text_clip` and `embed_image` run ONNX copies of the
  text tower and the vision tower, for the four SigLIP 2 ids in `_CLIP_DIMS`. The text
  tower's token table is 750 MB of its 1,077 MB, and a query reads a few dozen rows of it, so
  the table stays a memory-mapped array outside the graph.

Each ONNX copy (an "artifact") is built once on the user's machine, in a one-shot child
process that starts from the server's startup task, from the model files already in the
Hugging Face cache. It is installed only if it reproduces the torch encoder's vectors on a
fixed set of probes (cosine at least 0.9999). The vectors are the same as before, so nothing
in the index is rewritten.

**No call ever waits for a build.** A call that finds a ready artifact uses it. A call that
does not, uses the in-process torch code exactly as today. So the first process after the
upgrade behaves as today while the build runs (about 10 seconds a model), switches to ONNX
for the calls after it, and releases the torch model it had loaded. The torch library itself
stays imported until the process restarts; the next start is torch-free for these two
encoders. A model that cannot be converted, fails the probes, or cannot be built on a small
machine keeps running on torch, so the worst case is no change.

What this change does not do: BLIP captioning, WhisperX alignment and any legacy `open_clip`
model still import torch in the server process, when they are first used. Moving them into a
separate child process, and with it making the whole server torch-free, is a later
specification: the review of this one showed it needs its own design (a request protocol, a
handle for the decoded waveform, what each caller gets when the child dies, how job scopes
keep models loaded). Until then, a process that has run a BLIP caption or an alignment holds
the torch floor (about 0.4 GB) as today.

Measured 2026-12-20, fresh process, 2 intra-op threads, ONNX Runtime 1.21.0 with the CPU
memory arena disabled (the arena alone cost 280 MB for the SigLIP text body: 718 MB to 440 MB):

| Encoder | torch (now) | ONNX fp32 | Query time |
|---|---|---|---|
| text, `ruri-v3-30m` | 654 MB | 337 MB | 47 ms to 2 ms |
| SigLIP 2 text tower | 1,078 MB | 440 MB (body 327 MB + mapped table) | 140 ms to 59 ms |
| SigLIP 2 vision tower | not isolated | 354 MB file | 222 to 245 ms per frame |

Building an artifact needs torch, `onnx` and the model in one process. Measured the same day,
one artifact per process:

| Artifact | Time | Peak RSS |
|---|---|---|
| `ruri-v3-30m` text | 9 s | 1,865 MB |
| SigLIP 2 text | 7 s | 2,706 MB |
| SigLIP 2 vision | 6 s | 2,192 MB |

(Doing all three in one process peaked at 3,679 MB, so each artifact is built by its own
process.) The three artifacts take 1,572 MB on disk.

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

int8 quantisation was measured and rejected: on queries whose verbatim text exists in the index
it kept 93% of the matches the torch path found, lost all of them for 4 of 105 queries, and
moved a fifth of the top-10 (overlap 0.81). Only fp32 is built.

## Required items

### 1. Normal flow

**Build (221 for the text model, 222 for the CLIP model).**

1. At startup, after the databases are ready and when `models.onnx_encoders` is true (the
   default), a background task goes through `models.text_embedding` and then `models.clip`,
   one model at a time. A model that is not in the supported tables (the five text ids in
   `_MODEL_DIMS`, the four SigLIP ids that `_is_siglip_model` accepts) is skipped by name,
   without starting a process.
2. Under `<model_cache_dir>/onnx/<format>/` (the format is `1`), the task first deletes
   leftover `.tmp-*` directories. It then looks at the model's directory
   `<model id with "/" as "--">/` and at its status file `<model id with "/" as "--">.status.json`:
   - **ready**: the directory has a `meta.json` whose model id, format number,
     `onnxruntime` version and `platform.machine()` equal the current ones, and whose listed
     files all exist with the recorded sizes. Nothing to do.
   - **not to be retried**: the status file says `failed`, `rejected` or `interrupted`, and
     its recorded versions of `onnxruntime`, `torch`, `transformers`, `sentence-transformers`
     and `onnx` equal the current ones. One WARNING says so and how to retry (delete the file).
     A status file that says `building` is the trace of a build that was killed (an
     out-of-memory kill, a power loss): it is rewritten as `interrupted`.
   - otherwise a directory that exists but is not ready is deleted, and a build starts.
3. A build starts only if the model cache's volume has at least 4 GiB free and at least
   3.5 GiB of memory is available (the smaller of `MemAvailable` and, when the container has a
   limit, the limit minus the current use). Otherwise one WARNING names the figure, nothing is
   written, and the next start tries again.
4. The task writes the status file as `building` (with the start time and the library
   versions), then runs the one-shot child, one per part: `python -m app.encoders.build --part
   <text | siglip-text | siglip-vision> --model <id> --out <tmp>`, started with
   `subprocess` (never `fork`, which would copy ONNX Runtime's threads), with
   `HF_HUB_OFFLINE=1`, a limit of 600 seconds, and its output captured into the log. A
   SigLIP 2 artifact has two parts, built one after the other into the same `<tmp>`.
5. The child loads the model from the Hugging Face cache with the same loader the server uses
   today (the SentenceTransformer's own Transformer module for text; `SiglipTextModel` and
   `SiglipVisionModel` for SigLIP), exports to `<tmp>`, and reads from the model's own files
   what the encoder will need: pooling mode, normalisation, `max_seq_length`, the dimension,
   the image size, resample, mean and std. It then encodes the probes (below) with the torch
   path and with the files it just wrote through the same code the server runs, and compares.
6. When every part passes, `meta.json` is written into `<tmp>` as the last file, and `<tmp>`
   is renamed to the model's directory in one `os.replace`. The status file is deleted.
   When any part fails or misses a probe, `<tmp>` is deleted and the status file is rewritten
   as `failed` or `rejected` with the reason and the lowest cosine. An INFO line records the
   outcome, the time and the lowest cosine.
7. The task ends after the last model. At shutdown a build in progress is terminated, its
   `<tmp>` and its status file are deleted.

**Encode (221, 222).**

8. `embed_texts` takes strings that already carry their prefix, and adds none. It strips each
   (Python `str.strip()`, as `SentenceTransformer` does), tokenises with `tokenizers`,
   truncates to `max_seq_length` keeping the special tokens, runs the texts in batches of at
   most 32 sorted by length with padding to the longest of the batch and an attention mask,
   pools as `meta.json` says, and returns the rows in the input order, L2-normalised, float32.
   `embed_query` (still behind its LRU cache) and `embed_passages` add the model's query or
   passage prefix once and call it. Padding and truncation are done by the encoder on each
   call; the `Tokenizer` object is not changed after it is loaded.
9. `embed_text_clip` (still behind its LRU cache) tokenises the query to 64 ids padded and
   truncated as the processor does, looks the ids up in the memory-mapped token table, and runs
   the body session. `embed_image` converts to RGB, resizes to the size with the resample in
   `meta.json`, scales to 0..1, normalises with the mean and std in `meta.json`, and runs
   the vision session. Both return L2-normalised float32 vectors.
   `memory.clip_image_idle_unload` releases the vision session as it releases the full
   model today, never during an `embed_image` call.
10. `EMBEDDING_DIM` and `CLIP_DIM` are set from `meta.json` when an ONNX encoder loads, and keep
    their static values before. Every session is created with the CPU memory arena and memory
    pattern disabled and 2 intra-op threads.

**Which path a call takes (221, 222).**

11. Each call looks at whether its model's artifact is ready. If so, it uses ONNX. If not, it
    uses the torch code that exists today. The first call after an artifact becomes ready loads
    its session and releases the torch model object of that encoder (the module globals are set
    to `None`). The path never goes from ONNX back to torch within a process.

### 2. Failure cases

| Step | What goes wrong | What happens |
|---|---|---|
| Start | `models.onnx_encoders` is false | no task, no artifact is loaded, every call takes the torch path |
| Start | the model is not in the supported tables (a legacy `open_clip` id, any other name) | skipped by name; torch path as today |
| Build | model files are not in the Hugging Face cache | the child cannot load them offline; status `failed`, reason `model not cached`; the server's own loader downloads them on first use as today, and the next start builds |
| Build | not enough free disk or memory (item 3) | WARNING, no status file; torch path; retried next start |
| Build | the export raises, `onnx` is missing, or the disk fills | `<tmp>` deleted, status `failed` with the reason |
| Build | a probe is below 0.9999 | `<tmp>` deleted, status `rejected` naming the probe and its cosine |
| Build | the child exceeds 600 s | it is killed, `<tmp>` deleted, status `failed` (`timeout`) |
| Build | the child or the server is killed (OOM, power) | `<tmp>` and status `building` remain; the next start deletes `<tmp>`, rewrites the status as `interrupted` and does not build again |
| Build | a second model needs a build | builds are strictly sequential: one child at a time |
| Start | `meta.json` missing, unreadable or for another model, format, `onnxruntime` version or machine; or a listed file missing or of another size | not ready; the directory is deleted at that start and rebuilt (subject to a status file) |
| Load | a session cannot be created from a ready directory (corrupt) | WARNING; that encoder takes the torch path for the process; the next start's size check finds the fault and rebuilds |
| Encode | a session raises on one input | the exception reaches the caller as the torch path's would; no per-call fallback |
| Call | the artifact is not ready, or is being built | the torch path answers at once; nothing waits |

### 3. States

- **Artifact, per model**, changed only by the startup task (and the shutdown, step 7):
  `absent` -> `building` -> `ready`; `building` -> `rejected` or `failed`; `building` ->
  `interrupted` (found at the next start); `ready` -> `absent` (the start-time check fails and
  deletes it). `rejected`, `failed` and `interrupted` go back to `absent` only when the
  library versions change or the status file is deleted by hand.
- **Encoder path, per model, per process**: `torch` -> `onnx` once the artifact is ready, never
  back. A model with no ready artifact stays `torch` for the process.
- **Child**: `not running` -> `running` -> `not running` (finished, killed after 600 s, or
  terminated at shutdown). At most one.
- Not allowed: a build started by anything but the startup task; two builds at once; a call
  that waits; `onnx` -> `torch` in a process.

### 4. Data read and written

- `<model_cache_dir>/onnx/1/<model>/`, `<model>.status.json`, `.tmp-*`: written by the startup
  task and its child, read at start and by the encoders. `model_cache_dir` is
  `<intelligence data dir>/models`, so the files are under
  `data/addons/intelligence/models/onnx/1/`. The three default artifacts take 1,572 MB
  (SigLIP token table 750 MB, SigLIP text body 327 MB, vision 354 MB, `ruri-v3-30m` 140 MB;
  371 MB for granite 97m).
- The Hugging Face cache: read only. The child runs offline and writes nothing to it.
- `search.db`, `data.db` and every vector table: not touched. The ONNX path writes vectors of
  the same dimension, normalised the same way.
- Leftovers: `.tmp-*` is deleted at the next start; the directory of a model the owner
  switched away from stays, so switching back needs no build; other format numbers are never
  deleted by this version.

### 5. External services

None. The child is offline. `onnx` and `ml_dtypes` are image build dependencies.

### 6. Authorization

None. No endpoint is added or changed; the Internal API is untouched.

### 7. Effect on existing features

Every caller of the encoders keeps the same function names and return types: search and
`/find`, Ask retrieval and citations, `tag_knn`, metadata and transcript indexing, frame OCR
and frame-text backfill, image query search, Visual Index, scene search, CLIP concepts and
the `.loft` fetch's `load_image_model` check. Evaluation tools in `app/evals` import torch
themselves. Whisper (CTranslate2), the Haas recogniser (sherpa-onnx) and OCR (RapidOCR) do
not use torch and are untouched. BLIP, the aligner and a legacy `open_clip` model are not
touched. SPEC-ADDON-207's `vec_clip_frame` table and the int8 scan are not touched.

Tests that pin the state this change moves are rewritten to keep what they guard:
`tests/test_clip_image_idle_unload.py` (SPEC-ADDON-049 I6, now over the vision session as
well as the full model), `tests/test_ml_imports.py`, and the `SentenceTransformer` fakes in
`tests/conftest.py`. The property each keeps is named in the pull request.

### 8. Error behavior

An operator sees, per model, one INFO line when an artifact becomes ready (`backend=onnx`,
build seconds, lowest probe cosine) or one WARNING when a model stays on torch (`backend=torch`
and the reason from item 2, or the status file). A user sees nothing. A failed build never
fails a request.

### 9. User-visible behavior

- Search results are the ones the torch path returns, to cosine 0.9999 per vector.
- After the upgrade the first process behaves as before while the artifacts build (about 10
  seconds a model on the development machine, using 2 to 3 GB for that time); the next
  process is lighter. Nothing a user does changes, and no request waits.
- The intelligence container uses less memory once no BLIP caption or alignment has run in
  the process; with them it keeps the 0.4 GB torch floor until the follow-up specification.
- The models directory grows by 1.2 to 1.5 GB. A machine that cannot spare 4 GiB of disk or
  3.5 GiB of memory for the build stays as it is.
- One new setting, `models.onnx_encoders` (bool, default true). Documentation: the pages and
  sentences in the touch points.

### 10. Non-functional

- Memory. With the default models built and no BLIP caption or alignment run in the process,
  the server process at idle after one text query and one CLIP query is expected to be about
  0.8 GB (337 + 440 MB, sharing one ONNX Runtime) against about 1.7 GB now; R-5 records the
  real figure. The build child peaks at 1.9 to 2.7 GB (summary table) and runs alone.
- Time. A query is no slower than today (47 ms to 2 ms; 140 ms to 59 ms). Indexing throughput
  is not a goal: the ONNX vision tower measured 245 ms a frame against 222 ms.
- Concurrency. Sessions and the loaded `Tokenizer` are shared across the server's threads
  without a lock around inference; the encoder keeps no per-call state on them.
- Platforms. The numbers come from aarch64 in a container on a Mac. The probes run on the
  user's own machine at build time, and `meta.json` pins the machine type and the
  `onnxruntime` version, so another CPU or a library upgrade rebuilds and is checked again.
- Privacy and cost: no change.

## Probes

Fixed in `app/encoders/probes.py`. Text probes (each with the query prefix and with the
passage prefix of the model; the SigLIP query probes without):

1. `猫が走っているシーン`  2. `Thank you ` (trailing space)  3. `  leading and trailing  `
4. `全角スペース` followed by U+3000  5. `line one\nline two\n`  6. an emoji and a ZWJ
sequence  7. `Rewriting the app in SwiftUI を始めた` (mixed script)  8. `2024-12-20 #12 (v1.0)`
9. UPPER and lower case `The Quick BROWN fox`  10. a Japanese text of about 2,500 tokens.

Image probes (seeded, built in memory): RGB 640x360 gradient with noise; RGBA with a
transparent half; palette (`P`) 100x100; grayscale (`L`) 300x200; CMYK 128x128; 8x8; 2000x50;
256x256.

## Touch points

All paths are inside the `addons/intelligence` repository unless marked core.

- `app/workers/embedder.py`: the ONNX path next to the torch path; `embed_texts` stays
  prefix-free; the allowlist `_MODEL_DIMS`, `EMBEDDING_DIM` and the prefix rules stay.
- `app/workers/clip.py`: `embed_text_clip`, `embed_image`, `load_image_model`,
  `check_idle_unload`, `unload_full_model`, `_ensure_siglip_text_loaded`,
  `_ensure_siglip_full_loaded`; the `open_clip` path is not changed.
- `app/workers/ml_imports.py`: called only by the torch path and the build child.
- New `app/encoders/`: `store.py` (paths, `meta.json`, status files, validity), `text.py`,
  `siglip.py`, `probes.py`, `runner.py` (the startup task), `build.py` (the child's entry).
- `app/main.py`: starting the task after the databases are ready, and terminating the child at
  shutdown.
- `app/config.py`, `search-config.yml.example`: `models.onnx_encoders`.
- `requirements.txt`: `onnx` and `ml_dtypes`, pinned; only the build child imports them.
- `tests/`: gate, store and status-file tests over fakes; import-hygiene test in a fresh
  interpreter; the rewritten tests named in item 7.
- Core: `docs/addons/intelligence.md` (line 129, "The first start downloads the ML models":
  the build and the disk; lines 239 and 838, where the text and CLIP query encoders "stay
  resident": the new meaning; the `models` and `memory` key lists around lines 830 to 838:
  `models.onnx_encoders`; line 906, the out-of-memory row: the build's 3.5 GiB requirement and
  how to retry a rejected model), `docs/reference/configuration.md` (the `models` row), core's
  `docs/specs/INDEX.md`, and the `addons/intelligence` submodule pointer, twice.
- Files written on a user's machine: `<model_cache_dir>/onnx/`.
- Rules passed through: `.claude/rules/backend-conventions.md` (`import app.config as config`,
  atomic writes with `os.replace`), `.claude/rules/design-decisions.md` ("Addons:
  implementation discipline": no core code changes; the compose files are not edited).
- No protected path is edited. `addons/intelligence/Dockerfile` and `Dockerfile.test` are not
  edited: CI checks the logic with fakes, and the checks that need the real libraries (the
  probes themselves, the import hygiene on a real build) run in R-5 and at every build on the
  user's machine.

## Invariants

I1. (SPEC-ADDON-221 for the text probes, SPEC-ADDON-222 for the SigLIP text and image probes) An
artifact is installed only when its ONNX encoder returns, for every probe in the Probes section,
a vector whose cosine with the torch path's is at least 0.9999; a build that misses one probe
installs nothing, writes status `rejected`, and the model keeps answering from the torch path.
I2. (221) `embed_texts` adds no prefix, `embed_query` and `embed_passages` add the model's
prefix once, and the vector for a text is the same with or without whitespace that
`str.strip()` removes at the ends of the prefixed string (U+3000 and a newline included).
I3. (221, 222) For any batch, `embed_texts` returns its rows in the order of the input, and each
row, and each `embed_image` and `embed_text_clip` result, equals (cosine at least 0.9999) the
result of encoding that item alone, and of encoding it while other threads encode items of other
lengths.
I4. (221, 222) Starting the upgraded server against an existing `search.db` writes nothing to it
because of the encoder change: no vector is rewritten, queued or deleted, no table or column is
added, and the embedding and CLIP dimension checks see the same dimensions as before, so no
purge or reset runs.
I5. (221, 222) An artifact is loaded only from a directory whose `meta.json` names the
configured model, the format number, the running `onnxruntime` version and machine type and
whose files all have the recorded sizes; a directory without such a `meta.json` is never
loaded, and a build, interrupted at any point, leaves nothing under a model's directory name.
I6. (221, 222) When there is no ready artifact, or the model is unsupported, `models.onnx_encoders`
is false, or the build failed, was rejected or was skipped, a call returns exactly what the code
before this change returns for the same input, returns at once, and the server stays up.
I7. (221, 222) Only the startup task starts a build, one child at a time; a search, an image
query, an index job or any encoder call starts no process and creates no file or directory.
I8. (221, 222) A model whose status is `failed`, `rejected` or `interrupted` is not built again
by a start whose `onnxruntime`, `torch`, `transformers`, `sentence-transformers` and `onnx`
versions equal those the status file records, and is built again when any differs.
I9. (221, 222) Every ONNX Runtime session created by `app/encoders/` has the CPU memory arena
and the memory pattern disabled and 2 intra-op threads.
I10. (221, 222) In a fresh interpreter, with the artifact ready, after startup and a call of
each encoder of that phase (text: `embed_query`, `embed_passages`; CLIP: `embed_text_clip`,
`embed_image`), none of `torch`, `transformers`, `sentence_transformers` and `onnx` has been
imported by the server process on account of that phase's encoders.

## Revises

SPEC-ADDON-049 I6. `search_images` and `find_segments` called without the new arguments return
the same results, in the same order with the same scores, as before that change, and
`/search`, `/search/images` and `/search/scene-segments` answer exactly as before; the SigLIP
image encoder (the full model on the torch path, the vision session on the ONNX path) is
released after `clip_image_idle_unload` idle seconds and never while an `embed_image` call
runs, the next `embed_image` after a release returns a vector equal to the one before it for
the same image, and the text encoder is never released by it.

## Checked, no action

- **int8, or fp16 for the table.** int8 is measured and rejected above. An fp16 token table
  would halve 750 MB on disk but was not measured against the probes; it can be a later format
  number.
- **Waiting for a build instead of taking the torch path.** The review raised that a search
  is cut at 28 to 30 s by core's proxy, that an image query holds its single slot
  (SPEC-ADDON-049 I12) and a fetch its single slot (SPEC-ADDON-117), and that a wait longer
  than the build would leave the encoder on torch for the whole process. Never waiting avoids
  all of them: the cost is that the first process after the upgrade keeps torch.
- **Moving BLIP and WhisperX alignment out of the server process.** A later specification. The
  review found what it must settle: the wire format for images and the decoded waveform
  (about 230 MB an hour), a handle that survives across `align_segment` calls, the outcome each
  caller gets when the child dies (`blip.generate_caption` returns `None` and its caller
  stores nothing and does not retry; `align_span`'s outcomes decide whether an utterance is
  tried again, SPEC-ADDON-070 I13), idle exit against a held job scope, and which of
  `blip_idle_unload` and a new key rules.
- **Cloud embeddings for the query.** Search must answer without a network round trip and
  without sending the query out, and the index and the query must come from the same model.
  Not part of this change.
- **Unloading torch in place.** Measured: the import alone holds 400 MB that Python does not
  return, and the unload settings cannot reach it.
- **A second compose service for the worker.** `docker-compose.yml` is not edited, and users
  assemble their own override; a one-shot child in the same container needs nothing from them.
- **`fork` for the child.** The server has threads and ONNX Runtime pools; `subprocess` starts
  a clean interpreter.
- **Prebuilt ONNX files shipped with the project.** There is no place to host them and the
  probes make a local build safe. If the 3.5 GiB build requirement keeps small machines on
  torch, shipping is a later change; a lower export peak is another.
- **Why 0.9999.** Every measured agreement is 1.00000 (hidden states differ by 1e-5 or less); the
  bound leaves a hundredfold margin over that and stays well below the 4-decimal rounding of the
  scores that SPEC-ADDON-049 I4 returns.
- **The probe of truncation at `max_seq_length`.** 8,192 and 32,768 tokens would take minutes of
  torch time to exceed; the encoder truncates with the same rule and chunks are about 1,000
  characters.
- **Sessions of OCR, sherpa-onnx and faster-whisper's VAD.** They are not created by
  `app/encoders/`, so I9 does not reach them.
- **A model unsupported by name but loadable by the builder.** The `e5` prefix fallback in
  `embedder.py` is for an out-of-allowlist override that the admin API does not admit; it is not
  a supported model here and takes the torch path.
- **The coverage floor.** The addon's CI fails below the floor; the new code in `app/encoders/`
  is covered by tests over fakes, and the child's one-line entry is the only code it cannot
  reach. This is the pull request's work, not an invariant.
- **A status or endpoint showing the backend.** The log line is enough for the operator and for
  R-5; an endpoint would need `docs/reference/api.md` and a second look at the Internal API
  rules.
- **The ONNX vision tower being no faster than torch.** Indexing throughput is not a goal.
