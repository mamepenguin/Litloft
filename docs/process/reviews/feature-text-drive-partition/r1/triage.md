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

Scope: full (ordinal 1)

Product files:
- addons/intelligence/app/database.py — partial: Read the init_search_db call sequence (lines 160-189) and the _create_vec_tables hunk via the diff and a grep at 1749-1765.
- addons/intelligence/app/indexer.py — full: Read the whole changed hunk in handle_files_moved with its enclosing _apply_moves loop (lines 1830-1955), plus the import hunk.
- addons/intelligence/app/rag/coarse_retriever.py — full: Read coarse_retrieve, lines 60-150, which covers both changed hunks.
- addons/intelligence/app/search.py — partial: Read _vector_search_text (799-970) and _drive_text_neighbours (1428-1487) in full. The search() submit hunk (~376) and the execute_search_compare hunk (~3898) were read only from the diff, plus a grep.
- addons/intelligence/app/vec_partition.py — full: Read 80-120, 250-560 (keyed helpers, rekey_vector, migrate, _rebuild), 560-880 (split, compact, clip and text drive rebuilds) and 1180-1259 (repair_unkeyed_rows).
- addons/intelligence/app/workers/metadata.py — full: Read the whole _store_embedding (186-245).
- addons/intelligence/app/workers/refine.py — full: Read the _store closure in recompute_chunk_embeddings (580-628).
- addons/intelligence/app/workers/video_visual.py — full: Read _embed_scene (310-350).
- addons/intelligence/app/workers/vision.py — full: Read _embed_and_store (430-468).
- addons/intelligence/app/workers/whisper.py — partial: Read the three INSERT sites with surrounding flush logic (1385-1419, 1590-1624, 2078-2107), not the whole enclosing functions.

Test files:
- addons/intelligence/tests/file_question_doubles.py — partial: Read the diff hunk only.
- addons/intelligence/tests/frame_text_split_db.py — partial: Read the diff hunk only (add_rows).
- addons/intelligence/tests/search_endpoint_db.py — partial: Read the diff hunk only.
- addons/intelligence/tests/test_filtered_search_contract.py — partial: Read the diff hunk only.
- addons/intelligence/tests/test_rag_coarse_retriever.py — partial: Read the diff hunks only.
- addons/intelligence/tests/test_search_by_image.py — partial: Read the diff hunk only.
- addons/intelligence/tests/test_search_knn_partition.py — partial: Read lines 380-592 in the file, plus the diff hunks.
- addons/intelligence/tests/test_search_passages.py — partial: Read the diff hunk only.
- addons/intelligence/tests/test_search_scenes_endpoint.py — partial: Read the diff hunks only.
- addons/intelligence/tests/test_search_screen_text.py — partial: Read the diff hunk only.
- addons/intelligence/tests/test_spec_addon_210_backfill.py — partial: Read the diff hunks, plus a grep for its drive literals (lines 84-134).
- addons/intelligence/tests/test_spec_addon_210_file_question.py — partial: Read the diff hunk only.
- addons/intelligence/tests/test_spec_addon_212_rebuild.py — full: New file. Read in full from the diff.
- addons/intelligence/tests/test_spec_addon_212_text_knn.py — full: New file. Read in full from the diff.
- addons/intelligence/tests/test_spec_addon_212_unchanged_readers.py — full: New file. Read in full from the diff.
- addons/intelligence/tests/test_spec_addon_212_writers.py — full: New file. Read in full from the diff.
- addons/intelligence/tests/test_unspec_embedding_id_lookup.py — partial: Read the diff hunk only.
- addons/intelligence/tests/test_vec_partition_repair.py — partial: Read the diff hunk only. Checked that the drive literal matches add_file's default 'home'.
- addons/intelligence/tests/text_drive_db.py — full: New file. Read in full from the diff.
- addons/intelligence/tests/vec_partition_db.py — partial: Read lines 100-230 in the file (add_file, put_vector, add_many).
- addons/intelligence/tests/vec_text_slots.py — partial: Read the diff hunks of pad_to_dead only.

## Unspecified behavior, recorded

