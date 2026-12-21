# AI tag candidates: drop words the file's name already holds, and dismiss a tag on all its files at once

SPEC-ID: SPEC-ADDON-230
SPEC-ID: SPEC-ADDON-231

Approval:

## Summary

Two changes to the intelligence addon's AI tag suggestions, for the single owner of a drive.

- SPEC-ADDON-230. A candidate that is a word of the file's own name (its folder names,
  its file name or its title) is not suggested. The name search already finds the file by
  that word, so the tag would add no filter that does not exist. The worker drops it for
  every producer (k-NN, CLIP, TF-IDF, the LLM). The match is a comparison of whole words
  split by Unicode character classes, with no vocabulary of any language, and it errs
  toward keeping a candidate.
- SPEC-ADDON-231. The AI tags page gets "Dismiss all", the counterpart of "Approve all":
  for the selected tag it dismisses the tag on every file that lists it, in one request,
  and records the rejection of SPEC-ADDON-226 for each of those files. The target is the
  tag's whole file list, not a hand-picked subset of it.

Measured on this machine's data before design (the test drives, 28 pending rows,
148 candidates): 4 candidates (2.7%) were a whole word of their file's path or title, all
on one file and all produced by the LLM, not by TF-IDF. The sample is small; production
was not measured.

## Required items

### 1. Normal flow

SPEC-ADDON-230.

1. The worker takes a file to tag. After it reads the file's rejections (SPEC-ADDON-226)
   it reads the file's drive-relative path from core and takes the file's title from its
   indexed row.
2. It builds the file's name words: for each folder name, the file name without its last
   extension, and the title, the normalized text of the whole component and each maximal
   run of letters and digits in it. Normalizing is NFKC, then case folding, then trimming.
   A run is a stretch of characters whose Unicode general category is a letter (`L*`) or a
   number (`N*`); every other character, `_` and `-` included, ends a run.
3. The TF-IDF channel drops a keyword that is a name word before its cut to the top
   candidates, so the next keyword takes its place. The final filter drops every
   candidate that is a name word, so k-NN, CLIP and LLM output is covered too.
4. What remains is saved as before.

SPEC-ADDON-231.

1. The viewer selects a tag on `/drive/{drive}/addons/intelligence/ai-tags`. The header
   shows "Dismiss all N" beside "Approve all N".
2. Pressing it asks the server for the tag's file list (the request "Approve all" makes),
   and opens a dialog that names the tag and the number of files, which is the full
   count and is not capped at 10,000.
3. Confirming sends one request `POST /suggested-tag-index/dismiss-tag` with the tag. The
   server computes the same list the page shows, then in one write transaction, for every
   file in it, removes the tag (trimmed, case-insensitive) from the row's candidates, sets
   the row to `dismissed` when no candidate remains, and records the tag, trimmed and
   lower-cased, in `rejected_tags` for that file. It answers the number of files changed.
4. The page removes the tag's row from the list and shows the tag's empty state, with
   the number dismissed.

### 2. Failure cases

SPEC-ADDON-230.

- Core cannot be read for the file's path: the worker generates without the name filter and
  logs a warning. A suggestion that repeats a name word is harmless, so failing open is
  chosen over writing nothing.
- A file with no folders: only the file name and the title count.
- Every candidate is a name word: no row is written, as with all candidates rejected
  (SPEC-ADDON-226); the file is retried by the usual triggers and ends the same way.

SPEC-ADDON-231.

- Core cannot be read: 503, nothing written.
- A write fails: the transaction is rolled back, the request fails, nothing is recorded.
- `auto_tags` set to `"false"`: 400, as per-tag Dismiss does.
- The request fails on the page: the dialog closes with an error line and a retry, the
  list and counts unchanged.

### 3. States

SPEC-ADDON-230: none. The filter holds no state.

SPEC-ADDON-231, page: idle -> confirming (dialog open) -> running (request in flight) ->
done (tag row gone, empty state) or failed (error line, back to idle with the tag's list
as before). Cancel in the dialog returns to idle. While confirming or running, no
Approve, Dismiss, Approve all or Dismiss all can start.

### 4. Data read and written

