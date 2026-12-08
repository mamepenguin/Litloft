# Frame text out of the cross-file text vector scan

SPEC-ID: SPEC-ADDON-203

Approval: sha256:82bd579620b138b02a90ce2523232938b77fe8ef93cace2b2213b5dbe90fb2a0 Yuichi Senga 2026-12-08

## Summary

Semantic search on production takes 6–15 s. Measured on 2026-12-08 (read-only, inside the
running intelligence container): `vec_text` holds 3.86 M rows, 3.04 M of them a video's
on-screen text (`text_content` rows of `file_type = 'video'`: 2.29 M from YouTube `.loft`
references read since 2026-11-19, 0.75 M from native videos). Frame text shares the
`text_content` partition with documents (26,638 rows) and pictures (7,045 rows), so every
cross-file KNN that touches that partition — the default search's unconstrained scan
included — reads about 3 GB of vectors. `search.db` is 27 GB against the VM's 8 GB of RAM,
so the scan reads from disk and evicts the pages the other channels need.

| Measured on production | Time |
|---|---|
| `/search` end to end, main and videos, 12 queries | 6.1–15.5 s |
| unconstrained `vec_text` KNN (k=50) | 11.1 s cold, 3.6 s warm |
| `text_content` partition KNN | 21.4 s cold, 6.8–7.1 s warm |
| `whisper` partition KNN | 2.2 s cold, 0.18–0.28 s warm |
| `metadata`, `tfidf_keywords`, `clip_thumbnail` partition KNN | ≤ 0.03 s warm |
| image leg alone (`_vector_search_clip`) | 0.3–0.7 s warm; 8 s when its `embeddings ⋈ indexed_files` pages were evicted |
| `/search` with the text KNN limited to the non-`text_content` partitions | 0.4–1.5 s (one cold 7.3 s) |

This change gives a video's frame-text vectors their own `vec_text` partition,
`frame_text`, and keeps them out of every cross-file text KNN. Frame text stays searchable
by keyword (FTS), and the per-file readers that use its vectors by id keep them. It is for
the owner, who searches a library that the link-reference backlog keeps growing.

What is lost was measured by simulating the change (12 queries, limit 50): video results
that were there only through a frame-text vector were mostly incidental on-screen text — a
single 「食」 in a frame matching 料理 (21 of 29 lost on videos), or a passing 「先生」 in a
caption. They are replaced by whisper and thumbnail matches. Queries with no frame-text
vector hits were unchanged (5 of 12).

## Definitions

- **Frame-text row**: an `embeddings` row with `embedding_type = 'text_content'` whose file
  has `indexed_files.file_type = 'video'`, and its `vec_text` row.
- **Derived partition** of an `embeddings` row: `frame_text` for a frame-text row;
  otherwise its `embedding_type`. An `embeddings` row with no `indexed_files` row is not a
  frame-text row.
- **Text partitions**: `metadata`, `whisper`, `text_content`, `tfidf_keywords`,
  `vision_description` — every type a `vec_text` writer produces except `frame_text` and
  `video_visual_scene`.
- **Split marker**: the `index_meta` row `vec_text_frame_split` = `1`.
- **Split** state: the marker is present. **Mixed** state: it is absent.

## Required items

### 1. Normal flow

Search (every caller of `search()` — `/search`, `/search` POST with `filter`, smart
folders, MCP `semantic_search`, Ask's retrieval with `file_id_scope` or
`file_id_constraint`):

1. In the split state the text vector channel asks each text partition for its `limit`
   nearest rows (and `video_visual_scene` too when the caller opts in), as one `IN (…)`
   constraint or one `=` KNN per partition. It never asks `frame_text` and never runs a KNN
   without a partition constraint.
2. It drops every frame-text row among the candidates (by the file's current
   `file_type`), merges by distance, and cuts to `limit`. This merged list is the text
   channel's *vector candidates*. The gap, CV and margin gates run on it, except that the
   scoped path keeps gap and CV off as today.
3. The scoped path (`_scoped_vector_rows` as used by the text channel) leaves frame-text
   rows out of the count that chooses between its exact read and its widened KNN
   (`_SCOPE_EXACT_ROWS`), and out of the exact read. Its widened KNN asks the text
   partitions as in step 1 in the split state and runs unconstrained in the mixed state;
   in both it drops frame-text rows with the out-of-scope rows before cutting to `limit`.
   SPEC-ADDON-047 I4 (both paths give the same candidates where the widened KNN reaches the
   candidate count) still holds. Its use by `coarse_retrieve` and by the CLIP channel is
   unchanged.
