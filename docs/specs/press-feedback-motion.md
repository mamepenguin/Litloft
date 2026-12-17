# Touch presses answer at once, panels slide without reflowing, pictures arrive without jumping

SPEC-ID: SPEC-CORE-213
SPEC-ID: SPEC-CORE-214
SPEC-ID: SPEC-CORE-215
SPEC-ID: SPEC-ADDON-214

Approval:

## Summary

This is the third of three specs on display flicker and touch feel. The first was SPEC-CORE-207–209, the listings. The second was SPEC-CORE-210–212, shelves and file detail. This one covers what a press feels like, the transitions that change layout on every frame, and pictures that arrive late and move the page.

Today, on a phone or tablet nothing changes on screen while a finger is on a button, card, row, menu item or tab. Tailwind v4 compiles `hover:` inside `@media (hover: hover)`, so the app's hover colours never apply on touch. Only about ten `active:` classes exist, in six files. In React's page, CSS `:active` would not help on its own. Measured in Mobile Safari (iOS 26.5 simulator): with a `touchstart` listener on the root, as React has, an `:active` row lights up on touch-down and *stays lit while the finger drags to scroll*. Without the listener, a quick tap never shows it. A pointer-driven press state with an 80 ms delay showed taps at about 80 ms and nothing during a scroll.

The owner decided, on 2026-12-17:

- **SPEC-CORE-213, press feedback.** While a finger presses an element, it takes the look it has under a mouse hover, with the same colours, everywhere in core and addons. The look is set by a press tracker, not by CSS `:active`, so a touch that starts a scroll never lights what it landed on. Hover-only reveals (controls that appear on hover) stay hover-only. A picture card, whose face is its picture and which has no hover colour, darkens its picture while pressed. On a touch screen, a long press on a video card opens the menu only; it no longer also starts the hover preview.
- **SPEC-CORE-214, layout-free motion.** Opening or closing the inline sidebar or the folder tree / queue pane slides the panel with `transform`. The content beside it takes its new width in the first frame instead of being re-laid out on every frame for 150 ms (DESIGN.md §7: "A listing whose own width changed snaps"). Progress bars fill with `transform: scaleX()` instead of `width`, and the `transition-all` sites animate only what changes.
- **SPEC-CORE-215, pictures that arrive without moving the page.**
  - A Markdown note reserves each loft image's box at its known size.
  - A video card's hover preview shows the video only once its first frame is ready.
  - The full-screen gallery turns to a page that is already decoded, instead of passing through an empty frame and a spinner.
  - Small queue thumbnails show a fill until their picture arrives.
- **SPEC-ADDON-214.** The parts of 213–215 that live in addon code:
  - intelligence: the transcript cue reveal, the similar-files thumbnail scale, the index progress bar, and the Ask source thumbnails;
  - cloud-sync: the sync progress bar;
  - knowledge: the clip card's press look.

This is for the owner, who uses the app daily on a phone, a tablet and a desktop.

## Scope

In scope: core `frontend/src/` and the addon frontends under `addons/*/frontend/` named in Touch points.

Out of scope:

- **The file page's player following the page's scroll from JavaScript** (audit F31). The owner chose to address it. Its fix replaces how the player layer is positioned, and the lag must first be measured on a device. It becomes its own spec after that measurement; it is not part of this one.
- **Press motion.** There is no scale, spring or shadow change (DESIGN.md §5, §9).
- **Haptics.** The web has none on iOS.

## Required items

### 1. Normal flow

#### SPEC-CORE-213 — press feedback

**Press tracker.** One listener set, installed once for the document by the root layout, follows touch input. Only pointers with `pointerType === "touch"` are followed; mouse and pen are ignored.

1. A `pointerdown` from the first active touch pointer records the target element, the position and the time. No press is shown yet.
2. If within 80 ms of the down the pointer is released, the press is shown at release and removed 100 ms later (a quick tap). The element's `click` runs as today; the tracker never calls `preventDefault` and never stops propagation.
3. If 80 ms pass with the pointer still down, it has not moved more than 10 px from the down position, and no `pointercancel` or `scroll` has happened, the press is shown.
4. A shown press stays while the pointer is down, wherever it moves, and is removed on `pointerup` or `pointercancel`, or on any `scroll` event in the document (capture phase).
5. Before the press is shown, a move beyond 10 px, a `pointercancel`, a `scroll` event, or a second touch pointer cancels the pending press. No press is shown for that touch, and a tap released after it is not shown either.
6. "Showing the press" sets the attribute `data-pressed` on the target element and on every ancestor up to and including `<body>`. "Removing" clears it from exactly the elements it set. A new press first removes any press still shown.
7. If the target element is removed from the document while the press is shown, the attribute is cleared from those of the marked elements that remain.

