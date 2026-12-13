# Triage: r1

## Warnings

- ran_in_app is yes but the R-5 commit is unknown (no usable at: in docs/process/reviews/feature-frame-ocr-new-lines/decisions.md); run R-5 again if this change alters what a user sees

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
- addons/intelligence/app/database.py — partial: Read lines 125-184 (init_search_db wiring), 631-804 (vec_text model migration context) and 1195-1232 (the new migration function). Every changed hunk was read with its enclosing function except the rest of init_search_db.
- addons/intelligence/app/frame_text_backfill.py — full: Read the whole file, lines 1-167.
- addons/intelligence/app/frame_text_lines.py — full: Read the whole file, lines 1-142.
- addons/intelligence/app/main.py — partial: Read lines 360-459, the lifespan start and shutdown around the new task. Both changed hunks were covered.
- addons/intelligence/app/models.py — partial: Read lines 95-119 (IndexedFile, including the new column) and 205-244 (Embedding).
- addons/intelligence/app/rag/file_question.py — partial: Read the imports (grep) and lines 460-760, which cover _covering_order, _covering_id and all of load_material, including both changed hunks.
- addons/intelligence/app/vec_partition.py — partial: Read lines 90-113 (insert_vector_sql) and 455-710 (_rebuild, _checkpoint, the split, _vec_dim and the new compaction). Every changed hunk was read with its enclosing function. The module docstring and constants hunks were read in the diff.
- addons/intelligence/app/workers/frame_ocr.py — partial: Read lines 560-730 (_StoredChunk, _read_stored_chunks, _Window, _build_windows and _build_rows). The import and constant hunks were read in the diff.

Test files:
- addons/intelligence/tests/frame_text_backfill_api.py — full: New file, read in full from the diff; not opened with Read.
- addons/intelligence/tests/frame_window_model.py — full: New file, read in full from the diff; not opened with Read.
- addons/intelligence/tests/test_frame_page_ocr_readers.py — partial: Only the two changed hunks (around lines 321 and 556), from the diff.
- addons/intelligence/tests/test_spec_addon_210_backfill.py — full: New file, read in full from the diff; not opened with Read.
- addons/intelligence/tests/test_spec_addon_210_file_question.py — full: New file, read in full from the diff; not opened with Read.
- addons/intelligence/tests/test_spec_addon_210_migration.py — full: New file, read in full from the diff; not opened with Read.
- addons/intelligence/tests/test_spec_addon_210_windows.py — full: New file, read in full from the diff; not opened with Read.
- addons/intelligence/tests/test_spec_addon_211_compaction.py — full: New file, read in full from the diff; not opened with Read.
- addons/intelligence/tests/vec_text_slots.py — full: New file, read in full from the diff; not opened with Read.

## Unspecified behavior, recorded

- claude-read: At shutdown the loop waits at most 5 s for the backfill thread; if an encode is still running, lifespan shutdown proceeds while that thread finishes the encode, then returns without writing.
  - F1 × I1 = 1, claude-read: A restart during the backfill on a video with many windows leaves a worker thread encoding briefly after shutdown begins. The user sees no difference beyond a slightly longer stop.
  - F1 × I2 = 2, claude-verify: Only a shutdown during a backfill encode that lasts more than 5 s on a start that still has pre-window videos triggers this (frame_text_backfill.py:166); the thread then finishes encoding and returns without writing, and the user sees at most a slightly longer process exit.
- claude-read: A backfill pass stopped by shutdown logs no `done` line, so the log shows a `start` without a matching `done` for that pass.
  - F1 × I1 = 1, claude-read: Restarting while the backfill runs, as the docs allow, leaves an unmatched start line. The operator only learns completion from a later start's done line.
  - F1 × I1 = 1, claude-verify: A shutdown during a backfill pass that still has candidates triggers it (frame_text_backfill.py:135-136 and 146-147); the log shows a `start` line with no `done`, and the next start's pass logs again.
- claude-read: A busy WAL checkpoint after the compaction is logged under the prefix `vec partition migration:` instead of `vec text compact:`.
  - F0 × I1 = 0, claude-read: Only another open reader at startup triggers it. The operator then sees a warning under an unexpected prefix.
  - F0 × I1 = 0, claude-verify: It needs another connection holding a read transaction exactly while the startup compaction checkpoints (vec_partition.py:524-531); the only effect is a warning under the `vec partition migration:` prefix.
