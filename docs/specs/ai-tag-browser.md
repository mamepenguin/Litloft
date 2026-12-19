# AI tag browser

SPEC-ID: SPEC-ADDON-218
SPEC-ID: SPEC-ADDON-219
SPEC-ID: SPEC-ADDON-220

Approval:

## Summary

The intelligence addon suggests tags per file (`suggested_tags`), and today a suggestion
is used only when someone opens that file and approves it. This adds an "AI tags" page
to the addon, scoped to one drive. It lists every pending suggested tag with the number
of files it is suggested for, lets the viewer pick a tag to see exactly those files, lets
them approve or dismiss the tag on a file from that list, and lets them approve one tag
for all of its files at once. Approval promotes the suggestion into the file's real tags
through the existing tag save path. Until then suggestions stay inside the addon: the
core sidebar, tag list, search and filters never include them. The audience is the single
owner of the library, who has many files with suggestions that nobody has opened.

The page covers suggestions only. Real tags already have a list and a filter in the core
sidebar; a combined list is not part of this change (see Checked, no action).

- SPEC-ADDON-218: the index. Tag list with counts, and the files behind one tag.
- SPEC-ADDON-219: approve or dismiss one tag on one file from the list.
- SPEC-ADDON-220: approve one tag on all of its files.

## Required items

### 1. Normal flow

1. The viewer opens `/drive/{drive}/addons/intelligence/ai-tags`. The page requests the
   tag list for the current drive.
2. The list has one row per tag with its file count, most files first, ties by tag
   name. A search box narrows it client-side by case-insensitive substring over the
   whole loaded list. A tag is identified case-insensitively after trimming: "Foo" and
   "foo" are one row, shown in the spelling most files use (ties: the alphabetically
   first), and `?tag=` holds the lower-cased form.
3. Choosing a tag requests the ids of its files (at most 10,000, ordered by file id, with
   the tag's exact total), then lists them as cards through the core listing
   `POST /api/drives/{drive}/files/query` with those ids, 60 per page, sorted by name
   ascending. The displayed count is the list's count, not the listing's `total`.
4. A card has **Approve** and **Dismiss** for the chosen tag.
   - Approve merges the tag into the file's tags with `saveFileTags` (a `.md` note's
     frontmatter is rewritten, any other file's tags are written), then re-reads the file
     and counts the approval as done only if the tag is now among the file's tags
     (case-insensitive).
   - Dismiss removes that one tag from the file's candidates.
   - After either succeeds the card is removed locally and the count drops by one; later
     pages are not refetched, and the next load recomputes everything.
5. **Approve all** opens a confirmation that names the tag and the number of files it will
   process: the ids are fetched again when the confirmation opens, and N is their number.
   If the tag has more than 10,000 files the confirmation says "first 10,000 of M". On
   confirm it approves the tag on each file, at most 4 at a time, with a progress line.
   A file that already carries the tag when it is read is skipped. At the end the result
   gives the number applied, the number skipped as already tagged, and the list of files
   that failed with the reason for each.
6. The page is reached from a link in the file detail's suggested-tags section (shown only
   where that section is shown) and by its address. Any further entry point is decided
   with the design.

### 2. Failure cases

- Tag list or ids request fails, or the core database cannot be read: the endpoint
  answers 503, the page shows an error state with a retry, and what was already shown is
  kept. A partial or inflated list is never shown.
- The core listing returns fewer files than ids (a file went to trash or became missing
  since): the missing ones are not shown and are not approved.
- Approve on a file already at ten tags: `saveFileTags` can finish without error and
  write nothing. The post-save check fails, the card stays, and it shows "not applied"
  with the reason (tag limit reached). Candidates that can never be valid tags are removed
  from the index by I2.
- Approve on a `.md` note whose frontmatter `saveFileTags` refuses (SPEC-CORE-204 to 206:
  unreadable, or `tags` not a list) throws an error that is not `ConflictError`: it is not
  retried, sends nothing, and shows on the card as a failure with the reason that the
  note's tags cannot be edited here.