**Which looks a press shows.** Tailwind's `hover` and `active` variants are redefined in `frontend/src/app/globals.css`:

- `hover:` keeps its rule under `@media (hover: hover)` and also applies to an element carrying `data-pressed`. Every `hover:`-based class in core and addons therefore takes effect while pressed, with its own colours, including compound forms such as `enabled:hover:` and group forms such as `group-hover:` (the group ancestor carries the attribute).
- `active:` applies under `@media (hover: hover)` to `:active` as today, and to an element carrying `data-pressed`. Under `(hover: none)` CSS `:active` no longer applies: that is the behaviour that lit a row through a scroll.

**Hover-only reveals stay hover-only.** A press never shows something that only a hover reveals. These utilities keep applying under a mouse hover, as today, and do not apply to a press:

- every `group-hover` or `peer-hover` utility (named groups included) that changes `opacity`, `visibility`, `display`, `height` or `transform`;
- `hover:line-clamp-none`.

A grep finds 23 such sites in core and the intelligence addon (Touch points). A `group-hover` utility that changes colour does apply to a press: a card's title turns `text-accent` while the card is pressed, as under a hover.

**Instant on, eased off.** The press look is fully applied in the first frame it is set: an element carrying `data-pressed` has `transition-duration: 0s` for `color`, `background-color`, `border-color`, `text-decoration-color`, `fill`, `stroke` and `opacity`. On release the element's own transition, if any, carries it back, for example a card's `transition-colors duration-200`.

**No second highlight.** `html` sets `-webkit-tap-highlight-color: transparent`.

**Picture cards.** Some cards' face is their picture and they have no hover colour: `FileCard`, `VideoCard`, `ReadingCard`, `JustifiedFileCell` and the clip card `ClipCard`. While one of them is pressed, by touch or by a mouse button (`active:`), a black layer at 10% opacity covers its picture box. The layer does not cover the name or byline, and it never changes the card's size, shadow or position. It is the same layer whether the picture, the text stand-in or the type icon is drawn.

**Video card long press.** On a touch screen, holding a video card for 500 ms opens its context menu (`useContextMenu`), as today. `VideoPreview` no longer starts a preview from a touch. Its mouse path (enter after 200 ms, leave, seek drag) is unchanged.

#### SPEC-CORE-214 — layout-free motion

**Inline sidebar (viewport at least 1200 px).**

- Opening: the content column's left padding becomes `15rem` in the first frame, and the sidebar slides in from `translateX(-100%)` over 150 ms `ease-out`, as it does today.
- Closing: the padding becomes 0 in the first frame, and the sidebar slides out over the content.
- The content column carries no transition on `padding`.

**Folder tree / queue pane (`TwoPaneLayout`).**

- Opening: the aside takes its open width in the first frame, so the right pane is laid out once at its new width. The panel inside slides from `translateX(-100%)` to `translateX(0)` over 150 ms `ease-out`.
- Closing: the right pane takes its full width in the first frame. The panel slides from `translateX(0)` to `translateX(-100%)` over 150 ms `ease-out`, drawn over the right pane's left edge, and is then hidden.
- While yielded or in focus layout, both directions are instant, as today.
- On a phone, where the pane is the full width, the same rule applies.
- The aside never animates `width`.

**Progress bars.** A bar's fill is drawn at full track width and scaled with `transform: scaleX(fraction)` from its left edge. The track keeps its rounded ends and clips the fill, so the fill's right edge is straight. The bars are:

- the admin usage bar;
- the upload progress bar;
- the markdown-images progress bar;
- the mini player's progress line;
- the cloud-sync drive bar and the intelligence index bar (SPEC-ADDON-214).

A bar that animated keeps its duration, as a `transform` transition. The mini player's line keeps its per-frame update and writes the fraction to `transform` instead of `width`.

**`transition-all` sites.**

