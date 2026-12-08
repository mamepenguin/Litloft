# Triage: r1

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

Product files:
- addons/intelligence/app/database.py — partial: Read lines 100-189 (the init_search_db head including the new call), 600-835 (_migrate_vec_text_if_needed) and 1257-1287. The changed hunks are the import and the call at 164; the rest of init_search_db after 189 was not read.
- addons/intelligence/app/rag/context.py — partial: Read 240-293 and 362-420 (the changed KNNs and the bodies of both functions after their docstrings), 790-1180 (callers). The opening lines 214-240 of _fetch_document_chunks_by_vector were not read.
- addons/intelligence/app/search.py — partial: Read 480-860 (_scope_type_sql, _scoped_vector_rows, _vector_search_text in full), 1200-1265, 3097-3347 and 3570-3630. The import hunk was seen in the diff only.
- addons/intelligence/app/vec_partition.py — full: Read the whole file, 1-457.
- addons/intelligence/app/workers/frame_ocr.py — full: Read the changed hunk with its enclosing function _build_rows (602-658); the import hunk was seen in the diff.
- addons/intelligence/app/workers/metadata.py — full: Read _store_embedding in full (186-244), plus caller 400-475.

Test files:
- addons/intelligence/tests/frame_text_split_db.py — full: New file, read in full from the supplied diff; not opened in the worktree.
- addons/intelligence/tests/test_filtered_search_contract.py — partial: Only the one changed hunk, from the supplied diff.
- addons/intelligence/tests/test_search_knn_partition.py — partial: Only the changed hunks, from the supplied diff.
- addons/intelligence/tests/test_search_passages.py — partial: Only the changed hunks, from the supplied diff.
- addons/intelligence/tests/test_spec_addon_136_frame_hit_lines.py — partial: Only the changed hunk, from the supplied diff.
- addons/intelligence/tests/test_spec_addon_203_neighbours.py — full: New file, read in full from the supplied diff.
- addons/intelligence/tests/test_spec_addon_203_split_rebuild.py — full: New file, read in full from the supplied diff.
- addons/intelligence/tests/test_spec_addon_203_text_channel.py — full: New file, read in full from the supplied diff.
- addons/intelligence/tests/test_spec_addon_203_writers.py — full: New file, read in full from the supplied diff.
- addons/intelligence/tests/test_vec_partition_migration.py — partial: Only the changed hunk, from the supplied diff.
- addons/intelligence/tests/test_vec_partition_repair.py — partial: Only the changed hunk, from the supplied diff.
- addons/intelligence/tests/vec_partition_db.py — partial: The add_many hunk from the diff, plus lines 254-279 (start and the search_index fixture) in the worktree.

## Unspecified behavior, recorded

- claude-read: The /search compare route (execute_search_compare) inherits the frame-text drop and the split-state per-partition KNN for its text_vector leg.
  - F1 × I2 = 2, claude-read: An operator using the compare/debug route sees changed text_vector counts and rankings after the rebuild, with no spec mention.
  - F1 × I2 = 2, claude-verify: The owner opens the RRF-vs-cosine compare route, a diagnostic, and sees its text leg without frame-text vector hits, which matches the main search.
- claude-read: GET /debug/similar/{file_id} for a video source no longer lists other videos in its text_content column after the split.
  - F1 × I2 = 2, claude-read: Opening the debug similar view for a video shows only documents and pictures under text_content.
  - F1 × I2 = 2, claude-verify: Calling GET /debug/similar for a video after the split shows only documents and pictures in its text_content column, and this is only a debug view.
- claude-read: In the mixed state, video_visual_scene rows still enter the gap/CV gate inputs when the caller has not opted in. In the split state they do not.
  - F1 × I1 = 1, claude-read: Only after a skipped rebuild; ordering can differ slightly from the split state.
  - F1 × I2 = 2, claude-verify: Only in the mixed state, after a refused or failed rebuild: the few video_visual_scene rows still enter the gap/CV gates as before, which can slightly shift or gate the text channel's results.