- claude-read: The backfill pass occupies one default-executor worker thread (asyncio.to_thread) for its whole duration, including while it polls a paused queue.
  - F1 × I2 = 2, claude-read: During the hour-long backfill, other to_thread work has one fewer worker, which could make requests slightly slower alongside the CPU contention the spec already accepts.
  - F1 × I2 = 2, claude-verify: While a pass still has candidates, the pass holds one default-executor thread through asyncio.to_thread (frame_text_backfill.py:160), including while it polls a paused queue; with no candidates it returns at once (frame_text_backfill.py:129-130), so the user notices nothing unless other to_thread work is starved.

## Findings

A: 0
B: 7
C: 0

### claude-read:R1 — bucket B, LOW, open

Claim: No test exercises the I7 condition that dead slots must be at least 10 % of allocated slots, so removing that clause leaves every compaction test green.
Impact: A regression that compacts whenever dead slots reach 100,000 (for example on a large, mostly live table) would ship unnoticed. The addon would then spend about a minute rewriting vec_text at starts where it should not.
Evidence: vec_partition.py:667 `if dead < _COMPACT_MIN_DEAD_SLOTS or dead < _COMPACT_DEAD_SLOT_SHARE * allocated`. Every test in tests/test_spec_addon_211_compaction.py builds its table with seed_real_rows (about 21 live rows) plus pad_to_dead, so dead is close to 100 % of allocated. No test has dead >= 100,000 and dead < 10 % of allocated.
Repro: Mutation (in my head, not run): drop `or dead < _COMPACT_DEAD_SLOT_SHARE * allocated` at vec_partition.py:667. Every test in test_spec_addon_211_compaction.py still passes, so the mutant survives.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Add a test that monkeypatches _COMPACT_MIN_DEAD_SLOTS to a small value. Seed a table whose dead share is just under and just at 10 %, and assert no rewrite and a rewrite respectively.

</details>

### claude-read:R2 — bucket B, LOW, open

Claim: No test checks revision I13: that a candidate skipped because a build got there first is counted in neither `files=` nor `failed=` of the done line.
Impact: If the done line counted skipped files as written, the operator would see wrong counts in the log. That line is the operator's signal for the documented restart after the backfill.
Evidence: frame_text_backfill.py:138-139 `if _rewrite(file_id, stop): written += 1`. test_spec_addon_210_i5_a_file_a_build_reached_first_is_not_written takes only `world`, has no caplog, and asserts state only. No other test produces a skipped candidate.
Repro: Mutation (in my head): change frame_text_backfill.py:138-139 to call `_rewrite(file_id, stop)` and then `written += 1` unconditionally. Every backfill test still passes, so the mutant survives.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> In the build-got-there-first test, capture the log and assert `done files=1 failed=0` (vidB written, vidA skipped).

</details>

### claude-read:R3 — bucket B, LOW, open

Claim: _covering_id scans the sorted embedding list linearly for every frame-text row. load_material calls it for every video question, including one within budget, so the cost is O(rows × embeddings).
Impact: Before the backfill, a video has about one embedding per chunk. For a long .loft stream with tens of thousands of segments, building the material for a single-file question could take seconds of pure-Python work before the LLM call. After the backfill the window count is about 13× smaller, so the cost drops accordingly.
Evidence: file_question.py:482-491 iterates `covering` from the latest start until `embedding_start <= start`. A row near the start of the video walks almost the whole list. file_question.py:667 calls it once per frame-text row, before the budget check at :711. The old code used an O(1) dict lookup (`by_chunk.get(index)`).
Repro: not_reproduced. Estimate: 20,000 rows × about 10,000 average comparisons is about 2×10^8 Python iterations for an unbackfilled long video. Not measured.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Keep the starts in ascending order and use bisect to find the latest start <= row start. Resolve ties from a precomputed per-start best (smallest chunk_index, then smallest id).

</details>

### claude-read:R4 — bucket B, INFO, open

