# Scene frames kept as an int8 index with float16 vectors

SPEC-ID: SPEC-ADDON-207

Approval: sha256:48e91ed46d637202b488931ed93ed850fcc37210849fe29f0f10f8961f6ef3ff Yuichi Senga 2026-12-13

## Summary

Scene search is slow on production because the scene-frame vectors do not fit in memory.
`vec_clip` holds 2.04 M scene frames (`clip`, 768 float32 dimensions). One scene search
reads the request drive's whole partition: videos 3.3 GB, main 1.8 GB and private 1.5 GB,
measured as `rchar` on the live process on 2026-12-13. The OrbStack VM keeps about 4 GB of
file cache. Each drive switch therefore evicts the other drives' frames, and the evicted
data is read again at about 2.5 s per GB. Warm, videos answers in 2.3–2.7 s. After a
switch it takes 8.6–10.6 s, with 2.6–3.5 GB refaulted per query. The cache also drops
wholesale at times while nothing else runs. CPU contention was ruled out: intelligence idles
at 0.2 %. Litloft is open source and must run on machines with less memory than this one,
so adding memory is not a fix (owner's decision).

This change stops storing scene frames as float32 in `vec_clip`. Each frame row moves to
one new sqlite-vec table, `vec_clip_frame`. There the vector is kept twice:

- once as **int8**, partitioned by drive, which the KNN scans;
- once as **float16**, in an auxiliary column, which is read back for exact scoring and for
  every read by id.

The scan reads a quarter of the bytes: about 1.7 GB for the three drives together, so all
of them stay in cache. `clip_thumbnail` rows stay in `vec_clip` as float32, unchanged. It is
for the owner, and for anyone running Litloft on a smaller machine.

Measured on a copy of production's frames, with 30 queries on each drive, comparing against
today's float32 results (int8 at the scale of the Definitions, rescored with float16):

| Measure | videos / main / private / photos |
|---|---|
| Top 30 files equal | 100 % on every drive |
| Top 10 segments, same file within 45 s | 98 / 96 / 97 / 100 % |
| First segment identical | 97 / 97 / 87 / 100 % |
| Scan alone, warm (dev machine) | 2.5 / 1.3 / 1.0 s (float32: 2.8 / 1.3 / 1.1 s) |
| KNN that also returns the float16 column (private) | 1.01 s (1.0 s without it) |

int8 alone, scored by its own distance, kept the first segment only 60–77 % of the time, so
the float16 rescoring is needed. Rescoring with float16 instead of float32 changed one
segment in one position of one drive's top 20.

Disk: the int8 index takes 1.6 GB and the float16 column 4.2 GB (2.05 KB per row), against
6.3 GB today, so the frames take about 0.5 GB less. `search.db` does not shrink: the freed
pages are reused by later indexing.

## Definitions

- **Frame row**: an `embeddings` row whose `embedding_type` is `clip`.
- **Frame table**: `vec_clip_frame`, a vec0 table with the columns `embedding_id TEXT
  PRIMARY KEY`, `drive TEXT PARTITION KEY`, `vector int8[D] distance_metric=l2` and `+vector16 BLOB`.
  `D` is the CLIP dimension. L2 is sqlite-vec's default, the metric the summary measured. `vector16` holds `D` IEEE float16 values, little-endian.
- **Quantization**: a vector `v` is stored as int8 `clip(round(127 · v), −127, 127)` and as
  float16 `float16(v)`. A query is quantized the same way. CLIP vectors are unit length, so
  no component saturates, and the scale needs no stored state and no model.
- **Frame score**: for a query `q` (float32) and a frame row's `vector16` widened to
  float32 `w`, `1 − ‖q − w‖² / 2`. This is the formula `_l2_to_cosine_similarity` applies
  today to the float32 distance.
- **Frame KNN(n, drive)**: an int8 KNN on the frame table for the quantized query, with
  `k = n`, that also returns `vector16`. Each row is given its frame score. The rows are
  ordered by score descending, ties broken by embedding id. With a drive, the KNN carries
  `drive = :drive` and returns up to `n` rows of that drive. Without one it carries no
  partition constraint and returns up to `n` rows across every drive, NULL-drive rows
  included.
- **Moved state**: `index_meta` holds `clip_frames_moved = 1`. **Unmoved state**: it does
  not. Readers read the state from `index_meta` when they run, and writers when they write.
- **Frame home**: `embeddings.vector_table` of a frame row, either `vec_clip_frame` or
  `vec_clip`. A reader by id reads the row from its home.
- **Straggler**: a frame row with home `vec_clip` in the moved state: written by an older
  build, or left by a move that could not see it (a NULL-type `vec_clip` row, item 5).

## Required items

### 1. Normal flow

Startup (in `init_search_db`):

1. `_create_vec_tables` creates the frame table, if absent, at the CLIP dimension, on every
   start, the eval harness included.
2. The move runs after `rebuild_clip_drive_partition`. It does nothing, and writes nothing,
   when `INTELLIGENCE_SEARCH_DB_PATH` is set (the eval harness), as the frame-text split and
   the drive rebuild do. It also does nothing while `vec_clip` is not drive-keyed: the
   drive rebuild failed or was skipped, and the next start tries both again. It then logs one
   WARNING. So the moved
   state always comes with a keyed `vec_clip`.
3. It counts the frame rows with home `vec_clip`. The query goes through the existing
   `idx_embeddings_vector_table` index; on the first start it walks the 2 M frame entries,
   and once moved it walks only the 25 k thumbnails. No index is added. With none, it writes `clip_frames_moved = 1` if it
   is absent, copies nothing, and logs nothing. This covers a fresh database and the start
   after a CLIP-dimension migration, which deletes every frame row.
4. Otherwise it checks free disk, by the `_FREE_SPACE_FACTOR` rule over `D × 4` bytes per
   frame row to move. That is int8 plus float16 plus the auxiliary column's page overhead:
   2.83 KB per row was measured at D = 768, against 3,072 bytes estimated. Then, in one transaction, it:
   - reads the `vec_clip` rows of the `clip` partition in one partition scan, 10,000 rows
     at a time, and does not hold more than one batch;
   - for each row whose `embeddings` row is a frame row with home `vec_clip`, inserts it
     into the frame table with its file drive (NULL when the file has no `indexed_files`
     row), its int8 vector and its float16 vector, and sets its home to `vec_clip_frame`.
     Any other row of the partition (no `embeddings` row, or one of another type or
     another home) is an orphan: it is dropped and counted as one;
   - rebuilds `vec_clip`, keyed, through a staging table, copying every row outside the
     `clip` partition as it is stored: its id, type, drive and vector bytes, with no join to
     `embeddings` or `indexed_files`. Orphan thumbnails, NULL-type rows and stale drives are
     kept as they are; they are other paths' business. This is cheaper than deleting 2 M
     rows one by one, because only the 25 k thumbnails are copied. `vec_partition._rebuild`
     is not reused, because it re-derives type and drive and drops orphans;
   - writes `clip_frames_moved = 1`.

   It uses the frame-text split's page cache setting. After a commit, and after a rollback,
   it checkpoints the WAL with `TRUNCATE`.
5. A frame row whose `vec_clip` row has a NULL type (written by a build older than the
   partitioned schema) is not in the `clip` partition, so the move does not see it. The NULL
   repair after `init_search_db` (`main.py`) puts it in the partition, and the next start
   moves it. The count in item 3 then stays above zero for one more start only.

Search (moved state):

6. Scene-segment search (`scene_segments._seeds`): frame KNN(4096, drive) replaces the
   `vec_clip` KNN. Its rows, in frame-score order, then pass `_eligible(drive)` as today.
   With a floor (the image query), `partial` is true when the KNN returned 4,096 rows and
   the lowest frame score among them is at or above the floor, in place of "the 4,096th
   row's score".
7. `_vector_search_clip` with Scene search on:
   - With a drive and no scope: a `vec_clip` KNN constrained to `clip_thumbnail` and the
     drive, with `k = limit`, and frame KNN(limit, drive). The two are merged by score
     (thumbnails by `_l2_to_cosine_similarity` of their float32 distance, frames by their
     frame score), ties broken by embedding id, and cut to `limit`. What follows (type
     filter, thresholds, margin) is unchanged.
   - With neither a drive nor a scope: the same, without the drive constraint on either leg.
   - With a scope (`file_id_constraint`), see item 8.

   The `vec_clip` leg is always constrained to `clip_thumbnail`, so a straggler is never
   returned by it.
8. The scoped CLIP path with Scene search on gets its own function in the moved state.
   `_scoped_vector_rows` stays as it is, and keeps serving `vec_text`, the scoped CLIP path
   with Scene search off (thumbnails only), and the unmoved state. The new function counts
   the scope's frame rows (both homes) and thumbnails together:
   - At or below `_SCOPE_EXACT_ROWS`, it reads each of them by id (frames from their home,
     thumbnails from `vec_clip`) and ranks them exactly by score.
   - Above it, for each `asked` in today's widening sizes, it runs the thumbnail leg and
     frame KNN(asked), both constrained to the request drive when one is given and
     unconstrained otherwise. It merges them as in item 7, cuts the result to
     `asked`, and keeps the in-scope rows. It stops when `limit` rows are kept, or when both
     legs returned fewer than `asked` rows.
9. Tag kNN (`tag_knn._query_nearest_file_ids`) ranks every drive's CLIP rows, as today.
   For each `asked` it merges a `vec_clip` KNN constrained to `clip_thumbnail` with
   `k = asked` and frame KNN(asked, no drive), by score, cuts the result to `asked`, and
   applies its drive filter. As today, it stops widening once `k` distinct in-drive files
   are scored, when `asked` reached `_FETCH_MAX`, or when both legs returned fewer than
   `asked` rows.
10. `_find_similar_by_embedding` with `embedding_type = 'clip'` (the debug endpoint only)
    averages the file's frame vectors read by id. It runs frame KNN(asked, no drive) with
    today's `_NEIGHBOUR_FETCH_FACTORS` widening and `_NEIGHBOUR_FETCH_MAX`, and keeps
    today's filters after the KNN.

Reads by id (either state): `load_file_clip_vectors`, `video_visual_selection` (scene
candidates), `change_frames._scene_times`, and item 8's exact path read each frame row from
its home. From the frame table they get `vector16` widened to float32, so a caller sees a
float32 vector of `D` values as today. The frame table is read through its own function; it
is not added to `VEC_TABLES`, so the partition migration and `read_vectors` never see it.

Writes (moved state):

11. Every frame writer writes the frame row with home `vec_clip_frame`: the CLIP worker
    and the `.loft` candidates stage and storyboard leg (all through `_store_clip_embedding`
    with type `clip`), and the change-frame promotion (`change_frames._move_file`).
    They insert into the frame table with the file drive read by the INSERT itself, as
    SPEC-ADDON-204 does for `vec_clip`. `clip_thumbnail` writes are unchanged.
12. Deletes and repairs cover the frame table. `vec_clip_frame` joins
    `ALLOWED_VECTOR_TABLES` and the table lists in `_purge_file` and
    `cleanup_orphaned_embeddings`:
    - `_remove_clip_embeddings` (type `clip`) and `_purge_file` delete each frame row's
      vector from its home.
    - `cleanup_orphaned_embeddings` deletes frame rows with home `vec_clip_frame` and no
      frame-table row, and frame-table rows with no `embeddings` row, as it does for the
      other vector tables.
    - The NULL repair gives a frame-table row with a NULL drive its file drive, when the
      file has one.
13. A cross-drive move (`handle_files_moved`) rekeys the file's frame-table rows to the new
    drive, keeping both vectors byte for byte, in the move's transaction.
14. A CLIP-dimension migration runs when `vec_clip`'s dimension differs from the
    configured one, and also when the frame table's own declared dimension does. Either way
    it does everything today's migration does (every `clip` embedding deleted, stragglers
    included; `vec_clip` recreated; `clip_indexed` and `loft_candidates_done` reset), and
    also drops and recreates the frame table at the new `D`. The state stays as it
    was; in the moved state both tables then hold no frame.

