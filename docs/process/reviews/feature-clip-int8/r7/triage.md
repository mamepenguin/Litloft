# Triage: r7

## Trajectory

This run:
- claude-read: Only the r6 record and this one fix commit are available. This round adds no branch, state or prediction. It removes two moved-state branches in `_find_similar_by_embedding` (the `if not moved` guard on normalization and the `if frame_scores is None` guard on the quality filters), so both states share one path. It also collapses the two per-path `_checkpoint` calls in `_move_clip_frames` into a single call in the `finally` of `move_clip_frames`. The only additions are tests (a flag-only WAL test, a regenerate test, and retuned item-10 tests). The round removes special cases rather than patching new ones in.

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
- addons/intelligence/app/database.py — partial: Read 130-210 (init_search_db with the move call), 448-517 (_migrate_vec_clip_if_needed) and 880-966 (_migrate_image_clip_to_clip_thumbnail, _move_frame_row_to_clip). Read the import, _create_vec_tables and ALLOWED_VECTOR_TABLES hunks from the diff. This fix commit does not touch the file.
- addons/intelligence/app/indexer.py — partial: Read 1840-1919 (the changed part of handle_files_moved). Read the import, cleanup_orphaned_embeddings, repair_unkeyed_vec_rows and _purge_file hunks from the diff only. This fix commit does not touch the file.
- addons/intelligence/app/models.py — partial: Read only the comment hunk on Embedding.vector_table, from the diff.
- addons/intelligence/app/scene_segments.py — full: Read lines 1-135, which cover the imports and all of _seeds.
- addons/intelligence/app/search.py — partial: Read 3280-3660, all of _find_similar_by_embedding (the function this fix changes). Read the _scene_neighbours, _scoped_scene_rows and _vector_search_clip hunks from the diff only.
- addons/intelligence/app/vec_partition.py — partial: Read 680-976 (move_clip_frames and its helpers, both repairs) and 525-547. Read the _checkpoint, _clip_drive_keyed_raw, rekey_vector and constant regions via grep. Read the new frame helpers (lines 99-247) from the diff.
- addons/intelligence/app/workers/change_frames.py — full: Read lines 1-215, which cover every changed hunk and its enclosing function.
- addons/intelligence/app/workers/clip.py — full: Read 1575-1675, which is all of _store_clip_embedding and _remove_clip_embeddings. Read the import hunk from the diff.
- addons/intelligence/app/workers/clip_concepts.py — full: Read 220-259, all of load_file_clip_vectors. Read the import hunk from the diff.
- addons/intelligence/app/workers/tag_knn.py — full: Read 60-223, which covers _in_drive_file_ids and all of _query_nearest_file_ids. Read the import hunk from the diff.
- addons/intelligence/app/workers/video_visual_selection.py — full: Read 185-335, which covers _load_vectors, _frames and load_selection_inputs. Read the import hunk from the diff.

Test files:
- addons/intelligence/tests/clip_frame_db.py — full: A new file, read in full from the diff.
- addons/intelligence/tests/test_search_by_image.py — partial: Read only the diff hunks (set_unmoved).
- addons/intelligence/tests/test_search_clip_score_gates.py — partial: Read only the diff hunks (autouse set_unmoved).
- addons/intelligence/tests/test_search_knn_partition.py — partial: Read only the diff hunks (autouse set_unmoved).
- addons/intelligence/tests/test_search_passages.py — partial: Read only the diff hunks (autouse set_unmoved).
- addons/intelligence/tests/test_search_scene_segments_endpoint.py — partial: Read only the diff hunks (set_unmoved in the world fixture).
- addons/intelligence/tests/test_spec_addon_111_frame_scan_index.py — partial: Read only the diff hunk.
- addons/intelligence/tests/test_spec_addon_121_loft_fetch_storyboard.py — partial: Read only the diff hunks (all_vector_ids).
- addons/intelligence/tests/test_spec_addon_144_scene_fill.py — partial: Read only the diff hunks (stored_ids).
- addons/intelligence/tests/test_spec_addon_145_change_frame_move.py — partial: Read only the diff hunks.
- addons/intelligence/tests/test_spec_addon_146_candidates_stage.py — partial: Read only the diff hunk.
- addons/intelligence/tests/test_spec_addon_204_rebuild.py — partial: Read only the diff hunks.
- addons/intelligence/tests/test_spec_addon_204_scene_knn.py — partial: Read only the diff hunks (set_unmoved).
- addons/intelligence/tests/test_spec_addon_204_writers.py — partial: Read only the diff hunks.
- addons/intelligence/tests/test_spec_addon_207_move.py — full: Read in full from the branch diff, including the new flag-only WAL test from this fix.
- addons/intelligence/tests/test_spec_addon_207_readers.py — full: Read in full from the branch diff, including both item-10 tests as changed by this fix.
- addons/intelligence/tests/test_spec_addon_207_scene_knn.py — full: A new file, read in full from the diff.
- addons/intelligence/tests/test_spec_addon_207_storage_readers.py — full: A new file, read in full from the diff.
- addons/intelligence/tests/test_spec_addon_207_writers.py — full: Read in full from the branch diff, including the new regenerate test from this fix.
- addons/intelligence/tests/test_unspec_embedding_id_lookup.py — partial: Read only the diff hunks.
- addons/intelligence/tests/test_vec_partition_migration.py — partial: Read only the diff hunks (_assert_after_start).
- addons/intelligence/tests/test_vec_partition_writers.py — partial: Read only the diff hunks.

