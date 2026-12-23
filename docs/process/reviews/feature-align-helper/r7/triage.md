# Triage: r7

## Trajectory

This run:
- claude-read: Yes for one place: the end-of-window comparison in align_span has been patched with a numeric correction in two consecutive rounds. The first (addon commit 973db06, after R-5) rounded the window length to six decimals, and this one adds a 0.0005 s tolerance, which still leaves a floating-point gap (F1) and moves the interpolation edge (F2). That comparison is being patched rather than settled; comparing millisecond-rounded values would replace both corrections. The budget fix is different: it adds one parameter and one early return in the manager for the first time, no earlier round added the like there, and it makes the budget_left term of the timeout that align_segment computes redundant (the 120 second cap is still needed). Neither fix adds a state, and no round removed a branch or a state.

Earlier runs:
- none

C findings so far: 0

## Verdict

Verdict: FAIL

Reasons:
- open finding claude-read:F1 is bucket A or BLOCKER

## Read coverage

Scope: full (ordinal 2)

Product files:
- addons/intelligence/app/helpers/align.py — full: Whole file read.
- addons/intelligence/app/helpers/align_manager.py — full: Whole file read.
- addons/intelligence/app/helpers/align_model.py — full: Whole file read.
- addons/intelligence/app/indexer.py — full: Every changed hunk read with its enclosing function, including the whole _idle_unload_worker.
- addons/intelligence/app/main.py — full: Every changed hunk read with its enclosing function: lines 1-560, including the whole lifespan.
- addons/intelligence/app/workers/aligner.py — full: Whole file read.
- addons/intelligence/app/workers/followup.py — full: Whole file read.
- addons/intelligence/app/workers/ml_imports.py — full: Whole file read.
- addons/intelligence/app/workers/refine.py — full: Whole file read.
- addons/intelligence/app/workers/transcription/haas_local.py — full: The changed hunk read with its whole enclosing function _speech_spans (lines 200-329).
- addons/intelligence/app/workers/whisper.py — full: Both changed hunks read with their enclosing functions _ensure_loaded and _speech_seconds (lines 180-779).

Test files:
- addons/intelligence/tests/align_fake_backend.py — full: New file; whole content read in the diff.
- addons/intelligence/tests/align_fake_helper.py — full: New file; whole content read in the diff.
- addons/intelligence/tests/align_helper_doubles.py — full: New file; whole content read in the diff.
- addons/intelligence/tests/align_server_driver.py — full: New file; whole content read in the diff.
- addons/intelligence/tests/conftest.py — full: Whole file read.
- addons/intelligence/tests/fixtures/fake_ml_libs/ctranslate2/__init__.py — full: New file; whole content read in the diff.
- addons/intelligence/tests/fixtures/fake_ml_libs/ctranslate2/converters.py — full: New file; whole content read in the diff.
- addons/intelligence/tests/fixtures/fake_ml_libs/ctranslate2/model_spec.py — full: New file; whole content read in the diff.
- addons/intelligence/tests/fixtures/fake_ml_libs/faster_whisper/__init__.py — full: New file; whole content read in the diff.
- addons/intelligence/tests/fixtures/fake_ml_libs/faster_whisper/probe.py — full: New file; whole content read in the diff.
- addons/intelligence/tests/fixtures/fake_ml_libs/faster_whisper/vad.py — full: New file; whole content read in the diff.
- addons/intelligence/tests/fixtures/fake_ml_libs/sentence_transformers/__init__.py — full: New file; whole content read in the diff.
- addons/intelligence/tests/fixtures/fake_ml_libs/torch/__init__.py — full: New file; whole content read in the diff.
- addons/intelligence/tests/fixtures/fake_ml_libs/torch/nn/__init__.py — full: New file; whole content read in the diff.
- addons/intelligence/tests/fixtures/fake_ml_libs/torchvision/__init__.py — full: New file; whole content read in the diff.
- addons/intelligence/tests/fixtures/fake_ml_libs/transformers/__init__.py — full: New file; whole content read in the diff.
- addons/intelligence/tests/fixtures/fake_ml_libs/transformers/models/__init__.py — full: New file; whole content read in the diff.
- addons/intelligence/tests/refine_align_rig.py — full: Whole file read.
- addons/intelligence/tests/test_refine_aligner.py — full: Whole file read.
- addons/intelligence/tests/test_refine_aligner_sentences.py — full: Whole file read.
- addons/intelligence/tests/test_spec_addon_068_protection_redo.py — partial: Every changed hunk read in the diff, without all of the enclosing functions.
- addons/intelligence/tests/test_spec_addon_070_068_invariants.py — partial: Every changed hunk read in the diff, without all of the enclosing functions.
- addons/intelligence/tests/test_spec_addon_127_language_codes.py — partial: Every changed hunk read in the diff, without all of the enclosing functions.
- addons/intelligence/tests/test_spec_addon_229_import_hygiene.py — partial: Every changed hunk read in the diff, without all of the enclosing functions.
- addons/intelligence/tests/test_spec_addon_232_memory.py — partial: Every changed hunk read in the diff, without all of the enclosing functions.
- addons/intelligence/tests/test_spec_addon_233_whisper_loader.py — full: New file; whole content read in the diff.
- addons/intelligence/tests/test_spec_addon_234_aligner.py — full: New file; whole content read in the diff.
- addons/intelligence/tests/test_spec_addon_234_budget_contention.py — full: Whole file read.
- addons/intelligence/tests/test_spec_addon_234_entry_point.py — full: New file; whole content read in the diff.
- addons/intelligence/tests/test_spec_addon_234_idle_and_release.py — full: New file; whole content read in the diff.
- addons/intelligence/tests/test_spec_addon_234_import_hygiene.py — full: New file; whole content read in the diff.
- addons/intelligence/tests/test_spec_addon_234_lifecycle.py — full: New file; whole content read in the diff.
- addons/intelligence/tests/test_spec_addon_234_refine_followup.py — full: New file; whole content read in the diff.
- addons/intelligence/tests/test_spec_addon_234_span_window_end.py — full: Whole file read.

