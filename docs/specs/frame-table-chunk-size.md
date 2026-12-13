# Scene-frame table with 128-row chunks

SPEC-ID: SPEC-ADDON-209

Approval: sha256:e1d0ae74e90d7cb0f858c00af792b7930d5a69e5f7cd019a9545d6709ec1c146 Yuichi Senga 2026-12-13

## Summary

Scene search (`/search/scene-segments`, and `/search/by-image`'s scene leg) runs a frame
KNN at `k = 4096` on the drive's partition of `vec_clip_frame`. sqlite-vec v0.1.6 picks
the top `k` of each chunk at a cost that grows with `min(k, chunk_size)`, and the table
uses the default chunk size of 1024 rows. On a copy of production's videos drive (1.04 M
frames, warm), the KNN takes 2.33 s at `k = 4096` and 0.82 s at `k = 50`.

The same rows in a table created with `chunk_size=128` take 1.10 s at `k = 4096` and
0.84 s at `k = 50`. For 10 of 10 queries they return the same set of rows, and the table
size is unchanged (2.84 GB in both).

This change declares the frame table with `chunk_size=128` and rebuilds an existing frame
table once at startup, with the same ids, drives and vector bytes. Nothing else changes.
It is for the owner of a small machine: scene search on a large drive spends about
1.2 s less CPU per query, and nothing is added to memory or disk.

## Definitions

- **Frame table**: `vec_clip_frame`, as SPEC-ADDON-207 defines it: `embedding_id TEXT PRIMARY KEY, drive TEXT PARTITION KEY, vector int8[D] distance_metric=l2, +vector16 BLOB`.
- **Chunked**: the frame table's `CREATE` statement in `sqlite_master` declares exactly `chunk_size=128`. A table with no `chunk_size`, or any other value, is *unchunked*.
- **The rebuild**: the one-time startup step of item 1 that turns an unchunked frame table into a chunked one.

## Required items

### 1. Normal flow

1. `frame_table_ddl` declares `chunk_size=128` in addition to today's columns. The frame
   table is created in one place, `_create_vec_tables` (`IF NOT EXISTS`), at every start.
   The CLIP-dimension migration only drops it, and `_create_vec_tables` then creates it
   again. So a frame table created by this build is chunked.
2. At startup, `init_search_db` calls the rebuild after `_create_vec_tables` and the
   drive rebuild (`rebuild_clip_drive_partition`), and **before** the frame move of
   SPEC-ADDON-207 (`move_clip_frames`). A database the move has not reached yet holds an
   empty frame table, so the rebuild only recreates it, and the move then fills the
   chunked table: no row is copied twice.
3. The public entry point, like the other startup rebuilds, takes a raw connection in
   autocommit mode. It sets `PRAGMA cache_size = _SPLIT_CACHE_KIB` and restores the
   previous value in a `finally`. It catches every exception, logging
   `clip frame chunk rebuild failed; retrying at next start` with the traceback, so
   startup continues. It runs `PRAGMA wal_checkpoint(TRUNCATE)` in its outer `finally` on
   every return path.
4. If the frame table is missing or already chunked, the rebuild returns without changing
   any table and without logging.
5. Otherwise `D` is read from the frame table's own `CREATE` statement (`int8[D]`, as
   `_INT8_DIM_RE` reads it), and the rows are counted. With 0 rows, it drops the frame
   table and creates it chunked at `D` in one `BEGIN IMMEDIATE` transaction, and logs
   nothing.
6. With rows, it checks free disk. The estimate is `rows × 3 × D` bytes (int8 vector plus
   float16 copy). The requirement is `_FREE_SPACE_FACTOR × estimate`. If the free disk on
   the database's file system is below that, it logs
   `clip frame chunk rebuild: not enough free disk: free=%d required=%d` at ERROR and
   returns.
