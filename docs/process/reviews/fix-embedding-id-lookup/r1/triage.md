# Triage: r1

## Trajectory

This run:
- none

Earlier runs:
- none

C findings so far: 0

## Verdict

Verdict: PASS

Reasons:
- none

## Read coverage

Product files:
- addons/intelligence/app/embedding_lookup.py — full: Whole file read (54 lines).
- addons/intelligence/app/rag/coarse_retriever.py — partial: Read lines 95-164 (the changed hunk in its scoped branch), plus line 175 via grep and the import hunk in the diff. The rest of coarse_retrieve was not read.
- addons/intelligence/app/scene_segments.py — full: Whole file read (231 lines).
- addons/intelligence/app/search.py — full: Every changed hunk read with its enclosing function: _scope_type_sql and _scoped_vector_rows (515-689), _drive_thumbnail_neighbours (876-925), _drive_text_neighbours (1266-1315), _visible_neighbours and _find_similar_by_embedding (3170-3470). The import hunk was seen in the diff; lines 760-779 and 1030-1075 were also read for unchanged id-IN sites.
- addons/intelligence/app/workers/tag_knn.py — partial: Read lines 80-189 (_in_drive_file_ids and its caller _query_nearest_file_ids). The import hunk was seen in the diff only; lines 1-79 were not read.

Test files:
- addons/intelligence/tests/test_unspec_embedding_id_lookup.py — full: The whole new file is shown in the diff (453 lines) and was read there.

## Unspecified behavior, recorded

- claude-read: When auto-tag neighbour files tie exactly in score at the k cut, the file kept is decided by the embeddings_by_id row order (effectively embedding-id order) rather than the old join's row order.
  - F1 × I2 = 2, claude-read: Only duplicate or identical-vector files on the same drive that tie at the k-th neighbour trigger this; the user may see slightly different tag suggestions.
  - F1 × I2 = 2, claude-verify: An exact float score tie at the k-th auto-tag neighbour needs near-identical frames, such as duplicate copies of one video. When that happens, embedding-id order decides which duplicate's tags feed the suggestions, and since duplicates usually carry the same tags, the user sees little or no difference.

## Findings

A: 0
B: 2
C: 0

### claude-read:R1 — bucket B, LOW, open

Claim: tag_knn._query_nearest_file_ids still sorts neighbours by score alone and truncates at [:k]. Its tie order comes from the dict that _in_drive_file_ids builds, and that dict now follows the row order of embeddings_by_id, not the old join's row order. When exact score ties straddle the k cut, which file is kept is decided by embedding-id order.
Impact: When two files on the same drive have identical CLIP vectors (for example, duplicate copies of a video) and tie at the k-th neighbour, auto-tag suggestions can draw on a different neighbour than before. The pick is still deterministic, but only by accident of lookup order. The same commit gave _find_similar_by_embedding an explicit file-id tie-break; this path did not get one.
Evidence: addons/intelligence/app/workers/tag_knn.py:117-121 builds the mapping in `found` order. tag_knn.py:169-175 fills `scores` in that order. tag_knn.py:182 runs `sorted(scores.items(), key=lambda x: x[1], reverse=True)[:k]` with no secondary key. Compare search.py:3455, where the commit added the `(-x[1], x[0])` tie-break.
Repro: not_reproduced
Introduced: unverified
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Sort with key=lambda x: (-x[1], x[0]) at tag_knn.py:182, matching search.py:3455.

</details>

### claude-read:R2 — bucket B, LOW, open

Claim: The new tests' decoy rows do not reach the filters that moved from SQL into Python. The other-drive embedding 'elsewhere' is never in the id list passed to _visible_neighbours or _in_drive_file_ids, and the scoped-path tests have no out-of-scope, excluded-type or wrong-vector_table rows among the KNN results. Mutations that drop `file_drive == drive`, `file_id in in_scope` or `vector_table == table` would survive this file.
Impact: A later edit to the Python-side predicates could make search, similar-files or tag neighbours show inactive, other-drive or out-of-scope files, and this test file would not catch it. Whether older per-feature tests catch it was not verified. The widened scoped path's frame-text drop is covered by test_spec_addon_203_text_channel.py:433.
Evidence: tests/test_unspec_embedding_id_lookup.py:338-356 and :383-401 build `ids` only from home rows; the 'elsewhere' row is added to the DB but not to `ids`. Lines 280-301 and 404-427 put every scope file in scope and use one type and one table.
Repro: Mental mutation: in search.py:3210 replace `(not drive or file_drive == drive)` with `True`. test_visible_neighbours_reads_embeddings_by_primary_key still yields 114 pairs, so the mutant survives in this file.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Include the 'elsewhere' id, plus an inactive file's id, in the id lists passed to _visible_neighbours and _in_drive_file_ids. Add one out-of-scope row inside the widened KNN window of the scoped tests.

</details>

## Not verified

- claude-read: No test was run, and no query plan was observed; the primary-key plan claims rest on the test file and on reading the code.
- claude-read: Whether the older per-feature tests (test_auto_tags.py, test_search_knn_partition.py, the similar-files tests) kill mutations of the drive, active and scope predicates now applied in Python.
- claude-read: Whether the other-drive and inactive rows in the thumbnail test fall inside the KNN fetch window; this depends on _CLIP_DRIVE_FETCH_FACTORS, which was not read.
- claude-read: The rest of coarse_retrieve outside lines 95-175, and the tag_knn.py header (lines 1-79) beyond the import hunk shown in the diff.
- claude-verify: I could not run the tests or mutants, so all conclusions come from reading the code.
- claude-verify: I did not check whether other test files (test_tag_knn.py, test_auto_tags.py, test_search_knn_partition.py, test_spec_addon_204_unchanged_readers.py) kill the drive, scope or table filter mutants.
- claude-verify: I did not see the pre-commit join, so I did not confirm what its tie order was.

TOTAL: 2 findings