## Needs a human

### needs_human_record (claude-read:F3)

Question: The helper still answers 'unsupported' for every ValueError raised while loading an alignment model, so a download failure that WhisperX reports as a ValueError is taken for a language without a model (r6 finding R3, not changed by this commit).
Impact: If the first alignment of a language happens while Hugging Face is unreachable, the follow-up would clear the utterance's pending word timings at once instead of retrying, and the words stay missing until the utterance is corrected again.
Evidence: addons/intelligence/app/helpers/align.py:183-188 and 195-201 map ValueError to 'unsupported' and other exceptions to 'load_failed'; addons/intelligence/app/helpers/align_model.py:91-95 passes the exceptions of whisperx.load_align_model through; addons/intelligence/app/workers/followup.py:402-404 clears the pending state for 'unsupported'. That whisperx 3.3.1 wraps a failed from_pretrained call in a ValueError is from memory; its source was not available to check.
Recommendation: Decide 'unsupported' from whether WhisperX has a default alignment model for the language, and answer 'load_failed' for any exception of the load itself.
Note: The addon half is confirmed: align.py:183-185 and 196-198 answer unsupported for any ValueError from get_model and load_failed for any other exception, align_model.py:91-95 passes the exception of whisperx.load_align_model through, and followup.py:402-404 clears the pending mark for unsupported without a retry. The library half decides the claim and could not be checked: no copy of whisperx 3.3.1 was found in the paths searched. My recollection agrees with the reader's, that the Hugging Face branch re-raises every from_pretrained failure as ValueError, but that is memory, not evidence. To settle it, read load_align_model in whisperx/alignment.py inside the addon image, or send a prepare for ja to app.helpers.align with an empty cache and no network. If the wrap is there, a failed download is answered unsupported, against spec section 5 (a failed download is load_failed) and I15. English may differ, because its default model comes through torchaudio.

## Unspecified behavior, recorded

- claude-read: A caller waiting for the request lock gets 'unavailable' (failed_start) when another caller's start of the helper failed meanwhile, so a second refine job running in parallel fails without trying a start of its own.
  - F1 × I4 = 4, claude-read: It needs two alignment jobs at once and a helper that fails to start; the owner sees a failed job and can run it again.
  - F1 × I4 = 4, claude-verify: Triggered when a helper fails to start, or dies before its first prepare or align reply, while another refine job already waits for the request lock (align_manager.py:246 and 258-259); the user sees that other file's refine end with a failure event and has to start it again, with no chunk changed.
- claude-read: A corrected utterance whose span lies past the readable audio may decode to no samples and end as 'no_result', which clears the pending word timings at once, rather than as 'unreachable', which is retried.
  - F1 × I2 = 2, claude-read: It needs an utterance time past the end of the audio; a retry would not help either, so only the recorded reason differs. ffmpeg's behavior there was not executed.
  - F0 × I2 = 0, claude-verify: Triggered only by correcting an utterance whose whole span starts after the readable audio ends, which ordinary transcripts do not contain; the user sees subtitles from the corrected text over its span, the same result the retries would reach.