7. It logs `clip frame chunk rebuild: start rows=%d estimated_bytes=%d`. In one
   `BEGIN IMMEDIATE` transaction it then runs these statements, in order. Each copy is a
   single `INSERT … SELECT` statement.
   1. Create a plain staging table `vec_clip_frame_rechunk(embedding_id TEXT PRIMARY KEY, drive TEXT, vector BLOB NOT NULL, vector16 BLOB)`.
   2. `INSERT INTO vec_clip_frame_rechunk SELECT embedding_id, drive, vector, vector16 FROM vec_clip_frame`.
   3. Drop the frame table and create it chunked at `D`.
   4. `INSERT INTO vec_clip_frame(embedding_id, drive, vector, vector16) SELECT embedding_id, drive, vec_int8(vector), vector16 FROM vec_clip_frame_rechunk`.
   5. Drop the staging table.

   `ALTER TABLE RENAME` is not used, because it leaves a vec0 table's shadow tables
   under the old name.
8. It commits and logs `clip frame chunk rebuild: done rows=%d elapsed=%.1fs`.
9. With `INTELLIGENCE_SEARCH_DB_PATH` set (read-only tools), the rebuild returns before
   opening a connection.

No reader or writer changes. The KNN SQL, reads by id, rekey, the NULL-drive repair and
the deletes all work on either form of the table.

### 2. Failure cases

- **Any statement raises** (the count, `BEGIN IMMEDIATE` after the busy timeout, a copy,
  the 0-row recreate, `shutil.disk_usage`). An open transaction is rolled back, the
  failure is logged as item 1.3 says, the WAL is checkpointed, and startup continues.
  The frame table is row for row as it was, unchunked, with no staging table. Scene
  search works on it. The rebuild runs again at the next start.
- **Not enough free disk.** Nothing is written. The rebuild is retried at every start.
- **The process is killed mid-rebuild.** Nothing is logged by that run. The next open
  rolls the uncommitted transaction back from the WAL, so the next start finds the table
  unchunked and runs the rebuild again.

### 3. States

The frame table is *missing*, *unchunked* or *chunked*. The transitions are:

- **This build's rebuild:** *unchunked* (empty or not) → *chunked*. A failed or refused
  rebuild leaves it *unchunked*.
- **This build's `_create_vec_tables`:** *missing* → *chunked*, empty.
- **This build's CLIP-dimension migration:** any state → *missing*, then `_create_vec_tables`
  makes it *chunked*, empty, at the configured `D`.
- **An older build:** it keeps a *chunked* table as it is, and its writes and deletes keep
  it *chunked*. Its CLIP-dimension migration drops the table, and its
  `_create_vec_tables` creates it *unchunked* and empty. It also creates a *missing*
  table *unchunked*. The next start of this build finds that table *unchunked* and
  rebuilds it, with whatever rows the older build wrote.

Not allowed:

- this build turning a *chunked* table *unchunked*;
- the rebuild creating a *missing* table (only `_create_vec_tables` creates it);
- the rebuild changing `D`, an id, a drive or a vector.

No marker is kept. The `CREATE` statement in `sqlite_master` is the state, and every
path that changes it, older builds included, leaves a statement that says which form it
is.

### 4. Data read and written

- `vec_clip_frame`: rewritten once by the rebuild, with the same rows. Created chunked by
  this build.
- `vec_clip_frame_rechunk`: exists only inside the rebuild's transaction.
- No other table, no `index_meta` key, and no file outside the database is written. The
  chunked state is read from `sqlite_master`.

### 5. External services

None.

### 6. Authorization

Unchanged. The rebuild runs at startup, inside the addon, with no request.

### 7. Effect on existing features

- Every frame KNN (scene-segments, `/search` with Scene search on, by-image's scene leg,
  tag kNN, `_find_similar_by_embedding`) returns the same rows with the same distances,
  for distinct distances. The rebuild inserts the rows in a new order, so when several
  rows tie on int8 distance at the `k`-th place, which of them make the cut may differ,
  and the order among tied rows may differ. Every caller re-sorts by
  `(-score, embedding_id)`.
