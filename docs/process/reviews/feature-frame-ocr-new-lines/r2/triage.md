# Triage: r2

## Warnings

- ran_in_app is yes but the R-5 commit is unknown (no usable at: in docs/process/reviews/feature-frame-ocr-new-lines/decisions.md); run R-5 again if this change alters what a user sees

## Trajectory

This run:
- claude-read: One fix round (6113e46f2) came after r1; cd8dfde51 only records the review. The round adds no product branch, state or prediction. It replaces the linear covering scan in file_question.py with a precomputed per-start best and a bisect lookup. The selection rule stays the same, and the old sorted list with its loop is removed. The rest of the round is tests: the I13 done-line count with a skipped candidate, and the I7 10 % share boundary. It also shrinks the seeding in the repair and point-read tests. Nothing indicates the design is being patched.

Earlier runs:
- none

C findings so far: 0

## Verdict

Verdict: PASS

Reasons:
- none

## Read coverage

Scope: full (ordinal 2)

Product files:
- addons/intelligence/app/database.py — partial: Lines 120-190 (init_search_db, including both wiring hunks) and 1210-1234 (the new migration function). Every changed hunk was read with its enclosing function except the rest of init_search_db.
- addons/intelligence/app/frame_text_backfill.py — full: Lines 1-167.
- addons/intelligence/app/frame_text_lines.py — full: Lines 1-142.
- addons/intelligence/app/main.py — partial: Lines 395-454: the backfill task start and its shutdown cancel. Both changed hunks were covered.
- addons/intelligence/app/models.py — partial: Lines 95-114 (IndexedFile flags, including the new column).
- addons/intelligence/app/rag/file_question.py — partial: Lines 460-759: _Covering, _covering_order, _covering_id and the whole of load_material. The import hunk was read in the diff.
- addons/intelligence/app/vec_partition.py — partial: Lines 440-708: _rebuild, _checkpoint, the split, _vec_dim and the new compaction. The docstring and constants hunks were read in the diff.
- addons/intelligence/app/workers/frame_ocr.py — partial: Lines 560-739: _StoredChunk, _read_stored_chunks, _Window, _build_windows and _build_rows. The import and constant hunks were read in the diff.

Test files:
- addons/intelligence/tests/frame_text_backfill_api.py — full: New file, read in full in the diff.
- addons/intelligence/tests/frame_window_model.py — full: New file, read in full in the diff.
- addons/intelligence/tests/test_frame_page_ocr_readers.py — partial: Only the two changed hunks, from the diff.
- addons/intelligence/tests/test_spec_addon_204_writers.py — partial: Only the changed hunk (the repair test with a smaller batch), from the diff.
- addons/intelligence/tests/test_spec_addon_210_backfill.py — full: New file, read in full in the diff, including the I13 test the fix added.
- addons/intelligence/tests/test_spec_addon_210_file_question.py — full: New file, read in full in the diff.
- addons/intelligence/tests/test_spec_addon_210_migration.py — full: New file, read in full in the diff.
- addons/intelligence/tests/test_spec_addon_210_windows.py — full: New file, read in full in the diff.
- addons/intelligence/tests/test_spec_addon_211_compaction.py — full: New file, read in full in the diff, including the 10 % share test the fix added.
- addons/intelligence/tests/test_vec_partition_repair.py — partial: Only the changed hunks, from the diff.
- addons/intelligence/tests/test_vec_point_reads.py — partial: Only the changed _seed hunk, from the diff.
- addons/intelligence/tests/vec_text_slots.py — full: New file, read in full in the diff.

## Unspecified behavior, recorded

- claude-read: At shutdown the loop waits at most 5 s for the backfill thread. If an encode is still running, shutdown proceeds while that thread finishes the encode, and the thread then returns without writing.
  - F1 × I1 = 1, claude-read: A restart during the backfill on a video with many windows leaves a worker thread encoding briefly. The user sees at most a slightly longer stop.
  - F1 × I2 = 2, claude-verify: Only a shutdown that lands during a backfill encode triggers it (frame_text_backfill.py:166 waits 5 s). The user sees nothing beyond a quick shutdown, because the thread rechecks stop at line 110 and returns without writing.
- claude-read: A backfill pass stopped by shutdown logs no `done` line, so the log shows a `start` without a matching `done` for that pass.
  - F1 × I1 = 1, claude-read: Restarting while the backfill runs, which the docs allow, leaves an unmatched start line. The next start logs its own start and done.
  - F1 × I1 = 1, claude-verify: A shutdown in the middle of a one-time backfill pass returns before line 148, so the log shows a 'start' line with no 'done' line. This is only a cosmetic log gap, and the next start runs the pass again.
- claude-read: A backfill candidate whose stored text has no new line is written with zero embeddings and rule 2, which removes its old per-chunk vectors.
  - F1 × I1 = 1, claude-read: Only videos whose stored frame text is whitespace trigger this. Their meaningless vectors disappear, which matches the build rule that a video with no new lines has no text_content embeddings.
  - F2 × I2 = 4, claude-verify: A video whose OCR lines are all repeats loses its old per-chunk vectors and gets rule 2. This matches I1 ('a video with no new lines has no text_content embeddings'), and frame text then stays out of semantic ranking for that video.

## Findings

A: 0
B: 1
C: 0

### claude-read:R1 — bucket B, INFO, open

Claim: The new 'at' case of test_spec_addon_211_i7_dead_slots_under_a_tenth_of_the_table_are_left_alone depends on (dead/allocated)*allocated being exactly equal to dead in IEEE floats. If the seeded slot counts change, that product can round above dead, and the test would then fail at a boundary that is correct.
Impact: Developers only: a change to seed_real_rows or to the vec0 chunk size can make this test fail while the code is correct. No user effect.
Evidence: tests/test_spec_addon_211_compaction.py (new test at the end of the file) sets _COMPACT_DEAD_SLOT_SHARE = dead/allocated + 0.0. vec_partition.py:667 tests `dead < _COMPACT_DEAD_SLOT_SHARE * allocated`. The 'at' case also asserts only that the first compaction line starts with 'vec text compact: start', and does not check the rewrite's outcome.
Repro: not_reproduced. The seeding is deterministic, so the outcome is fixed for the current seed. The risk is only that it becomes fragile under future edits to the seeding.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> For the 'at' case, choose the share as an exact rational, for example by monkeypatching the share to a value with dead*10 == allocated by construction, or compare against a share slightly below dead/allocated. Also assert _assert_compacted in the rewrite case.

</details>

## Not verified

- claude-read: I ran no tests or mutants; every killed or survived judgement is reasoned from reading.
- claude-read: Whether (dead/allocated)*allocated == dead exactly for the current seed in the new 10 % test (it is deterministic, but not computed).
- claude-read: How sqlite-vec 0.1.6 handles deleting and re-inserting the same text primary key in one transaction.
- claude-read: The rest of database.py beyond init_search_db and the new migration, and the paths at database.py:829/1333, indexer.py:274 and routers/files.py:1145 that reset frame_ocr_indexed, beyond grep.
- claude-read: The pickup, similar and index-details readers named in r1 R7 were not re-read.
- claude-verify: Did not run the test suite, so I did not observe whether the product is exact for the current seed.
- claude-verify: Did not review the rest of the diff beyond R1 and the scored behaviors.

TOTAL: 1 findings
