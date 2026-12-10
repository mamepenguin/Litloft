# Scene frames searched within their drive

SPEC-ID: SPEC-ADDON-204

Approval: sha256:2af65d7c1be121aadbafc55dfcfd93090d783c2c8ab7db1c710da7ea9335eba4 Yuichi Senga 2026-12-09

## Summary

Scene search is slow on production, and it misses results on the smaller drives. The
scene candidates (`GET /search/scene-segments`) take 16–25 s, and the scene-frame KNN alone
takes 11–17 s. `vec_clip` holds 2.03 M scene-frame rows (`clip`, 768 dimensions, 6.2 GB).
Two searches, the scene-segment search and `/search` with `include_scene_clip=true`, rank
the nearest scene frames of **every** drive and only then keep the request drive's. Each
query therefore reads all 6.2 GB, which does not stay in an 8 GB VM's page cache, and the
4,096-row cap is filled by the large drives first.

A benchmark on 2026-12-08 copied production's clip vectors (videos 1.04 M, main 539 k,
private 446 k, photos 845 rows) and ran 30 text queries per drive in a container limited
to 5 GB of memory. Results were compared with each drive's exact `required_seeds` nearest
frames.

| Search | Frames recalled | Top-30 files equal | Warm / cold |
|---|---|---|---|
| today (all drives' 4,096 nearest, then the drive's) | videos 0.58, main 0.32, private 0.09, photos 0.11 | photos 0.27, private 0.76, others 1.0 | 4.7–5.4 s / 15 s |
| the drive's own frames only (a `drive` partition key) | 1.0 | 1.0 | videos 2.4 s, main 1.2 s, private 1.0 s, photos 0.00 s / 4–8 s |
| int8, binary, vec1 IVF-PQ / IVF-flat | 0.05–0.93 | 0.26–1.0 | no gain, or recall lost |

Approximate indexes do not help here. A text query and an image vector score only about
0.3 cosine, so the approximation loses their order.

This change adds the file's drive to `vec_clip` as a second sqlite-vec partition key. With
it, the two scene KNNs read only the request drive's frames and return that drive's exact
nearest ones. It is for the owner, whose scene search slowed as the frames of YouTube
references piled up, and whose smaller drives silently lost scene results.

## Definitions

- **Frame row**: a `vec_clip` row (`clip` or `clip_thumbnail`).
- **Row drive**: the `drive` partition value of a frame row.
- **File drive**: `indexed_files.drive` of the file of the row's `embeddings` row. A row
  has no file drive when either of those rows is missing.
- **Keyed** state: `vec_clip`'s schema declares `drive TEXT PARTITION KEY`. **Unkeyed**
  state: it does not. Every writer and both scene KNNs read the state from `vec_clip`'s
  schema in `sqlite_master` when they run, as `is_frame_text_split` does. This includes the
  writers that run inside `init_search_db`, before and after the rebuild, so a process
  never acts on a state the table is no longer in.
- **Column order**: `embedding_id`, `embedding_type`, `drive`, `vector`.

## Required items

### 1. Normal flow

Search:

1. In the keyed state, scene-segment search (`scene_segments._seeds`, used by
   `GET /search/scene-segments` and the image query's scenes) runs its KNN on
   `embedding_type = 'clip' AND drive = :drive` with the same `k` (4,096). It then keeps
   the rows that pass `_eligible(drive)`, as today. The formulas for `partial` are
   unchanged. Without a floor it is `fetched >= 4096 and len(seeds) < required`, now true
   when the drive's own ineligible rows (frames of missing or trashed files, or frames
   with no time) among its 4,096 nearest number more than `4096 − required`. With a floor
   (the image query) it is true when the 4,096th row still scores at or above the floor,
   meaning the drive may have more frames above the floor than were read.
2. In the keyed state, `/search` with `include_scene_clip=true` and a drive
   (`_vector_search_clip` without `file_id_constraint`) runs its KNN on
   `embedding_type IN ('clip', 'clip_thumbnail') AND drive = :drive` with `k = limit`.
   sqlite-vec applies `k` per partition, so this returns up to `limit` rows of each type.
   The two lists are merged by distance and cut to `limit`, giving the drive's `limit`
   nearest frame rows of either type. The type filter, thresholds and margin after it are
   unchanged. `search()` still keeps only the request drive's active files. This
   reaches every caller of `search()` with scenes on: the search page, the drive-wide Ask
   with scenes, and the MCP `semantic_search` and `ask` tools.
