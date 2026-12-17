# On a phone, the file menu opens over the page and a focused field stays above the keyboard

SPEC-ID: SPEC-CORE-216
SPEC-ID: SPEC-CORE-217
SPEC-ID: SPEC-CORE-218
SPEC-ID: SPEC-ADDON-215

Approval: sha256:c664a6dbbeec12aca7bcc1de837c5e28d9185bed7089bccf0958598bfff15845 Yuichi Senga 2026-12-17

## Summary

Three defects of the file page's inspector sheet on a phone (narrower than 768px), reported
by the owner, and the same defect in one addon menu.

- **SPEC-CORE-216 — the file menu.** The `⋮` file menu is drawn inside the sheet's
  scroller, so the sheet cuts it off and the viewer has to scroll the sheet to reach its
  rows (at `half` on a 402x714 page, 3 of 9 rows are visible). On a phone it becomes a
  menu at the bottom of the screen, drawn over the page, with every row reachable without
  moving the sheet.
- **SPEC-CORE-217 — Edit from the resting strip.** The title and description editor lives
  in the raised sheet, so choosing **Edit** from the resting strip's `⋮` shows nothing
  today. It now raises the sheet to `half` with the editor in it.
- **SPEC-CORE-218 — the keyboard.** Focusing a field in the raised sheet moves or shrinks
  the sheet so that the field ends up behind the keyboard. The sheet keeps its size and
  position relative to the page, and iOS scrolls the field into view.
- **SPEC-ADDON-215 — the AI menu.** The intelligence addon's **AI** button sits in the same
  row and its menu is cut off the same way. It takes the same form as the file menu.

### What was measured

Real `MobileInspectorSheet`, `FileMetaBlock` and `useSheetHalfSnap`, Mobile Safari, iPhone 17
simulator, iOS 26.5 and 27.2 (the same numbers on both). Rectangles are
`getBoundingClientRect()`; with the keyboard up their origin is the top of what is on
screen, so a field is visible when it lies within 0 to `visualViewport.height` (377px
there). `visualViewport.offsetTop` must not be added.

| State | Field | Today | With both causes removed |
|---|---|---|---|
| `half`, snap 0.5 (no player) | title | 429–472, hidden | 166–209, visible |
| `half` under a 220px player | title | visible | visible |
| `half` under a 220px player | last in the scroller | 790–840, hidden | 304–354, visible |
| `full` | title | visible | visible |
| `full` | last in the scroller | 641–691, hidden | 304–354, visible |
| `half` under a 282px player, editing | title, description, Save | not measured | 167–210, 222–310, 329–373, all visible |

Pressing `⋮` while a field of the sheet has focus closes the keyboard before the menu is
drawn (both versions), so the menu is never behind it.

Two causes, each enough on its own: vaul rewrites the drawer's `height` and `bottom` on
every `visualViewport` resize while a field is focused, and `useViewportHeight` reads
`window.innerHeight`, which iOS reports smaller (422 for a 714 page) once it has scrolled
the page for the keyboard.

## Required items

### 1. Normal flow

SPEC-CORE-216, on a file page narrower than 768px:

1. The viewer presses `⋮`, on the resting strip or in the raised sheet.
2. The menu appears at once (no animation) as a panel 8px from each side, in the look the
   toolbar menus already have on a phone: `bg-bg-primary`, 4px of padding above and below
   the rows, `rounded-2xl`, a border and `shadow-lg`. Its bottom edge is 16px above the
   resting strip, or 16px above the bottom safe area when the sheet is raised.
3. A `bg-black/30` dim fades in behind it over 150ms, over the page, the header and the
   raised sheet, at every width below 768px. The resting strip and a phone mini player are
   not dimmed, as with the toolbar menus. The panel is drawn over all of them. The sheet
   does not move and its scroll position does not change.
4. The panel is at most 60vh tall and scrolls inside itself when its rows need more.
5. The rows, their order, the divider and the addon rows are those of today's menu.
6. Choosing a row does what it does today. A press outside the panel closes the menu, and
   the click it produces is swallowed, as today.

SPEC-CORE-217, narrower than 768px, sheet at rest:

