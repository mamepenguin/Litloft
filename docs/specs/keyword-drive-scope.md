# Keyword matches searched within their drive

SPEC-ID: SPEC-ADDON-213

Approval: sha256:b3ed52f6687867a3788c3d4c0ce4b4632265b0ad838f8ef921e9ed9676b4d56c Yuichi Senga 2026-12-15

## Summary

The intelligence addon's four keyword channels (`_keyword_search` on `fts_files`,
`_keyword_search_transcripts` on `fts_transcripts`, `_keyword_search_text_content` on
`fts_text_content`, `_keyword_search_retrieval_keywords` on `fts_retrieval_keywords`) run
an FTS5 `MATCH` over every drive's rows, keep the best `rrf_candidates` (50) by `rank`,
and only later drop other drives' files in `_build_results`. On a drive with fewer
matches than another, its own keyword matches are crowded out of the 50 before the drive
filter runs. Measured on production for a common term: 23,758 `videos` text matches and
0 of them in the all-drive top 100; 9,765 `private` text matches and 9 in the top 100.
The searcher on that drive sees no keyword evidence even though the words are in its
files. This change makes each keyword channel, when the search names a drive, keep the
best 50 among that drive's active files, by joining `indexed_files` on `file_id` and
filtering on its `drive` and `active` before `ORDER BY rank LIMIT`. No table is changed
or rebuilt. It is for every viewer searching a drive other than the one with the most
matching text.

## Definitions

- **Keyword channel**: one of the four functions above. Each returns at most `limit`
  matches ranked by FTS5 `rank`, with scores normalised to the best match it returned.
- **Drive-scoped call**: a call of a keyword channel that is given a drive. `search()`
  and `execute_search_compare` give their `drive` argument when it is not `None`.
- **In-drive candidate**: an FTS row whose `file_id` has an `indexed_files` row with
  `drive` equal to the requested drive and `active = 1`.

## Required items

### 1. Normal flow

1. A viewer searches drive D (`GET /search` or `POST /search` with `X-Lit-Drive: D`,
   the MCP `semantic_search`, or Ask's retriever, which all reach `search()` with
   `drive=D`; the evaluation stages in `app/evals/stages.py` call `search()` the same
   way).
2. `search()` submits the four keyword channels with `drive=D`, beside the vector
   channels it already scopes to D.
3. Each keyword channel runs
   `SELECT f.… FROM <fts> f CROSS JOIN indexed_files i ON i.file_id = f.file_id
   WHERE <fts> MATCH :query AND i.drive = :drive AND i.active = 1 [AND <scope>]
   ORDER BY f.rank LIMIT :limit`.
   Every column is qualified with its table: `indexed_files` also has `file_id`, so an
   unqualified `file_id` would be ambiguous. The scope clause (`file_id_constraint`)
   keeps today's predicate, written as `f.file_id IN (SELECT value FROM json_each(:scope))`.
   `CROSS JOIN` fixes the FTS table as the outer loop, the plan measured on production
   (`SCAN f VIRTUAL TABLE`, then `indexed_files` by its primary key per row), so the
   planner cannot switch to probing the FTS table once per file of the drive.
4. The channel normalises scores against the best relevance among the rows this query
   returned, which are now D's active rows only, and returns them. Its existing
   active-file check after the query stays and drops nothing more.
5. The combiner and `_build_results` run as today; `_build_results` still filters by D.
   FTS5's `rank` (bm25) is computed with statistics over the whole table, so other
   drives' text still weighs how D's rows are ordered among themselves, as it does
   today; it decides no longer which drive's rows fill the limit.
6. `execute_search_compare` (`GET /search/compare`) passes its `drive` to the three
   keyword channels it calls, the same way.
7. A call with `drive=None` runs today's SQL unchanged.

### 2. Failure cases

- The FTS query raises (bad syntax after sanitising, a missing table, a fault in the new
  SQL): `_keyword_search_retrieval_keywords` returns `[]` as today and now also logs a
  WARNING naming the channel and the exception, so a broken query is visible in the log
  rather than only as an empty channel. The other three let the error propagate as
  today: `GET`/`POST /search` and `/search/compare` answer 500 "Search failed" and log
  `Search failed: <error>` at ERROR; Ask's retriever lets it reach Ask, which handles it
  as it handles any failed search today; the MCP `semantic_search` sees the 500.
- A file is moved to another drive while a search runs: the join reads
  `indexed_files.drive` at query time, so the file is in whichever drive the row says at
  that moment. No FTS row stores a drive, so a move needs no FTS write.
- A file has FTS rows but no `indexed_files` row (an orphan): the join drops it before
  the limit. Today such a row can take one of the 50 places and can set the normaliser
  before `active_ids` drops it, so removing it can change which rows are kept and their
  scores.

### 3. States

None. No table, column, marker or migration is added. The SQL a call runs depends only
on whether it was given a drive.

### 4. Data read and written

