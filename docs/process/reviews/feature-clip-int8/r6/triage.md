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
- open finding claude-read:F5 is bucket A or BLOCKER

## Read coverage

Scope: full (ordinal 1)

Product files:
- addons/intelligence/app/database.py — partial: Read 130-180 (init_search_db), 440-519 (_migrate_vec_clip_if_needed), 840-966 (_migrate_image_clip_to_clip_thumbnail, _move_frame_row_to_clip) and 1723-1767 (_create_vec_tables). Read the ALLOWED_VECTOR_TABLES and import hunks from the diff.
- addons/intelligence/app/indexer.py — partial: Read 1840-1919 (the changed part of handle_files_moved, not the whole function), 2636-2690, 2825-2895 (cleanup_orphaned_embeddings, repair_unkeyed_vec_rows), 3140-3185 and 3262-3281 (_purge_file). Read the import hunk from the diff.
- addons/intelligence/app/models.py — partial: Read only the comment hunk on Embedding.vector_table, from the diff.
- addons/intelligence/app/scene_segments.py — full: Read lines 1-135, which cover the imports, count_frames and all of _seeds.
- addons/intelligence/app/search.py — partial: Read 540-790 (_scoped_vector_rows, _scene_neighbours, _scoped_scene_rows), 1048-1245 (_vector_search_clip), 3288-3316, 3360-3440 and 3630-3658, with the rest of _find_similar_by_embedding taken from the diff.
- addons/intelligence/app/vec_partition.py — full: Read the whole file.
- addons/intelligence/app/workers/change_frames.py — full: Read lines 1-210, which cover every changed hunk and its enclosing function.
- addons/intelligence/app/workers/clip.py — partial: Read 1425-1465 and 1575-1676 (_store_clip_embedding, _remove_clip_embeddings), and the import hunk from the diff.
- addons/intelligence/app/workers/clip_concepts.py — partial: Read the load_file_clip_vectors hunk and the import hunk from the diff, plus grep line 253.
- addons/intelligence/app/workers/tag_knn.py — full: Read lines 60-222, which cover _in_drive_file_ids and all of _query_nearest_file_ids; read the import hunk from the diff.
- addons/intelligence/app/workers/video_visual_selection.py — full: Read lines 120-336, which cover the fingerprint, _load_vectors, _frames and load_selection_inputs; read the import hunk from the diff.

Test files:
- addons/intelligence/tests/clip_frame_db.py — full: A new file, read in full from the diff.
- addons/intelligence/tests/test_search_by_image.py — partial: Read only the diff hunks (the set_unmoved import and fixture).
- addons/intelligence/tests/test_search_clip_score_gates.py — partial: Read only the diff hunks (autouse set_unmoved).
- addons/intelligence/tests/test_search_knn_partition.py — partial: Read only the diff hunks (autouse set_unmoved).
- addons/intelligence/tests/test_search_passages.py — partial: Read only the diff hunks (autouse set_unmoved).
- addons/intelligence/tests/test_search_scene_segments_endpoint.py — partial: Read only the diff hunks (set_unmoved in the world fixture).
- addons/intelligence/tests/test_spec_addon_111_frame_scan_index.py — partial: Read only the diff hunk (the frame rows asserted in the frame table).
- addons/intelligence/tests/test_spec_addon_121_loft_fetch_storyboard.py — partial: Read only the diff hunks (all_vector_ids).
- addons/intelligence/tests/test_spec_addon_144_scene_fill.py — partial: Read only the diff hunks (stored_ids).
- addons/intelligence/tests/test_spec_addon_145_change_frame_move.py — partial: Read only the diff hunks (frame-table assertions and the int8 KNN probe).
- addons/intelligence/tests/test_spec_addon_146_candidates_stage.py — partial: Read only the diff hunk (all_vector_ids).
- addons/intelligence/tests/test_spec_addon_204_rebuild.py — partial: Read only the diff hunks (_moved and _assert_moved, plus the adapted tests).
- addons/intelligence/tests/test_spec_addon_204_scene_knn.py — partial: Read only the diff hunks (set_unmoved additions).
- addons/intelligence/tests/test_spec_addon_204_writers.py — partial: Read only the diff hunks (set_unmoved and the change-frame assertion in the frame table).
- addons/intelligence/tests/test_spec_addon_207_move.py — full: A new file, read in full from the diff.
- addons/intelligence/tests/test_spec_addon_207_readers.py — full: A new file, read in full from the diff.
- addons/intelligence/tests/test_spec_addon_207_scene_knn.py — full: A new file, read in full from the diff.
- addons/intelligence/tests/test_spec_addon_207_storage_readers.py — full: A new file, read in full from the diff.
- addons/intelligence/tests/test_spec_addon_207_writers.py — full: A new file, read in full from the diff.
- addons/intelligence/tests/test_unspec_embedding_id_lookup.py — partial: Read only the diff hunks (set_unmoved in World).
- addons/intelligence/tests/test_vec_partition_migration.py — partial: Read only the diff hunks (_assert_after_start).
- addons/intelligence/tests/test_vec_partition_writers.py — partial: Read only the diff hunks (set_unmoved and the frame-table assertion).