Claim: Touch-point reach: the backfill depends on private helpers of app/workers/metadata.py (_remove_embeddings, _store_embedding, and the embed_passages name bound there), and the touch-point list does not name that module.
Impact: A later change to those metadata.py helpers or their import binding now also changes the backfill, and the touch-point list gives no warning of it. The tests patch embed_passages with patch_everywhere, so a rebinding would be caught only there.
Evidence: frame_text_backfill.py:23 `from app.workers.metadata import _remove_embeddings, _store_embedding, embed_passages`. The touch-point list names only `app/workers/embedder.py: embed_passages, read only`.
Repro: not_reproduced (read-only reach, no defect).
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:R5 — bucket B, INFO, open

Claim: Touch-point reach: the backfill reads the indexing queue's pause state through app/dependencies.get_index_manager() and IndexManager.is_paused (app/indexer.py), and neither module is in the touch-point list.
Impact: When the index manager is not yet set, a RuntimeError is treated as 'not paused', so the queue's lifecycle now controls the backfill. A change to dependencies or IndexManager affects I5's 'starts no file while the queue is paused'.
Evidence: frame_text_backfill.py:37-43 `_queue_paused` calls `dependencies.get_index_manager().is_paused()` and returns False on RuntimeError. indexer.py:435 `is_paused`.
Repro: not_reproduced (read-only reach).
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:R6 — bucket B, INFO, open

Claim: Touch-point reach: the compaction reads the table index_meta (the frame-text split marker) and the vec0 shadow tables vec_text_chunks and vec_text_rowids. The touch points' Tables line does not list them.
Impact: The compaction depends on sqlite-vec 0.1.6's shadow-table layout (the `size` column, rowids) and on the split marker key. An sqlite-vec upgrade or a change to the marker key would change when the compaction runs.
Evidence: vec_partition.py:654-665 reads `index_meta` for FRAME_TEXT_SPLIT_KEY, `SUM(size) FROM vec_text_chunks` and `COUNT(*) FROM vec_text_rowids`. The touch points list the tables embeddings, vec_text, fts_text_content, fts_text_content_word, indexed_files and video_frame_texts.
Repro: not_reproduced (read-only reach).
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:R7 — bucket B, INFO, open

Claim: Touch-point reach: readers of a video's text_content embeddings that are not in the touch-point list change behavior, because those rows are now windows (chunk_index is the first chunk, previews hold new lines only, longer spans). The readers are pickup/retrieval.py, pickup/profile.py, routers/similar.py and the index-details listing in routers/files.py.
Impact: Pickup ordering, profile means, the debug similar route and the Index details list all change for every video. The spec's §7 and §9 describe this, but the touch-point list does not name these modules.
Evidence: rg for '"text_content"' in app/ shows pickup/retrieval.py:82, pickup/profile.py:98, routers/similar.py:129 and routers/files.py:52 reading text_content embeddings. citations.py:162 skips a video's text_content. auto_tags._get_text_content is used only for context_type 'document' (auto_tags.py:603-604).
Repro: not_reproduced (behavioral reach; the spec's §7 describes the intended effect).
Introduced: introduced
Reviewer bucket: B | Author bucket: 

## Not verified

- claude-read: I did not run any test or mutation; every mutant result is reasoned, not executed.
- claude-read: Whether any production path leaves orphan vec_text rows with ids that a later deterministic window id could collide with.
- claude-read: How many frame-text rows the longest production videos have, and therefore how slow R3 actually is.
- claude-read: Whether the text-model change migration (database.py:717+) resets frame_ocr_indexed for videos; I read it only through line 804.
- claude-read: How sqlite-vec 0.1.6 handles deleting and reinserting the same text primary key in one transaction.
- claude-read: The rest of search.py, rag/context.py and the pickup modules beyond the spot checks named in R7.
- claude-verify: No tests or mutants were run; R1 and R2 rest on reading the code and the tests.
- claude-verify: The pre-change code of file_question.py (the by_chunk claim in R3) was not checked against the base.
- claude-verify: The internals of _rebuild and the frame_segments/new_lines helpers were not read.
- claude-verify: auto_tags.py:595-680 and the body of _find_similar_by_embedding were not read.
- claude-verify: Tests outside the parts of test_spec_addon_210_backfill.py and test_spec_addon_211_compaction.py read here were not read.

TOTAL: 7 findings
