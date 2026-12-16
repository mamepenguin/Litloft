# Shelves draw once, PDF and diagrams load without changing shape

SPEC-ID: SPEC-CORE-210
SPEC-ID: SPEC-CORE-211
SPEC-ID: SPEC-CORE-212

Approval: sha256:176f6844217b841c277e72c9dcd6168c9f71b9a932952762a586a337fc98c197 Yuichi Senga 2026-12-16

## Summary

Opening Home, the video app or the reading app today passes through four to six looks before it settles, and the content moves while it does:

- The tile row starts with Library alone and grows to its full set as four requests answer. On a phone the second tile row then pushes every shelf down.
- Skeleton shelves are drawn at a capacity the result does not have. A shelf that ends empty vanishes and the shelves below jump up.
- The video app's Discover fills from the top down with a single skeleton shelf below the drawn ones, so that skeleton is pushed down once per shelf.
- Coming back to the video app from a video replays every step.

A file page has two more cases:

- A PDF shows a pulsing card, then "Loading PDF…" on the desk, then a white page-sized box, then the page. The inspector's Pages tab arrives last and shifts the tab row.
- A Markdown note draws each mermaid diagram first as its source code, a tall code block, and replaces it with the shorter diagram after the first paint.

This change is for the owner, who opens these screens many times a day. It continues SPEC-CORE-208/209: a screen whose content is not yet known draws nothing there rather than a guess, draws its content in one frame, and is drawn at once from memory on the next visit.

- **SPEC-CORE-210, Home.** The header is drawn at once. The tile row and every shelf are drawn together in one frame once they are known. The last 8 Homes visited in the tab are drawn from memory on arrival and then updated in place.
- **SPEC-CORE-211, the video and reading apps' Discover.** Discover draws no skeleton. Its shelves are drawn together once every shelf has settled, under SPEC-CORE-076's 800 ms provider deadline, with the header's count. The last 8 Discover faces visited in the tab, other than member targets, are drawn from memory on arrival and then updated in place.
- **SPEC-CORE-212, file detail.**
  - A PDF shows only the desk until its first page is drawn, and the inspector's Pages tab is there from the start.
  - A mermaid diagram is drawn in an empty frame instead of as its source. A diagram already rendered in the tab is drawn from memory before the first paint.

This is the second of three specs on display flicker and touch feel. The first was SPEC-CORE-207–209, the listings. Press feedback and layout-animating transitions come later.

Measured on the running stack, built from `develop` before PR #740. That PR changed only the folder listings and the thumbnail URLs, so these surfaces are unaffected. The measurements used Playwright with 150 ms added latency, a 4x CPU throttle and a CDP screencast. The profile has six watch-history rows, and the script is `nav/rec.mjs` in the author's scratchpad.

| Path | Viewport | Looks | Settles at | CLS |
|---|---|---|---|---|
| Folder → Home, no profile | phone | 4 | 568 ms | 0.123 |
| Folder → Home, profile | phone | 5 | 749 ms | 0.066 |
| Folder → Home, profile | desktop | 4 | 987 ms | 0.011 |
| Folder → video app, profile | phone | 6 | 958 ms | 0.282 |
| Folder → video app, profile | desktop | 5 | 1003 ms | 0.115 |
| Video → back to the video app | desktop | 4 | 376 ms | 0.115 |
| Folder → PDF | desktop | 5 | 1048 ms | 0.117 |
| Folder → PDF | phone | 5 | 710 ms | 0.142 |
| Folder → note with a mermaid diagram | phone | 4 | 1912 ms | 0.288 |

## Scope

**In scope:**

- 210: the drive Home, `?view=home`, rendered by `DriveHome`.
- 211: the Discover face of the video app (`/drive/<name>/apps/video`) and of the reading app (`/drive/<name>/apps/reading`), and the panel both apps draw before they are ready.
- 212: the PDF viewer in file detail and on every other surface that renders `FilePreview` for a PDF, and mermaid diagrams wherever `MarkdownPreview` renders them.

**Out of scope, unchanged:**

- **Notes, Clips and Ask.** They live in the knowledge and intelligence addons, a separate repository. With the knowledge policy on, a note's document layout passes through the addon's `KnowledgeEditSection` and `Editor` loading states. Those states are not changed here: only the mermaid frame inside `MarkdownPreview` is.
- **The apps' Library faces, the see-all shelf pages and their paged grids.** These are listings. They keep their skeleton grids and the card sizes SPEC-CORE-076/077 and `video-card-spacing` pin.
- **File-detail skeletons** (`FileDetailSkeleton`) and the `/files/{id}` redirect hop.
- **Images in Markdown** that have no stored size.

## Required items

### 1. Normal flow

**210: Home**