In the unmoved state, every path above behaves as it does today, except that
`_create_vec_tables` has created the empty frame table.

A failure in a moved-state read or write is handled as the matching `vec_clip` failure is
today: the exception takes the same path, and nothing falls back to the other table.

### 2. Failure cases

- **Not enough free disk for the move.** Nothing is written, and an ERROR logs the free and
  required bytes. The addon starts in the unmoved state, and the next start tries again.
- **Error during the move.** The transaction rolls back, the WAL is checkpointed, and an
  ERROR logs the exception. The move does not raise, the state stays as it was, and the
  next start tries again.
- **Process killed before commit.** SQLite rolls back on the next open, and the next start
  tries again.
- **`vec_clip` not keyed.** The move does not run (item 2).
- **A `vec_clip` `clip` row with no `embeddings` row.** Dropped by the move and counted as
  an orphan in its end log.
- **A frame row whose home is `vec_clip` but has no vector there.** Left as it is by the
  move. `cleanup_orphaned_embeddings` deletes it as today, so like a NULL-type row it keeps
  item 3's count above zero for one more start at most.
- **A straggler.** It is read by id from its home. No KNN finds it until the next start of
  this build moves it.
- **A frame-table read or write fails during search or indexing.** As the matching
  `vec_clip` failure today (the last paragraph of section 1).