- claude-read: The NULL-drive repair re-inserts a text row in its partition re-derived from the current file_type, not the stored partition, unlike the move rekey, which keeps the stored partition.
  - F0 × I3 = 0, claude-read: It needs an older build writing a NULL-drive row plus a later file-type sync. The user would then see that row's text join or leave the text channel after a restart.
  - F1 × I2 = 2, claude-verify: This needs a NULL-drive text row written by the previous build for a file whose file_type changed afterwards. The repair then files the row under the currently derived partition, which matches what the writers would produce, so search results change little or not at all.
- claude-read: The text drive rebuild wrapper sets PRAGMA cache_size and runs a TRUNCATE WAL checkpoint at every start, even in the keyed state, and a busy checkpoint logs a warning labelled 'vec partition migration'.
  - F10 × I1 = 10, claude-read: It happens on every start of the addon. The only visible effect is a possibly misleading warning label in the log when another reader holds the WAL.
  - F10 × I1 = 10, claude-verify: Every start runs a cache_size set/reset and a TRUNCATE checkpoint, which cost very little. A rare busy checkpoint logs a warning under the 'vec partition migration' label, which can mislead someone reading the logs but changes no data.
- claude-read: handle_files_moved silently skips a text embedding whose vec_text row is missing and does not report it.
  - F1 × I1 = 1, claude-read: It needs an embeddings row without a vector. Nothing is visible to the user, because such a row could not be searched anyway.
  - F1 × I2 = 2, claude-verify: A move of a file that has an embeddings row with no vec_text row skips that id without logging. Nothing exists to rekey, so search behaves the same and the user sees nothing.

## Findings

A: 1
B: 5
C: 0

### claude-read:F5 — bucket A, LOW, open

Claim: repair_unkeyed_rows re-inserts a NULL-drive text row in derived_partition(embedding_type, current file_type), not in the partition value the row already holds. A NULL-drive row whose stored partition differs from its derived one changes partition, while the move (indexer.py:1918-1929) reads and keeps the stored partition.
Impact: An older build writes a NULL-drive row, and the file's type later changes in a sync (for example a .loft promoted to video). The next start's repair then moves that row between text_content and frame_text, which takes it into or out of the text channel. The required combination is rare.
Evidence: app/vec_partition.py:1203-1208 now selects NULL-drive vec_text rows. Lines 1217-1239 re-insert each with derived_partition(*found), using the file_type read now. SPEC-ADDON-212 I9 says the repair keeps each such row's partition value. Revised SPEC-ADDON-022 I9 says 'in that row's derived partition'. No test seeds a NULL-drive row whose stored partition differs from its derived one: test_spec_addon_212_writers.py item_8 uses only matching rows.
Repro: not_reproduced. Seed a keyed vec_text row with partition 'frame_text', a NULL drive, and a file whose file_type is 'document', then run repair_unkeyed_vec_rows(). By reading, it ends in 'text_content'.
Introduced: introduced
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> For rows selected only for a NULL drive (embedding_type IS NOT NULL), re-insert with the stored embedding_type, as the move does.

</details>

### claude-read:F2 — bucket B, LOW, open

Claim: The diff changes the scenario of an existing SPEC-ADDON-026 test in tests/test_search_knn_partition.py. Its crowd of 499 nearer metadata rows was on another drive and is now inactive rows of the request drive. This is more than binding a drive in a fixture, and the file is outside the touch-point list.
Impact: No user impact. The SPEC-ADDON-026 test no longer exercises the case where another drive fills over_fetch. That case moves to test_spec_addon_212_item_4_coarse_retrieval_in_the_unkeyed_state_keeps_todays_all_drive_knn for the unkeyed state.
Evidence: tests/test_search_knn_partition.py:568-569 now reads `_rows(..., "x", drive=HOME, active=False, axis0=100)` where it used `drive=OTHER`. tests/test_search_knn_partition.py:404-407 `_row` now binds drive=HOME for vec_text.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> List test_search_knn_partition.py's SPEC-ADDON-026 coarse test as a touch point, or keep an OTHER-drive variant parametrized over the unkeyed state.

</details>

### claude-read:F6 — bucket B, LOW, open