1. On arrival, the page header is drawn at once: title, drive scope and the Add button.
2. The body below the header is the tile row, the shelves (Continue, Recently Viewed, Favorites, the `drive-home-sections` slot, Recently Added) and the empty states. While the body is **waiting**, nothing is drawn: no tile, no shelf heading, no skeleton card, no empty state.
3. The body enters **waiting** in these cases:
   - on arrival;
   - on a drive switch;
   - on a nickname change (set, changed or cleared);
   - on the `home-unavailable` Retry.

   It then draws in one frame once all of the following hold:
   - **(a) The profile is known.** The viewer cookie has been read.
   - **(b) The shelves have answered.**
     - Both file rows (Recently Added and Favorites) have answered, success or failure.
     - With a profile, both watch rows (`continue` and `not_continue`) have also answered.
   - **(c) Either every tile input has answered, or 800 ms have passed since the body entered waiting.**
     - The tile inputs are:
       - entry visibility for the drive;
       - the addon catalogue, ready for this drive (`loading` false and `catalogueDrive` equal to the drive);
       - the Inbox count, success or failure;
       - the shortcuts, success or failure.
     - A tile input that answers after the body is drawn is applied when it answers.
4. When the body is drawn, every shelf is drawn with its loaded cards or not at all. A shelf with no items is not drawn. No shelf is drawn as a skeleton.
5. The previous drive's or previous profile's tiles and shelves are never drawn after a drive switch or a nickname change.
6. **Memory.**
   - **When.** A body drawn after every core request succeeded is saved each time it is drawn or changes. A body drawn while any core request (a file row or a watch row) had failed is not saved, and leaves the previous entry in place. A body showing `no-home-activity` is saved; one showing `home-unavailable` is not.
   - **Key.** `drive + nickname`.
   - **Content.**
     - The shelf rows with their totals.
     - The tile inputs: the hidden entry keys, the addon entries drawn as tiles, the Inbox count and the shortcuts.
     - A tile input that had not answered or had failed when the body was saved keeps the value of the previous entry under the same key. With no previous entry, the Inbox count is saved as 0 and the shortcuts as none, and the hidden entry keys are saved as unknown: a memory draw with unknown keys leaves the hideable entries out until the visibility answer arrives.
     - To tell a failure from an answer, `useEntryVisibility` exposes whether its last request failed. The value it returns to the sidebar and the jump palette is unchanged.
   - **Limits.** Up to 8 keys are kept, the least recently saved dropped first. An entry saved more than 2 hours ago is never drawn.
   - **Lifetime.** The memory lives in the JavaScript module and is lost on a full page load.
7. **Arriving with a key in memory.**
   - Instead of entering **waiting**, the body draws the saved entry on the first frame. This applies on arrival, on a drive switch and on a nickname change.
   - The usual requests then run. Each answer replaces what it covers in place as it arrives:
     - the file rows together;
     - the watch rows together;
     - each tile input on its own.

     Saved addon tiles are replaced once the catalogue is ready for the drive.
   - A failed answer leaves what it would have replaced on screen. It does not apply the first-draw fallback (an empty watch row, Inbox count 0, no shortcuts, no hidden entries).
   - The body never goes back to empty.
8. Upload completion, WebSocket refreshes, removing a card from history and setting aside a Continue card behave as today. They change the drawn body in place.

**211: The video and reading apps' Discover**

1. While an app is not ready (`state.ready` false: preferences, target or membership still loading), its tab panel draws nothing, on either face. Today it draws a skeleton shelf.
2. **The video app.**
   - Positions, settling, the 800 ms provider deadline and the provider id cache stay as SPEC-CORE-076/077 define them.
   - While k < n (some position not settled), Discover draws nothing, unless a saved entry is drawn (step 7): no skeleton and no shelf.
   - When k = n, every drawn shelf is drawn in one frame, in position order.
   - The empty state is the one exception to drawing nothing. It is drawn as today, as soon as Continue and New have settled empty, even while providers are pending. This holds while a saved entry is on screen too: the empty state replaces it at once. It is never saved, and is never drawn from memory.
3. **The reading app.**
   - While any of its three shelves (Continue with a profile, Not read yet, New) is loading, Discover draws nothing, unless a saved entry is drawn.
   - When all three have settled (`loaded`, `failed` or `idle`), they are drawn in one frame. A loaded shelf with no items is not drawn, and a failed shelf shows its Retry.
   - The empty states are drawn as today. They are never saved.
4. **The header's count** (`· N videos`, `· N books`).
   - On Discover it is shown no earlier than the frame in which the shelves or the empty state are drawn, whether from the visit or from memory. If it answers later, it is shown when it answers.
   - On the Library face it is shown as today.
5. **After the first drawn frame of a visit.**
   - A Retry puts that shelf back into its loading block. Each retried shelf has its own block, and no other shelf changes.
   - A card removed by its menu or by an item action leaves its shelf as today.
6. **Memory.**
   - **When.** Discover's content is saved each time it is drawn from the visit and has no failed core shelf, and again on later changes in the visit. The core shelves are Continue and New in the video app, and all three shelves in the reading app. A content with a failed core shelf is not saved and leaves the previous entry in place. A provider shelf that rejected or was dropped by the deadline is not drawn and does not stop the save, so the saved entry then has no such shelf.
   - **Content.** Each shelf's id, link, items as drawn, bylines and item actions, together with the count. Cards removed through a card's menu (`useCardFileLists`) or an item action are left out, so a return from a See all page never brings one back (SPEC-CORE-157 I3). Titles are not saved; they are derived from the current locale when drawn.
   - **Key.** The app and the visit inputs of SPEC-CORE-076: drive, target params serialized with sorted keys, the member target's request key (`requests.key`), profile and nickname. The UI locale is also part of the key.
   - **Member targets.** A member target (a target whose requests carry `file_ids`) never reads or writes this memory (SPEC-CORE-172 I27).
   - **Limits and lifetime.** Up to 8 keys are kept per app, with the same 2-hour limit as 210. The memory lives in the module.