### 3. States

| State | `vec_clip` | Frame table | Frame KNN readers | Frame writers |
|---|---|---|---|---|
| Unmoved (keyed or unkeyed) | holds the frames | empty | today's `vec_clip` KNNs | today's `vec_clip` INSERT |
| Moved | keyed, thumbnails only | holds the frames | frame KNN | frame table INSERT |
| Moved, with stragglers | keyed, thumbnails plus stragglers | holds the rest | frame KNN; stragglers not found | frame table INSERT |
| Moved, with stale frame drives | keyed, thumbnails | some rows' drive differs from their file drive | frame KNN; such a file is not found on its new drive | frame table INSERT |
| Moved, with both | keyed, thumbnails plus stragglers | holds the rest, some with stale drives | as the two rows above | frame table INSERT |

Transitions:

- Unmoved → Moved: a committed move, or item 3 with no frame row to move.
- Unmoved → Moved with stragglers: a committed move that met NULL-type rows (item 5).
- Moved → Moved with stragglers: an older build writing frames.
- Moved with stragglers → Moved: the next start's move.
- Moved → Moved with stale frame drives: only an older build handling a cross-drive move.
  It heals on a later cross-drive move of that file by this build, or a CLIP regenerate.
- Any moved state → Moved: a CLIP-dimension migration, which empties both tables of frames
  and keeps the flag.
