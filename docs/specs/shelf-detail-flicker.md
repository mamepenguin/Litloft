# Shelves draw once, PDF and diagrams load without changing shape

SPEC-ID: SPEC-CORE-210
SPEC-ID: SPEC-CORE-211
SPEC-ID: SPEC-CORE-212

Approval:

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
- **SPEC-CORE-211, the video and reading apps' Discover.** Discover draws no skeleton. Its shelves are drawn together once every shelf has settled, under SPEC-CORE-076's 800 ms provider deadline, with the header's count. The last 8 Discover faces visited in the tab are drawn from memory on arrival and then updated in place.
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
2. The body below the header is the tile row, the shelves (Continue, Recently Viewed, Favorites, the `drive-home-sections` slot, Recently Added) and the empty state. While the body is **waiting**, nothing is drawn: no tile, no shelf heading, no skeleton card, no empty state.
3. The body draws in one frame once all of the following hold:
   - **(a) The profile is known.** The viewer cookie has been read.
   - **(b) The shelves have answered.**
     - Both file rows (Recently Added and Favorites) have answered, success or failure.
     - With a profile, both watch rows (`continue` and `not_continue`) have also answered.
   - **(c) Either every tile input has answered, or 800 ms have passed since arrival.**
     - The tile inputs are:
       - entry visibility for the drive;
       - the addon catalogue, ready for this drive (`loading` false and `catalogueDrive` equal to the drive);
       - the Inbox count, success or failure;
       - the shortcuts, success or failure.
     - A tile input that answers after the body is drawn is applied when it answers.
4. When the body is drawn, every shelf is drawn with its loaded cards or not at all. A shelf with no items is not drawn. No shelf is drawn as a skeleton.
5. A drive switch on Home makes the body **waiting** again. The previous drive's tiles and shelves are never drawn under the new drive.
6. **Memory.**
   - Each time the body is drawn or changes, the body's content is saved under the key `drive + nickname`. The content is the shelf rows with their totals, the hidden entry keys, the Inbox count and the shortcuts.
   - Up to 8 keys are kept, the least recently saved dropped first.
   - An entry saved more than 2 hours ago is never drawn.
   - The memory lives in the JavaScript module and is lost on a full page load.
7. Arriving at Home with a key in memory draws the saved body on the first frame instead of **waiting**. The usual requests then run. Each answer replaces what it covers in place as it arrives:
   - the file rows together;
   - the watch rows together;
   - each tile input on its own.

   The body never goes back to empty.
8. Upload completion, WebSocket refreshes, removing a card from history and setting aside a Continue card behave as today. They change the drawn body in place.

**211: The video and reading apps' Discover**

1. While an app is not ready (`state.ready` false: preferences, target or membership still loading), its tab panel draws nothing. Today it draws a skeleton shelf.
2. **The video app.**
   - Positions, settling, the 800 ms provider deadline and the provider id cache stay as SPEC-CORE-076/077 define them.
   - While k < n (some position not settled), Discover draws nothing: no skeleton and no shelf.
   - When k = n, every drawn shelf is drawn in one frame, in position order.
   - The empty state (`empty`) is drawn as today.
3. **The reading app.**
   - While any of its three shelves (Continue with a profile, Not read yet, New) is loading, Discover draws nothing.
   - When all three have settled (`loaded`, `failed` or `idle`), they are drawn in one frame. A loaded shelf with no items is not drawn, and a failed shelf shows its Retry.
   - The empty states are drawn as today.
4. **The header's count** (`· N videos`, `· N books`).
   - On Discover it is shown no earlier than the frame in which the shelves or the empty state are drawn. If it answers later, it is shown when it answers.
   - On the Library face it is shown as today.
5. **After the first drawn frame of a visit.**
   - A Retry puts only that shelf back into its loading block. This is a user action, so a skeleton for that shelf alone is allowed.
   - A card removed by its menu leaves its shelf as today.
6. **Memory.**
   - Each time Discover's shelves are drawn, they are saved, and saved again on later changes in the visit. The saved content is each shelf's id, title, link, items, bylines and item actions, together with the count.
   - The key is the visit inputs of SPEC-CORE-076 (drive, target params serialized with sorted keys, profile and nickname) and the app.
   - Up to 8 keys are kept per app, with the same 2-hour limit as 210. The memory lives in the module.
   - A card trashed or removed through its menu is also removed from the saved entry.
