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
- addons/intelligence/app/database.py — full: Read every changed hunk with its enclosing function: the imports, init_search_db (lines 118-215, which covers the new call at 173), _migrate_vec_clip_if_needed (452-519) and _create_vec_tables (1725-1745).
- addons/intelligence/app/vec_partition.py — full: Read every changed hunk with its enclosing function: the constants and frame_table_ddl (40-130), and rebuild_clip_frame_chunks, _chunk_clip_frames and _copy_frames_into_chunked (877-987). For comparison I also read _checkpoint, the other startup rebuilds and move_clip_frames (505-875).

Test files:
- addons/intelligence/tests/clip_frame_db.py — partial: Read lines 120-180, which hold the changed ensure_frame_table, plus frame_rows and frame_dim. The import hunk was seen in the diff.
- addons/intelligence/tests/frame_chunk_db.py — full: New file, read in full (147 lines).
- addons/intelligence/tests/test_spec_addon_207_writers.py — partial: Read lines 495-540, which hold the changed test_spec_addon_207_item_14 function. The import hunk was seen in the diff.
- addons/intelligence/tests/test_spec_addon_209_chunk_rebuild.py — full: New file, read in full (579 lines).

## Unspecified behavior, recorded

- claude-read: A frame table whose CREATE statement has no int8[N] column makes the rebuild raise RuntimeError, which is logged as 'failed; retrying at next start' at every start.
  - F0 × I2 = 0, claude-read: Only a hand-edited schema triggers it, and the user sees one ERROR line per start while scene search keeps working on the existing table.
  - F0 × I3 = 0, claude-verify: Only a frame table with a hand-edited or foreign CREATE statement that has no int8[N] column triggers it, and the user then sees a 'failed; retrying at next start' error at every start while the table stays usable.
- claude-read: PRAGMA cache_size is read before the inner try (vec_partition.py:896), so an exception from that read would escape the rebuild and abort init_search_db instead of being logged and skipped.
  - F0 × I5 = 0, claude-read: Reading a PRAGMA on a freshly opened connection does not fail in ordinary use. The other startup rebuilds share the same pattern.
  - F0 × I5 = 0, claude-verify: Reading PRAGMA cache_size on a freshly opened sqlite connection does not fail in ordinary use; only a broken connection would make it fail, and then startup would abort.

## Findings

A: 0
B: 1
C: 0

### claude-read:CR-1 — bucket B, LOW, open

Claim: No test can fail if the rebuild's own WAL checkpoint (vec_partition.py:904) is removed, because every SPEC-ADDON-209 test measures the -wal size only after a whole init_search_db, and move_clip_frames runs right after the rebuild and truncates the WAL in its own finally (vec_partition.py:717).
Impact: No user-visible effect today, because the frame move checkpoints right afterwards in the same startup. If the call order or the move's checkpoint later changes, I7's WAL clause could regress and the suite would still pass.
Evidence: vec_partition.py:904 calls _checkpoint(dbapi) in the rebuild's finally. database.py:173-174 runs the rebuild and then _vec_clip_frame_move, whose finally calls _checkpoint (vec_partition.py:717). Every test that asserts wal_bytes() == 0 (test_spec_addon_209_chunk_rebuild.py:191, 346, 391, 420, 448) asserts it after start(), which is init_search_db (tests/vec_partition_db.py:278-280). No test calls rebuild_clip_frame_chunks on its own.
Repro: not_reproduced. This is a mental mutation: delete line 904 and the move's checkpoint still truncates the WAL before wal_bytes() is read, so the mutant is expected to survive.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Add one test that calls vec_partition.rebuild_clip_frame_chunks(engine, path) directly on the no-op, refusal and failure paths, and asserts wal_bytes() == 0 when it returns.

</details>

## Not verified

- claude-read: I did not run any test or mutation, since I have only read tools. Every surviving or killed mutant above was reasoned about, not executed.
- claude-read: I did not check that sqlite-vec v0.1.6 accepts chunk_size=128 next to a partition key and an auxiliary column, or that SELECT vector on an int8 column returns the raw bytes that vec_int8() accepts back. The R-5 decisions record reports both on real data.
- claude-read: I did not verify the production bounds of spec item 10: scene-segments at least 0.8 s faster, the rebuild within 20 minutes, and identical outputs across 3 drives.
- claude-read: I did not check whether SQLAlchemy's pool for this engine reuses the raw connection after raw.close(), which decides whether the cache_size restore matters.
- claude-read: I read the repository conventions only through docs/process/review.md. CLAUDE.md, .claude/rules/*.md and the other docs/process files were not opened.
- claude-verify: I did not run the test suite or any mutant, so CR-1 is confirmed by reading the code only.
- claude-verify: I did not check whether init_search_db steps after the frame move (the transcript migrations) leave WAL content on some databases.
- claude-verify: I did not review the correctness of _FRAME_CHUNK_RE / _INT8_DIM_RE or of frame_table_ddl.

TOTAL: 1 findings