3. In the unkeyed state, both run today's KNN.
4. Every other `vec_clip` reader is unchanged:
   - the thumbnail-only path (`_drive_thumbnail_neighbours`);
   - the scoped path with `file_id_constraint`;
   - the type-constrained all-drive KNNs of similar files (`_find_similar_by_embedding`)
     and tag kNN (`tag_knn._query_nearest_file_ids`);
   - the reads by id (`read_vectors`, concept tagging, pickup, visual selection);
   - `/search/images`.

Writing:

5. In the keyed state, every write of a frame row stores its file drive as the row drive.
   The writers are:
   - the CLIP worker (`_store_clip_embedding`);
   - the change-frame promotion (`change_frames._move_file`);
   - `rekey_vector`, including `_migrate_image_clip_to_clip_thumbnail`;
   - the NULL repair;
   - the unpartitioned-to-partitioned migration (`vec_partition._rebuild`).

   The INSERT reads the row drive from `indexed_files` itself, so no caller passes it. A
   row with no file drive gets a NULL row drive. In the unkeyed state the same writers use
   today's INSERT, without the column.
6. In the keyed state, when `handle_files_moved` changes a file's `indexed_files.drive`, it
   moves every frame row of that file to the new row drive, in the same transaction and with
   the vector bytes and type unchanged. A file holds at most `max_frames` (500 by default)
   `clip` rows and one `clip_thumbnail`, so a move rewrites at most about 501 rows per
   file. This covers both a move to another drive and reconciliation repairing a missed
   move.
7. In the keyed state, the NULL repair at startup (`repair_unkeyed_rows`) also re-inserts
   each frame row with a NULL row drive whose file drive exists, in that drive. It leaves a
   NULL-drive row with no file drive as it is. It finds the NULL-type rows and the
   NULL-drive rows of `vec_clip` in one scan, and it logs its one INFO line, as SPEC-ADDON-022
   I8 states, with `rekeyed` counting both kinds of rows.

Drive rebuild (once, at startup, in `init_search_db`):

8. Order: after `rebuild_frame_text_split`; before `repair_unkeyed_rows` and
   `cleanup_orphaned_embeddings` in `main.py`.
9. Skipped in the keyed state, and when `INTELLIGENCE_SEARCH_DB_PATH` is set.
10. Otherwise it first checks free disk, by the `_FREE_SPACE_FACTOR` rule over `vec_clip`'s
    vector bytes. Then, in one transaction, it:
    - copies `vec_clip` through a plain staging table;
    - drops `vec_clip` and recreates it with the `drive` key;
    - copies every row back, with the type taken from its `embeddings` row (as `_rebuild`
      does) and its file drive.

    It uses the frame-text split's page cache setting, and after commit it checkpoints the
    WAL with `TRUNCATE`. An empty `vec_clip` is recreated with the key.
11. A fresh database, a CLIP-dimension migration and the unpartitioned-to-partitioned
    migration create `vec_clip` with the `drive` key directly.

### 2. Failure cases

- **Not enough free disk.** Nothing is written, and an ERROR logs the free and required
  bytes. The rebuild returns without raising, the addon starts in the unkeyed state, and
  the next start tries again.
- **Error during the rebuild.** The rebuild rolls back, checkpoints the WAL and logs an
  ERROR with the exception. It does not raise, the state stays unkeyed, and the next start
  tries again.
- **Process killed before commit.** SQLite rolls back on the next open, and the next start
  tries again.
- **A frame row whose `embeddings` row is missing.** The copy drops it and counts it as an
  orphan in the end log.
- **A frame row with an `embeddings` row but no `indexed_files` row.** It is copied with a
  NULL row drive and kept. No keyed KNN reads it, and the repair skips it. Since it has no
  file, no search could show it anyway.
- **The move rekey fails.** The move's transaction rolls back as a whole, as any failure
  there does today, and reconciliation retries the drift later.
- **A drive with no frame rows.** Its KNN returns nothing, and the endpoint answers an empty
  list, as today.

### 3. States

| State | Schema | Scene KNNs | Writers |
|---|---|---|---|
| Unkeyed | `vec_clip` without the `drive` key | today's all-drive KNNs | today's INSERT |
| Keyed | with the `drive` key | per-drive KNNs | INSERT with the file drive |
| Keyed with NULL rows | some rows with a file drive have a NULL row drive | per-drive KNNs; those rows are not found until the repair | INSERT with the file drive |
| Keyed with stale rows | some rows' row drive differs from their file drive | per-drive KNNs; the moved file is not found on its new drive | INSERT with the file drive |