7. **A visit whose key is in memory.**
   - The saved shelves and count are drawn on the first frame in which the app is ready. This includes the saved Recommended and addon shelves, which are drawn before this visit's provider and `restrict` have answered.
   - The visit runs as usual. When it would draw (k = n in the video app, all three settled in the reading app), the fresh shelves replace the saved ones in one frame, without an empty area in between. Shelves may appear, disappear or change in that frame, and a core shelf that failed in this visit is drawn with its Retry, as without memory.
8. **A new visit while Discover is drawn.** A change of drive, target or nickname starts a new visit. Its key's saved entry is drawn on its first ready frame if there is one. Otherwise Discover draws nothing until the new visit settles. The previous visit's shelves are not kept on screen.
   - The reading app's Not read yet shelf, drawn from memory, shows the sample saved with the entry until the fresh one replaces it.

**Shared: keeping memory current (210 and 211)**

1. **Clearing.** Every Home and Discover entry in the tab, for every drive, is removed after any of these succeeds:
   - one of the following requests sent through `frontend/src/lib/api.ts`, from any surface:
     - moving a file or a folder to the trash, including the bulk variants;
     - restoring one from the trash;
     - renaming or moving one;
     - setting aside a Continue item;
     - removing a watch-history row;
     - deleting a Smart Folder or a collection, renaming one, or pinning or unpinning a folder;
   - an item action (Not interested, and its undo) run from Discover or from the Recommended See all page.

   Content whose requests were sent before the clear is never saved again, even when it changes on screen afterwards: a card removed from one Home shelf can still show in another until the next fetch. A surface saves again from answers to requests sent after the clear, so the first arrival after a clear draws nothing from memory.
2. **Playback progress saves, comments, tags and favourites do not clear.** A progress save happens every few seconds during playback, so clearing on it would leave nothing to draw when returning from a video.
3. **Anything else** is shown from memory until the fresh answer replaces it: changes from another device, a scan, a tag or favourite edit. The window is one round trip on Home. On Discover it lasts up to the visit's settle, at most the 800 ms provider deadline after the core shelves.

**212: File detail**

1. **PDF, before the viewer's code has loaded** (the first PDF in the tab).
   - The placeholder occupies the box the loaded viewer will occupy, in the desk colour (`bg-bg-elevated`), with no pulse and no text. Today it is an `h-96` pulsing `bg-bg-card` box.
   - In a fill-canvas host (file detail) that box is the whole canvas. Elsewhere it is today's `h-[80vh]`.
   - When the code arrives, the toolbar takes its row at the top of that box and the desk takes the rest. This is the one change of shape, and it happens only for the first PDF in a tab.
2. **PDF, after the code has loaded.**
   - The toolbar and the desk are drawn.
   - Until the document has loaded, the desk shows nothing: no "Loading PDF…" text.
   - Until the opening page's raster is drawn, its page box is not drawn: no white box and no "Loading page…" text.
   - The opening page is the page the viewer opens on: `?page=`, else the resume position, else page 1. With a profile and no `?page=`, the resume read starts when the viewer mounts, alongside the document load, and the desk stays empty until both have answered. A failed read opens page 1. No page is drawn and then replaced by the resume page.
   - Opening another file in the same viewer empties the desk until the new file's opening page is drawn. The previous file's page is not kept.
   - The page appears when its raster is ready.
   - Turning pages and zooming behave as today. `PdfCanvas` keeps the previous raster until the next one is ready.
