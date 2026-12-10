# Triage: r2

## Trajectory

This run:
- claude-read: There has been one fix round since r1, the pointer bump e9bf0b9d0 to ccc2ca7a8. The commit under review, 9403789ad, only records the review. The round added one branch: a frame-text filter in _visible_neighbours, `file_type != 'video'` when the type derives to frame_text. It is the fifth place that excludes frame text after a KNN or exact read, alongside the partition IN list, the frame_text_ids drop in _vector_search_text, frame_text_row_sql in _scoped_vector_rows, and the existing video exclusion in _drive_text_neighbours. The round added no new state and no new marker. It moved the error handling of the split rebuild: the inner `except BaseException` no longer logs and returns, it re-raises, and the caller rebuild_frame_text_split now wraps the whole body in `except Exception`. That removes the r1 behaviour of swallowing KeyboardInterrupt/SystemExit and covers the steps before the transaction. Only one round has happened, so there is no repeating pattern yet. The recurring element is that each consumer of text_content vectors gets its own frame-text post-filter instead of relying on the partition alone. That is by design: the mixed and leftover states must stay correct.

Earlier runs:
- none

C findings so far: 0

## Verdict

Verdict: PASS

Reasons:
- none

## Read coverage

Product files:
- addons/intelligence/app/database.py — partial: Read 120-179 (init_search_db around the new call at 164) and grep hits for frame_ocr_indexed and index_meta. The import hunk was seen in the diff only.
- addons/intelligence/app/rag/context.py — full: Read both changed functions in full: 214-293 and 362-423.
- addons/intelligence/app/search.py — partial: Read 330-399 (search() channel dispatch), 540-852 (_scoped_vector_rows, _vector_search_text in full), 1220-1290 (_drive_text_neighbours) and 3100-3299 (_visible_neighbours, _find_similar_by_embedding). The import hunk was seen in the diff.
- addons/intelligence/app/vec_partition.py — full: Read 225-458, which covers every changed hunk below line 225 with its enclosing function. The hunks above 225 (constants, derived_partition, frame_text_row_sql, is_frame_text_split) were read in full from the diff.
- addons/intelligence/app/workers/frame_ocr.py — full: Read _build_rows in full (602-658); the import hunk was seen in the diff.
- addons/intelligence/app/workers/metadata.py — full: Read _store_embedding in full (186-243) and the text_content caller 395-479.

Test files:
- addons/intelligence/tests/frame_text_split_db.py — full: New file, read in full from the supplied diff.
- addons/intelligence/tests/test_filtered_search_contract.py — partial: Only the changed hunk, from the diff.
- addons/intelligence/tests/test_search_knn_partition.py — partial: Only the changed hunks, from the diff.
- addons/intelligence/tests/test_search_passages.py — partial: Only the changed hunks, from the diff.
- addons/intelligence/tests/test_spec_addon_136_frame_hit_lines.py — partial: Only the changed hunk, from the diff.
- addons/intelligence/tests/test_spec_addon_203_neighbours.py — full: New file, read in full from the diff, including the mixed/leftover test added in the fix round.
- addons/intelligence/tests/test_spec_addon_203_split_rebuild.py — full: New file, read in full from the diff, including the error-before-rebuild test added in the fix round.
- addons/intelligence/tests/test_spec_addon_203_text_channel.py — full: New file, read in full from the diff.
- addons/intelligence/tests/test_spec_addon_203_writers.py — full: New file, read in full from the diff.
- addons/intelligence/tests/test_vec_partition_migration.py — partial: Only the changed hunk, from the diff.
- addons/intelligence/tests/test_vec_partition_repair.py — partial: Only the changed hunk, from the diff.
- addons/intelligence/tests/vec_partition_db.py — partial: Only the add_many hunk, from the diff.

## Unspecified behavior, recorded

- claude-read: The new _visible_neighbours filter drops every video from text_content neighbours in all states, so GET /debug/similar for a video source shows no videos in its text_content column even in the mixed state.
  - F1 × I2 = 2, claude-read: The owner opens the debug similar view for a video and sees only documents and pictures under text_content, whether or not the rebuild ran.
  - F1 × I2 = 2, claude-verify: Only a developer opening GET /debug/similar for a video source sees an empty text_content column for videos. The data is diagnostic and no user-facing result changes.
- claude-read: In the mixed state, Similar for a document can now list fewer files than before, because videos that used to fill the list are removed while documents crowded past 4096 frame-text rows stay unreachable.
  - F1 × I3 = 3, claude-read: Only after a refused or failed rebuild: Similar from a document shows a short or empty list until a later start completes the split.
  - F1 × I4 = 4, claude-verify: It needs the mixed state, which only follows a disk refusal or a failed rebuild, plus a large frame-text crowd near the document. The user then sees a shorter Similar list until the next start succeeds.
- claude-read: The compare route (execute_search_compare, search.py:3618) inherits the frame-text drop and the per-partition KNN of _vector_search_text.
  - F1 × I2 = 2, claude-read: An operator using the RRF-vs-cosine compare view sees text_vector results without frame-text hits after the change.
  - F1 × I2 = 2, claude-verify: The search compare/debug route shows the same frame-text-free text-channel candidates as real search. This is consistent with the spec's intent, and only someone comparing results sees it.

## Findings

A: 0
B: 1
C: 0

### claude-read:F1 — bucket B, INFO, open

Claim: In the mixed state (rebuild refused for disk or failed), 'Similar' for a document widens its text_content KNN only up to 4096 rows, so documents that frame-text rows push past that window are not listed even when fewer than `limit` files survive.
Impact: After a skipped rebuild on a library with millions of frame-text rows, Similar from a document can show fewer documents than its limit, or none. The new filter now removes the videos it used to show in their place, so the list can become shorter than before this change.
Evidence: search.py:3258-3278: the widening stops at _NEIGHBOUR_FETCH_MAX (4096) on the text_content partition. search.py:3152-3153 now drops every video row after the KNN. In the mixed state frame text is still in the text_content partition (vec_partition.py:356-361 disk refusal returns without moving it). test_spec_addon_203_i8_similar_for_a_document_lists_documents_and_pictures_past_a_frame_text_crowd calls start() before asserting, so the crowd case is tested only in the split state. The mixed/leftover test (test_spec_addon_203_neighbours.py, new parametrized test) uses one video row, not a crowd.
Repro: not_reproduced
Introduced: pre-existing
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> None in code; accept it for the mixed state.

</details>

## Not verified

- claude-read: Whether sqlite-vec in the container accepts `IN (...)` on a partition key with `k` and applies k per partition; not run.
- claude-read: How `candidates` (rrf_candidates) is capped relative to sqlite-vec's k limit of 4096.
- claude-read: None of the tests were run; the effect of each mutant is reasoned, not executed.
- claude-read: main.py ordering of repair_unkeyed_vec_rows and cleanup_orphaned_embeddings relative to init_search_db (item 9).
- claude-read: The test files other than the new ones were read only through the supplied diff, not in the worktree.
- claude-verify: I could not run any tests and reproduced F1 only by reading the code.
- claude-verify: I did not check the code before this commit to measure how the Similar list length changed.
- claude-verify: I did not check whether the addons/intelligence worktree is at the bumped gitlink commit.

TOTAL: 1 findings
