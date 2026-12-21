# AI tag candidates: drop words the file's name already holds, and dismiss a tag on all its files at once

SPEC-ID: SPEC-ADDON-230
SPEC-ID: SPEC-ADDON-231

Approval: sha256:c282059c1d6056d272c1148e0a1f98a71f3750ca1ac6fabcb5ed28b3de5f6115 Yuichi Senga 2026-12-22

## Summary

Two changes to the intelligence addon's AI tag suggestions, for the single owner of a drive.

- SPEC-ADDON-230. A candidate that is a word of the file's own name (its folder names,
  its file name or its title) is not suggested. The owner already finds
  the file by that word: the name search matches the title and the folder, and the file name is the title unless the owner changed it. The worker drops it for
  every producer (k-NN, CLIP, TF-IDF, the LLM). The match is a comparison of whole words
  split by Unicode character classes, with no vocabulary of any language, and it errs
  toward keeping a candidate.
- SPEC-ADDON-231. The AI tags page gets "Dismiss all", the counterpart of "Approve all":
  for the selected tag it dismisses the tag on the files the confirmation dialog counted,
  in one request that carries those file ids, and records the rejection of SPEC-ADDON-226
  for each. Like Approve all it takes the first 10,000 files of a larger list. The target is
  the tag's file list, not a hand-picked subset of it.

Measured on this machine's data before design (the test drives, 28 pending rows,
148 candidates): 4 candidates (2.7%) were a whole word of their file's path or title, all
on one file and all produced by the LLM, not by TF-IDF. The sample is small; production
was not measured.

## Required items

### 1. Normal flow

SPEC-ADDON-230.

1. The worker takes a file to tag. After it reads the file's rejections (SPEC-ADDON-226)
   it reads the file's drive-relative path and its title from core's `files` row, the two
   fields the name search matches.
2. It builds the file's name words: for each folder name, the file name without its last
   extension, and the title, the normalized text of the whole component and each maximal
   run of letters and digits in it. Normalizing is NFKC, then case folding, then trimming.
   A run is a stretch of characters whose Unicode general category is a letter (`L*`) or a
   number (`N*`); every other character, `_` and `-` included, ends a run.
3. The CLIP, TF-IDF and k-NN channels each fetch as many more candidates as the file has
   normalized name words, drop the name words, and then cut to their usual number, so the
   next candidate takes the place of a dropped one. `tag_knn.py` is not changed: the k-NN
   channel asks it for more. The final filter drops every name word again, so the LLM's
   output is covered too.
4. What remains is saved as before.

SPEC-ADDON-231.

1. The viewer selects a tag on `/drive/{drive}/addons/intelligence/ai-tags`. The header
   shows "Dismiss all N" beside "Approve all N".
2. Pressing it asks the server for the tag's file list (the request "Approve all" makes)
   and opens a dialog that names the tag and the number of ids the list returned: at most
   10,000, and for a larger list "first 10,000 of M", as Approve all's dialog says.
3. Confirming sends one request `POST /suggested-tag-index/dismiss-tag` with the body
   `{"tag": <string>, "file_ids": [<string>, ...]}` (at most 10,000 entries, repeats included;
   more is 422; an empty list answers `dismissed: 0`). The server computes the drive's whole
   list for the tag, not the 10,000 the files endpoint returns, with the function the list
   endpoints use, keeps the ids that are in it (a repeated id counts once), and in one
   write transaction, for each of them, removes the
   tag (trimmed, case-insensitive) from the row's candidates, sets the row to `dismissed`
   when no candidate remains, and records the tag, trimmed and lower-cased, in
   `rejected_tags` for that file. It answers `{"status": "ok", "dismissed": <number of
   files changed>}`.
4. The page drops the Approve all result panel and the card errors, reloads the tag index
   and the tag's file list, and shows "N dismissed" (the `dismissed` the server answered)
   above them. When no file remains it is the tag's empty state; when some remain (the list
   had more than 10,000, or files arrived after the dialog opened) the remaining cards stay,
   with the count of what is left. When the server answers 0 no line is shown.

### 2. Failure cases

SPEC-ADDON-230.

- The core read raises, or core has no row for the file: the worker generates without the name
  filter and logs a warning. A suggestion that repeats a name word is harmless, so failing
  open is chosen over writing nothing.