## Unspecified behavior, recorded

- claude-read: In the moved state, similar files by `clip` (debug endpoint) skip all quality filters and score against an unnormalized averaged query.
  - F1 × I2 = 2, claude-read: An operator using the debug similar-files endpoint after the move sees low-score and duplicate files and non-cosine scores in the `clip` column.
  - F1 × I3 = 3, claude-verify: Only the debug 'similar by clip' endpoint triggers it. In the moved state it returns unfiltered neighbors whose scores are shifted by the unnormalized query, though the neighbor order is unchanged.
- claude-read: `repair_unkeyed_vec_rows` folds frame-table drive repairs into the `rekeyed` count, and frame-table repairs log no line.
  - F0 × I1 = 0, claude-read: Only NULL-drive frame-table rows trigger it, and they come from rollback or hand-edited data. Nothing is user-visible.
  - F1 × I1 = 1, claude-verify: It triggers only when frame-table rows have a NULL drive, which is rare (older-build writes). The user sees the repair folded into the 'rekeyed' count and no log line for frame repairs, a diagnostics-only difference.
- claude-read: `load_selection_inputs` and `_scene_times` treat a `clip` row of any home other than the frame table (including a non-CLIP home such as `vec_text`) as homed in `vec_clip`, where they previously ignored rows not homed in `vec_clip`.
  - F0 × I2 = 0, claude-read: It needs a `clip` embeddings row homed in another table that also has a `vec_clip` vector, which only hand-edited data has. Such a row would become a scene candidate.
  - F0 × I1 = 0, claude-verify: It needs a clip embedding homed in a non-CLIP table such as vec_text, which no writer produces. The row would just get one extra lookup in vec_clip that finds nothing.
- claude-read: Above `_SCOPE_EXACT_ROWS`, the moved scoped scene path keeps the in-scope rows of both legs before cutting to `asked`, so it can return rows ranked below position `asked` in the merged legs.
  - F2 × I1 = 2, claude-read: A filtered search with Scene search on and a large scope can surface slightly more in-scope rows than the spec's cut-then-filter order would. Recall can only improve.
  - F2 × I2 = 4, claude-verify: A scoped scene search whose scope has more than 20,000 CLIP rows filters to the scope before cutting to 'asked' (search.py:769-775). It can return slightly more or better in-scope rows than spec item 8's cut-then-filter order, and the user sees at most marginally different results.
- claude-read: `_migrate_image_clip_to_clip_thumbnail` retypes a frame-homed image `clip` row that has no frame-table row to `clip_thumbnail` but leaves its home as `vec_clip_frame`.
  - F0 × I2 = 0, claude-read: It needs an image file with a `clip` row in the frame table and no vector there. Orphan cleanup would then delete the row at the next start.
  - F0 × I2 = 0, claude-verify: It needs an image's clip row homed in vec_clip_frame with no frame-table row, which requires an inconsistent DB. The retyped clip_thumbnail keeps a dangling home that orphan cleanup later removes, and the image only loses a vector that was already missing.

