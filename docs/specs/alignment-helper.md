# Forced alignment runs in a helper process, and the Whisper import no longer brings torch into the server

SPEC-ID: SPEC-ADDON-233
SPEC-ID: SPEC-ADDON-234

Approval:

<!--
Leave the Approval line empty. After a human approves this spec, the approval step
writes `Approval: <commit sha> <name> <date>` here (the name may contain spaces) and
moves the ledger row in docs/specs/INDEX.md to approved. A spec that defines several behaviors gives each its own
SPEC-ID and its own ledger row.
-->

## Summary

SPEC-ADDON-221/222 moved the search encoders to ONNX Runtime and SPEC-ADDON-228/229 moved the BLIP
caption to a helper process, so a server that starts after the encoder artifacts exist can run
without `torch`. Two things still put it back, and neither is visible to the owner:

1. **The Whisper import.** `faster_whisper` imports `ctranslate2`, whose
   `ctranslate2/specs/model_spec.py` runs `import torch` inside a `try`, and whose converters
   import `transformers`. The first transcription of a video with sound therefore loads both
   into the server, for good, although inference needs neither. SPEC-ADDON-229 assumed the
   opposite ("Whisper ... no torch") and was wrong.
2. **Forced alignment (WhisperX).** `app/workers/aligner.py` imports `whisperx` into the server at
   the first refine window or the first corrected utterance, and loads a wav2vec2 model into it.
   The model is dropped when the last job ends, but the import stays, and the whole file's
   waveform (16 kHz, 4 bytes a sample: about 230 MiB for an hour) sits in the server for the job.

Measured 2026-12-23 in a throw-away container of the shipped image (a new interpreter, no data):

| Step | Anonymous memory | Mapped file memory |
|---|---|---|
| `import faster_whisper` | 148 MiB (`torch` and `transformers` in `sys.modules`, `libtorch` mapped) | |
| the same with `torch` and `transformers` refused for that import | 33 MiB | |
| a real transcription (`small`, int8, VAD, word times, batched pipeline), plain / refused | 633 / 492 MiB, text and word times identical | |
| `import whisperx` | 384 MiB | 144 MiB |
| alignment of one English utterance (wav2vec2 base), after the import | 873 MiB | 161 MiB |
| after the server's release (`release_all`, which collects but does not trim) | 660 MiB | 161 MiB |
| alignment of one Japanese utterance (wav2vec2 large) | 438 MiB | 1,374 MiB (the weights are mapped) |

So a server that has transcribed one video and corrected one utterance carries about 0.7 to 1.0
GiB of library that nothing uses until the next alignment, and an alignment adds 0.5 to 1.2 GiB
for as long as it runs.

This change does two things.

- **SPEC-ADDON-233, the Whisper import.** The server's three `faster_whisper` imports go through
  one loader that refuses `torch` and `transformers` to that import and to nothing else. The
  transcript is the same; the server keeps neither module. Nothing is added to the server's
  settings or screens.
- **SPEC-ADDON-234, the alignment helper.** Alignment runs in a **helper process** that reuses
  SPEC-ADDON-229's contract (start, environment, reply matching, timeouts, crash handling, exit
  with the server). The helper imports `whisperx`, decodes the audio, keeps the wav2vec2 models
  and the decoded waveforms, and replies with the raw word or character timestamps. The server
  keeps the post-processing it has today (punctuation interpolation, clamping, the character grid
  for CJK languages), the job reference count, and every caller's signature. The helper exits
  60 seconds after the last alignment work ends, so a backlog of corrected utterances keeps one
  helper while an idle server holds none.

It is the third step of the memory reduction. It changes no stored data, API, screen or
setting.

### What this does not do

- **The peak while alignment runs does not shrink.** The model and the waveform move to a process
  the operating system takes back whole; the container's total during an alignment is the server
  plus the helper, which is higher than today's by the helper's own `torch` floor (about 0.5
  GiB). A machine that could not hold an alignment before still cannot; a helper killed for
  memory no longer takes the server with it.
- **The torch encoders stay in the server** when they are in use (until an ONNX artifact is
  ready, `models.onnx_encoders` false, a model id the ONNX path does not cover): such a server
  still imports `torch`; what this change guarantees is that the Whisper import and alignment do
  not.