- Read (230): core `files.file_path` for the file, the search DB `indexed_files.title`.
- Read (231): core `files`, `file_tags` and `tags` (which files carry the tag), the search
  DB `suggested_tags`, `indexed_files`.
- Written (231): search DB `suggested_tags` (`tags`, `status`) and `rejected_tags`.
- Written (230): only the existing `suggested_tags` row for the file, with fewer
  candidates. No table, column or migration is added.

### 5. External services

None. Both changes use the addon's own databases and the existing read-only core session.

### 6. Authorization

Unchanged. The route sits beside the other `/suggested-tag-index` routes: the drive comes
from `require_drive`, the addon policy and a locked drive close it at the proxy (404, 403),
and the request touches only files of that drive.

### 7. Effect on existing features

- `_filter_tags`, `_safe_tfidf_candidates` and `_process_file` in `auto_tags.py` gain the
  name words. The older tests that call them stay valid because the new argument is
  optional.
- The candidate lists handed to the LLM as "reference candidates" are the channels'
  output, so TF-IDF's name words no longer reach the LLM as references. The LLM still sees
  the file name and may output a name word; the final filter removes it.
- Pending rows written before this change are not rewritten. Regenerate and files tagged
  later follow the new rule.
- Per-tag Dismiss and whole-row Dismiss, Approve and Approve all behave as before. The
  rejection a bulk dismiss records is the one SPEC-ADDON-226 reads, so it also counts as
  a vote against the tag for similar files, as a hand-made dismissal does.
- The tag index endpoints and the page's tag list after a bulk dismiss: the dismissed rows
  are `dismissed`, so the index no longer lists them.

### 8. Error behavior

- 230: a failed read of the path is logged at warning level; the viewer sees nothing.
- 231: the viewer sees one error line with a retry on the page; the server logs a warning
  with the traceback for a failed write and for an unreadable core.

### 9. User-visible behavior

- 230: a file named `旅行/京都/金閣寺.mp4` is no longer offered `京都` or `金閣寺`; a file
  named `party.mp4` is still offered `art`; `おでかけ子ザメ` (a whole run of the title)
  is dropped, `子ザメ` (part of one run) is kept.
- 231: a secondary "Dismiss all N" button beside the primary "Approve all N"; a dialog
  with the tag and the number; after success the tag leaves the list. The agreed design is
  in `docs/process/reviews/feature-ai-tag-name-overlap-and-bulk-dismiss/design/`.

### 10. Non-functional

- 230: three string comparisons per candidate against a set of at most a few dozen words;
  one more read of one core row per file.
- 231: one request and one write transaction, however many files the tag has. The search
  DB write lock is held for the transaction, with no `await` inside it, as the other
  writers do (`get_search_db`). A drive with a tag on many thousands of files is a few
  thousand small updates in that one transaction.
- Privacy: a drive is a security boundary; both changes read and write only the request
  drive's files.

## Touch points