## Unspecified behavior, recorded

- claude-read: Every start without `INTELLIGENCE_SEARCH_DB_PATH` now runs `PRAGMA wal_checkpoint(TRUNCATE)` in the frame move, including starts in the moved state that move nothing, which truncates WAL left by earlier init_search_db steps.
  - F10 × I1 = 10, claude-read: Every addon start does it. The only visible effect is a WAL file truncated earlier than before, which is harmless.
  - F10 × I1 = 10, claude-verify: Every normal start runs a TRUNCATE checkpoint at the end of the frame move. The user sees nothing, and the WAL file is just smaller.
- claude-read: A checkpoint that raises (for example an I/O error) now propagates out of `move_clip_frames` and aborts `init_search_db`, where before the fix a checkpoint error on the commit or rollback path was caught and logged by the move's `except Exception`.
  - F0 × I5 = 0, claude-read: PRAGMA wal_checkpoint reports busy as a result row rather than an error, so only a disk failure triggers this. The addon would then fail to start, not just skip the move.
  - F0 × I5 = 0, claude-verify: Only an I/O error during the checkpoint triggers it, and that is not an ordinary condition. The addon would then fail to start instead of logging and continuing; busy results only warn (vec_partition.py:510-517).
- claude-read: Above `_SCOPE_EXACT_ROWS`, the moved scoped scene path keeps the in-scope rows of both legs before cutting to `asked`, where spec item 8 cuts first.
  - F2 × I2 = 4, claude-read: A filtered search with Scene search on and a very large scope can surface slightly more in-scope rows than item 8's order would. A person should decide whether the spec or the code is the intended one.
  - F3 × I2 = 6, claude-verify: Scoped scene searches with more than _SCOPE_EXACT_ROWS scope rows filter to the scope before cutting to the asked count. The user may get more in-scope results than a cut-first order would give, which is not a visible error.
- claude-read: In the moved state, similar-by-`clip` quality filters (0.70 floor, 0.05 margin, gap and CV) are applied to float16 frame scores, so a file whose score sits within about 1e-3 of a threshold can flip in or out.
  - F1 × I1 = 1, claude-read: Only the debug similar endpoint with type `clip` is affected, and only at a threshold edge. Spec section 7 accepts this kind of change.
  - F2 × I2 = 4, claude-verify: Similar-files-by-clip in the moved state compares float16 frame scores to the 0.70/margin/gap/CV thresholds. A file within about 1e-3 of a threshold can appear or vanish compared with float32, which is a marginal borderline difference.

## Findings

A: 0
B: 3
C: 0

### claude-read:F1 — bucket B, LOW, open

