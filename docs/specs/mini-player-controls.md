# The mini player's box: one layout, chosen by the pointer

SPEC-ID: SPEC-CORE-203
SPEC-ID: SPEC-IOS-004

Approval:

## Summary

The mini player has three boxes today: the browser's 320x180 box at 768px and wider
(SPEC-CORE-198), the browser's 192x108 phone box below 768px (SPEC-CORE-200), and the iOS
app's native box (SPEC-CORE-202, SPEC-IOS-003). The 320x180 box draws the player's own
compact controls (a centre play button, full screen, the remaining time) under Close and
Restore buttons shown on hover. The other two draw Close and play / pause at the top left, a
progress line, and restore on a tap anywhere else. This change gives all three one layout:

- a press on the box outside its controls restores the file's page;
- play / pause at the top left, Close at the top right, each a 44x44 target around a 32px
  circle;
- nothing of the player's own controls is drawn in the box: no full screen, no Restore
  button, no centre play button, no time.

How it is drawn depends on the primary pointer, not on the width (the width still picks the
box's size, as today):

- **Touch** (`(pointer: coarse)`, or no answer): the buttons are always shown, and a 3px
  progress line runs along the picture's bottom edge, for display only.
- **Mouse** (`(pointer: fine)`): the buttons are shown while the pointer is over the box or
  focus is inside it; the progress line is a seek bar that a click or drag moves; below the
  picture a strip shows the file's title, as YouTube's mini player does.

While the box is shown, Space toggles play and ← / → seek 10 seconds back / forward, from
any page, on either pointer, unless focus is in an editing element or a dialog, sheet or
menu is open.

- SPEC-CORE-203: the browser's two boxes, the web box in the iOS app, and the keys.
- SPEC-IOS-004: the iOS app's native box takes the touch layout (play / pause moves to the
  top left, Close to the top right).

It is for the owner, on an iPhone, an iPad and a desktop browser.

Agreed design: none yet; see `## Checked, no action`, Design.

Decisions the owner made on 2026-12-01:

- A press on the box restores; the full-screen button, the Restore button, the centre play
  button, the remaining time and every other control of the player are removed from the box.
- Close moves to the top right with a larger target (its circle may stay as it is); play /
  pause sits at the top left.
- The touch / mouse split is the primary pointer (rejected: the width, under which an iPad
  in landscape would hide its buttons behind a hover it cannot do).
- Mouse: the buttons are shown on hover or focus; the title strip is below the picture; the
  seek bar can be clicked and dragged.
- Touch: the buttons are always shown; the progress line stays, for display only.
- All three boxes take the layout, the iOS native box included.
- Space and ← / → act on the box from the whole page, taking those keys from the page's own
  scrolling and contexts while the box is shown (rejected: only while focus is inside the
  box, which a press on the box can no longer give; and a per-context exception table).

## Required items

### 1. Normal flow

1. A session becomes Detached as today (SPEC-CORE-198, 200, 201, 202). The box's size is
   chosen as today: 192x108 below 768px of width, 320x180 at or above.
2. The pointer mode is read from `usePointerMode` (`coarse` wins; `unknown` is taken as
   touch). It is re-read when the media query changes, and the box follows without
   remounting the player.
3. The player in the box draws none of its own controls, in both sizes, as the phone box
   does today: `MediaControls`, the centre play button, the time, full screen and the
   browser's native controls are not drawn, the YouTube UI mode included. Captions are not
   drawn (as in the phone box).
4. Over the picture, the frame draws:
   - a restore target covering the whole picture (and, on a mouse, the title strip), below
     the buttons and the seek bar; a press on it navigates to `store.getRestoreHref()` as
     today's Restore does;
   - play / pause at the top left, Close at the top right: a 44x44 target, a 32px
     `bg-black/70` circle centred in it, the lucide icons used today (`Play` / `Pause`,
     `X`), accessible names `play` / `pause` and `miniPlayerClose`;
   - on touch, a 3px line along the picture's bottom edge, `bg-white/25` track and
     `bg-accent` fill at `currentTime / duration`, ignoring the pointer (a tap on it
     restores);
   - on a mouse, the same line as a seek bar: a 12px hit area along the picture's bottom
     edge whose drawn track is 3px and grows to 5px while hovered or dragged; a press sets
     the time to the pressed fraction of the duration, a drag follows the pointer and seeks
     on release; a press on it does not restore. Before the duration is known (not finite
     or not above 0) it is drawn empty and a press on it restores.