- Read: `fts_files`, `fts_transcripts`, `fts_text_content`, `fts_retrieval_keywords`,
  `indexed_files` (`file_id`, `drive`, `active`), and `transcript_chunks` as today.
- Written: nothing.

### 5. External services

None. The change is SQL inside the search database.

### 6. Authorization

Unchanged. The drive comes from `X-Lit-Drive`, which the core's addon proxy validates
against the caller's accessible drives (`.claude/rules/design-decisions.md`, drive-scope
context propagation). The new filter only narrows what was already filtered by
`_build_results`; it never widens a result set.

### 7. Effect on existing features

- `GET`/`POST /search` and the MCP `semantic_search` (precision mode), Ask's retriever
  (recall mode) and the evaluation stages: the keyword channels now contribute in-drive
  matches on every drive, so result lists, their order and their counts can change on
  every drive, including the one with the most matching text.
- Score normalisation: each channel's scores are normalised against the best in-drive
  active match instead of the best row of any drive or state, the same as
  `file_id_constraint` already does ("so `limit` and the score normalisation see
  in-scope rows only"). Where today's best row was another drive's, an inactive file's or
  an orphan's, every score of D's matches changes, which moves precision-mode ratio
  cutoffs (`top_score * score_cutoff_ratio`) and the RRF and cosine blends.
- Passages (`passages=true`): files of a drive that got no keyword match before can now
  carry keyword passages, with `highlight_terms`, marks and `find=` links, as
  SPEC-ADDON-048 already defines them for keyword matches.
- Evaluation baselines recorded before this change are not comparable with runs after it.
- `/search/compare`: its keyword counts become per drive.
- Unchanged: the required-keyword hard filter `_fts_lookup_required` (no `LIMIT`, so no
  crowding), Ask's rare-keyword lookup `rag/exact_match.py` (already joins
  `indexed_files` on `drive`), the file-scoped readers in `rag/context.py`,
  `citations.py`, `rag/file_question.py` and `file_find.py` (`file_id = :fid`), the
  `_word` FTS tables, and every FTS writer.

### 8. Error behavior

As item 2. The one new log line is the retrieval-keywords WARNING when its query raises;
it carries the exception, never the query text.

### 9. User-visible behavior

- Searching `videos`, `private` or `photos` for a word that also appears often in `main`
  now ranks the files of the searched drive that contain the word, where today the
  keyword channels returned nothing for that drive. Result lists and their order change,
  on every drive.
- The 箇所 (passages) view shows keyword-matched excerpts with marks for those files.
- No text, control or default changes.
- `docs/addons/intelligence.md`, Semantic search, gains one sentence: keyword matches are
  taken from the request drive's active files.

### 10. Non-functional

- Latency: measured on production (Mac mini M4, 3.1M `fts_text_content` rows, 0.75M
  `fts_transcripts` rows), second run of each query:
  - single terms (6 terms × 4 tables × 4 drives): every case within a few milliseconds of
    today's all-drive query, the slowest 77 ms (a first, cold run reached 324 ms);
  - `_build_fts_query` shapes (kana-variant ORs, AND of two and three terms, 5 queries ×
    4 tables × 4 drives): the slowest 67 ms.
  The four channels run in parallel. Bound: each drive-scoped channel query, warm, within
  500 ms on production. R-5 verifies it before merge by running the implemented SQL of
  each channel inside the production intelligence container, read-only, for each of the
  four drives, the second run of each query timed, with these shapes:
  - a single term;
  - one term with its kana variants (`("a" OR "b")`);
  - an AND of two and of three terms;
  - each of the above with `file_id_constraint` holding 1,000 of the drive's active file
    ids.
  The terms are common words chosen by whoever runs R-5, not taken from any drive's
  content. The R-5 record and the PR carry the shapes, drives and times, never the terms
  or any file name. A query over the bound is a defect that blocks shipping.
- No disk, migration, rebuild or startup cost.
- Older builds: nothing is stored differently, so an older build keeps working against
  the same database.
- Privacy: no query text or file names from protected drives go into logs or into this
  spec.

## Touch points

- `addons/intelligence/app/search.py`: `_keyword_search`, `_keyword_search_transcripts`,
  `_keyword_search_text_content`, `_keyword_search_retrieval_keywords` (new `drive`
  parameter and the joined SQL), `search()` (passes `drive` to the four channels),
  `execute_search_compare` (passes `drive` to the three it calls).
- Tables read: `fts_files`, `fts_transcripts`, `fts_text_content`,
  `fts_retrieval_keywords`, `indexed_files`.
- Endpoints and callers whose results change: `GET /search`, `POST /search`,
  `GET /search/compare`, and the callers of `search()`: Ask's retriever
  (`addons/intelligence/app/rag/retriever.py`), the MCP `semantic_search` through
  `/search`, and `addons/intelligence/app/evals/stages.py`.
- `docs/addons/intelligence.md` (Semantic search).
- The core gitlink `addons/intelligence` (pointer bump to the merged addon) and the
  SPEC-ADDON-213 row in `docs/specs/INDEX.md`.