7. **A visit whose key is in memory.**
   - The saved shelves and count are drawn on the first frame in which the app is ready.
   - The visit runs as usual. When it would draw (k = n in the video app, all three settled in the reading app), the fresh shelves replace the saved ones in one frame, without an empty area in between.
   - The reading app's Not read yet shelf, drawn from memory, shows the sample saved with the entry until the fresh one replaces it.

**212: File detail**

1. **PDF, before the viewer's code has loaded** (the first PDF in the tab). The `PdfPreview` loading placeholder fills the canvas in the desk colour (`bg-bg-elevated`), with no pulse and no text. Today it is an `h-96` pulsing `bg-bg-card` box.
2. **PDF, after the code has loaded.**
   - The toolbar and the desk are drawn.
   - Until the document has loaded, the desk shows nothing: no "Loading PDF…" text.
   - Until a page's raster is drawn, its page box is not drawn either: no white box, no "Loading page…" text.
   - The page appears when its raster is ready.
   - Page boxes for later pages, during scrolling and zooming, behave as today.
3. **The Pages tab.**
   - For a PDF, the inspector's Pages tab is present from the first frame of file detail. Until the document has loaded, its panel is empty.
   - After the load, the tab stays if the document has more than one page or an outline (today's rule). Otherwise it is removed.
4. **A mermaid fence in `MarkdownPreview`.**
   - It is drawn as an empty frame: the code block's background and radius, and a fixed height of 10rem.
   - The diagram replaces the frame when it renders. An error replaces it with today's error message.
   - The source text stays in the DOM but is not visible.
5. **Rendered diagrams are kept.**
   - Each rendered SVG is kept in module memory, keyed by the fence's source text. Up to 32 diagrams are kept, the least recently used dropped first.
   - A fence whose source is in memory is replaced by the kept SVG before the document's first paint, so the frame is never seen.
   - SVG insertion stays after sanitising, as today.

### 2. Failure cases

- **210.**
  - A file-row or watch-row request that fails counts as answered, and the body draws with today's failure handling: the previous contents, `home-unavailable` when every core request failed.
  - A tile input that fails counts as answered with today's fallback: no hidden entries, Inbox count 0, no shortcuts.
  - A tile input that never answers is released by the 800 ms limit.
  - A shelf request that never answers keeps the body **waiting**, as a listing does.
- **211.**
  - A failed shelf counts as settled and is drawn with its Retry.
  - A provider that does not answer within 800 ms is dropped for the visit, as today.
  - A failed count request leaves the count off, as today.
- **212.**
  - A PDF that fails to load shows today's error text on the desk.
  - A page that fails to render leaves the desk empty in its place, as the raster path does today.
  - A mermaid render error shows today's error message in place of the frame.

### 3. States

- **210 body:**
  - **waiting**: nothing drawn.
  - **drawn**: from fresh answers or from memory.
  - **drawn and updating in place**.

  It goes from waiting to drawn once. A drive switch goes back to waiting, or to drawn from memory.
- **211 Discover:**
  - **not ready**: nothing drawn.
  - **settling**: nothing drawn, unless drawn from memory.
  - **drawn**.

  Drawn does not go back to settling within a visit.
- **212 PDF:**
  - **code loading**: desk placeholder.
  - **document loading**: toolbar and empty desk.
  - **page rendering**: empty desk.
  - **page drawn**.
  - **failed**: error text.
- **212 mermaid fence:**
  - **frame**: empty, 10rem.
  - **diagram**.
  - **error**.

  A fence in memory starts at diagram.

### 4. Data read and written

No server, DB, `localStorage` or `sessionStorage` data changes. New module-level memory caches:

- 210's Home snapshots: 8 entries.
- 211's Discover snapshots: 8 per app.
- 212's mermaid SVGs: 32 entries.

All are lost on a full page load. Lock, Unlock and the end of `/setup` are full page loads (`.claude/rules/design-decisions.md`), so no snapshot survives a change of access.

### 5. External services

None.

### 6. Authorization

Unchanged. A snapshot holds only what the viewer was already shown for that drive and nickname, and is keyed by both. A drive switch never draws another drive's snapshot.

### 7. Effect on existing features

- **`ProfileProvider` gains a way to tell "no nickname" from "cookie not read yet".** Every other reader keeps `nickname` as today.
- **`useInboxCount` gains a way to tell "0" from "not answered yet".** The sidebar's use is unchanged.
- **`CarouselSection` and `ContinueWatchingSection` are rendered only by `DriveHome`.** Their skeleton branches lose their only caller.
- **`ShelfBlock`'s loading view stays.** The see-all pages, Retry and the addon shelves that import it use it.
- **SPEC-CORE-076's trailing skeleton is removed** (see Revises). Its prefix computation, deadline and drop rules remain and now decide when Discover draws at all.
- **`FilePreview` renders PDFs in file detail, collection queues and other previews.** All of them get the desk placeholder.
- **`MarkdownPreview` renders notes, clips, summaries and the knowledge addon's editor preview.** All of them get the mermaid frame and the diagram memory.
- **The `pdfLoading` message** is no longer shown. It is removed from `messages-core` if nothing else uses it.
- **Find in file** still finds mermaid source text the way it does today while the frame is shown. The diagram replaces it as before.

### 8. Error behavior

As in item 2. Nothing new is logged.

### 9. User-visible behavior

- **Home.** On arrival the header, then the tiles and shelves together, in one frame. On a revisit within 2 hours in the same tab, everything at once. Later changes, such as a new Continue item or an arriving Inbox count, change the body in place.
- **Video and reading apps.** On arrival the header and tabs, then the Discover shelves and the count together. When a provider is slow this can take up to 0.8 s, as today's deadline. Returning from a video draws the shelves at once.
- **PDF.** The desk, then the page. No loading text, no white box. The Pages tab is there from the start.
- **Mermaid.** An empty 10rem frame where the diagram goes, then the diagram. Reopening a note in the same tab shows the diagram at once.
- **Animation.** None is added. The only motion is what the owner allowed:
  - a later answer changing content in place;
  - a first-ever diagram changing the frame's height.

### 10. Non-functional

- **Time to content.** First-arrival time is unchanged or faster. The body waits for the slowest required answer, which today's staged drawing also waits for before it settles.
- **Memory.** The Home and Discover snapshots hold at most 8 × (4 shelves × 12 items) file records each. The SVG cache holds at most 32 diagrams.
- **Reduced motion.** Nothing animates, so nothing changes under reduced motion.
- **Target.** With the same recorder and throttle, Home, the video app, a PDF and a note with a cached diagram each settle with at most 2 looks after the press (the header and the body), and CLS below 0.02 at both phone and desktop widths. The first-ever diagram is excepted from the CLS target.

## Touch points

- **210, Home:**
  - `frontend/src/components/DriveHome.tsx`
  - `frontend/src/components/home/HomeAppEntries.tsx`
  - `frontend/src/components/CarouselSection.tsx`
  - `frontend/src/components/ContinueWatchingSection.tsx`
  - `frontend/src/components/ProfileProvider.tsx`
  - `frontend/src/hooks/useInboxCount.ts`
  - `frontend/src/hooks/useEntryVisibility.ts`
  - `frontend/src/components/AddonSlotsProvider.tsx`, read only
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
  - `frontend/src/components/appshell/CardFileMenu.tsx`
- **Shared snapshot memory:** `frontend/src/lib/shelfSnapshot.ts`, new.
- **212, file detail:**
  - `frontend/src/components/FilePreview.tsx`
  - `frontend/src/components/PdfPreview.tsx`
  - `frontend/src/components/pdf/PdfCanvas.tsx`
  - `frontend/src/components/FileDetail/ShellLayout.tsx`
  - `frontend/src/components/MarkdownPreview.tsx`
  - `frontend/src/app/globals.css`, the `.mermaid-source` frame
  - `frontend/src/messages-core/en.json`
  - `frontend/src/messages-core/ja.json`
- **Design rule:** `DESIGN.md` §7, a loading rule stating that a screen draws its unknown content once, with no skeleton guessing its shape.
- **Tests:**
  - unit tests under `frontend/src/components/**/__tests__/`;
  - layout and shift measurement in `frontend/e2e-components/`.
- **Rules passed through:**
  - `.claude/rules/frontend-conventions.md`
  - `.claude/rules/design-decisions.md`: the drive boundary, and the full page load on Lock and Unlock.
  - `DESIGN.md`
- **No protected path is edited.**

## Invariants

I1. While Home's body is waiting, nothing below the header is drawn: no tile, shelf heading, skeleton card or empty state.
I2. The tile row and every shelf are drawn in the same frame. The body is not drawn before the profile is known and the file rows have answered, and, with a profile, before the watch rows have also answered.
I3. Every tile input that answers within 800 ms of arrival is part of Home's first drawn body. One that answers later is applied when it answers.
I4. Arriving at Home, or at the video or reading app's Discover face, whose key was saved in the tab no more than 2 hours ago and is among the 8 most recently saved for that surface, draws the saved content on the first frame. The fresh answers then replace it in place, and the content area is never empty in between. An entry older than 2 hours is never drawn, and a drive or nickname that differs from the key never draws it.
I5. While the video app's Discover has an unsettled position, or the reading app's Discover has a loading shelf, and no saved entry is drawn, Discover draws no skeleton and no shelf. When everything has settled, every shelf with items, and every failed shelf with its Retry, is drawn in the same frame. The header's count on Discover is never shown before that frame.
I6. Once Discover has drawn in a visit, it does not go back to drawing nothing or to a skeleton, except for the single shelf whose Retry was pressed.
I7. From the mount of a PDF's viewer until its first page's raster is visible, the viewer draws no text and no white page box. The desk keeps the same position and size when the first page appears.
I8. For a PDF, the inspector's Pages tab is present from file detail's first frame. After the document loads, it remains only if the document has more than one page or an outline.
I9. A mermaid fence never shows its source text. Until its diagram or error replaces it, it occupies a 10rem frame. A fence whose source was rendered earlier in the tab shows its diagram before the document's first paint.
I10. A card trashed or removed through a shelf card's menu is absent from that surface's saved entry, so a revisit drawn from memory does not show it.

## Revises

SPEC-CORE-073 I1. Once Home's body is drawn (SPEC-CORE-210), Home draws the entry row under the page header and above every row, with or without a profile, with the empty state shown or not, at every width, whether the sidebar is open, closed or an overlay; while the body is waiting, neither the entry row nor any row is drawn.

SPEC-CORE-073 I3. The Inbox entry is present exactly when the drive's Inbox count is at least 1 and shows that number (`99+` above 99), where the count is `useInboxCount(drive)`'s latest answer, or, before its first answer, the count saved with the Home entry drawn from memory (SPEC-CORE-210), or 0 when there is neither; addon entries come only from a catalogue whose `catalogueDrive` equals Home's drive.

SPEC-CORE-076 I1. Within a visit, the number of drawn positions never decreases, except that a position goes when its last card is removed through an item action (SPEC-CORE-150) or through the file menu (SPEC-CORE-157), and Recommended's comes back when an item action is undone in the same visit; Retry on Continue or New does not change it. A saved entry drawn from memory (SPEC-CORE-211) is not a drawn position: the frame in which the visit's positions replace it may draw more or fewer shelves than it.

SPEC-CORE-076 I3. Unless the empty state is shown, while some position has not settled Discover draws no shelf and no skeleton, or the saved entry for the visit when there is one (SPEC-CORE-211); when all have settled, every drawn position is drawn in the same frame, and no skeleton shelf is drawn at any point in the visit, except the loading block of a single shelf whose Retry was pressed.

## Checked, no action

- **Skeletons shaped like the final result, with the shape remembered per drive.** Rejected by the owner (2026-12-16) in favour of drawing once and drawing from memory.
- **Drawing core shelves first and inserting provider shelves as they arrive.** Rejected by the owner (2026-12-16). Each insertion moves the shelves below.
- **Holding the whole note until its diagrams have rendered.** Rejected by the owner (2026-12-16). A note with a diagram would open 0.5–1 s later.
- **Remembering a diagram's height across tabs or reloads.** Not done. The in-memory SVG covers revisits within the tab, and the first render of a diagram is the accepted exception.
- **Loft and video players.** Measured with a CLS of 0.008 on desktop. The player box is fixed from the poster, so no change is made.
- **The `/files/{id}` hop and the unseeded `FileDetailSkeleton`.** Not changed. A card click seeds file detail, so the skeleton is rare. The hop is a navigation change and does not belong to this spec.
- **Images in Markdown without a size.** Not changed. Reserving their boxes needs each image's dimensions in the document, which is a separate change.
- **Notes, Clips and the knowledge editor's loading looks.** Not changed: they are in the knowledge addon, out of the owner's chosen core-only scope (2026-12-16).
- **The Target menu's "…" before the target is known.** Not changed. It is a text change inside the header with no shift.
- **Persisting snapshots in `sessionStorage`.** Not done, for the reasons SPEC-CORE-209 gives.
- **Holding the previous screen until the next is ready, or delaying a loading look.** Rejected in the earlier navigation design (hako `ZLksrpg0-tEp5jH5AijDp`).