- Approve hits `ConflictError` (frontmatter changed under us): refetch the file, merge
  again, save once more. A second failure, or any other error, leaves that file's tags
  unchanged and its card in place with an inline error and a retry.
- Approve all: a failing file does not stop the others and is listed with its reason.
  Running it again fetches the ids again, so it covers only files that still carry the
  candidate.
- Dismiss fails: the card stays with an inline error. Dismissing a tag that is no longer
  among the file's candidates succeeds and changes nothing.
- The viewer navigates away during Approve all: files not yet started are not started;
  files already written stay written.
- While Approve all runs, a second Approve all and the cards' Approve and Dismiss for that
  tag are disabled.

### 3. States

A candidate tag on a file is in one of: **pending** (in `suggested_tags.tags` for the
file, absent from the file's core tags, and a valid tag), **applied** (present in the
file's core tags), **dismissed** (removed from `suggested_tags.tags`). Transitions:
pending → applied (approve), pending → dismissed (dismiss). A row whose last candidate is
dismissed gets status `dismissed`; a row that keeps some candidates keeps its status.
Nothing moves back except regenerate (existing), which replaces the row. A row with status
`dismissed` (from the existing whole-row dismiss) is not in the index, and dismissing a tag
from it leaves it `dismissed`.

### 4. Data read and written

| Store | Read | Written |
|---|---|---|
| addon `suggested_tags` (`file_id`, `tags` JSON, `status`) | index and ids: rows of the drive's files whose status is not `dismissed` | dismiss only: that tag removed from `tags` (case-insensitive) and `status` set to `dismissed` when `tags` becomes empty, in one `get_search_db()` write block |
| addon `indexed_files` (`file_id`, `drive`, `active`) | restricts to the request drive and active files | none |
| core `tags` and `file_tags` (`tags.drive`, `tags.name`) through `get_litloft_db` | the drive's (file, tag name) pairs, to drop candidates already applied | none |
| core `files` (`drive`, `deleted_at`, `missing_since`) through `get_litloft_db` | to drop files in trash or missing | none |
| core file tags and `.md` frontmatter | file content for the merge, and the re-read | approve, through `saveFileTags` and the core endpoints it already uses |
| core listing `POST /api/drives/{drive}/files/query` | cards | none |

No schema change.

### 5. External services

None added. Approve uses core HTTP endpoints that already exist. The LLM is not called.

### 6. Authorization and routes

The addon adds three drive-scoped routes (the proxy requires `X-Lit-Drive`, checks it
against the viewer's accessible drives, and applies `pre_check addon_feature auto_tags`, so
a locked or policy-off drive answers 404):

- `GET /suggested-tag-index/tags` → 200 `{"available": true, "tags": [{"tag", "count"}]}`,
  or `{"available": false}` when `features.auto_tags` is `"false"`; 503 when the core
  database cannot be read.
- `GET /suggested-tag-index/files?tag=<tag>` → 200 `{"available": true, "tag", "total",
  "file_ids"}` (`file_ids` at most 10,000, ordered by file id; `total` exact), or
  `{"available": false}`; 503 as above. The tag is matched case-insensitively.
- `POST /suggested-tag-index/dismiss` with `{"file_id", "tag"}` → 200 `{"status": "ok"}`;
  400 when `auto_tags` is `"false"` (as regenerate answers); 404 when the file is not an
  active indexed file of the request drive or has no row.

Writing tags is authorized by the core's own endpoints, as for the file detail page. No new
Internal API endpoint, so `.claude/rules/internal-api-policy.md` is not engaged. The
existing suggested-tags routes in the manifest are unchanged.

### 7. Effect on existing features

- File detail `SuggestedTagsSection` approves and dismisses the same rows. Its merge helper
  (`mergeAndSaveTags`, retry once on `ConflictError`) moves to a shared module and is
  called the same way, with two-argument `saveFileTags` as SPEC-CORE-206 I7 requires. A tag
  approved there leaves the AI tag index because it is now in the file's tags. A tag
  dismissed on the page leaves the file's other candidates, and the file detail shows
  those.
- Regenerate and the auto-tag worker are unchanged. The worker skips a file that has a row,
  so a file that keeps fewer candidates is not regenerated by itself.
- Core tag list, sidebar tags, search and filters read core tags only and are unchanged.
- Dismiss writes `suggested_tags` rows that the worker also writes (`INSERT OR REPLACE`).
  It runs inside one `get_search_db()` block, which holds the addon's write lock, so the
  read-modify-write of the `tags` JSON is atomic against the worker and other dismisses.
  The two read endpoints use `get_search_db_read` and take no lock.

### 8. Error behavior

Inline, per card, with the file name and a reason in words; page-level error and disabled
states for the index. The addon logs a failed dismiss and an unreadable core database at
warning level with the file id or drive. No stack trace reaches the UI. This view never
swallows a failure into an empty result, unlike the worker's `_get_existing_tags`.

### 9. User-visible behavior

- Page title "AI tags". Tag rows show the tag and its count; the order is count desc then
  name. A tag with no remaining files disappears.
- Counts and lists never include tags already on the file, dismissed ones, or ones that
  could not become tags.
- The page says plainly that these are suggestions that are not yet tags, and that
  approving makes them tags usable in search and filters.
- When `auto_tags` is `"false"` the page shows the disabled state, not an empty list. When
  nothing is pending it says so.
- Text is in `messages/ja.json` and `messages/en.json` of the addon; no emoji.
- The layout, the card contents and any further entry point are fixed by the agreed design
  (see Agreed design).

### 10. Non-functional

- The index reads the drive's candidate rows from the search database and the drive's
  `(file, tag)` pairs from the core database, and merges them in memory in one request; it
  is not one SQL aggregate (the two databases are separate files). It must stay interactive
  for 50,000 files with ten candidates each, and this is measured in R-5.
- The ids endpoint returns at most 10,000 ids (the core listing's `FILE_IDS_QUERY_MAX`).
- Approve all runs at most 4 files at once so the core's file writes are not flooded.
- Privacy: nothing leaves the host; no LLM or external call.

## Touch points

- `addons/intelligence/app/routers/` (a new router module for the index and the per-tag
  dismiss) and `addons/intelligence/app/main.py` (registration)
- `addons/intelligence/manifest.json` (three proxy routes with `pre_check addon_feature auto_tags` and drive required)
- `addons/intelligence/app/database.py` (`get_search_db`, `get_search_db_read`, `get_litloft_db`; no migration)
- addon tables `suggested_tags` and `indexed_files`; core tables `tags`, `file_tags` and `files` (read-only)
- `addons/intelligence/frontend/pages/ai-tags.tsx` and its components (new page)
- `addons/intelligence/frontend/api.ts`
- `addons/intelligence/frontend/SuggestedTagsSection.tsx` (merge helper extracted to a shared module in the same directory; link to the page)
- `addons/intelligence/frontend/messages/ja.json`, `addons/intelligence/frontend/messages/en.json`
- `frontend/src/lib/tags.ts` (`saveFileTags`, `ConflictError`) and `frontend/src/lib/frontmatter.ts` (`extractValidTags`): used, not changed
- core `POST /api/drives/{drive}/files/query` (used, not changed)
- `.claude/rules/design-decisions.md` (access control, tag editing, addons), `.claude/rules/frontend-conventions.md` (i18n)
- `docs/addons/intelligence.md`, `docs/user-guide/` (the page and how to reach it)
- the `addons/intelligence` submodule pointer in this repository

## Invariants

I1. The tag list, the file ids for a tag and every count include only files of the request drive that are neither in trash nor missing in core; a suggestion of another drive never appears.
I2. A candidate is not counted, and its file is not listed under it, when its row is `dismissed`, when it is already among the file's core tags (case-insensitive), or when it is not a tag `saveFileTags` accepts (letters, digits, `_` and `-` only, at most 30 characters).
I3. "Foo" and "foo" on different files are one tag row: the count is the number of distinct files, and the ids endpoint matches the tag case-insensitively.
I4. When the core database cannot be read, the tag list and the ids endpoint answer 503; they never return a list or count that treats applied tags as pending.
I5. Opening the page, searching, choosing a tag and paging write nothing: core tags, frontmatter and `suggested_tags` are unchanged.
I6. A suggested tag becomes a file tag only through Approve, which saves through `saveFileTags` and never removes or replaces any existing tag of the file.
I7. Approve counts a file as done only when the file's tags, re-read after the save, contain the tag; otherwise the file's tags are as they were, its card stays, and it shows the reason.
I8. On `ConflictError` Approve refetches the file and retries once; a second failure, or any error that is not `ConflictError` (a note `saveFileTags` refuses included), is not retried and is reported on that file.
I9. Approve all continues past a failing file, skips and separately counts a file that already carries the tag, and reports exactly the files that failed with their reasons; running it again processes only files that still carry the candidate.
I10. The number in the Approve all confirmation equals the number of files the run will process, and when the tag has more than 10,000 files the confirmation says "first 10,000 of M".
I11. While Approve all runs for a tag, no second run and no card Approve or Dismiss for that tag can start, and leaving the page starts no further file.
I12. Dismiss removes only the given tag (case-insensitive) from the file's candidates inside one write transaction, keeps its other candidates and the row's status unless none remain, answers success without change when the tag is already absent, answers 404 for a file that is not an active indexed file of the request drive, and changes nothing in core.
I13. With `auto_tags` set to `"false"` the two read endpoints answer `available: false`, dismiss answers 400, and the page shows the disabled state; for a drive whose addon policy is off the proxy answers 404.
I14. After the merge helper moves to a shared module, the file detail's Approve, Accept all and Dismiss save the same tags, with the same single retry on `ConflictError`, as before.

## Checked, no action

- Cross-drive aggregation of AI tags: a drive is a security boundary; the page is per drive.
- A combined list of real tags and suggestions, which the request first described: real tags already have a list and filter in the core sidebar, and the new value is the suggestions' own view. A combined page is left for later; this is a question for the human.
- Consuming the candidate when approving (removing it from `suggested_tags`): the index drops applied tags by comparing with the file's tags, and keeping the row leaves the file detail unchanged. A tag a viewer later removes from the file reappears as a candidate; accepted as the cost of not writing the addon DB on approve.
- Auto-approving by confidence or count: suggestions are never auto-applied (`design-decisions.md`, LLM features). Approve all is a confirmed human action.
- Hiding files at the ten-tag limit from the index: not done; the card fails with the reason, so the owner sees why a tag did not apply.
- Dismissing a tag across all of its files at once, editing or renaming a candidate, and showing suggestions in the core sidebar or global search: out of scope.
- Regenerating a file whose candidates were mostly dismissed: the worker skips any file with a row, as it does after the existing whole-row dismiss.
- Internal API changes: none; the addon reads core data through its existing read-only core session and the public listing, so R1–R5 are not engaged.
- Database migration: none; dismissal rewrites the existing `tags` JSON and `status`.
- A row whose `tags` JSON does not parse: treated as having no candidates, as the single-file endpoint does.
- Whether `.md` notes cap at ten tags inside `editTags`: the post-save re-read in I7 decides, so the page does not depend on the answer.
- `.md` and other files differ inside `saveFileTags`; the page does not branch on type.

## Agreed design

To be filled once the design artifact is agreed with the human: its URL, the directory
`docs/process/reviews/ai-tag-browser/design/`, and the visible decisions as checkable lines
(regions and their order, columns at a stated width, card size, controls and labels, the
states drawn). The spec is not approved before this section is filled.