- `addons/intelligence/app/workers/auto_tags.py` (`_process_file`, `_safe_tfidf_candidates`, `_filter_tags`; reads the file's core path)
- `addons/intelligence/app/name_words.py` (new: the pure word-set builder)
- `addons/intelligence/app/routers/suggested_tag_index.py` (new route `POST /suggested-tag-index/dismiss-tag`)
- search DB tables `suggested_tags` and `rejected_tags` (written by 231), core tables `files`, `file_tags`, `tags` (read)
- `addons/intelligence/frontend/api.ts` (a client for the route)
- `addons/intelligence/frontend/AiTagsPage/AiTagsPageContainer.tsx`, `addons/intelligence/frontend/AiTagsPage/AiTagsPagePresenter.tsx` (the button, the dialog, the states)
- `addons/intelligence/frontend/messages/ja.json`, `addons/intelligence/frontend/messages/en.json`
- `docs/addons/intelligence.md`, `docs/user-guide/tags-and-relations.md`
- `.claude/rules/design-decisions.md` (one line under LLM features)
- Rules passed through: drive boundary, `backend-conventions.md` Prohibitions (no language vocabulary), addons rules in `design-decisions.md`
- Protected paths edited: none

## Invariants

I1. A candidate whose normalized form (NFKC, case-folded, trimmed) equals the normalized whole text of a component of the file's drive-relative path (each folder name, the file name without its last extension) or of its title, or equals one maximal run of letters and numbers of such a component, is not written into the file's suggestions, whichever of k-NN, CLIP, TF-IDF or the LLM produced it.
I2. A candidate that only contains a name word, or lies inside one run of a name, is kept: `art` for `party.mp4`, `子ザメ` for `おでかけ子ザメ`; `_` and `-` end a run, and only the Unicode categories `L*` and `N*` make one, with no word list of any language.
I3. The TF-IDF channel drops its name words before its cut, so a dropped keyword leaves room for the next one.
I4. When the file's path cannot be read from core, the worker generates as it does without this change and writes the suggestions, and the filter writes nothing to `rejected_tags` or to any other table.
I5. `POST /suggested-tag-index/dismiss-tag` changes exactly the rows of the files the tag's file list holds for the request drive at that moment, uncapped by the 10,000 listing limit: it removes the tag (trimmed, case-insensitive) from each row's candidates, sets the row `dismissed` only when none remain, and records the tag, trimmed and lower-cased, in `rejected_tags` for that file; no other row, no file tag, no frontmatter changes.
I6. A bulk dismiss is all or nothing: when core cannot be read it answers 503 and writes nothing, and a failed write leaves every row's candidates and status, and `rejected_tags`, as they were.
I7. A bulk dismiss leaves a file that carries the tag in core, a file that is in trash or missing, and a file of another drive unchanged and records no rejection for it; a repeat of the same request, or a tag no pending file lists, succeeds with a count of 0 and changes nothing.
I8. The number in the "Dismiss all" confirmation equals the number of files the dismissal changes, and the number the success state reports equals the files changed.
I9. While a "Dismiss all" is confirming or running, and while an "Approve all" is, no Approve, Dismiss, Approve all or Dismiss all can start anywhere on the page; after a failure the tag's list, counts and cards are as they were and a retry is offered.
I10. With `auto_tags` set to `"false"` the route answers 400 and writes nothing, and a drive whose addon policy is off or that is locked closes it as it closes the other `/suggested-tag-index` routes.

## Revises

SPEC-ADDON-220 I11. While Approve all or Dismiss all runs, no Approve, Dismiss, Approve all or Dismiss all can start anywhere on the page, and leaving the page starts no further file.

## Checked, no action

- Hand-picking several files for one dismissal: the request asks for a tag across its files, which is the counterpart of Approve all. A subset is a different feature.
- Rejecting a name word and remembering it as a rejection: a name word is not "not for this kind of file", it is redundant. Writing it to `rejected_tags` would also feed the k-NN vote against the tag for other files, which is wrong. The filter writes nothing (I4).
- Dropping already pending name-word candidates: pending rows are not rewritten. The owner has not seen them as wrong, and Regenerate applies the rule. The tag list shows what is pending, which is the truthful view.
- Filtering at read time in the tag index: it would make the list differ from what the file page shows for the same row.
- Matching by substring, the way the name search does: `cat` in `category` would silence a wanted CLIP tag. Whole-word equality fails toward keeping, so a missed duplicate costs one more suggestion to dismiss, and a wrongly silenced tag costs a suggestion the owner never sees.
- Script-change boundaries as extra word edges (kana to kanji): needs per-script rules, which the Prohibitions in `backend-conventions.md` forbid unless measured. Not done; `子ザメ` stays visible.
- Stemming or plural folding (`cats` for `cat`): language-dependent.
- Per-file progress and concurrency for the bulk dismiss, like Approve all: the work is one write transaction on the addon's own DB, where Approve all calls a core write per file. A single request is faster and all-or-nothing; there is nothing to show progress of.
- A dismissed tag's effect on other files' pending rows: the rejection counts as a vote against for later generation only (SPEC-ADDON-226 I9). Nothing is rewritten.
- Undo of a bulk dismiss: there is no undo screen for rejections (SPEC-ADDON-226). The dialog states the count so the owner chooses knowingly.
- Internal API changes: none; the route is the addon's own. R1 to R5 are not engaged.
- Database migration: none.
- Measuring production overlap before approval: the rule fails toward keeping and writes nothing, so the effect size decides only whether it was worth building, not whether it is safe. The local sample is above. Not blocking.
- Backfilling name words in iOS or other clients: the page is the addon's web UI only.
