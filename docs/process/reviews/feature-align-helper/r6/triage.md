# Triage: r6

## Trajectory

This run:
- none

Earlier runs:
- none

C findings so far: 0

## Verdict

Verdict: FAIL

Reasons:
- open finding claude-read:R1 is bucket A or BLOCKER
- open finding claude-read:R2 is bucket A or BLOCKER

## Read coverage

Scope: full (ordinal 1)

Product files:
- addons/intelligence/app/helpers/align.py — full: Read the whole file.
- addons/intelligence/app/helpers/align_manager.py — full: Read the whole file.
- addons/intelligence/app/helpers/align_model.py — full: Read the whole file.
- addons/intelligence/app/indexer.py — full: Read both changed hunks: the import block and the whole _idle_unload_worker function.
- addons/intelligence/app/main.py — full: Read every changed hunk with the whole lifespan function (lines 1-540).
- addons/intelligence/app/workers/aligner.py — full: Read the whole file.
- addons/intelligence/app/workers/followup.py — full: Read the whole file.
- addons/intelligence/app/workers/ml_imports.py — full: Read the whole file.
- addons/intelligence/app/workers/refine.py — full: Read the whole file.
- addons/intelligence/app/workers/transcription/haas_local.py — full: Read the changed hunk with its whole enclosing function _speech_spans, and lines 1-330 around it.
- addons/intelligence/app/workers/whisper.py — full: Read both changed hunks with their whole enclosing functions _ensure_loaded and _speech_seconds, and _build_chunks_from_words.

Test files:
- addons/intelligence/tests/align_fake_backend.py — full: New file; its whole content was read in the diff.
- addons/intelligence/tests/align_fake_helper.py — full: New file; its whole content was read in the diff.
- addons/intelligence/tests/align_helper_doubles.py — full: New file; its whole content was read in the diff.
- addons/intelligence/tests/align_server_driver.py — full: New file; its whole content was read in the diff.
- addons/intelligence/tests/conftest.py — full: Read the changed hunk, which is one whole fixture.
- addons/intelligence/tests/fixtures/fake_ml_libs/ctranslate2/__init__.py — full: New file; its whole content was read in the diff.
- addons/intelligence/tests/fixtures/fake_ml_libs/ctranslate2/converters.py — full: New file; its whole content was read in the diff.
- addons/intelligence/tests/fixtures/fake_ml_libs/ctranslate2/model_spec.py — full: New file; its whole content was read in the diff.
- addons/intelligence/tests/fixtures/fake_ml_libs/faster_whisper/__init__.py — full: New file; its whole content was read in the diff.
- addons/intelligence/tests/fixtures/fake_ml_libs/faster_whisper/probe.py — full: New file; its whole content was read in the diff.
- addons/intelligence/tests/fixtures/fake_ml_libs/faster_whisper/vad.py — full: New file; its whole content was read in the diff.
- addons/intelligence/tests/fixtures/fake_ml_libs/sentence_transformers/__init__.py — full: New file; its whole content was read in the diff.
- addons/intelligence/tests/fixtures/fake_ml_libs/torch/__init__.py — full: New file; its whole content was read in the diff.
- addons/intelligence/tests/fixtures/fake_ml_libs/torch/nn/__init__.py — full: New file; its whole content was read in the diff.
- addons/intelligence/tests/fixtures/fake_ml_libs/torchvision/__init__.py — full: New file; its whole content was read in the diff.
- addons/intelligence/tests/fixtures/fake_ml_libs/transformers/__init__.py — full: New file; its whole content was read in the diff.
- addons/intelligence/tests/fixtures/fake_ml_libs/transformers/models/__init__.py — full: New file; its whole content was read in the diff.
- addons/intelligence/tests/refine_align_rig.py — partial: Read every changed hunk in the diff, not all of the enclosing functions.
- addons/intelligence/tests/test_refine_aligner.py — partial: Read every changed hunk in the diff, not all of the enclosing functions.
- addons/intelligence/tests/test_refine_aligner_sentences.py — partial: Read every changed hunk in the diff, not all of the enclosing functions.
- addons/intelligence/tests/test_spec_addon_068_protection_redo.py — partial: Read every changed hunk in the diff, not all of the enclosing functions.
- addons/intelligence/tests/test_spec_addon_070_068_invariants.py — partial: Read every changed hunk in the diff, not all of the enclosing functions.
- addons/intelligence/tests/test_spec_addon_127_language_codes.py — partial: Read every changed hunk in the diff, not all of the enclosing functions.
- addons/intelligence/tests/test_spec_addon_229_import_hygiene.py — partial: Read every changed hunk in the diff, not all of the enclosing functions.
- addons/intelligence/tests/test_spec_addon_232_memory.py — partial: Read every changed hunk in the diff, not all of the enclosing functions.
- addons/intelligence/tests/test_spec_addon_233_whisper_loader.py — full: New file; its whole content was read in the diff.
- addons/intelligence/tests/test_spec_addon_234_aligner.py — full: New file; its whole content was read in the diff, and the I12 tests were read again in the file.
- addons/intelligence/tests/test_spec_addon_234_entry_point.py — full: New file; its whole content was read in the diff.
- addons/intelligence/tests/test_spec_addon_234_idle_and_release.py — full: New file; its whole content was read in the diff.
- addons/intelligence/tests/test_spec_addon_234_import_hygiene.py — full: New file; its whole content was read in the diff.
- addons/intelligence/tests/test_spec_addon_234_lifecycle.py — full: New file; its whole content was read in the diff.
- addons/intelligence/tests/test_spec_addon_234_refine_followup.py — full: New file; its whole content was read in the diff.
- addons/intelligence/tests/test_spec_addon_234_span_window_end.py — full: Read the whole file.

