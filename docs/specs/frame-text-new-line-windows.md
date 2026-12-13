# Frame-text vectors from new lines, packed into windows

SPEC-ID: SPEC-ADDON-210
SPEC-ID: SPEC-ADDON-211

Approval: sha256:a2149a3f6b4729521c3901f5df681e3089e82f0549313caaef1e254e73fcfa45 Yuichi Senga 2026-12-14

## Summary

A video's on-screen text (frame OCR, SPEC-ADDON-066) gets one `text_content` vector for
each stored chunk today. A new segment opens whenever anything on screen changes, and
every segment stores everything on screen. A line that stays up, such as a chat panel, a
caption or a menu, is therefore embedded again in every segment of its run.

Measured read-only on production (2026-12-13):

| | |
|---|---|
| `vec_text` rows | 3,906,647, of which 3,075,513 are a video's frame text (79 %) |
| Frame-text characters stored | 238.5 M, one segment ≈ 78 characters |
| Characters in lines not on screen within the previous 60 s | 70.9 M (29.7 %) |
| Windows of those lines, ≤ 60 s and ≤ 1,000 characters each | 242,500 |

The frame-text vectors are already kept out of every cross-file KNN (SPEC-ADDON-203). They
are still read by id, one lookup each:

- by Pickup's drive sweep (`app/pickup/retrieval.py`), which reads every `text_content`
  row of the drive and keeps each file's best-scoring chunk;
- by Pickup's profile (`app/pickup/profile.py`), which takes each file's mean;
- by the debug route `GET /debug/similar/{file_id}` (`routers/similar.py`), which takes
  each file's mean;
- by the single-file question (`rag/file_question.py`). When a video's material is over
  the budget, it ranks each frame-text row by the cosine of the vector whose `chunk_index`
  equals the row's chunk.

They also make up most of what any rebuild of `vec_text` copies, including the int8 and
per-drive rewrites planned next.

This change does two things:

- **SPEC-ADDON-210.** A video's frame-text vectors are built from the lines that are new
  on screen, packed into windows of at most 60 seconds and 1,000 characters. The keyword
  index, the stored read and every flag are unchanged. The single-file question ranks a
  frame-text row by the embedding that covers it. Videos built before this change get their vectors replaced by a background
  backfill. The backfill works from the stored text, with no OCR, and does not touch
  their keyword rows.
- **SPEC-ADDON-211.** sqlite-vec 0.1.6 does not free a deleted row's slot, and an insert
  does not reuse one. This was measured on a copy: deleting 90 % of 20,000 rows left every
  chunk and every vector byte in place, and 5,000 new rows were appended in new chunks. A
  start therefore rewrites `vec_text` when its dead slots are a large share of the table,
  so the backfill actually shrinks what is read. Returning the freed pages to the disk is a
  documented operator step.

It is for the owner, whose library keeps growing with long `.loft` streams. It does not
shorten a cold search: that read is the text partitions, about 835 MB, 91 % of it
`whisper` (see `## Checked, no action`).

## Definitions

- **Segment**: what `frame_text_lines.frame_segments` returns for a video's
  `video_frame_texts` rows. Rows are grouped by (`start_time`, `end_time`), the chunks are
  merged as find merges them, and the result is ordered by `start`.
- **Repeated line** of a segment: as SPEC-ADDON-171 I1 states, a line that an earlier
  segment showed, whose latest `end_time` there is at most 60 s before this segment's
  `start_time`. This is the segment's `repeated` set.
- **New lines** of a segment: the stripped, non-empty `\n`-parts of the segment's merged
  text, in their order. A part in the segment's repeated set is dropped, and so is a part
  equal to an earlier part of the same segment.
- **Piece**: a new line of at most 1,000 characters is one piece. A longer new line is cut
  into consecutive pieces of 1,000 characters, the last one shorter, with no overlap.
- **Windows** of a video: the ordered list that step 2 below builds from its stored
  segments. Each window has a text, a start, an end and a first chunk.
