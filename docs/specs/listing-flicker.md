# Listings draw once: cached thumbnails, no spinner, and no blank on revisit or refresh

SPEC-ID: SPEC-CORE-207
SPEC-ID: SPEC-CORE-208
SPEC-ID: SPEC-CORE-209

Approval: sha256:b1aef96002b2c69a718b31d1fa306ad37899f57e2a5a3ad719a4ef7a3b4ae6bf Yuichi Senga 2026-12-16

## Summary

Opening a folder today can pass through up to six looks before it settles:

1. A spinner.
2. Cards with titles and empty picture boxes.
3. Thumbnails arriving one at a time over about 0.8 s.

The toolbar's View, Sort and Filter buttons appear late. A background refresh blanks the grid back to a spinner and page 1. A folder visited a few seconds earlier goes through all of it again.

This change is for the owner, who opens folders and views many times a day. It has three parts, one SPEC-ID each:

- **SPEC-CORE-207:** thumbnail URLs carry a version. The browser keeps the picture and shows it without asking the server again.
- **SPEC-CORE-208:** while a folder, view or tag listing is loading, the content area stays empty. The toolbar is complete, and folders and files are then drawn together in one frame. The shape the listing will take is usually decided by the files themselves: card grid, list, or justified grid. So nothing is drawn in that area rather than a guess.
- **SPEC-CORE-209:** the last 8 listings opened in the tab are drawn at once from memory, at their saved scroll position and arrangement, and then updated in place. A refresh updates the rows without blanking them or going back to page 1.

This is the first of three specs on display flicker and touch feel. Loading looks of shelves and file detail, press feedback, list-change motion and layout-animating transitions come later.

Measured on `develop` at `e10c88a13` with Playwright, 150 ms added latency, a 4x CPU throttle and a CDP screencast. The script is `nav/rec.mjs` in the author's scratchpad.

| Path | Looks | Settles at |
|---|---|---|
| Folder → subfolder | 6 | 1490 ms |
| Same subfolder reopened 3 s later | 6 | 922 ms |

The thumbnail answers `Cache-Control: no-cache`, so every display revalidates each picture with one request.

## Scope

**Listings in scope** for 208 and 209 are the `FolderBrowser` instances rendered by two pages:

- **The drive page** (`frontend/src/app/drive/[name]/page.tsx`): the drive root, `?view=favorites`, `liked`, `recent-added`, `all`, and `?tag=`. The watch-history views `?view=recent` and `?view=continue` are rendered by the same page but are not in scope.
- **The folder page** (`frontend/src/app/drive/[name]/[...path]/page.tsx`).

A listing in scope that is random-sorted or trust-filtered follows 208. Under 209 it is never drawn from or saved to the memory cache, and its refresh takes 209 step 7's reset.

**Out of scope for 208 and 209.** These keep today's loading look, refresh and caches:

- **The search page** (`frontend/src/app/drive/[name]/search/page.tsx`), whatever its `q`, a blank `q` included. It neither reads, writes nor removes the memory cache or the `sessionStorage` slot. Today, with a blank `q`, it reads the slot under the drive root's key and saves whole-drive rows there, and with any `q` it clears the slot on every structure event and every `q`, sort or type change; it stops all of these.
- **The watch-history views** (`?view=recent`, `?view=continue`).
- **`TrashView` and `MissingView`.** They keep their own `useInfiniteScroll` behaviour; the hook's new reload path is opt-in.

207 applies wherever a file item is rendered.

## Required items

### 1. Normal flow

**207: Thumbnails**

1. Every response built by `file_to_response`, plus `_related_file_summary`, sets `thumbnail_url` to `/api/files/{id}/thumbnail?v=<token>`.
   - This covers listings, shelves, watch history, collections, inbox, upload and `POST /api/internal/files/bulk`.
   - `<token>` is derived from the `st_mtime_ns` and `st_size` of the stored thumbnail file `config.THUMBNAILS_DIR / file.thumbnail_path`, read with one `os.stat` while the response is built.