- Reads by id (`read_frame_vectors`, rekey) return the same bytes.
- Writers and deleters (the CLIP worker, `.loft` stages, change-frame promotion, purge,
  `_remove_clip_embeddings`, `handle_files_moved`, `cleanup_orphaned_embeddings`) work
  unchanged on the chunked table.
- An older addon build started on a chunked database works on it unchanged.
  `_create_vec_tables` uses `IF NOT EXISTS`, the CLIP-dimension check reads `int8[D]`
  from the same statement, and its KNN and writes work on any chunk size.
- Startup takes longer once, while the rebuild runs. It stays inside `init_search_db`,
  before the startup tasks (`cleanup_orphaned_embeddings`, the NULL repair, the
  change-frame move) begin.
- Scripts and evals that call `init_search_db()` against the live database would run the
  rebuild too, as they already do the other rebuilds.

### 8. Error behavior

The operator sees only log lines: `start`, `done`, `not enough free disk` (ERROR), and
`failed; retrying at next start` (ERROR with traceback). A viewer sees nothing different
except shorter scene-search times. During the rebuild the addon is still starting, as
during SPEC-ADDON-207's move.

### 9. User-visible behavior

Scene results are unchanged, apart from ties at the cut as item 7 says. Scene search is
faster on large drives. The first start of this build takes longer while the rebuild
runs.

### 10. Non-functional

- Disk: the rebuild needs `_FREE_SPACE_FACTOR × rows × 3 × D` bytes free on the file
  system. Only file-system free space counts, not free pages inside the database. On
  production that is 4 × 2.04 M × 3 × 768 ≈ 19 GB, against 69 GB free (2026-12-13).
  After the rebuild, the table is the same size.
- Time on production: the rebuild of the 2.04 M frame rows finishes within 20 minutes,
  read from the `done … elapsed` line of the production run.
- Measured on production before merge, with the current build first (done, 2026-12-13)
  and this build after its rebuild. Each run uses the same 8 never-embedded queries on
  each of videos, main and private. Each query gets one warm-up scene-segments call, then
  a timed scene-segments call and a timed `/search` call (limit 1000, Scene search on).
  The scripts are kept out of the repo. The bounds:
  - Scene-segments on videos is at least 0.8 s faster, as the median over its queries.
  - On each drive, the median `/search` is no more than 0.1 s slower.
  - For every query, the scene segments and the `/search` results are identical. A
    difference is accepted only when it traces to rows tied on int8 distance at the
    4096th place.
  - The rebuild time is within 20 minutes.
  - If any bound is missed, the change does not merge, the numbers go to the owner, and
    production goes back to the current addon build. The table stays chunked, which the
    current build reads unchanged (I6).

## Touch points

- `addons/intelligence/app/vec_partition.py` (`frame_table_ddl`, the rebuild beside
  `move_clip_frames`)
- `addons/intelligence/app/database.py` (`init_search_db` calls the rebuild before the
  frame move; `_create_vec_tables` creates through `frame_table_ddl`; the CLIP-dimension
  migration drops the table, unchanged)
- `vec_clip_frame` (rewritten once)
- `addons/intelligence/tests/`. The fixtures that write the frame table's DDL by hand,
  `tests/clip_frame_db.py` (`ensure_frame_table`) and `tests/test_spec_addon_207_writers.py`,
  switch to `frame_table_ddl`, so existing tests run on the chunked form. A test of an
  older build's table writes the unchunked DDL explicitly.
- `docs/addons/intelligence.md` (the operator note on startup rebuilds: one more one-time
  step, its disk need and its log lines)

## Invariants

