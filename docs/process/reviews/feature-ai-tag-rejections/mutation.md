# Review and mutation review: AI tag rejections (addons/intelligence c5d28bb, core 1e93292ca)

Reviewer: independent, no implementation context. Threat model: single owner, no adversary.
Nothing edited in the repository under review; mutation work only in a throwaway worktree (removed at the end).
Baseline: all relevant test files green at c5d28bb (194 passed across 226, 227, 218, 219, test_auto_tags, test_tag_knn, test_purge).

## PART 1. Review

I read the diff against I1 to I10, the spec's Checked-no-action list (nothing below re-raises an item on it), R-5 decisions.md and the code. I found no defect that makes a normal use give a silently wrong result. Details per requested check:

- Per-tag Dismiss (suggested_tag_index.py:196-231). The row read, the UPDATE and the INSERT OR IGNORE sit in one `get_search_db()` block (commit on exit, rollback on any exception, database.py:2586-2592). The 404 for no row is raised inside the block before any write; an insert placed before it would be rolled back anyway. The absent-tag exit returns before the insert (I1). Normalisation `strip().lower()` is the same expression for matching and for the stored tag. Mutants M27 to M30, M49, M50, M54 all killed.
- Whole-row Dismiss (files.py:1933-2010). The core read raises through `get_litloft_db` (not `_get_existing_tags`) and becomes 503 before any search-DB write. The file id is scoped by `_get_indexed_file_or_404(file_id, drive)` first; `file_tags` is keyed by file id so no drive filter is needed on the read. Candidate normalisation, carried exclusion, blank and non-string skips, "already dismissed" re-record and the single transaction all behave as I2 says. Mutants M31 to M41, M48, M52 killed.
- Worker (auto_tags.py). The rejection read failure returns before any write (I4; M15 killed). The final filter is applied (M20 killed). The k-NN channel is passed the file's rejections (M21 killed) and drops them before its `top_tags` cut (M4 killed). CLIP and TF-IDF widen `top_k`/`k` by `len(rejected)` and filter before the cut; the code is correct (probe below passes on c5d28bb) but the tests do not see it (finding F1).
- k-NN vote (tag_knn.py:353-400) against I6/I7/I8: the count test is `>` so a tie keeps the tag (M1 killed); `score <= 0` is dropped (M2 killed); rejecters exclude neighbours that list any spelling of the form (M3 killed) and the form is lower-cased (M8 killed); min_support counts carriers only (M5 killed); the rejection read failure returns [] and logs (M7 killed); neighbours are restricted to active in-drive files by the existing `_in_drive_file_ids` (M12, M13 killed, though through the baseline assertion); the early return does not read `rejected_tags` (M6 killed). I8 holds: with no rejecter the loop produces the same entries, scores and order as before.
- Purge: `_purge_file` deletes the file's rows and skips the DELETE when the table is missing (M42, M43, M51 killed). purge_drive goes through `_purge_file` (purge.py:79), so it is covered.
- Table creation: raw `CREATE TABLE IF NOT EXISTS`, primary key (file_id, tag), created in the same startup block as `suggested_tags` (M44 to M47 killed).

### Findings