4. In the mixed state the text channel runs today's unconstrained KNN and then step 2.
   Search gives the split state's results less any document or picture row crowded out by
   frame-text rows, at today's cost.
5. The keyword channels, the image channel, ranking, cutoffs and passages are unchanged. A
   frame-text keyword hit still reaches a result and its 「画面内の文字」 passage.

Other cross-file text KNNs:

6. "Similar" for a document (`_find_similar_by_embedding`, `text_content`) and the image
   query's documents leg (`_drive_text_neighbours`) keep asking the `text_content`
   partition. In the split state it holds no frame text, so they reach documents and
   pictures without passing 3 M video rows.
7. Ask's two per-file reads in `rag/context.py` (`_fetch_document_chunks_by_vector`,
   `_fetch_transcript_chunks_by_vector`) keep their global KNN with the same `k`, then the
   file filter, but constrain the KNN to the `text_content` and `whisper` partition
   respectively. Today the global KNN ranks 3.86 M rows and keeps at most 200, so it rarely
   reaches the candidate file and the rescue is effectively off. Constrained to about 33 K
   `text_content` rows or 0.75 M `whisper` rows, it reaches the file far more often: the
   document and transcript rescue starts working as written. Frame text is not read by
   meaning here, so a video whose only frame-text match was a vector match gets no
   frame-text snippet in the drive-wide Ask.

Writing:

8. The frame-text builder (`frame_ocr._build_rows`) writes its rows to `frame_text`. Every
   other writer keeps writing to its `embedding_type`. `repair_unkeyed_rows` and the
   unpartitioned-to-partitioned migration (`vec_partition._rebuild`) assign the derived
   partition. `rekey_vector` keeps taking the partition from its caller, so the
   clip→clip_thumbnail rebrand, which rekeys before it updates `embeddings`, still yields
   `clip_thumbnail`. `embeddings.embedding_type` stays `text_content`, so the
   readers keyed on it (passage kinds, citations, find, Ask file context, pickup, the
   model-change purge) are untouched.

Split rebuild (once, at startup, in `init_search_db`):

9. Order: after `_migrate_vec_text_if_needed`, `_create_vec_tables` and
   `_migrate_vec_partition_if_needed`; before `repair_unkeyed_rows` and
   `cleanup_orphaned_embeddings` in `main.py`.