- Moved → Unmoved: none. A failed move leaves Unmoved as it was.

### 4. Data read and written

- `vec_clip`: read in one partition scan, and rebuilt by the move without its `clip`
  partition. Afterwards it holds `clip_thumbnail` rows (and stragglers until the next
  start), which are written and read as today.
- `vec_clip_frame` (new): created at every start if absent. Written by the move and by
  every frame writer. Read by the frame KNN and by id.
- `embeddings`: `vector_table` of frame rows is set to `vec_clip_frame`. No other column
  changes.
- `index_meta`: the `clip_frames_moved` key.
- `indexed_files`: read for the file drive.
- `vec_text`, `vec_clip_change` and every other table: not written.

### 5. External services

None. Everything runs inside the intelligence container, against its own `search.db`.

### 6. Authorization

Unchanged. The drive partition narrows what is read; it is not the access check. Every
path that returns files keeps its `indexed_files.drive` and `active` filter, so a stale or
NULL row drive can hide a file but never show another drive's.

### 7. Effect on existing features

- **Scene search** (scene candidates, the image query's scenes, `/search` with Scene search
  on, the drive-wide Ask with scenes, the MCP `semantic_search` and `ask` tools): the same
  files, with segments and their order as in the summary's table. Scores come from
  float16, so a displayed score can differ from today's in the fourth decimal.
- **Tag kNN, concept tagging, Visual Index frame selection, change-frame promotion, the
  scoped CLIP path**: they read float16 values where they read float32, a difference below
  1e-3 per component. Their outputs can change only where a score sits on a threshold.
- **Thumbnail search, image search, Pickup, similar files**: unchanged; they read
  `clip_thumbnail` rows from `vec_clip`.
- **An older addon build started on a moved database** (a rollback):
  - Its scene search, tag kNN and concept tagging find no frames.
  - Its Visual Index selection sees no scene candidates. Every video with a run is shown
    as stale, because the fingerprint is taken over an empty candidate set, and a Visual
    Index it regenerates then is built without them.
  - It deletes no frame row and no frame-table row at startup. Its orphan cleanup checks
    only the tables it knows, and the frames' home is not one of them.
  - Its purge, and its CLIP regenerate, delete frame rows but leave their frame-table rows.
    This build's orphan cleanup removes those at its next start.
  - A cross-drive move it handles leaves that file's frame-table rows on the old drive
    (stale frame drives, section 3). After returning to this build, that file's scenes are
    missing from scene search on its new drive until it is moved again or its CLIP is
    regenerated.
  - The frames it writes go into `vec_clip` as stragglers, and this build moves them at its
    next start.

  `backend-conventions.md` requires a spec to name such a break. The owner accepted it:
  rolling back means returning to this build, or regenerating the frames.
- **Eval harness**: the move never runs on a snapshot (item 2), so evals exercise the
  unmoved state until a snapshot is retaken after deploy.

### 8. Error behavior

The operator sees log lines only:

| Level | When | Content |
|---|---|---|
| `INFO` | the move starts | frame rows to move, estimated bytes |
| `INFO` | the move ends | frame rows moved, orphans dropped, thumbnails kept, elapsed seconds |
| `ERROR` | the move is skipped for disk, or rolled back | free and required bytes, or the exception |
| `WARNING` | the move is skipped because `vec_clip` is not drive-keyed | that it will retry at the next start |

While the move runs, the intelligence container is not yet healthy, and the viewer sees
what any intelligence restart shows.

### 9. User-visible behavior

- Scene candidates and scene results no longer slow down after another drive was searched.
  A drive switch costs reading about a quarter of today's bytes (item 10).
- On the largest drive, a warm scene search takes about the same time as today.
- Results are as the summary's table states: the same files, and in a few percent of cases
  a segment that starts at a different frame, or a neighbouring segment in its place.
- The first start after the upgrade takes longer once, while the frames move.
- `docs/addons/intelligence.md` covers:
  - the one-time move, its disk need and its effect on the first start;
  - that a rollback leaves scene features empty until this build runs again, and the
    file-move case of section 7.

### 10. Non-functional

- **Memory.** After deploy, the scan's bytes per query (`rchar`) are at most 30 % of
  today's on videos, main and private, measured on the live process as on 2026-12-13. The
  move holds at most one batch of 10,000 vectors in Python, plus SQLite's page cache.
