# BLIP captions run in a helper process, not in the server

SPEC-ID: SPEC-ADDON-228
SPEC-ID: SPEC-ADDON-229

Approval: sha256:8746b09a30da47512aad5a1f42dcfd1f0812ec72d697e33e0aba9b530b484d6b Yuichi Senga 2026-12-22

<!--
Leave the Approval line empty. After a human approves this spec, the approval step
writes `Approval: <commit sha> <name> <date>` here (the name may contain spaces) and
moves the ledger row in docs/specs/INDEX.md to approved. A spec that defines several behaviors gives each its own
SPEC-ID and its own ledger row.
-->

## Summary

SPEC-ADDON-221 and 222 moved the search encoders to ONNX Runtime, so a server that starts after
the artifacts exist loads no torch for search. The BLIP picture caption
(`app/workers/blip.py`: `transformers` and `torch`) still imports it into the server on the
first new picture. Python never returns an imported `torch` to the OS, and
`memory.blip_idle_unload` only drops the model object, so after the first caption the server's
resident memory climbs back to the torch floor and stays there.

Measured 2026-12-21 and 2026-12-22 on the shipped code:

| Server process (PID 1) | RSS |
|---|---|
| ONNX, default models (granite and waon), settled | 1,228 MiB |
| the same, torch path | 1,720 to 1,746 MiB |
| ONNX with BLIP on, after pictures were indexed (R-5 of 222) | 3,000 to 3,800 MiB while captioning |
| production (`ssh MacMini`), 17 minutes after the upgrade restart | 2,006 MiB, peak 4,421 MiB, libtorch mapped |

The production process is the first one after the upgrade: it imported torch for the SigLIP full
model (`Loading SigLIP full model for indexing` at 16:53:01, before the ONNX copy was installed at
16:53:53), then loaded BLIP (16:54:38) and unloaded it (17:02:46) with no `aligner: loading
wav2vec2` line, and its RSS stayed at 2.0 GB. It cannot tell BLIP's share from the torch path's;
the BLIP share is the 3.0 to 3.8 GiB of the R-5 row, and this change measures it again on a
process that never imported torch for the encoders. The index size does not move the numbers
(measured to 270,000 text and 63,000 frame vectors).

This change runs the BLIP model in a **helper process**: a child of the server, started when the
first caption is asked for, that answers over a pipe and exits after `memory.blip_idle_unload`
seconds without a request. The server keeps no `torch` or `transformers` module for BLIP, so its
resident memory stays at the ONNX floor whatever the indexer did. The memory the caption needs
while it runs does not shrink; it moves to a process the operating system takes back whole.

- **SPEC-ADDON-228, the caption.** `blip.generate_caption(image)` keeps its signature and its
  result (an English caption, or `None`).
- **SPEC-ADDON-229, the helper contract.** How the helper starts, what environment it gets, how
  a reply is matched to its request, what a crash or timeout means, and that none outlives the
  server. It is written so that the forced-alignment helper (a separate, later spec) can reuse
  it.

This is the second step of the memory reduction (the first is SPEC-ADDON-221/222). It changes no
stored data, no API and no setting. The torch encoders (used until an artifact is ready, when
`models.onnx_encoders` is false, and for model ids the ONNX path does not cover) stay in the
server and behave as today.

### What this does not do

- The peak while a picture is captioned is the same as today, in the child instead of the
  server (BLIP base is about 1 GB). A machine that could not hold that before still cannot. If
  the child is killed for memory the server survives, which it did not before.
- On a server that already imports torch for the encoders (the first process after an upgrade,
  `models.onnx_encoders` false, a model id the ONNX path does not cover) the helper adds its own
  torch floor (about 0.4 GB) to the server's during a caption, so the container's total is higher
  than today's there. The helper is used on those servers too: the caption code has one path.
- **Forced alignment (WhisperX) still loads torch into the server** at the first refine or
  correction. It is left to a separate spec because it runs under refine's search-DB write lock
  and its failures are counted by follow-up (`MAX_ALIGN_ATTEMPTS`); a design review of a draft
  that included it found those two interactions need their own decisions.
- Whisper transcription runs in the server (`faster_whisper`, no torch) and is unchanged.

## Required items

### 1. Normal flow