2. When `thumbnail_path` is null or the `stat` fails, the URL has no `v`. That is today's URL.
3. A frontend helper, `thumbnailSrc(item)`, returns `item.thumbnail_url` when it is a non-empty string, and `getThumbnailUrl(item.id)` otherwise.
   - Every core component listed under Touch points renders its thumbnail through this helper, so the card and the file detail opened from it request the same URL.
   - Places that only have an id keep `getThumbnailUrl(id)` and the unversioned URL: player and iOS shell artwork, image-query hits, and the `searchMerge` fallback item.
4. `GET /api/files/{id}/thumbnail` runs today's access check and file lookup first, unchanged.
   - **`v` equals the stored file's current token:** the response carries `Cache-Control: private, max-age=31536000, immutable` and the `ETag`. A matching `If-None-Match` gets `304` with the same `Cache-Control` and `ETag`.
   - **Anything else** (no `v`, a `v` that is not current, the placeholder image): the response is exactly today's. That is `no-cache`, the `ETag`, and `304` on a match.
5. A thumbnail the browser has already loaded under the same versioned URL is shown from its cache, without a request.

**208: Loading look (listings in scope)**

1. A listing in scope mounts with no eligible snapshot (209).
2. Until the first page has answered, and the folder list too where the listing shows subfolders (a folder, or the drive root), the content area below the filter field draws nothing. That means no spinner, no card or row, and no empty state of any kind.
3. The header, breadcrumb, toolbar and filter field are drawn at once. On first load, the header's item count is drawn when the content is drawn, in the same frame. After a 208 step 6 change or a 209 step 7 reset, the count follows today's `countedSubject` rule: it is kept through a sort or order change and hidden through a type change until the answer. A trust-filter change hides it until the answer, like a type change, because the unfiltered total is wrong for the subset.
4. Then exactly one of these is drawn in a single frame:
   - the folders and the first page of files;
   - the folders alone, when the first page failed;
   - the empty state.
5. While `waiting`, the toolbar does not apply the empty-listing rule. A background reload is not `waiting`. Today that rule (`hideArrangingControls = total === 0 && folderCount === 0 && !isFiltered`) hides View, Sort and Filter during every load.
   - Every other rule decides as today: `search.hideArranging`, Passages, the special-view rule for Play, and Play's `hasPlayableFiles` condition.
   - Play therefore appears with the rows.
   - In a folder with no stored view mode, the View control shows its default until the files decide the mode, and then shows that mode in place.
   - Once `waiting` ends, the empty-listing rule applies as today.
6. A change of sort (random included), order, type filter or trust filter behaves the same way, but also scrolls to the top. The content area goes back to drawing nothing until the new first page answers, as today without the spinner. A trust-filter toggle today keeps the scroll position; it now goes to the top like the others.

**209: Revisit and refresh (listings in scope)**

1. **Remount on every subject change.** The drive page gives its `FolderBrowser` a `key` of drive, view and tag. The folder page gives its `FolderBrowser` a `key` of drive, folder path and tag. A change of any of these therefore remounts the listing. This includes picking or clearing a tag from the sidebar inside a folder.
   - The listing being left flushes its snapshot on unmount, as today.
   - Every arrival goes through the mount path below.
   - A listing reached without a snapshot starts at its default arrangement, scrolled to the top.
2. **The memory cache.** Whenever `FolderBrowser` saves its list snapshot today, it also stores the snapshot in an in-memory cache keyed by `buildListSnapshotKey`.
   - It holds the 8 most recently saved keys.
   - Saving a key again replaces its entry and makes it the most recent.
   - Saving a ninth key drops the least recently saved one.
   - An entry saved more than 2 hours ago is never drawn (`now - savedAt > 2 h`): the same TTL and comparison as the `sessionStorage` slot.
   - The slot keeps its role for a full page load.
3. **What is saved.** Saving and removal happen only in an answered state (`rows` or `empty`), never while `waiting`. This covers the debounced save and the unmount flush. After a 208 step 6 change, `waiting` begins in the render where the arrangement changes, not when `reset()` runs in the effect after it. So the old rows, or the folders alone, are never saved under the new arrangement.
   - A listing with folders and no files is saved too.
   - A listing answered with neither files nor folders is not saved: its key is removed from memory, and the slot is removed if it holds that key. This removal does not happen while a trust filter or a random sort is active, because those answers describe a subset of the key's listing.