- **Latency.** Checked on production after deploy, with the drive-switching sequence of
  2026-12-13 (videos, videos, main, videos, private, videos; 3 queries each) against
  `GET /search/scene-segments` inside the container. The target is a videos query right
  after a switch under 4 s, and every query under 5 s. A miss is reported to the owner with
  the numbers; it does not revert the change.
- **Move size.** It writes about 5.8 GB (1.6 GB int8 and 4.2 GB float16). The check
  estimates `D × 4` bytes per row, 6.3 GB, and so asks for about 25 GB free; production has
  67 GB free.
- **Move duration.** It blocks intelligence startup once. Its duration is measured before
  deploy on a database with production's frame count and dimension, and stated in the PR.
  If it measures over 30 minutes, the deploy waits for the owner's decision.
- **Disk after the move.** `search.db` does not shrink. Later indexing reuses the pages.
- **Column meaning.** `embeddings.vector_table` keeps its meaning: the table that holds the
  row's vector. The frame rows' value changes to the new table's name, as for any row
  whose vector moves.
- **Embedding and LLM.** What is embedded, and what is sent to an LLM, do not change.
- **What tests cannot check.** The memory, latency and move-duration figures are measured
  on production. I7 (an older build on a moved database) is checked in R-5, by starting the
  previous addon build on a moved copy of a fixture database.

## Touch points

- `addons/intelligence/app/vec_partition.py`:
  - `insert_vector_sql`, `rekey_vector`, `repair_unkeyed_rows`;
  - `VEC_TABLES`, `read_vectors`, `migrate_if_needed` / `_pending_tables` (read: the frame
    table stays out of them);
  - the frame table's DDL, the quantization, its read by id, and the startup move.
- `addons/intelligence/app/database.py`:
  - `init_search_db` (calling the move), `_create_vec_tables`, `_migrate_vec_clip_if_needed`;
  - `ALLOWED_VECTOR_TABLES` / `validate_vector_table` (`vec_clip_frame` added);
  - `_migrate_image_clip_to_clip_thumbnail`, which runs before the move. A `clip` row it
    retypes that is homed in the frame table has its vector moved to `vec_clip` as float32
    (its `vector16` widened), with the file drive, and its home set to `vec_clip`, in the
    same transaction; a row homed in `vec_clip` is handled as today.
- `addons/intelligence/app/scene_segments.py`: `_seeds`
- `addons/intelligence/app/search.py`:
  - `_vector_search_clip` and a scoped CLIP function beside `_scoped_vector_rows`, which is
    not changed;
  - `_find_similar_by_embedding`.
- `addons/intelligence/app/workers/tag_knn.py`: `_query_nearest_file_ids`
- `addons/intelligence/app/workers/clip.py`: `_store_clip_embedding`, `_remove_clip_embeddings`
- `addons/intelligence/app/workers/loft_media.py` (read: the candidates stage and the storyboard leg write frames through `clip.py`)
- `addons/intelligence/app/workers/change_frames.py`: `_scene_times`, `_move_file`, `SCENE_TABLE`
- `addons/intelligence/app/workers/clip_concepts.py`: `load_file_clip_vectors`
- `addons/intelligence/app/workers/video_visual_selection.py`: `load_selection_inputs`
- `addons/intelligence/app/indexer.py`: `handle_files_moved`, `cleanup_orphaned_embeddings`, `_purge_file` (their table lists gain `vec_clip_frame`)
- `addons/intelligence/app/models.py`: the comment on `Embedding.vector_table`
- The addon tests and fixtures that insert `clip` rows into `vec_clip` directly, such as
  `tests/clip_drive_db.py`, `tests/scene_sections_db.py` and the SPEC-ADDON-204 tests
