# Triage: r2

## Trajectory

This run:
- claude-read: There has been one fix round (863c9449b) since r1. It added the `(-score, file_id)` tie-break to tag_knn._query_nearest_file_ids. The original change had already added the same rule to _find_similar_by_embedding, so the round repeats one ordering rule in a second sorter rather than adding a new branch or state. It also added two decoy tests (out-of-scope rows for _scoped_vector_rows; other-drive and inactive files for scoped coarse_retrieve). Nothing was removed. The pattern of copying the same predicate or ordering into each call site, rather than sharing one helper, shows up here a second time: a mild sign that each call site is being patched one by one, though not yet a design churn.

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
- addons/intelligence/app/rag/coarse_retriever.py — partial: Read lines 90-189, which hold the changed scoped-branch hunk and the count/return that follows. The import hunk was seen in the diff. Lines 1-89 and after 189 were not read.
- addons/intelligence/app/scene_segments.py — full: Read the changed hunk with its whole enclosing function _seeds (lines 77-119), plus lines 60-129. The import hunk was seen in the diff.
- addons/intelligence/app/search.py — full: Every changed hunk read with its enclosing function: _scoped_vector_rows (545-658), _drive_thumbnail_neighbours (878-923), _drive_text_neighbours (1268-1310), and _visible_neighbours plus _find_similar_by_embedding (3176-3469). The import hunk was seen in the diff.
- addons/intelligence/app/workers/tag_knn.py — full: Read lines 80-189, covering _in_drive_file_ids and _query_nearest_file_ids, which hold both changed hunks. The import hunk was seen in the diff.

Test files:
- addons/intelligence/tests/test_tag_knn.py — full: Whole file read (136 lines).
- addons/intelligence/tests/test_unspec_embedding_id_lookup.py — full: The whole new file is shown in the change diff and was read there, including the two tests added in the fix commit.

## Unspecified behavior, recorded

- claude-read: Auto-tag neighbour files with exactly equal similarity are now ordered and cut at k by ascending file id.
  - F1 × I1 = 1, claude-read: Only exact score ties, such as duplicate copies of one video, trigger it, and the user may see suggestions drawn from a different duplicate, which usually carries the same tags.
  - F1 × I1 = 1, claude-verify: Only neighbours with exactly equal CLIP similarity, such as byte-identical duplicate videos, are affected, and they are now ordered and cut deterministically by file id, which slightly changes which file's tags vote when the tie sits at the k cut.
- claude-read: A scoped coarse retrieval counts inactive or other-drive scope files against top_k before dropping them, so it can return fewer than top_k visible files, and a new test now asserts this.
  - F1 × I2 = 2, claude-read: A scope list that includes soft-deleted or other-drive files with near vectors makes Ask's shortlist slightly shorter than requested; the answer is still drawn from visible files.
  - F1 × I4 = 4, claude-verify: An ask or search whose file scope includes deleted (inactive) or other-drive files that sit near the query gets a coarse shortlist with fewer than top_k visible files, so a relevant in-scope file can be silently left out of Stage 1.

## Findings

A: 0
B: 2
C: 0

### claude-read:R1 — bucket B, LOW, open

Claim: No test passes an inactive file's embedding id to tag_knn._in_drive_file_ids, so the Python-side `active` predicate that replaced the SQL `IndexedFile.active.is_(True)` can be dropped and no test fails. This gap from r1's R2 is still open after the fix round.
Impact: If a later edit drops `and active` at tag_knn.py:115, auto-tag suggestions silently draw tags from soft-deleted files on the same drive, and no test catches it.
Evidence: tag_knn.py:115 filters with `if file_drive == drive and active`. test_unspec_embedding_id_lookup.py test_tag_neighbours_read_embeddings_by_primary_key builds `ids` from active home rows only and never passes the 'elsewhere' id. test_tag_knn.py's new tie test uses three active home files. test_z_auto_tag_drive_scope.py covers the drive predicate end to end (test_a_closer_neighbour_in_another_drive_contributes_nothing, :166), but its fixture inserts files with active=True (:90); its `_put_file(active=...)` helper (:329) is used by the tf-idf test. The fix commit added drive/active decoys for coarse_retrieve and an out-of-scope decoy for _scoped_vector_rows, but none for tag_knn. _visible_neighbours appears covered by test_vec_partition_similar.py:102-105,149-153 (inactive and other-drive noise), which I found by grep and did not read in full.
Repro: Mental mutation: replace `if file_drive == drive and active` with `if file_drive == drive` at tag_knn.py:115. test_tag_neighbours_read_embeddings_by_primary_key still maps 114 ids, the tie test still returns ['aa','zz'], and the drive-scope tests have no inactive neighbour, so the mutant is expected to survive. Not run.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> In test_tag_neighbours_read_embeddings_by_primary_key, add an inactive home file and the 'elsewhere' row to `ids`, then assert that neither appears in the mapping.

</details>

### claude-read:R2 — bucket B, INFO, open

Claim: The new test test_coarse_retrieval_scope_drops_other_drives_and_inactive_files asserts that a scoped coarse retrieval with top_k=20 returns only m00-m02 and leaves out the visible, in-scope file m03. That pins the existing shortfall where the scoped top_k cut runs before the drive/active filter.
Impact: When a scope contains inactive or other-drive files whose vectors are near the query, coarse retrieval fills fewer than top_k slots with visible files, and the new test treats this as correct. A later fix that widens past invisible files would fail this test, which could lead someone to revert the fix.
Evidence: coarse_retriever.py:116-131 calls _scoped_vector_rows with limit=top_k and no drive. It filters drive and active only afterwards (:142-160) and does not widen. In the test, o00 and gone0 contribute the 8 nearest rows, so the 20 kept rows are 8 invisible rows plus mt000-mt011, which gives m00, m01 and m02. The assertion `result.file_ids == ("m00", "m01", "m02")` depends on that truncation; m03 is in scope, active and on HOME.
Repro: Trace: 20 scoped rows = ot0-3, gt0-3, then mt00..mt11 (12 rows covering m00x5, m01x5, m02x2). After the drive/active filter, the files are m00, m01 and m02. Not run.
Introduced: pre-existing
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Assert only that o00 and gone0 are absent and that the result starts with m00, so the test does not depend on m03 being left out.

</details>

## Not verified

- claude-read: No test or mutant was run. The kill/survive claims come from reading the code and tracing it by hand.
- claude-read: test_vec_partition_similar.py and test_z_auto_tag_drive_scope.py were read only through grep hits, not in full. Whether any of their fixtures adds an inactive neighbour for tag_knn was not confirmed beyond those lines.
- claude-read: The SQLite order in which `id IN (...)` returns rows (ascending primary key) is assumed, not observed. The tie test's ability to kill the mutant depends on it.
- claude-read: The rest of coarse_retrieve outside lines 90-189 was not read.
- claude-verify: I did not run any test; the row-count arithmetic for R2 is from reading the code, not from execution.
- claude-verify: I did not diff against origin/develop to confirm whether the scoped top_k shortfall in coarse_retriever predates this branch.
- claude-verify: I did not read test_vec_partition_similar.py to confirm the _visible_neighbours inactive coverage that the reader mentioned.
- claude-verify: I did not inspect app/embedding_lookup.py's embeddings_by_id/files_by_id implementations.

TOTAL: 2 findings