10. Skipped when the marker is present, and when `INTELLIGENCE_SEARCH_DB_PATH` is set (the
    eval harness's frozen snapshot is never migrated).
11. Otherwise it checks free disk (the `_FREE_SPACE_FACTOR` rule), then in one transaction
    copies `vec_text` through a plain staging table, drops and recreates it, and copies
    every row back with its derived partition, and writes the marker as the transaction's
    last statement. After commit it checkpoints the WAL with `TRUNCATE`. On an empty
    `vec_text` it copies nothing and writes the marker.
12. The unpartitioned-to-partitioned migration, which now derives `frame_text` itself,
    writes the marker inside its transaction when `vec_text` is one of the tables it
    rebuilds, and not otherwise. A text-model change that drops and refills
    `vec_text` leaves the marker; the refill writes to derived partitions (step 8).

### 2. Failure cases

- Not enough free disk: nothing is written, an ERROR logs free and required bytes, the
  rebuild returns without raising, the addon finishes starting in the mixed state, and the
  next start tries again. (Unlike `vec_partition._migrate`, which raises.)
- Error during the rebuild: rollback, WAL checkpoint, ERROR log with the exception, no
  raise, no marker; the next start tries again.
- Process killed before commit: SQLite rolls back on the next open; no marker; the next
  start tries again.
- A `vec_text` row whose `embeddings` row is missing: dropped by the copy and counted as an
  orphan in the end log, as the partition migration does.
- A partition with no rows: its KNN returns nothing; the merge uses the others.

### 3. States

| State | Marker | Where frame text is | Text channel |
|---|---|---|---|
| Mixed | absent | `text_content` (and `frame_text` for rows built after this version) | unconstrained KNN, frame text dropped |
| Split | present | `frame_text` | per-partition KNN, frame text dropped |
| Split with leftovers | present | mostly `frame_text`; some in `text_content` | per-partition KNN, frame text dropped |

- Mixed → Split: a committed rebuild and the marker write, or a committed
  unpartitioned-to-partitioned migration.
- Split → Split with leftovers: only an older addon build writing frame text, or an older
  build's text-model refill (which puts all frame text back in `text_content`). Search
  stays correct; the `text_content` KNN pays for the leftovers again. Nothing detects it.
- This build never moves Split → Mixed.

### 4. Data read and written

- `vec_text`: rewritten once by the rebuild (same ids and vector bytes, minus orphans; new
  partition values for frame-text rows); written by the existing writers; read per
  partition by the cross-file KNNs and by id by per-file readers.
- `index_meta`: the marker, written in the rebuild's transaction; read at startup and by
  the text channel to choose its KNN.
- `embeddings`, `indexed_files`: read (derived partition, the frame-text filter). Not
  written.
- Every other table, `video_frame_texts`, `video_frame_lines` and `fts_text_content`
  included: not read or written by the rebuild.

### 5. External services

None. Everything is inside the intelligence container and its SQLite file.

### 6. Authorization

None changed. `/search` keeps the drive scope from `X-Lit-Drive` and the proxy's policy
checks; the rebuild has no caller.

### 7. Effect on existing features

- Default search, Ask retrieval (recall mode), smart folders, MCP `semantic_search`, scene
  search: frame text ranks by keyword only (item 9).
- "Similar" for a document: video frame text no longer appears as a neighbour; documents
  and pictures still do.
- Image query's documents leg: the same documents where the drive's documents lay within
  the 4,096 nearest `text_content` rows before; it can now reach documents that frame-text
  rows pushed past that cap. Faster.
- Drive-wide Ask context: the document-chunk and transcript-chunk vector rescue now
  returns chunks for more candidates, so the context sent to the LLM gains those chunks and
  shares the per-file budget with them; frame text is not vector-rescued.
- One-file Ask, the find bar, exact search, citations, pickup: read frame-text vectors or
  rows by id or by `embeddings.embedding_type`; unchanged.
- Older addon builds against a split `vec_text` (rollback by checkout): their unconstrained
  KNN still sees every row; their `text_content`-partition KNNs no longer see frame text,
  which they discard or which only added noise. `repair_unkeyed_rows` in either build
  touches only NULL-partition rows.
- Eval harness: its snapshot stays mixed. It holds no frame-text rows (0 of 4,686
  `vec_text` rows), so the mixed and split paths give it the same candidates.

### 8. Error behavior

The operator sees log lines only: `INFO` at the start of the rebuild (row count, estimated
bytes) and at the end (rows copied, orphans dropped, elapsed seconds); `ERROR` when the
rebuild is skipped for disk or rolled back. The viewer sees nothing new; while the rebuild
runs, intelligence is not yet healthy and search answers as an addon that is starting.

### 9. User-visible behavior

- Search answers in about a second instead of 6–15 s (item 10).
- A video found today only because a word of its on-screen text is *close in meaning* to
  the query is no longer listed. A video whose on-screen text *contains* the query is still
  found through the keyword channel, under the same candidate limit as any keyword hit, with
  its 「画面内の文字」 passage.
- Ordering among the remaining results can change: frame-text vectors no longer take part
  in score normalisation and the gates, and `video_visual_scene` rows (74 on production)
  no longer reach the gate input when the caller has not opted in.
- Ask over a drive can quote more document and transcript passages that match the
  question in meaning, and answers can change accordingly.
- After upgrading, the first start of intelligence takes longer once, while `vec_text` is
  rebuilt.
- `docs/addons/intelligence.md` says that a video's on-screen text is matched by keyword in
  search and Similar, and states the one-time rebuild: its disk need and that it delays the
  first start.

### 10. Non-functional

- Latency target, checked on production after deploy with the same direct `/search` probe
  as the table above, unfiltered and with a `filter`: warm queries under 2 s.
- The rebuild copies about 4 GB of vectors (3.86 M × 256 × 4 bytes) and needs
  `_FREE_SPACE_FACTOR` × that free (16 GB; production has 33 GB). It blocks intelligence
  startup once. Its duration is measured before deploy on a generated `vec_text` of
  production's row count and dimension, and stated in the PR. `search.db` does not shrink;
  the freed pages are reused, and `VACUUM INTO` stays the way to shrink it.
- The column meaning change that `backend-conventions.md` requires a spec to name:
  `vec_text.embedding_type` (the partition value) no longer always equals
  `embeddings.embedding_type`. Older builds tolerate it (item 7). `embeddings` columns keep
  their meaning.
- No change to what is embedded, so no change to embedding cost or to what is sent to an
  LLM.

## Touch points

- `addons/intelligence/app/vec_partition.py` — derived partition, `_rebuild`, `rekey_vector`, `repair_unkeyed_rows`, the split rebuild
- `addons/intelligence/app/database.py` — calling the split rebuild in `init_search_db`, the marker
- `addons/intelligence/app/workers/metadata.py` — `_store_embedding` takes the partition
- `addons/intelligence/app/workers/frame_ocr.py` — `_build_rows`
- `addons/intelligence/app/search.py` — `_vector_search_text`, `_scoped_vector_rows`
- `addons/intelligence/app/rag/context.py` — `_fetch_document_chunks_by_vector`, `_fetch_transcript_chunks_by_vector`
- `vec_text` (rewritten), `index_meta` (one key)
- `docs/addons/intelligence.md`
- `docs/specs/frame-text-partition.md`, `docs/specs/INDEX.md`
- `addons/intelligence` gitlink (pointer bump)
- `.claude/rules/design-decisions.md` (read: missing-file data, addon DB) and `.claude/rules/backend-conventions.md` (read: migrations; the meaning change is named in item 10)

## Invariants

I1. No call of `search()` — precision or recall, with or without `include_scene_clip`, `filter`, `file_id_constraint` or `file_id_scope`, in either state — returns a result or passage whose only support is a frame-text row's vector; a frame-text row still supports a result through the keyword channel when its text contains the query.
I2. In the split state with no leftovers and no NULL-partition rows, the text channel's vector candidates (the merged list before the gates) include every row among the `limit` nearest `vec_text` rows of the text partitions (and of `video_visual_scene` when the caller opts in); with `filter`, every row among the scope's `limit` nearest rows of those partitions.
I3. In the split state, every `vec_text` KNN the text channel issues for `search()`, scoped or not, carries a partition constraint, and none names `frame_text`.
I4. After the rebuild commits, `vec_text` has the same embedding ids with the same vector bytes as before, minus orphans, and each row is in its derived partition.
I5. A frame-text vector written by this build after the split — frame-text build, re-read, text-model refill, NULL-partition repair, rekey — is in `frame_text`; a document or picture `text_content` vector is in `text_content`.
I6. The rebuild writes no table other than `vec_text` and `index_meta`, writes the marker in the same transaction as the `vec_text` rewrite, and on return leaves the `-wal` file at 0 bytes when no other connection holds a read transaction.
I7. A rebuild that is skipped for free disk or fails leaves `vec_text` row-for-row as it was and no marker, lets the addon finish starting, and runs again at the next start; with `INTELLIGENCE_SEARCH_DB_PATH` set it writes nothing.
I8. "Similar" for a document never lists a file through a frame-text vector and still lists documents and pictures within its limit; the image query's documents leg returns every document it returned before the rebuild.
I9. One-file Ask, citations, the find bar and exact search return the same frame-text output before and after the rebuild.
I10. A start with the marker present copies no `vec_text` row, changes none and logs no rebuild line; a committed unpartitioned-to-partitioned migration that rebuilt `vec_text` leaves the marker present, and one that rebuilt only other tables leaves it as it was.
I11. Ask's two per-file vector reads return only rows of the requested file, from the `text_content` and `whisper` partition respectively, with the same `k` as before; in the split state neither returns a frame-text row.

## Revises

SPEC-ADDON-022 I1. After the migration, every `embeddings` row that had a vec row before it has exactly one vec row in the same table. That row has the same `embedding_id`, byte-identical `vector` bytes, and a partition value equal to `frame_text` for a `text_content` row of a file whose `indexed_files.file_type` is `video` and to the `embeddings` row's type for every other row. No vec row without an `embeddings` row remains.
SPEC-ADDON-022 I2. If the migration raises or the process dies at any point before it commits, both tables keep their pre-migration schema and every row, and no `*_migrate` table remains. This includes a failure after the old table was dropped. A later start migrates from that state. A start whose tables are already partitioned copies nothing in the partition migration, changes no row and logs no partition-migration line; the separate frame-text split rebuild (SPEC-ADDON-203) may copy `vec_text` once. When only one table is unpartitioned, the other table's rows are unchanged. When the free-space check refuses, nothing is written. After `init_search_db` on a fresh database, or after a dimension or model migration rebuilt a table, both tables are partitioned and the partition migration copied nothing.
SPEC-ADDON-022 I3. After any insert path in the touch points writes an embedding, or `_migrate_image_clip_to_clip_thumbnail` rewrites one, its vec row's partition value is `frame_text` for a frame-text row written by the frame-text builder and the `embeddings` row's `embedding_type` otherwise. This holds for a DB that needs both migrations in one start, and for a rewrite on an already-partitioned table. A rewritten embedding without a vec row still has none.
SPEC-ADDON-022 I7. For the same index contents, every KNN outside `_find_similar_by_embedding`, `_vector_search_clip` with Scene search off, `coarse_retrieve`, the text channel of `search()` (`_vector_search_text` and its use of `_scoped_vector_rows`) and the two per-file reads of `rag/context.py` returns the same rows (for distinct distances; the order among rows at exactly equal distance, such as duplicate files, may differ) and distances as on the unpartitioned table. Every DELETE by `embedding_id` removes the vec row.
SPEC-ADDON-022 I9. After a start of this code whose repair did not raise, no vec row has a NULL partition value. A repair that raises loses no vector bytes: every NULL row it had not re-inserted is still present, and the next start repairs it. A NULL row with an `embeddings` row is re-inserted in that row's derived partition (`frame_text` for a frame-text row, the row's type otherwise) with byte-identical vector bytes, and a KNN constrained to that partition can return it.
SPEC-ADDON-025 I6. The text channel (`_vector_search_text`) takes its candidates from the `rrf_candidates` nearest `vec_text` rows other than frame-text rows (and other than `video_visual_scene` unless the caller opts in), whatever their type, subject to SPEC-ADDON-203 I2's conditions.