## Needs a human

### needs_human_record (claude-read:R3)

Question: The helper reports every ValueError raised while a model loads as unsupported, and WhisperX appears to raise ValueError also when a Hugging Face download fails, so a failed download would be treated as a language without a model.
Impact: If Hugging Face cannot be reached at the first alignment in a language whose model is hosted there (Japanese, for example), the corrected utterance loses its pending mark at once and stays without word times; it is not retried 600 seconds later. A model already in the cache is not affected.
Evidence: addons/intelligence/app/helpers/align.py:183-188 and 196-201 map except ValueError to outcome unsupported and any other exception to load_failed; addons/intelligence/app/helpers/align_model.py:91-95 passes whisperx.load_align_model's exception through unchanged; addons/intelligence/app/workers/followup.py:402-404 clears the pending mark for unsupported. That whisperx 3.3.1 wraps any Hugging Face load failure in a ValueError is from memory of the library; its source was not found on this machine.
Recommendation: Decide unsupported from whether WhisperX has a default model for the language, and report any other ValueError from the load as load_failed.
Note: The addon half is confirmed: helpers/align.py:183-185 and 196-198 answer unsupported for any ValueError from get_model and load_failed for any other exception; helpers/align_model.py:91-95 passes the exception of whisperx.load_align_model through unchanged; followup.py:402-404 clears the pending mark for unsupported without a retry. The library half could not be checked: no copy of whisperx 3.3.1 was found in the paths searched, and commands cannot be run. Question to settle by reading whisperx/alignment.py in the addon image: does load_align_model catch every exception of the Hugging Face from_pretrained calls and re-raise it as ValueError? If it does, a failed download for a Hugging Face language such as Japanese is answered unsupported, while spec section 5 says a failed download is load_failed and I15 says a model-load exception answers load_failed. The mapping itself is older than this change: the in-process aligner in a sibling worktree (video_share-idle-trim/addons/intelligence/app/workers/aligner.py:149-158) has the same except ValueError branch; that file was not confirmed to be the base commit.

## Unspecified behavior, recorded

- claude-read: When one caller's load or first prepare ends the helper before its start is complete, every other caller already waiting for the request lock returns unavailable (failed_start) without trying a start of its own, so a parallel refine job of another file ends with intelligence.refine.failed.
  - F1 × I4 = 4, claude-read: It needs parallel refine jobs or a follow-up item beside one, plus a helper death or timeout during its first requests. The job fails visibly and can be started again. The rule is inherited from SPEC-ADDON-229 but now also covers a load death.
  - F1 × I4 = 4, claude-verify: Triggered when a helper dies, is killed or fails to start in one caller's load or first prepare while another caller already waits for the request lock (align_manager.py:237 and 249-250), so it needs a helper failure to coincide with parallel work such as a folder refine; the user sees the other file's refine end with a failure event and has to start it again, with no chunk changed.