- **Refine's search-DB write lock is not restructured.** Alignment of a window still happens
  inside it, as today. What changes is what the first window pays inside the lock: the import
  of `whisperx` happens before the lock (item 1, step 4).
- **No new setting.** The 60 second linger is a constant, not `memory.*`.
- **Transcription of a video, `haas_local` and the VAD split run in the server as today**; only
  how they import `faster_whisper` changes.

## Required items

### 1. Normal flow

**SPEC-ADDON-233.**

1. Code in the server that needs `faster_whisper` (`whisper._load_model`, the VAD split in
   `whisper.py`, `haas_local`'s VAD) asks one loader for it instead of importing it. The loader
   marks the calling thread as "importing Whisper" for the length of the import and removes the
   mark afterwards, also when the import raises.
2. While the mark is set, an import of `torch`, `transformers` or one of their submodules **by
   that thread** raises `ModuleNotFoundError`, as if the package were not installed; an import of
   anything else, and an import of those names by any other thread, behave as if the loader did
   not exist. A name already in `sys.modules` is returned as it is: the loader neither removes
   nor replaces a module.
3. `ctranslate2` handles the missing `torch` as its own code says (`torch_is_available` false)
   and `faster_whisper` imports. Transcription, VAD, batched inference and word timestamps run on
   `ctranslate2` and `numpy` and return what they return now.

**SPEC-ADDON-234.**

1. Refine (`refine.py`) and follow-up (`followup.py`) call `aligner` exactly as today:
   `job_scope()` around the job or the item, `load_waveform(path)` (refine, once per file, off the
   event loop), `align_segment(waveform, start, end, text, language)` (refine, per chunk, inside
   its short write session) and `align_span(path, start, end, text, language)` (follow-up, no
   database session open). No caller changes.
2. `aligner` no longer imports `whisperx` and holds no model and no samples. It has a manager
   for one alignment helper (`python -m app.helpers.align`). The helper is started by the first
   request after none is alive.
3. `load_waveform(path)` sends `load` for the whole file and returns a small handle (the path and
   the length in seconds, no samples), or `None` when the helper could not decode the file or
   could not be reached; refine treats `None` as it does today (every chunk of the file keeps
   its words and its text). **It runs before any search-DB session of the job**, so the helper's
   start and its `import whisperx` are not inside the write lock.
4. `align_segment(handle, ...)` sends `align` with the handle's path, the chunk window, the text
   and the language, and the helper aligns against the cached waveform of that path (decoding it
   when the helper was restarted since the `load`). `align_span(path, ...)` sends the same with a
   span: the helper decodes only `[start, end]` of the file (`ffmpeg`, 16 kHz mono, as
   `decode_span` does now), does not cache it, and aligns the text inside it.
5. The helper keeps at most 2 wav2vec2 models by language code, least recently used out first (the
   cache `aligner` has now), loads one on the first request for its language (`prepare`), and
   replies with WhisperX's `segments` in order, each reduced to one list: its characters when
   the request says `chars` (a CJK language: `ja`, `zh`, `ko`, `th`), otherwise its words, each
   entry `{char or word, start, end}` with `start` and `end` possibly missing. The server
   normalises the language code (`jpn`, `ja-JP` and `ja` are `ja`) before it sends it, as it does
   today.
6. The server builds the units from those segments with the code it has today: the rows of every
   segment in segment order (a first segment with no rows does not hide later ones), tokens
   without times take the midpoint of their timed neighbours or the window edge, tokens outside
   the window are dropped, spans are shifted back to the file's timeline and clamped.
   `align_segment` returns the list or `None`; `align_span` returns `(outcome, units)`.
7. `job_scope()` still counts jobs. `release_job()` only counts down and stamps the time: it
   frees nothing in the server, and returns at once.
8. The indexer's idle task (every 60 seconds, on the event loop) calls `aligner.check_idle_unload()`.
   When no job holds the aligner and more than 60 seconds have passed since the end of the last
   request or the last job's exit, whichever is later, it tells the manager to stop the helper;
   it never waits (item 6 of SPEC-ADDON-229 applies). The helper exits and its models, waveforms
   and imports return to the operating system.
9. The lifespan stops the alignment manager when the server shuts down, in a thread, together with
   the BLIP manager's stop.

Helper contract (reuses SPEC-ADDON-229; the points that differ):

1. The command is `[sys.executable, "-m", "app.helpers.align", "--cache-dir", <dir>, "--backend",
   "app.helpers.align_model"]`; `--backend` names the module that imports `whisperx` and aligns,
   so a test runs the real entry point over a fake backend.
2. Framing is one JSON line per message, no binary payload. Requests: `{"op":"load","id":N,
   "path":P}`; `{"op":"prepare","id":N,"language":L}`; `{"op":"align","id":N,"path":P,"span":null or
   [S,E],"chunk_start":CS,"chunk_end":CE,"text":T,"language":L,"chars":true|false}`;
   `{"op":"stop"}`. Replies: `{"event":"loading"}` (imports done), `{"event":"ready"}`,
   `{"event":"loaded","id":N,"seconds":D}`, `{"event":"prepared","id":N}`,
   `{"event":"aligned","id":N,"segments":[...]}`, `{"event":"outcome","id":N,"outcome":"unsupported"
   | "load_failed" | "unreachable" | "no_result"}` and `{"event":"error","id":N,"message":"..."}`.
   An `error` does not stop the helper.
3. Deadlines, each from the moment the manager begins writing the request: `load` 300 seconds,
   `prepare` 900 seconds (a first download of a model), `align` 120 seconds. `loading` is due 120
   seconds after the start and `ready` 30 seconds after `loading` (no model is loaded at start).
4. The environment allowlist, the process group and `close_fds`, the reader and writer threads,
   the stderr reader, the supervisor, the 10 second stop and 8 second shutdown, the state table
   and "one helper at a time" are SPEC-ADDON-229's, applied to this helper's own manager. The 3
   failed starts and 5 minute back-off apply as well.
5. "Idle" is as item 8 above, not `memory.blip_idle_unload`.

### 2. Failure cases

**SPEC-ADDON-233.**

- **`faster_whisper` fails to import for a reason of its own** (not installed, a broken
  `ctranslate2`): the exception reaches the caller exactly as it does now, and the thread's mark is
  gone.
- **`torch` is already in `sys.modules`** (the encoder fallback loaded it first): the loader changes
  nothing; `ctranslate2` sees the real `torch`. The server then has `torch` for the encoders' reason.
- **Another thread imports `torch` while this thread is inside the loader** (an encoder worker):
  that thread gets the real module.
- **A code path needs `torch` through `ctranslate2`** (converting a model, `to_torch`): the server
  never does either; the failure would be `ctranslate2`'s own error.

**SPEC-ADDON-234.**

- **The helper cannot start, dies during a request, or a request misses its deadline.** The call
  returns the failure value of its kind: `load_waveform` returns `None`; `align_segment` returns
  `None`; `align_span` returns `("load_failed", None)`, which follow-up counts toward
  `MAX_ALIGN_ATTEMPTS` (3) and retries 600 seconds later, as it does for a model that failed to
  load. The group is killed and reaped on a timeout and a late reply is never returned for
  another request. Refine leaves the chunk's text and words as they were and counts it in "left
  as they were" (`aligner_skipped_total`), as for any failed alignment today.
- **3 consecutive failed starts**: for 5 minutes every call returns its failure value at once
  without starting an interpreter. Follow-up's retry gap (600 seconds) is longer than the back-off,
  so the back-off alone never spends an item's attempts.
- **A language with no wav2vec2 model**: `outcome: unsupported` (`align_span` returns
  `("unsupported", None)`, `align_segment` returns `None`), as WhisperX's own `ValueError` does today.
  An empty language is `unsupported` without a request.
- **The model cannot be loaded** (download fails, out of memory inside the helper that survives): `outcome:
  load_failed`, same handling as above.
- **The audio cannot be decoded or read** (file gone, `ffmpeg` fails): `outcome: unreachable`
  (`align_span` returns `("unreachable", None)`; `load_waveform` returns `None`); follow-up counts it
  as it does now.
- **WhisperX returns nothing usable**: `outcome: no_result` (`("no_result", None)` / `None`); not
  retried, as today.
- **Two callers at once** (parallel folder refine jobs, follow-up beside a refine): one helper
  serves them one request at a time; a caller waiting behind another request has no deadline of
  its own. The write lock already serialized refine's alignment, so refine loses no concurrency;
  follow-up's item waits behind at most one request of 120 seconds.
- **The helper is found dead before a request is written** (it died while idle): replaced once and
  the request is sent; a second failure is a failed start.
- **The server shuts down or is killed while a helper runs**: the helper exits within 10 seconds,
  also while busy; after the lifespan began shutting down no helper starts and every call returns
  its failure value.
- **A job that never calls `release_job`** (an unanticipated exit path): `job_scope` pairs them as
  today; a leaked count would keep the helper alive past 60 seconds, as a leaked count keeps
  the models today.

### 3. States

**SPEC-ADDON-233.** None: the mark is set for the duration of one import call and always cleared.

**SPEC-ADDON-234.** The helper's states are SPEC-ADDON-229's table (`absent`, `starting`, `idle`,
`busy`, `stopping`, `closed`). The aligner's own state is the job count (0 or more) and the time
of the last request or last job exit; a helper in `idle` is moved to `stopping` only when the
count is 0 and the time is more than 60 seconds old, under the state lock, and only if no request
holds it.

### 4. Data read and written

- Read: the audio file at the path the caller passes (decoded in the helper, `ffmpeg` and
  `whisperx.load_audio`), the Hugging Face cache under `settings.model_cache_dir` (wav2vec2
  models).
- Written: the Hugging Face cache by the helper, on the first download of a model, as the
  in-process code did. Nothing else: no scratch file outside what `ffmpeg` span decoding writes
  and removes under the temporary directory today, no table, column or file format. The words and
  chunks that refine and follow-up write are written by their own code from the same units.
- No model, setting, API or event is added.

### 5. External services

The helper reaches Hugging Face when a wav2vec2 model is not in the cache, as the server did. A
failed download is `load_failed`. No new outside call. The Whisper import adds none.

### 6. Authorization

None added. The helper is a child of the server, has no port, receives paths and text only over
its pipe and from the server's own validated callers (`validate_file_path` stays in refine; the
follow-up path comes from the index). Its environment is the allowlist: no `LLM_API_KEY*`, no
`CORE_INTERNAL_SECRET`, no cloud transcription key.

