# AI tag browser

SPEC-ID: SPEC-ADDON-218
SPEC-ID: SPEC-ADDON-219
SPEC-ID: SPEC-ADDON-220

Approval:

## Summary

The intelligence addon suggests tags per file (`suggested_tags`), and today a suggestion
is used only when someone opens that file and approves it. This adds an "AI tags" page
to the addon, scoped to one drive: it lists every pending suggested tag with the number
of files it is suggested for, lets the viewer pick a tag to see exactly those files, lets
them approve or dismiss the tag on a file from that list, and lets them approve one tag
for all of its files at once. Approval promotes the suggestion into the file's real tags
through the existing tag save path. Until then suggestions stay inside the addon: the
core sidebar, tag list, search and filters never include them. The audience is the single
owner of the library, who has many files with suggestions that nobody has opened.

- SPEC-ADDON-218: the index. Tag list with counts, and the files behind one tag.
- SPEC-ADDON-219: approve or dismiss one tag on one file from the list.
- SPEC-ADDON-220: approve one tag on all of its files.

## Required items

### 1. Normal flow

1. The viewer opens `/drive/{drive}/addons/intelligence/ai-tags` (entry point: see the
   design). The page asks the addon for the tag summary of the current drive.
2. The summary lists each candidate tag with its file count, most files first, ties by
   tag name. A search box narrows the list by substring.
3. Choosing a tag (the choice is kept in the URL as `?tag=`) asks the addon for the ids
   of the files that carry that candidate, then lists those files as cards through the
   core listing `POST /api/drives/{drive}/files/query` with those ids, paged.
4. A card has **Approve** and **Dismiss** for the chosen tag. Approve merges the tag into
   the file's tags with `saveFileTags` (a `.md` file's frontmatter is rewritten, any other
   file's `File.tags` is written), then the card leaves the list and the counts drop by
   one. Dismiss removes that one tag from the file's candidates, then the same.
