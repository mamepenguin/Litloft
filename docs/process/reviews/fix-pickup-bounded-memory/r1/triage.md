# Triage: r1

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

Product files:
- addons/intelligence/app/pickup/retrieval.py — full: Read the whole file (lines 1-546).
- addons/intelligence/app/workers/pickup.py — full: Read the whole file (lines 1-591).

Test files:
- addons/intelligence/tests/test_z_pickup_bounded_memory.py — full: New file; read in full from the diff.
- addons/intelligence/tests/test_z_pickup_recency_worker.py — partial: Read only the changed hunk around lines 378-410 in the diff.
- addons/intelligence/tests/test_z_pickup_worker.py — partial: Read lines 50-499 (the rig and the tests through the missed-trigger test). Lines 1-49 and 500 onward were not read.

## Unspecified behavior, recorded

- claude-read: Candidate rows are now only read for channels in which some stale viewer has a lane, so a read failure on a channel no stale viewer uses no longer abandons the drive's sweep.
  - F1 × I1 = 1, claude-read: Triggered only when a vector table fails while no stale viewer has a lane on it. Those viewers get their feeds instead of keeping the previous one, which is harmless.
  - F1 × I1 = 1, claude-verify: Only when a candidate read fails on a channel that no stale viewer has a lane in, which is rare, and the user then gets a refreshed feed instead of a skipped sweep, which is harmless or better.
- claude-read: The identity read is split across many short read sessions instead of one snapshot, so a file re-embedded during a sweep with the same chunk count can be scored on a mix of old and new chunks, and the result is checkpointed under an unchanged arrival stamp.
  - F1 × I2 = 2, claude-read: Needs a re-embed to commit mid-sweep without changing the channel row count. At worst one file's rank in one viewer's feed is slightly off until the daily checkpoint roll.
  - F0 × I2 = 0, claude-verify: A video's channel embeddings must be regenerated with the same chunk count, and that commit must land while the keyset cursor sits inside that file's id range (ids are prefix_fileid_index_random, so one file's rows are contiguous); the viewer then sees one feed ranked slightly differently until their history changes or the day rolls.
- claude-verify: The arrival stamp is a per-channel count of embeddings plus the live-video count and newest created_at, so re-embedding a video with the same chunk count does not move the stamp, and a stored checkpoint stays valid even though the vectors changed.
  - F1 × I2 = 2, claude-verify: Triggered when a video is reindexed with the same number of embeddings; the viewer's pickup feed keeps ranking on the old vectors until their history changes or the day rolls.
  - single-scored

## Findings

A: 0
B: 1
C: 0

### claude-read:F1 — bucket B, LOW, open

Claim: The keyset pagination in iter_candidate_blocks runs one ORDER BY Embedding.id LIMIT query per 4,096-row page. If SQLite plans that query through the drive index and sorts each page, a sweep's identity-read cost grows with the square of the drive's channel rows, where the old single _row_identity join grew linearly.
Impact: On the production 'videos' drive (735,064 text_content rows, about 180 pages), each page could scan and sort every remaining row of the channel. The hourly sweep would take longer and hold the drive lock and an executor thread longer. Feeds would still be correct, so the user only sees a sweep that takes longer.
Evidence: addons/intelligence/app/pickup/retrieval.py:270-300 opens a new session per page and filters by embedding_type, drive and active, plus Embedding.id > after, ORDER BY Embedding.id, LIMIT block_rows. addons/intelligence/app/models.py has no index on embedding_type alone, only a primary key on Embedding.id (String(32)) and idx_embeddings_file_type (file_id, embedding_type). So the planner either walks the primary key in order and filters, which is linear overall, or starts from idx_indexed_files_drive and sorts every page, which is quadratic overall. Which plan it picks was not checked.
Repro: not_reproduced: this needs EXPLAIN QUERY PLAN against a production-sized search.db, and this reviewer cannot run commands.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Check the query plan on a large database, or read the (id, file_id) identity in one ordered streaming cursor (yield_per) instead of re-querying per page.

</details>

## Not verified

- claude-read: The SQLite query plan and runtime of the paged identity query on a production-sized database.
- claude-read: That the I1 tracemalloc margin is stable across NumPy versions and allocator behaviour; the tests were not run.
- claude-read: The parts of test_z_pickup_recency_worker.py outside the changed I10 hunk, and lines 500 onward of test_z_pickup_worker.py.
- claude-read: evaluate.py's behaviour beyond confirming that its call sites still resolve.
- claude-verify: The actual SQLite query plan (EXPLAIN QUERY PLAN) for the paged identity query; it could not be run.
- claude-verify: Wall-clock sweep time on a production-sized database.
- claude-verify: The base-commit diff itself; the old worker's use of _row_identity was inferred from the code still in retrieval.py.
- claude-verify: Whether a video's channel embeddings are deleted and re-inserted in one transaction during reindexing.

TOTAL: 1 findings