### 7. Effect on existing features

- **Refine** (`refine.py`) and **follow-up** (`followup.py`): unchanged code; their tests that
  import a fake `whisperx` into the server move to the helper's backend (see Touch points; every
  case is kept).
- **Earlier invariants about the units** hold unchanged, because the server's post-processing is
  the same code fed the same segments: SPEC-ADDON-012/013/014 I5 and I6 (every segment's rows in
  order, an empty first segment, no rows gives `None`), SPEC-ADDON-127 I1 (`jpn`, `JPN`, `ja-JP`
  and `ja` select the `ja` model, per-character units), SPEC-ADDON-127 I3 (a chunk whose
  realignment fails keeps its text and words) and SPEC-ADDON-070 I3 (a corrected utterance's words
  are the units returned for its saved text within its span).
- **BLIP** (SPEC-ADDON-228/229): unchanged; the two helpers are separate processes with separate
  managers, so a failure or a stop of one never changes the other's state.
- **Whisper transcription, VAD split, `haas_local`**: same text, times and words; only the import.
- **`aligner.release_job` no longer runs `gc.collect` and `malloc_trim`**, because the server
  frees nothing there (the models and waveforms are gone from it). SPEC-ADDON-232 I8 named it;
  this change revises that (see Revises). `whisper.unload_model` and `haas_local._release_recognizer`
  keep theirs.
