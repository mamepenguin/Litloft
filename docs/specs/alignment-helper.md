# Forced alignment runs in a helper process, and the Whisper import no longer brings torch into the server

SPEC-ID: SPEC-ADDON-233
SPEC-ID: SPEC-ADDON-234

Approval: sha256:827febb02f11f6e89a8b6b7a3f9f06de71e1d44c0802e442c36c430a3e742ef7 Yuichi Senga 2026-12-23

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
  one loader that refuses `torch` and `transformers` to that import, on that thread, and to
  nothing else. The transcript is the same; the server keeps neither module.
- **SPEC-ADDON-234, the alignment helper.** Alignment runs in a **helper process** that reuses
  SPEC-ADDON-229's contract (start, environment, reply matching, timeouts, crash handling, exit
  with the server). The helper imports `whisperx`, decodes the audio, keeps the wav2vec2 models
  and the decoded waveforms, and replies with WhisperX's segments. The server keeps the
  post-processing it has today (punctuation interpolation, clamping, the character grid for CJK
  languages), the job reference count and the signatures of `align_segment` and `align_span`.
  Two things differ from a plain move, and both answer the two reasons SPEC-ADDON-229 left
  alignment out:
  - **The write lock.** Refine aligns a window of up to 10 chunks while it holds the search-DB
    write lock (300 second ceiling). Everything that can be slow is moved out of the lock: the
    helper's start, the whole-file decode and the model load happen before the window, and a call
    made under the lock never starts a helper (item 1, steps 4 to 6).
  - **Follow-up's three attempts.** A failure of the helper itself (it cannot start, is in
    back-off, or is stopped by the server's shutdown) is a new outcome, `unavailable`, that does
    not spend an utterance's `MAX_ALIGN_ATTEMPTS`; a model that fails to load or audio that
    cannot be read still does, as today.

**A defect this change does not carry over.** The follow-up alignment of a corrected utterance
does not work today: `decode_span` in `aligner.py` is decorated with `@contextmanager` but has no
`yield`, so it returns a context-manager object where `align_span` expects samples, `whisperx`
raises a `TypeError`, the code logs it and the outcome is `no_result`, which follow-up treats as
final. Measured 2026-12-23 on the shipped code with a readable file and text the model aligns:
`align_span` returns `("no_result", None)`, and `decode_span` returns a `_GeneratorContextManager`
that is never `None`. A corrected utterance therefore never receives word rows today; its subtitles
fall back to its text over its span. The helper decodes the span itself, so after this change a
corrected utterance whose audio can be aligned receives word rows. That is a visible change and is
intended (I18); the earlier comparison of follow-up units with arm A is replaced accordingly (pass
line 6).

It is the third step of the memory reduction. It changes no stored data, API, screen or setting.

### What this does not do

- **The peak while alignment runs does not shrink.** The model and the waveform move to a process
  the operating system takes back whole; the container's total during an alignment is the server
  plus the helper, higher than today's by the helper's own `torch` floor (about 0.5 GiB). A
  machine that could not hold an alignment before still cannot; a helper killed for memory no
  longer takes the server with it.
- **The torch encoders stay in the server** when they are in use (until an ONNX artifact is
  ready, `models.onnx_encoders` false, a model id the ONNX path does not cover): such a server
  still imports `torch`; what this change guarantees is that the Whisper import and alignment do
  not.
- **No new setting.** The 60 second linger is a constant, not a `memory.*` key.
- **Transcription of a video, `haas_local` and the VAD split run in the server as today**; only
  how they import `faster_whisper` changes.

## Required items

### 1. Normal flow

**SPEC-ADDON-233.**

