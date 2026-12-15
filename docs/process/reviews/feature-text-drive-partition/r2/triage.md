# Triage: r2

## Trajectory

This run:
- claude-read: Since r1 there is one fix round, commit 995b9a0c3, which bumps the submodule to ab9be025f. It adds one branch to repair_unkeyed_rows: re-insert with the stored partition (a new _stored_partition point read by id), falling back to derived_partition when the stored value is NULL. It adds one parametrized test. No earlier fix round exists, so no round repeats a branch, state or prediction that an earlier round added, and nothing was removed. The new branch copies the pattern that the original change already put in handle_files_moved, which reads the stored partition by id and keeps it. There are now two separate stored-partition reads, one in the move and one in the repair. The branch is inside the loop over VEC_TABLES, so it also changes the repair of vec_clip (and, harmlessly, vec_clip_change), not only vec_text. This is a targeted fix of r1 F5, not evidence of design patching. It does move the repair's behaviour away from the wording of revised SPEC-ADDON-022 I9 ("derived partition"); see G1.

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
- addons/intelligence/app/database.py — partial: Read the init_search_db call sequence at 172-212 and the _create_vec_tables lines 1748-1758 through grep context, plus the import hunk.
- addons/intelligence/app/indexer.py — full: Read the whole changed hunk in handle_files_moved's _apply_moves (1840-1955) and the import hunk.
- addons/intelligence/app/rag/coarse_retriever.py — full: Read coarse_retrieve at 60-150, which covers both changed hunks, and the import.
- addons/intelligence/app/search.py — partial: Read _vector_search_text (799-969) and _drive_text_neighbours (1428-1487) in full. The search() submit hunk (~376) was read only from the diff; the execute_search_compare call at 3896-3900 was read through grep.
- addons/intelligence/app/vec_partition.py — full: Read 80-560 (DDL, insert SQL, keyed helpers, rekey_vector, migrate, _rebuild, checkpoint), 560-900 (split, compaction, clip and text drive rebuilds) and 1170-1280 (_stored_partition and repair_unkeyed_rows, including the fix).
- addons/intelligence/app/workers/metadata.py — full: Read the whole _store_embedding (186-246).
- addons/intelligence/app/workers/refine.py — partial: Read 590-629, the INSERT site in the _store closure of recompute_chunk_embeddings, not the whole function.
- addons/intelligence/app/workers/video_visual.py — partial: Read 312-350, most of _embed_scene including the changed INSERT.
- addons/intelligence/app/workers/vision.py — partial: Read 432-468, most of _embed_and_store including the changed INSERT.
- addons/intelligence/app/workers/whisper.py — partial: Read the three INSERT sites with their surrounding flush logic (1390-1419, 1590-1624, 2078-2107), not the whole enclosing functions.