## Findings

A: 1
B: 5
C: 0

### claude-read:F5 — bucket A, LOW, open

Claim: The early-return paths of the frame move return without a WAL checkpoint, so the `-wal` file is not 0 bytes when the move returns. These are the flag-only write when no frame row is homed in `vec_clip`, the free-disk refusal, and the unkeyed skip.
Impact: Negligible for the user: a small WAL file stays after a fresh-database start or after a CLIP-dimension migration, until SQLite's next automatic checkpoint. It is still a literal miss of I2's WAL clause on those paths.
Evidence: `addons/intelligence/app/vec_partition.py:726-731`: `_write_frames_moved` runs in autocommit (isolation_level None), which writes WAL frames, and the function returns with no `_checkpoint`. Lines 737-742 and 715-720 return without a checkpoint. Only the committed path (line 762) and the rollback path (line 760) checkpoint. The only WAL test, `test_spec_addon_207_i2_the_move_leaves_a_zero_byte_wal`, covers the committed move only.
Repro: not_reproduced (by reading). On a fresh DB start, `_write_frames_moved` INSERTs into `index_meta` in autocommit mode and the function returns, so the WAL holds that page.
Introduced: introduced
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> Call `_checkpoint(conn)` after the flag-only write, or narrow I2's WAL clause to a move that copied rows.

</details>

### claude-read:F4 — bucket B, LOW, open

Claim: In the moved state, `_find_similar_by_embedding` with `embedding_type='clip'` skips all five quality filters (near-identical ≥ 0.999, min score 0.70, gap, margin, CV). It also no longer normalizes the averaged source vector, while spec item 10 says the endpoint keeps today's filters after the KNN.
Impact: The debug similar-files endpoint (`routers/similar.py`, type `clip`) returns low-similarity and duplicate files after the move that it filtered out before. Its scores come from an unnormalized query, so they are not cosine similarities and can no longer be compared with other types. This is reachable only through the debug endpoint.
Evidence: `addons/intelligence/app/search.py:3477-3480` in the diff (`if not moved:` guards the normalization). `search.py` around line 3553 (`if frame_scores is None:` wraps every quality filter). The test `test_spec_addon_207_item_10_similar_files_by_clip_average...` expects scores near 0.65–0.80 computed against the unnormalized average, so it pins this behaviour.
Repro: Mutation in thought: restore the filters in the moved branch, and the item-10 test fails (c2 at about 0.70 or below, and the unnormalized-q scores change). So the tests require the filters to be skipped.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Decide whether the moved branch keeps the 0.999, 0.70, gap, margin and CV filters and the normalization. Then align the code or remove the 'keeps today's filters' sentence from item 10.

</details>

### claude-read:F6 — bucket B, LOW, open

Claim: No test checks that a moved-state CLIP regenerate or `.loft` re-fetch (`_remove_clip_embeddings`) removes the old ids' rows from `vec_clip_frame`. The 121, 144 and 146 test edits only assert that the new ids have a vector in either home.
Impact: A regression that deletes frame rows only from `vec_clip` would leave orphan frame-table rows. They would occupy frame-KNN slots until the next start's orphan cleanup, and no test would fail.
Evidence: `addons/intelligence/app/workers/clip.py:1664-1671` (delete by home). No test in `tests/test_spec_addon_207_*` calls or exercises `_remove_clip_embeddings`, and a grep finds no reference to it in the tests. `test_spec_addon_207_i5_purging_a_file_removes_its_frames_from_both_homes` covers `_purge_file` only.
Repro: Mutation in thought: change line 1669 to always `DELETE FROM vec_clip`. Among the tests read, none asserts that a removed frame id is absent from `vec_clip_frame` after a regenerate, so the mutant survives.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Add a moved-state test: index a video twice (or re-run the candidates stage), then assert that the first run's ids are in neither `vec_clip` nor `vec_clip_frame`.

</details>

### claude-read:F1 — bucket B, INFO, open