- **Vector rule**: the new nullable column `indexed_files.frame_text_vector_rule`. `2`
  means the row's frame-text vectors are windows. NULL means they were built per chunk, or
  the row has none.
- **Backfill candidate**: an `indexed_files` row, active or not, that meets all of:
  - `frame_ocr_indexed` is true;
  - `frame_text_vector_rule` is NULL or below 2;
  - it has at least one `video_frame_texts` row.
- **Covering embedding** of a frame-text row (a `video_frame_texts` row): among all of the
  video's `text_content` embeddings whose `timestamp_start` is at most the row's
  `start_time`, whatever their vector rule, the one with the latest `timestamp_start`.
  Ties go to the smallest `chunk_index`, then the smallest id. For window embeddings, that
  is the first window opened at that start. A row that starts before every embedding has
  none.
- **Dead slots** of `vec_text`: the sum of `size` over `vec_text_chunks`, minus the number
  of rows in `vec_text_rowids`. Per partition, the same with both restricted to that
  partition's chunks.

## Required items

### 1. Normal flow

**SPEC-ADDON-210, build (A6 of SPEC-ADDON-066).** Every path that writes a video's frame
text vectors goes through `_build_rows`: a fresh read, a re-read, the rebuild-only task and
the `.loft` path. For each of them:

1. Read the video's stored `video_frame_texts` rows, as today.
2. Build the windows. Walk the segments in order, and within each segment its new lines'
   pieces in order, keeping at most one open window. For each piece:
   - If a window is open, the segment's `start` minus the window's start is less than
     60 s, and the window's text plus `\n` plus the piece is at most 1,000 characters:
     append `\n` and the piece. The window's end becomes the larger of its end and the
     segment's `end`.
   - Otherwise: close the open window, and open a new one with the piece, the segment's
     `start` and `end`, and the segment's smallest `chunk_index` as its first chunk.

   When the walk ends, close the open window. A segment with no new lines contributes
   nothing.
3. Call `embed_passages` once, with the window texts in window order.
4. In one transaction, as today:
   - remove the video's `text_content` embeddings and FTS rows;
   - write one `text_content` embedding per window, with:
     - the vector returned for that window's text;
     - `vector_table` = `vec_text`, partition `frame_text`, `page` null;
     - `chunk_index` = the window's first chunk;
     - `timestamp_start` and `timestamp_end` = the window's start and end;
     - `content_preview` = the first 200 characters of the window text;
     - id `txt_<file_id>_<chunk_index>_<ordinal>`, where `<ordinal>` is the window's
       0-based position in the video's windows as 8 lowercase hex digits. Ids are
       therefore unique and sort in window order among windows of one `chunk_index`;
   - write the `fts_text_content` rows exactly as today, one per stored chunk with its own
     `chunk_index`, page null and text;
   - set `frame_ocr_indexed` true and `frame_text_vector_rule` to 2.

**SPEC-ADDON-210, backfill.** A loop started in the lifespan after the index manager, like
the IDF backfill. It does nothing when `INTELLIGENCE_SEARCH_DB_PATH` is set.

1. Collect the backfill candidates. Log `frame text vector backfill: start files=<n>` when
   there are any.
2. For each candidate, one at a time:
   1. Wait while the indexing queue is paused. The wait returns as soon as the stop event
      is set.
   2. Build its windows (steps 1–3 above).
   3. In one transaction:
      - re-read the row, and skip it if it is no longer a backfill candidate (a build or a
        re-read got there first);
      - otherwise remove its `text_content` embeddings and their `vec_text` rows;
      - write the windows' embeddings as in step 4;
      - set `frame_text_vector_rule` to 2.

      Nothing else is written: no FTS row and no other flag.
3. A candidate whose embedding or write fails is logged as `frame text vector backfill:
   failed for <file_id>: <exception type>` and left as it was. The loop moves to the next
   candidate, and the next start retries it.