- claude-read: A corrected utterance whose span lies past the end of the readable audio appears to decode to no samples without an ffmpeg error, so it ends as no_result (pending mark cleared at once) rather than unreachable (counted and retried).
  - F0 × I3 = 0, claude-read: It needs a file replaced by a shorter one, or a transcript whose times run past the audio, and then a correction in that part. The utterance stays without word times in either case. The ffmpeg behavior was not executed.
  - F1 × I2 = 2, claude-verify: Triggered by correcting an utterance whose span starts after the readable audio ends, for example a wrong timestamp at the tail of a transcript; the alignment ends once instead of being retried, and the user sees the same result either way, subtitles from the corrected text over its span.
- claude-read: A follow-up item dropped after its sixth unavailable retry posts no intelligence.transcript.updated event, while the exhausted branch of _realign_utterance is followed by one.
  - F0 × I1 = 0, claude-read: Only the pending marks change on that path and no component renders wordsPending, so a page that is open shows the same rows with or without the event.
  - F1 × I2 = 2, claude-verify: Triggered when the helper stays unavailable for all the retries of a correction, about an hour (followup.py:219-225 drops the item without the event posted at followup.py:300-307); an open transcript panel is not refreshed (TranscriptSection.tsx:424-432) until it is reloaded, while no word row has changed and Refine is accepted again.

## Findings

A: 2
B: 2
C: 0

### claude-read:R2 — bucket A, MEDIUM, open

Claim: align_span drops the last word of a corrected utterance when the span length is not a whole number of milliseconds and the helper's millisecond-rounded end lands just above it.
Impact: The corrected utterance is stored as aligned but without its last word, and without a trailing untimed punctuation mark, whose midpoint then also lies past the window. The word-level subtitle silently misses the end of the sentence and nothing is logged. It needs a chunk whose bounds are off the millisecond grid, which Refine creates, and a last word that reaches the window edge (1 of 8 corrected utterances in the recorded R-5 diagnosis).
Evidence: addons/intelligence/app/workers/aligner.py:559 sets window_length = round(end - start, 6), which removes only float noise, and aligner.py:389 skips a unit when te > chunk_end. Off-grid bounds arise in normal use: aligner.py:381-384 gives an untimed token the unrounded midpoint of its neighbours, addons/intelligence/app/workers/refine.py:290-291 stores it, and addons/intelligence/app/workers/whisper.py:685, 690 and 733 copy word times unrounded into the rebuilt chunk's start and end. When the chunk start is off the grid and its end is on it, whole-file alignment (align_segment, times rounded on the absolute timeline) keeps a last word ending at the chunk end, while the span path rounds relative to the off-grid start and can drop it. When only the end is off the grid, align_segment has the same pre-existing half-millisecond edge.
Repro: not_reproduced (no command could be run; derived from the code). Test that would show it: in test_spec_addon_234_span_window_end.py add the span (2.0005, 5.188), whose window is 3.1875, and let the fake helper reply a last word ending at 3.188. align_span returns the units without that word. The four spans in that file (lines 24-29) all have bounds on the millisecond grid, so the current test passes.
Introduced: introduced
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> In the span path accept a unit that ends within half a millisecond past the window (the later clamp to end already bounds it), and add off-grid spans to the regression test.

</details>

### claude-read:R1 — bucket A, LOW, open

Claim: align_segment fixes the request's timeout from the budget left before it waits for the request lock, so the time spent waiting is not deducted and one write session can exceed its shared 150 second budget.
Impact: When another job or a follow-up item holds the request lock while a window aligns, and this window's request then runs to its deadline, the search-DB write lock is held up to about 10 seconds longer than the declared 150 seconds (about 160 seconds). It stays under the 300 second ceiling, so other writers wait longer rather than fail.
Evidence: addons/intelligence/app/workers/aligner.py:461-481 computes lock_wait = min(10, budget_left) and timeout = min(120, budget_left) from the same budget_left and passes both to manager.align. addons/intelligence/app/helpers/align_manager.py:241 acquires the lock first (282-295 may consume lock_timeout), and align_manager.py:357-363 then sets _request_deadline = now + timeout with the clock read after the wait. With 31 seconds left, a 10 second wait is followed by a 31 second deadline, which ends 10 seconds past the budget.
Repro: not_reproduced (no command could be run; derived from the code). Test that would show it, with the injected clock and the gated fake helper: inside one window_budget(), let the first align_segment answer at 119 s; have another thread hold the request lock with a gated align_span; start the second align_segment, advance 9 s, release the other request, and never answer the second one. It ends at 119 + 9 + 31 = 159 s. The existing I12 tests cover the lock wait (test_spec_addon_234_aligner.py:789) and the shared budget without contention (test_spec_addon_234_aligner.py:851) separately, so they pass.
Introduced: introduced
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> Pass the absolute budget deadline to the manager and take min(now + 120, deadline) in _begin_request_locked, or recompute the timeout after the request lock was obtained; add the contended case to the I12 tests.