## Checked, no action

- **Dropping frame-text vectors entirely** (keyword only everywhere). Frees about 3 GB and
  skips the embedding work, but one-file Ask loses meaning-based selection of a video's
  on-screen text. Kept them, out of the cross-file scan; see the question at approval.
- **Making Ask's per-file reads exact** (read the file's vectors by id). The partition
  constraint already lets the rescue reach most candidates; exact reads would also read
  frame text by meaning, at up to 7,536 lookups per video. Not needed for the goal.
- **Collapsing repeated text within a file into one row.** The repeats are not exact
  (「東京、14:10」 / 「11 東京、14:10」 / 「東京、14:11」), so it would not bound the row count, and the
  per-file readers rely on one row per segment.
- **Changing `embeddings.embedding_type` to a new value.** Changes the meaning of a column
  that passage kinds, citations, find, Ask, pickup and the model-change purge read for
  videos, and older builds would mis-handle the rows. The partition value lives only in
  `vec_text`.
- **Rekeying when a file's `file_type` changes** (`handle_files_moved`). Only the frame-text
  builder writes frame text, and it rewrites a file's rows when it runs; the text channel
  filters by the current `file_type` (step 2), so a stale partition costs scan time, never
  a wrong result.
- **`embedding_type != 'text_content'` as one KNN.** Measured at 1.07 s; `IN (…)` measured
  0.15 s for two partitions with k per partition.
- **Scene search's `clip` partition** (2.03 M rows, 768-dim, 15–17 s). Only the explicit
  scene toggle scans it; a separate change.
- **The image leg's visibility join** (0.35 s per widening step warm, up to four steps). Its
  plan uses both primary keys; its 8 s cold case is page eviction by the frame-text scan,
  which this change removes. Remeasure after deploy before changing it.
- **Shrinking `search.db`.** `VACUUM INTO` needs about the DB's size free; an operator step.
- **Detecting "split with leftovers"** after a rollback. Rollback is rare, results stay
  correct, and a re-run of the rebuild would need the marker cleared by hand.
- **Throttling the `.loft` backlog.** Not needed once frame text is outside the scan.
- **`coarse_retriever.py`.** Queries only the `metadata` partition; unaffected.
- **Older invariants comparing with "before" their own change** (SPEC-ADDON-047 I5/I11,
  SPEC-ADDON-046 I1, SPEC-ADDON-043 I6, SPEC-ADDON-114 I8). Read relative to their own
  change; not revised.