Claim: The diff changes `indexer.repair_unkeyed_vec_rows` and adds `vec_partition.repair_frame_drives`, a startup path that is not in the touch-point list. The list names only `handle_files_moved`, `cleanup_orphaned_embeddings` and `_purge_file` in indexer.py, and `repair_unkeyed_rows` in vec_partition.py, which this diff does not change.
Impact: The startup in `main.py` lifespan, which calls `repair_unkeyed_vec_rows`, now also deletes and re-inserts NULL-drive frame-table rows. The returned `rekeyed` count mixes `vec_clip` rekeys with frame-table rekeys, and frame-table repairs log no line. No user-visible failure was found.
Evidence: `addons/intelligence/app/indexer.py:2891-2895` adds `repaired["rekeyed"] += repair_frame_drives(...)`. `addons/intelligence/app/vec_partition.py:936-975` is a new function that calls `rekey_frame` per row in batches of 500. `addons/intelligence/app/main.py:137` calls it at every start. `repair_unkeyed_rows` (vec_partition.py:875) is unchanged.
Repro: Read-only: compare the touch-point list with the changed functions in the diff.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Add `indexer.repair_unkeyed_vec_rows` and `vec_partition.repair_frame_drives` to the touch points, or note that `repair_unkeyed_rows` stands for both.

</details>

### claude-read:F2 — bucket B, INFO, open

Claim: The diff rewrites `video_visual_selection._frames`, which is not in the touch-point list (only `load_selection_inputs` is). It no longer goes through `_load_vectors`, and it also serves the `vec_clip_change` change frames.
Impact: Every Visual Index selection now reads change frames (an I9 `vec_clip_change` reader) through new code. The result for `vec_clip_change` looks equivalent: sorted ids, `read_vectors`, then `np.frombuffer` as float32. A test double that patches `_load_vectors` would no longer intercept scene or change frames.
Evidence: `addons/intelligence/app/workers/video_visual_selection.py:226-254` (`_frames` now opens its own connection and calls `read_frame_vectors` or `read_vectors` directly). `video_visual_selection.py:329-331` (change_frames still uses `_frames`). `_load_vectors` (line 193) is now used only for `vec_text`.
Repro: Read-only: check the diff hunk of `_frames` against the touch-point list.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> List `video_visual_selection._frames` among the touch points.

</details>

### claude-read:F3 — bucket B, INFO, open

Claim: `change_frames._scene_times` now drops its `vector_table = 'vec_clip'` filter and reads from both homes. This also changes `change_frames._plan`, the free-disk planning pass of the change-frame promotion, which the touch points do not name.
Impact: The plan's moved and deleted counts, and its byte estimate, now count scene candidates of both homes. That is the intended effect, but it reaches a function outside the list. In the moved state the byte estimate still uses float32 change-frame length (`len(vector)`), so it overstates the bytes for frame-table targets, which is conservative.
Evidence: `addons/intelligence/app/workers/change_frames.py:124-142` (`_plan` calls `_scene_times`). `change_frames.py:52-86` adds `_scene_rows` and `_scene_vectors`, and the home filter is gone.
Repro: Read-only.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

## Not verified

- claude-read: I did not run any test, so the suite's pass state and the mutants are reasoned, not executed.
- claude-read: I7 rollback behaviour of an older addon build on a moved database.
- claude-read: The SQLite variable limit in the production build for the 10,000-placeholder IN query in `_copy_frame_rows`.
- claude-read: sqlite-vec semantics of `vec_int8(:q)` with int8 blobs passed from `rekey_frame` (stored `vector` column bytes re-wrapped).
- claude-read: The full body of `handle_files_moved` outside lines 1840-1919, and whether its transaction scope covers the frame rekey when an exception is raised after the loop.
- claude-read: `search()` callers downstream of `_vector_search_clip` that apply the drive and active filter (I4 relies on them for a stale frame-table drive).
- claude-verify: The base-diff claims ('unchanged', 'rewrites', 'drops the filter'): I had no git access and read only the commit's tree.
- claude-verify: No tests were run.
- claude-verify: The addons/intelligence gitlink pointer bump was not checked.
- claude-verify: Whether earlier init_search_db steps leave WAL frames before the refusal and unkeyed paths.

TOTAL: 6 findings