4. When a pass that had candidates ends, log `frame text vector backfill: done files=<n>
   failed=<m>`. A pass with no candidates logs nothing. The loop then ends. Every later
   build writes rule 2 itself, so no new candidate appears.
5. If collecting the candidates raises, log `frame text vector backfill: failed` with the
   exception. The loop ends, and the next start tries again.
6. The lifespan's shutdown cancels the loop the way it cancels the IDF backfill. The
   worker thread checks a stop event before each file, and before it begins each write
   transaction. An encode that is already running finishes, but no write transaction
   begins after the stop. One that began before it may commit.

**SPEC-ADDON-211, compaction.** At start, inside `init_search_db` right after the
frame-text split (`rebuild_frame_text_split`), before the addon answers:

1. Skip when `INTELLIGENCE_SEARCH_DB_PATH` is set, or when the frame-text split marker is
   absent (the split itself rewrites the table).
2. Count the allocated slots (sum of `size` in `vec_text_chunks`, a few thousand rows) and
   the live rows (`COUNT(*)` of `vec_text_rowids`, one scan of about 170 MB on
   production). Rewrite only when the dead slots are at least 100,000 and at least 10 % of
   the allocated slots.
3. Check free disk the same way the split does: the live rows × dimension × 4 bytes,
   times `_FREE_SPACE_FACTOR`. If too little is free, log `vec text compact: not enough
   free disk: free=<n> required=<n>` and return.
4. In one transaction, rewrite `vec_text` with the split's copy (`_rebuild`). Each live row
   keeps its id and vector bytes, and its partition is the derived partition. Write
   nothing else.
5. Checkpoint the WAL with `TRUNCATE` after the commit, and after a rollback.
6. Log `vec text compact: start rows=<live> dead=<dead>` before the rewrite, then either
   `vec text compact: done rows_copied=<n> elapsed=<s>` after the commit, or
   `vec text compact: failed` with the exception after a rollback. If counting or the
   disk check raises before any transaction, log `vec text compact: failed` with the
   exception, write nothing, and let startup continue.

**Operator steps (documented in `docs/addons/intelligence.md`).**

1. After `frame text vector backfill: done`, restart the intelligence service once
   (`docker compose restart intelligence`). That start compacts `vec_text`, from about
   3.9 M slots to about 1.1 M on production.
2. Optionally, return the freed pages to the disk:
   1. `PRAGMA freelist_count` × `PRAGMA page_size` tells how much would be returned.
   2. Check that the disk holding `data/` has free space of at least the size of
      `search.db` minus that amount, plus headroom for the core database, which keeps
      running.
   3. Stop the intelligence service.
   4. Run the copy through the service's own mounts, where the intelligence data
      directory is `/intelligence-data`:

      ```
      docker compose run --rm --no-deps --entrypoint python intelligence -c \
        "import sqlite3; sqlite3.connect('/intelligence-data/search.db').execute(\"VACUUM INTO '/intelligence-data/search.db.compact'\")"
      ```

      The image has no `sqlite3` command. Opening the database replays any committed WAL,
      so the copy holds everything committed. The copy is written on the data disk, not
      in the container's temporary directory, and needs no sqlite-vec extension. This was
      measured on a vec0 database: the copy kept every row, answered a KNN, and passed
      `integrity_check`.
   5. In `data/addons/intelligence/`, move `search.db`, `search.db-wal` and `search.db-shm`
      (those that exist) aside together. Move `search.db.compact` to `search.db`, start
      the service, and delete the old files once the addon answers searches.

On production the expected sequence is:

1. Deploy. The backfill starts on about 16,000 videos.
2. The backfill runs for roughly an hour of embedding: 243 k windows, 71 M characters. It
   runs alongside the queue, encoding in parallel with it, and stops starting files while
   the queue is paused.
3. Restart once. The compaction runs.

A restart during the backfill may already compact if the thresholds hold. The backfill
then continues where it stopped. What it later supersedes is compacted at a following
start once it reaches 10 % of the table.