Rows with no file drive have a NULL row drive in every keyed state. They are not "NULL
rows" in this table's sense, because no search could show them.

Transitions:

- Unkeyed → Keyed: a committed rebuild, or a creation by item 11.
- Keyed → Keyed with NULL rows: only an older addon build writing frame rows.
- Keyed with NULL rows → Keyed: the next start's repair, for rows with a file drive.
- Keyed → Keyed with stale rows: only an older build that handles a cross-drive move.
- Keyed with stale rows → Keyed: a later cross-drive move of that file by this build, or a
  CLIP regenerate of it. A same-drive move does not heal it, and nothing detects it. This
  state is accepted, because it needs a rollback and a cross-drive move during it. The file
  stays hidden on its old drive by the access filter.
- Keyed → Unkeyed: only an older build that recreates `vec_clip` (a CLIP-dimension
  migration in that build). The next start of this build rebuilds again.

Not allowed: this build never moves the table from keyed to unkeyed, and a failed rebuild
never leaves it half keyed.

### 4. Data read and written

- `vec_clip`:
  - rewritten once by the rebuild, with the same ids and vector bytes minus orphans, each
    row with its `embeddings` type and file drive;
  - written by the existing writers;
  - rekeyed per file on a cross-drive move;
  - read per drive by the two scene KNNs.
- `embeddings`, `indexed_files`: read for the type and the file drive. The rebuild does not
  write them.
- `vec_text`, `vec_clip_change`, `index_meta` and every other table: not read or written by
  the rebuild.

### 5. External services

None. The rebuild, the KNNs and the rekey all run inside the intelligence container,
against its own `search.db`.

### 6. Authorization

Unchanged. The drive comes from `X-Lit-Drive`, as validated by the proxy. The partition
narrows what is read, but it is not the access check: both scene KNNs keep the
`indexed_files.drive = request drive AND active` filter on their rows. A stale or NULL row
drive can therefore hide a file, but it can never show another drive's file.

### 7. Effect on existing features

- **Scene search:** this covers the scene candidates (the search page with Scene search
  on), the image query's scenes, and `/search` with `include_scene_clip=true` (the search
  page, the drive-wide Ask with scenes, the MCP `semantic_search` and `ask` tools). These
  read only the request drive's frames, so they are faster. On drives that other drives
  crowded out, they return the drive's nearest frames where they returned few or none
  before, and Ask's retrieved files and citations change with them.
- **Unchanged features:** thumbnail search, `/search/images`, similar files, tag kNN,
  concept tagging, pickup, visual selection, the scene list and frames, and exact search's
  scenes. Their KNNs carry no drive constraint, or they read by id, by the thumbnail
  partition or by tables other than `vec_clip`. Similar files and tag kNN keep their
  all-drive KNN and its crowd-out.
- **Older addon builds against a keyed `vec_clip`:** their KNNs ignore the extra key and
  still see every row. Their inserts leave the row drive NULL, and this build's repair keys
  those rows at its next start.
- **Eval harness:** the rebuild never runs on its snapshot (item 9). A snapshot taken
  after deploy, or one that the partition or dimension migration recreates, is keyed. The
  scene paths then differ between keyed and unkeyed snapshots only where a snapshot holds
  more than one drive's frames.

### 8. Error behavior

The operator sees log lines only:

| Level | When | Content |
|---|---|---|
| `INFO` | the rebuild starts | row count, estimated bytes |
| `INFO` | the rebuild ends | rows copied, orphans dropped, elapsed seconds |
| `ERROR` | the rebuild is skipped for disk, or rolled back | free and required bytes, or the exception |
| `INFO` | the repair changed a row | the existing single repair line; `rekeyed` includes NULL-drive rows |

While the rebuild runs, the intelligence container is not yet healthy. Search, Ask, scene
candidates and index status answer as they do while the addon starts, and the viewer sees
the same message as for any intelligence restart. After that, the viewer sees nothing new.

### 9. User-visible behavior

- Scene candidates and scene results answer in about 1–3 s warm instead of 16–25 s
  (item 10).
- On a drive whose frames other drives used to crowd out (photos and private on
  production), scene candidates and scene results list that drive's best-matching scenes,
  so the list can change and grow. On the largest drive the top results keep their order,
  and candidates below them can change.
