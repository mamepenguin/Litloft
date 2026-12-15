# Text vectors searched within their drive

SPEC-ID: SPEC-ADDON-212

Approval: sha256:387e49b5a12e9a346b8a1455e5f0e41448a963819addcaa01250c90199116591 Yuichi Senga 2026-12-15

## Summary

The text channel of search reads every drive's text vectors, and so does the
document search behind `/search/by-image` and Ask's coarse retrieval. Each one ranks
the nearest rows of **all** drives and keeps the request drive's rows afterwards.
`vec_text` holds 1.06 M rows on production (main 492 k, videos 413 k, private 151 k,
photos 7 k). A search on private reads 1.06 M rows to rank its own 151 k. So a drive's
search gets slower as other drives grow, and a drive's results depend on other drives'
contents. `vec_text` is keyed only by embedding type, the shape SPEC-ADDON-022 chose.

A measurement on 2026-12-15 ran the real text channel against production, today's way
and with each drive's own rows only. Known items were 60 per drive: 40-character spans
cut from the middle of randomly chosen transcript, document and summary chunks. Negatives
were 6 queries per drive with no matching content. The table counts the known items whose
source file was found.

| Drive | In `search()`'s top 10, today → drive's own rows | By the text channel, today → drive's own rows |
|---|---|---|
| videos | 38 → 38 | 32 → 32 |
| main | 44 → 45 (1 lost, 2 gained) | 30 → 32 |
| private | 46 → 47 | 24 → 27 |

The negatives changed in one query out of 18, which had 32 results instead of 25. With
scene-style queries that have no true match, the top 10 differed in about a third of the
queries, because a different set of weak matches survives.

This change adds the file's drive to `vec_text` as a second sqlite-vec partition key, as
SPEC-ADDON-204 did for `vec_clip`. With it, the three drive-scoped text KNNs read only the
request drive's rows. It is for the owner, whose searches on one drive slow down as
other drives grow.

## Definitions

- **Text row**: a `vec_text` row.
- **Row drive**: the `drive` partition value of a text row.
- **File drive**: `indexed_files.drive` of the file of the row's `embeddings` row. A row
  has no file drive when either of those rows is missing.