### 2. Failure cases

- Embedding fails during a build: nothing is written. The old rows and `frame_ocr_indexed`
  false stay, and the next run builds again from the stored text (SPEC-ADDON-066 I3).
- Embedding or the write fails during the backfill: that file's rows and vector rule stay
  as they were. The loop continues, and the next start retries the file.
- A build or a re-read of the same file runs while the backfill is working on it. The
  backfill's transaction finds that the row is no longer a candidate and writes nothing.
- The process stops during the backfill: the open transaction rolls back, and the next
  start collects the remaining candidates.
- The compaction finds too little free disk: it logs the refusal, leaves `vec_text` as it
  was, the addon starts, and the next start tries again.
- The compaction raises partway: the transaction rolls back and the WAL is checkpointed,
  with the same outcome as too little free disk.
- The addon stops during compaction: SQLite rolls the transaction back at the next open,
  and that start compacts again.

### 3. States

Per row, the vector rule:

| `frame_text_vector_rule` | Meaning |
|---|---|
| NULL | Per-chunk vectors (built before this change), or no frame-text vectors at all |
| 2 | Window vectors, written by a build or by the backfill |

- NULL → 2 is the only transition, by a build or by the backfill.
- A row without stored frame text stays NULL and is never a candidate.
- The existing flags (`frame_ocr_read`, `frame_ocr_indexed`, `frame_ocr_rule`) are never
  changed by the backfill.
- After a rollback to an older build: that build does not know the column. A video it
  builds gets per-chunk vectors while the column keeps whatever it held. When this build
  starts again, a video whose column is already 2 keeps per-chunk vectors until its next
  build. A mixed database works for every reader. Under per-chunk vectors, the
  single-file question's covering-embedding lookup gives every chunk of a segment the
  vector of that segment's first chunk, because all chunks of a segment share its start.
  For a one-chunk segment this is today's ranking.

Per database: `vec_text` moves between dense and sparse as rows are replaced or removed.
The compaction moves it from sparse back to dense at a start.

### 4. Data read and written

| Store | Read / written |
|---|---|
| `video_frame_texts` | Read. Unchanged |
| `video_frame_lines` | Not touched |
| `embeddings` (`text_content` of videos) | Written: replaced per video by the windows |
| `vec_text` | Written: replaced per video by the windows. Rewritten whole by the compaction |
| `fts_text_content`, `fts_text_content_word` | Rewritten by a build as today. Not touched by the backfill |
| `indexed_files.frame_text_vector_rule` | New nullable column. Written by a build and by the backfill |

The migration only adds the nullable column. An older build opens the database and
ignores the column.

### 5. External services

None. Embedding is the local text model the build already uses. No OCR engine is called.

### 6. Authorization

None. These are background indexing and startup steps with no request and no viewer. The
drive boundary is unchanged: the windows belong to the video's own rows.

### 7. Effect on existing features

- **Keyword search, exact search, find, hit place, drive Ask, citations.** They read
  `fts_text_content` or `video_frame_texts` per stored chunk, and both are unchanged. A keyword `screen_text` passage takes its times from
  `video_frame_texts` through the FTS `chunk_index`. Frame-text vectors are already out of
  the cross-file KNNs and out of Ask's per-file reads (SPEC-ADDON-203 I1, I3, I11).
- **The single-file question.** The rows it can send, their text, the repeated-line
  filter (SPEC-ADDON-171) and the budget are unchanged. Only the ranking used when a video
  is over the budget changes: a frame-text row now scores by its covering embedding's vector
  instead of its own chunk's. A row covered by no window ranks after every embedded row, as
  an unembedded row does today. A video within the budget is sent whole, as today.
- **Indexing status, find's `indexed`, pending counts, the `.loft` download backlog,
  outdated re-reads.** No flag changes and no task is queued, so all of these are
  unchanged.
