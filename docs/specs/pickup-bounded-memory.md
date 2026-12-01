# Pickup sweep memory does not grow with the drive

SPEC-ID: SPEC-ADDON-200

Approval: sha256:b5c046392207116a1fba040c8492c06abf7765d4b809e5e25041df0f4cb268c6 Yuichi Senga 2026-12-01

<!--
Leave the Approval line empty. After a human approves this spec, the approval step
writes `Approval: <commit sha> <name> <date>` here (the name may contain spaces) and
moves the ledger row in docs/specs/INDEX.md to approved. A spec that defines several behaviors gives each its own
SPEC-ID and its own ledger row.
-->

## Summary

This is a bug fix in the intelligence addon. The hourly Pickup sweep reads every vector of a
drive's channel into memory before scoring (`app/pickup/retrieval.py` `load_candidates`): the
raw blobs in a dict, one normalised array per row in a list, then the stacked matrix, all live
at once. `text_content` has 735,064 rows on the production `videos` drive and 531,746 on `main`
(256 dimensions), so one sweep briefly holds about 2.4 GB for `videos` alone, and the
hundreds of thousands of small objects it frees stay in the allocator's arenas. The process
grows by gigabytes per hour until the VM kills it: 19 OOM kills of the intelligence container
between 2026-11-29 and 2026-12-01, 15 of them 2–10 minutes after the hourly sweep, each one
abandoning the `.loft` download in flight and any Ask being answered. A 519 MiB mapping seen
just before the 2026-12-01 12:16 UTC kill is exactly the `main` `text_content` matrix
(531,746 × 256 × 4 bytes).

SPEC-ADDON-200: a sweep scores a drive's candidates in fixed-size blocks, keeping only each
file's best similarity per lane, so the memory a sweep needs does not depend on how many
chunks the drive holds. Rows of files that are not live videos are dropped before their
vectors are read. The feed a viewer gets is the one the current code computes.

## Required items

### 1. Normal flow

1. The sweep's order is unchanged: active drives, viewers, the staleness check, then (only
   when a viewer is stale) the candidates, the live videos and each stale viewer's feed.
2. The drive's live videos (`live_videos`) are read before any candidate vector. A candidate
   row whose file is not among them is skipped without reading its vector.
3. Candidate rows are read in blocks of at most 4,096 rows, in a fixed order, each vector
   with the existing one-row lookup and normalised as today (a zero-norm row is skipped).
4. For each block, the similarity of its rows to the lanes of every stale viewer of the drive
   on that channel is computed, and each file's best similarity per lane is kept (`max` over
   the file's chunks, as today). The block is then released.
5. After the last block, each lane's ranking is built from the per-file best similarities
   exactly as `score_lanes` builds it today: the viewer's exclusions, `_FEED_MIN_SCORE`,
   `_NEAR_IDENTICAL_SCORE`, freshness, the sort (ranking score, then similarity, then file
   id) and the per-lane limit.
6. Interleaving, storing and the feed log are unchanged.

### 2. Failure cases

| Step | What goes wrong | What happens |
|---|---|---|
| Reading live videos | raises | sweep for that drive abandoned, logged, as today |
| Reading a block | raises | sweep for that drive abandoned, logged, nothing stored for any viewer (as a failed `load_candidates` does today) |
| Scoring one viewer | raises | that viewer logged and skipped, others stored, as today |

### 3. States

None new. A viewer's feed and checkpoint move as today.

### 4. Data read and written

- Read: the same `embeddings` rows and vectors as today, minus the vectors of files that are
  not live videos. The live videos come from the core database, as today.
- Written: `pickup_profile`, `pickup_item`, `pickup_feed_log`, as today.

### 5. External services

None.

### 6. Authorization

No change. Rows are scoped to the drive in the same query as today.

### 7. Effect on existing features

- Pickup feeds are the ones the current code computes (I2).
- `python -m app.pickup.evaluate` scores through the same scorer and gives the same numbers;
  its own memory use is not in scope.

### 8. Error behavior

Logged only, as today.

### 9. User-visible behavior

None, apart from the intelligence container no longer being killed for memory by the sweep
(Ask answers and `.loft` fetches stop being cut off on the hour).

### 10. Non-functional

- Beyond the per-file table (files × lanes floats), the memory a sweep holds for candidates is
  bounded by one block, independent of the drive's row count (I1).
- Time grows linearly with the drive's video rows, as today; the number of vector lookups
  drops by the non-video rows.

## Touch points

- `addons/intelligence/app/pickup/retrieval.py`: candidate reading and `score_lanes`.
- `addons/intelligence/app/workers/pickup.py`: `_compute_for_drive` and `_compute_for_viewer`.
- `addons/intelligence/app/pickup/evaluate.py`: call sites of the candidate API.
- `addons/intelligence/tests/`: tests for I1–I3.
- `addons/intelligence` submodule pointer bump in the core repository.
- Rules passed through: `.claude/rules/design-decisions.md` (drive boundary, addons).
- No protected path is edited.

## Invariants

I1. During a sweep, no more than 4,096 candidate rows' vectors are held at once, whatever
the number of rows in the drive's channel.
I2. For every stale viewer, the stored feed equals the feed the pre-fix code computes from the
same database: the same files in the same order, with each file's best similarity equal to
the one-matrix computation within 1e-6.
I3. A vector is never read for a candidate row whose file is not a live video of the drive.

## Checked, no action

- **A per-file mean vector instead of per-chunk scoring**: smaller still, but it changes what
  is recommended; the module note explains why scoring stays per chunk.
- **A sqlite-vec KNN query**: capped at 4,096 rows; the module note records why it cannot
  serve the feed.
- **Allocator settings (`MALLOC_ARENA_MAX`, a fixed mmap threshold)**: measured on the
  development machine with the frame OCR workload; no difference.
- **Other whole-drive vector reads**: swept. Scoped search caps exact scoring at 20,000 rows,
  image search already reads 500 rows at a time keeping each file's best, and concept tags,
  citations, Ask and Visual Index read one file's vectors. Pickup is the only reader of a
  whole drive.
