# The intelligence server runs without torch

SPEC-ID: SPEC-ADDON-221
SPEC-ID: SPEC-ADDON-222
SPEC-ID: SPEC-ADDON-223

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
fp32 copy. So the idle-unload settings (`memory.*_idle_unload`) cannot bring the process
below the torch floor, and every user of the addon pays it. Adding memory is not a fix: that
was the owner's decision when SPEC-ADDON-207 moved the scene vectors to int8, because Litloft
must run on smaller machines than the one it was written on.

This change removes torch from the server process in three steps, each its own pull request:

- **SPEC-ADDON-221, text embedding.** `embed_query`, `embed_passages` and `embed_texts` run
  an ONNX copy of the configured text embedding model (the five models the allowlist in
  `app/workers/embedder.py` admits, all with a Transformer + mean- or CLS-pooling chain).
- **SPEC-ADDON-222, SigLIP 2.** `embed_text_clip` and `embed_image` run ONNX copies of the
  text tower and the vision tower. The text tower's token table is 750 MB of its 1,077 MB, and
  a query looks up a few dozen rows, so the table stays a memory-mapped array outside the
  graph.
- **SPEC-ADDON-223, the remaining torch code.** BLIP captioning, WhisperX alignment, and the
  conversions for the two encoders above run in a separate child process that starts when asked and exits
  when idle. After this step the server process imports none of `torch`, `transformers`,
  `sentence_transformers`, `whisperx` for any supported model.

Each ONNX copy is built once, on the user's machine, from the model the user already has, and
is installed only if it reproduces the torch encoder's vectors on a fixed set of probes
(cosine at least 0.999). The vectors are the same as before, so nothing in the index is
rewritten. A model that cannot be converted, or that fails the check, keeps running on the
current torch code in the server process. That is today's behaviour, so the worst case is no
change.

Measured 2026-12-20, fresh process, 2 intra-op threads, ONNX Runtime 1.21.0 with the CPU
memory arena disabled (the arena alone cost 280 MB for the SigLIP text body: 718 MB to 440 MB):

| Encoder | torch (now) | ONNX fp32 | Query time |
|---|---|---|---|
| text, `ruri-v3-30m` | 654 MB | 337 MB | 47 ms to 2 ms |
| SigLIP 2 text tower | 1,078 MB | 440 MB (body 327 MB + mapped table) | 140 ms to 59 ms |
| SigLIP 2 vision tower | not isolated | 354 MB file | 222 to 245 ms per frame |

Agreement with the torch path, on this machine (aarch64):

- `ruri-v3-30m`: 300 queries made from real transcript chunks, cosine 1.00000 minimum, once
  the input is stripped as `SentenceTransformer` strips it (without that, `"Thank you "`
  scored 0.953: the ONNX graph equalled the model; the difference was the whitespace);
  20 passages of 800 to 1,700 characters, 1.000000.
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

**Build (221, 222).**

1. At startup, after the databases are ready, a background task asks for an artifact for the
   configured `models.text_embedding` and `models.clip`. A model that is not supported has no
   artifact and is left alone.
2. An artifact is ready when `<model_cache_dir>/onnx/<format>/<model-id with "/" as "--">/`
   exists with a `meta.json` whose model id and format number match. Otherwise a build starts;
   only one build runs at a time.
3. The build runs in the child process (item 9 below). It loads the model with the same loader
   the server uses today (the SentenceTransformer's own Transformer module, or the SigLIP text
   and full models), exports to `<model_cache_dir>/onnx/.tmp-<random>/`, and reads the
   preprocessing it will need (pooling mode, normalisation, `max_seq_length`, image size,
   resample, mean and std) from the model's own files into `meta.json`.
4. The child then encodes the fixed probes with the torch path and with the ONNX files through
   the server's own encoding code, and compares. If every probe has cosine at least 0.999, the
   directory is renamed to its final name; `meta.json` is written last, with the lowest
   cosine, the library versions and the build time. Otherwise the directory is deleted and the
   model stays on the torch path.

**Encode (221, 222).**

5. `embed_query` (still behind its LRU cache), `embed_passages` and `embed_texts` add the
   prefix, strip the whole string,
   tokenise with `tokenizers`, truncate to `max_seq_length` keeping the special tokens, run the
   session, pool as `meta.json` says, and return an L2-normalised float32 array, as today.
   Batches are padded to the longest text with an attention mask.
