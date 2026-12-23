# Triage: r8

## Trajectory

This run:
- claude-read: Yes, the same place has been corrected three times in a row: the comparison of a word time with the window edge. First the window length was rounded to six decimals, then 0.0005 s was added to chunk_end on the span path, and now there is a 0.0006 s slack in the comparison plus a clamp. In r6 and r7 that place was being patched. This round removed one thing: the tolerance folded into chunk_end, which had moved the interpolation edge. It also added: the slack now covers a second edge (the start) and a second path (align_segment), with two clamp lines. It adds no state and no prediction. The result is one rule in one function instead of a special case in one caller, so this round mostly consolidates, and by reading I found no remaining numeric gap at this comparison. It did not remove the oldest correction: the six-decimal rounding at aligner.py:565 stays although the slack appears to make it redundant. The budget and lock code was not touched in this round.

Earlier runs:
- r7 / claude-read: Yes for one place: the end-of-window comparison in align_span has been patched with a numeric correction in two consecutive rounds. The first (addon commit 973db06, after R-5) rounded the window length to six decimals, and this one adds a 0.0005 s tolerance, which still leaves a floating-point gap (F1) and moves the interpolation edge (F2). That comparison is being patched rather than settled; comparing millisecond-rounded values would replace both corrections. The budget fix is different: it adds one parameter and one early return in the manager for the first time, no earlier round added the like there, and it makes the budget_left term of the timeout that align_segment computes redundant (the 120 second cap is still needed). Neither fix adds a state, and no round removed a branch or a state.

C findings so far: 0

## Verdict

Verdict: HUMAN_REVIEW_REQUIRED

Reasons:
- needs_human_record claude-read:F2

## Read coverage

Scope: fixes since 8660f5efb43369b4e04458a4b4b4d4ae28b74631 (ordinal 3)

Product files:
- addons/intelligence/app/workers/aligner.py — full: Whole file read.

Test files:
- addons/intelligence/tests/test_spec_addon_068_protection_redo.py — full: Whole file read.
- addons/intelligence/tests/test_spec_addon_070_068_invariants.py — full: Whole file read.
- addons/intelligence/tests/test_spec_addon_127_language_codes.py — full: Whole file read.
- addons/intelligence/tests/test_spec_addon_229_import_hygiene.py — full: Whole file read.
- addons/intelligence/tests/test_spec_addon_232_memory.py — full: Whole file read.
- addons/intelligence/tests/test_spec_addon_234_span_window_end.py — full: Whole file read.

## Needs a human

### needs_human_record (claude-read:F2)

Question: The helper answers unsupported for every ValueError raised while an alignment model is loaded, so a failed model download that the library reports as a ValueError is taken for a language that has no model.
Impact: For a corrected utterance the unsupported outcome clears the pending mark at once, so its word times are not realigned later, although a load_failed outcome would have been retried.
Evidence: addons/intelligence/app/helpers/align.py:183-187 and 196-200 map ValueError to unsupported and every other exception to load_failed; addons/intelligence/app/helpers/align_model.py:91-95 passes the library's exception through; addons/intelligence/app/workers/followup.py:402-404 clears the pending mark for unsupported. This repeats R3 of r6 and F3 of r7; the reviewed commit does not touch these files.
Recommendation: Decide unsupported from whether WhisperX has a default model for the language, and answer load_failed for any exception raised by the load itself.
Note: The addon half is confirmed by reading: helpers/align.py:183-185 and 196-198 answer unsupported for any ValueError from get_model, and 186-188 and 199-201 answer load_failed for any other exception; helpers/align_model.py:91-95 passes the exception of whisperx.load_align_model through unchanged; followup.py:402-404 clears the pending mark for unsupported without a retry. Whether this is a defect in use depends on the library: does whisperx 3.3.1 report a failed download as a ValueError? No copy of its source was found in the paths searched, and no command could be run. My recollection is that load_align_model wraps every failure of the Hugging Face from_pretrained calls in a ValueError, but that is memory, not evidence. To settle it, read the except clause around from_pretrained in whisperx/alignment.py inside the addon image, or send a prepare for ja to app.helpers.align with an empty model cache and no network and read the outcome. If the wrap is there, a failed download is answered unsupported, against section 5 of the spec (a failed download is load_failed) and I15. The suite does not cover it: the fake backend raises ValueError only for a language with no model (tests/align_fake_backend.py:94-95). An older in-process aligner in the main checkout has the same mapping (its aligner.py:149-153), which fits the finding not being new in this commit.

## Unspecified behavior, recorded

- claude-read: A word up to 0.6 ms outside either edge of the window is kept and clamped to the edge, on both the correction path and the Refine path, where the declared rule says tokens outside the window are dropped.
  - F1 × I1 = 1, claude-read: It needs a word at the very edge of a window whose bounds are off the millisecond grid, and the result is the more complete transcript with a sub-millisecond time change.
  - F1 × I1 = 1, claude-verify: Triggered when a chunk bound lies off the millisecond grid, which an earlier Refine can create, and a word reaches that edge on a later Refine or correction; the user sees the word kept with its time moved by less than a millisecond, which cannot be noticed.
- claude-read: A caller waiting for the request lock receives unavailable when another caller's helper start failed in the meantime.
  - F1 × I4 = 4, claude-read: It needs two concurrent callers and a failed start; the correction is retried later, so the effect is a delay.
  - F1 × I4 = 4, claude-verify: Triggered when a helper start fails, or the helper dies before its first prepare or align reply, while another job already waits for the request lock (align_manager.py:246 and 258-259); the user sees that other file's Refine end with a failure and has to start it again, with no chunk changed.