4. **On mount.** A listing in scope looks up its key in memory first, then in the slot, with today's eligibility rules (`filtersMatchSnapshot`, no random sort, no trust filter).
   - A found snapshot is drawn on the first frame: rows, folders, total, the header count, loaded page depth, scroll position, sort, order, type filter and view mode. This is today's restore, applied whatever route led there.
   - For a folder-anchored listing, sort, order and view mode come from the per-folder stores (`useFolderSort`, `useFolderViewMode`) as today; eligibility already requires the stored sort and order to match the snapshot. A snapshot that fails eligibility is not drawn and the listing starts `waiting`. That happens, for example, when the owner changed the sort and left before its answer.
   - It is then revalidated in the background through the refresh path (step 5). The rows are replaced without an empty content area in between.
   - A snapshot with more than 16 loaded pages (`pagesLoaded > 16`, more than 480 items) is drawn but not revalidated. It is refreshed by the next structure event, which takes 209 step 7's reset. Today such a revalidation is sent and fails silently against the 500-item cap.
5. **Refresh in place.** A WebSocket structure event, a `refreshKey` bump, or the revalidation of a restored snapshot reloads the listing in the background.
   - The reload requests the folder list and the files from page 1 to the loaded depth: one request of `pagesLoaded × 30` items.
   - The rows, folders, header count, loaded depth and scroll position stay on screen until both answers are in. Then folders and files are replaced in the same frame.
   - The scroll position and loaded depth are kept afterwards.
   - A changed row is cut into place. The card grid and the list view get no list-change motion; the justified grid keeps its existing motion.
   - If either request fails, neither is applied and the screen is unchanged.
   - The selection keeps only ids still listed.
6. **Reload rules.**
   - **Only one reload at a time.** An event that arrives while a reload is in flight marks the listing stale, and one more reload starts when the current one answers. A burst of events therefore ends in one final reload, and no reload is ever starved.
   - **Appends wait for the reload.** No page append starts while a reload is in flight. An append that was already in flight when the reload started is discarded, and the infinite-scroll sentinel resumes after the reload.
   - **Refresh during `waiting`** (nothing drawn yet), including the `waiting` after a 208 step 6 change or a 209 step 7 reset. The first-page load restarts.
   - **Reset or unmount.** A 208 step 6 change, a 209 step 7 reset or an unmount discards any reload in flight, so its answer is never applied, and clears `stale`.
7. **Where today's reset stays.** These keep today's `reset()`, which scrolls to the top and reloads page 1, now without a spinner:
   - a refresh when more than 16 pages are loaded (`pagesLoaded > 16`);
   - a refresh of a random-sorted or trust-filtered listing;
   - a reshuffle;
   - a change of sort, order, type filter or trust filter (208 step 6).

   A reshuffle also removes its key from memory, and the slot if the slot holds that key, as today. The 208 step 6 and 209 step 7 paths no longer call `clearListSnapshot()`. The save after their answer overwrites the entry, and an unmount before the answer leaves the previous entry as it was.
8. **Rename in file detail.** It clears the slot as today and removes every memory entry of that file's drive, because the listing showing it is unmounted and cannot hear the event. A refresh no longer calls `clearListSnapshot()`. The save that follows its answer writes the fresh state, and step 3 removes an emptied listing.

### 2. Failure cases

- **The thumbnail `stat` fails while a response is built.** The cause can be a missing cache file, a permission error or a race with regeneration. The URL has no `v`, and that item behaves as today. The response does not fail, and nothing is logged.
- **A thumbnail is regenerated while a page holds an item with the old `v`.** The browser has cached the old URL as `immutable`, so any surface still rendering that item shows the old picture without asking. This lasts until the item is fetched again:
  - a listing, until its next revalidation, which is one round trip after it is drawn from memory, or, with more than 16 loaded pages, until the next structure event in its drive;
  - a file detail, until its `getFile` revalidation;
  - a shelf, until it reloads;
  - the search page, up to its 60 s cache.

  Accepted. A thumbnail is rewritten only by a scan migration, a re-upload, a file replacement or a Markdown thumbnail update, and the next fetch of the item carries the new `v`. A request for the old URL from an empty cache gets the new bytes with `no-cache`.