1. Code in the server that needs `faster_whisper` (`whisper._ensure_loaded`, `whisper._speech_seconds`,
   `haas_local`'s VAD) calls `ml_imports.import_faster_whisper(submodule=None)` instead of importing it. It
   returns the module (`faster_whisper`, or `faster_whisper.<submodule>`); the caller takes its
   names from the result.
2. The loader marks the calling thread "importing Whisper" (a thread-local flag); the mark is
   removed afterwards, also when the import raises. It takes no lock, in particular not the one
   `import_ml_libraries` holds, so a thread that goes through `import_ml_libraries` is never made
   to wait for a `faster_whisper` import.
3. While the mark is set, an import of `torch`, `transformers` or one of their submodules **by that
   thread**, when the top-level package (`torch` or `transformers`) is not already in `sys.modules`,
   raises `ModuleNotFoundError`, as if the package were not installed; when the top-level package is
   already there, every import of its submodules behaves as if the loader did not exist; an import of anything else, and an import of those names by any other
   thread, behave as if the loader did not exist. A name already in `sys.modules` is returned as
   it is: the loader neither removes nor replaces a module.
4. `ctranslate2` handles the missing `torch` as its own code says (`torch_is_available` false)
   and `faster_whisper` imports. Transcription, VAD, batched inference and word timestamps run on
   `ctranslate2` and `numpy` and return what they return now (measured in the Summary; the batched
   pipeline and word times included, no `libtorch` mapped afterwards).

**SPEC-ADDON-234.**

1. Refine (`refine.py`) and follow-up (`followup.py`) call `aligner` as they do today: `job_scope()`
   around the job or the item, `load_waveform` (refine, once per file, off the event loop),
   `align_segment(waveform, start, end, text, language)` (refine, per chunk, inside its short
   write session) and `align_span(path, start, end, text, language)` (follow-up, no database
   session open). Small changes in the callers are part of this change: refine hands `load_waveform`
   the file's languages and calls it only for a file that has word rows (item 4), refine checks
   `is_loaded` between the LLM call and the write session of every window (item 5), and follow-up
   treats `unavailable` as the table in item 2 says.
2. `aligner` no longer imports `whisperx` and holds no model and no samples. It has a manager
   for one alignment helper (`python -m app.helpers.align`), started by the first request that
   may start one. It normalises the language code (`jpn`, `ja-JP` and `ja` are `ja`) before it
   sends it, as today, and answers `unsupported` for an empty language without a request.
3. `load_waveform(path, languages=())` runs before the job's first window, not inside a write
   session (refine's `_snapshot` session has ended): it starts the helper if none is alive, sends
   `load` (the helper always decodes the file again and replaces any earlier entry for that
   path), then `prepare` for each given language. It returns a small handle (the
   path and the length in seconds, no samples); `None` when the helper reports that the audio
   cannot be decoded or read (as today: refine then keeps every chunk of the file as it was); and it
   raises `aligner.AlignerUnavailable` when the helper cannot serve: it cannot start, is in
   back-off or closed, or it died, was killed or timed out during the `load` or a `prepare`.
   A `prepare` that fails (`load_failed`, `unsupported`) is not an error here: the chunk's own
   alignment reports it later, as today.
4. Refine calls `load_waveform` only when the file has at least one word row (a `.loft` subtitle
   file or any transcript without word rows needs no alignment and starts no helper, so refining it
   behaves as before whatever the helper's state). It passes the languages
   `realign_words_for_chunk` will align with (the language of each chunk's existing word rows),
   normalised, empties dropped, duplicates removed, in order of first appearance, at most 2; a chunk
   in a further language loads its model inside `align`. When `load_waveform` raises `AlignerUnavailable` the job ends at once, before
   any LLM call, with the existing `intelligence.refine.failed` event and a message that the
   aligner is unavailable; no chunk is touched.
5. For each window, right after its LLM call returns and before its write session opens, refine
   calls `aligner.is_loaded(handle)` (only when it has a handle). It is true only while the helper
   that did the `load` is alive in state `idle` or `busy` and still holds that path (the manager
   keeps the set of loaded paths, cleared when the helper changes, on `release` and on a failed or
   timed-out `load`; the handle carries the number of the helper that did the `load`, which counts
   up with every start). It is false for a helper that is absent, stopping, closed or replaced,
   and it takes the state lock only to read, never to wait for a request. The check is made only
   for a window that has at least one refined chunk with word rows (a window whose LLM call failed
   or whose chunks have no word rows opens no write session and aligns nothing). When it is false,
   refine calls `load_waveform` again (the same languages), outside any write session; at most 3
   reloads are made in one job, and a fourth need, or an `AlignerUnavailable` from a reload, ends
   the job with `intelligence.refine.failed`; windows already applied stay applied. A reload that
   returns `None` (the audio is now unreadable) continues the job with no handle: every later
   window's chunks are left as they were, counted and logged like a first load that returned `None`.
   A helper that dies between the check and the window's write session leaves that one window's
   chunks as they were (counted as skipped and logged as "aligner gone"); the next window reloads.
6. `align_segment(handle, ...)`, called with a write session open, sends `align` and **never starts
   a helper, never decodes a file and never waits for a helper to start**: when no helper is alive
   or the handle's path is not loaded in this helper, it returns `None` at once; the calls made in one
   write session share a **budget of 150 seconds** (waiting for the request lock plus the requests;
   refine marks the session with `aligner.window_budget()`): a call waits for the request lock at
   most 10 seconds and no longer than the budget left, its request's deadline is the `align`
   deadline (120 seconds) or the budget left, whichever is shorter, and once the budget is spent
   every further call in the session returns `None` at once; a skip for lack of the lock or the
   budget is logged as "aligner busy" and counted like any chunk left as it was. The helper loads a model that is in its cache directory but not in memory
   (evicted, or another language) inside `align`, within the budget; downloading is `prepare`'s
   job, done before the window. `prepare` downloads the model if it is missing **and loads it into
   memory** (it takes a place in the helper's two); a failed `prepare` is not recorded as prepared. `align_span(path, ...)` is called with no session open: it may start a helper, sends
   `prepare` for the language when this helper has not prepared it, (and returns its outcome at once when it is `unsupported`, `load_failed` or `error`, without an
   `align`), then `align` with a span: the
   helper decodes only `[start, end]` of the file, through `ffmpeg` into memory (16 kHz mono, no
   temporary file), does not cache it, and aligns the text inside it (the window is `0` to
   `end - start`).
7. The helper keeps at most 2 wav2vec2 models by language code, least recently used out first
   (today's cache), and the decoded waveforms by path until `release` or its exit. It replies with
   WhisperX's `segments` in order, each reduced to one list: its characters when the request says
   `chars` (a CJK language: `ja`, `zh`, `ko`, `th`), otherwise its words, each entry `{char or
   word, start, end}` with `start` and `end` possibly missing.
8. The server builds the units from those segments with the code it has today: the rows of every
   segment in segment order (a first segment with no rows does not hide later ones), tokens
   without times take the midpoint of their timed neighbours or the window edge, tokens outside
   the window are dropped, spans are shifted back to the file's timeline and clamped.
   `align_segment` returns the list or `None`; `align_span` returns `(outcome, units)`.
9. No request is sent, and no helper started, for: an empty language (`align_span` returns
   `("unsupported", None)`), a blank text (`align_segment` returns `None`; `align_span` returns
   `("no_result", None)`, as today) or a window with `end <= start` (`None`; `("unreachable",
   None)`), checked in that order, before any model is loaded. That order is a deliberate change: today the model
   is loaded first, so a blank text answered `unsupported` for a language with no model, `load_failed`
   (an attempt spent) when the model failed to load and `unreachable` (an attempt spent) for a window
   with `end <= start`; all three now clear the pending mark without spending one. No existing test
   pins the old outcomes for these inputs.
10. `job_scope()` still counts jobs. When the count falls to 0 `release_job()` stamps the time
    and then, under the state lock and only if the count is still 0 and the helper is `idle`,
    writes `release` (drop every model and waveform, then `gc.collect` and `malloc_trim` in the
    helper) and returns at once; it frees nothing in the server. When the helper is `busy` (a
    request of a cancelled job still in flight) no `release` is sent and the manager's sets stay as
    the helper holds them, so the models go with the idle stop instead. An `align` for a path the
    helper does not hold answers `outcome: unreachable`. A
    follow-up item that never aligns still enters and leaves the scope.
11. The indexer's idle task (every 60 seconds, on the event loop) calls
    `aligner.check_idle_unload()`. When no job holds the aligner and more than 60 seconds have
    passed since the end of the last request or the last job's exit, whichever is later, it tells
    the manager to stop the helper; it never waits. The helper exits and its imports return to
    the operating system.
12. The lifespan resets the alignment manager when it starts, like `blip.reset()`, and on shutdown
    starts its stop (in a thread) in the same step as the BLIP manager's, before the follow-up
    worker's stop is awaited.

Helper contract (reuses SPEC-ADDON-229; the points that differ):

1. The command is `[sys.executable, "-m", "app.helpers.align", "--cache-dir", <dir>, "--backend",
   "app.helpers.align_model"]`; `--backend` names the module that imports `whisperx` and aligns,
   so a test runs the real entry point over a fake backend.
2. Framing is one JSON line per message, no binary payload. Requests: `{"op":"load","id":N,
   "path":P}`; `{"op":"prepare","id":N,"language":L}`; `{"op":"align","id":N,"path":P,"span":null or
   [S,E],"chunk_start":CS,"chunk_end":CE,"text":T,"language":L,"chars":true|false}`;
   `{"op":"release"}`; `{"op":"stop"}`. Replies: `{"event":"loading"}` (imports done),
   `{"event":"ready"}`, `{"event":"loaded","id":N,"seconds":D}`, `{"event":"prepared","id":N}`,
   `{"event":"aligned","id":N,"segments":[...]}`, `{"event":"outcome","id":N,"outcome":
   "unsupported" | "load_failed" | "unreachable" | "no_result"}` and `{"event":"error","id":N,
   "message":"..."}`. An `error` does not stop the helper. Inside an `align` the helper does the
   model first and the audio second, as `align_span` does now, so a request with an unsupported
   language and an unreadable file answers `unsupported`; an exception while loading a model answers
   `outcome: load_failed` (WhisperX's own `ValueError` for a language with no model answers
   `unsupported`), an exception while decoding the span answers `outcome: unreachable`, and an
   exception inside `whisperx.align` answers `error`, which the server maps to `no_result`. An
   `error` on `load` becomes `unreachable` and on `prepare` `load_failed`.
3. Deadlines, each from the moment the manager begins writing the request: `load` 300 seconds,
   `prepare` 900 seconds (a first download of a model), `align` 120 seconds. `loading` is due 120
   seconds after the start and `ready` 30 seconds after `loading` (no model is loaded at start).
   **A start is complete at the helper's first reply to a `prepare` or an `align`, not at `ready`
   and not at a `load`**: a helper that dies, is killed or times out before that reply counts as a
   failed start (so a helper that is killed loading a large model every time reaches the 3-failure
   back-off, also in a refine job whose first request is a `load`); the count resets at that reply.
4. The environment allowlist, the process group and `close_fds`, the reader and writer threads,
   the stderr reader, the supervisor, the 10 second stop and 8 second shutdown, the state table
   and "one helper at a time" are SPEC-ADDON-229's, applied to this helper's own manager. The 3
   failed starts and 5 minute back-off apply as well.
5. "Idle" is as item 11 above, not `memory.blip_idle_unload`.
5a. The manager keeps, for the helper it holds, the set of loaded paths and the set of prepared
   languages; both are emptied when the helper changes and on `release`, and a path is removed on a
   failed or timed-out `load`. A language the helper evicted while the manager still lists it is
   harmless: an `align` loads an absent model itself.
5b. `release` is written to the pipe by the caller of `release_job`, synchronously, under the same
   state lock that begins a request, and only when that lock finds the helper `idle`; it has no
   id and no reply. Because the write is under that lock and in program order, it cannot reach the
   helper after a later `load`.
6. Whether the lifecycle code of `app/helpers/manager.py` is shared with the BLIP manager through
   a base class or copied is left to the implementation; BLIP's manager keeps every behavior and
   every test of SPEC-ADDON-229 unedited, except the exemption list of
   `tests/test_spec_addon_229_import_hygiene.py` (see Revises).

### 2. Failure cases

**SPEC-ADDON-233.**

- **`faster_whisper` fails to import for a reason of its own** (not installed, a broken
  `ctranslate2`): the exception reaches the caller exactly as it does now, and the thread's mark is
  gone.
- **`torch` is already in `sys.modules`** (the encoder fallback loaded it first, even half way):
  the loader changes nothing; `ctranslate2` sees the real `torch`, waiting for the other thread's
  import to finish as Python's per-module import lock makes it. The server then has `torch` for
  the encoders' reason.
- **Another thread imports `torch` while this thread is inside the loader** (an encoder worker):
  that thread gets the real module.
- **A code path needs `torch` through `ctranslate2`** (converting a model, `to_torch`): the server
  never does either; the failure would be `ctranslate2`'s own error. A lazy `import torch` made
  by `faster_whisper` or `ctranslate2` after the import is not covered: none was found
  (measured: transcription with VAD, word times and the batched pipeline leaves `libtorch`
  unmapped), and a new one would show as the R-5 check failing.

**SPEC-ADDON-234.** The outcomes follow-up sees from `align_span`:

| Outcome | When | Follow-up |
|---|---|---|
| `aligned` | units | stores them |
| `unsupported` | no wav2vec2 model for the language, or an empty language | clears the pending mark, as today |
| `no_result` | WhisperX returned nothing usable, or the helper's `error` on `align` | clears, as today |
| `load_failed` | the model could not be loaded (helper reply, or an `error` on `prepare`); the helper died, was killed or timed out during a `prepare` or `align` | counts toward `MAX_ALIGN_ATTEMPTS` (3), retried 600 seconds later, as today |
| `unreachable` | the audio could not be read or decoded; a window with `end <= start` | counts, as today |
| `unavailable` (new) | the helper cannot start, is in the 5 minute back-off, or the server is shutting down (checked first, so a request killed by the shutdown is `unavailable` too) | **does not touch `words_pending_attempts`**. Except at shutdown, follow-up raises a named `AlignerUnavailable` from `_realign_utterance`; `process_item` catches it where it catches other exceptions, logs one warning line and calls `_record_failure` (`attempts + 1`, `last_attempt_at`), and the item is due again after `RETRY_SECONDS` (600). An item whose `attempts` has reached 6 when it gets `unavailable` ends as the exhausted branch of `_realign_utterance` does (under the same stale-text guard: `words_pending` false and `words_pending_attempts` 0, no word row deleted or written), and is dropped. At shutdown (the aligner closed) `process_item` neither records a failure nor drops the item: nothing is spent, and the item is picked up by the next start |

- **`load_waveform` and `align_segment`** map the same way: `None` for `unsupported`, `unreachable`,
  `no_result` and `load_failed` (refine leaves the chunk's text and words as they were and counts
  it in `aligner_skipped_total`, as for any failed alignment today; every chunk of a file whose
  waveform is `None` is left as it was); `load_waveform` raises `AlignerUnavailable` for
  `unavailable` and for a death, kill or timeout during its `load` or `prepare`, and refine ends the
  job (items 4 and 5). A fourth need to reload in one refine job ends it too (item 5).
- **A helper that is killed in a request**: the group is killed and reaped on a timeout, the helper
  is discarded, and a late reply is never returned for another request.
- **A permanently unavailable helper** (the interpreter or `whisperx` is missing): each follow-up
  item is retried every 600 seconds, at most 6 times, and a start is tried at most once per 5 minute
  back-off; while an item exists Refine of that file answers 409 `busy` (`extraction.has_pending`; a new
  correction or restore is not refused by an item and makes the old one stale), which is why the
  retries are capped. The "corrected" event
  (`intelligence.transcript.updated`) is posted when `_realign_utterance` returns, so it is withheld
  until the item ends; each retry re-embeds the utterance and recomputes the file's keywords, as a
  retry of any failed item does today.
- **Two callers at once** (parallel folder refine jobs, follow-up beside a refine): one helper
  serves them one request at a time; a caller waiting behind another request has no deadline of
  its own, except `align_segment`'s 10 seconds. Refine's alignment already ran one window at a time
  under the write lock.
- **The helper is found dead before a request is written** (it died while idle): replaced once and
  the request is sent where a start is allowed; a second failure is a failed start. Under the
  write lock a dead helper is not replaced (step 6); refine restarts it before the next window.
- **The server shuts down or is killed while a helper runs**: the helper exits within 10 seconds,
  also while busy; after the lifespan began shutting down no helper starts and every call returns
  its failure value (`unavailable` for `align_span`). A follow-up item that was mid-`align_span` when
  the shutdown began spends no attempt.
- **A job that never calls `release_job`** (an unanticipated exit path): `job_scope` pairs them as
  today; a leaked count keeps the helper alive past 60 seconds and its models resident, as a leaked
  count keeps the models today.

### 3. States

**SPEC-ADDON-233.** None: the mark is set for the duration of one import call and always cleared.

**SPEC-ADDON-234.** The helper's states and their transitions are SPEC-ADDON-229's table
(`absent`, `starting`, `idle`, `busy`, `stopping`, `closed`); a transition not in that table does
not happen. The aligner's own state is the job count (0 or more, never negative) and the time of the
last request or last job exit; a helper in `idle` is moved to `stopping` only when the count is 0
and that time is more than 60 seconds old, under the state lock, and only if no request holds it. A
`release` is sent only to a helper in `idle`.

### 4. Data read and written

- Read: the audio file at the path the caller passes (decoded in the helper by `ffmpeg`), the
  Hugging Face cache under `settings.model_cache_dir` (wav2vec2 models).
- Written: the Hugging Face cache by the helper, on the first download of a model, as the
  in-process code did. Nothing else: the span decode that wrote a temporary `.wav` now decodes
  into memory, so no file is left by a killed helper. No table, column or file format. The words and
  chunks that refine and follow-up write are written by their own code from the same units.
- No model, setting, API or event is added; `intelligence.refine.failed` gains no field (its
  message names the cause).

### 5. External services

The helper reaches Hugging Face when a wav2vec2 model is not in the cache, as the server did. A
failed download is `load_failed`. No new outside call. The Whisper import adds none.

### 6. Authorization

None added. The helper is a child of the server, has no port, receives paths and text only over
its pipe and from the server's own callers (`validate_file_path` stays in refine; the follow-up
path comes from the index). Its environment is the allowlist: no `LLM_API_KEY*`, no
`CORE_INTERNAL_SECRET`, no cloud transcription key.

### 7. Effect on existing features

- **Refine** (`refine.py`) and **follow-up** (`followup.py`): the small changes of item 1, step 1;
  their tests that import a fake `whisperx` into the server move to the helper's backend (see
  Touch points; every case is kept).
- **Earlier invariants about the units** hold unchanged, because the server's post-processing is
  the same code fed the same segments: SPEC-ADDON-012/013/014 I5 and I6 (every segment's rows in
  order, an empty first segment, no rows gives `None`), SPEC-ADDON-127 I1 (`jpn`, `JPN`, `ja-JP`
  and `ja` select the `ja` model, per-character units), SPEC-ADDON-127 I3 (a chunk whose
  realignment fails keeps its text and words) and SPEC-ADDON-070 I3 (a corrected utterance's words
  are the units returned for its saved text within its span).
- **SPEC-ADDON-070 I13** (an utterance whose model cannot be loaded or whose audio cannot be
  reached ends with no word timings after its third failed attempt) holds for those two causes;
  the helper's own unavailability is not one of them, so it never ends an utterance's word timings.
- **BLIP** (SPEC-ADDON-228/229): behavior and tests unchanged; the two helpers are separate
  processes with separate managers.
- **Whisper transcription, VAD split, `haas_local`**: same text, times and words; only the import.
- **`aligner.release_job` no longer runs `gc.collect` and `malloc_trim` in the server**, because
  the server frees nothing there (the helper does, on `release`). SPEC-ADDON-232 I8 named it; this
  change revises that (see Revises). `whisper.unload_model` and `haas_local._release_recognizer` keep
  theirs.
- **`aligner.release_all`** stays a test hook: it zeroes the job count and the time stamps and
  frees nothing in the server.
- **The indexer's idle task** gains one call (`aligner.check_idle_unload`); an exception in one
  call still skips the rest of that tick, as before.
- **`app/encoders/*` build children** and the torch encoders are untouched.

### 8. Error behavior

A refine job whose aligner is unavailable ends with the existing failure event before it calls the
LLM, instead of running every window and keeping every chunk as it was. A chunk that could not be
aligned keeps its text and words. A corrected utterance whose alignment ends in a counted failure
keeps the behavior of `.claude/rules/design-decisions.md` (no word rows, subtitles from its text over
its span); one that ends `unavailable` stays pending and is retried. The log names the alignment
helper, its state and the reason (exit code or signal, timeout, malformed line, start failure) at the
levels SPEC-ADDON-229 uses; the loader logs nothing.

### 9. User-visible behavior

- Words, characters and times are the same for the same audio and text (I5).
- Memory: PID 1 holds no `torch` through either path; after the first alignment it does not climb
  by the model, the waveform or the `whisperx` import.
- Time: the first alignment after the helper exited pays an interpreter start, the `whisperx`
  import (about 3 seconds measured in-process) and the model load, all before the first window and
  outside the write lock; an alignment inside a helper's life costs the same as today plus a few
  hundred bytes of JSON. A follow-up backlog keeps one helper (its models are dropped between items,
  as today).
- The helper's process is alive for 60 to 120 seconds after the last job, so the container's total
  falls after that rather than at the job's end (its models and waveforms go at the job's end, or at the idle stop when a request was still in flight then).
- A refine started while the helper cannot start fails immediately instead of finishing with nothing
  applied.
- Docs: `docs/addons/intelligence.md` says alignment runs in a helper process that exits when
  idle, and that the Whisper import no longer brings `torch` into the server.

### 10. Non-functional

- Memory: I1 and I4 (R-5) set the server's side; the helper's peak is reported, not limited.
- Write lock: the calls one window's write session makes to the aligner share a budget of 150
  seconds (waiting plus requests, item 6); a request that times out kills the helper and the rest of
  the session's calls return `None` at once. A window therefore holds the lock at most 150 seconds
  longer than its own database work, so 150 seconds remain of the 300 second ceiling of
  `database.py` for that work (a window's database work is milliseconds to seconds). Contention is
  routine, not exceptional: parallel folder refine jobs and a follow-up item share the one request
  lock, and a job's `load` (up to 300 seconds) or `prepare` (up to 900 seconds) can hold it while
  another job's window aligns. A call that cannot get the lock or the budget skips its chunk, which
  is logged as "aligner busy" and counted like any left-as-it-was chunk; that cost is accepted
  instead of holding the write lock for longer. Other writers that queue behind several consecutive
  windows are as they are today.
- Loop stall: `aligner.check_idle_unload`, `acquire_job` and `release_job` return within 100
  milliseconds in every state; the helper's pipe reads and writes are in the manager's own threads.
- Size: a request carries a path and a chunk's text; a reply carries one chunk's words or
  characters (thousands of entries at most). No audio crosses the pipe.
- Privacy and cost: nothing leaves the machine that did not before.
- The server is not designed to run two processes on one data directory.

**Pass lines (R-5).** On a stack with ONNX encoders in use and the default models, with
transcription of videos with sound, a refine job and corrected utterances run in both an English
and a Japanese transcript, arm A (the previous addon commit) and arm B (this change), three runs
per arm in alternation, a fresh container each, settled for the same idle time. Refine needs an
LLM: the stack's LLM profile points at a small OpenAI-compatible stub in the same stack that
returns each chunk's text with its punctuation changed, the same stub in both arms.

1. SPEC-ADDON-233: after the transcription of the same videos and Whisper's idle unload, the mean
   `RssAnon` of PID 1 is at least 100 MiB lower in B than in A, every B run is below every A run,
   and `libtorch` is not mapped in B (`/proc/1/maps`).
2. SPEC-ADDON-234, settled: after the refine job and the corrections have finished and the helper
   has exited, the mean `RssAnon + RssFile` of PID 1 is at least 300 MiB lower in B than in A,
   every B run is below every A run, and `libtorch` is not mapped in PID 1 in B.
3. SPEC-ADDON-234, during the alignment: the highest `RssAnon + RssFile` PID 1 reaches while a
   refine job aligns is at least 300 MiB lower in B than in A (mean of three).
4. The worst `/health` response from inside the container, probed every 100 ms for the whole run,
   across the helper's start and a refine job, is no more than 250 ms above A's; the longest time
   the search-DB write lock is held in a window that aligns (read from the server's own timing, or
   the log) is no more than A's plus 150 seconds, and no `WriteLockTimeout` is logged.
5. The helper's process is gone 150 seconds after the last job, and while a follow-up backlog of at
   least 5 items runs, one helper serves all of them.
6. The units (`text`, start, end) the **refine** path stores for the same audio and text are equal
   between A and B to the millisecond; the stored transcript text, chunk count and words of the
   Japanese and English files are equal; a transcription of the same video gives equal text and word
   times. The **follow-up** path has no arm-A baseline (A returns `no_result`, see the Summary): in B a
   corrected utterance of each language has word rows, their texts equal the units arm A's in-process
   `align_segment` gives on the whole-file waveform for the same text and span, and each start and end
   is within 100 ms of A's.
7. With the helper's interpreter made unable to start (a stack variant), a corrected utterance keeps
   its pending mark and its attempt count after three retries, and a refine request ends with
   `intelligence.refine.failed` without an LLM call.

A drop short of its line is reported to the owner, who decides whether to ship it; a loop
stall over the limit, a lock hold over the limit, a changed unit, text or word time, or a helper
that outlives its 150 seconds is a failure. The lines are set from the standalone figures in the
Summary (141 MiB for the Whisper import; about 0.6 to 0.8 GiB for `whisperx` and the model); they are
reviewed against the measured difference.

## Touch points

- `addons/intelligence/app/workers/aligner.py` (no `whisperx`; manager use; `load_waveform` handle,
  languages and `AlignerUnavailable`; `is_loaded`; `release_job`; `release_all`; `check_idle_unload`)
- `addons/intelligence/app/workers/refine.py` (the languages passed to `load_waveform`, the
  `is_loaded` check before each window, the failure event when the aligner is unavailable)
- `addons/intelligence/app/workers/followup.py` (`_realign_utterance` treats `unavailable`)
- `addons/intelligence/app/helpers/align.py` and `addons/intelligence/app/helpers/align_model.py`
  (new: the entry point and the backend that imports `whisperx`), and a manager module for it
- `addons/intelligence/app/helpers/manager.py` (the lifecycle shared with the new manager; BLIP's
  behavior unchanged)
- `addons/intelligence/app/workers/ml_imports.py` (`import_faster_whisper` and the refusal)
- `addons/intelligence/app/workers/whisper.py`, `addons/intelligence/app/workers/transcription/haas_local.py`
  (the three `faster_whisper` imports)
- `addons/intelligence/app/main.py` (the lifespan reset and the stop of the alignment manager)
- `addons/intelligence/app/indexer.py` (the idle task's call)
- Tests that import a fake `whisperx` into the server or read the aligner's module state, to move to
  the helper's backend or the manager (no case dropped): `addons/intelligence/tests/refine_align_rig.py`,
  `tests/test_refine_aligner.py`, `tests/test_refine_aligner_sentences.py`,
  `tests/test_words_alignment.py`, `tests/test_refine_speaker_id_clearing.py`,
  `tests/test_spec_addon_127_language_codes.py`, `tests/test_spec_addon_128_refine_alignment_failure.py`,
  `tests/test_spec_addon_070_followup.py`, `tests/test_spec_addon_070_followup_vectors.py`,
  `tests/test_spec_addon_070_068_invariants.py` (it patches `aligner._load_align_model`),
  `tests/test_spec_addon_232_memory.py` (its `aligner.release_job` guard, replaced per the revision
  below); the tests that run `_run_refine_job` against the real aligner with only `job_scope`
  patched, which must keep passing without starting a helper: `tests/test_addon_event_drive.py`,
  `tests/test_refine_accept_text_key.py`, `tests/test_refine_fts_reindex.py`,
  `tests/test_refine_job_model.py`, `tests/test_spec_addon_068_protection_redo.py`;
  `tests/test_ml_imports.py` and the tests of the whisper and `haas_local` loaders that put fakes
  in `sys.modules`; `tests/test_spec_addon_229_import_hygiene.py` (its exemption list gains
  `align_model.py`, and its checks over `app/helpers/*.py` and the subprocess import of every
  helper module are kept for every other module, the new manager included; `aligner.py` gets the
  same import check, per the revision below)
- `docs/addons/intelligence.md`
- `docs/specs/INDEX.md`
- The Docker image: unchanged; the helper is the same interpreter and packages.
- The addon is a git submodule: the addon change merges first, then the core pointer
  (`addons/intelligence`) is bumped in the same core pull request.
- Protected paths: none edited (`process/`, `scripts/process/`, `docs/process/` except the
  review record under `docs/process/reviews/`).

## Invariants

Checked in CI over a real subprocess running a fake helper script, or the real entry point over a
fake backend; the loader's lines (I1 to I3) in a subprocess with a fake `torch`, `transformers` and
`ctranslate2` on `PYTHONPATH` (the fake `ctranslate2` does `try: import torch` as the real one does),
because the suite's `conftest.py` puts stubs for those names into `sys.modules` and a name already
there is returned as it is; unless the line says R-5 (the real libraries are measured there).
I1 to I3 belong to SPEC-ADDON-233; I4 to I24 to SPEC-ADDON-234.

I1. (R-5 for the real libraries) After the server has imported `faster_whisper` through the loader,
with `torch` not imported before and no encoder thread importing it (ONNX encoders in use),
`torch` and `transformers` are not in `sys.modules`; after a
transcription of a video with sound on a server with ONNX encoders in use, `libtorch` is not mapped
in PID 1.
I2. The loader refuses `torch` and `transformers` (and their submodules) only to the thread that is
inside it: another thread importing either at the same time gets the real module; a name already in
`sys.modules` is never removed or replaced, before, during or after; the thread's mark is cleared when
the import raises; an import error of `faster_whisper` itself reaches the caller unchanged.
I3. (R-5) For the same audio the transcription's text, segment times and word times with the loader
equal those without it; no module under `app/` other than `app/workers/ml_imports.py` imports
`faster_whisper` or `ctranslate2` (found by walking the syntax tree, whatever the nesting, and including `importlib.import_module(...)` and `__import__(...)` calls whose argument names `faster_whisper` or `ctranslate2`, in `app/workers/whisper.py` and `app/workers/transcription/haas_local.py` as in any other module).
I4. The server process never imports `whisperx`: no module under `app/` other than
`app/helpers/align_model.py` has an `import whisperx` or `from whisperx`, whatever the nesting, and
after `load_waveform`, `align_segment` and `align_span` in a test the server's `sys.modules` has no
`whisperx`. The handle `load_waveform` returns has exactly the attributes path, seconds and helper number, and no
sequence of samples. (R-5) After a refine job and corrected utterances on a server with ONNX encoders
in use, `libtorch` is not mapped in PID 1.
I5. The units `align_segment` and `align_span` return for a request equal, text and times, what the
tests of SPEC-ADDON-012/013/014 I5 and I6, 127 I1 and I3 and 070 I3 pin for the same WhisperX
segments: tokens without times are interpolated between their timed neighbours or the window edge,
tokens outside the window are dropped, spans are shifted back and clamped, CJK languages get
characters and others words. (R-5) For the same audio, text and language the units equal arm A's to
the millisecond.
I6. A reply is delivered only to the request whose id it carries; after a timeout (300 seconds for
`load`, 900 for `prepare`, 120 for `align`, from the start of the write, firing also while the write is
blocked) the helper's group is killed and the helper discarded, so a late or foreign reply is never
returned for another request; the standard output carries only protocol lines and a malformed line
never completes a request.
I7. The helper's environment is exactly the allowlist of SPEC-ADDON-229 item 9, so it contains no
`LLM_API_KEY*`, no `CORE_INTERNAL_SECRET` and no cloud transcription key; it is started with
`close_fds` and in its own process group.
I8. At most one alignment helper is alive at any time, including while the previous one stops, and
the BLIP helper's state is never changed by it; when the server process ends, by a clean exit or by
being killed, the helper has exited within 10 seconds even while busy; after every timeout kill and
every exit no process of its group remains and no zombie is left; after the lifespan began shutting
down no helper starts and every call returns its failure value within 8 seconds.
I9. A start is complete at the helper's first reply to a `prepare` or an `align` (a reply to a `load`
does not complete it): after 3 consecutive starts that ended (a death, a kill or a timeout) before that
reply no helper starts for 5 minutes and each call returns its failure value at once; that reply resets
the count; a helper found dead before a
request is written is replaced once where a start is allowed, and the request sent.
I10. `align_span` returns `("unavailable", None)` when the helper cannot start, is in back-off or the
server is shutting down, `("load_failed", None)` when the helper died, was killed or timed out in a
`prepare` or an `align`, and the outcomes of the table in item 2 otherwise; follow-up spends one of
`MAX_ALIGN_ATTEMPTS` on exactly `load_failed` and `unreachable` and none on `unavailable`, which
leaves `words_pending` and `words_pending_attempts` as they were (see I22 for the retry and its
cap); `load_waveform` raises `AlignerUnavailable` for the same causes and for a death, kill or
timeout during its `load` or `prepare`, and returns `None` for unreadable audio; a chunk or utterance never gets words from another request's reply.
I11. The helper exits only when no `job_scope` holds the aligner and more than 60 seconds have passed
since the end of the last request or the last job's exit (clock injected, checked at the idle task's
tick); a helper with a request in flight or a job held is never stopped; `check_idle_unload`,
`acquire_job` and `release_job` return within 100 milliseconds while a request is in flight, while a
helper is starting, while it is stopping and while it hangs; the next call after an exit starts a new
helper and succeeds; when the count falls to 0 a `release` is written, under the state lock, only if the count is still 0
and the helper is `idle`, after which it holds no model and no waveform; a `busy` helper gets none,
and a `release` never reaches a helper after a later job's `load` has completed.
I12. `align_segment` called with a write session open never starts a helper and never decodes a
file; with no live helper, or with a path not loaded in it, it returns `None` without a request; the
calls of one write session share a budget of 150 seconds (waiting for the request lock, at most 10
seconds a call, plus the requests, each with the deadline of 120 seconds or the budget left,
whichever is shorter); once the budget is spent, or after a request of the session timed out and
killed the helper, every further call in the session returns `None` at once and is logged as
"aligner busy" or "aligner gone". A fake helper that answers every request at 119 seconds therefore
still lets a window of 10 chunks hold the write lock at most 150 seconds beyond its own database work.
I13. Refine's `load_waveform` runs only for a file with at least one word row, after its snapshot
session has ended and before the first window's write session, passes the languages
`realign_words_for_chunk` will use (normalised, empties dropped, duplicates removed, at most 2), and
starts the helper and loads the models there; a job whose `load_waveform` raises `AlignerUnavailable`
before the first window ends with `intelligence.refine.failed` and makes no LLM call. Refining a file
with no word rows starts no helper and behaves as before whatever the helper's state (SPEC-ADDON-127
I7, SPEC-ADDON-020 I6).
I20. For each window that has at least one refined chunk with word rows, after its LLM call and before
its write session, refine calls `is_loaded`, outside any write session, and reloads when it is false;
a window with no such chunk makes neither the check nor a reload; at most 3 reloads are made in one
job, and a fourth need, or an `AlignerUnavailable` from a reload, ends the job with
`intelligence.refine.failed`, leaves chunks, words and the kept original of every window not yet
applied untouched, and leaves applied windows applied; a reload that returns `None` continues the job
with no handle and leaves every later chunk as it was; a helper that dies between the check and the
window's write session leaves only that window's chunks as they were, and the next window reloads.
I14. The helper keeps at most 2 wav2vec2 models, least recently used out first; `load` always decodes
the file again and replaces the entry for its path, so a file replaced at the same path is never
aligned against the old samples; an `align` with a span decodes only that span, caches nothing and
leaves no temporary file; an `align` without a span uses the waveform loaded for its path.
I15. No request is sent and no helper started for an empty language, a blank text or a window with
`end <= start`, and `align_span` answers `unsupported`, `no_result` and `unreachable` for them in that
order of precedence; an `error` reply becomes `unreachable` for `load`, `load_failed` for `prepare`
and `no_result` for `align`, while inside an `align` a model-load exception answers `load_failed`, a
span-decode exception `unreachable`, and a `whisperx.align` exception `error`; an `align` with an
unsupported language and an unreadable file answers `unsupported`.
I16. `aligner.release_job` runs no `gc.collect` and no `malloc_trim` in the server, and after the last
job's exit the aligner module holds no model object and no sequence of samples (found by walking the
module's globals and the manager's state); the BLIP helper and the alignment helper share no state
object, and each one's start, stop and back-off leave the other's state unchanged.
I17. The lifespan resets the alignment manager when it starts, so a second lifespan in the same
process starts a helper again, and on shutdown stops it in the same step as BLIP's, before the
follow-up worker's stop is awaited.
I18. A corrected utterance whose audio can be read and whose language has a model receives word rows
from `align_span` (the follow-up path returns `aligned` with units), where the shipped code returns
`no_result` for every input because `decode_span` returns a context-manager object. `decode_span` is
removed from the server; the helper decodes the span. The test runs a real file through the helper's
real entry point over a fake backend and asserts the units reach the stored words.
I19. The manager's set of loaded paths and prepared languages is emptied when the helper changes and
on `release`, and a path leaves it on a failed or timed-out `load`; `release` is written under the
lock that begins a request, so it never reaches a helper after a later `load`, and `is_loaded` is true
only for an `idle` or `busy` helper that holds the path and whose number equals the handle's (false for
an absent, stopping or closed one and for a handle of an earlier helper, also when the same path was
loaded again in a later one); `is_loaded` joins `check_idle_unload`, `acquire_job` and `release_job` in
returning within 100 milliseconds in every state, and takes the state lock only to read.
I21. A start that ends (a death, a kill or a timeout, never a clean stop or the shutdown) before the
helper's first reply to a `prepare` or an `align`, whatever that reply is (`prepared`, `aligned`, an
`outcome` or an `error` all complete it), counts as failed, whichever request it died in, including a
`load`; after that reply a death is a failure of its request and is not counted; a clean exit or stop
before any such reply counts neither way. BLIP's own start rule (`ready`) is unchanged, whatever the
two managers share.
I22. In `process_item` an `AlignerUnavailable` is handled as the table in item 2 says: one warning
line, `attempts + 1` and `last_attempt_at`, the item due again after 600 seconds, `words_pending` and
`words_pending_attempts` untouched; an item whose `attempts` has reached 6 ends as the exhausted
branch of `_realign_utterance` does and is dropped, so that Refine of the file is no longer refused
with 409 `busy`; with the aligner closed by the shutdown the item is neither recorded as failed nor
dropped, and its `attempts` and the chunk's marks are as they were.
I23. `align_span` answers, in this order and without a request, `unsupported` for an empty language,
`no_result` for a blank text, `unreachable` for a window with `end <= start`; after a failed
`prepare` it answers that `prepare`'s outcome without an `align`, and the manager does not record the
language as prepared.
I24. The `prepare` of a language loads its model into the helper's memory (a place in its two) after
downloading it when it is missing; two languages that normalise to the same code prepare once.