1. The viewer presses the strip's `⋮` and chooses **Edit**.
2. The menu closes and the sheet rises to `half`, on the Info tab, with the title and
   description fields at its top, filled as today. No field takes focus by itself.
3. Save and Cancel do what they do today and leave the sheet where it is.

From a raised sheet, Edit behaves as today: the sheet stays at `half` or `full`.

SPEC-CORE-218, narrower than 768px, sheet at `half` or `full`:

1. The viewer presses a text field in the sheet. The keyboard opens.
2. The drawer's height and its offset from the page do not change. The browser scrolls so
   that the field is above the keyboard.
3. The viewer types, the keyboard changes height (a Japanese candidate row, another input
   method), or focus moves to another field of the sheet: the field in use stays above the
   keyboard.
4. The keyboard closes. The sheet is where it was before step 1.

SPEC-ADDON-215: as SPEC-CORE-216, for the **AI** button's menu and its own rows.

### 2. Failure cases

- A row's request fails: the error message shows beside the trigger, or as a toast, as
  today. The message picks its own direction from the room it has, because below 768px the
  menu no longer has one to share: above the trigger on the resting strip, and wholly on
  screen in the raised sheet.
- The file's data is refetching: the strip's `⋮` is inert, as today, so Edit cannot be
  chosen; the sheet does not rise.
- The browser shrinks the page for the keyboard instead of scrolling it (Android Chrome,
  from `interactiveWidget: "resizes-content"`): `window.innerHeight` and the page shrink
  together and the sheet keeps following them, as today.
- `visualViewport` is missing: as today, only `resize` and `orientationchange` are heard.

Platforms: the promise is for iOS WebKit (Safari, the home-screen app and the iOS app's web
view). R-5 checks Safari and the iOS app in the simulator. Android Chrome is not promised
anything new and has not been measured; I9 keeps its resize path.

### 3. States

- Menu: closed → open (press on `⋮`) → closed (row, press outside, Escape, the addon's
  `onRequestClose`). While an addon's dialog is open the menu stays mounted behind it, as
  today. It also closes when the row it belongs to is drawn anew: crossing 768px, the sheet
  leaving or entering `peek`, another file. Nothing a viewer can touch moves the sheet
  while the menu is open, because the first press outside closes it.
- Sheet: `peek` → `half` gains one cause, Edit from the strip. No other transition changes.
- Editing: lowering the sheet while editing keeps the typed text, as today; Edit from the
  strip then raises the sheet onto the same text.

### 4. Data read and written

None. No stored key, request or cache changes.

### 5. External services

None.

### 6. Authorization

Unchanged. No endpoint is touched.

### 7. Effect on existing features

- At 768px and wider the file menu and the AI menu are drawn as today, anchored to their
  button, including in the inspector stacked under a player.
- The other fields in the sheet (tags, comments, Ask, in-file find, transcript correction)
  get SPEC-CORE-218 too: the sheet is one component.
- A field on the page itself, focused while the sheet is raised, no longer lifts the sheet.
  That is the known issue "A focused field on a file page lifts the raised sheet above the
  keyboard"; its entry is removed if R-5 confirms it.
- The iOS app's native mini player hides while a menu or a dismiss scrim is in the
  document (`shellOverlayIsOpen`). It looks at the whole document, so a menu drawn at the
  end of the body still counts.
- Pulling the sheet down works as today, also with the keyboard up. Releasing the handle
  compares the sheet's top with the place of `half`, which reads `window.innerHeight`; that
  comparison takes the page's scroll for the keyboard into account, so that the same drag
  lowers the sheet with the keyboard up and down.
- Escape is not changed and nothing new is promised for it.
- `addons/intelligence` needs the core commit that exports the shared menu form, so core
  merges first, then the addon, then the pointer bump.

### 8. Error behavior

No new message and no new log line.

### 9. User-visible behavior

- The phone file menu and AI menu: position, width and dim as in §1. Same rows, labels and
  icons; no heading is added.
- Edit from the resting strip raises the sheet.
- A focused field stays visible.
- The user guide's *On a phone* section needs no new sentence: nothing here has to be
  learnt to be used.

### 10. Non-functional