- **Pickup's drive sweep.** It scores each chunk and keeps each video's best. The best
  becomes "the best window of new lines" instead of "the best full-screen segment". A
  persistent chat panel or menu that was in every segment no longer dominates a video's
  score. Ranking among videos can shift, and the sweep reads about 13× fewer vectors.
- **Pickup's profile and the feed rebuild.** The profile's mean now weighs each line about
  once, instead of once per segment it stayed up for. `arrival_stamp` counts a drive's
  video `text_content` embeddings, so it changes with every backfilled video. During the
  backfill, every viewer's feed is rebuilt on each sweep.
- **`GET /debug/similar/{file_id}`.** It averages the same vectors, with the same change
  in weighting. `find_similar` for a video uses `clip_thumbnail` and `tfidf_keywords` and
  is unchanged.
- **CPU.** The embedder takes its lock only to load the model, so the backfill's encodes
  run in parallel with the queue's encodes and with query embedding. For about an hour,
  indexing and the first step of a search compete for the CPU.
- **The planned int8 and per-drive `vec_text` rewrite.** It will copy about 1.1 M rows
  instead of 3.9 M.

### 8. Error behavior

The operator sees log lines only:

- `Frame text embedding failed for <id>` and `Frame text row write failed for <id>`, as
  today;
- `frame text vector backfill: start files=<n>` and `done files=<n> failed=<m>`;
- `vec text compact: start …`, `done …` and `not enough free disk: free=<n>
  required=<n>`;
- `frame text vector backfill: failed for <file_id>: <type>` per failed file, and
  `frame text vector backfill: failed` when collecting candidates raises;
- `vec text compact: failed` with the exception after a rolled-back compaction.

A viewer sees no error.

### 9. User-visible behavior

- In the Index details dialog (`GET /files/{id}/index-details`), a video's `text_content`
  list shows the windows. There are fewer items, their previews hold only new lines, and
  their spans are longer. Several items can share one start when a long line was cut into
  pieces.
- Pickup's order can change, as section 7 states.
- For an over-budget video, the single-file question can send different frame-text rows,
  as section 7 states.
- During the backfill, searches and indexing can be slower while both encode.
- The start that compacts `vec_text` takes longer before the addon answers: about a
  minute for 1.1 M rows, against ten minutes for the 3.9 M-row split.
- Nothing else changes for a viewer: search results, find, drive Ask and index status
  are as before.

### 10. Non-functional

- **Time.** The backfill embeds about 243 k windows (71 M characters). Its writes delete
  and insert embeddings by `file_id`, which is indexed, and never touch FTS.
- **Disk.**
  - The compaction needs free disk of four times the live text vectors, about 4.5 GB for
    1.1 M rows.
  - `search.db` does not shrink without the operator step, and the freed pages are reused
    by later indexing.
  - `VACUUM INTO` needs about the live size of `search.db` on the data disk.
- **Memory.** The compaction raises the page cache the same way the split does. The
  backfill holds one video's windows and vectors at a time.
- **Concurrency.** The compaction runs before the addon answers, so no reader competes
  with it. The backfill holds the write transaction for one video at a time, and re-checks
  candidacy inside it. Its encodes are not serialised with other encodes.
- **Privacy and cost.** No change. Nothing leaves the host.

## Touch points

- `addons/intelligence/app/workers/frame_ocr.py`: `_build_rows` builds the windows and
  sets the vector rule. The FTS write is unchanged.
- `addons/intelligence/app/frame_text_lines.py`: read for segments and repeated lines; a
  helper for the ordered new lines may be added.
- New module `addons/intelligence/app/frame_text_backfill.py`: the backfill loop.
- `addons/intelligence/app/rag/file_question.py`: frame-text rows take their covering
  embedding's id instead of `by_chunk`.
- `addons/intelligence/app/main.py`: starts the backfill loop after the index manager and
  cancels it at shutdown.
- `addons/intelligence/app/models.py` and `addons/intelligence/app/database.py`: the
  nullable column, its add-column migration, and wiring the compaction into
  `init_search_db`.
