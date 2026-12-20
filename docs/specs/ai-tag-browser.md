# AI tag browser

SPEC-ID: SPEC-ADDON-218
SPEC-ID: SPEC-ADDON-219
SPEC-ID: SPEC-ADDON-220

Approval: sha256:087f646194c4d5b61d246dfab8af6ebec7e0700526416e27c6beb4eacb59e9e6 Yuichi Senga 2026-12-20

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
   name, and holds at most 1,000 rows. When there are more tags the page says "showing
   the 1,000 with the most files of M". A search box sends its text to the server
   (debounced), which matches case-insensitively by substring over all tags and returns
   the same shape, so a tag beyond the first 1,000 can be found. A tag is identified
   case-insensitively after trimming: "Foo" and "foo" are one row, shown in the spelling
   most files use (ties: the alphabetically first). `?tag=` holds the tag as displayed;
   the endpoint folds the case, once, in Python.
3. Choosing a tag requests the ids of its files (at most 10,000, ordered by file id, with
   the tag's exact total), then lists them as cards through the core listing
   `POST /api/drives/{drive}/files/query` with those ids, 60 per page, sorted by `title`
   ascending. The ids are held by the page; the displayed count is the number of ids
   still held, not the listing's `total`.
4. A card has **Approve** and **Dismiss** for the chosen tag.
   - Approve first reads the file's tags and refuses without writing anything when the
     file already has ten tags, or, for a file that is not `.md`, when any of its tags is
     one `extractValidTags` would drop (the save replaces the whole set). Otherwise it
     merges the tag with `saveFileTags` (a `.md` note's frontmatter is rewritten, any other
     file's tags are written), then re-reads the file and counts the approval as done only
     if the tag is now among the file's tags (case-insensitive) and every tag it had before
     is still there.
   - Dismiss removes that one tag from the file's candidates.
   - After either succeeds the file's id is dropped from the held ids, its card leaves
     and the count drops by one; pages are computed from the ids still held, so paging
     back does not show it again, and the next load recomputes everything.
5. **Approve all** opens a confirmation that names the tag and the number of files it will
   process: the ids are fetched again when the confirmation opens, and N is their number.
   If the tag has more than 10,000 files the confirmation says "first 10,000 of M". On
   confirm it approves the tag on each file, at most 4 at a time, with a progress line.
   A file that already carries the tag when it is read is skipped. At the end the result
   gives the number applied, the number skipped as already tagged, and the list of files
   that failed with the reason for each.
6. The page is reached from a link in the file detail's suggested-tags section (shown
   exactly where that section is shown), by an item "AI タグを見る" in the folder AI actions
   menu beside "generate folder tags" (shown where that item is shown, so only when
   `auto_tags` is on), and by its address. The menu item exists so the page can be reached
   without opening a file that has pending suggestions.

### 2. Failure cases

- Tag list or ids request fails, or the core database cannot be read: the addon answers
  503, which the proxy turns into 502, and the page treats any non-2xx the same: an error
  state with a retry, keeping what was already shown. A partial or inflated list is never
  shown. A locked drive answers 403 at the proxy and the page shows that the drive is locked
  with a link to unlock; a drive whose addon policy is off answers 404 and the page shows
  that the feature is not available for this drive.
- The core listing request fails, on the first page or a later one: the cards already shown
  stay, the failed page shows an inline error with a retry, and the count is unchanged.
- `?tag=` names a tag with no remaining files (all approved, or typed by hand): the page
  shows "no pending files for this tag" with a link back to the list; nothing is listed.
- The core listing returns fewer files than ids (a file went to trash or became missing
  since): the missing ones are not shown and are not approved.
- Approve on a file that already has ten tags is refused before any write (a `.md` note's
  frontmatter would otherwise gain an eleventh entry that the tag projection does not
  show): the card stays and shows "tag limit reached". Approve on a file that is not `.md`
  and holds a tag `extractValidTags` would drop is refused before any write with "its tags
  cannot be saved here". If the post-save check still fails, the card stays and shows
  "not applied", worded for a cause that cannot be told apart. Candidates that can never
  be valid tags are removed from the index by I2.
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
- While Approve all runs, every Approve, Dismiss and Approve all control on the page is
  disabled, because a card action on another tag would save the same file's whole tag set
  concurrently.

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
| core `file_tags`, `tags` (`tags.name`) and `files` (`files.drive`, `deleted_at`, `missing_since`) through `get_litloft_db` | the (file, tag name) pairs of the drive's active files, selected by `files.drive` and not by `tags.drive`, to drop candidates already applied; an indexed file with no `files` row in core is dropped | none |
| core file tags and `.md` frontmatter | file content for the merge, and the re-read | approve, through `saveFileTags` and the core endpoints it already uses |
| core listing `POST /api/drives/{drive}/files/query` | cards | none |

No schema change.

### 5. External services

None added. Approve uses core HTTP endpoints that already exist. The LLM is not called.

### 6. Authorization and routes

The addon adds three drive-scoped routes (the proxy requires `X-Lit-Drive`, checks it
against the viewer's accessible drives, and applies `pre_check addon_feature auto_tags`:
a locked drive answers 403 and a policy-off drive 404). The two read routes declare a
`timeout` of 30 seconds in the manifest like the search routes; the target is under 5
seconds for 50,000 files, measured in R-5.

- `GET /suggested-tag-index/tags?q=<text>` → 200 `{"available": true, "total_tags",
  "tags": [{"tag", "count"}]}` (at most 1,000 rows, most files first; `q` optional), or
  `{"available": false}` when `features.auto_tags` is `"false"`; 503 when the core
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
  called the same way, with two-argument `saveFileTags` as SPEC-CORE-206 I7 requires. The
  page's pre-checks and post-save check live in the page's own approve function; the
  shared helper and the file detail do not gain them. A tag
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
  is not one SQL aggregate (the two databases are separate files). It must stay under 5 seconds
  for 50,000 files with ten candidates each, and this is measured in R-5.
- The tag list holds at most 1,000 rows however many tags exist.
- The ids endpoint returns at most 10,000 ids (the core listing's `FILE_IDS_QUERY_MAX`).
- Approve all runs at most 4 files at once so the core's file writes are not flooded.
- Privacy: nothing leaves the host; no LLM or external call.

## Touch points

- `addons/intelligence/app/routers/` (a new router module for the index and the per-tag
  dismiss) and `addons/intelligence/app/main.py` (registration)
- `addons/intelligence/manifest.json` (three proxy routes with `pre_check addon_feature auto_tags`, drive required, and a `timeout` on the two read routes)
- `addons/intelligence/app/database.py` (`get_search_db`, `get_search_db_read`, `get_litloft_db`; no migration)
- addon tables `suggested_tags` and `indexed_files`; core tables `tags`, `file_tags` and `files` (read-only)
- `addons/intelligence/frontend/pages/ai-tags.tsx` and its components (new page)
- `addons/intelligence/frontend/api.ts`
- `addons/intelligence/frontend/SuggestedTagsSection.tsx` (merge helper extracted to a shared module in the same directory; link to the page)
- `addons/intelligence/frontend/FolderAIActionsMenuItems.tsx` (the "AI タグを見る" menu item)
- `addons/intelligence/frontend/messages/ja.json`, `addons/intelligence/frontend/messages/en.json`
- `frontend/src/lib/tags.ts` (`saveFileTags`, `ConflictError`) and `frontend/src/lib/frontmatter.ts` (`extractValidTags`): used, not changed
- core `POST /api/drives/{drive}/files/query` (used, not changed)
- `.claude/rules/design-decisions.md` (access control, tag editing, addons), `.claude/rules/frontend-conventions.md` (i18n)
- `docs/addons/intelligence.md`, `docs/user-guide/` (the page and how to reach it)
- the `addons/intelligence` submodule pointer in this repository

## Invariants

I1. The tag list, the file ids for a tag and every count include only files that core holds in the request drive (`files.drive`) and that are neither in trash nor missing; a suggestion of another drive, or of a file core does not hold, never appears.
I2. A candidate is not counted, and its file is not listed under it, when its row is `dismissed`, when it is already among the file's core tags (case-insensitive), or when it is not a tag `saveFileTags` accepts (letters, digits, `_` and `-` only, at most 30 characters); the addon's rule gives the same answer as the frontend rule and core's validator on one shared case table.
I3. "Foo" and "foo" on different files, or on the same file, are one tag row: the count is the number of distinct files, and the ids endpoint and the tag search match case-insensitively, folding once in the endpoint.
I4. When the core database cannot be read, the tag list and the ids endpoint answer 503 at the addon (any non-2xx through the proxy) and return no list or count; they never treat applied tags as pending.
I5. Opening the page, searching, choosing a tag and paging write nothing: core tags, frontmatter and `suggested_tags` are unchanged.
I6. A suggested tag becomes a file tag only through Approve, which saves through `saveFileTags`.
I7. Approve writes nothing for a file that already has ten tags, or, when it is not `.md`, holds a tag `extractValidTags` would drop; and it counts a file as done only when the file's tags, re-read after the save, contain the tag and every tag the file had before.
I8. On `ConflictError` Approve refetches the file and retries once; a second failure, or any error that is not `ConflictError` (a note `saveFileTags` refuses included), is not retried and is reported on that file.
I9. Approve all continues past a failing file, skips and separately counts a file that already carries the tag, and reports exactly the files that failed with their reasons; running it again processes only files that still carry the candidate.
I10. The number in the Approve all confirmation equals the number of files the run will process, and when the tag has more than 10,000 files the confirmation says "first 10,000 of M".
I11. While Approve all runs, no Approve, Dismiss or Approve all can start anywhere on the page, and leaving the page starts no further file.
I12. Dismiss removes only the given tag (case-insensitive) from the file's candidates inside one write transaction, keeps its other candidates and the row's status unless none remain, answers success without change when the tag is already absent, answers 404 for a file that is not an active indexed file of the request drive, and changes nothing in core.
I13. With `auto_tags` set to `"false"` the two read endpoints answer `available: false`, dismiss answers 400, and the page shows the disabled state; for a drive whose addon policy is off the proxy answers 404 and for a locked drive 403, and the page shows an unavailable or locked state, never an empty list.
I14. After the merge helper moves to a shared module, the file detail's Approve, Accept all and Dismiss save the same tags, with the same single retry on `ConflictError`, as before.
I15. After Approve or Dismiss succeeds on a card, exactly that file's card leaves, the count drops by exactly one, and paging back does not show it; after a failure the card and the count are unchanged.
I16. Tag rows are ordered by count descending then name, hold at most 1,000 rows, and a search finds a tag beyond them, case-insensitively.
I17. The link to the page is shown exactly where the file detail's suggested-tags section is shown, and the folder menu item exactly where "generate folder tags" is shown.

## Checked, no action

- Cross-drive aggregation of AI tags: a drive is a security boundary; the page is per drive.
- A combined list of real tags and suggestions, which the request first described: real tags already have a list and filter in the core sidebar, and the new value is the suggestions' own view. A combined page is left for later; this is a question for the human.
- Consuming the candidate when approving (removing it from `suggested_tags`): the index drops applied tags by comparing with the file's tags, and keeping the row leaves the file detail unchanged. A tag a viewer later removes from the file reappears as a candidate; accepted as the cost of not writing the addon DB on approve.
- Auto-approving by confidence or count: suggestions are never auto-applied (`design-decisions.md`, LLM features). Approve all is a confirmed human action.
- Hiding files at the ten-tag limit from the index: not done; the card is refused with the reason, so the owner sees why a tag did not apply.
- Dismissing a tag across all of its files at once, editing or renaming a candidate, and showing suggestions in the core sidebar or global search: out of scope.
- Regenerating a file whose candidates were mostly dismissed: the worker skips any file with a row, as it does after the existing whole-row dismiss.
- Internal API changes: none; the addon reads core data through its existing read-only core session and the public listing, so R1–R5 are not engaged.
- Database migration: none; dismissal rewrites the existing `tags` JSON and `status`.
- A row whose `tags` JSON does not parse: treated as having no candidates, as the single-file endpoint does.
- Whether `.md` notes cap at ten tags inside `editTags`: they do not, so Approve refuses a file at ten tags before writing (I7).
- ja and en message parity: enforced by the addon's existing message tests, so no new invariant.
- `.md` and other files differ inside `saveFileTags`; the page does not branch on type.

## Agreed design

Agreed by the human on 2026-12-20, with the recommendations on the five open points
(refuse at ten tags before writing; list capped at 1,000 with server-side search; the
folder-menu entry point; suggestions only; Approve all kept).

- Artifact: https://claude.ai/artifact/SxZZCjBCu7tkoV2BwYZZwD
- Saved files: `docs/process/reviews/feature-ai-tag-browser/design/` (`canvas.json` and one
  `*.dc.html` per artboard). The artboards are `Main` (tag chosen), `Confirm`, `Running`,
  `Result`, `States`, `PhoneList`, `PhoneFiles`.
- Scope of the design: this page only. The folder menu item uses the existing action menu
  item and is not drawn; the "showing the 1,000 with the most files" line and the failed
  listing page's inline error are specified in the text above and not drawn.

Visible decisions, at 1440 px wide (`Main`):

1. Regions, top to bottom: the page header (a trail line with the drive name, then the title
   row, then one sentence), then one row holding the tag column and the files pane.
2. The title row is a sparkle icon in amber, the title "AI タグ" (24 px, bold) and the muted
   count "214 種類の候補" (the count comes from `total_tags`). The sentence under it says the
   tags are suggestions that become real tags on approval.
3. Tag column: 320 px wide, a search box (44 px high, rounded 16 px, placeholder "タグを検索")
   above rows 44 px high; each row has the tag at the left and its count at the right,
   muted. The chosen row has a 1 px accent outline and an 8 % accent tint. The gap to the
   files pane is 24 px.
4. Files pane: a row with the chosen tag as an amber dashed chip with a sparkle icon, the
   muted "128 ファイル", and at the right the button "128 件すべて承認", which is the only
   accent fill on the screen.
5. Cards: 4 columns, 16 px gap, each 246 px wide; a 16:9 thumbnail with a duration pill at the
   bottom right for video; under it the name (16 px, medium, at most two lines), the folder
   path (13 px, muted, one line), and a row with "承認" (secondary, fills the row) and "却下"
   (ghost). Cards have the resting card shadow and 12 px radius.
6. Paging: 60 cards a page; below the grid, centred: "前へ", "1 / 3", "次へ"; "前へ" is
   disabled on the first page.

`Confirm`: a 440 px dialog (16 px radius) over a dimmed page; title "「beach」を 128 件すべて
承認しますか" (18 px, bold); one body sentence; buttons right-aligned, "キャンセル"
(secondary) then "128 件を承認" (accent).

`Running`: the button is replaced by a progress bar and "承認中 54 / 128"; every card button
is disabled (sand fill, silver text, no opacity), the pager's "次へ" is disabled, and the tag
column text is dimmed.

`Result`: above the files row, a teal 8 % panel with three lines (applied count with a check
icon; skipped count in muted text; failed count with an alert icon in the danger colour), a
list of the failed files (name at the left, reason at the right in the danger colour), and a
secondary button "失敗した 2 件をやり直す". A failed card stays in the grid with its reason
under the folder path in the danger colour and an alert icon.

`States` (3 × 2 tiles on a grey surface, each with an icon, a 16 px semibold title and a
sentence): load failure with "再読み込み"; locked drive with "ロックを解除"; unavailable for
this drive; suggestions off (amber icon); a tag with no files with "一覧に戻る"; nothing pending
(teal icon).

`PhoneList` and `PhoneFiles` (390 px): the tag list takes the full width; the files view has
the chip and count, a full-width accent button "128 件すべて承認", and 2 cards per row, each 165
px wide, with the same buttons as at 1440. No emoji anywhere; icons are strokes.