- claude-read: Ask's per-file vector reads no longer see NULL-partition vec_text rows. Before this change, the unconstrained KNN did.
  - F0 × I2 = 0, claude-read: Only between an older build's unkeyed write and the startup repair; Ask loses a vector-rescued chunk for that file.
  - F0 × I2 = 0, claude-verify: NULL-partition rows exist only before repair_unkeyed_rows runs at startup, so in ordinary use Ask's per-file reads never meet one.
- claude-read: The rebuild's `except BaseException` swallows KeyboardInterrupt/SystemExit, logs 'rebuild failed' and lets startup continue.
  - F0 × I2 = 0, claude-read: An interrupt during the rebuild would be logged as a failure while startup carries on, instead of the process exiting.
  - F1 × I2 = 2, claude-verify: A Ctrl-C or SystemExit during the one-time rebuild is logged as 'rebuild failed' and startup continues in the mixed state instead of stopping, which takes a second interrupt; it retries at the next start.
- claude-read: The submodule bump adds a README.md to the addon repository.
  - F0 × I1 = 0, claude-read: Documentation only; nothing a user hits in the app.
  - F0 × I1 = 0, claude-verify: A documentation-only README in the addon repository has no runtime effect.

## Findings

A: 1
B: 5
C: 0

### claude-read:F5 — bucket A, LOW, open