- **The indexer's idle task** gains one call (`aligner.check_idle_unload`); an exception in one
  call still skips the rest of that tick, as before.
- **`app/encoders/*` build children** and the torch encoders are untouched.

### 8. Error behavior

The user sees nothing new. A chunk that could not be aligned keeps its text and words; a corrected
utterance whose alignment ends in a non-success outcome keeps the behavior of
`.claude/rules/design-decisions.md` (no word rows, subtitles from its text over its span; the old
words of a refine window stay). The log names the alignment helper, its state and the reason (exit
code or signal, timeout, malformed line, start failure) at the levels SPEC-ADDON-229 uses; the
loader logs nothing.

### 9. User-visible behavior

- Words, characters and times are the same for the same audio and text (I5).
- Memory: PID 1 holds no `torch` through either path; after the first alignment it does not climb
  by the model, the waveform or the `whisperx` import.
- Time: the first alignment after the helper exited pays an interpreter start and the
  `whisperx` import (about 3 seconds measured in-process) outside refine's write lock, and the
  model load inside it, as today. An alignment inside a helper's life costs the same as today plus
  a few hundred bytes of JSON. A follow-up backlog keeps one helper.
- The helper is alive for 60 to 120 seconds after the last alignment work, so the container's
  total memory falls after that rather than at the job's end.