- claude-read: A span that lies past the end of the readable audio may end as no_result instead of unreachable.
  - F1 × I2 = 2, claude-read: Spans come from the transcript of the same file, so this needs a file that was shortened afterwards; no word times are invented in either case.
  - F0 × I2 = 0, claude-verify: Triggered only by correcting an utterance whose whole span starts after the readable audio ends, which ordinary transcripts do not contain; the user sees subtitles from the corrected text over its span, the same result the retries would reach.
- claude-read: A correction that is given up after its sixth unavailable answer posts no transcript-updated event, so an open panel can show the old state until it is reloaded.
  - F1 × I3 = 3, claude-read: It needs the helper to be unavailable six times in a row; a reload shows the stored state.
  - F1 × I3 = 3, claude-verify: Triggered when the helper stays unavailable through every retry of a correction, about an hour (followup.py:222-225 drops the item without the event at followup.py:300-307); a transcript panel left open keeps its Refine button disabled (TranscriptSection.tsx:1112) until it is reloaded.

## Findings

A: 0
B: 2
C: 0

### claude-read:F2 — bucket B, LOW, open

Claim: The helper answers unsupported for every ValueError raised while an alignment model is loaded, so a failed model download that the library reports as a ValueError is taken for a language that has no model.
Impact: For a corrected utterance the unsupported outcome clears the pending mark at once, so its word times are not realigned later, although a load_failed outcome would have been retried.
Evidence: addons/intelligence/app/helpers/align.py:183-187 and 196-200 map ValueError to unsupported and every other exception to load_failed; addons/intelligence/app/helpers/align_model.py:91-95 passes the library's exception through; addons/intelligence/app/workers/followup.py:402-404 clears the pending mark for unsupported. This repeats R3 of r6 and F3 of r7; the reviewed commit does not touch these files.
Repro: not_reproduced
Introduced: pre-existing
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Decide unsupported from whether WhisperX has a default model for the language, and answer load_failed for any exception raised by the load itself.

</details>

### claude-read:F1 — bucket B, INFO, open

Claim: On the Refine path, align_segment now returns a word that lies up to 0.6 ms outside a chunk whose bounds are off the millisecond grid, while arm A drops that word, so the wording of I5 (R-5 sentence) and of pass line 6 is no longer literally met for such chunks and no revision is recorded.
Impact: The transcript is not harmed: a word that used to be lost silently is now kept and clamped to the chunk. The cost is in the record: a later arm A/B comparison on a file with off-grid chunks would show an extra word in arm B, and a reader who takes I5 literally could revert the fix and lose edge words again.
Evidence: addons/intelligence/app/workers/aligner.py:392-395 applies the slack and the clamp to every caller of _build_units; aligner.py:494-499 is the align_segment caller. addons/intelligence/tests/test_spec_addon_234_span_window_end.py:156-177 pins the new result for chunk 10.0-12.0075. docs/process/reviews/feature-align-helper/invariants.md has an empty Revisions section. The recorded R-5 run is at 1fa4167cd (docs/process/reviews/feature-align-helper/decisions.md:5), before this change.
Repro: By reading, not executed: chunk 10.0-12.0075, last word reported by the helper as 11.5-12.008. The former comparison te > chunk_end drops it; the current one keeps it and sets its end to 12.0075.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Record a revision of I5 that states the edge rule (a word within the rounding slack of a window edge is kept and clamped); leave the code as it is.

</details>

## Not verified

- claude-read: Nothing was executed: no test, no mutation and no reproduction. The conclusions about float comparisons are by arithmetic and reading.
- claude-read: The WhisperX 3.3.1 source was not found on this machine, so its millisecond rounding and the exception types of its model loader were not checked. The library half of F2 rests on this.
- claude-read: R-5 was not measured again for this commit. The recorded run is at 1fa4167cd, before the slack was applied to the Refine path.
- claude-read: The submodule checkout was not compared with the pinned commit by hash; its content matches the diff given in the brief.
- claude-read: Files outside the narrowed lists (refine.py, followup.py, whisper.py, routers/files.py, helpers/align.py, helpers/align_model.py) were read only in part, as context.
- claude-read: How ffmpeg behaves for a span past the end of the audio was not checked.
- claude-read: How often chunk bounds fall off the millisecond grid in real use was not measured.
- claude-verify: Nothing was executed: no test, script, helper process or git command was run; the results come from reading the code and from hand arithmetic.
- claude-verify: The source of whisperx 3.3.1 was not found in the paths searched, so its exception types and its rounding of word times were not read; this leaves F2 open.
- claude-verify: The addon checkout is at 75fe2ec7 according to its branch ref and log, but that commit dc4f84468 pins exactly this addon commit was not checked by hash.
- claude-verify: The strict comparison used as arm A for F1 was read in the main checkout, whose addon is at a1e4083a, not at the arm A commit 84b41a8f; the recorded R-5 diagnosis describes the same strict comparison for the version before the fixes.
- claude-verify: What ffmpeg returns for a span past the end of a file, and what whisperx.align does with no samples, were not checked.
- claude-verify: The triage records of rounds r6 and r7 were read while looking for evidence, including their scores for some of the same unspecified behaviors and their notes on the ValueError mapping, so this check is not fully independent of earlier rounds.
- claude-verify: The R-5 measurements were read as recorded and not recomputed.
- claude-verify: Invariants not listed under specification_compliance were not checked one by one, and the lifespan code, the indexer change and the Whisper loader were not examined.

TOTAL: 2 findings