- **The first page fails while the content area is empty.** The folder list is still awaited. Then the folders are drawn alone, or, if there are none, the empty state, as today.
- **The folder list fails on first load.** Folders are taken as empty, as today, and the files are drawn.
- **A refresh or revalidation fails.** The screen is unchanged. The listing is not marked stale, so the next event or arrival tries again.
- **A memory entry holds rows changed elsewhere.** The rows are drawn, then replaced one round trip later; a listing with more than 16 loaded pages keeps them until the next structure event in its drive. During that time the owner can see, and act on, a row that has gone. An action on a gone file fails as it does today for a row made stale by another client.

### 3. States

**Content area of a listing in scope**

- `waiting`: the first page, and the folder list where it applies, are outstanding. Nothing is drawn.
- `rows`: folders, files or both are drawn.
- `empty`: the empty state, or the name-filter empty state.

Allowed transitions:

- Mount with an eligible snapshot → `rows`. Mount without one → `waiting`.
- `waiting` → `rows` or `empty`, once both answers are in, or the first page failed and the folder list answered.
- `rows` → `rows` on a refresh, a revalidation or a page append.
- `rows` ↔ `empty` when a refresh answers with nothing or with rows.
- `rows` or `empty` → `waiting` on a change of sort, order, type filter or trust filter, on a reshuffle, and on a refresh in the 209 step 7 cases. Each of these scrolls to the top.

Forbidden:

- `rows` → `waiting` on any other refresh or revalidation.
- Drawing the folders and the first page of files in different frames.
- Drawing anything in `waiting`.

**Reload:** `idle` → `in flight` → `idle`. An event during `in flight` marks `stale`, and `stale` starts one more reload when the current one answers. Appends wait for `idle`. A reset or unmount moves `in flight` and `stale` to `idle` and drops the answer.

**Thumbnail URL:** versioned when the slot's file can be read by `stat`, unversioned otherwise.

**Memory cache:** 0–8 entries.

- Saving adds or replaces an entry.
- A ninth key drops the least recently saved one.
- An empty listing's key is removed.
- A rename in file detail removes the drive's entries.
- A reshuffle removes its key.
- An entry over 2 h is ignored.
- A full page load empties the cache.

### 4. Data read and written

- **Read:** the thumbnail cache directory, with one `os.stat` per file item in a response. Nothing is written there.
- **Read:** `files.thumbnail_path`, as today. No schema change.
- **Browser HTTP cache:** versioned thumbnails are kept until the browser evicts them.
- **`sessionStorage`:** `hv_list_snapshot` is written as today, with these exceptions:
  - folders-only listings are saved too;
  - the search page never reads, writes or removes it;
  - nothing is written or removed while `waiting`;
  - an emptied listing's key is removed;
  - a refresh, a 208 step 6 change and a 209 step 7 reset no longer clear it.
- **Memory:** a new module-level cache of up to 8 `ListSnapshot` values in `frontend/src/lib/listSnapshot.ts`.

### 5. External services

None. Only the backend and the browser are involved.

### 6. Authorization

`GET /api/files/{id}/thumbnail` keeps `_get_file_any_state_or_404` with the viewer's unlocked groups, and runs it before any caching header is chosen. A locked drive answers `404` for any `v`, with no caching header. The response is `private`, so no shared cache stores it.

Lock, Unlock and the end of `/setup` each end in a full page load (design-decisions.md), which empties the memory cache.

The `sessionStorage` slot survives a full page load. Today it can redraw the last listing's rows after Lock, and with this change that listing's thumbnails would also come from the disk cache. See `## Checked, no action`.

### 7. Effect on existing features

- **View Transitions shared element (listing → file detail).** The card and the detail call `thumbnailSrc` on the same item, because the detail is seeded from the clicked card.
  - A detail seeded from an item with no `v` switches its poster and its `ImageCanvas` background to the versioned URL when its `getFile` revalidation answers. Such a seed comes from a `searchMerge` fallback hit or an addon surface. The picture is the same, and the switch is accepted.
