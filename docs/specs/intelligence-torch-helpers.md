# BLIP captions and forced alignment run in helper processes, not in the server

SPEC-ID: SPEC-ADDON-228
SPEC-ID: SPEC-ADDON-229
SPEC-ID: SPEC-ADDON-230

Approval:

<!--
Leave the Approval line empty. After a human approves this spec, the approval step
writes `Approval: <commit sha> <name> <date>` here (the name may contain spaces) and
moves the ledger row in docs/specs/INDEX.md to approved. A spec that defines several behaviors gives each its own
SPEC-ID and its own ledger row.
-->

## Summary

SPEC-ADDON-221 and 222 moved the search encoders to ONNX Runtime, so a server that starts
after the artifacts exist loads no torch for search. Two index-time jobs still import it into
the server process: the BLIP picture caption (`app/workers/blip.py`, `transformers` and
`torch`) and the WhisperX forced alignment (`app/workers/aligner.py`, `whisperx`, which pulls
`torch`). Python never returns an imported `torch` to the OS, and the idle-unload settings
only drop the model object. After the first new picture or the first alignment job the
server's resident memory therefore climbs back to the torch floor and stays there.

Measured 2026-12-21 and 2026-12-22 on the shipped code (ruri-v3-30m and waon, `blip: ""`):

| Server process (PID 1) | RSS |
|---|---|
| ONNX, default models (granite and waon), settled | 1,228 MiB |
| the same, torch path | 1,720 to 1,746 MiB |
| ONNX with BLIP on, after pictures were indexed (R-5 of 222) | 3,000 to 3,800 MiB while captioning |
| production (`ssh MacMini`), 13 minutes after a restart | 2,006 MiB, peak 4,421 MiB, libtorch mapped |

The index size does not move these numbers (measured to 270,000 text and 63,000 frame vectors:
880 to 930 MiB anonymous, no slope).

This change runs both jobs in a **helper process**: a child of the server, started when the
first request arrives, that does the torch work and answers over a pipe, and that exits when
its work is over. The server keeps no `torch`, `transformers` or `whisperx` module, so its
resident memory stays at the ONNX floor whatever the indexer did. The memory the job needs
while it runs does not shrink; it moves to a process the operating system takes back whole.

- **SPEC-ADDON-228, BLIP captions.** `blip.generate_caption(image)` keeps its signature and its
  result (an English caption or `None`). A BLIP helper holds the model, serves captions one at
  a time and exits after `memory.blip_idle_unload` seconds without a request (0 keeps it).
- **SPEC-ADDON-229, forced alignment.** `aligner.load_waveform`, `align_segment`, `align_span`
  and `job_scope` keep their signatures and outcomes. An alignment helper holds the wav2vec2
  models and the decoded waveforms, is shared by the jobs inside `job_scope`, and exits when
  the last job leaves it, as the models are released today.
- **SPEC-ADDON-230, the helper contract.** What both helpers share: how they start, what
  environment they get, how a reply is matched to its request, what a crash or a timeout
  means, and that none outlives the server.

This is the second step of the memory reduction (the first is SPEC-ADDON-221/222). It changes
no stored data and no API. The torch code for the encoders (used until an artifact is ready,
when `models.onnx_encoders` is false, and for model ids the ONNX path does not cover) stays in
the server and behaves as today.

### What this does not do

- The peak while a picture is being captioned or a file aligned is the same as today, in the
  child instead of the server: BLIP base is about 1 GB and one wav2vec2 model about 1 GB. A
  machine that could not hold that before still cannot. If the child is killed for memory the
  server survives, which it did not before.
- Whisper transcription runs in the server (`faster_whisper`, CTranslate2, no torch) and is
  unchanged.
- The Transformers-based text and CLIP encoders on the torch path are not moved.

## Required items

### 1. Normal flow

Caption (228):

1. The indexer has a picture (`clip._generate_blip_caption_if_needed`) or a video's first frame
   (`clip._generate_blip_caption_for_video_frame`) and calls `blip.generate_caption(image)`
   with an RGB PIL image, from a worker thread, as today.