5. **Approve all N** (N is the tag's current file count) asks for confirmation that names
   the tag and N, then approves the tag on each file, a few at a time, with a progress
   line. When it ends, the result says how many were applied and lists the files that
   failed.

### 2. Failure cases

- Summary or file-id request fails: the page shows an error state with a retry; nothing
  is cleared that was already shown.
- Core listing fails or returns fewer files than ids (a file went to trash or became
  missing since): the missing ones are simply not shown; they are not approved.
- Approve hits `ConflictError` (frontmatter changed under us): refetch the file, merge
  again, save once more. A second failure, or any other error, leaves that file's tags
  unchanged and its card in place with an inline error and a retry.
- Approve on a `.md` note whose frontmatter `saveFileTags` refuses (SPEC-CORE-204 to 206: unreadable or not a tags list) throws an error that is not `ConflictError`: it is not retried, sends nothing, and shows on that card as a failure with the reason that the note's tags cannot be edited here.
- Approve all: a failing file does not stop the others. The result lists the failed
  files. Running it again covers only files that still carry the candidate.
- Dismiss fails: the card stays; an inline error is shown.
- The viewer navigates away during Approve all: files not yet started are not started;
  files already written stay written.

### 3. States

A candidate tag on a file is in one of: **pending** (in `suggested_tags.tags` for a row
whose status is not `dismissed`, and absent from the file's tags), **applied** (present in
the file's tags), **dismissed** (removed from `suggested_tags.tags`). Transitions:
pending → applied (approve), pending → dismissed (dismiss). A row whose last candidate is
dismissed gets status `dismissed`. Nothing moves back except regenerate (existing), which
replaces the row with fresh candidates.

### 4. Data read and written

| Store | Read | Written |
|---|---|---|
| addon `suggested_tags` (`file_id`, `tags` JSON, `status`) | summary, file ids | dismiss only: that tag removed from `tags`, `status` set to `dismissed` when `tags` becomes empty |
| addon `indexed_files` (`drive`, `active`) | restricts to the request drive and active files | none |
| core `files.tags` (through the addon's read-only core session) | to drop candidates already applied | none |
| core file tags / `.md` frontmatter | file content for the merge | approve, through `saveFileTags` and the core endpoints it already uses |
| core listing `POST /api/drives/{drive}/files/query` | cards | none |

No schema change.

### 5. External services

None added. Approve uses core HTTP endpoints that already exist. The LLM is not called:
this reads suggestions that are already stored.

### 6. Authorization

The page and the two new addon endpoints are drive-scoped addon routes. The core addon
proxy requires `X-Lit-Drive`, checks it against the viewer's accessible drives, and
applies the `addon_feature: auto_tags` pre-check, so a locked or policy-off drive answers
404. The addon restricts rows to `indexed_files.drive == X-Lit-Drive`. Writing tags is
authorized by the core's own endpoints, as for the file detail page. No new Internal API
endpoint, so `.claude/rules/internal-api-policy.md` is not engaged.

### 7. Effect on existing features

- File detail `SuggestedTagsSection` approves and dismisses the same rows. Its approve
  merge helper moves to a shared module and behaves as before; its "dismiss" (whole row)
  stays. A tag approved there leaves the AI tag index because it is now in the file's tags.
- Regenerate and the auto-tag worker are unchanged. The worker skips a file that has a
  row, so a dismissed candidate does not come back by itself.
- Core tag list, sidebar tags, search and filters read `File.tags` only and are unchanged.
- Dismiss rewrites `suggested_tags` rows that the auto-tag worker also writes
  (`INSERT OR REPLACE`); the write lock discipline of the addon applies
  (`tests/test_write_lock_discipline.py`).

### 8. Error behavior

Inline, per card, with the file name; the page-level states above for index requests.
The addon logs a failed dismiss at warning level with the file id. No stack trace reaches
the UI. The existing `SuggestedTagsSection` swallows failures silently; this view does not.

### 9. User-visible behavior

- Page title "AI tags". Tag rows show the tag and its count; the order is count desc then
  name. A tag with no remaining files disappears.
- Counts and lists never include tags already on the file or dismissed ones.
- The page says plainly that these are suggestions not yet tags, and that approving makes
  them real tags usable in search and filters.
- When `auto_tags` is `"false"` the page shows the disabled state, not an empty list.
- When nothing is pending the page says so.
- Text is in `messages/ja.json` and `messages/en.json` of the addon; no emoji.
- The visible layout is fixed by the agreed design (see Agreed design).

### 10. Non-functional

- Summary is one aggregate over the drive's `suggested_tags` rows (at most one row per
  file, at most 10 candidates each) joined to `indexed_files`; it must stay interactive
  for tens of thousands of files.
- The file-id endpoint returns at most 10,000 ids (the core listing's `FILE_IDS_QUERY_MAX`);
  past that, Approve all acts on the first 10,000 and the result says more remain.
- Approve all runs at most 4 files at once so the core's file writes are not flooded.
- Privacy: nothing leaves the host; no LLM or external call.

## Touch points

- `addons/intelligence/app/routers/` (a new router module for the summary and the tag's
  file ids, and the per-tag dismiss) and `addons/intelligence/app/main.py` (registration)
- `addons/intelligence/manifest.json` (proxy routes with `pre_check addon_feature auto_tags`)
- `addons/intelligence/app/database.py` (read of `suggested_tags`, `indexed_files`; no migration)
- table `suggested_tags` in the addon DB, `indexed_files` in the addon DB, `files.tags` in the core DB (read-only)
- `addons/intelligence/frontend/pages/ai-tags.tsx` and its components (new page)
- `addons/intelligence/frontend/api.ts`
- `addons/intelligence/frontend/SuggestedTagsSection.tsx` (merge helper extracted; link to the page)
- `addons/intelligence/frontend/messages/ja.json`, `addons/intelligence/frontend/messages/en.json`
- `frontend/src/lib/tags.ts` (`saveFileTags`, `ConflictError`: used, not changed)
- core `POST /api/drives/{drive}/files/query` (used, not changed)
- `.claude/rules/design-decisions.md` (access control, tag editing, addons: scope and policy), `.claude/rules/frontend-conventions.md` (i18n)
- `docs/addons/intelligence.md`, `docs/user-guide/` (the page and how to reach it), `docs/ADDON-DEVELOPMENT.md` (none: no slot or Internal API change)
- the `addons/intelligence` submodule pointer in this repository

## Invariants

I1. The AI tag summary, the file ids for a tag and every count include only active files of the request drive; a suggestion belonging to another drive never appears.
I2. A candidate that is dismissed, or already in the file's tags (case-insensitive), is not counted and its file is not listed under that tag.
I3. Opening the page, searching the tag list, choosing a tag and paging write nothing: `File.tags`, frontmatter and `suggested_tags` are unchanged.
I4. A suggested tag becomes a file tag only through approve, which saves through `saveFileTags`; the core tag list, sidebar tags and search never contain an unapproved suggestion.
I5. Approve adds the tag to the file's existing tags and never removes or replaces any; on `ConflictError` it refetches and retries once, and a second failure, or any error that is not `ConflictError` (a note `saveFileTags` refuses included, which is not retried), leaves that file's tags unchanged and reports it on that file.
I6. Approve all continues after a failing file, writes only files that still carry the candidate when it reads them, and reports exactly the files that failed; running it again touches only the remaining ones.
I7. Dismissing a tag on a file removes only that tag from that file's candidates, keeps its other candidates, sets the row to `dismissed` only when none remain, and changes nothing in core.
I8. A file in trash or missing is not listed and never has tags written by approve.
I9. With `auto_tags` set to `"false"` the endpoints answer disabled and the page shows the disabled state; for a drive whose addon policy is off the proxy answers 404.
I10. Approve all asks for confirmation naming the tag and the file count, and the count in the confirmation equals the number of files it will write.

## Agreed design

To be filled once the design artifact is agreed with the human: its URL, the directory
`docs/process/reviews/ai-tag-browser/design/`, and the visible decisions as checkable lines
(regions and their order, columns at a stated width, card size, controls and labels, the
states drawn). The spec is not approved before this section is filled.

## Checked, no action

- Cross-drive aggregation of AI tags: a drive is a security boundary; the page is per drive.
- Consuming the candidate when approving (removing it from `suggested_tags`): the index already drops applied tags by comparing with the file's tags, and keeping the row leaves the file detail unchanged. A tag a viewer later removes from the file reappears as a candidate; accepted as the cost of not writing the addon DB on approve.
- Auto-approving by confidence or count: suggestions are never auto-applied (`design-decisions.md`, LLM features).
- Dismissing a tag across all of its files at once, editing or renaming a candidate, and showing suggestions in the core sidebar or global search: out of scope; the first is raised as a question.
- Internal API changes: none; the addon reads core data through its existing read-only core session and the public listing, so R1–R5 are not engaged.
- Database migration: none; dismissal rewrites the existing `tags` JSON and `status`.
- Legacy rows whose `tags` JSON does not parse: treated as having no candidates, as the single-file endpoint does.
- Non-`.md` and `.md` tag writes differ inside `saveFileTags`; the page does not branch on type.
