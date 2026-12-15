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

Scope: full (ordinal 1)

Product files:
- addons/intelligence/app/search.py — full: Read every changed hunk with its enclosing function: search() channel submission (300-430), _ranked_fts_rows and the four keyword channels (1640-2066), and execute_search_compare (3880-3950). Grepped drive handling across the file.

Test files:
- addons/intelligence/tests/test_spec_addon_213_keyword_drive_scope.py — full: New file. Read in full from the diff.

## Unspecified behavior, recorded

- claude-read: The new retrieval-keywords WARNING carries only the exception class name (e.g. OperationalError), so a missing table and a broken query look the same in the log.
  - F0 × I2 = 0, claude-read: It fires only when the fts_retrieval_keywords query raises, which needs a legacy DB or a code fault rather than ordinary use; the operator then sees a generic warning per search.
  - F1 × I2 = 2, claude-verify: The warning fires only when the retrieval-keywords query raises, for example against a legacy DB without the table or on a rare FTS syntax error. The user then sees only a class name such as OperationalError in the log (search.py:1952-1957) and has to reproduce the failure to tell the cause, while the search itself still works through the other channels.
- claude-read: Callers of `search()` that pass an empty-string drive (not None) would get keyword channels filtered to `drive = ''` (empty), while `_build_results` treats '' as no drive filter.
  - F0 × I3 = 0, claude-read: HTTP routes reject an empty X-Lit-Drive via require_drive, so only a direct Python caller (e.g. evals with an empty --drive) could hit it and would see keyword channels contribute nothing.
  - F0 × I3 = 0, claude-verify: No ordinary caller passes an empty-string drive. require_drive (drive_context.py:28-29) returns 400 when the header is empty, and the vector channels (search.py:680) already apply `drive is not None` the same way. The keyword channels returning nothing for drive='' is therefore unreachable in normal use.

## Findings

A: 0
B: 1
C: 0

### claude-read:claude-read-1 — bucket B, INFO, open

Claim: The diff adds a new module-level helper `_ranked_fts_rows` in addons/intelligence/app/search.py that the touch-point list does not name; the list names only the four channels, `search()` and `execute_search_compare`.
Impact: None for a user. The helper is private, is called only from the four listed channels, and adds no caller and no table beyond the declared ones. A reader who checks names against the touch-point list sees one name that is not on it.
Evidence: addons/intelligence/app/search.py:1651-1681 defines `_ranked_fts_rows`. Grep for `_keyword_search*(` across addons/intelligence/app finds callers only at search.py:388-401 and 3908-3910. So the helper is reached only through the listed channels (search.py:1712, 1869, 1948, 2020).
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

## Not verified

- claude-read: I did not run the test suite or any mutation, so it is unconfirmed that the I5 tests fail when one channel drops `drive`.
- claude-read: I did not inspect tests/search_endpoint_db.py (Seed, api, statements) or tests/vec_partition_db.py, so the fixture behavior the tests rely on is unconfirmed.
- claude-read: I did not check that indexed_files.file_id is a primary key. Duplicate rows would duplicate matches through the join.
- claude-read: I did not verify the production latency claims in R-5.
- claude-read: I did not review the docs/addons/intelligence.md wording beyond the diff.
- claude-verify: I did not compare the pre-change SQL at origin/develop with the new drive=None SQL (I4), because I had no git diff tool.
- claude-verify: I did not read or run the tests under addons/intelligence/tests/.
- claude-verify: I did not check the docs/addons/intelligence.md, docs/specs/INDEX.md or gitlink pointer changes.
- claude-verify: I did not confirm the CROSS JOIN query-plan or performance claim.

TOTAL: 1 findings
