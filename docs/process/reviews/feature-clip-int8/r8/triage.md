# Triage: r8

## Trajectory

This run:
- claude-read: The rounds since r6 add no branch, state or prediction. The r6→r7 fix removed two moved-state special cases in `_find_similar_by_embedding` (the guard on normalization and the guard on the filters) and collapsed the per-path WAL checkpoints into one `finally`. This round (7ef1069) changes only one test argument: the `limit` of the item-10 similar-by-`clip` test goes from 3 to 4, so the margin cut becomes observable. No product code changes. The design is not being patched; the rounds strengthen tests only.

Earlier runs:
- r7 / claude-read: Only the r6 record and this one fix commit are available. This round adds no branch, state or prediction. It removes two moved-state branches in `_find_similar_by_embedding` (the `if not moved` guard on normalization and the `if frame_scores is None` guard on the quality filters), so both states share one path. It also collapses the two per-path `_checkpoint` calls in `_move_clip_frames` into a single call in the `finally` of `move_clip_frames`. The only additions are tests (a flag-only WAL test, a regenerate test, and retuned item-10 tests). The round removes special cases rather than patching new ones in.

C findings so far: 0

## Verdict

Verdict: PASS

Reasons:
- none

## Read coverage

Scope: fixes since 967d1366213b3149d36f6758ba9801814ebaeb1a (ordinal 3)

Product files:
- addons/intelligence/app/database.py — partial: Read lines 448-517 (_migrate_vec_clip_if_needed). This commit does not change the file, and its other changed hunks were read from the diff.
- addons/intelligence/app/indexer.py — partial: Read lines 2832-2896 (cleanup_orphaned_embeddings, repair_unkeyed_vec_rows). This commit does not change the file, and the handle_files_moved and _purge_file hunks were read from the diff.
- addons/intelligence/app/models.py — partial: Read lines 235-254, which cover the Embedding.vector_table comment that is the only change.
- addons/intelligence/app/search.py — partial: Read lines 3300-3669, which cover _visible_neighbours and all of _find_similar_by_embedding, the function the edited test exercises. The _scene_neighbours, _scoped_scene_rows and _vector_search_clip hunks were read from the diff.
- addons/intelligence/app/vec_partition.py — partial: Read lines 680-819 (move_clip_frames, _move_clip_frames, _frame_move_done, _write_frames_moved, start of _copy_frame_rows). The frame helpers and repair_frame_drives were read from the diff.

Test files:
- addons/intelligence/tests/test_search_by_image.py — partial: Read only the diff hunks (set_unmoved); this commit does not change the file.
- addons/intelligence/tests/test_search_clip_score_gates.py — partial: Read only the diff hunks (autouse set_unmoved); this commit does not change the file.
- addons/intelligence/tests/test_search_knn_partition.py — partial: Read only the diff hunks (autouse set_unmoved); this commit does not change the file.
- addons/intelligence/tests/test_search_passages.py — partial: Read only the diff hunks (autouse set_unmoved); this commit does not change the file.
- addons/intelligence/tests/test_search_scene_segments_endpoint.py — partial: Read only the diff hunks (set_unmoved in world); this commit does not change the file.
- addons/intelligence/tests/test_spec_addon_111_frame_scan_index.py — partial: Read only the diff hunk; this commit does not change the file.
- addons/intelligence/tests/test_spec_addon_121_loft_fetch_storyboard.py — partial: Read only the diff hunks (all_vector_ids); this commit does not change the file.
- addons/intelligence/tests/test_spec_addon_144_scene_fill.py — partial: Read only the diff hunks (stored_ids); this commit does not change the file.
- addons/intelligence/tests/test_spec_addon_145_change_frame_move.py — partial: Read only the diff hunks; this commit does not change the file.
- addons/intelligence/tests/test_spec_addon_146_candidates_stage.py — partial: Read only the diff hunk; this commit does not change the file.
- addons/intelligence/tests/test_spec_addon_204_rebuild.py — partial: Read only the diff hunks; this commit does not change the file.
- addons/intelligence/tests/test_spec_addon_204_scene_knn.py — partial: Read only the diff hunks (set_unmoved); this commit does not change the file.
- addons/intelligence/tests/test_spec_addon_204_writers.py — partial: Read only the diff hunks; this commit does not change the file.
- addons/intelligence/tests/test_spec_addon_207_readers.py — partial: Read lines 118-172 in the tree (both item-10 tests, including the changed limit). The rest of the file was read from the branch diff.
- addons/intelligence/tests/test_unspec_embedding_id_lookup.py — partial: Read only the diff hunks; this commit does not change the file.
- addons/intelligence/tests/test_vec_partition_migration.py — partial: Read only the diff hunks (_assert_after_start); this commit does not change the file.
- addons/intelligence/tests/test_vec_partition_writers.py — partial: Read only the diff hunks; this commit does not change the file.