- `partial` stays a "some scenes may have been missed" signal, but its cause becomes the
  drive's own frames (item 1). On the large drives it is true when frames of missing or
  trashed files take enough of the 4,096 slots. The image query's `scenes_partial` is true
  when more than 4,096 of the drive's frames may pass its floor.
- After the upgrade, the first start of intelligence takes longer once, while `vec_clip` is
  rebuilt.
- `docs/addons/intelligence.md` covers:
  - the one-time rebuild, its disk need, and that it delays the first start;
  - the new meanings of `partial` and `scenes_partial`.

### 10. Non-functional

- **Latency target.** Checked on production after deploy. Ten queries per drive are sent
  to `GET /search/scene-segments` with `X-Lit-Drive`, inside the container, three times
  each, and the second and third runs count. The target is a median under 3 s on videos,
  and under 2 s on main and private. A miss is reported to the owner with the numbers; it
  does not revert the change.
- **Rebuild size.** The rebuild copies about 6.3 GB of vectors (2.05 M × 768 × 4 bytes). It
  needs `_FREE_SPACE_FACTOR` × that free, about 25 GB; production has 27 GB free.
- **Rebuild duration.** The rebuild blocks intelligence startup once. Its duration is
  measured before deploy on a generated `vec_clip` with production's row count and
  dimension, and stated in the PR. Over 30 minutes measured, the deploy waits for the
  owner's decision.
- **Move cost.** A cross-drive move rewrites up to about 501 frame rows per video inside the
  move's transaction. A row's DELETE and re-INSERT measured 0.32 ms on a 300 k-row 768-dim
  table, so 501 rows take about 0.16 s. A move of 200 long videos holds the write lock about
  32 s, well under the 300 s after which other writers give up.
- **Disk after the rebuild.** `search.db` does not shrink, and it keeps about 8 GB more
  after the rebuild (the 1.3× checkpoint growth recorded at `_FREE_SPACE_FACTOR`). Later
  indexing reuses that space. The docs state it.
- **Column meaning.** `backend-conventions.md` requires a spec to name any column whose
  meaning changes; this change has none. A new partition column is added, and
  `embedding_type` keeps its meaning.
- **Embedding and LLM.** What is embedded, and what is sent to an LLM, do not change.

## Touch points

- `addons/intelligence/app/vec_partition.py`:
  - the `vec_clip` DDL and the keyed state;
  - the insert SQL with the file drive;
  - `_rebuild`, `rekey_vector`, `repair_unkeyed_rows`;
  - the drive rebuild.
- `addons/intelligence/app/database.py`: calling the drive rebuild in `init_search_db`, and the CLIP-dimension migration's DDL
- `addons/intelligence/app/scene_segments.py`: `_seeds`
- `addons/intelligence/app/search.py`: `_vector_search_clip` with `include_scene_clip`
- `addons/intelligence/app/indexer.py`: `handle_files_moved`
- `addons/intelligence/app/workers/clip.py`: `_store_clip_embedding`
- `addons/intelligence/app/workers/change_frames.py`: `_move_file`. Its rows are still
  `clip_change` in `embeddings` when it inserts them, so the drive is looked up by the
  embedding id, not by type.
- The addon test fixtures that insert into `vec_clip` directly. They bind a real drive, so
  a negative test cannot pass by returning nothing:
  - `tests/vec_partition_db.py`, `tests/scene_sections_db.py`;
  - `test_search_scene_segments_endpoint.py`, `test_search_by_image.py`,
    `test_search_images_endpoint.py`, `test_spec_addon_078_youtube_storyboard.py`;
  - `test_z_clip_thumbnail_dispatch.py`, `test_z_auto_tag_drive_scope.py`,
    `test_z_pickup_retrieval.py`.