6. `embed_text_clip` tokenises to 64 ids padded and truncated as the processor does, looks the
   ids up in the memory-mapped token table, and runs the body session. `embed_image` converts to
   RGB, resizes and normalises with the values in `meta.json`, and runs the vision session.
   `memory.clip_image_idle_unload` releases the vision session as it releases the full model
   today.
7. All sessions are created with the CPU memory arena and memory pattern disabled.

**When the artifact is not ready (221, 222).**

8. A call that needs an artifact that is being built waits for it, up to 600 seconds. Only the
   startup task starts a build; a request or an index job never does, so a request creates no
   file. If nothing is building and the artifact is not ready, or the build fails, is rejected
   by the probes, or the wait runs out, the call runs on the in-process torch path, and that
   model uses it until the process restarts. A WARNING is logged once per model per process.

**Child process (223; the build in 3 runs on it from 221).**

9. `app/torch_client.py` starts `python -m app.torch_child` with `subprocess` (never `fork`,
   which would copy ONNX Runtime's threads). It sends one request at a time over the child's
   standard input and reads the reply from its standard output; the child's own library output
   goes to standard error. Requests are `build`, `blip_caption` and the aligner calls.
10. The child loads a model on its first request for it, keeps it between requests, and exits
    when `memory.torch_child_idle_exit` seconds (default 300, 0 = never) have passed since its
    last request. The next request starts a new one.
11. `blip.generate_caption` and the aligner's `align_segment`, `align_span` and
    `load_waveform` keep their signatures and call the child. The aligner's job scope
    (`acquire_job`, `release_job`, `job_scope`, `release_all`) keeps its meaning: models stay
    loaded in the child while any job holds the scope.

### 2. Failure cases

| Step | What goes wrong | What happens |
|---|---|---|
| Build | model files missing and offline | the build fails, WARNING, model uses the torch path (which fails the same way it does today) |
| Build | the ONNX export raises, or the `onnx` package is missing | temp directory deleted, WARNING with the reason, torch path |
| Build | a probe is below 0.999 | nothing installed; WARNING names the model, the probe and its cosine; torch path |
| Build | the process is stopped mid-build | a `.tmp-*` directory is left; it is never loaded and is deleted by the next build's cleanup |
| Build | two builds for the same model | the second waits for the first, then finds the artifact ready |
| Load | `meta.json` missing, unreadable, other model id or other format | treated as not ready; rebuilt; a directory with another format number is left alone for an older build |
| Load | an ONNX file is truncated or fails to open | WARNING, the directory is deleted, rebuilt, torch path meanwhile |
| Encode | the session raises on one input | the exception reaches the caller as the torch path's would; no fallback is attempted per call |
| Child | it dies or exceeds its per-request limit | the request fails with an error naming the child; the client kills it; the next request starts a new one; the server keeps running |
| Memory | the machine cannot hold the build's peak | the container may be killed, as it can for any job today; the build runs alone and the artifact is not installed |

### 3. States

- Artifact, per model: `absent` -> `building` -> `ready`, or `building` -> `rejected` (this
  process only; retried at the next start). `ready` -> `absent` when its files fail to open.
- Encoder, per model: `onnx` or `torch`. `onnx` is chosen when the artifact is ready; `torch`
  when it is unsupported, rejected, failed, or the wait timed out. It does not go back during
  a process.
- Child: `not running` -> `running` -> `not running` (idle exit, crash, or shutdown).

### 4. Data read and written

- `models/onnx/<format>/<model>/` under the model cache directory: written by the build, read
  at startup and on use. About 1.2 to 1.5 GB for the default models (SigLIP token table 750 MB,
  body 327 MB, vision 354 MB, text 140 MB for `ruri-v3-30m`, 371 MB for granite).
- The Hugging Face cache: read only. The build never writes to it.
- `search.db`, `data.db`, the vector tables: not touched by this change. The ONNX path reads
  vectors it did not write and writes vectors of the same dimension, normalised the same way.
- Logs.

### 5. External services

None added. The child's model loaders download a missing model from the Hugging Face Hub
exactly as the server's do today. `onnx` and `ml_dtypes` are image build dependencies.

### 6. Authorization

None. No endpoint is added or changed; the Internal API is untouched.

### 7. Effect on existing features

Every caller of the encoders keeps the same function names and return types: search and
`/find`, Ask retrieval and citations, `tag_knn`, metadata and transcript indexing, frame OCR
and frame-text backfill, image query search, Visual Index, scene search and CLIP concepts.
Evaluation tools in `app/evals` keep importing torch themselves. Whisper transcription
(CTranslate2), the Haas recogniser (sherpa-onnx) and OCR (RapidOCR) already do not use torch
and are untouched. A legacy `open_clip` model (`openai/clip-*`, `llm-jp/llm-jp-clip-*`) is not
supported by the builder and runs in the server process as today. `memory.blip_idle_unload`
and `memory.whisper_idle_unload` keep their meaning. SPEC-ADDON-207's `vec_clip_frame` table
and the int8 scan are not touched.

### 8. Error behavior

An operator sees, per model, one INFO line when an artifact becomes ready
(`backend=onnx`, build seconds, lowest probe cosine) or one WARNING when it cannot
(`backend=torch`, reason). A user sees no message. A child failure fails the one caption or
alignment, which the callers already treat as a failed job.

### 9. User-visible behavior

- Search results are the ones the torch path returns, to cosine 0.999 per vector.
- The first start after the upgrade builds the artifacts, which takes minutes (not yet
  measured; the INFO line records it). A search or an index job that needs one waits for it,
  up to ten minutes.
- The intelligence container uses less memory; nothing a user does changes.
- The models directory grows by the sizes in item 4. `docs/addons/intelligence.md` says so.
- One new setting, `memory.torch_child_idle_exit`, in `search-config.yml.example` and
  `docs/reference/configuration.md`.

### 10. Non-functional

- Memory. With the default models built, the server process at idle after one text query and
  one CLIP query is expected to be about 0.8 GB (337 + 440 MB, sharing one ONNX Runtime) against
  about 1.7 GB now; R-5 records the real figure. The child's peak during a build is about
  1.8 GB (a process holding torch and the full SigLIP model measured 1,813 MB) and during BLIP
  or alignment about 1 GB each. The child never runs two requests at once, so it never holds
  more than one of those at a time.
- Time. A query is no slower than today (47 ms to 2 ms and 140 ms to 59 ms measured). Indexing
  speed is not a goal: the ONNX vision tower measured 245 ms a frame against 222 ms.
- Concurrency. ONNX Runtime sessions and `tokenizers` encoders are shared across the server's
  threads without a lock around inference. The child serves one request at a time.
- Platforms. The numbers above come from aarch64 in a container on a Mac. The probes run on
  the user's own machine at build time, so another CPU is covered by the check, not by this
  document.
- Privacy and cost: no change.

## Touch points

All paths are inside the `addons/intelligence` repository unless marked core.

- `app/workers/embedder.py`: ONNX path next to the torch path; the prefix rules, the
  allowlist `_MODEL_DIMS` and `EMBEDDING_DIM` stay.
- `app/workers/clip.py`: `embed_text_clip`, `embed_image`, `load_image_model`,
  `check_idle_unload`, `unload_full_model`, `_ensure_siglip_text_loaded`,
  `_ensure_siglip_full_loaded`; the `open_clip` path is not changed.
- `app/workers/ml_imports.py`: called only by the torch path and the child.
- `app/workers/blip.py`, `app/workers/aligner.py`: call sites keep their signatures; the model
  code moves behind the child.
- New: `app/encoders/` (ONNX text, ONNX SigLIP, artifact store, probes), `app/torch_client.py`,
  `app/torch_child.py`.
- `app/main.py`: the background build at startup, and stopping the child at shutdown.
- `app/config.py`, `search-config.yml.example`: `memory.torch_child_idle_exit`.
- `requirements.txt`: `onnx`, `ml_dtypes`, with pins; the server never imports them.
- `tests/`: parity and gate tests with a tiny randomly initialised model (no download), an
  import-hook test for I8, a child lifecycle test.
- Core, `docs/addons/intelligence.md` and `docs/reference/configuration.md`: the disk note and
  the new setting. Core's `docs/specs/INDEX.md`. The `addons/intelligence` submodule pointer,
  three times.
- Files written on a user's machine: `<model_cache_dir>/onnx/`.
- Rules passed through: `.claude/rules/backend-conventions.md` (`import app.config as config`,
  atomic writes with `os.replace`), `.claude/rules/design-decisions.md` ("Addons:
  implementation discipline": no core code changes, the image's own Dockerfile and the
  compose files are not edited).
- No protected path is edited. `addons/intelligence/Dockerfile` is not edited; the build
  needs only the two packages in `requirements.txt`.

## Invariants

I1. An artifact is installed only when its ONNX encoder returns, for every one of the fixed
probes (Japanese and English, mixed script, leading and trailing whitespace, a newline, an
emoji, a text longer than 2,000 tokens, with and without the model's prefix; for SigLIP also
RGB, RGBA, palette and grayscale images of several sizes and aspect ratios), a vector whose
cosine with the torch path's is at least 0.999; a build that misses one probe installs nothing
and the model keeps answering from the torch path in the server process.
I2. A trailing space or newline on a text never changes the vector the ONNX text encoder
returns for it, and for a model whose prefix is empty neither does a leading one, as the torch
path's strip of the prefixed string makes them.
I3. Starting the upgraded server against an existing `search.db` writes nothing to it because
of the encoder change: no vector is rewritten, queued or deleted, no table or column is added,
and the embedding and CLIP dimension checks see the same dimensions as before, so neither
purge or reset runs.
I4. Each model's artifact is found by its model id and format number only; with
`text_embedding` or `clip` set to a different model, the encoders never read the first model's
files, and a directory whose `meta.json` names another model is not loaded.
I5. A directory under `models/onnx/<format>/` that does not hold a complete, matching
`meta.json` is never loaded, and an interrupted build leaves no directory under a final name.
I6. When a build fails, is rejected, or the wait times out, the encoder returns exactly what
the code before this change returns for the same input, and the server process stays alive.
I7. Every ONNX Runtime session the server creates has the CPU memory arena and the memory
pattern disabled.
I8. (SPEC-ADDON-223) With ready artifacts for the configured models, after startup and one of
each of: a text query, a text passage batch, a CLIP text query, an image embedding, a BLIP
caption and a forced alignment, none of `torch`, `transformers`, `sentence_transformers`,
`whisperx` has been imported in the server process.
I9. (SPEC-ADDON-223) A child that dies or exceeds its per-request limit fails only the request
it was serving; the next request succeeds with a new child. A child with no request for
`memory.torch_child_idle_exit` seconds is no longer running, and `0` never stops it.
I10. A legacy `open_clip` model, or any model the builder does not support, is encoded in the
server process exactly as before, and nothing tries to build an artifact for it.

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
- **Cloud embeddings for the query.** Search must answer without a network round trip and
  without sending the query out, and the index and the query must come from the same model.
  Not part of this change.
- **Unloading torch in place.** Measured: the import alone holds 400 MB that Python does not
  return, and the unload settings cannot reach it.
- **A second compose service for the worker.** `docker-compose.yml` is not edited, and users
  assemble their own override; a child process in the same container needs nothing from them.
- **`fork` for the child.** The server has threads and ONNX Runtime pools; `subprocess` starts
  a clean interpreter.
- **Prebuilt ONNX files shipped with the project.** There is no place to host them and the
  probes make a local build safe. If build time or the 1.8 GB peak turns out to hurt, shipping
  is a later change.
- **WhisperX alignment and BLIP as ONNX.** The aligner needs a re-implementation of the CTC
  trellis and a converted model per language; BLIP needs a hand-written generation loop. Both
  stay on torch, in the child. Removing torch from the image altogether is a later change.
- **Whisper large-v3-turbo and wav2vec2 peaks.** The child and the server together can reach
  about 2 GB while a local Whisper job runs; choosing a smaller model or the cloud is a
  configuration choice, not part of this change.
- **A request waiting for a build.** `POST /search/by-image` answers 503 when `embed_image`
  fails (SPEC-ADDON-049 I1), and a wait of up to ten minutes on the first start after the
  upgrade is the price of not importing torch into the server. Failing at once instead would
  make every search return an error until the artifacts exist, and starting torch in the
  server would give back the memory this change is for.
- **The ONNX vision tower being no faster than torch.** Indexing throughput is not a goal.
- **A status field or endpoint showing the backend.** The log line is enough for the operator
  and for R-5; an endpoint would need `docs/reference/api.md` and a second look at R-1..R-5.
- **Other platforms.** The probes decide at build time on each machine.
- **x86 builds of `onnx`.** The wheels exist for both; the image already installs
  `onnxruntime` for either.