</details>

### claude-read:R3 — bucket B, LOW, open

Claim: The helper reports every ValueError raised while a model loads as unsupported, and WhisperX appears to raise ValueError also when a Hugging Face download fails, so a failed download would be treated as a language without a model.
Impact: If Hugging Face cannot be reached at the first alignment in a language whose model is hosted there (Japanese, for example), the corrected utterance loses its pending mark at once and stays without word times; it is not retried 600 seconds later. A model already in the cache is not affected.
Evidence: addons/intelligence/app/helpers/align.py:183-188 and 196-201 map except ValueError to outcome unsupported and any other exception to load_failed; addons/intelligence/app/helpers/align_model.py:91-95 passes whisperx.load_align_model's exception through unchanged; addons/intelligence/app/workers/followup.py:402-404 clears the pending mark for unsupported. That whisperx 3.3.1 wraps any Hugging Face load failure in a ValueError is from memory of the library; its source was not found on this machine.
Repro: not_reproduced. To check: in the image, with an empty model cache and no network, send a prepare for ja to app.helpers.align and read the outcome; load_failed is expected and unsupported is predicted. The fake backend raises ValueError only for a language listed as unsupported (tests/align_fake_backend.py:95), so the suite does not cover it.
Introduced: pre-existing
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Decide unsupported from whether WhisperX has a default model for the language, and report any other ValueError from the load as load_failed.

</details>

### claude-read:R4 — bucket B, INFO, open

Claim: The diff changes addons/intelligence/tests/conftest.py, which is not in the touch-point list.
Impact: The new autouse fixture resets app.workers.aligner before and after every test of the addon suite, so it reaches tests that the list does not name. No product behavior is affected.
Evidence: addons/intelligence/tests/conftest.py:158-165 adds the autouse fixture _reopen_aligner_module, which imports app.workers.aligner and calls aligner.reset() around each test. The touch-point list names individual test files but not conftest.py. Every changed product file is on the list, align_manager.py as the manager module for the new helper; the other new test files and fixtures are the change's own tests.
Repro: Compared the given list of changed files with the Touch points section of docs/specs/alignment-helper.md (lines 475-514); conftest.py is the only changed existing file that is missing.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Add addons/intelligence/tests/conftest.py to the touch-point list.

</details>

## Not verified

- claude-read: Nothing was executed: no test, no helper process and no mutation; every finding is derived from reading the code.
- claude-read: The source of whisperx 3.3.1, faster-whisper 1.1.0 and ctranslate2 was not available, so the ValueError wrapping in R3 and the exact millisecond rounding behind R2 were not checked against the libraries.
- claude-read: The R-5 measurements were read as recorded and not derived again; the record itself says two memory lines were missed and await the owner's decision.
- claude-read: Tests named in the touch points but not changed by the diff were not run or read in full.
- claude-read: The behavior of ffmpeg for a span past the end of a file was not checked.
- claude-verify: No test, script or helper process was run; every confirmation is from reading the code and the recorded R-5 output.
- claude-verify: The source of whisperx 3.3.1 was not found, so its exception types and its rounding were not read.
- claude-verify: The exit status and output of ffmpeg for a span past the end of the file were not observed.
- claude-verify: The commit was not checked out or diffed; the working tree was read, relying on the session's git status, which showed only the untracked r6 directory, and the submodule checkout was not compared with the pinned commit by hash.
- claude-verify: The base version of aligner.py was not read from origin/develop; a sibling worktree's copy was used to judge what existed before.
- claude-verify: The R-5 measurements (memory, latency, unit equality) were not recomputed.
- claude-verify: Invariants not listed under specification_compliance were not checked one by one.

TOTAL: 4 findings