- `addons/intelligence/app/vec_partition.py`: the compaction, reusing `_rebuild`,
  `_checkpoint`, `_FREE_SPACE_FACTOR` and `_SPLIT_CACHE_KIB`.
- `addons/intelligence/app/workers/embedder.py`: `embed_passages`, read only.
- Tables: `embeddings`, `vec_text`, `fts_text_content`, `fts_text_content_word`,
  `indexed_files`, `video_frame_texts` (read).
- `addons/intelligence/tests/`: tests for both SPEC-IDs.
- `docs/addons/intelligence.md`: the backfill log lines, the restart after it, the
  compaction log lines, and the `VACUUM INTO` procedure.
- Rules passed through:
  - `.claude/rules/design-decisions.md`, "Transcript Refine": a picture's OCR lines are
    never corrected, and frame text is rebuilt from stored text with no engine.
  - `.claude/rules/backend-conventions.md`, "Database migrations": add a nullable column
    only.
- No protected path is edited.

## Invariants

I1. After a build or a backfill of a video:

- the texts passed to `embed_passages` are exactly its windows' texts, in window order;
- its `text_content` embeddings are exactly one per window, and each holds the vector
  returned for its window's text;
- each has the window's start and end, the window's first chunk as `chunk_index`, the
  first 200 characters of the window text as `content_preview`, partition `frame_text`,
  and `page` null.

No window spans 60 s or more from its first segment's start to its last segment's start,
and none holds more than 1,000 characters. A video with no new lines has no
`text_content` embeddings.

I2. Every new line of every segment of at most 1,000 characters appears whole in exactly
one window. A longer one appears as its pieces, in order, in consecutive windows. No
window holds a part that is a repeated line of the segment it came from.

I3. A build or a backfill leaves the video's `video_frame_texts` and `video_frame_lines`
byte for byte as they were. After a build, `fts_text_content` equals the stored chunks
(`chunk_index`, page null, text). Find, exact search, keyword search passages and drive
Ask return for the video what they returned before this change.

I4. Every build that writes a video's `text_content` embeddings sets its
`frame_text_vector_rule` to 2 in the same transaction.

I5. The backfill writes a file only if, inside its write transaction, the file is still a
backfill candidate. It writes only that file's `text_content` embeddings, their
`vec_text` rows and `frame_text_vector_rule`. It does not change:

- any FTS row;
- `frame_ocr_read`, `frame_ocr_indexed` or `frame_ocr_rule`;
- any other file's rows.

It calls no OCR engine, starts no file while the queue is paused, and does nothing with
`INTELLIGENCE_SEARCH_DB_PATH` set.

I6. A backfill whose embedding or write fails for a file leaves that file's embeddings,
`vec_text` rows and `frame_text_vector_rule` as they were, and goes on to the next
candidate. A later start collects the file again. When the backfill ends without a
failure, no backfill candidate remains.

I7. A start rewrites `vec_text` exactly when all of these hold:

- its dead slots are at least 100,000;
- its dead slots are at least 10 % of its allocated slots;
- the split marker is present;
- `INTELLIGENCE_SEARCH_DB_PATH` is unset;
- the free disk is at least `_FREE_SPACE_FACTOR` × live rows × dimension × 4 bytes.

The rewrite writes no table other than `vec_text`. After it commits:

- `vec_text` holds the same embedding ids with the same vector bytes as before, minus
  orphans;
- each row is in its derived partition;
- every partition has fewer dead slots than the table's chunk size.

A rewrite logs `vec text compact: start` and then either `vec text compact: done` on
commit, or `vec text compact: failed` on rollback. A start that does not attempt a rewrite
logs no compaction line, except the free-disk refusal and `vec text compact: failed` when
counting or the disk check raises.

I8. A compaction refused for free disk, or one that fails at any step, leaves `vec_text`
row for row and slot for slot as it was. The addon still finishes starting, and the next start
evaluates the compaction again. On return from a rewrite or a failed one, the `-wal` file
is 0 bytes when no other connection holds a read transaction.