## Unspecified behavior, recorded

- claude-read: Above `_SCOPE_EXACT_ROWS`, the moved scoped scene path keeps the in-scope rows of both legs before it cuts to `asked`, while spec item 8 cuts first and then filters to the scope.
  - F2 × I2 = 4, claude-read: A filtered search with Scene search on and a very large scope can return slightly more in-scope rows than item 8's order would. It is carried over unchanged from r6 and r7, and a person should still decide which order is intended.
  - F2 × I2 = 4, claude-verify: It is triggered by a scoped CLIP search with Scene search on and a scope larger than _SCOPE_EXACT_ROWS. The user may see up to `limit` in-scope results where cut-then-filter would show fewer, and I3 as revised describes this filter-then-cut result anyway.
- claude-read: A WAL checkpoint that raises inside `move_clip_frames`' outer `finally` propagates and aborts `init_search_db`, where a failure inside the move itself is logged and the start continues.
  - F0 × I5 = 0, claude-read: Only an I/O error during `PRAGMA wal_checkpoint(TRUNCATE)` triggers it; busy is reported as a result row. The addon would then fail to start instead of skipping the move.
  - F0 × I5 = 0, claude-verify: It needs the WAL checkpoint to raise (an I/O or disk error at that exact point), which ordinary use does not produce. If it happens, the intelligence addon fails to start instead of logging the error and continuing.

## Findings

A: 0
B: 1
C: 0

### claude-read:F1 — bucket B, INFO, open

Claim: After this fix, the moved-state similar-by-`clip` tests still do not tell apart the 0.999 near-identical filter, the gap filter or the CV filter. A regression that skips any of those three in the moved state would pass. Only the margin cut is newly pinned.
Impact: In the debug similar endpoint with type `clip`, duplicate files at a score of 0.999 or more, or a flat or bunched candidate set, could come back after the move without a failing test. The part of r7 F2 about the margin is closed. The part about the other three filters is not.
Evidence: `addons/intelligence/tests/test_spec_addon_207_readers.py:125-151` now calls `_find_similar_by_embedding("src", "clip", 4, HOME)` with four candidates at 0.95, 0.93, 0.91 and 0.80. c3 is no longer cut by the limit, and only the margin removes it (`search.py:3601-3605`, cutoff 0.95 − 0.05 = 0.90). The 0.70 floor does not reach it, because 0.80 is above 0.70. That kills a mutant that skips the margin. The gap and CV checks (`search.py:3588`, `3617`) need 5 or more candidates and a top score below 0.85. Here there are 4 candidates and the top is 0.95, so neither runs. No visible candidate scores 0.999 or more (`search.py:3557-3559`).
Repro: Mutation in thought: wrap filters 1, 3 and 5 (`search.py:3557`, `3588`, `3617`) in `if frame_scores is None:`. The item-10 test still returns c0, c1 and c2 with the same scores. The straggler test (`:154-168`) still returns ['c0','c1','c2']. The mutant survives. A second mutant wraps only the margin filter (`search.py:3602`). Now c3 at 0.80 is returned, `set(got) != set(nearest)`, and the mutant is killed.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Add a moved-state case with five or more in-drive candidates whose top score is below 0.85 and whose scores are flat, and expect an empty result. Add one duplicate frame equal to the averaged query, and expect it to be dropped.

</details>

## Not verified

- claude-read: I did not run any test. That the edited item-10 test passes, and which mutants it kills, is reasoned from the code, not executed.
- claude-read: I did not check that `basis(dim, 10..13)` are orthogonal to q, so that the candidate cosines are exactly 0.95/0.93/0.91/0.80. I assumed it from the fixture's construction.
- claude-read: I did not read the rest of the product files beyond the regions listed in coverage. Earlier reviews covered them, and this commit does not touch them.
- claude-read: I read the submodule diff 73677a2..962c8c6 as given and did not inspect the submodule log.
- claude-verify: I did not run the tests; F1 was reproduced by reading the code only.
- claude-verify: I did not read move_clip_frames' outer finally / WAL checkpoint code for unspecified entry 1; it was scored from the reader's description.
- claude-verify: I did not read the scoped CLIP function above _SCOPE_EXACT_ROWS for unspecified entry 0.
- claude-verify: I did not check whether the unmoved-state tests in other files exercise the gap and CV filters.

TOTAL: 1 findings