- `vec_clip` (rewritten)
- `docs/addons/intelligence.md`
- `docs/specs/clip-drive-partition.md`, `docs/specs/INDEX.md`
- `addons/intelligence` gitlink (pointer bump)
- `.claude/rules/design-decisions.md` (read: a drive is a security boundary; the addon DB)
- `.claude/rules/backend-conventions.md` (read: migrations; an older build opens a newer build's database)

## Invariants

I1. In either state, no scene-segment search and no `/search` with `include_scene_clip=true` returns a segment, result or passage of a file whose `indexed_files.drive` is not the request drive or that is not active, whatever the row drive of its frame rows.
I2. In the keyed state, with no NULL or stale row drive on a row that has a file drive, the scene-segment seeds before the threshold are exactly the `_eligible(drive)` rows among the drive's 4,096 nearest `clip` rows. They therefore contain the drive's `required_seeds` nearest eligible frames whenever at most `4096 − required_seeds` ineligible rows lie among those 4,096, however many frames of other drives are nearer.
I3. In the keyed state, every `vec_clip` KNN issued by the scene-segment search, and by `/search` with `include_scene_clip=true` and a drive, carries `drive = :drive`. The latter returns the drive's `limit` nearest `clip` or `clip_thumbnail` rows, merged across both types. In the unkeyed state, both issue today's SQL.
I4. After the rebuild commits, `vec_clip` keeps the same embedding ids with the same vector bytes as before, minus orphans. Each row's type is its `embeddings` row's type, and each row drive is its file drive (NULL when it has none).
I5. In both states, every writer completes, and each frame row it writes keeps its vector bytes and type. The writers are the CLIP worker, the change-frame promotion, the rekey (and so `_migrate_image_clip_to_clip_thumbnail`), the NULL repair, the partition migration and the move. In the keyed state, each row it writes has its file drive at the moment of the write.
I6. After `handle_files_moved` commits a change of a file's drive in the keyed state, every frame row of that file has the new drive as its row drive, with unchanged vector bytes and type. A scene search on the new drive can then return that file, and one on the old drive cannot. A failure inside the move leaves both `indexed_files` and the frame rows as they were.
I7. A rebuild that is skipped for free disk, or that fails, leaves `vec_clip` row for row as it was, and unkeyed. The addon still finishes starting, and the rebuild runs again at the next start. With `INTELLIGENCE_SEARCH_DB_PATH` set, it writes nothing.
I8. The rebuild writes no table other than `vec_clip`. When it returns, the `-wal` file is 0 bytes, provided no other connection holds a read transaction. A start in the keyed state copies no row and logs no rebuild line.
I9. On a keyed `vec_clip`, the previous addon build's INSERT (without the `drive` column) succeeds. Its scene KNNs return the same rows and distances as on an unkeyed table with the same contents.
I10. For the same index contents, these return the same rows and distances in the keyed state as in the unkeyed state:
- the thumbnail-only CLIP path and the scoped CLIP path;
- `_find_similar_by_embedding` and tag kNN;
- `/search/images`;
- every read of `vec_clip` by id.

## Revises

SPEC-ADDON-022 I1. After the migration, every `embeddings` row that had a vec row before it has exactly one vec row in the same table. That row has the same `embedding_id`, byte-identical `vector` bytes, and a partition value equal to `frame_text` for a `text_content` row of a file whose `indexed_files.file_type` is `video` and to the `embeddings` row's type for every other row. In `vec_clip` it also has a `drive` value equal to its file's `indexed_files.drive`, or NULL when the file has no `indexed_files` row. No vec row without an `embeddings` row remains.
SPEC-ADDON-022 I2. If the migration raises or the process dies at any point before it commits, both tables keep their pre-migration schema and every row, and no `*_migrate` table remains. This includes a failure after the old table was dropped. A later start migrates from that state. A start whose tables are already partitioned copies nothing in the partition migration, changes no row and logs no partition-migration line. The separate frame-text split rebuild (SPEC-ADDON-203) may copy `vec_text` once, and the drive rebuild (SPEC-ADDON-204) may copy `vec_clip` once. When only one table is unpartitioned, the other table's rows are unchanged. When the free-space check refuses, nothing is written. After `init_search_db` on a fresh database, or after a dimension or model migration rebuilt a table, both tables are partitioned, `vec_clip` carries the `drive` key, and the partition migration copied nothing.
SPEC-ADDON-022 I3. After any insert path in the touch points writes an embedding, or `_migrate_image_clip_to_clip_thumbnail` rewrites one, its vec row's partition value is `frame_text` for a frame-text row written by the frame-text builder, and the `embeddings` row's `embedding_type` otherwise. On a keyed `vec_clip`, its `drive` value is also its file's `indexed_files.drive` at the moment of the write. This holds for a DB that needs both migrations in one start, and for a rewrite on an already-partitioned table. A rewritten embedding without a vec row still has none.
SPEC-ADDON-022 I7. For the same index contents, every KNN returns the same rows (for distinct distances; the order among rows at exactly equal distance, such as duplicate files, may differ) and distances as on the unpartitioned table, except these:
- `_find_similar_by_embedding`;
- `_vector_search_clip` with Scene search off;
- `_vector_search_clip` with Scene search on, a drive and no `file_id_constraint`, on a keyed `vec_clip`;
- the scene-segment seeds (`scene_segments._seeds`) on a keyed `vec_clip`;
- `coarse_retrieve`;
- the text channel of `search()` (`_vector_search_text` and its use of `_scoped_vector_rows`);
- the two per-file reads of `rag/context.py`.

Every DELETE by `embedding_id` removes the vec row.
SPEC-ADDON-022 I9. After a start of this code whose repair did not raise:
- no vec row has a NULL partition value;
- on a keyed `vec_clip`, no row whose file has an `indexed_files` row has a NULL `drive`.

A repair that raises loses no vector bytes: every NULL row it had not re-inserted is still present, and the next start repairs it. A NULL row with an `embeddings` row is re-inserted with byte-identical vector bytes, in that row's derived partition (`frame_text` for a frame-text row, the row's type otherwise) and, on a keyed `vec_clip`, with its file's drive. A KNN constrained to that partition, and to that drive, can return it.
SPEC-ADDON-025 I2. With Scene search on and no drive, or on an unkeyed `vec_clip`, `_vector_search_clip` takes its candidates from the `rrf_candidates` nearest rows of all of `vec_clip`, whatever their type (rows with a NULL partition included). With Scene search on and a drive on a keyed `vec_clip`, it takes them from the `rrf_candidates` nearest `clip` or `clip_thumbnail` rows whose row drive is the request drive. Rows with a NULL type or a NULL row drive are not candidates. It returns, with their scores, those that are `clip_thumbnail` or `clip` and pass the discard stages. The order of the returned matches is not part of the contract.