3. **The Pages tab.**
   - For a PDF, the inspector's Pages tab is present from the first frame of file detail. Until the document has loaded, its panel is empty.
   - After a successful load, once both the page count and the outline have been read, the tab stays if the document has more than one page or an outline (today's rule). Otherwise it is removed, once. This removal on a one-page PDF with no outline is an accepted change of the inspector's tab row.
   - After a failed load it is removed.
4. **A mermaid fence in `MarkdownPreview` with mermaid enabled** (`mermaid` not `false`).
   - It is drawn as an empty frame: the code block's background and radius, and a fixed height of 10rem.
   - The diagram replaces the frame when it renders. A render error replaces it with today's error message.
   - If the mermaid module cannot be loaded, the frame shows the source as an ordinary code block, as today.
   - The source text stays in the DOM but is not visible.
   - A preview rendered with `mermaid={false}` (the detailed summary, Ask answers) is unchanged: its fences are ordinary code blocks with visible source.
5. **Rendered diagrams are kept.**
   - Each rendered SVG is kept in module memory, keyed by the fence's source text. Up to 32 diagrams are kept, the least recently used dropped first.
   - Whenever the document's HTML is applied, on the first paint and on every later re-application, a fence whose source is in memory is replaced by the kept SVG before that paint, so its frame is never seen.
   - SVG insertion stays after sanitising, as today.
   - A fence whose source is edited is a new key: it shows the frame until the new diagram renders.

### 2. Failure cases

- **210.**
  - **Without memory.** A failed file-row or watch-row request counts as answered, and the body draws with today's handling. A failed tile input counts as answered with today's fallback.
  - **With memory.** After a memory draw, a failed answer leaves the drawn content (step 7).
  - **Never answering.** A tile input that never answers is released by the 800 ms limit. A shelf request that never answers keeps the body **waiting**, as a listing does.
- **211.**
  - A failed shelf counts as settled and is drawn with its Retry. That draw is not saved.
  - A provider that does not answer within 800 ms is dropped for the visit, as today. After a memory draw, the fresh frame then has no such shelf.
  - A failed count request leaves the count off, as today. After a memory draw, the saved count stays.
- **212.**
  - A PDF that fails to load shows today's `pdfLoadFailed` text on the desk.
  - A page that fails to render shows today's `pdfRenderTooLarge` text.
  - A mermaid render error shows today's error message in place of the frame. A mermaid module that cannot be loaded leaves each fence showing its source, as today.

### 3. States

**210, Home's body:**

- **waiting**: nothing drawn.
- **drawn from memory**.
- **drawn**: from fresh answers.

Allowed transitions:

- waiting → drawn;
- drawn from memory → drawn, piece by piece, in place;
- drawn → drawn, in place;
- any state → waiting or drawn from memory, only on a drive switch, a nickname change or the `home-unavailable` Retry.

Forbidden: drawn or drawn from memory → empty for any other reason.

**211, Discover:**

- **not ready**: nothing drawn.
- **settling**: nothing drawn.
- **drawn from memory**.
- **drawn**.
- **empty state**.

Allowed transitions:

- not ready → settling or drawn from memory;
- settling → drawn;
- drawn from memory → drawn, in one frame.

- any state → empty state, when Continue and New settle empty;
- on a new visit (a change of drive, target or nickname): drawn, drawn from memory or empty state → not ready, when the new target must be resolved again; → drawn from memory, when the new key has a saved entry; or → settling otherwise.

Forbidden: drawn → settling or drawn from memory within a visit. A shelf may go back to its loading block only on its own Retry.

**212, PDF viewer:**

- **code loading**: placeholder.
- **document loading**: toolbar and empty desk.
- **opening page rendering**: empty desk.
- **page drawn**.
- **load failed**: text.

Allowed transitions:

- code loading → document loading;
- document loading → opening page rendering, or load failed;
- opening page rendering → page drawn.

A page turn or a zoom stays in page drawn, keeping the previous raster. A render failure shows `pdfRenderTooLarge`, as today. Load failed is left only by opening the file again. Opening another file in the same viewer goes back to document loading, with an empty desk.

**212, mermaid fence (mermaid enabled):**

- **frame**.
- **diagram**.
- **error**.

Allowed transitions:

- frame → diagram;
- frame → error.

Allowed: frame → source, when the module cannot be loaded. A fence whose source is in memory starts at diagram. A re-application of the HTML re-enters diagram directly for a source in memory, and frame otherwise.

### 4. Data read and written

No server, DB, `localStorage` or `sessionStorage` data changes. New module-level memory caches:

- 210's Home entries: 8.
- 211's Discover entries: 8 per app.
- 212's mermaid SVGs: 32.

All are lost on a full page load. Lock, Unlock and the end of `/setup` are full page loads (`.claude/rules/design-decisions.md`), so no entry survives a change of access.

### 5. External services

None.

### 6. Authorization

Unchanged. An entry holds only what the viewer was already shown for that drive and nickname, and is keyed by both. A drive switch never draws another drive's entry.

### 7. Effect on existing features

- **`ProfileProvider`** gains a flag telling "cookie not read yet" from "no nickname". `nickname` keeps its values and timing for every reader.
- **`useInboxCount`** gains a way to tell "not answered yet" from 0. The number it returns, and so the sidebar's badge, is unchanged.
- **`CarouselSection` and `ContinueWatchingSection`** keep their `loading` prop and skeleton. `docs/ADDON-DEVELOPMENT.md` shows `CarouselSection` with `loading`. Home simply stops passing a loading state.
- **`ShelfBlock`'s loading view** stays. It is used by the see-all pages, by Retry and by the addon shelves that import it.
- **SPEC-CORE-076's trailing skeleton** is removed (see Revises). Its prefix computation, deadline, drop rules, `onViewerRejected` gating, cache writes and empty-state conditions remain, and now decide when Discover draws at all.
- **SPEC-CORE-067/076's provider-shelf rules** gain one exception: a saved entry drawn from memory before the visit's own answers.
- **`FilePreview`** renders PDFs in file detail and wherever else it is used. All of these get the new placeholder.
- **`MarkdownPreview` with mermaid enabled** renders notes, clips and the knowledge editor's preview. All of them get the mermaid frame and the diagram memory.
- **The `pdfLoading` message** is no longer shown in the viewer's page area. The Pages panel (`PdfPagesPanel.tsx`, unchanged) keeps showing it as SPEC-CORE-173 requires, once the document has loaded and the panel draws.
- **Find in file** works on the hidden mermaid source as it works on the source today, until the diagram replaces it.
- **Existing tests that assert the replaced behaviour**, and the revised invariant each follows:
  - **SPEC-CORE-076 I3 as revised:**
    - `frontend/e2e-components/discover-prefix.cases.ts` (the trailing skeleton per step);
    - `frontend/src/components/videoapp/__tests__/VideoApp.discoverPrefix.test.tsx`;
    - `VideoApp.states.test.tsx`, plus 211 step 1;
    - `discoverHarness.ts`.
  - **SPEC-CORE-073 I1 as revised and 210 step 2:**
    - `frontend/src/__tests__/DriveHome.test.tsx`;
    - `driveHomeSectionOrder.test.tsx`;
    - `driveHomeFailureState.test.tsx`;
    - `homeResumeRows.test.tsx`.

  - **SPEC-CORE-076 I3 as revised:**
    - `frontend/src/components/videoapp/__tests__/VideoApp.discoverProviders.test.tsx`, the skeleton while a provider is pending;
    - `VideoApp.menuScopes.test.tsx`, the right-click on the Discover skeleton.
  - **SPEC-CORE-080 I5 as revised:** `frontend/e2e-components/video-card-spacing.cases.ts`, the case for Discover's shelves and trailing skeleton. It measures a retried shelf's loading block instead. SPEC-CORE-080 I6's skeleton-grid check moves to the see-all page or the Library's skeleton shelf.
  - **SPEC-CORE-073 I1 as revised, and 210 step 3 (c):** `frontend/src/__tests__/homeAppEntries.test.tsx`, the tile row after a drive switch while the Inbox never answers. It now waits for the 800 ms release.

  Each is rewritten to the new rule, never deleted.

### 8. Error behavior

As in item 2. Nothing new is logged.

### 9. User-visible behavior

- **Home.**
  - On arrival: the header, then the tiles and shelves together, in one frame.
  - On a revisit within 2 hours in the same tab: everything at once, then fresh answers change it in place.
  - A file trashed, renamed or moved in file detail, or trashed or set aside from a card, is not drawn from memory.
- **Video and reading apps.**
  - On arrival: the header and tabs, then the Discover shelves and the count together. When a provider is slow this can take up to 0.8 s, as today's deadline.
  - Returning from a video: the shelves at once, on the first frame the app is ready.
  - A direct Smart Collection target is drawn from memory on its first ready frame, which comes after its folder list has loaded. A member target always draws fresh.
- **PDF.**
  - The desk, then the page: the requested page, else the resume page, else page 1. No loading text, no white box, and no page 1 drawn before the resume page.
  - On the first PDF in a tab, the toolbar appears at the top of the desk-coloured box when the viewer's code arrives.
  - The Pages tab is there from the start.
- **Mermaid.**
  - An empty 10rem frame where the diagram goes, then the diagram.
  - Reopening a note in the same tab, or editing text around a diagram, shows the diagram at once.
- **Animation.** None is added. The only motion is what the owner allowed:
  - a later answer changing content in place;
  - a fresh Discover frame replacing a saved one;
  - a first-ever diagram changing the frame's height;
  - the toolbar's arrival on the first PDF in a tab;
  - the Pages tab leaving the inspector's tab row on a one-page PDF with no outline.

### 10. Non-functional

- **Time to content.** First-arrival time is unchanged or faster. The body waits for the slowest required answer, which today's staged drawing also waits for before it settles.
- **Memory.** Home and Discover entries hold at most 8 × (4 shelves × 12 items) file records each. The SVG cache holds at most 32 diagrams.
- **Reduced motion.** Nothing animates, so nothing changes under reduced motion.
- **Target.** Measured with the same recorder and throttle, at phone (390 px) and desktop (1440 px) widths, these settle with at most 2 looks after the press (the header and the body) and CLS below 0.02:
  - Home;
  - the video app's Discover (default target);
  - a PDF other than the tab's first;
  - a note whose diagram is in memory.

  The first-ever diagram, the first PDF in a tab, and the Pages tab's removal on a one-page PDF with no outline are excepted.

## Touch points

- **210, Home:**
  - `frontend/src/components/DriveHome.tsx`
  - `frontend/src/components/home/HomeAppEntries.tsx`
  - `frontend/src/components/ProfileProvider.tsx`
  - `frontend/src/hooks/useInboxCount.ts`
  - `frontend/src/hooks/useEntryVisibility.ts`
  - `frontend/src/components/AddonSlotsProvider.tsx`, read only
  - `frontend/src/components/CarouselSection.tsx` and `frontend/src/components/ContinueWatchingSection.tsx`, unchanged API
- **211, Discover:**
  - `frontend/src/components/videoapp/VideoApp.tsx`
  - `frontend/src/components/videoapp/DiscoverFace.tsx`
  - `frontend/src/components/videoapp/useDiscover.ts`
  - `frontend/src/components/videoapp/discoverCache.ts`
  - `frontend/src/components/videoapp/VideoAppHeader.tsx`
  - `frontend/src/components/readingapp/ReadingApp.tsx`
  - `frontend/src/components/readingapp/DiscoverFace.tsx`
  - `frontend/src/components/readingapp/useDiscover.ts`
  - `frontend/src/components/readingapp/ReadingAppHeader.tsx`
- **Shared memory and its upkeep:**
  - `frontend/src/lib/shelfSnapshot.ts`, new
  - `frontend/src/lib/api.ts`: the file, folder, watch-history, Smart Folder, collection and pin mutations listed under keeping memory current
  - the item-action paths in `frontend/src/components/videoapp/useDiscover.ts` and `frontend/src/components/videoapp/VideoShelfPage.tsx`
- **212, file detail:**
  - `frontend/src/components/FilePreview.tsx`
  - `frontend/src/components/PdfPreview.tsx`
  - `frontend/src/components/pdf/PdfCanvas.tsx`
  - `frontend/src/lib/pdfPageProgress.ts`
  - `frontend/src/components/FileDetail/ShellLayout.tsx`
  - `frontend/src/components/MarkdownPreview.tsx`
  - `frontend/src/app/globals.css`, the `.mermaid-source` frame
  - `frontend/src/messages-core/en.json` and `frontend/src/messages-core/ja.json`
- **Design rule:** `DESIGN.md` §7, a loading rule. A screen draws content it does not yet know once, with no skeleton guessing its shape, and draws a recent visit from memory.
- **Tests:**
  - the existing tests listed in item 7, rewritten;
  - new unit tests under `frontend/src/components/**/__tests__/` and `frontend/src/__tests__/`;
  - layout and shift measurement in `frontend/e2e-components/`.
- **Rules passed through:**
  - `.claude/rules/frontend-conventions.md`
  - `.claude/rules/design-decisions.md`: the drive boundary, and the full page load on Lock and Unlock.
  - `DESIGN.md`
- **No protected path is edited.**

## Invariants

I1. While Home's body is waiting, nothing below the header is drawn. It leaves waiting only by drawing the tile row and every shelf in the same frame, and only after the profile is known, the file rows have answered, and with a profile the watch rows have answered. Every tile input that answers within 800 ms of entering waiting is part of that frame. A drive switch, a nickname change or the `home-unavailable` Retry never draws the previous drive's or profile's tiles or shelves.
I2. Arriving at Home, or at the video or reading app's Discover with a non-member target, draws the saved content on the first frame (Home) or on the first ready frame (Discover). This holds when the key was saved in the tab no more than 2 hours ago and is among the 8 most recently saved for that surface. Fresh answers then replace it in place, and the content area is never empty in between. On Home, a failed answer leaves what it would have replaced; on Discover, a core shelf that failed is drawn with its Retry in the visit's frame. No entry is drawn under a different drive, nickname, app, target params, member request key or UI locale, and no entry is ever drawn for a member target.
I3. A Home body with a failed core request or showing `home-unavailable`, a Discover content with a failed core shelf, and Discover's empty states are never saved; Home's `no-home-activity` is saved. A saved Discover entry holds the items as drawn, without cards removed through a card's menu or an item action. A tile input that had not answered or had failed keeps the previous entry's value in a save. Every Home and Discover entry of the tab is gone after any successful request or item action listed under keeping memory current, step 1, and none is cleared by a playback progress save.
I4. While the video app's Discover has an unsettled position, or the reading app's Discover has a loading shelf, and no saved entry is drawn, Discover draws no skeleton and no shelf. When everything has settled, every shelf with items, and every failed core shelf with its Retry, is drawn in the same frame; the empty state, when Continue and New have settled empty, is the only thing drawn before then. While either app is not ready, its tab panel draws nothing on either face. The header's count on Discover is never shown before Discover's first drawn frame.
I5. Once Discover has drawn in a visit, it never again draws nothing or a skeleton, except a loading block for each shelf whose Retry was pressed, and the empty state.
I6. Every reader of `useProfile()` gets the same `nickname` values at the same moments as before this change. The sidebar's Inbox badge shows the same number at the same moments as before, and the sidebar and jump palette show the same entries at the same moments for every visibility answer, failure and drive change as before.
I7. From the mount of a PDF's placeholder until the opening page's raster is visible, the page area (the placeholder, then the desk) draws no text other than `pdfLoadFailed` or `pdfRenderTooLarge`, no white page box, and no page other than the opening page. In file detail the placeholder occupies the canvas. After the code has loaded, the desk keeps the same position and size when the opening page appears.
I8. For a PDF, the inspector's Pages tab is present from file detail's first frame. After a successful load, once the page count and outline have been read, it remains only if the document has more than one page or an outline; after a failed load it is removed.
I9. With mermaid enabled, a fence never shows its source text and occupies a 10rem frame until its diagram or error replaces it. A fence whose source's SVG is still in memory shows its diagram before the paint that follows any application of the document's HTML. A preview with `mermaid={false}`, and a fence whose module could not load, draws visible code, as before. The SVG memory holds at most 32 sources, least recently used dropped first.
I10. Measured in a real browser at 390 px and 1440 px wide, counting every layout-shift entry (those with `hadRecentInput` included) from the trigger (the navigation, or in a component fixture the mount or key change of the surface) until it settles, with every tile input answering within 800 ms and, for a memory draw, fresh answers equal to the saved entry, each of these has CLS below 0.02 from the press until it settles:
- Home drawn fresh or from memory;
- the video app's Discover drawn fresh or from memory;
- a PDF opened after the viewer's code has loaded;
- a note whose diagram is in memory.

## Revises

SPEC-CORE-073 I1. Once Home's body is drawn (SPEC-CORE-210), Home draws the entry row under the page header and above every row, with or without a profile, with the empty state shown or not, at every width, whether the sidebar is open, closed or an overlay; while the body is waiting, neither the entry row nor any row is drawn.

SPEC-CORE-073 I3. The Inbox entry is present exactly when the drive's Inbox count is at least 1 and shows that number (`99+` above 99), where the count is `useInboxCount(drive)`'s latest answer, or before its first answer the count saved with the Home entry drawn from memory (SPEC-CORE-210), or 0 when there is neither; addon entries come only from a catalogue whose `catalogueDrive` equals Home's drive, or, until that catalogue is ready, from the addon entries saved with the Home entry drawn from memory.

SPEC-CORE-073 I2. The entry row lists Library, then every `builtinApps` entry in its order, then exactly `addonNavEntries(catalogue, drive, "primary")` in its order, then the drive's Home shortcuts in the order `GET /api/drives/{drive}/home-shortcuts` returns them, leaving out an app shortcut whose app entry is not drawn, then the Inbox entry when I3 allows it; each Library, app and addon link's href equals the sidebar row's href for the same entry. On Home drawn from memory (SPEC-CORE-210), the addon entries and shortcuts are those saved with the entry until the catalogue for the drive is ready and the shortcuts request has answered.

SPEC-CORE-153 I9. An `app_target` tile's label is exactly `drive.appShortcutLabel` with the entry's current label and the target's current name (ja `<app>・<target>`, en `<app> · <target>`), and two shortcuts with the same id in different apps draw two tiles; on Home drawn from memory (SPEC-CORE-210), the label uses the saved target name until the shortcuts request has answered.

SPEC-CORE-100 I2. A Smart Folder or collection that has been deleted, or a folder that has been unpinned, never appears in the `GET` response, nor on Home once Home's shortcuts request has answered after the change; until that answer, a Home entry drawn from memory (SPEC-CORE-210) may still show it when the change was not made in this tab. Pinning the folder again leaves it off Home.

SPEC-CORE-100 I5. Each Smart Folder, pin and collection shortcut tile links to the same destination the sidebar uses for that item (`smartFolderHref`, `pinHrefFor`, `/drive/{drive}/collections/{id}`), an app shortcut tile links to its app entry's href with `?target=<id>`, and every tile shows the item's current name once Home's shortcuts request has answered; a Home entry drawn from memory (SPEC-CORE-210) shows the saved name until then.

SPEC-CORE-114 I1. A drive with no `hidden_entries` key shows, once its visibility list has loaded, the same Home entry row, sidebar navigation and jump palette as before this change. While the list is loading, the hideable entries are not shown (see UI seams), except on Home drawn from memory (SPEC-CORE-210), whose entry row follows the hidden keys saved with the entry until the list arrives.

SPEC-CORE-114 I10. When the drive changes, the hideable entries of the previous drive are never shown for the new one; they wait in `loading` until the new drive's list arrives, except that Home drawn from memory for the new drive (SPEC-CORE-210) draws them from the new drive's saved hidden keys.

SPEC-CORE-080 I5. In the video and reading apps, consecutive shelves in Discover's stack and in the Library's grouped stack are 40px apart (shelf box to shelf box), including a retried shelf's loading block on Discover; a Library's "load more" skeleton shelf or Retry starts 40px to 41px below the last shelf (the 1px sentinel lies between), and when neither is shown nothing but the 1px sentinel follows the last shelf; and in every `ShelfBlock` the grid (or Retry) starts 16px below the header row.

SPEC-CORE-067 I3. Discover draws a provider-shelf item only if its id was returned by the `restrict` given to that same shelf's provider call, and never by another shelf's, or, while a saved entry is drawn from memory before the visit's own shelves (SPEC-CORE-211), only if it was so returned in the visit that saved the entry under the same key. So a provider can never make Discover show a file outside the app's target, outside `type=video`, or of another drive. For Recommended, which videos the viewer has watched is decided by the provider (SPEC-ADDON-149), not by the restrict.

SPEC-CORE-067 I4. Recommended consists only of restricted items in the provider's order, from its answer in this visit or from its stored order, or, while a saved entry is drawn from memory (SPEC-CORE-211), from that entry, at most 12, with no duplicate. No random request is sent for it, and it is never drawn without a profile. The provider is the first entry by `priority` whose function exists. An entry with no module or no function is passed over. Once an entry with a function has been chosen, no later entry is tried, even when the chosen one rejects.

SPEC-CORE-067 I5. A provider shelf is drawn from the visit only when, for the current visit, its provider answer or its rebuild from the cache has produced at least one item before the deadline, and only once every position has settled; it is never drawn while loading. A missing entry, module or function, a rejection, or the deadline hides that shelf alone. A saved entry drawn from memory (SPEC-CORE-211) may show a provider shelf before then, until the visit's own frame replaces it.

SPEC-CORE-067 I6. With no addon declaring either slot, Discover draws Continue and New with the same contents and order as before, sends no request for Recommended or for any addon shelf, and shows the empty state under the same conditions as before; New is drawn from the visit only once every position has settled (SPEC-CORE-211), and may be drawn earlier from a saved entry.

SPEC-CORE-078 I6. On Discover, a `video-discover-shelves` entry with a page provider is drawn from the visit from that provider's first page (cursor `null`, limit 12, the UI locale), or, while a saved entry is drawn from memory (SPEC-CORE-211), from the items saved with it; its list provider is not called. On Discover, Recommended is drawn from its list provider only; its page provider is called only by the shelf page in Recommended mode. List providers receive no `locale`.

SPEC-CORE-076 I1. Within a visit, the number of drawn positions never decreases, except that a position goes when its last card is removed through an item action (SPEC-CORE-150) or through the file menu (SPEC-CORE-157), and Recommended's comes back when an item action is undone in the same visit; Retry on Continue or New does not change it. A saved entry drawn from memory (SPEC-CORE-211) is not a drawn position: the frame in which the visit's positions replace it may draw more or fewer shelves than it.

SPEC-CORE-076 I2. Positions are drawn from the visit only once every position has settled, all in the same frame; so no shelf ever appears above a shelf already drawn from the visit within a visit, except Recommended drawn again at its former position when the removal of its last card through an item action is undone (SPEC-CORE-150). The frame that replaces a saved entry drawn from memory (SPEC-CORE-211) may place a shelf above one the entry drew.

SPEC-CORE-076 I3. Unless the empty state is shown, while some position has not settled Discover draws no shelf and no skeleton, or the saved entry for the visit when there is one (SPEC-CORE-211); when all have settled, every drawn position is drawn in the same frame, and no skeleton shelf is drawn at any point in the visit except the loading block of each shelf whose Retry was pressed.

SPEC-CORE-076 I4. A provider position not settled `PROVIDER_DEADLINE_MS` after its visit starts is never drawn from that visit, whatever arrives later; if the catalogue is not ready by then, no provider shelf is drawn from that visit. A saved entry drawn from memory (SPEC-CORE-211) before then is replaced by the visit's frame, which then has no such shelf.

SPEC-CORE-076 I5. A position whose key is stored and whose rebuild yields at least one item before its provider answers is drawn from the visit, within the deadline, from the stored items filtered by a `restrict` made for the current visit, in the stored order and with each stored item's byline; a rebuild with no item does not settle it; an answer that arrives after the position settled is not drawn during the visit. A saved entry drawn from memory (SPEC-CORE-211) is drawn without a `restrict` of the current visit, until the visit's frame replaces it.

## Checked, no action

- **Skeletons shaped like the final result, with the shape remembered per drive.** Rejected by the owner (2026-12-16) in favour of drawing once and drawing from memory.
- **Drawing core shelves first and inserting provider shelves as they arrive.** Rejected by the owner (2026-12-16). Each insertion moves the shelves below.
- **Leaving provider shelves out of Discover's memory.** Rejected by the owner (2026-12-16). It keeps one blank on return, or moves New when they arrive.
- **Member targets in memory.** Rejected by the owner (2026-12-16), keeping SPEC-CORE-172 I27.
- **Removing memory entries on every change from elsewhere** (another device, a scan, a tag edit). Not done, by the owner's choice (2026-12-16). The window lasts until the fresh answer.
- **Holding the whole note until its diagrams have rendered.** Rejected by the owner (2026-12-16). A note with a diagram would open 0.5–1 s later.
- **Remembering a diagram's height across tabs or reloads.** Not done. The in-memory SVG covers revisits within the tab, and the first render of a diagram is the accepted exception.
- **Removing a file only from the shelves it left on screen.** Not done. Clearing every entry is simpler, and the next visit then draws fresh. The cost is one blank before the next draw after such an action.
- **A dropped or rejected provider keeping its saved shelf.** Not done. The saved entry records what the visit drew. A provider that is slow on one visit and fast on the next may then appear in the fresh frame.
- **Duplicate element ids when one SVG is inserted twice in a document.** Accepted. Mermaid scopes its styles by the SVG's own id, so equal fences render identically.
- **Loft and video players.** Measured with a CLS of 0.008 on desktop. The player box is fixed from the poster, so no change is made.
- **The `/files/{id}` hop and the unseeded `FileDetailSkeleton`.** Not changed. A card click seeds file detail, so the skeleton is rare. The hop is a navigation change and does not belong to this spec.
- **Images in Markdown without a size.** Not changed. Reserving their boxes needs each image's dimensions in the document, which is a separate change.
- **Notes, Clips and the knowledge editor's loading looks.** Not changed: they are in the knowledge addon, out of the owner's chosen core-only scope (2026-12-16).
- **The Target menu's "…" before the target is known, and the first not-ready frame while preferences are read from `localStorage`.** Not changed. The first is a text change inside the header with no shift, and the second is a single empty frame before the memory draw.
- **Persisting entries in `sessionStorage`.** Not done, for the reasons SPEC-CORE-209 gives.
- **Holding the previous screen until the next is ready, or delaying a loading look.** Rejected in the earlier navigation design (hako `ZLksrpg0-tEp5jH5AijDp`).