I9. In the single-file question, each frame-text row's embedding id is its covering
embedding's id, or none when no embedding covers it. For a video over the budget, rows are
ranked by the cosine of those vectors, rows with equal cosines in file order, and
uncovered rows after every embedded row in file order. The rows sent, their text, the
repeated-line filter, the budget, `partial` and the citations are otherwise those of
SPEC-ADDON-171 I2–I4 as revised by SPEC-ADDON-174 and SPEC-ADDON-182.

I10. The migration adds `frame_text_vector_rule` as a nullable column. Running it twice
changes nothing, and it leaves every existing row's value NULL. An older build's
`_build_rows` and search both work on the migrated database.

I11. The backfill loop is cancelled at shutdown, including while the queue is paused. No
backfill write transaction begins after the stop event is set.

I12. No cross-file text KNN returns a result whose only support is a frame-text vector
(SPEC-ADDON-203 I1 and I3 keep holding over window rows).

## Revises

SPEC-ADDON-066 I2. After a successful read and build, a video has `frame_ocr_read` and
`frame_ocr_indexed` true. It has one `video_frame_texts` row per chunk of its segments:

- a segment starts at a read frame whose text is non-empty and unequal to the open
  segment's;
- read frames with equal text continue it;
- it ends at the next read frame that does not continue it, or at the last decoded frame
  plus 1 s;
- its text is chunked at 1000/200, with `chunk_index` in time order.

The video's `fts_text_content` rows are exactly those chunks. Its `text_content`
embeddings are the windows SPEC-ADDON-210 defines: partition `frame_text`, `page` null,
ids `txt_<file_id>_<chunk_index>_<ordinal>`. It has no earlier rows. Between A5 and A6 the
video has no `text_content` rows at all.

SPEC-ADDON-203 I10. A start with the split marker present runs no frame-text split. The
split copies no `vec_text` row, changes none, and logs no `frame text split` line. At such
a start, `vec_text` is rewritten only by the compaction of SPEC-ADDON-211. A committed
unpartitioned-to-partitioned migration that rebuilt `vec_text` leaves the marker present,
and one that rebuilt only other tables leaves it as it was.

SPEC-ADDON-022 I2. If the migration raises or the process dies at any point before it
commits, both tables keep their pre-migration schema and every row, and no `*_migrate`
table remains. This includes a failure after the old table was dropped. A later start
migrates from that state.

A start whose tables are already partitioned copies nothing in the partition migration,
changes no row, and logs no partition-migration line. Other rebuilds may copy at such a
start:

- the separate frame-text split rebuild (SPEC-ADDON-203) may copy `vec_text` once;
- the drive rebuild (SPEC-ADDON-204) may copy `vec_clip` once;
- the frame move (SPEC-ADDON-207) may copy `vec_clip`'s non-frame rows and move its frame
  rows once, and again for stragglers;
- the compaction (SPEC-ADDON-211) may copy `vec_text` at any start where its dead-slot
  thresholds hold.

When only one table is unpartitioned, the other table's rows are unchanged. When the
free-space check refuses, nothing is written. After `init_search_db` on a fresh database,
or after a dimension or model migration rebuilt a table, both tables are partitioned,
`vec_clip` carries the `drive` key, and the partition migration copied nothing.

SPEC-ADDON-171 I4. Ask's budget, fitting and `partial` are those of SPEC-ADDON-053 step 4
(with SPEC-ADDON-081 step 5), applied to the filtered rows. Its ranking is that one, except
that a frame-text row is ranked by its covering embedding's vector (SPEC-ADDON-210). A video
whose filtered rows total at most the passage budget is sent whole, with `partial` false.