- The trash and missing grid cells animate only colours, so the selection ring appears in one frame.
- The toast animates only `opacity` and `translate`.
- The batch-rename mode buttons animate only colours.

The durations are unchanged.

#### SPEC-CORE-215 — pictures that arrive without moving the page

**Markdown loft images.**

- When a Markdown body contains loft images (`![alt](loft://<id>)`), `MarkdownPreview` asks for those files' metadata with one `batchGetFiles` call, at the same time as it renders.
- An image whose file reports `image_width` and `image_height` is drawn with those as its `width` and `height` attributes, and `bg-bg-elevated` fills its box until it loads. The box therefore has its final aspect ratio before the image bytes arrive. Those values are the displayed size: the backend has already applied EXIF orientation.
- The body is drawn once the metadata answer has arrived, or 800 ms after the body was ready to draw, whichever comes first.
- An image whose size is unknown when the body is drawn is drawn as today, without attributes. It does not move again when the metadata arrives later.
- Sizes are kept in memory for the tab, keyed by file id, so a body drawn again (a revisit, an edit preview) draws its known images without waiting.
- External images, and Markdown without loft images, draw exactly as today, with no request and no wait.

**Video hover preview.**

- The preview's `<video>` is mounted as today, but transparent, and the thumbnail stays visible beneath it.
- It becomes opaque in one frame on its first `playing` or `loadeddata` event. The mute button and the seek bar appear in that same frame.
- If the video errors first, nothing but the thumbnail was ever shown.

**Full-screen gallery.**

- Turning a page updates the counter, the URL and any page-dependent control at once.
- The frame keeps showing the old page until the new page's picture has decoded (`HTMLImageElement.decode()`), then shows the new page in one frame. A page already prefetched and decoded shows in the next frame.
- If the decode has not finished after 500 ms, the old page is replaced by today's spinner until it has.
- The new page's `<img>` carries the file's `image_width` and `image_height` when known.
- A decode failure shows the page as today; the `<img>`'s own error handling is unchanged.

**Small thumbnails.** The collection queue thumbnails (`CollectionItemsPane`) and the Ask source thumbnails (intelligence `Page.tsx`) have a `bg-bg-elevated` fill in their box until the picture is drawn.

#### SPEC-ADDON-214 — the addon parts

| Addon | File | Change | From |
|---|---|---|---|
| intelligence | `TranscriptSection.tsx` | the cue reveal stays hover-only | 213 |
| intelligence | `SimilarFilesSection.tsx` | `group-hover:scale-105` is removed, against DESIGN.md §9 | 213 |
| intelligence | `IndexStatusWidget.tsx` | the bar fills with `scaleX` | 214 |
| intelligence | `Page.tsx` | the source thumbnails get a fill | 215 |
| cloud-sync | `SyncDriveCard.tsx` | the bar fills with `scaleX` | 214 |
| knowledge | `clipsapp/ClipCard.tsx` | the picture card's press layer | 213 |

Each addon change is merged in its own repository first, then the core moves the submodule pointers (CLAUDE.md, Git).

### 2. Failure cases