- `vec_clip` (rebuilt), `vec_clip_frame` (new), `embeddings.vector_table`, `index_meta`
- `docs/addons/intelligence.md`
- `docs/specs/clip-frame-int8.md`, `docs/specs/INDEX.md`
- `addons/intelligence` gitlink (pointer bump)
- `.claude/rules/design-decisions.md` (read: a drive is a security boundary; the addon DB)
- `.claude/rules/backend-conventions.md` (read: migrations; an older build opens a newer build's database)

## Invariants

I1. After the move commits, every frame row that had a row in the `clip` partition of `vec_clip` has exactly one frame-table row with the same id. Its int8 vector is `clip(round(127 · v), −127, 127)` and its `vector16` is `float16(v)`, where `v` is the `vec_clip` vector it had. Its drive is its file's `indexed_files.drive`, or NULL when it has none, and its home is `vec_clip_frame`. `vec_clip` is then keyed and holds no row in the `clip` partition, and every other `vec_clip` row keeps its id, type, drive and vector bytes.
I2. A move that is skipped for free disk, that fails, or that meets an unkeyed `vec_clip` leaves `vec_clip`, `embeddings`, `index_meta` and the frame table row for row as they were. The addon still finishes starting, and the move runs again at the next start. With `INTELLIGENCE_SEARCH_DB_PATH` set, the move writes nothing. A start with no frame row homed in `vec_clip` copies no row and logs no move line, and leaves `clip_frames_moved = 1`, so the next frame write lands in the frame table. Every later start of this build finishes starting. When the move returns, the `-wal` file is 0 bytes, provided no other connection holds a read transaction.
I3. In the moved state, the scene-segment seeds before the threshold are exactly the `_eligible(drive)` rows among frame KNN(4096, drive), in frame-score order. Every score a scene path, tag kNN or `_find_similar_by_embedding` returns for a frame row is its frame score from `vector16`, never a distance from the int8 vector. With a floor, `partial` is true exactly when the KNN returned 4,096 rows and their lowest frame score is at or above the floor. In the moved state, with at most `_SCOPE_EXACT_ROWS` scope rows, the scoped CLIP path with Scene search on returns the scope's `limit` best thumbnails and frame rows from both homes, ranked by score; a straggler's score there is `1 − ‖q − v‖²/2` from its float32 vector, the only frame score not taken from `vector16`. Above that, its result is the in-scope rows of the merged thumbnail and frame legs, in score order, up to `limit`.
I4. In either state, no scene-segment search, no `/search` with Scene search on, and no tag kNN returns a file whose `indexed_files.drive` is not the request drive, or that is not active, whatever the drive value of its vector rows. In the moved state, tag kNN and `/search` with Scene search on can return a file through its frame rows alone.
I5. In the moved state, each frame row a writer stores (the CLIP worker, the `.loft` candidates stage and storyboard leg, the change-frame promotion) has its vector in the frame table and none in `vec_clip`, with home `vec_clip_frame` and the file's drive at the moment of the write. Every path that deletes a frame row (`_remove_clip_embeddings`, `_purge_file`, a CLIP-dimension migration) leaves no row for its id in either table. After `cleanup_orphaned_embeddings`, no frame row is homed in `vec_clip_frame` without a frame-table row, and no frame-table row lacks an `embeddings` row. After a CLIP-dimension migration, `vec_clip_frame` exists, holds no row, and is declared at the configured `D`, and the first frame write after it succeeds.
I6. A read by id of a frame row returns `D` float32 values. For a row whose home is the frame table they are its `vector16` widened. For a row whose home is `vec_clip` they are the stored float32 vector. No such reader returns nothing for a frame row that has a vector in its home.
I7. An older addon build started on a moved database deletes no frame row and no frame-table row during its startup. After this build starts again, every straggler has been moved as I1 states, and every frame-table row the older build's purge or regenerate left behind has been removed.
I8. After `handle_files_moved` commits a change of a file's drive in the moved state, each of that file's frame-table rows has the new drive, with both vectors byte for byte unchanged. A failure inside the move leaves `indexed_files` and the frame table as they were.
I9. For the same index contents, these return the same rows and distances before and after the move: every reader of `clip_thumbnail` rows (the default search, `/search/images`, Pickup, similar files with `clip_thumbnail`), `_scoped_vector_rows` for `vec_text`, and every `vec_text` and `vec_clip_change` reader.
I10. In the unmoved state, every frame writer and every KNN that can return a frame row issues the `vec_clip` SQL it issues today, and the frame table stays empty. Each writer and reader decides the state from `index_meta` when it runs, so a start whose move was skipped or failed keeps scene search working on `vec_clip`.

## Revises

SPEC-ADDON-204 I2. In the keyed state of `vec_clip`, with no NULL or stale row drive on a row that has a file drive, the unmoved scene-segment seeds before the threshold are exactly the `_eligible(drive)` rows among the drive's 4,096 nearest `clip` rows; in the moved state they are as SPEC-ADDON-207 I3 states. Either way they come from the drive's own candidates, however many frames of other drives are nearer.
SPEC-ADDON-204 I3. In the unmoved keyed state, every `vec_clip` KNN issued by the scene-segment search, and by `/search` with Scene search on and a drive, carries `drive = :drive`. In the moved state, every frame KNN they issue carries `drive = :drive`, and so does the thumbnail KNN of the latter. `/search` then returns the drive's `limit` best `clip` or `clip_thumbnail` rows, merged across both types by score.
SPEC-ADDON-204 I5. In every state, every writer completes, and each frame row it writes keeps its vector and type. The writers are the CLIP worker, the change-frame promotion, the rekey (and so `_migrate_image_clip_to_clip_thumbnail`), the NULL repair, the partition migration, the move of a file to another drive, and the frame move of SPEC-ADDON-207. A row written to `vec_clip` keeps its vector bytes; a row written to `vec_clip_frame` keeps its int8 and `vector16` bytes. In a keyed or moved state, each row it writes has its file drive at the moment of the write.
SPEC-ADDON-204 I6. After `handle_files_moved` commits a change of a file's drive on a keyed `vec_clip`, every `vec_clip` row of that file has the new drive, with unchanged vector bytes and type, and its frame-table rows are as SPEC-ADDON-207 I8 states. A scene search on the new drive can then return that file, and one on the old drive cannot. A failure inside the move leaves `indexed_files` and those rows as they were.
SPEC-ADDON-204 I8. The drive rebuild writes no table other than `vec_clip`. When it returns, the `-wal` file is 0 bytes, provided no other connection holds a read transaction. A start in the keyed state copies no row in the drive rebuild and logs no rebuild line; the frame move of SPEC-ADDON-207 may then copy `vec_clip`'s thumbnails once.
SPEC-ADDON-204 I10. For the same index contents, these return the same rows and distances in the keyed state as in the unkeyed state, within one frame-move state: the thumbnail-only CLIP path and the scoped CLIP path; `_find_similar_by_embedding` and tag kNN; `/search/images`; every read of `vec_clip` by id.
SPEC-ADDON-022 I1. After the migration, every `embeddings` row that had a vec row before it has exactly one vec row in the same table. That row has the same `embedding_id`, byte-identical `vector` bytes, and a partition value equal to `frame_text` for a `text_content` row of a file whose `indexed_files.file_type` is `video` and to the `embeddings` row's type for every other row. In `vec_clip` it also has a `drive` value equal to its file's `indexed_files.drive`, or NULL when the file has no `indexed_files` row. No vec row without an `embeddings` row remains. A later frame move (SPEC-ADDON-207) then takes the `clip` rows out of `vec_clip` as its I1 states.
SPEC-ADDON-022 I2. If the migration raises or the process dies at any point before it commits, both tables keep their pre-migration schema and every row, and no `*_migrate` table remains. This includes a failure after the old table was dropped. A later start migrates from that state. A start whose tables are already partitioned copies nothing in the partition migration, changes no row and logs no partition-migration line. The separate frame-text split rebuild (SPEC-ADDON-203) may copy `vec_text` once, the drive rebuild (SPEC-ADDON-204) may copy `vec_clip` once, and the frame move (SPEC-ADDON-207) may copy `vec_clip`'s non-frame rows and move its frame rows once, and again for stragglers. When only one table is unpartitioned, the other table's rows are unchanged. When the free-space check refuses, nothing is written. After `init_search_db` on a fresh database, or after a dimension or model migration rebuilt a table, both tables are partitioned, `vec_clip` carries the `drive` key, and the partition migration copied nothing.
SPEC-ADDON-022 I3. After any insert path in the touch points writes an embedding, or `_migrate_image_clip_to_clip_thumbnail` rewrites one, its vec row's partition value is `frame_text` for a frame-text row written by the frame-text builder, and the `embeddings` row's `embedding_type` otherwise; a frame row written in the moved state has its row in `vec_clip_frame`, which has no type partition. On a keyed `vec_clip`, and in `vec_clip_frame`, its `drive` value is its file's `indexed_files.drive` at the moment of the write. This holds for a DB that needs both migrations in one start, and for a rewrite on an already-partitioned table. A rewritten embedding without a vec row still has none.
SPEC-ADDON-022 I6. Let `limit` be the `limit` argument of `_find_similar_by_embedding` (which `find_similar` calls with twice its own), and let "source rows" be the number of the source's `embeddings` rows of the requested type. Take an index where: the requested drive holds at least `limit` active files other than the source, each with an embedding of that type that passes every quality filter; those files lie within the first `min((source rows + limit + 20) × 16, _NEIGHBOUR_FETCH_MAX)` rows of that type's partition in KNN order, which for `clip` in the moved state is the int8 order of frame KNN with no drive; rows of other drives, of inactive files and of the source come before all of them in that order and fill more than the first fetch. Then `_find_similar_by_embedding` returns `limit` files of the requested drive.
SPEC-ADDON-022 I7. For the same index contents, every KNN returns the same rows (for distinct distances; the order among rows at exactly equal distance, such as duplicate files, may differ) and distances as on the unpartitioned table, except these: `_find_similar_by_embedding`; `_vector_search_clip` with Scene search off; `_vector_search_clip` with Scene search on, a drive and no `file_id_constraint`, on a keyed `vec_clip`; the scene-segment seeds (`scene_segments._seeds`) on a keyed `vec_clip`; `coarse_retrieve`; the text channel of `search()` (`_vector_search_text` and its use of `_scoped_vector_rows`); the two per-file reads of `rag/context.py`; and, in the moved state, every KNN that can return a frame row, which uses the frame KNN of SPEC-ADDON-207. Every DELETE by `embedding_id` removes the vec row.
SPEC-ADDON-022 I9. After a start of this code whose repair did not raise: no vec row has a NULL partition value; on a keyed `vec_clip`, and in `vec_clip_frame`, no row whose file has an `indexed_files` row has a NULL `drive`. A repair that raises loses no vector bytes: every NULL row it had not re-inserted is still present, and the next start repairs it. A NULL row with an `embeddings` row is re-inserted with byte-identical vector bytes (both vectors for `vec_clip_frame`), in that row's derived partition (`frame_text` for a frame-text row, the row's type otherwise; `vec_clip_frame` has none) and, on a keyed `vec_clip` or in `vec_clip_frame`, with its file's drive. A KNN constrained to that partition, and to that drive, can return it.
SPEC-ADDON-025 I2. With Scene search on and no drive, or on an unkeyed `vec_clip`, in the unmoved state, `_vector_search_clip` takes its candidates from the `rrf_candidates` nearest rows of all of `vec_clip`, whatever their type (rows with a NULL partition included). With Scene search on and a drive on a keyed `vec_clip` in the unmoved state, it takes them from the `rrf_candidates` nearest `clip` or `clip_thumbnail` rows whose row drive is the request drive. In the moved state it takes them from the merge of SPEC-ADDON-207 item 7: the `rrf_candidates` best rows of frame KNN and of the `clip_thumbnail` KNN, by score, constrained to the request drive when one is given. Rows with a NULL type, or with a NULL row drive in a drive-constrained KNN, are not candidates. It returns, with their scores, those that are `clip_thumbnail` or `clip` and pass the discard stages. The order of the returned matches is not part of the contract.
SPEC-ADDON-145 I3. For a file whose change frames are intact when the move reaches it, the selection pool (ids, times and order) and the candidate fingerprint read before its commit equal those read after it; after a move in which no file failed, no `clip_change` row and no `vec_clip_change` vector exists; each moved vector is found by a KNN constrained to the `clip` partition of `vec_clip` in the unmoved state, and by frame KNN in the moved state; a file whose move failed keeps all its change frames and its scene candidates unchanged, and the other files are still moved.