Claim: 'Similar' for a document still lists a video through a frame-text vector whenever text_content holds frame text: in the mixed state after a disk-refused or failed rebuild, or with leftovers. The neighbour filter has no file_type or frame-text exclusion.
Impact: After the rebuild is skipped for free disk (I7's own path), Similar from a document keeps listing videos that are near only by incidental on-screen text, which I8 says never happens.
Evidence: search.py:3260-3268 KNN constrained to the text_content partition only. _visible_neighbours (search.py:3128-3152) filters by embedding_type, source, active and drive, but not by IndexedFile.file_type. The diff does not touch either function. The I8 tests (test_spec_addon_203_neighbours.py) call start() before asserting, so they only cover the split state.
Repro: Mixed state (marker absent, e.g. disk refusal per test_spec_addon_203_i7_one_byte_short...): seed one document source plus a video's text_content row nearer than the other documents, keyed text_content, then call _find_similar_by_embedding(src, 'text_content', ...). The video is listed. Not executed.
Introduced: pre-existing
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> Exclude frame-text rows in _visible_neighbours when embedding_type is text_content (frame_text_row_sql), or scope I8 to the split state.

</details>

### claude-read:F4 — bucket B, LOW, open

Claim: The change edits the shared test fixture SearchIndex.add_many and trims tests of other specs (SPEC-ADDON-136 I1, SPEC-ADDON-048 I5, SPEC-ADDON-022/025 tests). These are outside the touch points and the Revises list.
Impact: Every existing suite that seeds through add_many (test_filtered_search_scope, test_filtered_search_file_ids, test_filtered_search_unchanged, test_ask_scope_retrieval, test_vec_partition_similar, test_search_knn_partition) now runs on 'document' files wherever a text_content row exists, where it used to run on videos. The vector-only screen_text passage branch of SPEC-ADDON-136 I1 and the non-keyword screen_text case of SPEC-ADDON-048 I5 are no longer exercised.
Evidence: tests/vec_partition_db.py add_many hunk: `file_type="document" if document else "video"`. tests/test_spec_addon_136_frame_hit_lines.py drops the 'vector' file and its assertions. tests/test_search_passages.py:822-834 replaces the screen_text vector with a whisper vector.
Repro: Read the test hunks in the supplied diff.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> List the fixture change and the trimmed SPEC-ADDON-136/048 tests in the touch points.

</details>

### claude-read:F6 — bucket B, LOW, open

Claim: In _split_frame_text, the marker read, COUNT(*), _vec_dim, shutil.disk_usage, PRAGMA cache_size, BEGIN IMMEDIATE and the _checkpoint inside the except handler all run outside the guarded block. A failure in any of them propagates out of init_search_db.
Impact: A failure there (for example, a busy lock at BEGIN IMMEDIATE beyond the 120 s timeout) stops the addon from starting, where I7 and failure case 2 promise a logged error and a normal start. In ordinary single-user use this needs an unusual condition.
Evidence: vec_partition.py:343-371 (unguarded reads and BEGIN IMMEDIATE), 379 (_checkpoint inside except, unguarded), 384 (PRAGMA in finally). Only _rebuild/_write_split_marker/COMMIT are inside the try at 372-375.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Wrap the whole body after the marker check (including BEGIN IMMEDIATE) in the error-logging path.

</details>

### claude-read:F1 — bucket B, INFO, open

Claim: The addons/intelligence gitlink bump also adds a new addons/intelligence/README.md that no touch point or spec item names.
Impact: No user-visible behaviour; the pointer bump carries an unrelated documentation file into a change whose touch points list only the pointer bump.
Evidence: Diff 'Submodule addons/intelligence ad69975..fbd270a' begins with 'new file mode 100644 addons/intelligence/README.md' (19 lines linking to the Litloft docs); the file exists in the worktree. Touch points list only 'addons/intelligence gitlink (pointer bump)'.
Repro: Read the submodule diff: README.md is a new file in the range ad69975..fbd270a.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Name the README in the touch points, or move it to its own commit.

</details>

### claude-read:F2 — bucket B, INFO, open

Claim: The text channel change also reaches the RRF-vs-cosine compare route, which calls _vector_search_text directly and is not one of the search() callers that item 1 or the touch points name.
Impact: The compare route's text_vector counts and results now drop frame-text rows and, in the split state, use the per-partition KNN. An operator comparing scorings sees the new behaviour without the spec saying so.
Evidence: addons/intelligence/app/search.py:3616 `text_matches = _vector_search_text(text_vector, candidates)` inside execute_search_compare, which routers/search.py:410 calls. Spec item 1 lists /search, /search POST, smart folders, MCP and Ask only.
Repro: Static reading: execute_search_compare -> _vector_search_text (search.py:699-852), which now has the split/mixed branch and the frame_text_ids drop.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Add execute_search_compare (the compare route) to the touch points / item 1's caller list.

</details>

### claude-read:F3 — bucket B, INFO, open

Claim: GET /debug/similar/{file_id} runs _find_similar_by_embedding with text_content for every source, including a video. In the split state a video's averaged frame-text vector now finds only documents and pictures, and the spec describes only 'Similar for a document'.
Impact: On the debug similar page for a video, the text_content column no longer lists other videos with similar on-screen text after the rebuild. The user-facing Similar for a video uses clip_thumbnail/tfidf_keywords, so it is unaffected.
Evidence: routers/similar.py:129-136 iterates all_types = [clip, metadata, whisper, text_content] for any source. search.py:3260-3268 KNN `AND embedding_type = :type` with type text_content. After the rebuild, frame text is in frame_text (vec_partition.py:272-281).
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Name the debug similar route in item 6 / touch points, or accept it explicitly.

</details>

## Not verified

- claude-read: That sqlite-vec applies k per partition or in total for an IN constraint on a partition key; the code is correct either way because it cuts to limit afterwards.
- claude-read: That metadata.py's text-content worker and ocr.py never run for video or .loft files. A video's text_content write there would land in text_content and break I5.
- claude-read: The full body of init_search_db after line 189, and main.py's ordering of repair_unkeyed_vec_rows and cleanup_orphaned_embeddings relative to init_search_db.
- claude-read: None of the tests were run; the mutation results are reasoned, not executed.
- claude-read: The test files themselves; they were read only through the supplied diff.
- claude-read: Whether frame_ocr has another write path besides _build_rows that stores text_content vectors (only line 626 was found by grep).
- claude-verify: I could not run git, so I did not confirm that README.md is a new file in the submodule bump or see the exact removed test hunks; I relied on the reader's quoted diff for 'added' and 'replaced'.
- claude-verify: I did not run any tests.
- claude-verify: I did not read test_spec_addon_203_neighbours.py or test_spec_addon_203_split_rebuild.py.
- claude-verify: I did not check main.py ordering against repair_unkeyed_rows (item 9).

TOTAL: 6 findings