- claude-read: A follow-up item dropped after its sixth 'unavailable' answer posts no intelligence.transcript.updated event.
  - F1 × I2 = 2, claude-read: It needs a helper that stays unavailable through every retry; the text is already saved and only the word timings stay missing.
  - F1 × I3 = 3, claude-verify: Triggered when the helper stays unavailable for about an hour after a correction (followup.py:222-225 drops the item without the event of followup.py:300-307); a transcript panel left open keeps its Refine button disabled (TranscriptSection.tsx:424-432 and 1112) until the page is reloaded.

## Findings

A: 1
B: 3
C: 0

### claude-read:F1 — bucket A, LOW, open

Claim: align_span still drops the last word of some utterances whose span length is exactly half a millisecond off the grid, because the 0.0005 s tolerance is compared exactly in floating point and the limit can come out one unit in the last place below the end the helper rounds to.
Impact: A corrected utterance is stored as aligned without its last word, silently, so its word timings stop short of the end. It is rare: it needs an utterance bound that lies exactly half a millisecond off the grid, a last word that reaches the window edge, and a helper that rounds that edge up.
Evidence: addons/intelligence/app/workers/aligner.py:563 rounds the window to six decimals, aligner.py:583 passes window_length + 0.0005 as chunk_end, and aligner.py:392 drops the token on an exact te > chunk_end. The helper uses its own unrounded span_end - span_start (addons/intelligence/app/helpers/align.py:211-218). For the span (8.1725, 13.0), in units of 2^-50: double(4.8275) = 5435281800282767, the limit 4.8275 + 0.0005 rounds to 5435844750236188, and double(4.828) = 5435844750236189, one unit above the limit. The helper computes 13.0 - 8.1725 = 5435281800282768 units, just above 4.8275, which rounds to 4.828. Off-grid bounds come from interpolated midpoints (aligner.py:384-387) that Refine turns into chunk bounds (addons/intelligence/app/workers/refine.py:290-291). By the same arithmetic about a quarter to a third of half-millisecond windows in [1,2), [4,8) and [16,32) seconds have a limit one unit short, and none in [2,4) and [8,16). The new test misses the class: 3.1875 is exactly representable, 9.1756 is 0.4 ms off, 2.7595 lies in [2,4), and the guard at addons/intelligence/tests/test_spec_addon_234_span_window_end.py:73 rejects such a window because round(4.8275, 3) is 4.827.
Repro: Not reproduced by execution (no command could be run); derived by exact hand arithmetic. To reproduce: in the off-grid test use the span (8.1725, 13.0) with the last word ending at round(13.0 - 8.1725, 3) = 4.828. The limit is 4.827999999999999, so 'world' is dropped, while align_segment on the whole file with chunk_end 13.0 keeps a word ending at 13.0. The premise that the helper returns the upper millisecond for a word at the window edge is the one the fix's own test uses at line 76.
Introduced: introduced
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> Compare millisecond-rounded values, or give the drop comparison a margin clearly above half a millisecond (for example 0.0005 + 1e-6), and add the span (8.1725, 13.0) to the off-grid test with the last word end taken as round(end - start, 3), without the guard at line 73.

</details>

### claude-read:F3 — bucket B, LOW, open

Claim: The helper still answers 'unsupported' for every ValueError raised while loading an alignment model, so a download failure that WhisperX reports as a ValueError is taken for a language without a model (r6 finding R3, not changed by this commit).
Impact: If the first alignment of a language happens while Hugging Face is unreachable, the follow-up would clear the utterance's pending word timings at once instead of retrying, and the words stay missing until the utterance is corrected again.
Evidence: addons/intelligence/app/helpers/align.py:183-188 and 195-201 map ValueError to 'unsupported' and other exceptions to 'load_failed'; addons/intelligence/app/helpers/align_model.py:91-95 passes the exceptions of whisperx.load_align_model through; addons/intelligence/app/workers/followup.py:402-404 clears the pending state for 'unsupported'. That whisperx 3.3.1 wraps a failed from_pretrained call in a ValueError is from memory; its source was not available to check.
Repro: not_reproduced
Introduced: pre-existing
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Decide 'unsupported' from whether WhisperX has a default alignment model for the language, and answer 'load_failed' for any exception of the load itself.

</details>

### claude-verify:V1 — bucket B, LOW, open