## Checked, no action

- **Keeping float32 `vec_clip` and adding the int8 index beside it.** It leaves every other
  reader as it is and keeps rollbacks intact, but it stores each frame's vector three
  times, about 8 GB more. The owner rejected it: production's disk is 256 GB, and Litloft's
  data already takes 50 GB of it.
- **A separate plain table for the float16 vectors.** It measured the same reads, but every
  writer would then keep two tables in step. The auxiliary column keeps a frame in one row.
- **Rescoring from the float32 `vec_clip`.** A read by id from a vec0 vector column walks
  its 1,024-row chunk from the start. 4,096 reads read 6.3 GB on production, so the whole
  float32 partition would have to stay in cache.
- **int8 without rescoring.** The first segment matched 60–77 % of the time.
- **Other int8 scales**, measured with float16 rescoring. A data-derived scale (99.99th
  percentile of |component|, about 241 on production's frames) matched as well as 127.
  127 is kept because it needs no stored state. Two dimensions (242 and 215) sit near
  0.49 and 0.44 in every frame, so finer scales saturate:
  - `127 · √D / 4` (≈ 880) kept the top 30 files 76–91 % of the time;
  - subtracting the mean frame first (scale ≈ 981) kept them 92–96 % of the time.
- **Thinning near-duplicate frames.** Consecutive frames of one video at cosine ≥ 0.95 are
  25 % of videos, 16 % of main and 48 % of private. Thinning cuts the scan's CPU, which
  int8 does not: the scan costs about 2.5 s per million frames. It is a separate change.
- **Deduplicating OCR results, and an inventory of what intelligence stores**
  (`vec_clip_change` at about 2 GB, the frame image cache at 8.7 GB). Separate work.
- **Adding memory to the VM.** Rejected by the owner. Litloft must run where it cannot have
  16 GB to itself.
- **`VACUUM` after the move.** It would return the freed 6 GB to the filesystem, but it
  stops the addon for minutes and needs the database's size again in free disk. It stays
  an operator's choice.
- **The wholesale cache drops while idle.** Their cause (likely OrbStack returning memory
  to macOS) is not established. With the frames at 1.7 GB, a drop costs one re-read of
  about 0.4–0.8 GB, not 3.3 GB.
- **Repairing stale frame drives at startup.** Comparing 2 M frame-table rows with their
  files at every start would catch only the rollback case of section 7, which needs a
  cross-drive move while an older build runs.
- **A moved database whose `vec_clip` is unkeyed.** Reachable only by rolling back past
  SPEC-ADDON-204 and running a CLIP-model change there. Rollbacks that far are out of scope;
  this build's own transitions keep the moved state keyed (item 2).
- **Adding the frame table to `VEC_TABLES`.** The partition migration walks that list and
  expects a float column and a type key; the frame table has neither. It is handled by its
  own functions instead.