5. On a mouse, a strip below the picture, inside the box's rounded frame, shows the file's
   title (`file.title || file.filename`, the same string as the media session's title), one
   line, truncated with an ellipsis, `text-sm`, on the box's surface colour. The box grows
   by the strip's height (36px): 320x216 at or above 768px, 192x144 below. The strip is part
   of the restore target.
6. On a mouse, the buttons are shown while the pointer is over the box or focus is inside
   it, and hidden otherwise; the seek bar and the title are always shown. On touch, the
   buttons and the line are always shown.
7. The upload drawer, toasts and notices keep their distance from the box's full height,
   title strip included (`setMiniPlayerShown(shown, height)` reports it).
8. While the session is Detached and the box is shown (not under a raised sheet, not in
   Picture-in-Picture), the page's keydown handling gives three keys to the box: Space
   toggles play, ← seeks to `currentTime − 10`, → to `currentTime + 10` (clamped as the
   player's own seek does). They are consumed (`preventDefault`), so the page does not
   scroll and no page context receives them. They do not act, and are not consumed, while
   focus is in an input, a textarea, a select or a content-editable element; with Ctrl,
   Meta, Alt or Shift held; while an `aria-modal` dialog or sheet, a header menu or the
   shortcut sheet is open. A held key repeats as the player's own does.
9. Other player keys (↑ / ↓, `m`, `f`, `p`) do not act on the box wherever focus is. `i`
   keeps its behaviour (SPEC-CORE-201).
10. The shortcut sheet's "Mini player" section lists, while the session is Detached, Space
    as play / pause and ← / → as 10-second seeks, beside `I`.
11. In the iOS app (version-5 shell), a native shell video's box is drawn by the app
    (SPEC-IOS-004) with play / pause at the top left and Close at the top right, its
    progress line as today; the page's keys of step 8 act on that video through its
    controller when a hardware keyboard is attached. A web player in the shell uses the web
    box of steps 3 to 6.

### 2. Failure cases

- The controller throws between two backends: the line and the seek bar draw empty for that
  frame (as the phone box's line does today); a key or a seek-bar press is a no-op.
- A seek-bar press before the duration is known: treated as a press on the restore target.
- The restore href is null (the file's page was never recorded): the press does nothing, as
  today.
- `matchMedia` is missing: the pointer mode is `unknown`, the touch layout is drawn.
- The title is empty: the strip is drawn empty at its height, so the box's size does not
  depend on the data.

### 3. States

The session states of SPEC-CORE-198 do not change. The box has two independent axes:

| Axis | Values | Changes when |
|---|---|---|
| Size | 192x108 / 320x180 (+36 on a mouse) | the width crosses 768px |
| Pointer | touch / mouse | the `(pointer: coarse)` / `(pointer: fine)` query changes |

On a mouse, the buttons are hidden or shown (hover or focus-within). The seek bar is idle,
hovered, or dragging; a drag that leaves the box keeps following the pointer until release
(pointer capture).

### 4. Data read and written

- Read: the session's controller (time, duration, paused), the title the slot registers,
  the pointer mode, the viewport width.
- Written: the player's time and play state through the controller. Progress and
  played-range writes follow from the player as today; nothing new is stored.
- `bottomChrome` state: the box's height now includes the title strip on a mouse.

### 5. External services

None. YouTube's iframe is driven through its existing `MediaController`.

### 6. Authorization

None changes. The box shows only a file the viewer already had open.

### 7. Effect on existing features

- The 320x180 box loses its hover Restore button and the player's compact controls; the
  phone box and the iOS native box swap their button positions.
- The YouTube UI mode's always-shown buttons (SPEC-CORE-198 I11) go away: the restore target
  covers the iframe in every mode, so hover reaches the page.
- Pages that use Space or ← / → (page scrolling, the EPUB and archive viewers, the
  inspector's tabs, the most-watched frames list) lose those keys while a box is shown.
  Dialogs and menus (Cmd+K, the rename dialog, …) keep them.
- Double-click full screen from the box (SPEC-CORE-198 I2) goes away: a press restores.
- The swipe down, `i`, Close's teardown, the overlay hiding of the iOS box and the box's
  place above the selection bar and peek strip are unchanged.
- `docs/user-guide/viewers-and-players.md` (Mini player) and
  `docs/user-guide/keyboard-shortcuts.md` (Mini player section, and the player section's
  note that the keys do not act in the box) change.

### 8. Error behavior

Nothing new is shown or logged. A player error while boxed shows as today (nothing in the
box; on the page after a restore).

### 9. User-visible behavior

- Touch, 192x108 and 320x180: picture; play / pause top left and Close top right, always;
  a 3px progress line along the bottom; a tap anywhere else restores.
- Mouse, 192x144 and 320x216: picture with the seek bar along its bottom edge, always; the
  title strip below; play / pause top left and Close top right on hover or focus; a click
  anywhere else restores.
- iOS native box: as touch.
- Space / ← / → act on the box from any page while it is shown; the shortcut sheet lists
  them under "Mini player" in ja and en.
- Accessible names: the restore target `miniPlayerRestore`, the buttons `play` / `pause`
  and `miniPlayerClose`, the seek bar `seek` with `aria-valuenow` in seconds (the strings
  the player already uses).

### 10. Non-functional

- The line and the seek bar advance with the picture via `requestAnimationFrame`, writing
  one style, as the phone box's line does; no re-render per frame.
- Every target is at least 44x44 on touch; the seek bar's hit area is 12px tall on a mouse.
- No new network request.

## Touch points

- `frontend/src/components/player/layer/PlayerLayer.tsx` — the box's overlay, size, title
  strip, seek bar and the keys.
- `frontend/src/components/player/layer/PlayerSlot.tsx` — the slot registers the file's
  title.
- `frontend/src/components/player/layer/PlayerLayerContext.ts` — the session carries the
  title.
- `frontend/src/components/player/layer/MiniPlayerBoxContext.tsx` — the player hides its
  controls in either box.
- `frontend/src/components/VideoPlayer.tsx` — draws no controls or captions in the box.
- `frontend/src/components/player/MediaControls/MediaControlsContainer.tsx`
- `frontend/src/components/FilePreview.tsx` — passes the title to the slot.
- `frontend/src/lib/playerKeyGate.ts` — the box's keys and the player's held keys.
- `frontend/src/components/ShortcutsProvider.tsx` — the box's keys win over the page's
  contexts.
- `frontend/src/lib/bottomChrome.ts` — the box's height on a mouse.
- `frontend/src/components/player/hooks/usePointerMode.ts` (read)
- `frontend/src/components/player/ShellMediaHost.tsx` — the native video's keys.
- `frontend/src/messages-core/ja.json`, `frontend/src/messages-core/en.json`
- `ios/Litloft/Media/MiniPlayerBoxView.swift` — button positions.
- `ios/LitloftTests/MiniPlayerBoxTests.swift`
- `docs/user-guide/viewers-and-players.md`, `docs/user-guide/keyboard-shortcuts.md`,
  `docs/user-guide/ios-app.md`
- Rules: `.claude/rules/frontend-conventions.md` (`DESIGN.md`), `DESIGN.md`.

No protected path is edited.

## Invariants

I1. In every web box (192x108 and 320x180, touch and mouse, native video and YouTube
`.loft`, the YouTube UI and browser-controls modes included) no element of the player's own
controls is drawn or focusable: no `MediaControls`, no centre play button, no time, no
full-screen button, no native `controls`, and no Restore button; the only focusable
elements are the restore target, play / pause, Close and, on a mouse, the seek bar.

I2. A press (tap or click) anywhere on a box outside play / pause, Close and a mouse's seek
bar with a known duration — the title strip and a touch box's progress line included —
navigates to the last URL that showed the file without `t` and `find`, keeping the element,
its time within 0.5 s and its play state; no press on the box reaches the player or the
YouTube iframe.

I3. In every box, play / pause's 44x44 target touches the box's top-left corner and Close's
touches its top-right corner; play / pause toggles the paused state and leaves the box
shown, with the name `pause` while playing and `play` while paused; Close removes the box
and the player, and no progress or played-range send for that file follows the teardown's.

I4. On a coarse or unknown pointer both buttons are visible at every moment the box is
shown and the progress line's width is `currentTime / duration` of the box's width within
2px; on a fine pointer the buttons are visible exactly while the pointer is over the box or
focus is inside it, and the seek bar and the title strip are visible at all times.

I5. On a fine pointer, a press on the seek bar at fraction `x` of its width sets
`currentTime` to `x · duration` within 1 s and does not change the URL; a drag ends at the
release point's fraction; the box's height is the picture's plus 36px and the title strip
shows `file.title || file.filename`; the upload drawer and the toasts overlap no part of it.

I6. While a session is Detached and its box is shown, Space toggles its play state and ← /
→ move `currentTime` by −10 / +10 s (within 1 s, clamped to the media), for native video,
the YouTube `.loft` and a version-5 shell's native video alike, from any page and wherever
focus is outside editing elements, and the page neither scrolls nor runs another handler
for that key. The keys do nothing to the player and are not consumed in an input, a
textarea, a select or a content-editable element, with Ctrl, Meta, Alt or Shift held, while
an `aria-modal` dialog or sheet, a header menu or the shortcut sheet is open, while the
session is Pending, and while the box is hidden by a raised sheet or Picture-in-Picture.

I7. While the session is Detached, ↑, ↓, `m`, `f` and `p` change neither the play state,
the time, the mute nor the full screen of the session's player wherever focus is, and do on
the page what they do with no session; once attached again every player key acts as before.

I8. The shortcut sheet's "Mini player" section lists Space and ← / → exactly while the
session is Detached, in ja and en, and `I` as SPEC-CORE-201 I5 states.

I9. Switching the pointer mode or crossing 768px while boxed keeps the same element, time
and play state; the box redraws in the new layout and size.

I10. The iOS app's native box draws play / pause at its top-left corner and Close at its
top-right corner, each a 44pt target, always shown, with the progress line as before; a tap
elsewhere restores and the bridge messages it sends are unchanged.

## Revises

SPEC-CORE-198 I6. While the session is Pending, and while it is Detached and focus is outside the box, pressing an arrow key, space, `m`, `f` or `p` outside an editing element changes neither the play state, the time, the mute nor the full screen of the session's player, except the keys of SPEC-CORE-203 I6, which act on the box while it is Detached and shown; the shortcut sheet lists none of the player's keys, and the media session's `nexttrack` and `previoustrack` actions are unset; ↑, ↓, `m`, `f` and `p` act on the player nowhere while it is Detached. With the session Pending, space and the arrow keys do on the page exactly what they do with no session. Once attached again, the shortcuts and the handlers the player asked for are back.
SPEC-CORE-198 I11. Every box follows SPEC-CORE-203: play / pause at the top left and Close at the top right, always shown on a coarse or unknown pointer and on hover or focus on a fine pointer; no Restore button is drawn, and a press elsewhere on the box restores.
SPEC-CORE-198 I2. At 1280x800 and 1440x900 in a browser, a client-side navigation from the page of a playing boxable file (native video and YouTube `.loft`) to a page that is not a player page keeps the same `<video>` element or provider iframe: `currentTime` keeps advancing across the navigation, no new stream request starts at byte 0, and the box is drawn 320 wide, its picture 180 tall plus the title strip of SPEC-CORE-203 on a fine pointer, with its right edge 16px from the viewport's and its bottom edge 16px above the safe-area bottom, or 16px above the selection bar's top while that is shown; the upload drawer overlaps the box in neither position. Leaving from pseudo or system full screen ends with the box drawn and `document.fullscreenElement` null. The box is the same size in the browser-controls and YouTube UI modes. Below 768px the box is the phone box of SPEC-CORE-200.
SPEC-CORE-200 I4. Close on the phone box removes the box and the player, and after the teardown's sends no progress or played-range send for that file follows. Play / pause toggles the player's paused state and leaves the box shown, with the button's accessible name `pause` while playing and `play` while paused. On a coarse or unknown pointer the progress line's width is `currentTime / duration` of the box's width within 2px once the clock has ticked; on a fine pointer it is the seek bar of SPEC-CORE-203.
SPEC-CORE-200 I9. In every box, Litloft's controls and the browser's native controls are not drawn, the same element keeps playing, and they are drawn again after Restore; while Detached, the player's keys act on the box only as SPEC-CORE-203 I6 states. With the overlay sidebar, a menu scrim or a bottom menu open over the box, a tap at the box's position dismisses that surface and does not navigate.
SPEC-CORE-140 I6. In the pointer and compact layouts, the −10 / +10 buttons and the `useVideoShortcuts` arrow keys reveal the whole bar, and the arrow keys still seek by 10 and 60 seconds, except while the player is Detached, where only ← / → act, as SPEC-CORE-203 I6 states, and no bar is drawn.

## Checked, no action

- **Design.** The layout is fixed by the owner's decisions above. A design artifact for the
  mouse box's title strip and seek bar is made and agreed before implementation; if made,
  it is saved under `docs/process/reviews/feature-mini-player-controls/design/`.
- **Double-click for full screen from the box.** Dropped: a press restores, and full screen
  is one press away on the file's page.
- **Seeking on touch.** YouTube's iPad box shows its line for display only; a 3px target is
  too small for a finger and would take taps meant to restore.
- **A hover-only seek bar on a mouse.** The owner chose a bar that is always shown, as
  YouTube's desktop box does.
- **↑ / ↓ (60 s) in the box.** The owner asked for ← / → only; ↑ / ↓ scroll the page.
- **Captions in the box.** Not drawn, as in the phone box today and the native box.
- **Moving the box or resizing it by drag.** Not asked.
- **Audio in the box.** Still not boxed (SPEC-CORE-198).
