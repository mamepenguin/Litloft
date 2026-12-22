# Return freed memory to the OS after the OCR engine and the image encoder are released

SPEC-ID: SPEC-ADDON-232

Approval: sha256:9b05df3dd5dc349ccb25ee4b19af0cf18538739e26a1ba074f6b298d0eaea6bb Yuichi Senga 2026-12-22

## Summary

The intelligence server releases its OCR engine and its image encoder after they have
been idle (`memory.ocr_idle_unload`, `memory.clip_image_idle_unload`), but it only drops
the references. glibc keeps most of the freed pages in its own free lists, so the
process's resident memory stays high after the release. The speech-to-text, alignment
and local-transcription releases already follow the reference drop with `gc.collect()`
and `malloc_trim`; the OCR engine and the image encoder do not. This change makes those
releases do the same, so that the pages a release frees are given back to the operating
system.

In a standalone process that built each part with the production factory (the OCR
engine from `ocr._create_engine`, the image session from the encoder's own session
factory), used it on two threads, dropped the reference, ran `gc.collect()` and then
`malloc_trim`, the pages returned were about 190 to 235 MiB for the OCR engine and about
135 to 140 MiB for the ONNX image encoder (three runs each), and `malloc_trim` took 5 to
13 ms. The collection time on the server's own heap was not measured. How much of that
returns in the running server, where other allocations are interleaved with the freed
ones, is measured in the running application (R-5) against a pass line stated under
item 10. Only memory that nothing else still references can be returned; a release that
happens while a job still holds the part returns nothing, and this change does not try
to catch that case (see Checked, no action).

It is for the owner of a home server whose intelligence container is meant to stay small.
No setting, endpoint, event or screen is added, and no release condition changes.

## Names the spec relies on

These are the existing module-level names, which tests arrange and observe.