2. `generate_caption` returns `None` at once when `models.blip` is empty (nothing started).
3. Otherwise it asks the BLIP helper manager for a ready helper. If none runs, the manager
   starts one (`python -m app.helpers.blip`), waits for its `ready` line (model loaded), and
   records the time of use.
4. The manager sends the pixels of the image and the generation settings
   (`models.blip_max_tokens`, `models.blip_num_beams`, the model id, the cache directory) with a
   request id. The helper runs the same `BlipProcessor`/`generate`/`decode` calls
   `blip.generate_caption` runs now and replies with the caption text.
5. `generate_caption` strips the text as today and returns it, or `None` when it is empty.
6. `check_idle_unload` (called by the indexer's idle task every 60 seconds on the event loop,
   as today) asks the manager to stop the helper when `memory.blip_idle_unload > 0`, no
   request is in flight and the time since the last request is longer than that. It only sends
   the stop and returns; it never waits for a request in flight, for the helper to exit, or for
   a lock a request holds. The helper exits and its memory returns to the operating system.

Alignment (229):

1. A refine or follow-up job enters `aligner.job_scope()` (or `acquire_job()`); the count of
   active jobs rises. No helper starts yet.
2. The first call that needs the model (`load_waveform`, `align_span`, `align_segment`) starts the
   alignment helper (`python -m app.helpers.aligner`) and waits for `ready`.
3. `load_waveform(path)` asks the helper to decode the file once and keep the waveform under
   that path. The caller receives an opaque handle that stands for it; `None` still means the
   file is missing or cannot be decoded, and the caller still skips every chunk of the file.
4. `align_segment(handle, start, end, text, language)` and `align_span(path, start, end, text,
   language)` send the request; the helper loads the wav2vec2 model for the language if it is
   not cached (the cache keeps at most two languages), aligns, and replies with the units or
   with the outcome name. `align_span` decodes only the span, in the helper.
5. When the last job leaves its scope the manager tells the helper to stop; the helper drops
   its models and waveforms and exits. A job that enters later starts a new helper.

Shared (230):

1. The helper's command is the server's own interpreter and the same image; there is nothing
   new to install. Its working set is whatever `transformers` or `whisperx` needs.
2. A request carries an id. The manager serves one request per helper at a time.
3. A helper that is not asked anything for the idle period, or a job count that falls to 0,
   ends the helper. A parent that dies leaves the helper reading end-of-file on its input,
   and the helper exits.

### 2. Failure cases

- **The helper cannot start** (the interpreter fails, `transformers` or `whisperx` is
  missing, the model is not in the cache and cannot be downloaded, the model file is corrupt,
  not enough memory so the kernel kills it before `ready`): caption returns `None` and logs the
  reason; alignment returns the outcome `load_failed` (retryable). The manager does not try to
  start another helper for 30 seconds after a failed start. A caption request in that window
  returns `None` at once. An alignment request in that window waits in its own thread until
  the window has passed and then tries to start; it never returns `load_failed` for a start
  that was not attempted, because follow-up counts every `load_failed` as one of its
  `MAX_ALIGN_ATTEMPTS` and gives up on the utterance's word times after the last.
- **The helper dies while serving a request** (killed for memory, crashes): that request fails
  as above (`None`, or `load_failed`); the manager forgets the helper; the next request starts
  a new one (subject to the 30 second rule when it died before replying to its first request).
- **A request takes too long**: `generate_caption` waits at most 300 seconds, an alignment
  request at most 600 seconds. On timeout the manager kills the helper, fails the request as
  above, and discards the helper so a late reply can never be taken for the next request's.
- **A reply for another request id arrives**: it is dropped and logged; the waiting request
  keeps waiting for its own id.
- **The helper writes something that is not a protocol line** to its standard output (a
  library printing): the line is ignored and logged. The protocol uses only standard output;
  libraries' output belongs on standard error, which is logged at warning level.