1. The indexer has an image and calls `blip.generate_caption(image)` with an RGB PIL image, from
   a CLIP worker's synchronous path (`index_clip` through `asyncio.to_thread`; not the event
   loop), as today. The routes are: a picture (`_index_clip_thumbnail` through
   `_generate_blip_caption_if_needed`); a video's thumbnail through the same function; the
   HEIC and `.loft` thumbnail fallbacks through it; and a video's first frame
   (`_generate_blip_caption_for_video_frame`). `workers.clip_parallel` (default 2) runs two such
   workers, so two callers may ask at once.
2. `generate_caption` returns `None` at once when `models.blip` is empty (nothing started).
3. Otherwise it takes the manager's request lock and, if no helper is alive, starts one
   (`python -m app.helpers.blip`) and waits for its `ready` line (imports done, model loaded).
4. The manager sends the pixels (raw RGB bytes, width and height in the request header) and the
   generation settings (`models.blip` id, `models.blip_max_tokens`, `models.blip_num_beams`, the
   model cache directory) with a request id. The helper runs the same
   `BlipProcessor`/`generate`/`decode` calls `blip.generate_caption` runs now and replies with
   the caption text.
5. `generate_caption` strips the text as today and returns it, or `None` when it is empty.
6. `check_idle_unload` (called by the indexer's idle task every 60 seconds **on the event
   loop**, as today) tells the manager to stop the helper when `memory.blip_idle_unload > 0`, no
   request is in flight and the time since the last request is longer than that. It only sends
   the stop and returns; it never waits for a request, for the helper to exit, or for a lock a
   request holds. The helper exits and its memory returns to the operating system.

Helper contract (229):

