# Touch presses answer at once, panels slide without reflowing, pictures arrive without jumping

SPEC-ID: SPEC-CORE-213
SPEC-ID: SPEC-CORE-214
SPEC-ID: SPEC-CORE-215
SPEC-ID: SPEC-ADDON-214

Approval: sha256:e6a50f6b20460d8c35748548e826ccacd16fe7b0a9a5e871a56098f45c79a126 Yuichi Senga 2026-12-17

## Summary

This is the third of three specs on display flicker and touch feel. The first was SPEC-CORE-207–209, the listings. The second was SPEC-CORE-210–212, shelves and file detail. This one covers what a press feels like, the transitions that change layout on every frame, and pictures that arrive late and move the page.

Today, on a phone or tablet nothing changes on screen while a finger is on a button, card, row, menu item or tab. Tailwind v4 compiles `hover:` inside `@media (hover: hover)`, so the app's hover colours never apply on touch. Only about ten `active:` classes exist, in six files.

CSS `:active` would not help on its own. Measured in Mobile Safari on the iOS 26.5 simulator:

- With a `touchstart` listener on the root, as React has, an `:active` row lights up on touch-down and *stays lit while the finger drags to scroll*.
- Without the listener, a quick tap never shows it.
- A pointer-driven press state with an 80 ms delay showed taps at about 80 ms, and nothing during a scroll.

The owner decided, on 2026-12-17:

- **SPEC-CORE-213, press feedback.**
  - While a finger presses an element, it takes the look it has under a mouse hover, with the same colours, everywhere in core and addons.
  - The look is set by a press tracker, not by CSS `:active`, so a touch that starts a scroll never lights what it landed on.
  - Hover-only reveals (controls that appear on hover) stay hover-only.
  - A picture card, whose face is its picture and which has no hover colour, darkens its picture while pressed.
  - On a touch screen, a long press on a video card opens the menu only. It no longer also starts the hover preview.
- **SPEC-CORE-214, layout-free motion.**
  - The inline sidebar slides in and out with `transform`, as now. Opening the folder tree by its button, at `md` or wider, slides the tree panel in with `transform`. Every other tree change is instant. The content beside either panel is laid out once at its new width, instead of on every frame for 150 ms (DESIGN.md §7: "A listing whose own width changed snaps").
  - Progress bars fill with `transform: scaleX()` instead of `width`.
  - The `transition-all` sites animate only what changes.
- **SPEC-CORE-215, pictures that arrive without moving the page.**
  - A Markdown file page reserves each loft image's box at its known size.
  - A video card's hover preview shows the video only once its first frame is ready.
  - The full-screen gallery turns to a page that is already decoded, instead of passing through an empty frame and a spinner.
  - Small queue and Ask source thumbnails show a fill until their picture arrives.
- **SPEC-ADDON-214.** The parts of 213–215 that live in addon code:
  - intelligence: the transcript cue reveal, the similar-files thumbnail scale, the index progress bar, and the Ask source thumbnails;
  - cloud-sync: the sync progress bar;
  - knowledge: the clip card's press look.

This is for the owner, who uses the app daily on a phone, a tablet and a desktop.

## Scope

In scope: core `frontend/src/` and the addon frontends named in Touch points.

Out of scope:

- **The file page's player following the page's scroll from JavaScript** (audit F31). The owner chose to address it. Its fix replaces how the player layer is positioned, and the lag must first be measured on a device. It becomes its own spec after that measurement.
- **Press motion.** There is no scale, spring or shadow change (DESIGN.md §5, §9).
- **Haptics.** The web has none on iOS.
- **Inside iframes** (the EPUB reader's pages, embeds). Their touches never reach the app's document, so they get no press look.

## Required items

### 1. Normal flow

#### SPEC-CORE-213 — press feedback

**Press tracker.** `frontend/src/lib/pressTracker.ts` installs one set of capture-phase listeners on `document`, once per page, from the root layout. It follows pointers whose `pointerType` is `"touch"` or `"pen"`. Pen is treated as a finger, because an Apple Pencil scrolls an iPad's page the way a finger does. A mouse `pointerdown` is seen only for step 8.

1. **Down.** Every touch or pen `pointerdown` sets `data-input="touch"` on `<html>` and removes any press still shown or pending. When the event's `isPrimary` is true, it also starts a new pending press: it records the target element, the position and the time. No press is shown yet. A non-primary pointer (a second finger) starts nothing. `isPrimary` is kept by the browser, so a lost `pointerup` leaves nothing stuck: the next primary down starts afresh.
2. **Quick tap.** If the pointer is released within 80 ms, without a cancel (step 5), the press is shown at the `pointerup` and removed 100 ms later. The element's `click` runs as today: the tracker never calls `preventDefault` and never stops propagation.
3. **Held.** The press is shown once 80 ms have passed with the pointer still down, provided it has not moved more than 10 px from the down position and has not been cancelled.
4. **Removal.** A shown press stays while the pointer is down, wherever it moves. It is removed on:
   - `pointerup` or `pointercancel`;
   - a `scroll` event whose target is the document or an element containing the pressed target;
   - `visibilitychange` to hidden, or `pagehide`;
   - a new touch `pointerdown`.

   Scrolling of other scrollers does not remove it. That covers the transcript following playback, a queue's `scrollIntoView`, and smooth scrolls elsewhere.
5. **Cancel.** Before the press is shown, any of these cancels the pending press for the rest of the touch, so a release after it shows nothing:
   - a move beyond 10 px;
   - `pointercancel`;
   - a `scroll` as in step 4;
   - a second touch pointer;
   - the page being hidden.
6. **Marking.** "Showing the press" sets `data-pressed` on the target element and on each of its ancestors up to and including `<body>`. "Removing it" clears the attribute from exactly the elements it set, including those that left the document in the meantime.
7. **Ignored targets.** No press is shown when the target is inside any of these:
   - a `contenteditable` element;
   - `.cm-editor`, the knowledge editor's CodeMirror, which watches its own DOM;
   - an element carrying `data-press-ignore`, which the spreadsheet grid of `excelAdapter.ts` carries because it reacts to attribute changes inside it.
8. **Mouse after touch.** A mouse `pointerdown` removes `data-input` from `<html>`, so CSS `:active` applies to it as today.

**Which looks a press shows.** `frontend/src/app/globals.css` redefines two Tailwind variants.

- `hover:` keeps today's rule, `&:hover` inside `@media (hover: hover)`. It also applies to an element carrying `data-pressed`. This carries into compound and group forms: `enabled:hover:` stays guarded by `:enabled`, and `group-hover:` and `group-hover/<name>:` apply while the group element carries `data-pressed`.
- `active:` applies to `:active` unless `<html>` carries `data-input="touch"`, and to an element carrying `data-pressed`. After a touch, CSS `:active` no longer lights anything: that is what lit a row for a whole scroll. After a mouse press, `:active` applies as today.

**Rules written directly in CSS.** These rules in `globals.css` change in two ways:

- `.markdown-body a:hover`
- the citation section rows, lines 556 and 567 today
- `.wiki-link.wiki-resolved:hover`
- `.workbench-toggle:hover`
- `.media-detail-workbench-close:hover`

First, their `:hover` form moves inside `@media (hover: hover)`, as Tailwind's does, so a tap on iOS no longer leaves them in their hover colour. Second, the same declarations also apply under `[data-pressed]`, and the instant-on rule below covers them.

The reveal `.group:hover > .justified-grid-name` and the `scrollbar-hover` rules stay hover-only and are not moved.

**Hover-only reveals.** A new variant, `hover-only`, is `&:hover` inside `@media (hover: hover)` and nothing else. Every `group-hover`, `group-hover/<name>` or `peer-hover` utility that changes `opacity`, `visibility`, `display`, `height` or `transform`, and `hover:line-clamp-none`, becomes its `hover-only` form, so a press never reveals it. The forms are `group-hover-only:`, `group-hover-only/<name>:`, `peer-hover-only:` and `hover-only:line-clamp-none`. The sites today are:

| File | What it reveals |
|---|---|
| `MatchOverlay.tsx` | the snippet's controls |
| `rowFurniture.ts` | row actions |
| `JustifiedFileCell.tsx`, `FileCard.tsx` | the heart, which is also shown on coarse pointers |
| `sidebar/ItemDragHandle.tsx`, `sidebar/SectionDragHandle.tsx` | the drag handles |
| `inbox/InboxRow.tsx` | the row's actions |
| `FileDetail/SubtitlesSection.tsx` | the row's actions |
| `trash/TrashFileList.tsx`, `trash/TrashFileGrid.tsx`, `missing/MissingFileList.tsx`, `missing/MissingFileGrid.tsx` | item actions |
| `epub/EpubPositionBar.tsx` | the scrub bar's height |
| `player/layer/PlayerLayer.tsx` | the mini box's controls, seek height and seek thumb, four sites |
| `VideoPreview.tsx` | the seek track's height |
| `PropertiesPanel.tsx` | the full value (`line-clamp-none`) |
| intelligence `TranscriptSection.tsx` | the cue's actions |

intelligence `SimilarFilesSection.tsx`'s `group-hover:scale-105` is removed instead (DESIGN.md §9 forbids it). A `group-hover` utility that changes colour stays a plain `group-hover` and does apply to a press: a card's title turns `text-accent` while the card is pressed, as under a hover.

A repository check (I3) fails when a `group-hover`, `group-hover/<name>` or `peer-hover` utility changing one of those properties appears in `frontend/src/` or a checked-out addon frontend, so a new reveal cannot quietly light on a press.

The existing reveal checks keep checking the same sites in their new form. `frontend/src/__tests__/row-action-reveal.test.ts` keeps finding its 16 sites, now written as `group-hover-only(/name)?:opacity-100`. The tests and fixtures that hold the class strings are updated in the same commit:

- `FileListRowActions.test.tsx`
- intelligence `TranscriptSection.test.tsx`
- `frontend/e2e-layout/fixtures/inbox-rows.html` and `list-row-furniture.html`, with their parity tests

**Instant on, eased off.** An element carrying `data-pressed` together with either Tailwind's `transition-colors` class or one of the direct CSS rules above has `transition-duration: 0s`. The press look appears in one frame, and on release the element's own `transition-colors` carries it back. Elements whose transition is anything else keep their transitions untouched:

- a toast's fade;
- the overlay sidebar's slide;
- `<body>`'s theme change.

**No second highlight.** `html` sets `-webkit-tap-highlight-color: transparent`.

**Picture cards.** Some cards' face is their picture, with no hover colour on the picture: `FileCard`, `VideoCard`, `ReadingCard`, `JustifiedFileCell`, and knowledge's `ClipCard`. ClipCard's title turns `text-accent` on hover, and it gets the layer as well. While one of them is pressed, a layer of black at 10 % opacity covers its picture box. The layer is a child of the picture box, shown by `group-active:` on the card's root `.group` element. The redefined `active` variant carries into `group-active`, so a mouse button and a touch press both show it.

- The layer sits directly above the picture itself: the `<img>`, the text stand-in or the type icon.
- It sits below every other child of the picture box, in their current order. That covers:
  - the hover preview's video, mute button and seek track;
  - the duration badge;
  - the progress bar and resume tick;
  - the heart and the selection check;
  - ReadingCard's format badge;
  - ClipCard's unread dot;
  - JustifiedFileCell's name band.

  No existing child changes its z-order.
- It never changes the card's size, shadow or position.
- It appears in one frame and fades out within 150 ms of the moment the press look is removed: the `pointerup` of a held press or a mouse press, or the end of a quick tap's 100 ms flash.

**Video card long press.** On a touch screen, holding a video card for 500 ms opens its context menu (`useContextMenu`) as today.

- `VideoPreview` starts a preview only from a pointer whose `pointerType` is `"mouse"`: enter, then 200 ms, as today. The compatibility mouse events that touch generates start nothing.
- Its touch handlers are removed, including the seek track's touch handler. A preview never plays on touch, so there is nothing to seek.
- An iPad's trackpad reports `"mouse"` and keeps the preview. An Apple Pencil's hover reports `"pen"` and does not start it.
- `VideoPreview.test.tsx` starts previews with pointer events of type `"mouse"` instead of `fireEvent.mouseEnter`.
- The click after a long press is suppressed by the menu's popup dismissal, as on every other card (DESIGN.md §Context Menus).

#### SPEC-CORE-214 — layout-free motion

**Inline sidebar (viewport at least 1200 px).**

- **Opening.** The content column's left padding becomes `15rem` in the first frame, and the sidebar slides in from `translateX(-100%)` over 150 ms `ease-out`, as today.
- **Closing.** The padding becomes 0 in the first frame, and the sidebar slides out over the content, as its `fixed` `z-40` box does today.
- The content column carries no transition.

**Folder tree / queue pane (`TwoPaneLayout`).** The aside never animates `width`. Its width changes in one frame, so the right pane and the player beside it are laid out once at the new width.

- **Opening by the tree button.** At `md` or wider, when the drive's tree setting turns on while `TwoPaneLayout` is mounted, the panel inside the aside slides from `translateX(-100%)` to `translateX(0)` over 150 ms `ease-out`. This does not apply when focus layout or a yield is in force in that commit or the one before it.
- **Every other change is instant**, with no frame drawing the panel at a partial transform. That covers:
  - closing by the button;
  - mounting with the pane open;
  - a queue starting or ending;
  - yielding and un-yielding, including the button's reopen from a yield;
  - entering or leaving focus layout, including a button press that leaves it;
  - crossing the `md` width;
  - every open and close below `md`.
- **Closing has no slide.** A slide-out would have to keep the aside's width for 150 ms and then widen the list. With an inline sidebar that had made way for the tree, it would also have to time the sidebar's return to that moment, through `SidebarProvider`'s overlay switch, which several invariants already pin.
- **Phones have no slide.** Below `md`, the pane takes the whole width and hides the page behind it, so a slide there would show an empty screen behind the panel.
- **Reduced motion.** The opening slide is one frame.

**The inline sidebar beside the tree.** At 1200 px or wider, an open inline sidebar becomes an overlay while the tree is open (`useOverlaySidebarWhen`) and returns when it closes, as today. That switch runs in a passive effect, so the content's padding can change one frame after the aside's width. The listing then changes width twice, in consecutive frames. This change leaves that as it is (Checked, no action).

**Progress bars.** In each bar below, the fill is drawn at the track's full width and scaled with `transform: scaleX(fraction)` from its left edge. The track keeps its rounded ends and clips the fill, so the fill's right edge is straight.

- The admin usage bar. It animates `transform` and `background-color`, so its colour step still eases.
- The upload progress bar.
- The markdown-images progress bar.
- The mini player's hairline fill and its seek bar fill. Both read the per-frame fraction as `transform`. The seek thumb keeps its `left`: one absolutely positioned 12 px element.
- The cloud-sync drive bar and the intelligence index bar (SPEC-ADDON-214).

A bar that animated keeps its duration. No other progress bar changes. Card progress (`CardProgress`, SPEC-CORE-141/152), the EPUB position bar and the hover preview's bar keep `width`.

**`transition-all` sites.**

- The trash and missing grid cells animate only colours, so the selection ring appears in one frame.
- The toast animates only `opacity` and `translate`.
- The batch-rename mode buttons animate only colours.

The durations are unchanged.

#### SPEC-CORE-215 — pictures that arrive without moving the page

**Loft image sizes.** `frontend/src/lib/loftImageSizes.ts` keeps an in-memory map from file id to `{width, height}` for the tab's lifetime. It is filled from `POST /api/files/batch/get` answers:

- ids are deduplicated and sent in chunks of at most 100, in parallel;
- an id the answer omits, or a file with no `image_width` or `image_height`, is stored as "no size", so it is never asked again in the tab and never waited for;
- the ids of a failed chunk are not stored. They are asked again by the next lookup, but each `MarkdownPreview` asks for an id at most once while it is mounted.

**`MarkdownPreview`, every caller.** This covers `MarkdownFileViewer`, the Notes pane, the knowledge editor's preview, Ask answers, summaries and active summaries.

- A loft image (`![alt](loft://<id>)`) whose size is in the map is drawn with `width` and `height` attributes equal to the stored size and a `bg-bg-elevated` fill until it loads. Its box has its final aspect ratio before any image bytes arrive; the backend's size is already the displayed size after EXIF orientation.
- The image renderer reads the map whenever the HTML is generated, so a rebuild (a new `source` or `wikiResolution`) keeps every known size.
- For loft ids not yet in the map, `MarkdownPreview` starts the lookup when it renders. Requests already in flight for an id are not repeated.
- When sizes arrive, it sets the attributes and the fill directly on the matching `<img>` elements already in its DOM. A size arrival does not regenerate the HTML, so no `<img>`, find mark or citation mark is replaced by it.
- On a LAN the lookup normally answers before the image bytes, so the box has its size before the picture arrives. Beyond the two bodies below, nothing waits: the Notes pane and the other callers draw at once, as today.
- External images draw exactly as today.

**The Markdown file page.** A `.md` file's page draws its body in one of two places. With the knowledge addon installed and enabled for the drive, the body is knowledge's `Editor` in the file-detail slot. Otherwise it is core's `MarkdownFileViewer`. Both wait for sizes as follows. The wait is one shared function in `lib/loftImageSizes.ts`.

**`MarkdownFileViewer`.**

- When the fetched body contains loft images whose sizes are not in the map, the viewer looks them up before it treats the body as loaded.
- Until every chunk of the lookup has answered or failed, or 800 ms pass, whichever comes first, it keeps showing what it shows while the body is fetched today. On a first mount that is the `text.loading` card. On a file change or a reload, it is the previous body.
- Features that start when the body arrives therefore start when the sized body is drawn, unchanged: the reading position restore, `?highlight=`, find marks, persistent highlights and document capture.
- A body without loft images, or whose loft images' sizes are all in the map, is treated as loaded as soon as it is fetched, as today, with no request.
- A reload of the same file (`externalReloadKey`) keeps today's behaviour while the new body is fetched. Its looked-up sizes are drawn with it.

**knowledge's `Editor`.** The load that runs when it opens a `.md` file, on mount and on a file change, waits as `MarkdownFileViewer` does: at most 800 ms, and only for loft images whose sizes are not in the map. The view mode does not matter. In `edit` and `split` the editor pane is held with the preview, behind the same loading card.

- Meanwhile it keeps showing what it shows while the body is fetched today: its loading card.
- A file change or an unmount during the wait discards the waited body. It is never applied, and the new file's load starts from the beginning.
- A view-mode change never starts or restarts a body load.
- Everything that starts when the body is applied starts when the waited body is applied, unchanged: the content registration the tag chips read, the save handle, document capture, the `highlight` scroll and find marks.
- A plain-text document, the restore reload, the conflict's Reload, and Overwrite (which reads only the etag) load as today, with no wait.

Only these two bodies wait. `MarkdownFileViewer` restores the reading position from the body's height. The `Editor` is what the owner sees as the file page.

**Video hover preview.**

- The preview's `<video>` is mounted as today, at `opacity: 0`, with the thumbnail visible beneath it.
- It becomes opaque in one frame on its first `playing` or `loadeddata` event. The mute button and the seek track appear in that same frame.
- On `error` before that, it unmounts as today, having shown nothing.
- Leaving before then unmounts it.

**Full-screen gallery (`ImageGallery`).**

- **Turning.** Turning to a page changes the current index at once. The counter, the title, the accessible names, the zoom reset, the slideshow timer and the id handed back on close all follow the new index.
- **What is drawn.** The frame keeps drawing the previous face until every picture of the new face has decoded, then draws the new face in one frame. Decoding uses an `Image` with the same URL and `decode()`; a face is one page, or two in a pair. A `half` face reuses the picture already drawn, so it switches in the next frame.
- **Which kind of face.** The kind (single, pair or `half`) is decided as today: from the listing's `image_width` and `image_height`, with an unknown orientation counting as portrait for pairing. For a page that has no listing size, today's `onLoad` correction is fed by the decoded picture's natural size before the face is drawn, so the kind settles before the switch rather than after it. On the 500 ms fallback, a rejected decode, and opening, the kind follows today's `onLoad` path.
- **Turning again.** Turning again while waiting retargets the wait to the newest face. The 500 ms clock restarts.
- **Slow decode.** If the newest face has not decoded 500 ms after its turn, the gallery falls back to today's behaviour. It draws the new face's `<img>` elements with today's spinner over them until their `load` or `error`.
- **Failed decode.** A rejected `decode()` draws the face at once, as a broken image is drawn today.
- **Opening.** The first face after opening has no previous face, and is drawn as today, with today's loading spinners.
- **Pictures.** `<img>` elements and their sizing classes are unchanged.

**Small thumbnails.** The collection queue thumbnails (`CollectionItemsPane`) and the Ask source thumbnails (intelligence `Page.tsx`) have a `bg-bg-elevated` fill in their box until the picture is drawn.

#### SPEC-ADDON-214 — the addon parts

| Addon | File | Change | From |
|---|---|---|---|
| intelligence | `TranscriptSection.tsx` | the cue reveal becomes `group-hover-only/cue:` | 213 |
| intelligence | `SimilarFilesSection.tsx` | `group-hover:scale-105` is removed | 213 |
| intelligence | `IndexStatusWidget.tsx` | the bar fills with `scaleX` | 214 |
| intelligence | `Page.tsx` | the source thumbnails get a fill | 215 |
| cloud-sync | `SyncDriveCard.tsx` | the bar fills with `scaleX` | 214 |
| knowledge | `clipsapp/ClipCard.tsx` | the picture card's press layer | 213 |
| knowledge | `Editor.tsx` | waiting for loft image sizes on a file-open load while the preview is shown | 215 |

The order is the one CLAUDE.md gives: each addon change is merged in its own repository, then the core moves the submodule pointers in this change's PR. `group-hover-only/cue:` needs the core's new variant. Under an older core it generates no CSS, and the cue's actions stay hidden until the bump; addon CI checks class strings only. The behaviour is verified in the core PR, with the pointers bumped. knowledge's `Editor` imports the wait from core's new `lib/loftImageSizes.ts`. The knowledge CI assembles core `develop` at its tip, so the knowledge PR's core-collection job is red until this core PR merges. It is merged first with the owner's consent, as SPEC-ADDON-137's media_import change was; the core PR then bumps the pointer, its CI runs green with it, and the knowledge CI is re-run on its `main` afterwards.

### 2. Failure cases

- **No Pointer Events.** The tracker installs nothing and the page behaves as before this change, with no press look.
- **A press whose `pointerup` never arrives.** Hiding the page removes it (step 4).
- **A component that calls `stopPropagation` on `pointerdown`.** The tracker listens in the capture phase on `document`, so it still sees the press.
- **`batch/get` fails, or answers after 800 ms.** The file page treats the body as loaded at that point and draws unsized images. A late answer still fills the map and sets the attributes on the images already drawn.
- **`batch/get` omits an id** (a locked, trashed or missing file). That image is drawn unsized, as today.
- **`decode()` never settles.** At 500 ms the spinner shows, and `load` or `error` on the `<img>` ends it.
- **The hover preview never fires `playing` or `loadeddata`.** The thumbnail stays, and nothing black is shown.

### 3. States

**Press tracker** (per document).

| From | To | When |
|---|---|---|
| `idle` | `pending` | a primary touch or pen `pointerdown` |
| `pending` | `idle` | a cancel (step 5) |
| `pending` | `shown` | 80 ms pass |
| `pending` | `flash` | a release within 80 ms |
| `flash` | `idle` | 100 ms later |
| `shown` | `idle` | `pointerup`, `pointercancel`, a containing scroll, or the page hidden |
| `pending`, `flash` or `shown` | `pending` | a primary touch or pen `pointerdown`; the old press is removed first |
| `pending`, `flash` or `shown` | `idle` | a non-primary touch or pen `pointerdown` (a second finger) |

Not allowed:

- `idle → shown` directly;
- `idle → flash` directly;
- any state entered on mouse input;
- a second set of marked elements while one is still marked.

**Tree / queue panel.**

| From | To | When |
|---|---|---|
| `closed` | `opening` | the tree setting turns on while mounted, at `md` or wider, outside focus layout and yield |
| `opening` | `open` | 150 ms pass |
| `closed` | `open` | any other change (§1) |
| `open` or `opening` | `closed` | any close |

Not allowed: a frame drawing the panel at a partial transform except during `opening`.

**Markdown file page** (`MarkdownFileViewer`, and the `Editor`'s file-open load while its preview is shown).

| From | To | When |
|---|---|---|
| `fetching` | `sizing` | the body has loft ids whose sizes are not in the map |
| `fetching` | `loaded` | otherwise |
| `sizing` | `loaded` | the answer, its failure, or 800 ms |

A `loaded` body never goes back to `sizing`. A reload starts again from `fetching`. In the `Editor`, a file change or an unmount in `fetching` or `sizing` ends the load without applying its body.

**Gallery.**

| From | To | When |
|---|---|---|
| `showing(face)` | `turning(prev, target)` | a turn |
| `turning(prev, target)` | `turning(prev, newer)` | another turn |
| `turning` | `showing(target)` | `target` decodes or fails |
| `turning` | `spinner(target)` | 500 ms pass; the target face's `<img>` elements are drawn with today's spinner over them |
| `spinner(target)` | `showing(target)` | its `<img>` elements' `load` or `error`, or its decode |
| (opening) | `showing(first)` | as today, through today's loading spinners |
| any | closed | close, with the current index handed back |

**Hover preview.**

| From | To | When |
|---|---|---|
| `idle` | `loading` | mouse enter, then 200 ms |
| `loading` | `visible` | `playing` or `loadeddata` |
| `loading` | `idle` | leave, or `error` |
| `visible` | `idle` | leave, or `error` |

Not allowed: any transition started by a touch.

### 4. Data read and written

- Nothing is stored server-side or in `localStorage`.
- `POST /api/files/batch/get` is an existing endpoint that applies its own drive access rules. It is read by the loft size lookup. Its client wrapper `batchGetFiles` also seeds the file-detail seed cache (`seedFiles`) with the answered files. That cache holds data the server just returned, so seeding it is accepted.
- The in-memory size map (§1) and the press tracker's marked-element list are both per tab.
- DOM attributes: `data-pressed` on elements, `data-input` on `<html>`.

### 5. External services

None.

### 6. Authorization

No change. `batch/get` returns only files the caller can read, so an image from a locked drive gets no size and is drawn as today. Its `/stream` request is refused as today.

### 7. Effect on existing features

- **Desktop hover.** Every `hover:` and `active:` class in core and the checked-out addons changes compiled output. With a mouse, hover is unchanged: the `(hover: hover)` rule is kept as it is. `:active` is unchanged too, because `data-input` is absent after a mouse press.
- **Existing `active:` users.** On touch they get the tracker's behaviour, so a row in a scrolling list no longer stays lit through a scroll. Among them:
  - `SelectionBar`
  - the search palette's `LauncherRow`
  - `SearchEmptyState`
  - the sidebar drag handles
  - intelligence `TranscriptSection`
- **SPEC-CORE-064 I9.** It still holds. `mouse:` is untouched. Neither redefined variant uses a media query to tell mouse from touch: `hover:` keeps Tailwind's own `(hover: hover)`, and `active:` keys on the last input's `pointerType`.
- **Untouched motion.** `useJustifiedFlip`, `openGhost`, view transitions, sheets, the toast's WAAPI travel (SPEC-CORE-182) and the overlay sidebar (below 1200 px) all animate as before. The instant-on rule reaches only `transition-colors` elements and the direct CSS rules listed in §1.
- **Long-press handlers elsewhere.** The tracker never prevents default, so these are untouched:
  - Inbox selection and swipe (SPEC-CORE-180);
  - the player's hold-for-2x;
  - the card context menu.
- **Instant tree changes.** SPEC-CORE-128 I4 and SPEC-CORE-082 I7 forbid partial frames when entering focus layout or yielding. Those changes are instant under §1, with no frame in between.
- **The player layer.** It follows its slot through `ResizeObserver` and its commit effect. Without width or padding transitions, its slot changes size once per toggle instead of over 150 ms. Its follow during width transitions (`PlayerLayer.tsx`, transition events) no longer has anything to follow.
- **The tree closing on a file page with a player.** The panel slides inside the aside's clip, so it never passes over the player layer (`z-15`) or the header (`z-20`). The phone queue overlay's stacking (SPEC-CORE-194 I4) is unchanged.
- **Mini player.** The hairline and the seek fill still advance per frame (SPEC-CORE-200 I4), now as `transform`. The thumb keeps `left` (SPEC-CORE-203).
- **Markdown file page.** A body with unsized loft images is treated as loaded up to one `batch/get` round trip later, at most 800 ms. SPEC-CORE-212's mermaid frame and memory run on the same render as today, once it happens.
- **Fixture parity.** The e2e-layout fixtures that mirror product class strings are updated in the same commit as the product string. These are `sidebar-shell.html`'s content column, its `sidebarShellFixtureParity` test, and any fixture that names a toast or grid class.
- **The knowledge editor and the spreadsheet grid.** They never receive `data-pressed` (§1 step 7).
- **SimilarFiles thumbnails.** They no longer scale on desktop hover (SPEC-ADDON-214).

### 8. Error behavior

Nothing new is shown to the user. `batch/get` failures are not logged beyond today's API client behaviour.

### 9. User-visible behavior

- **Phone and tablet.**
  - About 80 ms after a finger lands on a button, card, row, menu item, tab, tile or link and stays, it takes its hover colours. A quick tap flashes them for 100 ms.
  - Starting a scroll on a row or card lights nothing.
  - Hidden-on-hover controls do not flash on a press.
  - Picture cards darken slightly while pressed.
  - Long-pressing a video card opens the menu without playing anything behind it.
- **Desktop.**
  - Hover is unchanged, except that SimilarFiles thumbnails no longer scale.
  - Pressing a picture card with the mouse darkens it slightly.
  - Opening the sidebar or tree lays the list out once at its new width while the panel slides in.
  - Closing the tree is instant; an inline sidebar that had made way for the tree slides back in.
  - Closing the sidebar widens the list at once while the panel slides away over it.
- **Phone.** Opening and closing the folder tree or the queue pane is instant, where today the pane grows over 150 ms.
- **Everyone.**
  - A Markdown file page with pictures keeps its text in place while the pictures load. The first visit to such a note can show its loading card up to one metadata round trip longer, never more than 800 ms.
  - In the Notes pane, Ask answers and summaries, a loft image's box takes its size when the lookup answers, normally before its picture arrives. They draw at once, as today.
  - A video card's hover preview no longer shows a black frame first.
  - Turning gallery pages shows no empty frame or spinner for pages that decode within 500 ms.
  - The six progress bars listed in §1 fill with a straight right edge.
- **Reduced motion.** As today, every slide and fade is instant. The press look is a colour change and is shown under reduced motion too.

### 10. Non-functional

- **No layout on press.** The tracker writes only attributes, and no rule keyed on `data-pressed` or `data-input` changes a layout property.
- **Tracker cost.** Per press, the tracker marks one ancestor chain. It never reads layout (`getBoundingClientRect`, computed style).
- **No layout animation.** During the sidebar and tree slides and the listed bar transitions, no transition or per-frame write targets `width`, `height`, `padding`, `top` or `left`. The one exception is the mini seek thumb's `left`.
- **Markdown wait.** At most 800 ms, and none for revisits or for bodies without loft images.

**How the panel toggles are measured (I6).** Measure in Playwright's Chromium:

1. Load a 300-file grid at 1440 × 900, and at 390 × 844 for the tree, with 4× CPU throttling over CDP.
2. Trigger the toggle.
3. Sample on every animation frame for 400 ms: the listing's width, its column count, and the running transitions on the content column and the aside (`getAnimations()`).

Run it with the inline sidebar closed and with it open. Opening the tree switches the sidebar to overlay.

**Checked by the owner on an iPhone, an iPad and the iOS app at R-5** (`agent_cannot_verify`):

- the press appears without a perceptible delay;
- scrolling lists lights nothing;
- the long press opens only the menu;
- the tree slides.

The acceptance tests drive the tracker with synthetic `PointerEvent`s whose `pointerType` is `"touch"`. They need no touch emulation, so they run in e2e-components on Linux CI.

## Touch points

**Press tracker and variants**

- `frontend/src/app/globals.css`: the `hover`, `active` and `hover-only` variants; the direct `:hover` rules; `-webkit-tap-highlight-color`; the instant-on rule; the picture-card layer's fade
- `frontend/src/lib/pressTracker.ts` (new)
- `frontend/src/components/PressTracker.tsx` (new)
- `frontend/src/app/layout.tsx`
- `frontend/src/components/office/excelAdapter.ts`: `data-press-ignore` on the grid
- A repository check for reveal utilities, a new test under `frontend/src/`
- `frontend/src/__tests__/row-action-reveal.test.ts`: counts the same sites in their new form
- `frontend/src/components/__tests__/FileListRowActions.test.tsx`
- `frontend/src/components/__tests__/VideoPreview.test.tsx`
- `frontend/e2e-layout/fixtures/inbox-rows.html` and `frontend/e2e-layout/fixtures/list-row-furniture.html`, with their parity tests
- `addons/intelligence/frontend/TranscriptSection.test.tsx`

**Picture cards and the video preview**

- `frontend/src/components/FileCard.tsx`
- `frontend/src/components/videoapp/VideoCard.tsx`
- `frontend/src/components/readingapp/ReadingCard.tsx`
- `frontend/src/components/JustifiedFileCell.tsx`
- `frontend/src/components/VideoPreview.tsx`
- `frontend/src/hooks/useContextMenu.ts` (read only)

**Hover-only reveal sites**

- `frontend/src/components/MatchOverlay.tsx`
- `frontend/src/components/rowFurniture.ts`
- `frontend/src/components/sidebar/ItemDragHandle.tsx`
- `frontend/src/components/sidebar/SectionDragHandle.tsx`
- `frontend/src/components/inbox/InboxRow.tsx`
- `frontend/src/components/FileDetail/SubtitlesSection.tsx`
- `frontend/src/components/trash/TrashFileList.tsx`
- `frontend/src/components/trash/TrashFileGrid.tsx`
- `frontend/src/components/missing/MissingFileList.tsx`
- `frontend/src/components/missing/MissingFileGrid.tsx`
- `frontend/src/components/epub/EpubPositionBar.tsx`
- `frontend/src/components/player/layer/PlayerLayer.tsx`
- `frontend/src/components/PropertiesPanel.tsx`

**Panels**

- `frontend/src/components/AppShell.tsx`
- `frontend/src/components/Sidebar.tsx` (read only)
- `frontend/src/components/SidebarProvider.tsx` (read only)
- `frontend/src/hooks/useTreeVisible.ts` (read only)
- `frontend/src/components/TreeToggle.tsx` (read only)
- `frontend/src/components/folder/TwoPaneLayout.tsx`
- `frontend/src/lib/cardGrid.ts` (read only)

**Bars and `transition-all`**

- `frontend/src/app/admin/page.tsx`
- `frontend/src/components/UploadProgress.tsx`
- `frontend/src/app/admin/markdown-images/MarkdownImagesPresenter.tsx`
- `frontend/src/components/player/layer/PlayerLayer.tsx`
- `frontend/src/components/ToastProvider.tsx`
- `frontend/src/components/BatchRenameDialog.tsx`

**Pictures**

- `frontend/src/components/MarkdownPreview.tsx`
- `frontend/src/components/MarkdownFileViewer.tsx`
- `frontend/src/lib/loftImageSizes.ts` (new)
- `frontend/src/lib/api.ts` (read only, `batchGetFiles`)
- `backend/app/routers/files.py` (read only, `POST /api/files/batch/get`)
- `frontend/src/lib/textScrollProgress.ts` (read only)
- `frontend/src/components/ImageGallery.tsx`
- `frontend/src/components/CollectionItemsPane.tsx`

**Addons (SPEC-ADDON-214)**

- `addons/intelligence/frontend/TranscriptSection.tsx`
- `addons/intelligence/frontend/SimilarFilesSection.tsx`
- `addons/intelligence/frontend/IndexStatusWidget.tsx`
- `addons/intelligence/frontend/Page.tsx`
- `addons/cloud-sync/frontend/SyncDriveCard.tsx`
- `addons/knowledge/frontend/clipsapp/ClipCard.tsx`
- `addons/knowledge/frontend/Editor.tsx`
- Submodule pointers: `addons/intelligence`, `addons/cloud-sync`, `addons/knowledge`

**Fixtures and docs**

- `frontend/e2e-layout/` fixtures that mirror the changed class strings, with their parity tests
- `DESIGN.md` §7: the press look, the hover-only reveal rule and the panel-slide rule
- `.claude/rules/design-decisions.md` (read only)

No protected path is edited.

## Invariants

I1. With the tracker driven by touch `PointerEvent`s in a real browser, an element with a `hover:` background, pressed and held still for 80 ms, has its hover background. A touch on it followed within 80 ms by a move of more than 10 px, a `pointercancel`, or a `scroll` of a scroller containing it, gives it its hover background in no frame of that touch. A scroll of an unrelated scroller does not remove a shown press.

I2. A touch released within 80 ms without a cancel shows the hover background from the release for 100 ms (±1 frame), and the element's `click` handler runs exactly once. After `pointerup`, `pointercancel`, a containing scroll, `pagehide`, a hidden page or a new touch, no element carries `data-pressed`, except during that 100 ms flash or after a new touch's own 80 ms. The removal reaches elements that left the document. A press whose target is inside a `contenteditable` element, `.cm-editor` or `[data-press-ignore]` sets `data-pressed` on no element.

I3. No `group-hover`, `group-hover/<name>` or `peer-hover` utility that sets `opacity`, `visibility`, `display`, `height` or `transform`, and no `hover:line-clamp-none`, appears in `frontend/src/` or the checked-out addon frontends (a repository check). In a real browser, pressing each site in the reveal table changes none of those computed values. A `group-hover` colour utility does take effect on a press.

I4. A mouse `pointerdown` never sets `data-pressed`, and it removes `data-input` from `<html>`. With a mouse at `(hover: hover)`, every `hover:` and `active:` utility, and every direct `:hover` rule, applies under the same conditions as before this change. After a touch, no `active:` utility applies through CSS `:active`.

I5. While a picture card is pressed by touch or by a mouse button, a layer of black at 10 % opacity covers exactly its picture box. The layer is above the `<img>`, stand-in or icon, and below every other child of the picture box: the hover preview's video, mute and seek, the badges, the bar and tick, the heart, the selection check, the format badge, the unread dot and the name band. The card's size, position and `box-shadow` are unchanged from the unpressed frame. Once the press look is removed (at `pointerup` for a held press and a mouse press, at the end of the 100 ms flash for a quick tap), the layer reaches opacity 0 within 150 ms (±1 frame).

I6. Measured as §10 states, at 1440 px and at 390 px:
- toggling the inline sidebar, or the tree, runs no `width` or `padding` transition on the content column or the aside;
- with the sidebar closed, the listing's width changes exactly once per toggle, and its column count takes no value other than its starting and final values;
- with the sidebar open, the listing's width settles within 2 frames of a tree toggle and then holds;
- opening the tree by its button at 1440 px animates the panel's `transform` over 150 ms;
- every other change listed in §1, and every change at 390 px, draws no frame with the panel at a partial transform.

I7. In each bar listed under "Progress bars" (§1), the fill's `width` equals its track's width and its `transform` is `scaleX` of the current fraction. No transition in those bars, the trash and missing grid cells, the toast or the batch-rename buttons targets `all`, `width`, `height`, `box-shadow` or `padding`.

I8. On the Markdown file page with `batch/get` responses delayed by 300 ms and image responses delayed by 2 s:
- a body with loft images whose sizes are known draws each such `<img>` with `width` and `height` equal to the file's `image_width` and `image_height` in its first drawn frame;
- the text after each such image does not move when it loads;
- the reading position restore lands where it does for the same file when its image sizes and bytes are already cached;
- after `wikiResolution` arrives, each such `<img>` still has its `width` and `height`;
- a size arriving after the body was drawn sets the attributes on the existing `<img>` without replacing it.

A body without loft images, or with all of their sizes in memory, sends no `batch/get` and is drawn in the frame its fetch resolves. With `batch/get` unanswered, the body is drawn by 800 ms after its fetch resolved, with unsized images.

For knowledge's `Editor` in the file-detail slot, measured the same way in the running app with the knowledge addon enabled, opening a `.md` file on mount or by a file change from another note in any view mode:
- the first two bullets above hold for its preview, in `preview` and in `split`;
- with all sizes in memory, or no loft images, the body is drawn in the frame its fetch resolves and no `batch/get` precedes it; with `batch/get` unanswered, it is drawn by 800 ms after its fetch resolved;
- a file change during the wait never draws the previous file's body;
- a plain-text document is drawn in the frame its fetch resolves, whatever `batch/get` does;
- a view-mode change after loading sends no body request and leaves the buffer unchanged.

I9. While a video card's hover preview has fired neither `playing` nor `loadeddata`, its `<video>` has computed `opacity: 0` and the thumbnail is visible. A touch press, including a 500 ms long press and the compatibility mouse events it causes, mounts no `<video>`.

I10. In the gallery, turning to a face whose pictures decode within 500 ms draws no spinner and no frame without a picture. The counter shows the new page in the frame after the turn.

## Checked, no action

- **Revisions of earlier invariants.** None found. The related-specs list and a grep of every spec's invariants for transitions, slides, long-press, preview, progress, `:active` and `hover:` show no invariant this change breaks. In particular:
  - SPEC-CORE-064 I9 still holds (§7).
  - SPEC-CORE-141 I8 and SPEC-CORE-152 I1 are untouched, because card progress keeps `width`.
  - SPEC-CORE-050 I6 (reading position) holds, because the wait happens before the body counts as loaded.
  - SPEC-CORE-194 I4 holds, because the closing panel stays inside its aside.
  - SPEC-CORE-200 I4 holds, because the hairline still advances per frame.
- **The player layer following scroll from JS (audit F31).** Its own spec after a device measurement (Scope).
- **The knowledge graph's zoom restyling every node (F36), seek scrub re-rendering per move (F37), and the blur under the video controls (F38).** Each needs a recording to show a dropped frame; none is shown yet.
- **The hover preview's seek track animating `height` (F39), and its drag re-rendering per `mousemove` (F44).** One 3 px absolutely positioned bar; the cost is not measurable.
- **Sidebar drag handles invisible on touch (F28).** Reordering stays a mouse feature, and showing the handles on tablets changes the sidebar's look.
- **CSS `:active` alone, or `active:` classes added per component.** Measured: `:active` with React's root listener lights a row for the whole of a scroll. Per-component classes would leave about 150 files unanswered.
- **Redefining `group-hover` itself as hover-only.** A custom `group-hover` variant drops named groups (`group-hover/<name>:` compiles to nothing in Tailwind 4.2.2), so reveals get their own variant instead.
- **A darker press step than the hover colour.** The owner chose the hover colours.
- **Scale on press** (apple-design §1). Forbidden by DESIGN.md §5 and §9.
- **Animating the content column's edge with `transform`, alongside the sidebar.** The owner chose to snap the content.
- **SPEC-CORE-020 I7 (as revised by SPEC-CORE-204), "a `.md` keeps the Markdown editor, Split, … toolbar and rename exactly as before".** It pins the features, not the time to first draw. The editor's first open of a note with unknown image sizes is held up to 800 ms longer; every feature is unchanged once it is drawn.
- **The tag chips' standalone window.** Until the body is applied, the chips are in standalone mode, as they are today while the body is fetched. The wait lengthens that window by at most 800 ms. A chip edit in it writes the file, and the editor's next save then meets the conflict flow, as a chip edit during today's fetch does.
- **Making the Notes pane, Ask answers and summaries wait for sizes.** They look sizes up and set them on their images without waiting. Only the two file-page bodies wait.
- **Invariants for the tap-highlight colour and the small thumbnail fills.** Each is one static class or declaration that its acceptance test checks; neither has behaviour that a later change could break quietly.
- **Sliding the tree on phones.** The page behind the full-width pane is hidden while it is open, so a slide would show 150 ms of empty screen.
- **Sliding the tree out on close, and timing the inline sidebar's return to the aside's width change.** Both need the overlay switch in `SidebarProvider` moved out of its passive effect. That switch is pinned by SPEC-CORE-082 I7, SPEC-CORE-128 I2/I4 and SPEC-CORE-190 I17 through yield and focus layout. Closing is instant, and the one-frame gap between the aside's width and the sidebar's padding, which exists today, is left.
- **Width and height attributes on gallery pages.** `max-h-full` with a per-face `maxWidth` would then clamp each axis on its own and change the box's ratio. Decoding before switching already removes the empty frame.