- **The language has no alignment model** (WhisperX's own `ValueError`): outcome `unsupported`,
  never retried, as today.
- **The audio cannot be read**: `load_waveform` returns `None`; `align_span` returns
  `unreachable` (retryable), as today.
- **Alignment returns no units**: `no_result`, as today.
- **`models.blip` is empty**: no helper starts and no model loads, as today.
- **The server shuts down or is killed while a helper runs**: see I11.
- **A request arrives while the server is shutting down**: it fails with the same results; no
  new helper starts once shutdown began.

### 3. States

A helper manager (one for BLIP, one for alignment) is in one of:

| State | Meaning | Leaves by |
|---|---|---|
| `absent` | no child | a request: `starting` |
| `starting` | child spawned, `ready` not yet read | `ready`: `idle`; exit before `ready` or 120 s: `failed` |
| `idle` | model loaded, no request | a request: `busy`; idle timeout or last job leaves: `stopping`; child exits: `absent` |
| `busy` | one request in flight | reply: `idle`; timeout or child exit: `failed` |
| `stopping` | stop message sent, child draining | exit (or kill after 10 s): `absent` |
| `failed` | start or request failed | 30 seconds after the failure: `absent`; a caption request inside the window returns `None` at once, an alignment request waits for the window to end |

The alignment manager's job count (`_active_jobs`) is independent of this state: it only
decides when `stopping` happens.

### 4. Data read and written

- Read: the image pixels the caller passes (caption) and the media file on disk by path
  (alignment: `whisperx.load_audio` in the helper, as `aligner` does now). The Hugging Face
  cache under `settings.model_cache_dir` (the BLIP and wav2vec2 model files); the first
  alignment of a language still downloads its model there.
- Written: nothing by the helper but a scratch file for a large image if the pipe transport
  needs one, under the addon's data directory, removed when the request ends. The caller
  stores the caption (`clip._store_blip_caption`) and the aligned words (refine, follow-up)
  exactly as now.
- No table, column, file format or setting is added; the existing keys `models.blip`,
  `models.blip_max_tokens`, `models.blip_num_beams` and `memory.blip_idle_unload` keep their
  meaning.

### 5. External services

The helpers reach the same third party as the in-process code: Hugging Face, once per model,
when the model is not in the cache. A slow or failed download is the "helper cannot start"
failure above and is retried at the next request outside the 30 second window. No new outside
call.

### 6. Authorization

None added. A helper is a child of the server, has no listening port, and receives only what
its parent sends over the pipe. The server decides which file to align: the path comes from
the DB row of a file the job already resolved under its drive (`.claude/rules/design-decisions.md`,
drive boundary); the helper does not look anything up. The helper's environment is built, not
inherited (I10).

### 7. Effect on existing features

- `clip.py` callers of `blip.generate_caption` (pictures, video first frames) and the
  auto-tag worker that reads the stored captions: no change in behavior, and the caption text
  is the same for the same pixels (I2).
- Refine (`refine.py`), follow-up (`followup.py`) and extraction edits (SPEC-ADDON-067, 068 and
  070 in `docs/specs/extraction-edits.md`) call `aligner`; their handling of the outcomes
  `aligned`, `unsupported`, `load_failed`, `unreachable`, `no_result` does not change, and
  neither does the rule that a non-success outcome keeps the old word rows.
- `job_scope()` is still ref-counted, so folder-batch refine with parallel jobs shares one
  helper and one set of loaded models.
- The indexer's idle task keeps calling `blip.check_idle_unload`; `aligner.release_job` and
  `release_all` keep their names (tests and the job scope use them).
- `app/encoders/*` build children are a separate mechanism and do not change.
- Tests that fake `blip` or `aligner` keep working, because the public functions keep their
  signatures; tests of the old in-process behavior are replaced by tests of the manager and a
  fake helper.

### 8. Error behavior

The user sees nothing new. A caption that could not be made leaves the picture without a
BLIP caption, and it is tried again at a later index pass because nothing is stored (the
existing `_has_blip_caption` check is false). An alignment that failed keeps the stored words
(refine) or leaves the utterance with no word rows (a corrected utterance), as the aligner's
non-success outcomes do today. The logs name the helper (`blip` or `aligner`), the state, the
reason (exit code or signal, timeout, malformed line, start failure) and, for a failed start,
that the next try is not before 30 seconds.

### 9. User-visible behavior

- Captions and alignments are the same as before.
- Memory: the server process no longer climbs to the torch floor after the first picture or
  alignment. The container's total during a caption or a job is the server plus the child.
- Time: the first caption after the helper started pays the model load (as the first caption
  did after an idle unload), plus the interpreter start (a few seconds). Captions inside one
  helper's life cost the same as today plus the transfer of the pixels.
- Docs: `docs/addons/intelligence.md` says BLIP and alignment run in a helper process that
  exits when idle, and that the memory they need while running is in that process.

### 10. Non-functional

- Memory: the server (PID 1) after a caption, an alignment job and both helpers' exit stays at
  its ONNX floor (I1, I6, and the pass line below). The helper's own peak is reported, not
  limited here.
- Concurrency: one request at a time per helper (the BLIP caller already runs in one worker
  thread; refine chunks run in sequence per job). Parallel callers wait on a lock.
- Image size: this change does not change which images reach `generate_caption`; the pixels
  of a large picture cost one copy through the pipe (or a scratch file) per request.
- Privacy: nothing leaves the machine that did not before.
- Cost: none.

**Pass line.** With the default models and ONNX in use, after one BLIP caption and one
alignment job and after both helpers exited, the server's settled RSS is at most 1,450 MiB
(the ONNX floor of 1,228 MiB measured on the same stack plus 220 MiB for the pipes, the
manager and the vision session left from the picture), and `libtorch` is not mapped in it. If
the measurement on the same stack gives a different floor, the pass line is that floor plus
220 MiB; it is measured before the number is written into `decisions.md`, not estimated from
sums of parts (the sum of parts missed 328 MiB on SPEC-ADDON-222).

## Touch points

- `app/workers/blip.py` (`addons/intelligence`): `generate_caption`, `check_idle_unload`,
  `unload_model`, `is_enabled` keep their names; the model code moves to the helper.
- `app/workers/aligner.py`: `load_waveform`, `align_segment`, `align_span`, `job_scope`,
  `acquire_job`, `release_job`, `release_all`; the language table and outcome names stay.
- New package `app/helpers/`: the manager (spawn, protocol, state, timeouts), `app/helpers/blip.py`
  and `app/helpers/aligner.py` as `python -m` entry points.
- `app/workers/clip.py`: only if a call site needs a different argument; none planned.
- `app/workers/refine.py`, `app/workers/followup.py`: only the waveform handle type, if needed.
- `app/indexer.py`: the idle task call of `check_blip_idle_unload` (unchanged call).
- `app/config.py`, `search-config.yml.example`: no new keys; comments on
  `memory.blip_idle_unload` change.
- `app/main.py` (lifespan): stop both managers on shutdown.
- `tests/conftest.py` stubs and a new set of acceptance tests with a fake helper; the real
  helper is exercised in R-5.
- `docs/addons/intelligence.md` (memory paragraph), `docs/specs/INDEX.md`.
- The Hugging Face cache directory (read, and the first alignment of a language writes there).
- The Docker image: unchanged; the helper is the same interpreter and packages.
- Protected paths: none edited (`process/`, `scripts/process/`, `docs/process/` except the
  review record under `docs/process/reviews/`).

## Invariants

I1. With ONNX encoders in use, after a BLIP caption has been made through `generate_caption`,
the server process has not imported `torch`, `transformers` or `whisperx`, and `libtorch` is
not mapped in it.
I2. The caption returned for an image through the helper equals the caption `BlipProcessor` and
`generate` give in the same environment for the same pixels, token limit and beam count.
I3. The BLIP helper exits after `memory.blip_idle_unload` seconds without a request when that
value is above 0, stays when it is 0, and the next caption after its exit starts a new one and
succeeds.
I4. A caption that fails (helper cannot start, is killed, times out, or the model cannot load)
returns `None`, stores nothing, leaves the file eligible for a caption at a later pass, and
raises nothing into the indexer.
I5. With `models.blip` empty, no helper is started, no model is loaded and `generate_caption`
returns `None`.
I6. With ONNX encoders in use, after a refine or follow-up alignment job, the server process has
not imported `torch`, `transformers` or `whisperx`, and `libtorch` is not mapped in it.
I7. For the same file, span, text and language, `align_segment` and `align_span` return the
same units and the same outcome name (`aligned`, `unsupported`, `load_failed`, `unreachable`,
`no_result`) as the in-process aligner did, and `unsupported` is the only outcome a caller may
treat as final.
I8. The alignment helper starts no earlier than the first alignment call inside a job scope,
is shared by overlapping jobs, and exits when the last job leaves its scope, whether it left
normally, by exception or by cancellation.
I9. When the alignment helper dies or times out during a request, that request ends as
`load_failed`; it is never reported as `aligned`, `no_result` or `unsupported`, and no stored
word row is replaced because of it.
I10. A helper's environment contains no variable whose name starts with `LLM_API_KEY` and no
`CORE_INTERNAL_SECRET`, and a helper opens no listening socket.
I11. When the server process ends, by exit or by being killed, each helper it started has exited
within 10 seconds.
I12. After a helper fails to start, a further start is not attempted for 30 seconds; a caption
request in that window returns `None` without spawning a process, and an alignment request in
that window spawns nothing until it ends and returns `load_failed` only after a start it made
failed, so consecutive `load_failed` results of one utterance are at least 30 seconds apart.
I13. A reply is delivered only to the request whose id it carries: after a timeout the helper
is discarded, and a late or foreign reply is never returned for another request, so a caption is
never stored against the wrong file.
I14. The helper's standard output carries only protocol lines: a library that prints there
cannot be read as a reply, and a malformed line never completes a request.
I15. With `models.onnx_encoders` false, or a model id the ONNX path does not cover, the torch
encoders load in the server as before this change.
I16. `blip.check_idle_unload` returns within 100 milliseconds while a caption request is in
flight, while the helper is starting and while it is stopping, and never stops a helper that has
a request in flight.

## Revises

None. SPEC-ADDON-221 and 222 say, in their documentation, that BLIP and alignment bring torch
back; that sentence is replaced in `docs/addons/intelligence.md` and is not an invariant.

## Checked, no action

- **One helper hosting both BLIP and alignment.** Smaller code, but the helper would have to
  live as long as the longer of the two uses and would keep libtorch and both model families
  for it. Two helpers keep today's lifetimes: BLIP's follows `memory.blip_idle_unload`,
  alignment's follows `job_scope`.
- **A helper per request.** A BLIP caption would pay a model load (several seconds) on every
  picture in a batch of thousands. Rejected for BLIP; the alignment helper already lives per
  job.
- **ONNX for BLIP or wav2vec2.** BLIP is an encoder-decoder with a cache, and the alignment
  model is a wav2vec2 plus WhisperX's trellis code on torch tensors. The helper gives the
  memory benefit without changing a single output; ONNX conversion could follow if a smaller
  peak is wanted, and would need its own equality measurement.
- **Dropping BLIP from the defaults.** A product decision about what auto-tags see; not this
  change.
- **Reducing the helper's peak.** int8 or smaller captioners change the captions; out of scope.
- **Whisper transcription.** `faster_whisper` imports no torch; its idle unload is
  `memory.whisper_idle_unload`.
- **Other torch users** (`clip_concepts`, the torch fallback encoders): they load torch only
  when ONNX is not in use, which I15 keeps unchanged.
- **A new setting for the helper idle period.** `memory.blip_idle_unload` is the existing,
  documented knob; no new key.
- **The 4 GiB free-disk and 3.5 GiB memory gates of the artifact build.** Not applied: the
  helpers use files that are already in the model cache and no new disk.
- **The 743 NULL-drive vector rows and the startup compaction** that kept 400 MiB in the
  server on one clone: a different cause (production has 16 such rows); not part of this.