- **`POST /api/internal/files/bulk`.** It returns `file_to_response`, so its `thumbnail_url` now carries `v`. Intelligence hydrates search hits through it, so those hits get cached thumbnails too. A hit served from the addon's own snapshot keeps the unversioned URL. The code in `internal.py` itself is not edited.
- **Addon frontends** that build `/api/files/{id}/thumbnail` from an id keep the unversioned URL and today's behaviour.
- **SPEC-CORE-196 I3.** Media-session artwork stays `getThumbnailUrl(videoId)`. `VideoPlayer`, `AudioPlayer`, `ShellMediaHost` and `useShellMedia` are not changed.
- **The search page, watch-history views, `TrashView` and `MissingView`.** Their requests, loading look, `reset()`, search cache and spinner are unchanged, except that the search page no longer touches the slot. With a blank `q` it therefore no longer restores the root's rows: it loads page 1 like any query (`## Revises`). SPEC-CORE-116 I6, SPEC-CORE-172 I6, SPEC-CORE-035 I10 and SPEC-ADDON-048 I20 are not touched.
- **Card-menu actions that call `onRefresh`** (trash, rename, move, paste, create folder) now take the refresh path. The changed row stays until the answer arrives, one round trip, instead of the grid reloading behind a spinner.
- **SPEC-CORE-030 I8.** Every upload-zone view still refreshes its listing after each completed file, now in place. A refresh while `waiting` restarts the first load, so it is never lost.
- **The `key` on the drive and folder pages.** Switching between the root, a view and a tag, or picking or clearing a tag inside a folder, now remounts `FolderBrowser`. Per-instance state resets on each switch: selection, select mode, open menus, the name filter's text, the trust filter, and the arrangement of a listing with no snapshot.
- **A local edit during a reload** (a favourite toggle, a processed row) can be overwritten by a reload that was already in flight. It is corrected by the follow-up reload that the edit's own event marks `stale`.
- **`useInfiniteScroll`.** It gains an opt-in background reload: single flight, stale-then-one-more, appends held. `revalidateInitial` uses it. `reset()` is unchanged.
- **Existing tests.** The `FileCard` and justified-grid fixtures already use `thumbnail_url: "/api/files/<id>/thumbnail"` or `""`, so the rendered `src` is unchanged (SPEC-CORE-169 I6).

### 8. Error behavior

Nothing new is shown or logged. A failed `stat` is a normal state of a row whose thumbnail is pending. A failed background reload shows nothing and keeps what is on screen.

### 9. User-visible behavior

- **A listing in scope that is not cached.** The header, toolbar (View, Sort, Filter) and filter field appear at once, and the area below stays empty. Then folders, files, the item count and, where the folder has playable files, Play appear together.
  - A thumbnail the browser has seen before appears with its card. One never seen arrives as it loads.
  - In an empty folder, View, Sort and Filter show while loading and disappear when the listing answers empty.
  - In a text or audio folder with no stored view mode, the View control can switch from Grid to List when the rows arrive. Its position does not change.
- **One of the last 8 again, by any route, within 2 hours.** Its rows, thumbnails, count, scroll position and arrangement are there on the first frame. Rows that changed are updated in place a moment later. A listing scrolled past 16 pages (480 items) is shown as saved and updated at the next change in its drive.
- **An upload, rename, move, trash or scan event in the drive.** The listing stays where it is and changes in place. It no longer flashes a spinner and jumps back to the first page.
  - The exceptions are a listing scrolled past 16 pages (480 items), a random-sorted listing and a trust-filtered listing. There the area empties and the list reloads from the top, as today but without the spinner.
- **Changing sort, order, type filter or trust filter.** The area empties at once, scrolls to the top, and the new order appears. The trust filter used to keep the scroll position.
- **The search page, Recently viewed, Continue, Trash and Missing** look and behave as today.
- No new text.

### 10. Non-functional

- **Server cost.** One `os.stat` per file item in a response. The listing page is at most 500 items, collection detail is unpaginated, and `/files/bulk` takes up to 1000 ids.
  - The author measures a 500-item listing, a 1000-id bulk request and the largest collection detail on the dev stack, before and after, and records them in the review.
  - The added time must be under 50 ms for 1000 items. If it is not, the author stops and asks the human.