- **Touch events with no `PointerEvent` support.** Every supported browser has Pointer Events. Without them the tracker installs nothing and the page behaves as before this change, with no press look.
- **A press whose `pointerup` never arrives**, for example when the page is hidden mid-press. `visibilitychange` to hidden and `pagehide` remove any shown press.
- **A component that calls `stopPropagation` on `pointerdown`.** The tracker listens in the capture phase on `document`, so it still sees the press.
- **`batchGetFiles` fails or answers slowly.** The body draws at the 800 ms deadline, or when the request fails, with unsized images (today's behaviour).
- **`batchGetFiles` omits an id**, because the file is locked, trashed or missing. That image is drawn unsized, as today.
- **`decode()` rejects** (broken image). The page is shown, the same as today's broken image.
- **The hover preview never fires `playing` or `loadeddata`.** The thumbnail stays and nothing black is shown.

### 3. States

**Press tracker**, per document: `idle` → `pending(target, x, y, t)` → `shown(marked elements)` → `idle`.

- `pending → idle` on cancel (move > 10 px, `pointercancel`, `scroll`, second touch).
- `pending → shown → idle` (100 ms later) on a release within 80 ms.
- `pending → shown` after 80 ms.
- `shown → idle` on `pointerup`, `pointercancel`, `scroll`, hidden page, or a new `pointerdown`.

**Tree / queue panel:** `closed` → `opening` (150 ms, panel moving, right pane already narrow) → `open` → `closing` (150 ms, right pane already wide, panel moving over it) → `closed`. A toggle during `opening` or `closing` starts the opposite slide from the panel's current position.

**Markdown body:** `waiting-for-sizes` (only when the body has loft images whose sizes are not in memory) → `drawn`.

**Gallery page:** `showing(n)` → `turning(n → m)` with page n still drawn → either `showing(m)` on decode, or the spinner after 500 ms → `showing(m)`.

**Hover preview:** `idle` → `loading` (video transparent) → `visible` → `idle` on leave.

### 4. Data read and written

- Nothing stored, server-side or in `localStorage`.
- `POST /api/files/batch/get` is read by `MarkdownPreview` for loft image ids. It is an existing endpoint, which applies its own drive access rules.
- An in-memory map from file id to `{width, height}` holds image sizes for the tab's lifetime. Ids the answer omitted are not stored, so they are asked again on the next draw.

### 5. External services

None.

### 6. Authorization

No change. `batchGetFiles` returns only files the caller can read. An image from a locked drive gets no size and is drawn as today; its `/stream` request is refused as today.

### 7. Effect on existing features

- Every `hover:` and `active:` class in core and the checked-out addons changes compiled output. Desktop hover is unchanged: the `(hover: hover)` rule is kept as is.
- Desktop `:active` is unchanged under `(hover: hover)`.
- On a touch screen whose primary pointer can hover, such as a laptop with a touch panel, CSS `:active` stops applying to `active:` utilities. The tracker covers touch input there too, because it follows `pointerType`, not the media query.
- The existing `active:` users get the tracker's behaviour on touch: `SelectionBar`, the search palette's `LauncherRow`, `SearchEmptyState`, the sidebar drag handles, intelligence `TranscriptSection`, and the files the audit listed. A row in a scrolling list no longer stays lit through a scroll.
- `useJustifiedFlip`, `openGhost`, view transitions, sheets and toasts animate `transform` and `opacity` as before. The toast's travel (SPEC-CORE-182) is a WAAPI animation and is unaffected by its class change.
- The sidebar's overlay mode (below 1200 px) is unchanged: it already slides with `transform` and has a backdrop.
- Long-press handlers elsewhere are untouched, because the tracker never prevents default: Inbox selection, the player's hold-for-2x, the card context menu.
- `VideoPreview`'s touch path is removed. Nothing else starts it on touch.
- SPEC-CORE-212's mermaid memory and frame are unaffected. Loft images are a separate pass in the same renderer.
- The e2e-layout fixture parity tests that compare class strings must keep comparing the product strings. A string changed by this spec is changed in the fixture in the same commit.

### 8. Error behavior

Nothing new is shown to the user. `batchGetFiles` failures are not logged beyond today's API client behaviour, and the body draws unsized.

### 9. User-visible behavior

- **Phone and tablet.**
  - About 80 ms after a finger lands on a button, card, row, menu item, tab, tile or link and stays, it takes its hover colours. A quick tap flashes them for 100 ms.
  - Starting a scroll on a row or card lights nothing.
  - Hidden-on-hover controls do not flash on a press.
  - Picture cards darken slightly while pressed.
  - Long-pressing a video card opens the menu without playing anything behind it.
- **Desktop.**
  - Nothing changes under hover.
  - Pressing a picture card with the mouse darkens it slightly.
  - Opening or closing the sidebar or tree re-lays out the list once, instead of over 150 ms, so the number of card columns changes once instead of stepping. The panel still slides.
- **Everyone.**
  - A note with pictures keeps its text in place while the pictures load. A note with uncached loft images may draw up to one metadata round trip later than today, never more than 800 ms after its content is ready.
  - A video card's hover preview no longer shows a black frame first.
  - Turning gallery pages shows no empty frame or spinner for prefetched pages.
  - Progress bars fill with a straight right edge.
- **Reduced motion.** As today, every slide and fade is instant (the global CSS rule). The press look is a colour change and is shown under reduced motion too.

### 10. Non-functional

- **No layout on press.** The tracker writes only an attribute. The `data-pressed` rule changes no layout property.
- **Tracker cost.** The tracker's handlers touch at most one ancestor chain per press, and run no `getBoundingClientRect` or style reads.
- **Layout-free motion.** During the sidebar and tree slides and the progress bar transitions, no transition or per-frame write targets `width`, `height`, `padding`, `top` or `left`.
- **Target.** Measured with the nav recorder (150 ms latency, 4× CPU) at 1440 px, opening and closing the inline sidebar and the tree on a 300-file grid produces exactly one layout of the listing's cells per toggle. The first-frame column count is the final one.
- **Markdown wait.** At most 800 ms, and none for revisits or for notes without loft images.

## Touch points

- `frontend/src/app/globals.css`: the `hover` and `active` variant definitions, `-webkit-tap-highlight-color`, and the `[data-pressed]` transition rule
- `frontend/src/lib/pressTracker.ts` (new): the press tracker
- `frontend/src/components/PressTracker.tsx` (new): installs it once
- `frontend/src/app/layout.tsx`: mounts `PressTracker`
- Picture cards: `frontend/src/components/FileCard.tsx`, `frontend/src/components/videoapp/VideoCard.tsx`, `frontend/src/components/readingapp/ReadingCard.tsx`, `frontend/src/components/JustifiedFileCell.tsx`
- `frontend/src/components/VideoPreview.tsx`: no touch preview; the video stays hidden until its first frame
- `frontend/src/hooks/useContextMenu.ts`: read only, for the long-press contract
- Hover-only reveal sites in core:
  - `frontend/src/components/CollectionItemsPane.tsx`
  - `frontend/src/components/MatchOverlay.tsx`
  - `frontend/src/components/rowFurniture.ts`
  - `frontend/src/components/JustifiedFileCell.tsx`
  - `frontend/src/components/FileCard.tsx`
  - `frontend/src/components/sidebar/ItemDragHandle.tsx`
  - `frontend/src/components/sidebar/SectionDragHandle.tsx`
  - `frontend/src/components/inbox/InboxRow.tsx`
  - `frontend/src/components/FileDetail/SubtitlesSection.tsx`
  - `frontend/src/components/trash/TrashFileList.tsx`
  - `frontend/src/components/trash/TrashFileGrid.tsx`
  - `frontend/src/components/missing/MissingFileGrid.tsx`
  - `frontend/src/components/missing/MissingFileList.tsx`
  - `frontend/src/components/epub/EpubPositionBar.tsx`
  - `frontend/src/components/player/layer/PlayerLayer.tsx`
  - `frontend/src/components/PropertiesPanel.tsx`
  - `frontend/src/components/VideoPreview.tsx` (its seek track)
- `frontend/src/components/AppShell.tsx`: no padding transition
- `frontend/src/components/Sidebar.tsx`: read only, the inline slide
- `frontend/src/components/folder/TwoPaneLayout.tsx`: the panel slides; the aside's width snaps
- Progress bars and `transition-all` sites:
  - `frontend/src/app/admin/page.tsx`
  - `frontend/src/components/UploadProgress.tsx`
  - `frontend/src/app/admin/markdown-images/MarkdownImagesPresenter.tsx`
  - `frontend/src/components/player/layer/PlayerLayer.tsx` (the mini player's line)
  - `frontend/src/components/trash/TrashFileGrid.tsx`
  - `frontend/src/components/missing/MissingFileGrid.tsx`
  - `frontend/src/components/ToastProvider.tsx`
  - `frontend/src/components/BatchRenameDialog.tsx`
- `frontend/src/components/MarkdownPreview.tsx`: loft image sizes and the wait
- `frontend/src/lib/loftImageSizes.ts` (new): the in-memory size map
- `frontend/src/lib/api.ts`: read only, `batchGetFiles`
- `backend/app/routers/files.py`: read only, `POST /api/files/batch/get`
- `frontend/src/components/ImageGallery.tsx`: decode before switching
- `frontend/src/components/CollectionItemsPane.tsx`: the thumbnail fill
- Addons (SPEC-ADDON-214):
  - `addons/intelligence/frontend/TranscriptSection.tsx`
  - `addons/intelligence/frontend/SimilarFilesSection.tsx`
  - `addons/intelligence/frontend/IndexStatusWidget.tsx`
  - `addons/intelligence/frontend/Page.tsx`
  - `addons/cloud-sync/frontend/SyncDriveCard.tsx`
  - `addons/knowledge/frontend/clipsapp/ClipCard.tsx`
- Submodule pointers: `addons/intelligence`, `addons/cloud-sync`, `addons/knowledge`
- Fixtures whose strings mirror a product class: `frontend/e2e-layout/` (the sidebar shell fixture) and any other fixture the parity tests compare
- `DESIGN.md` §7: the press look and the panel-slide rule
- `.claude/rules/design-decisions.md`: read only

No protected path is edited.

## Invariants

I1. In a real browser at `(hover: none)`, a touch `pointerdown` on an element with a `hover:` background colour that stays still for 80 ms gives that element its hover background. A `pointerdown` followed within 80 ms by a move of more than 10 px, a `pointercancel` or a `scroll` gives it no hover background in any frame of that touch.

I2. A touch released within 80 ms without cancelling shows the hover background from the release for 100 ms ±20 ms, and the element's `click` handler runs exactly once, as it does without the tracker.

I3. After any `pointerup`, `pointercancel`, `scroll`, hidden page or new `pointerdown`, no element in the document carries `data-pressed`, except the new press's chain after its own 80 ms.

I4. At `(hover: none)`, a press changes no computed `opacity`, `visibility`, `display`, `height`, `transform` or `-webkit-line-clamp` that comes from a `group-hover`, `peer-hover` or `hover:line-clamp-none` utility: those utilities take effect under a mouse hover only. Every other `hover:` utility, `group-hover` colour utilities included, takes effect on a press as it does on a hover.

I5. Mouse input never sets `data-pressed`, and at `(hover: hover)` every `hover:` and `active:` utility applies under exactly the same conditions as before this change.

I6. In a real browser at 1440 px, toggling the inline sidebar or the tree pane changes the listing's column count at most once, in the first frame after the toggle. No `width`, `padding-left` or `padding-right` transition is running on the content column or the aside during the slide.

I7. A Markdown body with loft images whose sizes are known draws each such `<img>` with `width` and `height` equal to the file's `image_width` and `image_height`, before any image bytes load. Measured in a real browser with the image responses delayed, the text after the image does not move when the image loads.

I8. A Markdown body without loft images, or one whose loft images' sizes are all in memory, sends no `batch/get` request and draws in the same frame as before this change. With an unanswered request it draws no later than 800 ms after its content was ready.

I9. While a video card's hover preview has fired neither `playing` nor `loadeddata`, its `<video>` has computed `opacity: 0` and the thumbnail is visible. On a touch screen, holding a video card mounts no `<video>`.

I10. Turning the gallery to a page whose picture decodes within 500 ms never draws the spinner and never draws a frame with no page picture.

## Checked, no action

- **Revisions of earlier invariants.** None found. The related-specs list and a grep of every spec's invariants for transitions, slides, long-press, preview, progress, `:active` and `hover:` show no invariant this change breaks. In particular, SPEC-CORE-064 I9 ("the `mouse:` variant is defined as `(hover: hover) and (pointer: fine)` and nothing else defines the mouse environment") still holds: `mouse:` is untouched, and the redefined `hover` keeps Tailwind's `(hover: hover)` rule for pointers that hover.
- **The player layer following scroll from JS (audit F31).** Its own spec after a device measurement (Scope).
- **The knowledge graph's zoom restyling every node (F36), seek scrub re-rendering per move (F37), and the blur under the video controls (F38).** Each needs a recording to show a dropped frame; none is shown yet.
- **The hover preview's seek track animating `height` (F39), and its drag re-rendering per `mousemove` (F44).** One 3 px absolutely positioned bar; the cost is not measurable.
- **Sidebar drag handles invisible on touch (F28).** Reordering stays a mouse feature. Showing the handles on tablets changes the sidebar's look.
- **CSS `:active` alone, or `active:` classes added per component.** Measured: `:active` with React's root listener lights a row for the whole of a scroll; per-component classes would leave about 150 files unanswered.
- **A darker press step than the hover colour.** The owner chose the hover colours.
- **Scale on press** (apple-design §1). Forbidden by DESIGN.md §5 and §9.
- **Animating the content column's edge with `transform`, alongside the sidebar.** The owner chose to snap the content.