- **Partition value**: the `embedding_type` partition value of a text row, which
  `derived_partition` gives (`frame_text` for a video's `text_content` row, the
  embedding's type otherwise).
- **Keyed** state: `vec_text`'s schema declares `drive TEXT PARTITION KEY`. **Unkeyed**
  state: it does not. Every writer and every keyed KNN reads the state from `vec_text`'s
  schema in `sqlite_master` when it runs, as `is_clip_drive_keyed` does for `vec_clip`.
- **Column order**: `embedding_id`, `embedding_type`, `drive`, `vector`, as in `vec_clip`.
- **Drive-scoped text KNNs**: the three KNNs of item 1.

## Required items

### 1. Normal flow

Search, in the keyed state:

1. **The text channel of `search()`** (`_vector_search_text`). `search()` passes its
   `drive` to it. When `drive` is set and there is no `file_id_constraint`, the KNN adds
   `drive = :drive` to today's constraints. With the frame-text split marker that is the
   `embedding_type IN (...)` shape with the same `k` (`rrf_candidates`, per partition);
   without the marker it is the `ORDER BY distance LIMIT :limit` shape. The SQL handed to
   `_scoped_vector_rows` for a `file_id_constraint` stays today's, with no `:drive`. The merge, the cut to `limit`, the frame-text
   exclusion, the flat-set checks (gap and CV), `min_score_text` and the margin all run
   as today, on the rows returned. The flat-set checks therefore judge the drive's own
   candidates. This reaches every caller of `search()`: the search page, Ask, and the MCP
   `semantic_search` and `ask` tools. `execute_search_compare` (`/search/compare`)
   passes its `drive` the same way.
2. **Document search** (`_drive_text_neighbours`, used by `search_documents` for
   `/search/by-image`). The KNN adds `drive = :drive` to its `embedding_type =
   'text_content'` constraint. The widening loop stays, because pictures, videos and
   inactive files are still dropped after the read. It now widens only past the drive's
   own dropped rows.
3. **Ask's coarse retrieval** (`coarse_retrieve` without a `file_id_constraint`). The KNN
   adds `drive = :drive` to its `embedding_type = 'metadata'` constraint. `over_fetch`
   and the join filter on `indexed_files.drive` and `active` stay as they are.

4. In the unkeyed state, and when `_vector_search_text` has no drive, each of the three
   runs today's SQL.
5. Every other `vec_text` reader is unchanged:
   - the scoped paths with `file_id_constraint` (`_scoped_vector_rows`);
   - the type-constrained all-drive KNN of similar files (`find_similar`);
   - the two per-file reads of `rag/context.py`. They are all-drive KNNs filtered to one
    file afterwards, so other drives can still crowd them out, as today;
   - pickup retrieval;
   - every read by id (`read_vectors`, citations, exact search, file questions).

Writing:

6. In the keyed state, every write of a text row stores its file drive as the row drive.
   The writers are:
   - the shared embedding store `workers/metadata._store_embedding`, which the
     metadata, text content, OCR, frame OCR, frame-text backfill and follow-up writers
     use;
   - the writers that build their own INSERT: whisper (three sites), refine, vision and
     video visual;
   - `rekey_vector`, the NULL repair and every `_rebuild` of `vec_text`.

   The INSERT reads the row drive from `indexed_files` itself, through the same scalar
   subquery as `vec_clip`'s, so no caller passes it. A row with no file drive gets a NULL
   row drive. In the unkeyed state the same writers use today's INSERT.
7. In the keyed state, when `handle_files_moved` changes a file's `indexed_files.drive`,
   it moves every text row of that file to the new row drive, in the same transaction.
   The vector bytes and the partition value stay as they were, so a frame-text row stays
   in `frame_text`. It finds the rows through `embeddings` (`vector_table = 'vec_text'`)
   and rewrites each by id, keeping the partition value it reads from the stored row (a
   point read by id), never the bare `embedding_type`. A sync that changes the file's
   type in the same move therefore moves no row between partitions.
8. In the keyed state, the NULL repair at startup (`repair_unkeyed_rows`) also re-inserts
   each text row with a NULL row drive whose file drive exists, in that drive and in its
   partition value. It leaves a NULL-drive row with no file drive as it is: it does not
   select it, re-insert it or count it. It finds the
   NULL-type rows and the NULL-drive rows of `vec_text` in one scan, and it logs its one
   INFO line, with `rekeyed` counting both kinds of rows.

Drive rebuild (once, at startup, in `init_search_db`):

9. `_rebuild(conn, "vec_text", dim)` always creates `vec_text` keyed, and copies each row
   with its partition value and its file drive. The partition migration, the frame-text
   split and the compaction all go through it, so none of them can turn a keyed table
   back into an unkeyed one.
10. A new step keys an unkeyed `vec_text`. Order: after `compact_vec_text`, before
    `rebuild_clip_drive_partition`; and so before `repair_unkeyed_rows` and
    `cleanup_orphaned_embeddings` in `main.py`.
11. It is skipped in the keyed state, when `INTELLIGENCE_SEARCH_DB_PATH` is set, and when
    the frame-text split marker is absent. In the last case the split itself keys the
    table when it runs, since it goes through `_rebuild`.
12. Otherwise it first checks free disk, by the `_FREE_SPACE_FACTOR` rule over
    `vec_text`'s vector bytes. Then, in one transaction, it calls `_rebuild`. It uses the
    frame-text split's page cache setting. On every return path after it has opened its
    connection (keyed or no marker, disk refusal, commit, rollback) it checkpoints the WAL
    with `TRUNCATE`, as the chunk rebuild of SPEC-ADDON-209 does. An empty `vec_text` is recreated with the key.
13. A fresh database, a text-model migration (`_migrate_vec_text_if_needed` followed by
    `_create_vec_tables`) and the partition migration create `vec_text` with the `drive`
    key directly.

### 2. Failure cases

- **Not enough free disk.** Nothing is written, and an ERROR logs the free and required
  bytes. The step returns without raising, the addon starts in the unkeyed state, and the
  next start tries again.
- **Error during the rebuild.** It rolls back, checkpoints the WAL and logs an ERROR with
  the exception. It does not raise, the state stays unkeyed, and the next start tries
  again.
- **Process killed before commit.** SQLite rolls back on the next open, and the next
  start tries again.
- **A text row whose `embeddings` row is missing.** The copy drops it and counts it as an
  orphan in the end log, as `_rebuild` does today.
- **A text row with an `embeddings` row but no `indexed_files` row.** It is copied with a
  NULL row drive and kept. No keyed KNN reads it, and the repair skips it. Production has
  16 such rows. Since none has a file, no search could show it anyway.
- **The move rekey fails.** The move's transaction rolls back as a whole, as any failure
  there does today, and reconciliation retries the drift later.
- **A drive with no text rows.** Its KNNs return nothing, and the channel contributes
  nothing, as today.

### 3. States

| State | Schema | Drive-scoped text KNNs | Writers |
|---|---|---|---|
| Unkeyed | `vec_text` without the `drive` key | today's all-drive KNNs | today's INSERT |
| Keyed | with the `drive` key | per-drive KNNs | INSERT with the file drive |
| Keyed with NULL rows | some rows with a file drive have a NULL row drive | per-drive KNNs; those rows are not found until the repair | INSERT with the file drive |
| Keyed with stale rows | some rows' row drive differs from their file drive | per-drive KNNs; the moved file's text is not found on its new drive | INSERT with the file drive |

Rows with no file drive have a NULL row drive in every keyed state. They are not "NULL
rows" in this table's sense, because no search could show them.

Transitions:

- Unkeyed → Keyed: a committed drive rebuild, any committed `_rebuild` of `vec_text`, or
  a creation by item 13.
- Keyed → Keyed with NULL rows: only an older addon build writing text rows.
- Keyed with NULL rows → Keyed: the next start's repair, for rows with a file drive, or
  any committed `_rebuild` of `vec_text` (I4).
- Keyed → Keyed with stale rows: only an older build that handles a cross-drive move.
- Keyed with stale rows → Keyed: a later cross-drive move of that file by this build, any
  committed `_rebuild` of `vec_text` (such as a compaction), or a text-model migration.
  A re-index of one kind of the file's text heals only the rows it rewrites. A same-drive move does not heal
  it, and nothing detects it. This state is accepted, as SPEC-ADDON-204 accepted it for
  `vec_clip`: it needs a rollback and a cross-drive move during it. The file stays hidden
  on its old drive by the access filter.
- Keyed → Unkeyed: only an older build that recreates `vec_text` (its frame-text split,
  compaction, partition migration or text-model migration). The next start of this build
  keys it again.

Not allowed: this build never moves the table from keyed to unkeyed, and a failed rebuild
never leaves it half keyed.

### 4. Data read and written

- `vec_text`:
  - rewritten once by the drive rebuild, with the same ids and vector bytes minus
    orphans, each row with its partition value and file drive;
  - written by the existing writers;
  - rekeyed per file on a cross-drive move;
  - read per drive by the three drive-scoped text KNNs.
- `embeddings`, `indexed_files`: read for the type, the file type and the file drive. The
  rebuild does not write them.
- `vec_clip`, `vec_clip_change`, `vec_clip_frame`, `index_meta` and every other table: not
  read or written by the drive rebuild.

### 5. External services

None. The rebuild, the KNNs and the rekey all run inside the intelligence container,
against its own `search.db`. What is embedded, and what is sent to an LLM, do not change.

### 6. Authorization

Unchanged. The drive comes from `X-Lit-Drive`, as validated by the proxy, or from the
MCP tool's drive argument. The partition narrows what is read, but it is not the access
check. `search()` keeps only the request drive's active files, `_drive_text_neighbours`
keeps its `drive` and `active` filter, and `coarse_retrieve` keeps its join filter. A stale
or NULL row drive can therefore hide a file, but it can never show another drive's file.

### 7. Effect on existing features

- **Search page, Ask, MCP `semantic_search` and `ask`:** the text channel reads only the
  request drive's rows. For a query with a true match the results are the same as today
  within the measured noise (Summary). For a query without one, the weak matches that
  survive can differ: the flat-set checks now judge the drive's own candidates, which are
  less often flat, so more weak text matches may appear on smaller drives, and some
  queries that kept text matches can lose them.
- **`/search/compare`:** its text-vector source, and so `source_counts.text_vector`,
  counts only the request drive's rows when a drive is given.
- **`/search/by-image` documents:** the drive's nearest document chunks, with fewer
  widening rounds.
- **Ask's coarse retrieval:** the drive's nearest file summaries, up to `over_fetch`, where
  today other drives' summaries can take part of the `over_fetch` rows.
- **Unchanged features:** similar files, Ask's per-file passages, pickup, citations, exact
  search, file questions, scene search and every scoped search. Their reads carry no
  drive constraint, or they read by id or by file. Similar files keep its all-drive KNN.
- **Older addon builds against a keyed `vec_text`:** their KNNs ignore the extra key and
  still see every row. Their inserts leave the row drive NULL, and this build's repair
  keys those rows at its next start.
- **Eval harness:** the drive rebuild never runs on its snapshot (item 11). A snapshot
  taken after deploy, or one that a migration recreates, is keyed. The text paths then
  differ between keyed and unkeyed snapshots only where a snapshot holds more than one
  drive's text.

### 8. Error behavior

The operator sees log lines only:

| Level | When | Content |
|---|---|---|
| `INFO` | the drive rebuild starts | `text drive rebuild: start rows=<n> estimated_bytes=<n>` |
| `INFO` | the drive rebuild ends | `text drive rebuild: done rows_copied=<n> orphans_dropped=<n> elapsed=<s>s` |
| `ERROR` | the drive rebuild is skipped for disk, or rolled back | `text drive rebuild: not enough free disk: free=<n> required=<n>`, or `text drive rebuild failed; retrying at next start` with the exception |
| `INFO` | the repair changed a row | the existing single repair line; `rekeyed` includes NULL-drive rows |

While the rebuild runs, the intelligence container is not yet healthy. Search, Ask and
index status answer as they do while the addon starts. After that, the viewer sees
nothing new.

### 9. User-visible behavior

- Search answers sooner: the text KNN reads 47% of today's rows on main, 39% on videos,
  14% on private and under 1% on photos.
- Results of queries with no true match can change (item 7).
- After the upgrade, the first start of intelligence takes longer once, while `vec_text`
  is rebuilt.
- `docs/addons/intelligence.md` states the one-time rebuild, its disk need, and that it
  delays the first start.

### 10. Non-functional

- **Latency.** Before deploy and after it, the text channel's KNN on production is timed
  inside the container for ten queries per drive, three runs each, counting the second
  and third. The numbers go into the PR and to the owner. A smaller gain than the row
  counts suggest does not revert the change: the change is also for results that do not
  depend on other drives.
- **Rebuild size.** The rebuild copies about 1.1 GB of vectors (1.06 M × 256 × 4 bytes).
  It needs `_FREE_SPACE_FACTOR` × that free, about 4.4 GB; production has 86 GB free.
- **Rebuild duration.** The frame-text split copied 3.86 M rows of the same table in 186 s
  with the same page cache, so 1.06 M rows should take about one minute. It is measured on
  a copy of production's `search.db` before deploy and stated in the PR. Over 10 minutes
  measured, the deploy waits for the owner's decision.
- **Move cost.** A cross-drive move rewrites every text row of the file inside the move's
  transaction: a long video's transcript and frame text can reach a few thousand rows. A
  256-dim row's DELETE and re-INSERT is measured before deploy and stated in the PR,
  with the write-lock time of moving 200 such videos. Over 300 s, the time after which
  other writers give up, the deploy waits for the owner's decision. One move call has no
  cap on its files, as for `vec_clip` under SPEC-ADDON-204: a larger cross-drive move
  can make other writers time out with `WriteLockTimeout` while it holds the lock. That
  failure is visible and loses no data, and it is accepted.
- **Disk after the rebuild.** `search.db` does not shrink. Later indexing reuses the space.
- **Column meaning.** No column changes meaning. A new partition column is added, and
  `embedding_type` keeps its meaning.

## Touch points

- `addons/intelligence/app/vec_partition.py`:
  - the `vec_text` DDL and the keyed state;
  - the insert SQL with the file drive for `vec_text`;
  - `_rebuild` of `vec_text`, `rekey_vector`, `repair_unkeyed_rows`;
  - the new text drive rebuild.
- `addons/intelligence/app/database.py`: calling the text drive rebuild in `init_search_db`, and `_create_vec_tables`' `vec_text` DDL
- `addons/intelligence/app/search.py`: `search()` and `execute_search_compare` passing the drive, `_vector_search_text`, `_drive_text_neighbours`
- `addons/intelligence/app/rag/coarse_retriever.py`: `coarse_retrieve`'s unscoped KNN
- `addons/intelligence/app/indexer.py`: `handle_files_moved`
- The `vec_text` writers:
  - `addons/intelligence/app/workers/metadata.py` (`_store_embedding`);
  - `addons/intelligence/app/workers/whisper.py`, `addons/intelligence/app/workers/refine.py`;
  - `addons/intelligence/app/workers/vision.py`, `addons/intelligence/app/workers/video_visual.py`.
- The addon test fixtures that create or insert into `vec_text` directly. They bind a
  real drive, so a negative test cannot pass by returning nothing.
- `vec_text` (rewritten)
- `docs/addons/intelligence.md`
- `docs/specs/text-drive-partition.md`, `docs/specs/INDEX.md`
- `addons/intelligence` gitlink (pointer bump)
- `.claude/rules/design-decisions.md` (read: a drive is a security boundary; the addon DB)
- `.claude/rules/backend-conventions.md` (read: migrations; an older build opens a newer build's database)
- No protected path is edited.

## Invariants

I1. In either state, no `search()` called with a drive, no document search or coarse retrieval returns a result, document or shortlisted file whose `indexed_files.drive` is not the request drive or that is not active, whatever the row drive of its text rows.
I2. In the keyed state, with or without the frame-text split marker, every KNN that `_vector_search_text` issues with a drive and no `file_id_constraint` (including through `execute_search_compare` with a drive), that `_drive_text_neighbours` issues, and that `coarse_retrieve` issues without a `file_id_constraint`, carries `drive = :drive`, so its depth (`k` or `LIMIT`) counts rows of the request drive only. In the unkeyed state, in `_vector_search_text` without a drive, and in every scoped path, each issues today's SQL.
I3. In the keyed state, with no NULL or stale row drive on a row that has a file drive, the text channel of `search()` returns the same matches as today's code run on an index holding only the request drive's files. Rows of other drives, however near, change neither its candidates nor its flat-set decision.
I4. After any `_rebuild` of `vec_text` commits (the drive rebuild, the partition migration, the frame-text split or the compaction), `vec_text` is keyed and keeps the same embedding ids with the same vector bytes as before, minus orphans. Each row's partition value is `derived_partition` of its `embeddings` row and file, and each row drive is its file drive (NULL when it has none).
I5. In both states, every writer completes, and each text row it writes keeps its vector bytes and partition value. The writers are `_store_embedding` and its callers, whisper, refine, vision, video visual, the rekey, the NULL repair, the partition migration and the move. In the keyed state, each row it writes has its file drive at the moment of the write.
I6. After `handle_files_moved` commits a change of a file's drive in the keyed state, every text row of that file has the new drive as its row drive, with unchanged vector bytes and partition value. A search on the new drive can then return that file through the text channel, and one on the old drive cannot. A failure inside the move leaves both `indexed_files` and the text rows as they were.
I7. A drive rebuild that is skipped for free disk, or that fails, leaves `vec_text` row for row as it was, and unkeyed. The addon still finishes starting, and the rebuild runs again at the next start. With `INTELLIGENCE_SEARCH_DB_PATH` set, it writes nothing. A start in the keyed state copies no row in the drive rebuild and logs no `text drive rebuild` line.
I7b. The drive rebuild writes no table other than `vec_text`; in particular it writes no `index_meta` row. When it returns, on any path other than `INTELLIGENCE_SEARCH_DB_PATH` being set, the `-wal` file is 0 bytes, provided no other connection holds a read transaction.
I8. On a keyed `vec_text`, the previous addon build's INSERT (without the `drive` column) succeeds, and its KNNs return the same rows and distances as on an unkeyed table with the same contents.
I9. After a start of this code whose repair did not raise, no `vec_text` row whose file has an `indexed_files` row has a NULL row drive. The repair keeps each such row's vector bytes and partition value. A NULL-drive row whose file has no `indexed_files` row is kept as it is: the repair does not select it, re-insert it or count it in `rekeyed`.
I10. For the same index contents, these return the same rows and distances in the keyed state as in the unkeyed state: the scoped text paths with `file_id_constraint`, similar files, the two per-file reads of `rag/context.py`, pickup retrieval, and every read of `vec_text` by id.

## Revises

SPEC-ADDON-022 I1. After the migration, every `embeddings` row that had a vec row before it has exactly one vec row in the same table. That row has the same `embedding_id`, byte-identical `vector` bytes, and a partition value equal to `frame_text` for a `text_content` row of a file whose `indexed_files.file_type` is `video` and to the `embeddings` row's type for every other row. In `vec_clip` and `vec_text` it also has a `drive` value equal to its file's `indexed_files.drive`, or NULL when the file has no `indexed_files` row. No vec row without an `embeddings` row remains. A later frame move (SPEC-ADDON-207) then takes the `clip` rows out of `vec_clip` as its I1 states.
SPEC-ADDON-022 I2. If the migration raises or the process dies at any point before it commits, both tables keep their pre-migration schema and every row, and no `*_migrate` table remains. This includes a failure after the old table was dropped. A later start migrates from that state. A start whose tables are already partitioned copies nothing in the partition migration, changes no row, and logs no partition-migration line. Other rebuilds may copy at such a start: the separate frame-text split rebuild (SPEC-ADDON-203) may copy `vec_text` once; the drive rebuild (SPEC-ADDON-204) may copy `vec_clip` once; the frame move (SPEC-ADDON-207) may copy `vec_clip`'s non-frame rows and move its frame rows once, and again for stragglers; the compaction (SPEC-ADDON-211) may copy `vec_text` at any start where its dead-slot thresholds hold; the text drive rebuild (SPEC-ADDON-212) may copy `vec_text` once. When only one table is unpartitioned, the other table's rows are unchanged. When the free-space check refuses, nothing is written. After `init_search_db` on a fresh database, or after a dimension or model migration rebuilt a table, both tables are partitioned, `vec_clip` and `vec_text` carry the `drive` key, and the partition migration copied nothing.
SPEC-ADDON-022 I3. After any insert path in the touch points writes an embedding, or `_migrate_image_clip_to_clip_thumbnail` rewrites one, its vec row's partition value is `frame_text` for a frame-text row written by the frame-text builder, and the `embeddings` row's `embedding_type` otherwise; a frame row written in the moved state has its row in `vec_clip_frame`, which has no type partition. On a keyed `vec_clip`, on a keyed `vec_text`, and in `vec_clip_frame`, its `drive` value is its file's `indexed_files.drive` at the moment of the write. This holds for a DB that needs both migrations in one start, and for a rewrite on an already-partitioned table. A rewritten embedding without a vec row still has none.
SPEC-ADDON-022 I7. For the same index contents, every KNN returns the same rows (for distinct distances; the order among rows at exactly equal distance, such as duplicate files, may differ) and distances as on the unpartitioned table, except these: `_find_similar_by_embedding`; `_vector_search_clip` with Scene search off; `_vector_search_clip` with Scene search on, a drive and no `file_id_constraint`, on a keyed `vec_clip`; the scene-segment seeds (`scene_segments._seeds`) on a keyed `vec_clip`; `coarse_retrieve`; the text channel of `search()` (`_vector_search_text` and its use of `_scoped_vector_rows`); `_drive_text_neighbours` on a keyed `vec_text`; the two per-file reads of `rag/context.py`; and, in the moved state, every KNN that can return a frame row, which uses the frame KNN of SPEC-ADDON-207. Every DELETE by `embedding_id` removes the vec row.
SPEC-ADDON-022 I9. After a start of this code whose repair did not raise: no vec row has a NULL partition value; on a keyed `vec_clip`, on a keyed `vec_text`, and in `vec_clip_frame`, no row whose file has an `indexed_files` row has a NULL `drive`. A repair that raises loses no vector bytes: every NULL row it had not re-inserted is still present, and the next start repairs it. A NULL row with an `embeddings` row is re-inserted with byte-identical vector bytes (both vectors for `vec_clip_frame`), in that row's derived partition (`frame_text` for a frame-text row, the row's type otherwise; `vec_clip_frame` has none) and, on a keyed `vec_clip`, on a keyed `vec_text` or in `vec_clip_frame`, with its file's drive. A KNN constrained to that partition, and to that drive, can return it.
SPEC-ADDON-203 I2. In the split state with no leftovers and no NULL-partition rows, the text channel's vector candidates (the merged list before the gates) include every row among the `limit` nearest `vec_text` rows of the text partitions (and of `video_visual_scene` when the caller opts in); on a keyed `vec_text` with a drive and no NULL or stale row drive on a row that has a file drive, every row among the `limit` nearest rows of those partitions whose row drive is the request drive, the depth counted within that drive; with `filter`, every row among the scope's `limit` nearest rows of those partitions.
SPEC-ADDON-203 I10. A start with the split marker present runs no frame-text split. The split copies no `vec_text` row, changes none, and logs no `frame text split` line. At such a start, `vec_text` is rewritten only by the compaction of SPEC-ADDON-211 and the text drive rebuild of SPEC-ADDON-212. A committed unpartitioned-to-partitioned migration that rebuilt `vec_text` leaves the marker present, and one that rebuilt only other tables leaves it as it was.
SPEC-ADDON-211 I7. A start rewrites `vec_text` through the compaction exactly when all of these hold: its dead slots are at least 100,000; its dead slots are at least 10 % of its allocated slots; the split marker is present; `INTELLIGENCE_SEARCH_DB_PATH` is unset; the free disk is at least `_FREE_SPACE_FACTOR` × live rows × dimension × 4 bytes. The text drive rebuild of SPEC-ADDON-212 is a separate step that may rewrite `vec_text` once, with its own lines. The compaction's rewrite writes no table other than `vec_text`. After it commits: `vec_text` holds the same embedding ids with the same vector bytes as before, minus orphans; each row is in its derived partition and, on a keyed table, has its file drive; every partition has fewer dead slots than the table's chunk size. A rewrite logs `vec text compact: start` and then either `vec text compact: done` on commit, or `vec text compact: failed` on rollback. A start that does not attempt a rewrite logs no compaction line, except the free-disk refusal and `vec text compact: failed` when counting or the disk check raises.
SPEC-ADDON-025 I5. `coarse_retrieve` shortlists the drive's nearest `metadata` files from the `over_fetch` nearest `metadata` rows, on a keyed `vec_text` from the `over_fetch` nearest `metadata` rows whose row drive is the request drive, however many rows of other embedding types are nearer to the query.
SPEC-ADDON-025 I6. The text channel (`_vector_search_text`) takes its candidates from the `rrf_candidates` nearest `vec_text` rows other than frame-text rows (and other than `video_visual_scene` unless the caller opts in), whatever their type, subject to SPEC-ADDON-203 I2's conditions; on a keyed `vec_text` with a drive, from the `rrf_candidates` nearest such rows whose row drive is the request drive, the depth counted within that drive.

## Checked, no action

- **int8 vectors and approximate indexes for `vec_text`.** SPEC-ADDON-204 and 207
  measured them on `vec_clip`: int8 was no faster than float on arm64 with sqlite-vec
  0.1.6, and approximate indexes lost recall. The text table is a quarter of `vec_clip`'s
  width, and nothing here suggests a different result.
- **Removing the text channel's flat-set checks.** SPEC-ADDON-043 measured that and kept
  them: they are the text channel's only noise guard. This change keeps them and moves
  their judgment to the drive's own candidates.
- **Matching today's results for queries with no true match.** Not possible without
  reading other drives, which is what this change removes. The measurement in the
  Summary shows the change is neutral for queries with a true match.
- **The negatives that return 24–50 results.** They come from channels other than the
  text KNN, and are not changed here.
- **The text channel finding only about half of verbatim known items.** Measured in the
  same run, and unchanged by this change. It is a separate question.
- **Keying similar files (`find_similar`).** It shares the crowd-out on small drives, but
  it is not the reported slowness. A later change can key it, since the `drive` column
  will be there.
- **Encoding the drive in `embedding_type`'s partition value** (`whisper:videos`). It
  would change what every type-constrained KNN and the NULL repair read; a second key
  leaves them as they are, as SPEC-ADDON-204 decided.
- **Making the row drive the access check.** It can be stale, or NULL, for a row an older
  build wrote, so the `indexed_files` filters stay the check (I1).
- **Detecting stale row drives at startup.** It would compare 1 M rows with their files at
  every start, to catch a state that needs a rollback and a cross-drive move during it.
- **Batching the move rekey across transactions.** One transaction keeps the move atomic,
  as SPEC-ADDON-204 decided for `vec_clip`.
- **`vec_clip_change`.** It is read only by id.
- **The maintenance scripts that call `init_search_db`.** After a disk skip, they could
  run the rebuild in a second process. The other startup rebuilds carry the same
  exposure, it needs a prior skip, and the owner runs these scripts by hand.
- **SPEC-ADDON-203 I8 (the image query's documents leg).** It compares before and after
  the frame-text split. The documents leg already widened until it held the drive's 50
  nearest document chunks; reading only the drive's rows reaches the same chunks sooner,
  and finds them where the widening cap stopped short.
- **SPEC-ADDON-211 I8 (a refused or failed compaction).** It still holds: the
  compaction's failure paths are unchanged.
- **More slots counted as dead by the compaction.** With the drive key each type splits
  into up to five partitions, each with a partly filled chunk, so up to about 35 k unused
  slots count as dead. That is well under the 100 k trigger, so it does not by itself
  start a compaction.
- **Writers that swallow an INSERT error** (refine, vision, video visual warn and go on).
  Unchanged: the keyed INSERT fails in no case the unkeyed one does not, since the drive
  subquery yields NULL rather than an error.