- Docs: `docs/addons/intelligence.md` says alignment runs in a helper process that exits when
  idle, and that the Whisper import no longer brings `torch` into the server.

### 10. Non-functional

- Memory: I1 and I4 (R-5) set the server's side; the helper's peak is reported, not limited.
- Concurrency: one request at a time per helper, a waiting caller has no deadline of its own.
- Loop stall: `aligner.check_idle_unload` and `release_job` return within 100 milliseconds in
  every state; the helper's pipe reads and writes are in the manager's own threads.
- Size: a request carries a path and a chunk's text; a reply carries one chunk's words or
  characters (thousands of entries at most). No audio crosses the pipe.
- Privacy and cost: nothing leaves the machine that did not before.
- The server is not designed to run two processes on one data directory.

**Pass lines (R-5).** On a stack with ONNX encoders in use and the default models, with
transcription of videos with sound, a refine job and corrected utterances run in both an English
and a Japanese transcript, arm A (the previous addon commit) and arm B (this change), three runs
per arm in alternation, a fresh container each, settled for the same idle time:

1. SPEC-ADDON-233: after the transcription of the same videos and Whisper's idle unload, the mean
   `RssAnon` of PID 1 is at least 100 MiB lower in B than in A, every B run is below every A run,
   and `libtorch` is not mapped in B (`/proc/1/maps`).
2. SPEC-ADDON-234, settled: after the refine job and the corrections have finished and the helper
   has exited, the mean `RssAnon + RssFile` of PID 1 is at least 300 MiB lower in B than in A,
   every B run is below every A run, and `libtorch` is not mapped in PID 1 in B.
3. SPEC-ADDON-234, during the alignment: the highest `RssAnon + RssFile` PID 1 reaches while a
   refine job aligns is at least 300 MiB lower in B than in A (mean of three).
4. The worst `/health` response from inside the container, probed every 100 ms for the whole
   run, in the window around the helper's start and across a refine job, is no more than 250 ms
   above A's.
5. The helper is gone (no process of its group) 150 seconds after the last alignment; with a
   follow-up backlog of at least 5 items, one helper serves all of them.
6. The units (`text`, start, end) refine and follow-up store for the same audio and text are equal
   between A and B to the millisecond; the stored transcript text, chunk count and words of the
   Japanese and English files are equal; a transcription of the same video gives equal text and word
   times.

A drop short of its line is reported to the owner, who decides whether to ship it; a loop
stall over the limit, a changed unit, text or word time, or a helper that outlives its 150 seconds
is a failure. The lines are set from the standalone figures in the Summary (141 MiB for the
Whisper import; about 0.6 to 0.8 GiB for `whisperx` and the model); they are reviewed against the
measured difference.

## Touch points

- `addons/intelligence/app/workers/aligner.py` (no `whisperx`; manager use; `load_waveform` handle;
  `release_job`; `check_idle_unload`)
- `addons/intelligence/app/helpers/align.py` and `addons/intelligence/app/helpers/align_model.py`
  (new: the entry point and the backend that imports `whisperx`)