Claim: No test can catch a missing WAL checkpoint in rebuild_text_drive_partition. init_search_db later runs rebuild_clip_frame_chunks and move_clip_frames, which both checkpoint with TRUNCATE in their finally blocks on every path, so the I7b assertions that the WAL is 0 bytes pass even without the text rebuild's own checkpoint.
Impact: No direct user impact. A regression that dropped the text rebuild's checkpoint would pass the suite. The WAL would stay large only when a later startup step's checkpoint stops running.
Evidence: app/vec_partition.py:828 (text rebuild checkpoint), :906 (frame move finally) and :1093 (frame chunk rebuild finally). Order at database.py:176-179. Tests: test_spec_addon_212_rebuild.py test_spec_addon_212_i7b_..., and the error test, assert wal_bytes()==0 only after start(), meaning after the whole init_search_db.
Repro: Mutation in thought: delete `_checkpoint(dbapi)` at vec_partition.py:828. By reading, the I7b tests still pass because a later startup step truncates the WAL.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Assert the WAL size right after calling vec_partition.rebuild_text_drive_partition directly, or stub the later startup steps in the I7b test.

</details>

### claude-read:F1 — bucket B, INFO, open

Claim: The diff reaches tests/test_rag_coarse_retriever.py, which is not a fixture that creates or inserts into vec_text and so is outside the touch-point list. It stubs is_text_drive_keyed to False and changes which execute call the over_fetch assertion inspects.
Impact: No user impact. The mocked coarse-retrieval tests now pin only the unkeyed SQL, so the keyed SQL shape of coarse_retrieve is covered only by the new real-DB tests in test_spec_addon_212_text_knn.py.
Evidence: tests/test_rag_coarse_retriever.py:68-69 monkeypatches cr_mod.is_text_drive_keyed to lambda _conn: False. Around lines 152-156 the test now picks the call whose params contain 'over_fetch' instead of call_args_list[0], because coarse_retriever.py:89 issues an extra sqlite_master read first.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Add the file to the touch-point list, or note that the mocked unit test pins the unkeyed path.

</details>

### claude-read:F3 — bucket B, INFO, open

Claim: The diff reaches vec_clip code in vec_partition.py: is_clip_drive_keyed and _clip_drive_keyed_raw now go through the new shared helpers _drive_keyed and _drive_keyed_raw. The touch-point list names only vec_text's keyed state.
Impact: None observed. The rerouted helpers issue the same sqlite_master query with a bound table name, so every vec_clip reader and writer that checks the clip key now runs through the changed code.
Evidence: app/vec_partition.py:338-369. Callers include indexer.py:1895, search.py (is_clip_drive_keyed), repair_unkeyed_rows at vec_partition.py:1200 and _key_clip_drive at vec_partition.py:755.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:F4 — bucket B, INFO, open

Claim: The diff changes the shared _rebuild fallthrough branch, which now serves only vec_clip_change. That table is outside the touch-point list, which names only `_rebuild` of vec_text.
Impact: None observed. vec_clip_change was already copied with e.embedding_type and no files join, and still is.
Evidence: app/vec_partition.py:514-530. The derived-partition and files-join code for vec_text moved to the keyed branch at lines 488-512. VEC_TABLES at vec_partition.py:30 is (vec_clip, vec_clip_change, vec_text).
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

## Not verified

- claude-read: No test or command was run. All behaviour was judged by reading.
- claude-read: Not verified: that sqlite-vec 0.1.6 applies `k` per (embedding_type IN ..., drive) partition combination as the spec assumes.
- claude-read: Not verified: whether the fresh-database path writes the split marker, or whether the first start runs a frame-text split rebuild on an empty keyed table.
- claude-read: Not verified: callers of _store_embedding with vector_table='vec_clip' (pre-existing, out of scope).
- claude-read: Modified test files were read only as diff hunks, not in full.
- claude-read: The process documents under docs/process/ and design-decisions.md were not read in full. Only backend-conventions.md's migration section was read.
- claude-verify: I did not compare against the base commit's file contents (no git access). The claims about what the diff changed rest on the current code and the file lists in r1/.
- claude-verify: I did not run any test.
- claude-verify: I did not read search.py's _vector_search_text or _drive_text_neighbours, or the writer workers.

TOTAL: 6 findings