1. The helper's command is `[sys.executable, "-m", "app.helpers.blip", "--model", <id>,
   "--cache-dir", <dir>, "--backend", "app.helpers.blip_model"]`, the same interpreter and image,
   run in the server's working directory. The manager takes the command as an argument, with
   this value as its default; `--backend` names the module that loads the model and makes a
   caption, so a test can run the real entry point over a fake backend.
2. Framing. Requests on standard input are one JSON line, followed for a caption by exactly
   `bytes` raw bytes: `{"op":"caption","id":N,"width":W,"height":H,"mode":"RGB","bytes":L,
   "max_tokens":T,"num_beams":B}`; and `{"op":"stop"}`. Replies on standard output are one JSON
   line each: `{"event":"loading"}` (the imports are done and the model load begins),
   `{"event":"ready"}`, `{"event":"caption","id":N,"text":"..."}` and
   `{"event":"error","id":N,"message":"..."}`. A mode other than `RGB` is an `error`. An `error`
   does not stop the helper; the manager returns `None` for that request and logs the message.
3. A request has one deadline, 300 seconds from the moment the manager begins writing it, that
   covers the write, the generation and the reply. The manager's reader and writer run in their
   own threads so the deadline can fire during a blocked write. A caller waiting behind another
   request has no deadline of its own.
4. The helper reads its input on a separate thread, so it also sees `stop` or end-of-file from a
   dead parent while it is busy, and exits.
5. A helper is started in its own process group with `close_fds`; every exit or kill is followed
   by killing its group and reaping it with `wait`.
6. A supervisor thread of the manager owns the timers, the death detection and the reaping: it
   sees a helper that dies while idle (the reader reaches end-of-file), reaps it, and moves the
   state to `absent`; it kills a stopping helper that has not exited after 10 seconds. The state
   changes only under one short state lock, which no request holds while it waits for a reply,
   and the stop message is written under the same lock as the request bytes, so it cannot
   interleave with a request.
7. The helper's standard error is read continuously by a reader thread of the manager, line by
   line, with a bounded line length, logged at warning level at most 10 lines a second; the
   reader ends with the child.
8. The helper flushes each protocol line; the manager sets `PYTHONUNBUFFERED=1`.
9. The helper's environment is exactly: `PYTHONUNBUFFERED`, `PATH`, `HOME`, `LANG`, `LC_ALL`,
   `TMPDIR`, `TZ`, `SSL_CERT_FILE`, `SSL_CERT_DIR`, `REQUESTS_CA_BUNDLE`, `CURL_CA_BUNDLE`, every
   name starting `HF_`, `HUGGING_FACE_`, `HUGGINGFACE_`, `TRANSFORMERS_`, `TORCH_`, `PYTORCH_`,
   `TOKENIZERS_`, `OMP_`, `MKL_`, `KMP_`, `OPENBLAS_`, `MALLOC_`, `XDG_`, and the proxy variables
   `HTTP_PROXY`, `HTTPS_PROXY`, `ALL_PROXY`, `NO_PROXY` in either case, whichever of these the
   server has. Only these families are supported.
10. The lifespan stops the manager when the server shuts down, in a thread (`asyncio.to_thread`)
    so the event loop is not held, with 8 seconds before the group is killed; a request in
    flight is aborted and returns `None`. The manager is stopped before the CLIP workers' own
    stop is awaited.
11. "Idle" is measured from the end of the last request, and a helper with a request in flight is
    never idle. The idle task runs every 60 seconds, so the helper exits no earlier than
    `memory.blip_idle_unload` seconds after its last request and no later than that plus 60
    seconds plus the 10 second kill.

### 2. Failure cases

- **The helper cannot start** (the interpreter fails, `transformers` is missing, the model is
  not in the cache and cannot be downloaded, the model file is corrupt, the kernel kills it for
  memory before `ready`): `generate_caption` returns `None` and logs the reason. The `loading`
  line has 120 seconds after the start, and `ready` 900 seconds after `loading` (a first download
  of about 1 GB). A caller that was waiting on the request lock during that start returns `None`
  too, without a start of its own; a caller that arrives afterwards starts again. After 3
  consecutive failed starts, starts are not attempted for 5 minutes and each caption in that time
  returns `None` at once: a start costs an interpreter that imports about 1 GB of libraries, and a
  failure that repeats three times is not going to clear for the next picture. A successful
  `ready` resets the count. A video asks twice in one pass (its first frame, then its thumbnail
  when the first returned `None`); both count.
- **The helper dies while serving a request** (killed for memory, crashes): that request returns
  `None`; the supervisor reaps it; the next request starts a new one. **The helper is found dead
  before a request is written** (it died while idle): the manager starts a new helper and sends
  the request, once; a second failure is a failed start.
- **A request takes too long**: a caption waits at most 300 seconds from the moment its request
  is written. On timeout the manager kills the helper's group, returns `None`, and discards the
  helper so a late reply can never be taken for the next request's.
- **A reply for another request id arrives**: it is dropped and logged; the waiting request
  keeps waiting for its own id.
- **The helper writes something that is not a protocol line** to its standard output: the line
  is ignored and logged.
- **`models.blip` is empty**: no helper starts and no model loads, as today.
- **The server shuts down or is killed while a helper runs**: see I8.
- **A request arrives while the server is shutting down**: no helper starts; `generate_caption`
  returns `None`.
- **A caption lost to a failure stays lost.** `clip.py` marks the picture as indexed
  (`clip_indexed`, `clip_thumbnail_indexed`) before it captions it, and a video's first-frame
  route marks the video after the attempt whatever its result; no pass looks for a missing
  caption, and it is made again only after a CLIP reindex of that file. That is how a failed
  in-process caption behaves today. A shutdown that cuts a caption is a new loss for a video on
  the first-frame route (a server that is killed mid-caption leaves it un-indexed, and a
  graceful stop now returns `None` from `generate_caption` so the worker thread marks it): up to
  two files per restart during video indexing, accepted.

### 3. States

| State | Meaning | Leaves by |
|---|---|---|
| `absent` | no child | a request: `starting` (not in a back-off or `closed`) |
| `starting` | child spawned, `ready` not yet read | `ready`: `idle`; exit before `ready` or a missed deadline: group killed and reaped, `absent` (a failed start); shutdown: killed, `closed` |
| `idle` | model loaded, no request | a request: `busy`; idle timeout: `stopping`; child exits: `absent`; shutdown: `closed` |
| `busy` | one request in flight | reply: `idle`; timeout: group killed, `absent`; child exit: reaped, `absent`; shutdown: aborted, killed after 8 s, `closed` |
| `stopping` | stop message sent, child draining | exit (or kill after 10 s): `absent`; a request that arrives waits for this, then starts a new helper; shutdown: `closed` |
| `closed` | the server is shutting down | none: no helper starts, a caption returns `None` |

At most one helper is alive at any time. An idle helper is moved to `stopping` only under the
state lock and only if no request holds it.

### 4. Data read and written

- Read: the image pixels the caller passes. The Hugging Face cache under
  `settings.model_cache_dir` (the BLIP model files); the first caption still downloads them
  there.
- Written: the Hugging Face cache, by the helper, on the first download of the BLIP model, as the
  in-process code did. No scratch file: the pixels go through the pipe. The caller stores the
  caption (`clip._store_blip_caption`) exactly as now.
- No table, column, file format or setting is added; `models.blip`, `models.blip_max_tokens`,
  `models.blip_num_beams` and `memory.blip_idle_unload` keep their meaning.

### 5. External services

The helper reaches the same third party as the in-process code: Hugging Face, once, when the
model is not in the cache. A failed download is the "cannot start" failure above and is retried
by the next caption. No new outside call.

### 6. Authorization

None added. A helper is a child of the server, has no listening port, and receives only what its
parent sends over the pipe. The environment is an allowlist (I3).

### 7. Effect on existing features

- `clip.py` callers of `blip.generate_caption` (pictures, video first frames) and the auto-tag
  worker that reads the stored captions: no change in behavior; the caption text is the same
  for the same pixels (I2).
- The indexer's idle task keeps calling `blip.check_idle_unload`; `blip.unload_model` now asks the
  manager to stop the helper (without waiting) and `is_enabled` keeps its meaning.
  `tests/test_blip_idle_unload.py` asserts the in-process state; its cases (unload when loaded,
  unload when not loaded is safe, no unload with timeout 0, no unload when not loaded, no unload
  when recently used, unload when the idle time is exceeded, the exact boundary) are kept as
  cases over the manager with an injected clock, and the helper state replaces `_model` and
  `_loaded`; none is dropped.
- Two CLIP workers may ask at once; the request lock serializes them, so captions run one at a
  time where today two can run in parallel (CLIP embedding itself is not serialized).
- Forced alignment, refine and follow-up are unchanged and still import `whisperx` (and torch)
  into the server.
- `app/encoders/*` build children are a separate mechanism and do not change.

### 8. Error behavior

The user sees nothing new. A caption that could not be made leaves the picture without a BLIP
caption until the file is reindexed. The logs name the helper (`blip`), the state, and the
reason (exit code or signal, timeout, malformed line, start failure).

### 9. User-visible behavior

- Captions are the same as before.
- Memory: the server process no longer climbs to the torch floor after the first picture. The
  container's total while a caption runs is the server plus the helper.
- Time: the first caption after the helper started pays the interpreter start, the import of
  `torch` and `transformers`, and the model load (a few seconds more than the in-process load,
  which already paid the import once per process). Captions inside one helper's life cost the
  same as today plus the copy of the pixels.
- Docs: `docs/addons/intelligence.md` says BLIP runs in a helper process that exits when idle,
  and that alignment still loads torch into the server.

### 10. Non-functional

- Memory: the server (PID 1) after a caption and after the helper's exit stays at its ONNX floor
  (I1 and the pass line below). The helper's own peak is reported, not limited here.
- Concurrency: one request at a time per helper; with `workers.clip_parallel` at 2 a second
  caller waits on the request lock, bounded by the request in front of it (300 seconds) or a
  start (up to 1,020 seconds).
- Image size: this change does not change which images reach `generate_caption`. The pixels of
  a large picture are copied once into the pipe and once in the helper, under the 300 second
  deadline.
- Privacy and cost: nothing leaves the machine that did not before.
- The server is not designed to run two processes on one data directory.

**Pass line.** On one stack with the default models and ONNX in use, two runs that index the same
pictures and wait the same idle times (`memory.blip_idle_unload` and `memory.clip_image_idle_unload`
lowered so every idle release has happened): one with `models.blip` empty, one with BLIP on. The
server's settled RSS in the BLIP run is at most the other run's plus 100 MiB, and `libtorch` is
not mapped in it. The control run replaces an estimate from parts (the sum of parts missed 328
MiB on SPEC-ADDON-222); the 100 MiB is the allowance for the manager's threads and buffers and is
reviewed against the measured difference.

## Touch points

- `app/workers/blip.py` (`addons/intelligence`): `generate_caption`, `check_idle_unload`,
  `unload_model`, `is_enabled` keep their names; the model code moves to the helper.
- New package `app/helpers/`: the manager (spawn, protocol, state, deadlines, supervisor; its
  `command` argument is the seam for tests), `app/helpers/blip.py`, the `python -m` entry point
  with its input thread and protocol loop, and `app/helpers/blip_model.py`, the backend that
  loads BLIP and makes a caption (imports `torch` and `transformers` lazily, inside the helper).
- `app/workers/clip.py`: none planned; the two BLIP call sites keep their calls.
- `app/indexer.py`: the idle task's `check_blip_idle_unload` call (unchanged call).
- `app/main.py` (lifespan): stop the manager on shutdown, before awaiting `_index_manager.stop()`.
- `app/config.py`, `search-config.yml.example`: no new keys; the comment on
  `memory.blip_idle_unload` changes.
- `tests/conftest.py` stubs and a new set of acceptance tests with a fake helper; the real
  helper is exercised in R-5.
- `docs/addons/intelligence.md` (the ONNX paragraph at line 131 and the `memory` paragraph at line
  855), `docs/reference/configuration.md` is not touched (the key is unchanged),
  `docs/specs/INDEX.md`; `tests/test_blip_idle_unload.py` is rewritten as described above.
- The Hugging Face cache directory (read; the first caption writes there).
- The Docker image: unchanged; the helper is the same interpreter and packages.
- `app/helpers/` imports nothing of `app.config`, `app.database`, `app.models`, `app.workers`
  or `app.main`: a static test pins the imports of the manager, which the server loads.
- The addon is a git submodule: the addon change merges first, then the core pointer
  (`addons/intelligence`) is bumped in the same core pull request.
- Protected paths: none edited (`process/`, `scripts/process/`, `docs/process/` except the
  review record under `docs/process/reviews/`).

## Invariants

Checked in CI over a real subprocess running a fake helper script, or the real entry point over a
fake backend, unless the line says R-5 (the real `torch` and `transformers` are stubbed in CI, so
what needs them is measured in R-5).

I1. (R-5) With ONNX encoders in use and no alignment job run in the process, after a BLIP caption
has been made through `generate_caption`, the server process has not imported `torch` or
`transformers`, and `libtorch` is not mapped in it.
I2. The helper receives the pixels, mode and size of the image unchanged, and `generate_caption`
returns the text the helper replies with, stripped, or `None` when it is empty. (R-5) That text
equals what `BlipProcessor` and `generate` give in the same environment for the same pixels,
token limit and beam count.
I3. A helper's environment is exactly the set of names in item 9 of the helper contract, whatever
the server's environment holds, so it contains no `LLM_API_KEY*` and no `CORE_INTERNAL_SECRET`;
the helper is started with `close_fds` and in its own process group.
I4. The helper exits after `memory.blip_idle_unload` seconds without a request when that value is
above 0 (measured from the end of the last request, with the clock injected), stays when it is 0,
never exits while a request is in flight, and the next caption after its exit starts a new one and
succeeds.
I5. A caption that fails (the helper cannot start, is killed, times out, replies `error`, or the
model cannot load) returns `None`, stores nothing and raises nothing into the indexer; with
`models.blip` empty no helper is started and `generate_caption` returns `None`.
I6. A reply is delivered only to the request whose id it carries; after a timeout the helper is
discarded, and a late or foreign reply is never returned for another request, so a caption is
never stored against the wrong file. A request's deadline runs from the start of its write, and
fires while the write is blocked.
I7. The helper's standard output carries only protocol lines: a library that prints there cannot
be read as a reply, and a malformed line never completes a request. A helper that writes more
than a pipe's capacity to its standard error during a request does not stall that request.
I8. When the server process ends, by a clean exit or by being killed, the helper has exited
within 10 seconds even while it is busy; after every timeout kill and every exit no process of
the helper's group remains and no zombie is left, including a helper that died while idle.
I9. `blip.check_idle_unload` and `blip.unload_model` return within 100 milliseconds while a
request is in flight, while a helper is starting, while it is stopping and while it hangs, and
never stop a helper that has a request in flight; the lifespan stop does not hold the event loop.
I10. At most one helper is alive at any time, including while the previous one is stopping: a
request that arrives during `stopping` starts its helper only after the old one has exited; two
callers at once get their own results.
I11. After 3 consecutive failed starts no helper is started for 5 minutes and a caption returns
`None` at once; a caller that waited on the lock during a failed start returns `None` without a
start of its own; a `ready` resets the count; a helper found dead before a request is written is
replaced once and the request is sent.
I12. The imports of `app/helpers/` other than `app/helpers/blip_model.py`, and of
`app/workers/blip.py`, are limited to the standard library, `numpy` and `PIL`, so the server never
imports `torch` or `transformers` through them.
I13. After the lifespan began shutting down, no helper is started, a request in flight is aborted
within 8 seconds, and a caption returns `None`.

## Revises

SPEC-ADDON-222 I7. Only the startup task, holding `.lock`, starts a build child, one at a time per data directory, and only it creates, rewrites or deletes anything under `onnx/1/` (a child writes only into its own `<tmp>`); an encoder call starts no process and writes nothing there; no deletion reaches outside `onnx/1/`; the Hugging Face cache is not written by the build; the BLIP helper of SPEC-ADDON-229 is the only other child of the server that loads torch, at most one is alive, it writes nothing under `onnx/1/`, and it may write the Hugging Face cache on a first download.
SPEC-ADDON-222 I7b. After a clean shutdown, or after the task raises, no build child is running, no `.tmp-*` remains, the lock is released, and a status that read `building` has the `attempts` it had before that build; no BLIP helper is running 10 seconds after a clean shutdown.

The sentence in the documentation of SPEC-ADDON-221 and 222 that BLIP and alignment bring torch back is replaced in `docs/addons/intelligence.md` for BLIP and is not an invariant.

## Checked, no action

- **Forced alignment in a helper.** A first draft included it and two design reviews of it
  raised problems that need their own decisions: refine calls `align_segment` for a window of 10
  chunks while it holds the search-DB write lock (300 second timeout), so a helper that is busy,
  starting, or downloading a 1.2 GB model would stall every other writer; follow-up counts each
  `load_failed` toward `MAX_ALIGN_ATTEMPTS` and then gives up a corrected utterance's word times
  for good, so a helper killed for memory or a restart would burn attempts; the waveform handle,
  the unit-building code (pure Python, pinned by SPEC-ADDON-013 and extraction-edits I3) and the
  language table have to live on one side of the boundary; and every correction item would start
  a helper. In production it is BLIP that loads torch (log of 2026-12-21), so BLIP goes first.
- **A start window after every failed start.** A first draft backed off 30 seconds after one
  failed start, which loses every picture in the window; a single failure (an OOM kill) is
  retried by the next caption, and only three in a row start the 5 minute back-off.
- **The in-process caption on servers that already import torch.** One code path is simpler and
  keeps the memory model uniform; the extra floor there is stated in What this does not do.
- **Aborting the lost video caption at shutdown.** Letting `generate_caption` raise so the
  first-frame route does not mark the video would change `clip.py`; up to two videos per
  restart during indexing lose a caption that a reindex restores, below the fix threshold.
- **The torch encoders staying in the server (I11 of the earlier draft).** This change does not
  touch them, so no mutation of its diff could violate that line.
- **One helper hosting both BLIP and alignment.** The lifetimes differ (idle timeout versus job
  scope); not needed now.
- **A helper per request.** A caption would pay a model load (several seconds) on every picture
  of a batch of thousands.
- **ONNX for BLIP.** BLIP is an encoder-decoder with a cache; the helper gives the memory
  benefit without changing one output. ONNX could follow if a smaller peak is wanted, and would
  need its own equality measurement.
- **Dropping BLIP from the defaults.** A product decision about what auto-tags see.
- **Reducing the helper's peak.** int8 or a smaller captioner changes the captions.
- **A retry pass for lost captions.** The existing behavior (no pass) is kept; adding a pending
  condition to `clip.py` is a separate change.
- **A new setting for the helper idle period.** `memory.blip_idle_unload` is the existing,
  documented knob.
- **The 4 GiB free-disk and 3.5 GiB memory gates of the artifact build.** Not applied: the
  helper uses files that are already in the model cache and no new disk.
- **The 743 NULL-drive vector rows and the startup compaction** that kept 400 MiB in the server
  on one clone: a different cause (production has 16 such rows); not part of this.
- **Whisper and the transcription providers.** `faster_whisper` and `sherpa_onnx` import no
  torch.
