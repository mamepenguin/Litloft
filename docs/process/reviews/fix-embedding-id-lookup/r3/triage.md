# Triage: r3

## Trajectory

This run:
- claude-read: There have been two fix rounds. Round 1 (863c9449b) added the (-score, file_id) tie-break to tag_knn._query_nearest_file_ids. It copied a rule the original change had put in _find_similar_by_embedding, and it added decoy tests for _scoped_vector_rows and scoped coarse_retrieve. Round 2 (806a78a63) is test-only and changes no product code. It adds the same kind of decoy (an other-drive row and an inactive row) for one more call site, tag_knn._in_drive_file_ids. It also removes one prediction: the coarse test's exact-tuple assertion, which pinned the pre-filter top_k truncation, is replaced by weaker checks (first file and decoys absent). So round 2 repeats round 1's kind of addition, a decoy test for a predicate that was copied into one more call site, but it adds no new branch or state in product code. The pattern points to tests being patched one call site at a time, because the predicate is copied rather than shared. This round shows no design churn in the product code.

Earlier runs:
- r2 / claude-read: There has been one fix round (863c9449b) since r1. It added the `(-score, file_id)` tie-break to tag_knn._query_nearest_file_ids. The original change had already added the same rule to _find_similar_by_embedding, so the round repeats one ordering rule in a second sorter rather than adding a new branch or state. It also added two decoy tests (out-of-scope rows for _scoped_vector_rows; other-drive and inactive files for scoped coarse_retrieve). Nothing was removed. The pattern of copying the same predicate or ordering into each call site, rather than sharing one helper, shows up here a second time: a mild sign that each call site is being patched one by one, though not yet a design churn.

C findings so far: 0

## Verdict

Verdict: PASS

Reasons:
- none

## Read coverage

Product files:
- addons/intelligence/app/embedding_lookup.py — full: Whole file read (54 lines).
- addons/intelligence/app/rag/coarse_retriever.py — full: Whole file read (218 lines).
- addons/intelligence/app/scene_segments.py — full: Read lines 60-124, which hold the changed hunk and its whole enclosing function _seeds. The import hunk was seen in the diff.
- addons/intelligence/app/search.py — full: Read every changed hunk with its enclosing function: _scoped_vector_rows (545-658), _drive_thumbnail_neighbours (878-923), _drive_text_neighbours (1268-1310), and _visible_neighbours plus _find_similar_by_embedding (3176-3470). The import hunk was confirmed by grep (line 24).
- addons/intelligence/app/workers/tag_knn.py — full: Read lines 80-189, which hold _in_drive_file_ids and _query_nearest_file_ids and both changed hunks. The import hunk was seen in the diff.

Test files:
- addons/intelligence/tests/test_tag_knn.py — full: Read lines 1-30, which hold the whole changed hunk (the import and the new tie test). The rest of the file is unchanged.
- addons/intelligence/tests/test_unspec_embedding_id_lookup.py — full: Read the whole new file in the change diff, including both hunks changed by fix commit 806a78a63.

## Unspecified behavior, recorded

- claude-read: A scoped coarse retrieval still cuts at top_k inside _scoped_vector_rows before it applies the drive/active filter (coarse_retriever.py:116-160), so in-scope inactive or other-drive files near the query can leave the shortlist with fewer than top_k visible files. The old SQL path behaved the same way, and after this round no test pins the behavior either way.
  - F1 × I3 = 3, claude-read: It is triggered when an Ask scope lists soft-deleted or other-drive files whose summaries sit near the query, and the user then gets a shorter Stage-1 shortlist that can leave out a relevant visible file.
  - F2 × I4 = 8, claude-verify: Confirmed at coarse_retriever.py:116-160 and search.py:584-608/655: when a scoped Ask's scope, resolved from collections or file ids, contains other-drive or inactive files whose metadata vectors are nearer the query than visible in-scope files, those rows use up the top_k slots before the drive/active filter runs, so the shortlist quietly holds fewer than top_k visible files and the answer draws on less context than it could.
- claude-read: Auto-tag neighbours and similar-file results with exactly equal scores are ordered, and cut at k or limit, by ascending file id.
  - F1 × I1 = 1, claude-read: Only exact score ties such as duplicate copies of one video trigger it, and the visible effect is which duplicate is listed or contributes tags.
  - F1 × I1 = 1, claude-verify: Confirmed at tag_knn.py:182, search.py:1187, 1215, 1385 and 3455: an exact score tie happens only for bit-identical vectors such as duplicate copies of a file, and the user then sees those tied items in a stable ascending-file-id order, which is harmless and deterministic.

## Findings

A: 0
B: 0
C: 0


## Not verified

- claude-read: No test or mutant was run. Kill/survive claims come from tracing the code by hand.
- claude-read: Whether the other-drive and inactive thumbnail rows in test_clip_channel_reads_thumbnails_by_primary_key (scores 0.10 and 0.05, behind 200 nearer home rows) ever enter the _drive_thumbnail_neighbours fetch window was not checked; it depends on _CLIP_DRIVE_FETCH_FACTORS, which I did not read.
- claude-read: Whether older per-feature tests kill drive/active mutants in scene_segments._seeds and _drive_thumbnail_neighbours was not checked.
- claude-read: The assumption that SQLite returns `id IN (...)` rows in ascending primary-key order, which the tag_knn tie test relies on to kill a score-only sort, was not observed.
- claude-verify: I ran no tests or code because only read tools were available.
- claude-verify: I did not check whether scope_member_ids (routers/rag.py:322) already drops inactive or other-drive files, which would make index 0 less frequent.
- claude-verify: I did not review the full diff of commit 806a78a63 against origin/develop for other defects.

TOTAL: 0 findings