- **Browser memory.** At most 8 snapshots. Each is the loaded pages of one listing, the same as the slot holds today.
- **Browser disk.** The cache grows by the thumbnails viewed, about 10–40 KB each, and the browser manages it.
- **No new dependency.**

## Touch points

- **Backend.**
  - `backend/app/schemas.py`: `file_to_response` builds the versioned `thumbnail_url`.
  - `backend/app/routers/files.py`: `_related_file_summary` builds the versioned URL. `get_thumbnail` and `_revalidating_image` choose `Cache-Control` from `v`, in the `304` branch too.
  - `backend/app/services/thumbnail.py`: the token helper.
  - `backend/app/routers/internal.py`: not edited. Its `/files/bulk` output changes through `file_to_response`.
  - `backend/tests/`: the token, the URL and the header choice.
- **Frontend, thumbnails.**
  - `frontend/src/lib/api.ts`: `thumbnailSrc(item)`.
  - These switch to `thumbnailSrc`:
    - `frontend/src/components/FileCard.tsx`
    - `frontend/src/components/JustifiedFileCell.tsx`
    - `frontend/src/components/FileListRow.tsx`
    - `frontend/src/components/videoapp/VideoCard.tsx`
    - `frontend/src/components/readingapp/ReadingCard.tsx`
    - `frontend/src/components/FilePreview.tsx` (the poster only)
    - `frontend/src/components/ImageCanvas.tsx`
    - `frontend/src/components/PropertiesPanel.tsx`
    - `frontend/src/components/CollectionItemsPane.tsx`
    - `frontend/src/components/DuplicatesSection.tsx`
    - `frontend/src/components/inbox/InboxRow.tsx`
    - `frontend/src/components/FileDetail/related/RelatedFileRow.tsx`
    - `frontend/src/components/trash/TrashFileGrid.tsx`
    - `frontend/src/components/trash/TrashFileList.tsx`
    - `frontend/src/components/missing/MissingFileGrid.tsx`
    - `frontend/src/components/missing/MissingFileList.tsx`
    - `frontend/src/components/search/PassageList.tsx`
    - `frontend/src/components/search/MergedResultItem.tsx`
- **Frontend, listings.**
  - `frontend/src/app/drive/[name]/page.tsx` and `frontend/src/app/drive/[name]/[...path]/page.tsx`: the `key` on `FolderBrowser`.
  - `frontend/src/app/drive/[name]/search/page.tsx`: marks the listing as the search page, so it never touches the memory cache or the slot.
  - `frontend/src/components/folder/FolderContent.tsx`: no spinner and no empty state while `waiting` in a listing in scope. The search page keeps its spinner.
  - `frontend/src/components/folder/FolderToolbar.tsx`: the empty-listing rule is off while `waiting`. It receives whether the listing is `waiting`.
  - `frontend/src/components/folder/useFolderFiles.ts`:
    - wait for folders and files together;
    - the in-place refresh in place of `reset()`;
    - the step 7 cases keep `reset()`.
  - `frontend/src/components/FolderBrowser.tsx`:
    - memory save and lookup;
    - folders-only saves;
    - removal of an emptied listing;
    - selection kept to listed ids;
    - the header count from the snapshot.
  - `frontend/src/hooks/useInfiniteScroll.ts`: the opt-in background reload. It is single-flight, starts one more reload when stale, and holds appends.
  - `frontend/src/lib/listSnapshot.ts`: the memory cache with its LRU and TTL, and removal per key and per drive.
  - `frontend/src/components/FileDetail/hooks/useFileDetailData.ts`: the rename path removes the drive's memory entries.
- **Frontend tests.**
  - Under `frontend/src/**/__tests__/`, which commit is drawn after each answer: I4, I6 and I8's frames, and I9's ordering.
  - `frontend/e2e-components/`, real components in a real browser with mocked responses: the saved scroll position on the first frame (I6), and the scroll position kept across a refresh (I8).