## Revises

SPEC-ADDON-222 I7. Only the startup task, holding `.lock`, starts a build child, one at a time per data directory, and only it creates, rewrites or deletes anything under `onnx/1/` (a child writes only into its own `<tmp>`); an encoder call starts no process and writes nothing there; no deletion reaches outside `onnx/1/`; the Hugging Face cache is not written by the build; the BLIP helper of SPEC-ADDON-229 and the alignment helper of SPEC-ADDON-234 are the only other children of the server that load torch, at most one of each is alive, neither writes anything under `onnx/1/`, and each may write the Hugging Face cache on a first download.
SPEC-ADDON-222 I7b. After a clean shutdown, or after the task raises, no build child is running, no `.tmp-*` remains, the lock is released, and a status that read `building` has the `attempts` it had before that build; no BLIP helper and no alignment helper is running 10 seconds after a clean shutdown.
SPEC-ADDON-229 I8. When the server process ends, by a clean exit or by being killed, the BLIP helper has exited within 10 seconds even while it is busy; after every timeout kill and every exit no process of its group remains and no zombie is left, including a helper that died while idle.
SPEC-ADDON-229 I10. At most one BLIP helper is alive at any time, including while the previous one is stopping: a request that arrives during `stopping` starts its helper only after the old one has exited; two callers at once get their own results.
SPEC-ADDON-229 I12. The third-party imports of `app/helpers/` other than `app/helpers/blip_model.py` and `app/helpers/align_model.py`, and of `app/workers/blip.py` and `app/workers/aligner.py`, are limited to the standard library, `numpy` and `PIL` (the addon's own modules aside), so the server never imports `torch`, `transformers` or `whisperx` through them.
SPEC-ADDON-232 I8. `whisper.unload_model` and `haas_local._release_recognizer` (when it drops a loaded recognizer) still run `gc.collect()` and then `malloc_trim` once each; `aligner.release_job` holds nothing in the server to free and runs neither.

## Checked, no action

- **A new setting for the linger.** The 60 seconds is a constant. `memory.blip_idle_unload` is
  BLIP's, and a setting nobody asked for is a screen to explain.
- **Keeping the helper's models between follow-up items.** Models and waveforms are dropped when the
  count falls to 0, as today, so a backlog reloads a model per item (1 to 2 seconds measured) and
  keeps only the process; holding models for a linger would raise the container's total for
  something the owner does not see.
- **Moving the post-processing (and the flattening of segments) into the helper.** It is pure Python
  on the segments and stays where its tests and the earlier invariants about it are; the pipe carries
  thousands of small entries at most.
- **Blocking `torch` and `transformers` with a process-wide `sys.modules` entry.** Another thread
  importing `torch` during that window would fail (the SigLIP and embedder fallbacks run in worker
  threads); the mark is per thread (I2).
- **`importlib.util.find_spec` from the marked thread.** The refusal is `ModuleNotFoundError`, which is
  what `import` raises and `try: import` handles; the import of `faster_whisper` and a transcription
  complete with it, measured in the image's versions (faster-whisper 1.1.0, ctranslate2 4.4.0). A
  later version that behaves differently shows as I1's R-5 check or the transcription failing.
- **Blocking `torchaudio` too.** `import faster_whisper` does not import it (measured).
- **Replacing `faster_whisper` or `ctranslate2`.** Out of scope; the import is the only cost.
- **A helper for Whisper itself.** The model is already released on idle and its import is clean after
  this change; the helper would add a process for no remaining memory.
- **Preparing a model per window or per chunk.** `load_waveform` prepares the file's languages once;
  a chunk in another language loads from the cache inside `align` (1 to 2 seconds) or, when it must
  download, fails as `load_failed` and is left as it was.
- **A GPU path** (`device="cpu"` in both the server and the helper today).
- **Addon calls to real third-party services.** Hugging Face only, as before.
- **The `torch` floor of the encoder fallback.** Unchanged; it is SPEC-ADDON-222's.
- **Whether a helper killed in a request should be `unavailable` too.** It is counted (`load_failed`)
  in `align_span`: a request that kills the helper is a property of that model or audio, and three
  tries 10 minutes apart end it. That holds for a follow-up backlog too, because each item's attempt
  count is its own and a helper that dies in an item's `prepare` or `align` counts toward the
  back-off (I9), so a helper that dies on every request reaches the 5 minute back-off after three
  items and later items get `unavailable`, capped at 6 retries each.
- **Capping a refine job's helper kills beyond 3 reloads.** A fourth need to reload ends the job (I13); a
  helper that dies in a window's `align` also counts toward the back-off, so repeated death ends in
  `AlignerUnavailable` at the next reload.
- **`decode_span`'s defect inside the old in-process code.** It is not fixed there: the in-process
  decode is removed and the helper decodes the span (I18). No separate fix is shipped first, because
  it would be thrown away by this change.
- **Retrying `unavailable` by something other than a raise.** Follow-up has one retry mechanism
  (an exception, which `_record_failure` turns into `attempts + 1` and `last_attempt_at`); the item's
  own `attempts` is the counter of the 6-retry cap, and the exception is a named `AlignerUnavailable`
  caught where `logger.exception` is today so that it logs one warning line.