## Checked, no action

- **Approximate indexes**, measured: vec1 IVF-PQ/OPQ at codesize 32 and 64, vec1 IVF-flat,
  and binary quantization with rescoring. Text-to-image cosine is about 0.3, so both the
  bucket choice and the compressed distances lose the order. Recall was 0.05–0.4 at
  nprobe ≤ 0.2, and 0.3–0.4 for binary.
- **int8 vectors**, measured. Recall was 0.93, and the search was no faster than float on
  arm64 with sqlite-vec 0.1.6.
- **vec1 in exact flat mode**, measured. Recall was 1.0 at about 1.0–1.4 s, but it always
  scans every drive's rows, since it has no partition keys. It would also replace a
  dependency the addon has used for a year with a 0.8 release. Revisit if one drive alone
  outgrows the page cache.
- **Encoding the drive in `embedding_type`'s partition value** (`clip:videos`). It would
  change what every type-constrained KNN and the NULL repair read; a second key leaves
  them as they are.
- **Keying similar files, tag kNN and `_drive_thumbnail_neighbours` by drive.** They share
  the crowd-out on small drives, but they are not the reported slowness. Similar files and
  the thumbnail path read the 25 k-row thumbnail partition. A later change can key them,
  since the `drive` column will be there.
- **Keying `vec_clip_change`.** It is read only by id.
- **Making the row drive the access check.** It can be stale, or NULL, for a row an older
  build wrote, so the `indexed_files` filter stays the check (I1).
- **Detecting stale row drives at startup.** It would compare 2 M rows with their files at
  every start, to catch a state that needs a rollback and a cross-drive move during it.
- **Batching the move rekey across transactions.** One transaction keeps the move atomic.
  Moving a folder of long videos to another drive holds the write lock for about
  files × 501 row rewrites; the cost per row is measured before deploy.
- **The maintenance scripts that call `init_search_db`** (`backfill_detailed_citations`,
  `reindex_text_content`, the eval entry points and others). After a disk skip, they could
  run the rebuild in a second process. The frame-text split already carries this exposure,
  it needs a prior skip, and these scripts are run by the owner by hand.
- **SPEC-ADDON-041 I6 (`partial`) and I8 (`/search` unchanged by that change).** I6's
  formula is kept and still holds. I8 compares with "before" its own change, so it is read
  relative to that change. SPEC-ADDON-145 I3's `clip`-partition KNN still finds a moved
  vector, because a type-only constraint reads every drive.
- **Freeing disk before the rebuild** (`VACUUM INTO`). Production's 27 GB covers the 25 GB
  need. If it does not by deploy time, the rebuild skips and logs, and the addon keeps
  today's behavior.