Test files:
- addons/intelligence/tests/file_question_doubles.py — partial: Diff hunk only.
- addons/intelligence/tests/frame_text_split_db.py — partial: Diff hunk only (add_rows).
- addons/intelligence/tests/search_endpoint_db.py — partial: Diff hunk only.
- addons/intelligence/tests/test_filtered_search_contract.py — partial: Diff hunk only.
- addons/intelligence/tests/test_rag_coarse_retriever.py — partial: Diff hunks only.
- addons/intelligence/tests/test_search_by_image.py — partial: Diff hunk only.
- addons/intelligence/tests/test_search_knn_partition.py — partial: Diff hunks only.
- addons/intelligence/tests/test_search_passages.py — partial: Diff hunk only.
- addons/intelligence/tests/test_search_scenes_endpoint.py — partial: Diff hunks only.
- addons/intelligence/tests/test_search_screen_text.py — partial: Diff hunk only.
- addons/intelligence/tests/test_spec_addon_210_backfill.py — partial: Diff hunks only.
- addons/intelligence/tests/test_spec_addon_210_file_question.py — partial: Diff hunk only.
- addons/intelligence/tests/test_spec_addon_212_rebuild.py — full: New file, read in full from the diff.
- addons/intelligence/tests/test_spec_addon_212_text_knn.py — full: New file, read in full from the diff.
- addons/intelligence/tests/test_spec_addon_212_unchanged_readers.py — full: New file, read in full from the diff.
- addons/intelligence/tests/test_spec_addon_212_writers.py — full: New file, read in full from the diff, including the fix round's added stored-partition test.
- addons/intelligence/tests/test_unspec_embedding_id_lookup.py — partial: Diff hunk, plus 179-221 (reads fixture, _assert_primary_key_reads) and 525-547 (the partition repair primary-key test).
- addons/intelligence/tests/test_vec_partition_repair.py — partial: Diff hunk only.
- addons/intelligence/tests/text_drive_db.py — full: New file, read in full from the diff.
- addons/intelligence/tests/vec_partition_db.py — partial: Diff hunk only (add_many's drive branch).
- addons/intelligence/tests/vec_text_slots.py — partial: Diff hunks of pad_to_dead only.

## Unspecified behavior, recorded

- claude-read: The repair no longer moves a NULL-drive row out of a stale stored partition into its derived one, on vec_text or vec_clip; it keeps the stale partition and only adds the drive.
  - F1 × I2 = 2, claude-read: Triggered only when an older build wrote a row that later went stale through a file-type sync (for example a .loft promoted to video). That row's text then stays in or out of the text channel as before the restart. Revised 022 I9 and 212 I9 disagree on whether this is wanted.
  - F1 × I3 = 3, claude-verify: A NULL-drive row with a stale stored partition is rare: it needs an older build's write or an earlier partial migration. When it happens, the repair gives the row its drive but leaves it in the stale partition, so it may stay out of, or wrongly appear in, the type-filtered text KNN until it is rewritten.
- claude-read: The text drive rebuild wrapper sets and restores PRAGMA cache_size and runs a TRUNCATE WAL checkpoint at every start, even in the keyed state, and a busy checkpoint logs a warning labelled 'vec partition migration'.
  - F10 × I1 = 10, claude-read: Runs at every addon start. The only visible effect is a possibly misleading log label when another reader holds the WAL.
  - F8 × I1 = 8, claude-verify: Every addon start sets and restores cache_size and runs a TRUNCATE checkpoint even when vec_text is already keyed. This is harmless and costs a few milliseconds. The only visible effect is the rare busy-checkpoint warning, which carries the 'vec partition migration' label.
- claude-read: handle_files_moved silently skips a text embedding that has no vec_text row, and also re-inserts a stored NULL-type row with a NULL type.
  - F1 × I1 = 1, claude-read: Needs an embeddings row without a vector, or a NULL-type row written by an older build. Nothing visible changes, and the next start's repair types the NULL row.
  - F1 × I2 = 2, claude-verify: Skipping an embedding that has no vec_text row matches rekey_vector returning False, so it is harmless. Re-inserting a NULL-type row with a NULL type needs an older build's write that has not been repaired yet before a move, and the next start's repair fixes it, so the user sees at most a temporary absence from typed KNN.

## Findings

A: 0
B: 4
C: 0

### claude-read:G1 — bucket B, LOW, open

Claim: The fix makes repair_unkeyed_rows keep the stored partition of a NULL-drive row, while revised SPEC-ADDON-022 I9 still says such a row is re-inserted 'in that row's derived partition'. The two declared invariants (212 I9 and revised 022 I9) disagree, and the 022 I9 prose could lead a reader to revert the fix.
Impact: No user-visible defect today. A future maintainer following revised 022 I9 could reintroduce r1's F5, and a NULL-drive row whose stored partition is stale (for example, an older build wrote text_content for a .loft that was later promoted to video) is no longer healed by the repair.
Evidence: app/vec_partition.py:1245-1249 now calls rekey_vector(conn, table, id, _stored_partition(conn, table, id) or derived_partition(*found)). _stored_partition is at :1183-1188. SPEC-ADDON-212 I9 says the repair 'keeps each such row's ... partition value'. Revised SPEC-ADDON-022 I9 says 'A NULL row with an embeddings row is re-inserted ... in that row's derived partition'.
Repro: not_reproduced. By reading, the second case of tests/test_spec_addon_212_writers.py:340-353 (stored text_content, file VIDEO, derived frame_text) asserts the row stays in text_content, which contradicts the 'derived partition' wording of revised 022 I9 if that wording is read as covering NULL-drive rows.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> In revised SPEC-ADDON-022 I9, delete 'in that row's derived partition' for rows selected only for a NULL drive, or restrict that clause to rows with a NULL partition value.

</details>

### claude-read:G3 — bucket B, LOW, open

Claim: (Carried from r1 F6, unchanged at HEAD.) No test can detect a missing WAL checkpoint in rebuild_text_drive_partition, because later startup steps truncate the WAL before the I7b assertions run.
Impact: No direct user impact. A regression that drops the text rebuild's checkpoint would pass the suite.
Evidence: app/vec_partition.py:828 is the text rebuild's checkpoint in finally. database.py:176-179 runs the clip drive rebuild, the frame chunk rebuild and the frame move afterwards, and these checkpoint too. tests/test_spec_addon_212_rebuild.py asserts wal_bytes()==0 only after start(), meaning after the whole of init_search_db.
Repro: Mutation in thought: delete `_checkpoint(dbapi)` at vec_partition.py:828. The I7b test and the mid-rebuild error test still pass.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Call vec_partition.rebuild_text_drive_partition directly in the I7b test and assert wal_bytes()==0 right after it.

</details>

### claude-read:G4 — bucket B, LOW, open

Claim: (Carried from r1 F2, unchanged at HEAD.) The SPEC-ADDON-026 coarse-retrieval depth test changed its crowd from another drive's rows to inactive rows of the request drive, so it no longer covers another drive filling over_fetch in the keyed state.
Impact: No user impact. The other-drive crowd case is now covered only by the new 212 tests (keyed and unkeyed).
Evidence: tests/test_search_knn_partition.py:568-569 diff: drive=OTHER became drive=HOME, active=False.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:G2 — bucket B, INFO, open

Claim: The stored-partition branch sits in the loop over VEC_TABLES, so it also changes how the repair keys NULL-drive vec_clip rows. Before, it re-inserted them under embeddings.embedding_type; now it keeps their stored type. No test pins either behaviour for a vec_clip row whose stored type differs from its embedding type.
Impact: Practically none. A vec_clip row with a stale stored type and a NULL drive would no longer be moved to its embedding's type. _migrate_image_clip_to_clip_thumbnail runs earlier in the same start and rekeys through rekey_vector with the drive subquery, so such a row is very unlikely to exist.
Evidence: app/vec_partition.py:1202-1250. The table loop covers vec_clip, vec_clip_change and vec_text (VEC_TABLES at :30), and the `or` fallback applies to all three. tests/test_spec_addon_204_writers.py:198-244 seeds NULL-drive clip rows only with matching stored types. database.py:172 runs the image_clip migration before the repair, which runs later in main.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Either limit the stored-partition branch to vec_text, or name vec_clip in the touch points and add a vec_clip case to the 204 repair test.

</details>

## Not verified

- claude-read: No test or command was run. All behaviour was judged by reading.
- claude-read: Not verified: that sqlite-vec 0.1.6 applies `k` per (embedding_type IN ..., drive) partition combination as the split-state KNN assumes.
- claude-read: Not verified: whether any reachable path leaves a vec_clip row with a stale stored type and a NULL drive (G2 is judged by reading the startup order only).
- claude-read: Unchanged test files were read only as the diff hunks in the prompt, not opened in full. docs/process documents were not read; only grep hits in .claude/rules were read.
- claude-verify: Did not run any test. I could not execute commands.
- claude-verify: Did not read the git diff against origin/develop to confirm the pre-change repair expression for G2. I relied on the code at HEAD and the reader's description.
- claude-verify: Did not read the spec files directly. I used the invariant texts quoted in the task.
- claude-verify: Did not check whether the coarse_query fixture is in the keyed state by default.

TOTAL: 4 findings