Claim: Fixing r6 F5 put the WAL checkpoint on every path the move returns through, but no test checks the WAL after the free-disk refusal or the unkeyed skip, so a regression that drops the checkpoint on those two paths would pass.
Impact: If the checkpoint moves back into one branch, a start that refuses the move or skips it leaves a non-empty `-wal` file, and the suite does not catch it. The I2 clause that r6 failed on could come back silently.
Evidence: `addons/intelligence/app/vec_partition.py:704-710` now calls `_checkpoint(dbapi)` in the `finally`, which covers lines 716-721 (unkeyed), 727-732 (flag only), 738-743 (disk refusal), the commit and the rollback. The WAL assertions in `tests/test_spec_addon_207_move.py` cover the committed move (`..._the_move_leaves_a_zero_byte_wal`), the new flag-only test, and the rollback (`..._an_error_during_the_move_rolls_back...` asserts `wal_bytes() == 0`). `..._one_byte_short_of_the_free_disk_rule...` and `..._an_unkeyed_vec_clip_skips_the_move...` compare `_state` and the logs, never `wal_bytes()`.
Repro: Mutation in thought: move `_checkpoint(dbapi)` from the `finally` to just after `_move_clip_frames` returns without an exception, and also call it once in the flag-only branch. The refusal and unkeyed paths return normally, so they still checkpoint and the mutant behaves the same. A mutant that checkpoints only inside the flag-only branch, after COMMIT and after ROLLBACK (the r6 shape plus the flag fix) leaves the refusal and unkeyed paths without a checkpoint, and every test still passes, because nothing measures the WAL on those paths.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Assert `search_index.wal_bytes() == 0` after `start()` in the free-disk refusal and unkeyed-skip tests, disposing the engine first as the other WAL tests do.

</details>

### claude-read:F2 — bucket B, INFO, open

Claim: The moved-state similar-by-`clip` tests now fail only if the 0.70 floor or the normalization is lost. A regression that skips the 0.999, gap, margin or CV filter again in the moved state would pass.
Impact: The r6 F4 deviation could partly come back unnoticed. For example, a guard reintroduced around the margin cut would let the debug similar endpoint return files more than 0.05 below the top again.
Evidence: `addons/intelligence/app/search.py:3552-3627` now applies all five filters in both states, and `search.py:3474-3477` normalizes in both states. In `tests/test_spec_addon_207_readers.py`, the item-10 test asks for limit 3 with scores 0.95, 0.93, 0.91 and 0.80, so c3 is cut by the limit as well as by the margin. The straggler test scores c0-c2 at 0.90, 0.88 and 0.86, all within the margin, and only `low` at 0.60, which only the 0.70 floor removes.
Repro: Mutation in thought: wrap only filters 1, 3, 4 and 5 in `if frame_scores is None:`. The item-10 test still returns the top 3 by limit. In the straggler test the floor still drops `low` and the margin would keep all three anyway. Both tests pass, so the mutant survives. A mutant that removes the normalization fails the item-10 score check (abs 1e-5), and one that removes the floor fails the straggler test.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> In the item-10 test, raise `limit` above 3 so that c3 (0.80) can be excluded only by the margin cut.

</details>

### claude-read:F3 — bucket B, INFO, open

Claim: I2's sentence 'When the move returns, the `-wal` file is 0 bytes' has no exception for the eval-harness path, which returns before the checkpoint because the same invariant says that path writes nothing.
Impact: A reader who applies the WAL clause literally, as r6 did for F5, could add a checkpoint to the `INTELLIGENCE_SEARCH_DB_PATH` early return. That checkpoint would write WAL pages into the eval snapshot's main file and break the 'writes nothing' guarantee.
Evidence: `addons/intelligence/app/vec_partition.py:697-698` returns before `raw_connection()` and `_checkpoint` when `INTELLIGENCE_SEARCH_DB_PATH` is set. On that path `_create_vec_tables` (`database.py:158`, spec item 1) can already have created the frame table, so the WAL may be non-empty when the move returns.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Limit I2's WAL sentence to starts without `INTELLIGENCE_SEARCH_DB_PATH`, or delete it for the eval case.

</details>

## Not verified

- claude-read: I did not run any test. The pass state of the three edited tests and the mutant outcomes are reasoned, not executed.
- claude-read: Whether `PRAGMA wal_checkpoint(TRUNCATE)` can raise rather than return busy under the production SQLite build and sqlite-vec.
- claude-read: Whether every init_search_db step after the move writes nothing in steady state, which the new zero-WAL test depends on.
- claude-read: The gitlink bump (f7ede18..73677a2): I read the resulting tree, not the submodule log, so I did not confirm that no other submodule commit lies between them.
- claude-read: Earlier review rounds before r6: their records were not provided, so the trajectory covers only r6 to this fix.
- claude-verify: Did not run any tests; the review was static reading only.
- claude-verify: Did not verify the scoped CLIP path implementation above _SCOPE_EXACT_ROWS (unspecified entry 2) against spec item 8 text.
- claude-verify: Did not check whether the earlier rebuilds in init_search_db also skip on the eval path.

TOTAL: 3 findings