- A file with no folders: only the file name and the title count. A NULL title adds no words.
- Every candidate is a name word: no row is written, as with all candidates rejected
  (SPEC-ADDON-226); the file is retried by the usual triggers and ends the same way, each
  retry running the channels and, when a profile resolves, one LLM call. Accepted, and
  stated in item 10.

SPEC-ADDON-231.

- Core cannot be read: 503, nothing written.
- A write fails: the transaction is rolled back, the request answers 500, nothing is recorded.
- `auto_tags` set to `"false"`: 400, as per-tag Dismiss does.
- Pressing "Dismiss all" when the file list answers `available: false`, an empty list or
  an error: the same three outcomes as Approve all (the disabled state, the empty state
  with the list cleared, and the error line with a retry); no dialog opens.
- The dismissal request fails on the page: the dialog closes with an error line and a
  retry; the list, counts and cards are unchanged. "Retry" re-presses the button: it
  fetches the list again and opens the dialog with the count of that moment.
- The selected tag changed by browser navigation while the request was in flight: the
  response reloads only the tag index and shows no result line for the other tag.
- The response is lost after the server committed: the retry answers 0 and the page shows
  the empty state alone.
- A file is approved in another tab after the dialog opened: if the server sees the tag
  applied it leaves that file alone (I7); in the instant between that check and the write
  the file may get a rejection for a tag it carries, which a carried tag overrides
  (SPEC-ADDON-226 I3, I5), so it is harmless.

### 3. States

SPEC-ADDON-230: none. The filter holds no state.