- **R-5.** The measurement script `nav/rec.mjs` is run again on the running app. Folder → subfolder and reopening it are each expected in at most 2 looks.
- **Docs.**
  - `docs/reference/api.md`: the `v` in `thumbnail_url` (the file item, `/files/bulk`), and the thumbnail cache headers.
  - `docs/ADDON-DEVELOPMENT.md`: the `/files/bulk` item's `thumbnail_url` may carry `v`.
- **Rules passed through.**
  - `.claude/rules/design-decisions.md`: access control, and the full page load on Lock and Unlock.
  - `.claude/rules/frontend-conventions.md`
  - `.claude/rules/backend-conventions.md`: `import app.config as config`.
  - `.claude/rules/internal-api-policy.md`: the output of an existing endpoint.
- **No protected path is edited.**

## Invariants

I1. A file item's `thumbnail_url` carries `v` exactly when the row's thumbnail slot holds a file `os.stat` can read, and any change of that file's modification time or size changes `v`; a failed `stat` gives the unversioned URL and does not fail the response.
I2. `GET /api/files/{id}/thumbnail` sends `Cache-Control: private, max-age=31536000, immutable` (on `200` and on `304`) only when `v` equals the stored file's current token and the viewer may see the file; a missing or stale `v` and the placeholder image are answered `no-cache` with an `ETag` and `304` on a matching `If-None-Match`, and a drive the viewer has not unlocked answers `404` with no caching header whatever `v` says.
I3. Every component listed under "Frontend, thumbnails" renders `item.thumbnail_url` when it is a non-empty string, so a listing card and the file detail opened from it request the identical URL.
I4. While a listing in scope is `waiting`, its content area draws no spinner, no card, no row and no empty state; the folders and the first page of files, or the folders alone after a failed first page, are drawn in the same frame, with the header's item count on first load; a change of sort, order, type filter or trust filter, a reshuffle and the 209 step 7 resets enter `waiting` and scroll to the top.
I5. While a listing in scope is `waiting`, the toolbar hides no control because the listing is empty; every other hiding rule (search page, Passages, special views, Play's playable-files condition) decides exactly as before, and outside `waiting` the empty-listing rule applies as before.
I6. Arriving at a listing in scope, by mount or by a drive, view or tag change, whose key is among the 8 most recently saved in the tab and was saved no more than 2 hours ago, and that passes the 209 step 4 eligibility rules (`filtersMatchSnapshot`, no random sort, no trust filter), draws its saved rows, folders, count, scroll position, sort, order, type filter and view mode on the first frame, and its revalidation replaces the rows without an empty content area in between, except that a listing with more than 16 loaded pages (`pagesLoaded > 16`) is not revalidated; an entry saved more than 2 hours ago is never drawn.
I7. The memory cache holds the 8 most recently saved keys (a ninth drops the least recently saved), saves a listing with folders and no files, holds no entry for a listing with neither, loses every entry of a drive on a rename in file detail and only its own key on a reshuffle, loses an entry on a refresh only when the refresh answers with neither files nor folders and no trust filter or random sort is active, and is empty after a full page load.
I8. Apart from the 209 step 7 cases and the revalidation skipped beyond 16 loaded pages, a WebSocket structure event or a `refreshKey` change on a listing in scope keeps the rows, folders, count, loaded depth and scroll position on screen until both requests have answered, replaces folders and files in the same frame, keeps the scroll position and depth afterwards, and keeps selected only the ids still listed; if either request fails, nothing on screen changes.
I9. At most one background reload of a listing is in flight; an event during it causes exactly one more reload after it; no page append starts during it and an append in flight when it starts is not applied; a reset or unmount drops its answer and clears `stale`, so no reload follows it; a refresh while `waiting` restarts the first-page load, so a completed upload is never missing from its folder's listing once it has settled.
I10. The search page (any `q`), the `recent` and `continue` views, `TrashView` and `MissingView` send the same requests, show the same loading look and reset as before, except that the blank-`q` search page loads page 1 instead of restoring the drive root's snapshot; the search page, those views, a random sort and a trust filter are never drawn from or saved to the memory cache, the search page never reads, writes or removes the `sessionStorage` slot, and nothing is saved or removed while a listing is `waiting`.

## Revises

SPEC-CORE-006 I3. `GET /api/files/{id}/thumbnail` answers `Content-Type: image/webp` for stored WebP bytes, `image/png` for stored PNG bytes, and `image/jpeg` for anything else including the placeholder, always with an `ETag`. A request whose `v` equals the stored file's current token gets `Cache-Control: private, max-age=31536000, immutable` on `200` and on `304`. Every other request (no `v`, a stale `v`, the placeholder) gets `Cache-Control: no-cache`, and `304` for a matching `If-None-Match`.

SPEC-CORE-109 I12. The search page's own loading is unchanged for every query with no `in:` name and no new token: the same requests, page size, merge, search cache and continuation offer as before, except that a blank query no longer restores the drive root's list snapshot and loads page 1 instead; a query with such a name waits for its resolution, skips the search cache, sends `file_ids` through the POST routes when an `in:` name resolves to a Smart Collection, and sends nothing when a `-in:` name resolves only to one.

## Checked, no action

- **A placeholder in the listing's shape.** Rejected by the owner (2026-12-16). For most folders the card grid, the list or the justified grid is decided from the loaded files (`viewModeForKind`, `deriveListMeta().justifyThumbnails`).
- **Keeping the old order on screen while a new sort loads.** Rejected by the owner (2026-12-16). The area empties at once, so the press is answered.
- **Hiding the View control until the mode is known.** Rejected by the owner (2026-12-16). Its value may switch in place instead.
- **Fading in a thumbnail that arrives after its card.** Not chosen by the owner, who chose the versioned cache instead.
- **List-change motion for the card grid and list view.** Deferred to the motion spec by the owner (2026-12-16).
- **Restoring the scroll position only on Back or Forward.** Rejected by the owner. Every arrival restores, as the slot does today, so closing the file pane keeps the position.
- **Reloading in place beyond 480 items.**
  - Not done. The endpoint caps `limit` at 500 and pages by `offset = (page - 1) × limit`, so a deeper reload needs several requests. Rows could then be duplicated or skipped when the folder changes between them.
  - Instead, a listing scrolled that deep reloads from the top, as today but without the spinner.
- **Refreshing a random-sorted listing in place.** Not done. Every request reshuffles, so an in-place reload would reorder every row on screen. Such a listing resets, as today.
- **Showing Play during loading.** Rejected. Whether a folder has playable files is unknown until it loads.
- **The empty folder's View, Sort and Filter appearing, then vanishing.** Accepted. An empty folder is rare; the other case, the controls arriving late, happens on every load.
- **A layout guarantee that Play's arrival never moves View, Sort and Filter.** Not claimed. The toolbar row can wrap in a narrow column, and Play arrives in the same frame as the rows, so the change is part of one frame.
- **Back navigation from file detail.** Measured in-app (card click, then Back): the listing and its thumbnails are on screen within 100 ms from today's slot.
- **Clearing the `sessionStorage` slot on Lock.** Not done. After Lock, the slot can redraw the last listing of a drive that is now locked, with its thumbnails from the disk cache. This is the owner's own data on the owner's device. The threat model has no adversary, and the slot's behaviour predates this change.
- **Versioning the URLs that addons build from an id, and the player or shell artwork.** Not done. These surfaces show few pictures, SPEC-CORE-196 I3 pins the artwork, and the shell is on `agent_cannot_verify`.
- **A DB column for the thumbnail version, or `files.updated_at` as `v`.** Rejected. Several paths rewrite the bytes in place, and `thumbnail_migration` deliberately keeps `updated_at`.
- **Persisting the 8 snapshots in `sessionStorage`.** Rejected because of the 5 MB quota. A full page load already has the slot.
- **Holding the previous screen until the next is ready, or delaying a loading look.** Rejected in the earlier navigation design (hako `ZLksrpg0-tEp5jH5AijDp`).
- **A design artifact.** Not needed. No new visual element is introduced.
- **An invariant for the absence of motion on the card grid and list view.** Not pinned. It is an absence, and the motion spec will replace it.
- **A test that the browser shows a versioned thumbnail without a request.** Not written. That is the browser's cache behaviour; I2 pins the headers that cause it, and R-5's re-measurement observes the effect.
- **Shelves, file-detail loading looks, press feedback and layout-animating transitions.** These belong to the next two specs.