F1. Test gap, not a runtime defect: the CLIP and TF-IDF per-channel rejection filter and widening are not exercised by any test (I3: dropped inside each channel before that channel's cut).
- Condition: a user dismisses a tag that CLIP or TF-IDF would offer; the code is right today, but a regression (rejection filter removed, `top_k`/`k` not widened, cut removed or off by one) would pass the suite.
- Frequency: 0 as a defect today (no condition shown). Impact if it regressed: 3 (the list is shorter than ten, or a CLIP/TF-IDF channel holds an eleventh candidate; the final filter still drops the rejected tag, so the rejection itself stays applied).
- Evidence: `tests/test_spec_addon_226_rejections.py:355-377` stubs `_generate_candidates` (`_run_worker`, line 361) so `_safe_clip_candidates` (auto_tags.py:424-449) and `_safe_tfidf_candidates` (auto_tags.py:485-515) never run with rejections; only the k-NN channel has a room test (`test_a_rejection_leaves_room_for_the_next_knn_candidate`, 226:514).
- Reproduction (ran): a throwaway probe, mounted from outside the tree, that stubs `score_file_concepts` / `get_tfidf_keywords_for_file` and calls the two channel functions directly passes 4/4 on c5d28bb and fails on mutants M16, M17, M18, M19, M22 and M23 (see PROBE lines at the end), while the repository's suite passes all six.
- Survivors tied to it: M16, M17, M18, M19, M22, M23.

F2. Frontend (below the fix threshold): `handleRegenerate` now calls `setData(null)` before the request (SuggestedTagsSection.tsx:103). If `regenerateSuggestedTags` throws (for example the 400 when `auto_tags` is `"false"`, or a network error), the catch is silent and the candidates already on screen disappear until a reload, although the server still holds the row. Frequency 1, impact 2. not_reproduced (read from code; not run in a browser).

F3. Ordering (below the fix threshold): whole-row Dismiss reads core before it looks for the row (files.py:1943-1960 then 1966-1970). A file with no suggestion row and an unreadable core answers 503, not 404 (I2 states both and does not rank them). Frequency 0 (needs both conditions at once), impact 1. not_reproduced.

### What the existing tests cannot see
- CLIP and TF-IDF channel behaviour with rejections (F1).
- A per-tag Dismiss of a tag whose (file, tag) pair already exists (see M53): reachable through a stale AI tags page after a whole-row Dismiss of the same file in another tab (the index hides `dismissed` rows, suggested_tag_index.py:52, so a fresh page cannot do it). The code has INSERT OR IGNORE and is right; no test would notice `INSERT`.
- The fake core and search databases of the fixtures: the production `get_litloft_db` is a separate read-only engine; the R-5 record measured the real path.
- The worker reads the rejections once at the start of `_process_file`; a Dismiss that lands while the LLM call is running would not be seen. Not reachable in ordinary use: the file has no row during a run, so there is nothing to dismiss on that file.

## PART 2. Mutation

Method: throwaway worktree `mut-addon` at c5d28bb (detached), one mutation at a time in app/, relevant test files run in image `aitagrej-verify` (226, 227, 218, 219, test_auto_tags, test_tag_knn, test_purge), reverted after each (`git status` of mut-addon clean afterwards).
Result: 54 mutants tried, 42 killed, 12 survived.

### Surviving mutants and whether an invariant should have caught them
- M16 CLIP rejection filter dropped, M17 CLIP `top_k` not widened, M22 CLIP cut to ten removed, M18 TF-IDF `k` not widened, M19 TF-IDF rejection filter dropped, M23 TF-IDF cut `>=` to `>`: real survivors. I3 ("dropped inside each channel before that channel's cut, so a rejection leaves room for the next candidate") should have caught all six. A probe test killed all six (M22 and M23 need rejections that are not among the channel's own results, otherwise the widened fetch makes the cut a no-op).
- M53 per-tag `INSERT OR IGNORE` to `INSERT`: real survivor. Spec section 4 ("insert ... ignoring an existing pair") should have caught it; I1 does not state it. The pair can pre-exist after a whole-row Dismiss (stale page, see above).
- M10 (`_load_rejections` without `.lower()`), M24 (`_get_rejected_tags` without `.lower()`), M26 (final filter without `strip().lower()` on the rejected set): equivalent in practice. Every writer stores the trimmed lower-case form and the consumers re-normalise, so these are defence in depth; only a hand-written upper-case record would show them. No invariant constrains an un-normalised record.
- M35 whole-row `tag in rejected` dedupe dropped: equivalent (INSERT OR IGNORE and the primary key absorb it).
- M11 `if rejecter_sims:` to `if True:`: equivalent while every similarity is positive (`sum([])` is 0). I8 read strictly (tags unchanged when no neighbour rejects) would only be violated for a neighbour set whose total similarity is not positive; CLIP neighbours are not.

### Mutant log (id, want, mutation, result)
Killed mutants list one or two failing tests as examples. M10, M16 to M19, M22 to M24, M26 were declared want=kill; M11 and M35 want=live.

### M1 want=kill: tie test > to >= (rejecters >= carriers drops tag)
  -> killed: 4 failed, 190 passed, 1 warning in 32.42s
     e.g. test_a_neighbours_rejection_is_a_vote_against_the_tag[a-tie-keeps-the-tag-and-subtracts-the-rej
     e.g. test_a_neighbours_rejection_is_a_vote_against_the_tag[every-spelling-entry-is-voted-against-by-

### M2 want=kill: score<=0 to score<0
  -> killed: 1 failed, 193 passed, 1 warning in 32.61s
     e.g. test_a_neighbours_rejection_is_a_vote_against_the_tag[a-score-of-exactly-zero-is-not-recommende

### M3 want=kill: carrier-spelling check dropped
  -> killed: 2 failed, 192 passed, 1 warning in 27.11s
     e.g. test_a_neighbours_rejection_is_a_vote_against_the_tag[a-carrier-that-also-rejected-it-is-not-a-
     e.g. test_a_neighbours_rejection_is_a_vote_against_the_tag[a-neighbour-listing-another-spelling-is-n

### M4 want=kill: own_rejected check dropped
  -> killed: 1 failed, 193 passed, 1 warning in 29.89s
     e.g. test_a_rejection_leaves_room_for_the_next_knn_candidate

### M5 want=kill: min_support < to <=
  -> killed: 18 failed, 176 passed, 1 warning in 29.85s
     e.g. test_a_neighbours_rejection_is_a_vote_against_the_tag[a-negative-score-is-not-recommended]
     e.g. test_a_neighbours_rejection_is_a_vote_against_the_tag[a-neighbour-listing-another-spelling-is-n

### M6 want=kill: early return dropped (rejections read even if no carrier)
  -> killed: 1 failed, 193 passed, 1 warning in 28.30s
     e.g. test_rejections_are_read_once_and_only_when_a_neighbour_carries_a_tag

### M7 want=kill: k-NN rejection read failure continues as if no rejections
  -> killed: 1 failed, 193 passed, 1 warning in 26.17s
     e.g. test_rejections_that_cannot_be_read_leave_the_channel_empty_and_warn

### M8 want=kill: form not lower-cased (case-insensitive rejection side)
  -> killed: 2 failed, 192 passed, 1 warning in 27.04s
     e.g. test_a_neighbours_rejection_is_a_vote_against_the_tag[every-spelling-entry-is-voted-against-by-
     e.g. test_a_neighbours_rejection_is_a_vote_against_the_tag[the-lower-case-record-matches-an-upper-ca

### M9 want=kill: score -= max(rejecter sims) instead of sum
  -> killed: 1 failed, 193 passed, 1 warning in 27.34s
     e.g. test_a_neighbours_rejection_is_a_vote_against_the_tag[a-tie-keeps-the-tag-and-subtracts-the-rej

### M10 want=kill: _load_rejections: no lower-case on read
  -> SURVIVED: 194 passed, 1 warning in 26.79s

### M11 want=live: if rejecter_sims: -> if True: (sum([])=0)
  -> SURVIVED: 194 passed, 1 warning in 29.39s

### M12 want=kill: in-drive restriction: drive equality dropped in _in_drive_file_ids
  -> killed: 4 failed, 190 passed, 1 warning in 26.71s
     e.g. test_only_rejections_of_the_k_nearest_active_files_of_the_drive_count[a file beyond the k neare
     e.g. test_only_rejections_of_the_k_nearest_active_files_of_the_drive_count[an inactive file-rejecter

### M13 want=kill: active restriction dropped in _in_drive_file_ids
  -> killed: 4 failed, 190 passed, 1 warning in 29.57s
     e.g. test_only_rejections_of_the_k_nearest_active_files_of_the_drive_count[a file beyond the k neare
     e.g. test_only_rejections_of_the_k_nearest_active_files_of_the_drive_count[an inactive file-rejecter

### M14 want=kill: rejecter list includes the neighbor even when carrying tag at count test: len compare uses all sims
  -> killed: 1 failed, 193 passed, 1 warning in 25.55s
     e.g. test_a_neighbours_rejection_is_a_vote_against_the_tag[at-min-support-three-rejecters-outnumber-

### M15 want=kill: worker: rejection read failure continues with empty set
  -> killed: 1 failed, 193 passed, 1 warning in 28.58s
     e.g. test_a_file_without_rejections_gets_its_candidates_and_an_unreadable_table_none

### M16 want=kill: CLIP: rejection filter dropped
  -> SURVIVED: 194 passed, 1 warning in 27.48s

### M17 want=kill: CLIP: top_k not widened
  -> SURVIVED: 194 passed, 1 warning in 29.11s

### M18 want=kill: TF-IDF: k not widened
  -> SURVIVED: 194 passed, 1 warning in 25.71s

### M19 want=kill: TF-IDF: rejected-word filter dropped
  -> SURVIVED: 194 passed, 1 warning in 28.82s

### M20 want=kill: final filter: rejected check dropped
  -> killed: 9 failed, 185 passed, 1 warning in 27.76s
     e.g. test_a_dismissed_row_is_replaced_without_the_whole_rows_candidates
     e.g. test_a_dismissed_tag_does_not_come_back_after_regenerate

### M21 want=kill: k-NN channel not given the file's rejections
  -> killed: 1 failed, 193 passed, 1 warning in 29.98s
     e.g. test_a_rejection_leaves_room_for_the_next_knn_candidate

### M22 want=kill: CLIP: cut to MAX after filter dropped
  -> SURVIVED: 194 passed, 1 warning in 28.85s

### M23 want=kill: TF-IDF: cut at >= MAX to > MAX
  -> SURVIVED: 194 passed, 1 warning in 26.41s

### M24 want=kill: worker: _get_rejected_tags no lower-case
  -> SURVIVED: 194 passed, 1 warning in 29.57s

### M25 want=kill: worker: rejections not passed to _generate_candidates
  -> killed: 1 failed, 193 passed, 1 warning in 29.09s
     e.g. test_a_rejection_leaves_room_for_the_next_knn_candidate

### M26 want=kill: final filter strip/lower on rejected set dropped
  -> SURVIVED: 194 passed, 1 warning in 26.77s

### M27 want=kill: per-tag: insert removed
  -> killed: 13 failed, 181 passed, 1 warning in 25.69s
     e.g. test_per_tag_dismiss_answers_404_and_records_nothing[file not active in the index]
     e.g. test_per_tag_dismiss_answers_404_and_records_nothing[file of another drive]

### M28 want=kill: per-tag: tag stored un-normalised
  -> killed: 1 failed, 193 passed, 1 warning in 31.32s
     e.g. test_per_tag_dismiss_records_the_tag_trimmed_and_lower_case

### M29 want=kill: per-tag: failure swallowed (no re-raise)
  -> killed: 3 failed, 191 passed, 1 warning in 34.05s
     e.g. test_a_failed_per_tag_write_leaves_neither_the_row_nor_the_record[a missing table]
     e.g. test_a_failed_per_tag_write_leaves_neither_the_row_nor_the_record[the record insert]

### M30 want=kill: per-tag: needle not lower-cased
  -> killed: 1 failed, 193 passed, 1 warning in 27.09s
     e.g. test_per_tag_dismiss_records_the_tag_trimmed_and_lower_case

### M31 want=kill: whole-row: carried exclusion dropped
  -> killed: 4 failed, 190 passed, 1 warning in 31.11s
     e.g. test_a_tag_labelled_for_another_drive_still_counts_as_carried
     e.g. test_whole_row_dismiss_records_the_candidates_the_file_does_not_carry[all-carried]

### M32 want=kill: whole-row: carried set not lower-cased
  -> killed: 1 failed, 193 passed, 1 warning in 33.24s
     e.g. test_whole_row_dismiss_records_the_candidates_the_file_does_not_carry[carried-other-case]

### M33 want=kill: whole-row: 503 swallowed (core read failure -> no carried tags)
  -> killed: 2 failed, 192 passed, 1 warning in 36.62s
     e.g. test_whole_row_dismiss_with_an_unreadable_core_answers_503_and_changes_nothing[raises]
     e.g. test_whole_row_dismiss_with_an_unreadable_core_answers_503_and_changes_nothing[tables-missing]

### M34 want=kill: whole-row: insert removed
  -> killed: 23 failed, 171 passed, 1 warning in 30.31s
     e.g. test_whole_row_dismiss_records_the_candidates_the_file_does_not_carry[carried-other-case-revers
     e.g. test_whole_row_dismiss_records_the_candidates_the_file_does_not_carry[carried-other-case]

### M35 want=live: whole-row: tag in rejected dedupe dropped (INSERT OR IGNORE covers)
  -> SURVIVED: 194 passed, 1 warning in 25.55s

### M36 want=kill: whole-row: write failure swallowed
  -> killed: 3 failed, 191 passed, 1 warning in 26.43s
     e.g. test_a_failed_whole_row_write_leaves_neither_the_status_nor_the_records[a missing table]
     e.g. test_a_failed_whole_row_write_leaves_neither_the_status_nor_the_records[the record insert]

### M37 want=kill: whole-row: non-string skip dropped
  -> killed: 1 failed, 193 passed, 1 warning in 29.50s
     e.g. test_whole_row_dismiss_records_the_candidates_the_file_does_not_carry[non-strings-and-blanks-sk

### M38 want=kill: whole-row: blank skip dropped
  -> killed: 1 failed, 193 passed, 1 warning in 25.88s
     e.g. test_whole_row_dismiss_records_the_candidates_the_file_does_not_carry[non-strings-and-blanks-sk

### M39 want=kill: whole-row: tag stored without lower-casing
  -> killed: 4 failed, 190 passed, 1 warning in 25.28s
     e.g. test_json_candidates_of_the_row_are_never_changed_by_recording
     e.g. test_whole_row_dismiss_records_the_candidates_the_file_does_not_carry[carried-other-case-revers

### M40 want=kill: whole-row: rejected via UPDATE rowcount==0 404 dropped + row None 404 -> still equivalent?
  -> killed: 1 failed, 193 passed, 1 warning in 32.64s
     e.g. test_whole_row_dismiss_answers_404_and_records_nothing[file with no row]

### M41 want=kill: whole-row: rejection only when status not already dismissed (already-dismissed row not recorded)
  -> killed: 2 failed, 192 passed, 1 warning in 32.53s
     e.g. test_whole_row_dismiss_of_an_already_dismissed_row_records_what_it_still_lists
     e.g. test_whole_row_dismiss_twice_leaves_one_record_each

### M42 want=kill: purge: rejected_tags deletion removed
  -> killed: 3 failed, 191 passed, 1 warning in 41.45s
     e.g. test_a_purge_completes_whether_or_not_the_table_exists
     e.g. test_purging_a_drive_deletes_the_rejections_of_its_files_only

### M43 want=kill: purge: table-exists guard dropped
  -> killed: 2 failed, 192 passed, 1 warning in 38.11s
     e.g. test_a_purge_completes_whether_or_not_the_table_exists
     e.g. test_purge_file_also_wipes_detailed_summary_columns

### M44 want=kill: table creation call removed
  -> killed: 90 failed, 104 passed, 1 warning in 27.36s
     e.g. test_per_tag_dismiss_answers_404_and_records_nothing[file not active in the index]
     e.g. test_per_tag_dismiss_answers_404_and_records_nothing[file of another drive]

### M45 want=kill: table: IF NOT EXISTS dropped (startup twice)
  -> killed: 1 failed, 193 passed, 1 warning in 27.26s
     e.g. test_startup_adds_the_table_when_absent_and_changes_nothing_else_twice_over

### M46 want=kill: table: PRIMARY KEY dropped
  -> killed: 1 failed, 193 passed, 1 warning in 29.33s
     e.g. test_startup_creates_rejected_tags_with_the_columns_and_key_the_spec_names

### M47 want=kill: table: PRIMARY KEY (file_id) only
  -> killed: 11 failed, 183 passed, 1 warning in 25.03s
     e.g. test_a_dismissed_row_is_replaced_without_the_whole_rows_candidates
     e.g. test_whole_row_dismiss_of_an_already_dismissed_row_records_what_it_still_lists

### M48 want=kill: whole-row: insert failure swallowed inside the transaction (writes no longer atomic)
  -> killed: 2 failed, 192 passed, 1 warning in 29.38s
     e.g. test_a_failed_whole_row_write_leaves_neither_the_status_nor_the_records[a missing table]
     e.g. test_a_failed_whole_row_write_leaves_neither_the_status_nor_the_records[the record insert]

### M49 want=kill: per-tag: insert failure swallowed inside the transaction
  -> killed: 2 failed, 192 passed, 1 warning in 31.13s
     e.g. test_a_failed_per_tag_write_leaves_neither_the_row_nor_the_record[a missing table]
     e.g. test_a_failed_per_tag_write_leaves_neither_the_row_nor_the_record[the record insert]

### M50 want=kill: per-tag: also records when the tag is not a candidate (insert before the absent-tag exit)
  -> killed: 1 failed, 193 passed, 1 warning in 26.36s
     e.g. test_per_tag_dismiss_of_a_tag_that_is_not_a_candidate_records_nothing

### M51 want=kill: purge: delete not scoped to the file
  -> killed: 3 failed, 191 passed, 1 warning in 27.85s
     e.g. test_a_purge_completes_whether_or_not_the_table_exists
     e.g. test_purging_a_drive_deletes_the_rejections_of_its_files_only

### M52 want=kill: whole-row: INSERT OR IGNORE -> INSERT (second dismiss)
  -> killed: 1 failed, 193 passed, 1 warning in 29.83s
     e.g. test_whole_row_dismiss_twice_leaves_one_record_each

### M53 want=kill: per-tag: INSERT OR IGNORE -> INSERT
  -> SURVIVED: 194 passed, 1 warning in 34.54s

### M54 want=kill: per-tag: row status not set to dismissed when last candidate removed
  -> killed: 2 failed, 192 passed, 1 warning in 28.88s
     e.g. test_dismissing_the_last_candidate_marks_the_row_dismissed
     e.g. test_per_tag_dismiss_of_the_last_candidate_records_it_and_dismisses_the_row


### Probe (run from outside the tree, mounted at /probe; not part of the repository)
- baseline c5d28bb: 2 passed (room tests), then 4 passed (room tests plus rejections that are not among the channel's results).
- vs M16 (CLIP filter dropped): test_clip_room failed.
- vs M17 (CLIP top_k not widened): test_clip_room failed.
- vs M18 (TF-IDF k not widened): test_tfidf_room failed.
- vs M19 (TF-IDF filter dropped): test_tfidf_room failed.
- vs M22 (CLIP cut removed): test_clip_cut_with_rejections_that_are_not_concepts failed.
- vs M23 (TF-IDF cut off by one): test_tfidf_cut_with_rejections_that_are_not_words failed.

Counting for the last line: 3 review findings (F1 to F3) + 12 surviving mutants = 15. F1 and the six real channel survivors are the same gap seen twice.

TOTAL: 15 findings