I1. After the rebuild commits, the frame table is chunked, and it holds exactly the same embedding ids as before. Each id keeps its drive (NULL included), its int8 vector bytes and its `vector16` bytes.
I2. A rebuild that fails, or is refused for free disk, leaves the frame table row for row as it was, unchunked, with no `vec_clip_frame_rechunk` table. The addon still finishes starting, and the rebuild runs again at the next start.
I3. A start whose frame table is already chunked, or missing, changes no table in the rebuild and logs no rebuild line. An empty unchunked table ends chunked at the same `D`, and no rebuild line is logged. With `INTELLIGENCE_SEARCH_DB_PATH` set, the rebuild changes nothing.
I4. A frame table created by this build's `_create_vec_tables` is chunked. After a CLIP-dimension migration, the frame table is chunked, empty and declared at the configured `D`, and the first frame write succeeds.
I5. For the same rows, every frame KNN returns the same `(embedding_id, distance)` pairs on the chunked table as on the unchunked one, except which of the rows tied on distance at the `k`-th place make the cut. Every frame reader returns the same bytes by id.
I6. An older addon build started on a chunked database finishes starting, deletes no frame row, and leaves the table chunked. A later start of this build then copies no row and logs no rebuild line.
I7. On every return path of the rebuild, including no-ops, refusals and failures, the `-wal` file is 0 bytes when it returns, provided no other connection holds a read transaction. The rebuild writes no table other than the frame table and its staging table, and no `index_meta` key.
I8. On a database the frame move has not reached, the first start of this build copies each frame row once: the rebuild recreates the empty frame table chunked, and the move fills it.

## Revises

SPEC-ADDON-204 I8. The drive rebuild writes no table other than `vec_clip`. When it returns, the `-wal` file is 0 bytes, provided no other connection holds a read transaction. A start in the keyed state copies no row in the drive rebuild and logs no `clip drive rebuild` line; the frame move of SPEC-ADDON-207 may then copy `vec_clip`'s thumbnails once, and the chunk rebuild of SPEC-ADDON-209 may copy the frame table once.
SPEC-ADDON-207 I2. A move that is skipped for free disk, that fails, or that meets an unkeyed `vec_clip` leaves `vec_clip`, `embeddings`, `index_meta` and the frame table row for row as they were. The addon still finishes starting, and the move runs again at the next start. With `INTELLIGENCE_SEARCH_DB_PATH` set, the move writes nothing. A start with no frame row homed in `vec_clip` copies no row in the move and logs no `clip frame move` line, and leaves `clip_frames_moved = 1`, so the next frame write lands in the frame table; the chunk rebuild of SPEC-ADDON-209 is a separate step with its own lines. Every later start of this build finishes starting. When the move returns, the `-wal` file is 0 bytes, provided no other connection holds a read transaction.

## Checked, no action

- **Smaller chunks (64, 32).** At 64 rows, `k = 4096` took 1.06 s, but `k = 50` rose to
  0.92 s. At 32 rows, both took over 1.1 s. 128 is the lowest point for the two KNNs
  that search uses.
- **The same change for `vec_clip` (thumbnails) and `vec_text`.** Their search KNNs run at
  `k = rrf_candidates` (50), where chunk size made no difference. `/search/images` and
  similar files ask for more, but they were not measured. They can follow if measured.
- **Computing the KNN in numpy** (0.1 s). It needs a second copy of the vectors, which
  the 256 GB SSD cannot spare, or it needs to read sqlite-vec's internal shadow tables,
  which a sqlite-vec upgrade can break.
- **Sharing one KNN between `/search` and scene-segments** (SPEC-ADDON-208, whose PR was
  closed). It made `/search` alone up to 2.4 s slower, because it ran it at `k = 4096`.
- **Thinning frames.** Dropped by the owner earlier.
- **VACUUM of the 8.5 GB of free pages in production's `search.db`.** This is separate.
  The rebuild reuses free pages rather than growing the file.
- **A marker in `index_meta`.** The `CREATE` statement already says which form the table
  is, whichever build made it (item 3).