- `addons/intelligence/app/helpers/manager.py` (the lifecycle shared with the new manager; BLIP's
  behavior unchanged)
- `addons/intelligence/app/workers/ml_imports.py` (the loader for `faster_whisper`)
- `addons/intelligence/app/workers/whisper.py`, `addons/intelligence/app/workers/transcription/haas_local.py`
  (the three `faster_whisper` imports)
- `addons/intelligence/app/main.py` (the lifespan stop and reset of the alignment manager)
- `addons/intelligence/app/indexer.py` (the idle task's call)
- Tests that import a fake `whisperx` into the server or read the aligner's module state, to move
  to the helper's backend or the manager: `addons/intelligence/tests/refine_align_rig.py`,
  `tests/test_refine_aligner.py`, `tests/test_refine_aligner_sentences.py`,
  `tests/test_words_alignment.py`, `tests/test_spec_addon_127_language_codes.py`,
  `tests/test_spec_addon_128_refine_alignment_failure.py`, `tests/test_spec_addon_070_followup.py`,
  `tests/test_spec_addon_070_followup_vectors.py`, `tests/test_spec_addon_232_memory.py` (its
  `aligner.release_job` guard, replaced per the revision below)
- `docs/addons/intelligence.md`
- The Docker image: unchanged; the helper is the same interpreter and packages.
- `app/helpers/` imports nothing of `app.config`, `app.database`, `app.models`, `app.workers` or
  `app.main`, except the backend module: the static test over the manager's imports covers the
  new modules too.
- The addon is a git submodule: the addon change merges first, then the core pointer
  (`addons/intelligence`) is bumped in the same core pull request.
- Protected paths: none edited (`process/`, `scripts/process/`, `docs/process/` except the
  review record under `docs/process/reviews/`).

## Invariants

Checked in CI over a real subprocess running a fake helper script, or the real entry point over a
fake backend, and over a fake `faster_whisper` package that imports `torch` the way `ctranslate2`
does, unless the line says R-5 (the real libraries are stubbed in CI).

I1. (R-5) After the server has imported `faster_whisper` through the loader, with `torch` not
imported before, `torch` and `transformers` are not in `sys.modules`; (R-5) after a transcription
of a video with sound on a server with ONNX encoders in use, `libtorch` is not mapped in PID 1.
I2. The loader refuses `torch` and `transformers` (and their submodules) only to the thread that
is inside it: another thread importing either at the same time gets the real module; a name
already in `sys.modules` is never removed or replaced, before, during or after; the thread's mark
is cleared when the import raises; an import error of `faster_whisper` itself reaches the caller
unchanged.
I3. (R-5) For the same audio the transcription's text, segment times and word times with the
loader equal those without it; no code in `app/` imports `faster_whisper` or `ctranslate2` except
through the loader.
I4. The server process never imports `whisperx`: no module under `app/` other than
`app/helpers/align_model.py` has an `import whisperx` or `from whisperx` (found by walking the
syntax tree, whatever the nesting), and after `load_waveform`, `align_segment` and `align_span` in
a test the server's `sys.modules` has no `whisperx`; `load_waveform` returns a handle that holds no
samples. (R-5) After a refine job and corrected utterances on a server with ONNX encoders in use,
`libtorch` is not mapped in PID 1.
I5. The units `align_segment` and `align_span` return for a request equal, text and times, what the
in-process code returned from the same WhisperX output: tokens without times are interpolated
between their timed neighbours or the window edge, tokens outside the window are dropped, spans
are shifted back and clamped, CJK languages get characters and others words. (R-5) For the same
audio, text and language the units equal arm A's to the millisecond.
I6. A reply is delivered only to the request whose id it carries; after a timeout (300 seconds for
`load`, 900 for `prepare`, 120 for `align`, from the start of the write, firing also while the
write is blocked) the helper's group is killed and the helper discarded, so a late or foreign reply
is never returned for another request; the standard output carries only protocol lines and a
malformed line never completes a request.
I7. The helper's environment is exactly the allowlist of SPEC-ADDON-229 item 9, so it contains no
`LLM_API_KEY*`, no `CORE_INTERNAL_SECRET` and no cloud transcription key; it is started with
`close_fds` and in its own process group.
I8. At most one alignment helper is alive at any time, including while the previous one stops; when
the server process ends, by a clean exit or by being killed, the helper has exited within 10 seconds
even while busy; after every timeout kill and every exit no process of its group remains and no
zombie is left; after the lifespan began shutting down no helper starts and every call returns its
failure value within 8 seconds.
I9. After 3 consecutive failed starts no helper starts for 5 minutes and each call returns its
failure value at once; a `ready` resets the count; a helper found dead before a request is written
is replaced once and the request sent.
I10. A helper that cannot start, dies in a request or misses a deadline makes `align_span` return
`("load_failed", None)`, `align_segment` and `load_waveform` return `None`, and a chunk or
utterance never gets words from another request's reply; `unsupported`, `unreachable` and
`no_result` outcomes are returned as they were and `MAX_ALIGN_ATTEMPTS` counts exactly `load_failed`
and `unreachable`, as before.
I11. The helper exits only when no `job_scope` holds the aligner and more than 60 seconds have
passed since the end of the last request or the last job's exit (clock injected, checked at the
idle task's tick); a helper with a request in flight or a job held is never stopped;
`aligner.check_idle_unload` and `release_job` return within 100 milliseconds while a request is in
flight, while a helper is starting, while it is stopping and while it hangs; the next call after an
exit starts a new helper and succeeds.
I12. A refine job's first request to the helper is the whole-file `load`, made before the job's
first search-DB session opens, and `release_job` frees nothing in the server (it runs no
`gc.collect` and no `malloc_trim`).
I13. The BLIP helper and the alignment helper do not share state: stopping, killing or failing one
leaves the other's state, its requests and its back-off untouched, and SPEC-ADDON-228 and
SPEC-ADDON-229's invariants hold with both present.

## Revises

SPEC-ADDON-232 I8. `whisper.unload_model` and `haas_local._release_recognizer` (when it drops a loaded recognizer) still run `gc.collect()` and then `malloc_trim` once each; `aligner.release_job` holds nothing in the server to free and runs neither.

## Checked, no action

- **A `release` message to the helper at the end of a job, so its models go before the process does.** The
  models would leave 60 to 120 seconds earlier, inside a process whose floor (the imports) stays; a
  follow-up backlog would reload the model for every item, as today. The exit frees all of it, and
  the helper's memory is not the server's.
- **A new setting for the linger.** The 60 seconds is a constant. `memory.blip_idle_unload` is
  BLIP's, and a setting nobody asked for is a screen to explain.
- **Preparing the model before refine's write lock.** Refine would have to read the transcript's
  languages first, a change to a path whose structure is meant to stay. The first window's model
  load stays inside the lock as it is today; the `import whisperx` that precedes it today
  (about 3 seconds) moves out.
- **Counting the 5 minute back-off against `MAX_ALIGN_ATTEMPTS`.** Follow-up retries 600 seconds after an
  attempt, longer than the back-off, so the back-off alone never spends an attempt.
- **Making a helper that dies mid-request a `no_result` (not retried), as an exception inside
  `whisperx.align` is today.** A killed helper is an infrastructure failure, not a property of the
  audio; `load_failed` retries it, three times at most.
- **Moving the post-processing (and the flattening of segments) into the helper.** It is pure Python
  on the segments and stays where its tests and the earlier invariants about it are; the pipe
  carries thousands of small entries at most.
- **Blocking `torch` and `transformers` with a process-wide `sys.modules` entry.** Another thread
  importing `torch` during that window would fail (the SigLIP and embedder fallbacks run in worker
  threads); the mark is per thread (I2).
- **Blocking `torchaudio` too.** `import faster_whisper` does not import it (measured).
- **Replacing `faster_whisper` or `ctranslate2`.** Out of scope; the import is the only cost.
- **A helper for Whisper itself.** The model is already released on idle and its import is clean after
  this change; the helper would add a process for no remaining memory.
- **A GPU path** (`device="cpu"` in both the server and the helper today).
- **Addon calls to real third-party services.** Hugging Face only, as before.
- **The `torch` floor of the encoder fallback.** Unchanged; it is SPEC-ADDON-222's.
