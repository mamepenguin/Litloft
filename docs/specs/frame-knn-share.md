# Share one scene-frame KNN between concurrent requests

SPEC-ID: SPEC-ADDON-208

Approval: sha256:9c877d47e630a29e9547c73cba6413275761ae10f56cca35edbd8ef89bdf0254 Yuichi Senga 2026-12-13

## Summary

When Scene search is on, the search page sends `/search?include_scene_clip=true` and
`/search/scene-segments` for the same query and drive at the same time. Each one scans the
drive's whole partition of the int8 frame table (`vec_clip_frame`). On production that
partition is 357–797 MB per drive. After a drive switch or an idle spell (OrbStack hands
the VM's page cache back to macOS), both requests read it from SSD and spend CPU on it.
Today `/search` asks for `k = 50`, and scene-segments asks for `k = 4096`.

With this change, a drive's frame KNN for a query vector runs at `k = 4096` whenever a
caller names a drive. A call that arrives while that KNN is running for the same
database, drive and vector waits for it and takes its rows from that result. Nothing is
kept once the KNN finishes and its waiters have their rows. Each caller gets the rows it
gets today: `/search` keeps the 50 rows nearest by int8 distance, rescored and sorted as
now.

For both requests to land on the same key on a query neither has embedded yet,
concurrent CLIP text embeddings of the same text are also run once, and both callers get
the same array. Nothing is written to any database. This is for the owner of a small
machine: the first search after a drive switch or an idle spell should read the frame
partition once, not twice.

Measured on production (core `92af699c`, intelligence `1e13af8`, 2026-12-13):

- 15 minutes idle left 186 MB of page cache. The first scene-segments then took 9.0 s and
  refaulted 1.36 GB of files.
- `/search`'s clip channel with Scene search on read 797 / 432 / 357 MB on
  videos / main / private, which is the same partition scene-segments reads.
- `vec_text` (835 MB) is read in full by every `/search` and is out of scope here.

## Required items

### 1. Normal flow

1. Both requests embed the query with `embed_text_clip(text)`. While one call for a text
   is computing, a second call for the same text waits and returns the same array. Calls
   for different texts do not wait on each other. A later call for that text hits the
   existing LRU cache, as today. The cached array stays read-only, and a failed
   embedding is not cached, as today.
2. A caller calls `frame_knn(conn, q, k, drive)` with `drive` given and `k ≤ 4096`. The
   callers already check the moved state before calling (`frames_moved`), and the helper
   does not read `index_meta` again. They are `_seeds` in `scene_segments.py`
   (k = 4096, reached from `/search/scene-segments` and from `/search/by-image`'s scene
   leg in `image_query.py`) and `_scene_neighbours` in `search.py` (k = `limit`, or each
   scoped widening size up to 4096). A call with a drive and `k > 4096` runs its own query
   as today, and sqlite-vec rejects it as today.
3. The key is `(str(conn.engine.url), drive, q as float32 bytes)`.
4. If a KNN for the key is running, the caller waits for it, then uses its result
   (step 6).
5. Otherwise the caller becomes the runner and registers the key. It runs the
   frame-table KNN with `k = 4096` and the drive, selecting `embedding_id`, `distance`
   and `vector16`. The rows are in vec0's int8-distance order. A row without `vector16`
   stays in the list, marked as having no score. The runner publishes the list,
   unregisters the key, wakes the waiters and uses the list. The run *ends* when the
   runner unregisters the key, after publishing or after failing. A call joins a run
   only if it finds the key registered, that is, before the run ends.
6. Using a list: take its first `k` rows, drop those without `vector16` (as today's
   `if blob`), compute each frame score from `vector16`, and return `(embedding_id,
   score)` sorted by `(-score, embedding_id)`. This is today's `frame_knn` output for
   that `k`.

`frame_knn` with `drive=None` (tag kNN, `_find_similar_by_embedding`) runs its own query
as today and never registers or joins a key.

### 2. Failure cases

- **The runner's KNN raises** (for example `database is locked` or a vec0 error). The
  runner unregisters the key and re-raises to its own caller, as today. Every waiter on
  that run then runs its own unshared KNN at its own `k`, as it does today. None of them
  registers the key for that retry. So a persistent error costs each caller one attempt,
  as today, and no waiter receives the runner's exception or an empty list in its place.
- **The CLIP text embedding raises.** The computing call unregisters the text, and each
  waiter computes its own embedding, as today. `_safe_clip_embed` still turns a failure
  into `None` for `/search`.
- **A frame is written or deleted while a KNN runs.** A waiter gets the rows of the
  runner's read, which began before the write committed. That is the same snapshot it
  could have read itself had it started a moment earlier. No result outlives its KNN.
- **Different databases in one process** (tests use their own engines). The engine URL
  is part of the key, so a run on one database is never joined by a call on another.

### 3. States

Per key: *absent* → *running* (one runner, zero or more waiters) → *absent* when the run
ends, both on success and on failure. Forbidden transitions:

- a second runner for a key that is *running*;
- a waiter returning before the runner has published or failed;
- a key staying registered after its runner returns or raises.

The same three states apply per text in the embedding step. There is no kept state and no
eviction.

### 4. Data read and written

- Read: `vec_clip_frame` (`embedding_id`, `distance`, `vector16`), as today.
- Written: two in-process dicts of running keys. Each holds only keys whose KNN or
  embedding is in progress. No table, column, file or meta key is written.

### 5. External services

None. The KNN is local SQLite, and no outside call is added.

### 6. Authorization

Unchanged. The core proxy validates `X-Lit-Drive` against the viewer's accessible drives
before either request reaches the addon. The key includes the drive, so a result is only
ever handed to a call for the same drive. The callers' drive and active-file filters stay
as they are (SPEC-ADDON-207 I4).

### 7. Effect on existing features

- `/search` with Scene search on, both unscoped and scoped (`_scoped_scene_rows`), and
  Ask and MCP paths that call `_vector_search_clip` with `include_scene_clip`: same rows.
- `/search/scene-segments` (UI, MCP `search_video_scenes`) and `POST /search/by-image`'s
  scene leg (an image vector through `find_segments`): same rows and same `partial`.
- Tag kNN (`tag_knn.py`) and `_find_similar_by_embedding` (`drive=None`): unchanged.
- Every `embed_text_clip` caller (`routers/search.py` for `/search/images` and
  scene-segments, `search.py` via `_safe_clip_embed`, Ask and MCP): same vectors. Concurrent calls for the same text wait
  for one computation.
- `/search` with Scene search on but no concurrent scene-segments request (a type filter
  other than video, a smart folder, the Passages view, Ask and MCP with scenes) now runs
  the KNN at `k = 4096` instead of `k = limit`. The partition scan is the same either
  way. The extra cost is reading 4096 `vector16` values instead of about 50, and it is
  measured warm and cold (item 10). The scoped widening above `_SCOPE_EXACT_ROWS` (Ask
  and MCP with a scope and scenes) calls `_scene_neighbours` up to four times in a row,
  and each step now reads 4096 `vector16` values. Each step already scans the whole
  partition today, so the extra reads are small beside it. This is accepted without a
  separate measurement.
- A waiter holds its caller's open read transaction while it waits. `_scene_neighbours`
  has run the thumbnail query on the same `conn`. This can delay a WAL checkpoint by up
  to one KNN's duration.

### 8. Error behavior

As today. A KNN error reaches the caller that ran it, and a waiter that reran reports its
own outcome. No new log lines.

### 9. User-visible behavior

Results do not change, except that when several frames tie on int8 distance at the
`k`-th place (identical frames of duplicate files), which of them `/search` keeps may
differ. The first search after a drive switch or an idle spell is faster
when Scene search is on. Nothing else changes.

### 10. Non-functional

- Memory: a running key holds at most 4096 rows while its KNN finishes and its waiters
  read it.
- Concurrency: waiters block on a `threading.Event` or `Condition`, in worker threads
  (`asyncio.to_thread` and the `/search` thread pool), never on the event loop.
- Test seams. Frame-table KNNs are statements containing `vec_clip_frame` and `MATCH`.
  Tests count them, block on them and make them raise with a SQLAlchemy
  `before_cursor_execute` listener on the engine. A runner held in that listener lets a
  waiter arrive for certain, not by timing. For the embedding, tests patch the model
  call (`_embed_text_siglip`, or `_ensure_loaded` for open_clip) to block or count.
- Measured before merge on production, with a query that was never embedded before in
  that process and the measuring scripts kept out of the repo:
  - Both requests sent together as the UI does, from a cold cache (after an idle spell
    or a drive switch): the combined rchar for the drive drops by at least 80% of that
    drive's frame-partition read (797 / 432 / 357 MB), and the slower of the two
    finishes no later than before. `/search` itself finishes at most 0.3 s later than
    before.
  - `/search` alone with Scene search on: at most 0.2 s slower than before warm, and at
    most 0.5 s slower cold.
  - If any bound is missed, the change does not merge. The numbers go to the owner,
    who decides.

## Touch points

- `addons/intelligence/app/vec_partition.py` (`frame_knn` and the sharing helper beside
  it)
- `addons/intelligence/app/workers/clip.py` (`embed_text_clip`)
- `addons/intelligence/app/scene_segments.py` (`_seeds`, caller only, unchanged)
- `addons/intelligence/app/image_query.py` (`/search/by-image` scene leg, caller only,
  unchanged)
- `addons/intelligence/app/routers/search.py` (`embed_text_clip` caller, unchanged)
- `addons/intelligence/app/search.py` (`_scene_neighbours`, `_scoped_scene_rows`, callers
  only, unchanged)
- `addons/intelligence/app/workers/tag_knn.py` (`drive=None` caller, must stay unshared)
- `vec_clip_frame` (read only)
- `GET /search`, `GET /search/scene-segments`, `POST /search/by-image` (responses
  unchanged)
- `addons/intelligence/tests/`

## Invariants

I1. With a drive given and any `k ≤ 4096`, `frame_knn` returns the same `(embedding_id, score)` list, in the same order, as today's direct frame-table KNN at that `k` on the same data, except for rows tied on int8 distance at the `k`-th place. This holds whether the call ran the KNN or joined one.
I2. While a frame KNN for a key `(database, drive, q)` is running, a second call for the same key, with any `k ≤ 4096`, issues no frame-table query of its own and returns rows from that run's result.
I3. A call that starts after the run for its key has ended (its runner unregistered the key) issues its own frame-table query.
I4. A call never receives rows from a run for another drive or another database. A call with `drive=None` always issues its own query and is never joined by another call.
I5. When the running KNN raises, its caller gets the exception. Every waiter runs its own frame-table query at its own `k` and returns what that query returns, never the runner's exception or an empty list in its place.
I6. Two concurrent `embed_text_clip` calls for the same text return arrays with identical bytes, and the model runs once for them. With the model already loaded, a call for one text does not wait for an embedding of another text in progress.
I7. After every run returns or raises, no key remains registered. This change writes no table, column, file or `index_meta` key.

## Checked, no action

- **Keeping finished results for a while** (an earlier draft kept them for 30 s). This
  would also catch a request that starts just after the other finishes. But it lets a
  scene search miss a newly written or moved frame, it needs invalidation hooks across
  many writers, and it revises SPEC-ADDON-204 I3/I6, SPEC-ADDON-207 I3 and others. The
  case this change is for, a cold read taking seconds, overlaps without it.
- **Thinning near-duplicate frames.** Measured and dropped by the owner. At 0.97, 15% of
  rows went, for a speed gain of about a tenth, while main's top-10 segments held at 95%
  and its top segment at 90%.
- **Partitioning `vec_text` by drive.** It reads 835 MB per `/search`, but it is a
  separate change with a migration and comes after this one.
- **Keeping the page cache warm** (periodic reads, OrbStack settings). This fights the
  host for memory, against the small-machine stance. No OrbStack setting for it was
  found.
- **Sharing across processes.** The addon runs one uvicorn process.
- **Sharing the `vec_clip` `clip_thumbnail` leg of `_scene_neighbours`.** It is small
  (one row per file), and only `/search` reads it.
- **A new invariant for deleted or moved frames.** No result outlives its KNN, so a
  joined result is the same snapshot the caller could have read itself. SPEC-ADDON-207
  I4 still covers the drive and active filters.
- **`## Revises`.** Every listed invariant still holds as written: the same rows, from a
  KNN of the request drive, read within the caller's request.
- **Docs.** Nothing a viewer must know changes.
- **Older builds.** Nothing is persisted, so rollback and older builds are unaffected.