SPEC-ADDON-231, page: idle -> loading the list (button busy) -> confirming (dialog open) ->
running (request in flight) -> done (tag row gone, empty state) or failed (error line; the
state is idle again with the tag's list as before). Cancel in the dialog returns to idle;
loading the list can also end in the disabled, empty or error outcome of item 2. Not
allowed: I9's list, which applies in the same way while Approve all loads its list, shows
its dialog or runs.

### 4. Data read and written

- Read (230): core `files.file_path` and `files.title` for the file.
- Read (231): core `files`, `file_tags` and `tags` (which files carry the tag), the search
  DB `suggested_tags`, `indexed_files`: the same reads as the list endpoints.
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

- `_filter_tags`, `_safe_tfidf_candidates`, `_safe_clip_candidates`, `_generate_candidates`
  and `_process_file` in `auto_tags.py` gain the name words. The older tests that call
  them stay valid because the new argument is optional.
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
- 231: a secondary button beside the primary "Approve all N" (ja `{count} 件すべて却下`, en `Dismiss all {count}`); a dialog titled ja `「{tag}」を {count} 件すべて却下しますか` / en `Dismiss “{tag}” for all {count} files?` whose body says the tag will not be suggested again for these files and that it cannot be undone, and whose actions are ja `キャンセル` and `{count} 件を却下` / en `Cancel` and `Dismiss {count}`; running ja `却下中…` / en `Dismissing…`; failure ja `却下できませんでした。何も変更されていません。` / en `Could not dismiss. Nothing was changed.`; result ja `{count} 件を却下しました` / en `Dismissed {count} files`. The agreed design is
  in `docs/process/reviews/feature-ai-tag-name-overlap-and-bulk-dismiss/design/`.

### 10. Non-functional

- 230: three string comparisons per candidate against a set of at most a few dozen words;
  one more read of one core row per file. A file whose candidates are all name words (or
  all rejected) is picked up again by every trigger that enqueues files without a row
  (startup in `on_index` mode, the indexer), and each pass runs the three channels and,
  when a profile resolves, one LLM call, possibly off-host. This is accepted: such files
  are few, and recording the outcome would add a stored state.
- 231: one request and one write transaction for at most 10,000 files, a few thousand small
  updates at most. The search DB write lock is held for the transaction, with no `await`
  inside it, as the other writers do (`get_search_db`); the indexer's writers wait for it
  for at most their lock timeout.
- Privacy: a drive is a security boundary; both changes read and write only the request
  drive's files.

## Touch points

- `addons/intelligence/app/workers/auto_tags.py` (`_process_file`, `_safe_tfidf_candidates`, `_filter_tags`; reads the file's core path)
- `addons/intelligence/app/name_words.py` (new: the pure word-set builder)
- `addons/intelligence/app/routers/suggested_tag_index.py` (new route `POST /suggested-tag-index/dismiss-tag`)
- `addons/intelligence/manifest.json` (the route's proxy entry: `POST`, `pre_check` `addon_feature` `auto_tags`, `require_drive`, `timeout` 30 as the list routes have), `addons/intelligence/tests/test_spec_addon_218_ai_tag_manifest.py` (pins the route table)
- the core pointer for `addons/intelligence` (an addon change reaches core only through the bumped gitlink)
- search DB tables `suggested_tags` and `rejected_tags` (written by 231), core tables `files`, `file_tags`, `tags` (read)
- `addons/intelligence/frontend/api.ts` (a client for the route)
- `addons/intelligence/frontend/AiTagsPage/AiTagsPageContainer.tsx`, `addons/intelligence/frontend/AiTagsPage/AiTagsPagePresenter.tsx` (the button, the dialog, the states)
- `addons/intelligence/frontend/messages/ja.json`, `addons/intelligence/frontend/messages/en.json`
- `docs/addons/intelligence.md`, `docs/user-guide/tags-and-relations.md`
- `.claude/rules/design-decisions.md` (one line under LLM features)
- Rules passed through: drive boundary, `backend-conventions.md` Prohibitions (no language vocabulary), addons rules in `design-decisions.md`
- Protected paths edited: none

## Invariants

I1. A candidate whose normalized form (NFKC, case-folded, trimmed) equals the normalized whole text of a component of the file's drive-relative path in core (each folder name, the file name without its last extension) or of its core title, or equals one maximal run of letters and numbers of such a component, is not written into the file's suggestions, whichever of k-NN, CLIP, TF-IDF or the LLM produced it.
I2. A candidate that only contains a name word, or lies inside one run of a name, is kept: `art` for `party.mp4`, `子ザメ` for `おでかけ子ザメ`; `_` and `-` end a run, and only the Unicode categories `L*` and `N*` make one, with no word list of any language.
I3. The CLIP, TF-IDF and k-NN channels each drop name words before their own cut, fetching as many more candidates as the file has normalized name words (spellings of one name word beyond that are not covered), so a name word does not take a place from another candidate; the k-NN function's own output for given arguments is unchanged.
I4. When the file's path and title cannot be read from core, the worker generates as it does without this change and writes the suggestions, and the filter writes nothing to `rejected_tags` or to any other table.
I5. `POST /suggested-tag-index/dismiss-tag` changes exactly the rows of the files whose ids the request names and that are in the request drive's list for that tag (the list the list endpoints return, with all its exclusions) at that moment: it removes the tag (trimmed, case-insensitive) from each row's candidates, sets the row `dismissed` only when none remain, and records the tag, trimmed and lower-cased, in `rejected_tags` for that file; no other row, no file tag, no frontmatter changes.
I6. A bulk dismiss is all or nothing: when core cannot be read it answers 503 and writes nothing, and a failed write leaves every row's candidates and status, and `rejected_tags`, as they were.
I7. A bulk dismiss leaves a named file unchanged, with no rejection, when the list the list endpoints build does not hold it, whatever the reason (its row is `dismissed`, it has no row, its indexed row is inactive or of another drive, core holds it in trash, missing or another drive, it carries the tag in core, the tag is not one `saveFileTags` accepts); a repeat of the same request, or a tag no pending file lists, answers `dismissed: 0` and changes nothing.
I8. The number in the "Dismiss all" dialog equals the number of ids the request carries, and a file the dialog did not count is never dismissed by that request.
I9. While Approve all or Dismiss all is loading its list, showing its dialog or running, no card Approve or Dismiss, Approve all or Dismiss all can start anywhere on the page, the selected tag cannot be changed or cleared and the cards cannot be paged; neither Approve all nor Dismiss all can start while a card action is in flight; leaving the page starts no further file; and after a failure the tag's list, counts and cards are as they were and a retry is offered.
I10. The route is declared in the addon's manifest so the proxy reaches it under `pre_check` `addon_feature` `auto_tags` with `require_drive`; with `auto_tags` set to `"false"` it answers 400 and writes nothing (body validation comes first: more than 10,000 entries answers 422), and a drive whose addon policy is off or that is locked closes it as it closes the other `/suggested-tag-index` routes.

## Revises

SPEC-ADDON-220 I11. While Approve all or Dismiss all is loading its list, showing its dialog or running, no card Approve or Dismiss, Approve all or Dismiss all can start anywhere on the page, the selected tag cannot be changed or cleared and the cards cannot be paged; neither Approve all nor Dismiss all can start while a card action is in flight; leaving the page starts no further file; and after a failure the tag's list, counts and cards are as they were and a retry is offered.
SPEC-ADDON-226 I3. A tag rejected for a file (compared trimmed and case-insensitively) is never written into that file's suggestions by the worker, whichever of k-NN, CLIP, TF-IDF or the LLM produced it, including after Regenerate; it is dropped inside each channel before that channel's cut, so a rejection leaves room for the next candidate; and apart from the k-NN votes of I6 and the drop of the file's own name words (SPEC-ADDON-230 I1, made in the same places), only the file's own rejections shape its suggestions.

## Checked, no action

- The Prohibitions in `backend-conventions.md` (no language-dependent rules): the name rule uses Unicode general categories, NFKC and case folding, and no vocabulary or grammar of any language, so the first clause does not apply. Its reach does depend on script, and the author claims the second clause as well: in a name written without spaces, a name word is found only when it is a whole component or is delimited by punctuation or a space (measured on the local sample: the four dropped candidates were all delimited Japanese title parts; none was a TF-IDF keyword). The rule fails toward keeping a candidate, and a kept candidate is the state before this change, so the closed path is a designed state and not a degradation.
- Message parity: ja and en keys are enforced by the addon's existing message tests, so no invariant; the strings of item 9 are the agreed text.
- Name words are matched against the whole path including the file name, and with NFKC and case folding, which is wider than the name search (NFC and an ASCII-only `ilike`): a full-width `ＡＢＣ` folder drops `abc`, which the search would not find. Kept as designed because it errs only for width and case variants of the same word; the owner is asked at approval.
- Name words never becoming tags: the owner's own argument is that the name search finds them. A tag is an exact filter and also feeds collections and k-NN, so a file in `京都/` will not carry `京都` unless the owner adds it by hand, and k-NN will not spread it to similar files. This follows from the request; whether it is wanted for the title and the folders alike is the owner's question at approval.
- Hand-picking several files for one dismissal: the request asks for a tag across its files, which is the counterpart of Approve all. A subset is a different feature.
- Rejecting a name word and remembering it as a rejection: a name word is not "not for this kind of file", it is redundant. Writing it to `rejected_tags` would also feed the k-NN vote against the tag for other files, which is wrong. The filter writes nothing (I4).
- Dropping already pending name-word candidates: pending rows are not rewritten. The owner has not seen them as wrong, and Regenerate applies the rule. The tag list shows what is pending, which is the truthful view.
- Filtering at read time in the tag index: it would make the list differ from what the file page shows for the same row.
- Matching by substring, the way the name search does: `cat` in `category` would silence a wanted CLIP tag. Whole-word equality fails toward keeping, so a missed duplicate costs one more suggestion to dismiss, and a wrongly silenced tag costs a suggestion the owner never sees.
- Script-change boundaries as extra word edges (kana to kanji): needs per-script rules, which the Prohibitions in `backend-conventions.md` forbid unless measured. Not done; `子ザメ` stays visible.
- Stemming or plural folding (`cats` for `cat`): language-dependent.
- Per-file progress and concurrency for the bulk dismiss, like Approve all: the work is one write transaction on the addon's own DB, where Approve all calls a core write per file. A single request is faster and all-or-nothing; there is nothing to show progress of.
- A bulk dismiss that dismisses everything the tag lists at the moment of the request, without ids: the number in the dialog could then differ from what is dismissed. The ids bind the action to what the owner saw (I8), at the price of the 10,000 cap Approve all already has.
- Re-checking core inside the write transaction: the window between the core read and the write is milliseconds, one owner, and a rejection on a file that carries the tag is overridden by the tag (SPEC-ADDON-226 I5).
- The title read from core against the indexed title: the indexed one is refreshed only when a file moves, while the name search reads core, so core is used.
- A new stored marker for "every candidate was a name word": it would stop the repeated recomputation but adds state; the repeat is accepted in item 10.
- A dismissed tag's effect on other files' pending rows: the rejection counts as a vote against for later generation only (SPEC-ADDON-226 I9). Nothing is rewritten.
- Undo of a bulk dismiss: there is no undo screen for rejections (SPEC-ADDON-226). The dialog states the count so the owner chooses knowingly.
- Internal API changes: none; the route is the addon's own. R1 to R5 are not engaged.
- Database migration: none.
- Measuring production overlap before approval: the rule fails toward keeping and writes nothing, so the effect size decides only whether it was worth building, not whether it is safe. The local sample is above. Not blocking.
- Backfilling name words in iOS or other clients: the page is the addon's web UI only.