- Rule passed through: `.claude/rules/design-decisions.md`, "A drive is a security
  boundary".
- Tests: `addons/intelligence/tests/` for the keyword channels and their fixtures that
  seed FTS rows without an `indexed_files` row for the requested drive.
- No protected path is edited.

## Invariants

I1. A drive-scoped call of any of the four keyword channels returns only matches whose file has an `indexed_files` row with that drive and `active = 1`.
I2. When drive D holds at least `limit` matching FTS rows of its active files (rows, not files), a drive-scoped call for D returns exactly `limit` matches, however many better-ranked rows other drives, inactive files or orphans hold; when it holds fewer, the call returns every one of them.
I3. The matches a drive-scoped call returns are the first `limit` of D's in-drive candidates in FTS `rank` order, listed in that order; among rows of exactly equal `rank`, which are kept at the boundary and their order are not part of the contract.
I3b. Each returned match's `score` equals its relevance (`-rank`) divided by the largest relevance among the rows that call's query returned, capped at 1, so the best in-drive active match scores 1 whatever other drives or inactive files hold.
I4. A call with `drive=None` runs today's SQL: its matches, order and scores equal today's for the same database.
I5. `search()` and `execute_search_compare` called with a drive pass that drive to every keyword channel they call.
I6. A drive-scoped call combined with `file_id_constraint` returns only matches that satisfy both, and, when fewer than `limit` rows satisfy both, returns every one of them; this holds for each of the four channels, `_keyword_search_retrieval_keywords` included.
I7. The change writes no table: after any number of searches, every FTS table and `indexed_files` hold the same rows as before.

## Revises

SPEC-ADDON-203 I1. No call of `search()` — precision or recall, with or without `include_scene_clip`, `filter`, `file_id_constraint` or `file_id_scope`, in either state — returns a result or passage whose only support is a frame-text row's vector; a frame-text row whose text contains a query of three or more characters is among the text-content keyword channel's matches for that query when it is among the first `limit` rows by `rank` of the rows the call ranks: every matching row for a call without a drive, and for a call with a drive only the rows of that drive's active files, counted after `file_id_constraint` when one is given. A query shorter than three characters, which the trigram keyword index cannot match, finds frame text only through the find bar and exact search.

SPEC-ADDON-047 I11. Ask retrieval (`rag/retriever.py`, `rag/service.py`, through `file_id_scope`) returns the same results as before SPEC-ADDON-047 for every request without an Ask `scope`, except that each keyword channel of a drive-scoped call takes its matches from the request drive's active files (SPEC-ADDON-213); a scoped Ask request uses `file_id_constraint` (SPEC-ADDON-054).

## Checked, no action

- **A `drive` column in each FTS table (UNINDEXED).** Rejected: it needs a rebuild of
  3.1M `fts_text_content` rows and their `_word` twins, a write to every FTS table on a
  cross-drive move, and an older-build story, to buy a speed the join already gives
  within budget.
- **Separate FTS tables per drive.** Rejected for the same reasons and more tables.
- **`file_id IN (SELECT file_id FROM indexed_files WHERE drive = :d)`** instead of a join:
  equivalent result; the join matches the existing `rag/exact_match.py` shape.
- **The `_word` twin tables.** No ranked, limited reader uses them; the required filter
  and Ask's rare-keyword lookup read them without crowding.
- **`_fts_lookup_required` across drives.** It has no `LIMIT`, so other drives cannot
  crowd a drive out; the drive filter runs later. Its cost grows with all drives'
  matches, which the measurements here do not show as a problem.
- **The rarity filter's vocabulary counts** (`rag/rarity_filter.py`) are computed over all
  drives. They decide whether a token is rare, not which rows fill a limit; a per-drive
  count is a separate design question and out of scope.
- **`vec_clip_change` and VACUUM of `search.db`:** out of scope, as requested.
- **Inactive files crowding the limit** are removed by the same join (`active = 1`).
  This is a side effect in the same direction; no separate spec item.
- **Earlier invariants of the form "returns the same results as before this change"**
  (SPEC-ADDON-046 I1, SPEC-ADDON-047 I5): they compare each of those changes with its own
  base and are not revised by a later change of ranking. SPEC-ADDON-203 I1 (r5) does
  state which rows the text-content keyword channel returns; it is revised under
  `## Revises`.
- **Drive independence of the keyword ranking.** bm25's statistics (document count,
  document frequency, average length) span every drive, so text on another drive can
  still change the order of D's rows among themselves. Making D's order independent of
  other drives would need per-drive FTS tables, rejected above. Today's ranking already
  depends on them in the same way; the order of D's own rows is not information about
  another drive's files.
- **Forcing the plan by assertion** (a test on `EXPLAIN QUERY PLAN`): `CROSS JOIN` fixes
  the join order in SQLite by definition, so the shape is in the SQL, not in a test of the
  planner.
