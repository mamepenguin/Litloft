# Triage: r6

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

Scope: full (ordinal 1)

Product files:
- addons/intelligence/app/vec_partition.py — full: Read lines 1-70 (the import and `_SHARED_KNN_K` hunks) and 170-299 (the whole of `frame_knn`, `_FrameRun`, `_frame_knn_rows`, `_score_frames`), which covers every changed hunk with its enclosing function.
- addons/intelligence/app/workers/clip.py — full: Read lines 380-499, covering `_embed_text_clip_cached`, `_TextRun` and `embed_text_clip`, which is every changed hunk with its enclosing function. Also checked the import block, which contains `import threading`.

Test files:
- addons/intelligence/tests/frame_knn_gate.py — full: Opened and read the whole file.
- addons/intelligence/tests/test_spec_addon_208_frame_knn_share.py — full: Opened and read the whole file.
- addons/intelligence/tests/test_spec_addon_208_search_pair.py — full: Opened and read the whole file.
- addons/intelligence/tests/test_spec_addon_208_text_embed_share.py — full: Opened and read the whole file.

## Unspecified behavior, recorded

- claude-read: Auto-tag concept encoding (`clip_concepts._encode_concepts`) now shares in-progress text embeddings with concurrent search queries for the same text.
  - F3 × I1 = 3, claude-read: Triggered when an auto-tag concept string and a user query are embedded at the same moment. Both get the identical cached vector, so the user sees no difference.
  - F1 × I1 = 1, claude-verify: Only when an auto-tag concept string is embedded at the same moment as an identical search query does the concept encoder join the search's embedding, and it receives the same read-only array the LRU cache would give it, so the user sees no difference.
- claude-read: `/search` passes `q` to `embed_text_clip` unstripped while `/search/scene-segments` strips it, so a query with surrounding whitespace keys two different texts and two different vectors, and the pair does not share the embedding or the frame KNN.
  - F1 × I1 = 1, claude-read: Triggered only if the UI sends a padded query. Each request still returns its own correct results. Only the intended single partition read is lost for that search.
  - F2 × I2 = 4, claude-verify: When a query typed with leading or trailing whitespace goes to /search unstripped (routers/search.py:364 / search.py:356) while scene-segments strips it (routers/search.py:438), the two requests key different texts and vectors, so the cold-cache read is not shared and the first search is just slower; results are no different from before.

## Findings

A: 0
B: 2
C: 0

### claude-read:CR-1 — bucket B, INFO, open

Claim: The change reaches `app/workers/clip_concepts.py` (`_encode_concepts`, which calls `embed_text_clip` for each concept during auto-tagging), but the touch-point list does not include it.
Impact: None that a user can see. A concept encoding and a search query for the same text, for example a tag named 'cat' and a search for 'cat', can now share one model run and receive the same read-only array from the same LRU-cached function. The vectors are byte-identical to what each would have computed alone. The touch-point list just does not name this caller.
Evidence: addons/intelligence/app/workers/clip_concepts.py:131 calls `embed_text_clip(concept)`. That function is now the per-text sharing wrapper at addons/intelligence/app/workers/clip.py:470-494. The touch points name only routers/search.py and search.py as `embed_text_clip` callers, and spec item 7 lists routers/search.py, search.py via `_safe_clip_embed`, Ask and MCP, but not clip_concepts.
Repro: Found by grepping `embed_text_clip` across `addons/intelligence/app`: clip_concepts.py:131 is a caller outside the touch-point list. not_reproduced at runtime.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Add `app/workers/clip_concepts.py` (`_encode_concepts`, caller only, unchanged) to the touch-point list.

</details>

### claude-read:CR-2 — bucket B, INFO, open

Claim: The change reaches `_find_similar_by_embedding` in `app/search.py`, a `frame_knn(..., None)` caller. The touch-point list names only `_scene_neighbours` and `_scoped_scene_rows` for search.py, and names tag_knn.py as the only drive=None caller.
Impact: None that a user can see. The drive=None branch at vec_partition.py:210-212 keeps this caller on its own unshared query, the same as before. The caller is reached but not listed.
Evidence: addons/intelligence/app/search.py:3496 `scored = frame_knn(conn, avg_vector, asked, None)` (similar-files neighbour search). addons/intelligence/app/vec_partition.py:210 sends `drive is None` straight to `_frame_knn_rows` plus `_score_frames`. The spec's item 1 mentions `_find_similar_by_embedding` in prose, but the Touch points section does not.
Repro: Found by grepping `frame_knn(` across `addons/intelligence/app`: search.py:3496 is a drive=None caller missing from the touch-point list. not_reproduced at runtime.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Add `app/search.py` `_find_similar_by_embedding` (drive=None caller, must stay unshared) to the touch-point list.

</details>

## Not verified

- claude-read: That sqlite-vec's vec0 KNN always returns rows in ascending distance order without an ORDER BY clause, for partitioned int8 tables at k=4096.
- claude-read: Whether `search()` normalises or strips the query before `_safe_clip_embed`, and whether the core UI trims the query before sending both requests (only the router was read).
- claude-read: The `/search/by-image` scene leg in image_query.py and the `/search/images` route (routers/search.py:364) were not read beyond the grep hits.
- claude-read: Whether older tests (for example test_spec_addon_207_scene_knn.py, test_spec_addon_204_scene_knn.py) assert the frame KNN's k parameter or statement count, which would now differ because runs use 4096.
- claude-read: No tests were run; this is a read-only review.
- claude-verify: The test suite was not run, and the tests for the sharing helpers were not read.
- claude-verify: The value of _SHARED_KNN_K was not confirmed to be 4096.
- claude-verify: Whether the UI trims q before sending /search was not checked.

TOTAL: 2 findings