Claim: align_segment, the refine path, compares the helper's millisecond-rounded end time with the unrounded chunk end and no tolerance, so a chunk whose end lies between two milliseconds can lose its last word when the file is refined again.
Impact: The chunk's old words are deleted and replaced by units without the last one, and rechunk_from_words then rebuilds the transcript text from the word rows, so the last word or character disappears from the transcript with no log line. It needs a chunk end off the millisecond grid, a last timed token that reaches the chunk end, and a rounding that goes up, so it is rare. The kept original can still be restored.
Evidence: addons/intelligence/app/workers/aligner.py:492-497 passes float(chunk_end) unchanged and aligner.py:392 drops the unit on te > chunk_end; the tolerance of aligner.py:30 is used only by align_span (aligner.py:583). Off-grid ends arise from the unrounded midpoint at aligner.py:384-387, stored at addons/intelligence/app/workers/refine.py:285-291 and copied into chunk bounds at addons/intelligence/app/workers/whisper.py:690 and 724-739. addons/intelligence/app/workers/refine.py:275-283 deletes the old words in the span and refine.py:389-397 with whisper.py:725 rebuild the text from the words. In the recorded R-5 data a chunk bound does come from such a midpoint (r5/out2/B1/cap_refine.json: the Japanese chunk end 145.455 is the time of the untimed mark at that position), although that one happens to fall on the grid.
Repro: By hand arithmetic, not executed. Chunk 10.0 to 12.0075, last word ending at the chunk end. In units of 2^-49 the double of 12.0075 is 6759621565706404 while the exact value is 6759621565706403.84, so rounding to three decimals gives 12.008, whose double is 6759903040683114, larger than chunk_end, and the unit is skipped. A test would call align_segment(handle, 10.0, 12.0075, ...) with a fake reply whose last word ends at 12.008.
Introduced: pre-existing
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Apply the same half-millisecond allowance to the drop test of align_segment, clamp the stored end to chunk_end, and add an off-grid chunk end to the tests.

</details>

### claude-read:F2 — bucket B, INFO, open

Claim: The span-end tolerance is passed as the window edge itself, so align_span also interpolates a trailing untimed token against an edge 0.5 ms past the real one and moves its time 0.25 ms late.
Impact: Trailing punctuation of a corrected utterance is stored a quarter of a millisecond later than whole-file alignment would store it, off the millisecond grid. Nobody can see it in subtitles.
Evidence: addons/intelligence/app/workers/aligner.py:583 passes window_length + _SPAN_END_TOLERANCE_SECONDS as chunk_end, and _build_units uses chunk_end both as the interpolation anchor (aligner.py:385-387) and as the drop limit (aligner.py:392). No align_span test in the two fix test files has a trailing token without times.
Repro: Not reproduced by execution. By reading: window 4.0, last timed word ending at 3.0, then an untimed '.' gives (3.0 + 4.0005) / 2 = 3.50025 instead of 3.5. With window 9.1748 the value is 6.08765 instead of 6.0874, which rounds to 6.088 instead of 6.087.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Keep window_length as the interpolation edge and apply the tolerance only in the drop comparison.

</details>

## Not verified

- claude-read: Nothing was executed: no test, no mutation and no reproduction. The floating-point results in F1 and F2 are exact hand arithmetic, not program output.
- claude-read: The source of whisperx 3.3.1 was not found in the worktree, so how it rounds word times and whether it wraps a failed download in a ValueError (F3) were not checked. That the last word can end at the rounded window edge is taken from the r5 diagnostic output.
- claude-read: ffmpeg's behavior for a span past the end of the audio was not checked.
- claude-read: The R-5 measurements were not derived again. They were made at 1fa4167cd, before this commit.
- claude-read: The addon checkout was not compared with the pinned commit by hash; its content matches the diff in the brief.
- claude-read: Five changed test files were read only as the hunks in the diff (see coverage), and the new test files other than the two fix tests were read only as shown in the diff.
- claude-read: How often half-millisecond spans occur in the owner's own library was not measured.
- claude-verify: No test, script or helper process was run; every confirmation is from reading the code and from hand arithmetic.
- claude-verify: The checkout was read as it stands; that the working tree and the submodule equal commit 8660f5e was not checked, and no diff against origin/develop was read.
- claude-verify: The source of whisperx 3.3.1 was not available, so its exception types and its rounding expression were not read.
- claude-verify: What ffmpeg returns for a span past the end of a file, and what whisperx.align does with no samples, were not checked.
- claude-verify: How often half-millisecond chunk bounds occur in real transcripts was not measured.
- claude-verify: That V1 is pre-existing rests on the spec's statement that the post-processing is unchanged and on a sibling checkout with the same clamp, which was not confirmed to be the base commit.
- claude-verify: While looking for evidence on F3 I read the r6 triage record, which holds an earlier round's reasoning on related findings and on the same three unspecified behaviors; my reading of the code for F1, F2 and V1 came before that.
- claude-verify: The manager's concurrency paths, the Whisper loader and the lifespan code were not examined for new defects beyond what the findings needed.

TOTAL: 4 findings