- No new dependency. The vaul patch is not changed.
- The menu starts no animation of its own (SPEC-CORE-183's rule for menus).

## Touch points

Core:

- `frontend/src/components/FileActions.tsx`: below 768px the menu and its scrim are drawn in
  `document.body` in the sheet form; the error message measures its own direction. The
  component keeps the 768px decision (`useIsMobile`), Escape, focus and the rows.
- `frontend/src/components/PhoneMenuSheet.tsx` (new): the sheet form shared by the file menu
  and the AI menu. It takes `onDismiss`, `disabled` (an addon dialog is open), an optional
  label and the rows, and owns the portal, the dim (`z-30`), the press outside and the panel
  (`z-40`, `role="menu"`). `useMenuSurface` is not reused: its sheet form ends at 640px, and
  the inspector sheet exists up to 768px.
- `frontend/src/components/FileDetail/FileDetailContainer.tsx`: the strip's Edit also raises
  the sheet.
- `frontend/src/components/MobileInspectorSheet.tsx`: vaul's input repositioning is off; the
  handle's release comparison of §7.
- `frontend/src/hooks/useViewportHeight.ts`: returns the larger of `window.innerHeight` and
  `document.documentElement.clientHeight`. The two are equal, or `innerHeight` is the larger
  (a collapsed URL bar), except while iOS has scrolled the page for the keyboard.
  `frontend/src/components/FileDetail/hooks/useSheetHalfSnap.ts` reads it and, with the
  height steady, does not derive `half` again when the keyboard opens.
- `DESIGN.md`: §Context Menus / Dropdowns ("Inside the mobile Bottom Sheet, a popup is
  anchored, never `fixed`") gains the case of a menu drawn in the body; the Bottom Sheet
  section's reason "lifts itself over the keyboard for any focused field" is dropped.
- `docs/ADDON-DEVELOPMENT.md`: *Contributing to the file actions menu* says the menu is
  drawn outside the sheet on a phone; the shared form is documented for addons.
- `docs/developer-guide/known-issues.md`: the entry named in §7.
- `docs/specs/INDEX.md`

Tests that pin today's form, and what they assert afterwards:

- `frontend/src/components/__tests__/fileActionsMenuFixtureParity.test.tsx`,
  `frontend/e2e-layout/fixtures/file-actions-menu.html`,
  `frontend/e2e-layout/file-actions-menu.spec.ts`: the anchored form keeps every assertion
  at 768px and wider; its cases on the resting strip measure the sheet form instead
  (inside the screen, above the strip, every row reachable).
- `frontend/src/__tests__/anchoredDropdowns.test.ts`: unchanged. `FileActions.tsx` still
  measures; the new file has no direction and is not in that population.
- `frontend/src/__tests__/popup-dismissal.test.ts`: one entry more, `PhoneMenuSheet.tsx`,
  dismissed in itself. `FileActions.tsx` keeps its entry.
- Unchanged and still passing, every assertion kept:
  `frontend/src/components/__tests__/FileActions.test.tsx`,
  `frontend/src/components/__tests__/MobileInspectorSheet.test.tsx`,
  `frontend/src/components/__tests__/mobileInspectorSheetFixtureParity.test.tsx`,
  `frontend/src/components/FileDetail/__tests__/MediaShell.test.tsx`. They run at jsdom's
  1024px width, or drive `innerHeight` with a `clientHeight` of 0. New cases are added
  beside them.
- `frontend/e2e-components/phone-sheet-menu.spec.ts` (new), with the real components.

`addons/intelligence` (its own repository and pull request, then a pointer bump):

- `addons/intelligence/frontend/FileAIActionsButton.tsx` and its test. The test's "absolute,
  never `fixed`" assertion stays for 768px and wider, and the phone form gets its own.

No protected path is edited.

## Invariants

I1. Below 768px, with the sheet at `peek`, `half` or `full`, every row of the open file menu can be brought fully inside the screen without changing the inspector scroller's `scrollTop` or the sheet's position, and the row's centre hit-tests to that row.
I2. Below 768px, at 640–767px as well as under 640px, opening or closing the file menu changes neither the inspector scroller's `scrollHeight` nor its `scrollTop`.
I3. Below 768px, a press outside the open file menu closes it and the click it produces reaches nothing: a press on the strip's name does not raise the sheet, a press on a link or button of the page or the sheet does not activate it, and a press on the phone mini player does not navigate.
I4. At 768px and wider the file menu is a descendant of its trigger's wrapper, anchored on the side `useAnchoredDirection` chooses, with the classes it has today and no dim.
I5. While a dialog opened from an addon's row in the file menu is open, the row stays mounted and neither a press in the dialog nor Escape closes the menu; `onRequestClose` closes it and returns focus to `⋮`.
I6. Below 768px, choosing Edit from the resting strip's menu leaves the sheet at `half` with the title field on screen holding the file's title, for every file kind whose strip has Edit; choosing any other row from the strip leaves the sheet at `peek`.
I7. Choosing Edit in a raised sheet leaves its state (`half` or `full`) unchanged, and text typed in the editor survives lowering the sheet and choosing Edit again.
I8. With the sheet raised and a field inside it focused, with and without a player on the page, a `visualViewport` resize that leaves the page's own height unchanged (`document.documentElement.clientHeight`) changes none of the drawer's height, `bottom` and transform, also when `window.innerHeight` reads smaller at that moment, and neither does the resize that follows when the keyboard closes.
I9. When the page's own height changes (rotation, a collapsing URL bar, Android's keyboard), the drawer's height becomes 0.9 of the new height and the sheet's top returns to its state's place, as today.
I10. On iOS, after a field of the raised sheet takes focus and the keyboard is up, the field's rectangle lies within 0 and `visualViewport.height`, for the title, the description and the last field of the scroller, at `half` and at `full`, and still does after focus moves between them; while the title has focus on an iPhone 17 size screen, Save does too. (Checked in the simulator by R-5; Chromium has no on-screen keyboard.)
I11. Below 768px, with the sheet at `half` or `full`, I1, I2 and I3 hold for the AI menu (it is not on the resting strip), and at 768px and wider it is drawn as today; a row whose job is running stays disabled in both forms. (SPEC-ADDON-215)
I12. Below 768px, after a rename, move or trash from the file menu fails with the error message, the message's rectangle lies wholly inside the screen, from the resting strip and from the raised sheet.
I13. With the sheet raised, a slow release of the handle after the same drag distance lowers the sheet to `peek` or returns it alike, whether or not iOS has scrolled the page for the keyboard.

## Checked, no action

- **SPEC-CORE-095 I7** ("pressing the strip's like, favourite or `⋮` … leaves the sheet at
  `peek`") still holds: pressing `⋮` leaves the sheet at `peek`. Choosing Edit is a second
  press on another control.
- **The tag field's suggestion list** stays anchored to its input inside the sheet. It is
  used with the keyboard open, where a panel at the bottom of the screen would be behind
  the keyboard.
- **The regenerate-with menu** already passes `portalOnPhone`. Between 640 and 767px it is
  still anchored inside the sheet; it has two or three rows and has not been reported.
- **The listing's context menu** (long press on a card) is already drawn over the page at
  the finger. It is not changed to the sheet form.
- **Raising to `full` for editing.** Not needed: at `half` the title, the description and
  Save are all above the keyboard once the sheet stops moving, also under a player (see the
  table).
- **The player's own gestures and drags outside an open menu.** A tap on a playing video
  closes the menu and may also show the player's controls, a press that becomes a drag
  scrolls what is under it, and a press inside a provider's iframe does not close the menu.
  All three are how every menu of the app behaves today (`DismissScrim` swallows the click,
  not the press).
- **The player changing size while a field has focus** (a video's metadata arriving during
  typing) derives `half` again from a page iOS has scrolled. Lowering and raising the sheet
  puts it right. It needs a load to finish in the seconds of typing.
- **Between the core merge and the pointer bump** the AI menu keeps its old form beside the
  new file menu. The bump follows at once.
- **Focusing the title on Edit.** iOS opens no keyboard for a focus that does not happen in
  the press itself, so it would behave differently per browser.
- **Tab order of a menu drawn in the body.** Tab from `⋮` does not enter the menu on a
  phone-width window, as for the other menus drawn that way.