SPEC-ADDON-053 I2. When the file's chunk text, after a video's repeated frame-text lines
are removed as SPEC-ADDON-171 states, totals at most the passage budget
(`rag.file_question_max_chars` minus the characters of the history turns sent), all chunks
are sent in file order and `partial` is false. Otherwise the passages total at most the
passage budget, chosen by the ranking and fitting rule of 053 step 4 with the ranking text
of SPEC-ADDON-081 step 5, sent in file order, and `partial` is true. In that ranking a
video's frame-text row takes the vector of its covering embedding (SPEC-ADDON-210), not the
`text_content` row with the same `chunk_index`. SPEC-ADDON-174 and SPEC-ADDON-182
requested passages are not counted in that budget and are bounded by their own caps.

SPEC-ADDON-171 I7. Transcript chunks, documents, pictures, audio, Visual Index scenes, and
every frame-text row or hit of a video in which no line is repeated are returned or sent
exactly as before SPEC-ADDON-171, except that an over-budget single-file question ranks
frame-text rows by their covering embeddings (SPEC-ADDON-210).

## Checked, no action

- **Rebuilding old videos by resetting `frame_ocr_indexed`** and letting the queue run the
  rebuild-only task. This was the first draft, and the design review found four problems:
  - Every build rewrites the video's FTS rows. Deleting FTS rows by `file_id` scans the
    whole FTS table, which is tens of thousands of full scans for 16,000 videos.
  - Find's `indexed` and the index status would flip for every video.
  - Under `manual` and `false`, the counts would drop with nothing shown as pending.
  - Backlog `.loft` downloads would wait for the whole rebuild.

  The backfill avoids all four.
- **Shrinking the keyword index (FTS) too.** Find, exact search, keyword passages, hit
  place (line boxes) and citations map an FTS row's `chunk_index` to its stored segment.
  Packing FTS rows would move their times and boxes. FTS is read through its term index,
  not scanned whole, so it is not on the cold path.
- **Deleting `video_frame_texts` or `video_frame_lines` duplicates.** They are the stored
  read that every reader and every rebuild works from. Rewriting them would need OCR again
  or a change in what the rows mean, which the backend conventions forbid without a named
  break.
- **Compacting when the backfill finishes**, instead of at the next start. A rewrite takes
  the write lock for about a minute while viewers search. Startup is where the split and
  the partition migration already do this. The operator restarts once, as documented.
- **Automatic `VACUUM`.** It needs free disk of the live database (about 27 GB today) and
  an exclusive lock for minutes. Freed pages are reused by later indexing and are never
  read by a search.
- **`chunk_text` overlap for long text.** Pieces are cut with no overlap, so every new line
  is in one window. A window's vector feeds a mean or a best-of, and no reader shows its
  text beyond the debug preview.
- **`vec_clip_change`** (0 rows, 662,528 slots, 2.0 GB on production). It is not read by
  any search and is not part of this change. A later change can extend the compaction to
  it.
- **SPEC-ADDON-134 I3** refers to the `text_content` embeddings that SPEC-ADDON-066 I2
  defines. With the revision of 066 I2 above it reads correctly, so it is not revised
  separately.
- **A cold-search speed-up.** The cold read of a search is the text partitions, about
  835 MB, 91 % of it `whisper`. This change does not shrink them. The int8 and per-drive
  rewrite that follows targets that read.
- **A compaction that moves a row whose `file_type` changed since its write.** `_rebuild`
  re-derives each row's partition, as the split does (SPEC-ADDON-203 I4). A `.loft` has
  `file_type = 'video'`, so its windows stay in `frame_text`.
- **The order in Index details of pieces that share a start.** The dialog orders by
  `timestamp_start` only, so pieces of one long line can appear in any order among
  themselves. It is a diagnostic list, and the pieces carry their text.
- **Serialising the backfill's encodes** with the queue and with query embedding. A shared
  lock would make a search's query embedding wait behind a video's whole batch of windows.
  Running in parallel slows both for about an hour, once.
- **The cost of the compaction check at every start**: one scan of `vec_text_rowids`,
  about 170 MB on production. This is accepted, as the split's own count at its first
  start was.