- `app.workers.ocr`: `_engine` (the engine, or None), `_engine_failed`, `_last_used`
  (monotonic time of the last fetch), `_lock`, `_create_engine`, `_get_engine`,
  `unload_engine`, `check_idle_unload`; the timeout is `settings.memory.ocr_idle_unload`
  (seconds, 0 disables the tick's release).
- `app.workers.clip`: `_onnx_image_session` (the ONNX session, or None), `_onnx_image_calls`
  (calls in flight), `_onnx_image_last_used`, `_clip_image_encoder_lock` (the encoder
  lock, taken without waiting by the tick), `_clip_image_encoder_state` (the backend state
  per model), `_siglip_full_model` (the torch model, or None), `_siglip_image_calls`,
  `_siglip_full_last_used`, `_lock`, `unload_full_model`, `check_idle_unload`; the timeout
  is `settings.memory.clip_image_idle_unload` (seconds, 0 disables the tick's release).
- `app.utils.memory`: `malloc_trim` (existing) and `release_freed_memory` (new).

## Required items

### 1. Normal flow

1. A job uses the OCR engine (picture text, page text, frame text, an image query) or the
   image encoder (picture and frame embeddings). The part is loaded on first use, as today.
2. The idle worker ticks (every 60 seconds). The OCR engine is released when it has gone
   longer than `memory.ocr_idle_unload` without being fetched; the ONNX image session when
   it has gone longer than `memory.clip_image_idle_unload` without a call, none is in
   flight and the encoder lock is free; the torch SigLIP full model on the same timeout
   when none of its calls is in flight. These conditions are today's and do not change.
3. A release drops the reference, leaves every lock it took (`ocr._lock`, `clip._lock`,
   the encoder lock), and only then runs `app.utils.memory.release_freed_memory()`, which
   runs `gc.collect()` and then `malloc_trim`. An explicit `ocr.unload_engine()` or
   `clip.unload_full_model()` that releases a loaded part does the same.
4. The next job that needs the part loads it again, as today.

### 2. Failure cases

- `gc.collect()` or `malloc_trim` raises or cannot run (no glibc): `release_freed_memory`
  swallows it, the other of the two still runs, the release stands, the tick goes on to
  its later checks, and nothing is logged beyond what is logged today.
- A part is in use (the image encoder: a call in flight or the encoder lock held) when the
  tick runs: the tick skips it, as today, and does not collect or trim. The OCR engine has
  no in-flight guard today and gets none here.
- `gc.collect()` runs on the event loop that runs the tick, as the speech-to-text release
  already does. Its cost is bounded by the loop-stall limit under item 10.
- A job still holds the part when it is released (a frame read keeps the engine in a
  local across frames): the collect and trim free nothing for it. Nothing trims later for
  that engine.

### 3. States

- OCR engine: released (never created, or dropped), loaded, or failed (creation raised;
  `_engine_failed`). Allowed transitions: released to loaded on first use, released to
  failed when creation raises, loaded to released on the idle tick or `unload_engine`.
  `failed` has no exit except a process restart; a release call that finds the engine
  released or failed does nothing, and does not collect or trim.
- Image encoder, backend state per model: `not_ready`, `ready`, `onnx`, `torch`. Loaded
  to released is the only transition a release makes, for the ONNX session
  (`_onnx_image_session`) and for the torch model (`_siglip_full_model`) each; it leaves
  the backend state as it is. Other transitions (creating the session, a failed creation
  moving the state to `torch`, the switch to ONNX dropping the torch model) are not
  changed by this spec and do not collect or trim.
- Collecting and trimming are actions at the end of loaded to released and add no state.
- In production the ONNX session and the torch full model are not both loaded for one
  model (the switch to ONNX drops the torch model); a tick that finds both loaded, which
  only a test can arrange, runs one collect and trim per release.

### 4. Data read and written

None. Only process memory is affected. No table, file or cache is read or written.

### 5. External services

None: the change calls the collector and the C library of the same process only.

### 6. Authorization

None. The change is internal to the idle worker and adds no entry point.

### 7. Effect on existing features

- OCR and image-embedding results are unchanged: a part released and reloaded gives the
  same output as before the release. The callers of `ocr._get_engine` (`frame_ocr.py`,
  `page_ocr.py`, `image_query.py`, `loft_media.py` and `ocr.index_ocr`) are read-only
  touch points: each fetches the engine again after a release. `frame_ocr.py` keeps one
  in a local for a whole read and `page_ocr.py` for the whole page loop, which is the
  case described under Checked, no action.
- `whisper.unload_model`, `aligner.release_job` and `haas_local._release_recognizer`
  already collect and trim and are read-only touch points here. They are not routed
  through `release_freed_memory`.
- The BLIP helper process is not touched: the server holds no BLIP model to release.
- `malloc_trim` takes the arena locks briefly. A thread allocating at that moment can
  wait for a few milliseconds.

### 8. Error behavior

Nothing new is shown to the user. The idle ticks log the same single line per release as
before: "Releasing OCR engine (idle timeout)", "Releasing SigLIP vision session (idle
timeout)", "Releasing SigLIP full model (idle timeout)". An explicit `unload_engine()` or
`unload_full_model()` logs nothing, as today.

### 9. User-visible behavior

None directly. An operator sees the container's resident memory fall after an idle
release. No default, text or timing visible to a viewer changes, and no setting is added.

### 10. Non-functional

- Cost: one `gc.collect()` and one `malloc_trim` per release. `malloc_trim` measured 5 to
  13 ms in isolation.
- Measurement in the running application (R-5). The stack running this change (B) and the
  stack running the previous commit (A) are started one at a time, each run on a fresh
  container and a fresh clone of the same data, so that the pictures are not yet indexed
  when it starts. Three runs each, with the same 30 pictures that contain text (the
  largest 1600 by 1200 pixels), the ONNX image encoder ready, `memory.ocr_idle_unload` 60 and
  `memory.clip_image_idle_unload` 600, transcription, alignment and BLIP not run (and no
  other "Releasing" or "unloaded" line of another part inside a sampled window, or the
  run is discarded and redone). Each run indexes the pictures, waits until both queues
  are empty, and then idles:
  - The sampler reads `RssAnon` of the server process (PID 1 of the intelligence
    container) from `/proc/1/status` every second.
  - For each release, the drop is the last sample taken at least 3 seconds before the
    "Releasing ..." log line minus the first sample taken at least 5 seconds after it.
  - How to read the drops: arm A never trims, so in arm B the OCR release is the first
    trim in the process and its drop includes everything the allocator had freed since
    start (indexing buffers, decoded pictures), not the engine alone. That is what the
    owner gets from the change, and it is what the line measures. The image-encoder drop
    that follows is the cleaner figure.
  - Pass line: for the OCR engine, the mean drop of B exceeds the mean drop of A by at
    least 100 MiB, and the smallest drop of B exceeds the largest drop of A; for the
    image encoder, by at least 60 MiB, under the same condition. These are about half of
    the smaller isolated figure, because the running server has other allocations in
    between.
  - Loop stall: a probe inside the container requests the addon's `/health` every 100 ms
    for the whole run, in both arms, and the windows (3 seconds before to 5 seconds after
    each "Releasing ..." line) are cut afterwards. For each part, the worst response time
    in its windows over the three runs of B must not exceed that of A by more than
    250 ms. This is measured on the R-5 stack's heap after a normal index; a production
    heap with larger caches is not measured, and the owner accepts that.
  - After both releases, the same pictures are reindexed (`ocr` and `clip`) in each arm.
    The stored picture text of each equals the one stored before, and the stored image
    vector has cosine similarity of at least 0.99999 to the one stored before. Both are
    read inside the container, never from the host.
  - The torch full-model path is covered by unit tests only; the pass line measures the
    ONNX path.
  - R-5 records each run's drops and worst latencies in `decisions.md` `evidence:`. A drop
    that falls short of its line is reported to the owner and is not a failure by
    itself; the owner decides whether to ship, because the change then costs a few
    milliseconds per idle release and gains less than measured in isolation. A loop stall
    over the limit is a failure.
- Concurrency: the tick runs on one event loop; the change adds no thread.
- Privacy: none.

## Touch points

- `addons/intelligence/app/workers/ocr.py` (`unload_engine`)
- `addons/intelligence/app/workers/clip.py` (`check_idle_unload`, `unload_full_model`)
- `addons/intelligence/app/utils/memory.py` (a new `release_freed_memory`, next to the
  existing `malloc_trim`)
- `addons/intelligence/app/indexer.py` (`_idle_unload_worker`, the caller of both ticks;
  not planned to change)
- `addons/intelligence/app/workers/whisper.py`, `addons/intelligence/app/workers/aligner.py`
  and `addons/intelligence/app/workers/transcription/haas_local.py` (read, not changed)
- `addons/intelligence/app/workers/frame_ocr.py`, `addons/intelligence/app/workers/page_ocr.py`,
  `addons/intelligence/app/image_query.py`, `addons/intelligence/app/workers/loft_media.py`
  (callers of the OCR engine; read, not changed)
- `addons/intelligence/tests/`
- `docs/addons/intelligence.md` (the OCR section and the `memory:` configuration
  paragraph: one sentence each saying the release also returns the freed pages to the
  system; the image-query paragraph is unchanged)
- `docs/specs/INDEX.md`
- the `addons/intelligence` submodule pointer in the core repository

No protected path is edited.

## Invariants

I1. Releasing a loaded OCR engine, by the idle tick or by `unload_engine`, runs
`app.utils.memory.release_freed_memory()` once, after the engine reference is dropped
(`ocr._engine` is None) and with `ocr._lock` released.

I2. Releasing a loaded SigLIP vision ONNX session on its idle timeout runs
`release_freed_memory()` once, after the session reference is dropped and with the
encoder lock released.

I3. Releasing the torch SigLIP full model, by the idle tick or by `unload_full_model`
returning true, runs `release_freed_memory()` once, after the model reference is dropped
and with `clip._lock` released.

I4. `release_freed_memory()` runs `gc.collect()` and then `malloc_trim`, once each, in that
order; an exception from `gc.collect()` does not skip `malloc_trim`, and an exception from
either is swallowed without emitting a log record, so the tick and the release that
called it go on.

I5. A tick or an explicit unload that releases nothing (nothing loaded, the engine
failed, an idle timeout not reached or set to 0 for a tick, `_onnx_image_calls` above 0
or `_clip_image_encoder_lock` held for the ONNX session, `_siglip_image_calls` above 0
for the torch model) does not call `release_freed_memory()` and leaves the part as it was.

I6. After a release returns, the part that was dropped is unreachable (a weak reference
to it is dead when nothing else holds it), the module reference of the part is None,
`_engine_failed` is unchanged, the encoder's backend state for the model is unchanged,
and the next use builds the part again.

I7. Each idle tick that releases a part logs exactly one line for it, with the text given
in item 8.

I8. `whisper.unload_model`, `aligner.release_job` (when it releases loaded models) and
`haas_local._release_recognizer` (when it drops a loaded recognizer) still run
`gc.collect()` and then `malloc_trim` once each.

I9. The conditions under which a tick releases a part are those of item 1 step 2 and no
others: the OCR engine is released when `settings.memory.ocr_idle_unload` is above 0, the
engine is loaded and more than that many seconds have passed since `_last_used`, whatever
else is running; the ONNX session when `settings.memory.clip_image_idle_unload` is above
0, the encoder lock is free, `_onnx_image_calls` is 0 and more than that many seconds have
passed since `_onnx_image_last_used`; the torch model when the same timeout is above 0,
`_siglip_image_calls` is 0 and more than that many seconds have passed since
`_siglip_full_last_used`.

## Checked, no action

- **A timer or threshold that trims on its own.** A periodic trim would run when nothing
  was freed and would not be tied to a release. The releases are the moments the pages
  become free, so the trim goes there.
- **Setting `MALLOC_ARENA_MAX` or `MALLOC_TRIM_THRESHOLD_` in the container.** It needs a
  Dockerfile or compose edit (both are protected) and changes the allocator for every
  part, including the BLIP helper (its environment allowlist passes `MALLOC_`). It would
  be a separate decision with its own measurement.
- **Trimming when the BLIP helper stops.** The server holds nothing the helper held.
- **The CLIP concept cache release.** It drops a small numpy cache; no measured gain.
- **The text encoders.** They stay resident and have no idle timeout.
- **The torch models dropped when the encoder switches to ONNX** (`_siglip_full_model` and
  `_siglip_text_model` in `clip.py`). It happens once per process, only when a torch model
  was loaded before the ONNX artifact became ready; after a restart with the artifact in
  place nothing is dropped there. Not worth a trim.
- **References that outlive the release.** The OCR engine has no in-flight guard, and a
  frame read keeps the engine in a local across frames. A queue pause longer than
  `memory.ocr_idle_unload` during such a read makes the tick drop the module reference
  while the read holds the engine; the collect and trim then free nothing, and on resume
  a second engine is built. This exists today. Nothing trims later for that engine,
  because the tick returns early once the reference is None. Adding an in-flight guard or
  a trim when the last holder drops the engine would change the release conditions, which
  this spec does not; a separate spec can take it if the case shows up.
- **Moving `gc.collect()` off the event loop.** The existing releases run it on the loop;
  the loop-stall limit in item 10 catches a regression on the R-5 heap. A thread would
  change the idle worker's structure for a few milliseconds. SPEC-ADDON-229 I9 bounds the
  BLIP tick at 100 ms because that tick only talks to a process; this tick runs a
  collection on the server heap, so the limit is stated as an increase over the previous
  commit.
- **Routing the three existing releases through `release_freed_memory`.** They keep their
  own inline calls (whisper and the aligner collect outside their locks, the local
  transcription inside its lock), and I8 only guards that they keep collecting and
  trimming. No existing test stubs `gc.collect` or `malloc_trim` for them.
- **`aligner.release_all`.** A test hook that resets state; production uses `release_job`.
- **Results unchanged after reload.** A unit test with a stub engine cannot see it, since
  nothing in the new code touches the part's output. It is checked in R-5 by the reindex
  comparison in item 10.
- **Tests that patch `gc` or `malloc_trim`.** The tests of this change patch `gc.collect`
  and `malloc_trim` as looked up in `app.utils.memory`, inside the test, and the call sites
  resolve `release_freed_memory` at call time.
