# The mini player's box: one layout, chosen by the pointer

SPEC-ID: SPEC-CORE-203
SPEC-ID: SPEC-IOS-004

Approval: sha256:2d5f74ad1f6cf04338acfd1130ced1dbdcd64dd9deef8f436152bb1dac6aa167 Yuichi Senga 2026-12-01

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
- nothing of Litloft's player controls is drawn in the box: no full screen, no Restore
  button, no centre play button, no time. Captions the viewer turned on stay on the
  picture, as in the phone box today.

How it is drawn depends on the primary pointer, not on the width (the width still picks the
box's size, as today):

- **Touch** (`(pointer: coarse)`, or no answer): the buttons are always shown, and a 3px
  progress line runs along the picture's bottom edge, for display only.
- **Mouse** (`(pointer: fine)`): the buttons are shown while the pointer is over the box or
  focus is inside it; the progress line is a seek bar that a click or drag moves; below the
  picture a 36px strip shows the file's title, as YouTube's mini player does.

While the box is shown, Space toggles play and ← / → seek 10 seconds, from any page, on
either pointer. A control with keyboard focus keeps Space; a page that shows one file keeps
← / →; an editing element, a dialog, a sheet or a menu keeps both.

- SPEC-CORE-203: the browser's two boxes, the web box in the iOS app, and the keys.
- SPEC-IOS-004: the iOS app's native box takes the touch layout (play / pause moves to the
  top left, Close to the top right).

It is for the owner, on an iPhone, an iPad and a desktop browser.

Agreed design: https://claude.ai/artifact/8akish8KgRL58Tfg4zvRPH, saved in
`docs/process/reviews/feature-mini-player-controls/design/`. Its checkable lines:

- Mouse 320 hovered (`Main.dc.html`): 320x216 box, 12px corners; 320x180 picture; play /
  pause in a 44x44 target at the top-left corner and Close in one at the top-right, each a
  32px `bg-black/70` circle; a 5px seek track along the picture's bottom edge with an accent
  fill and a 12px accent knob at the time; below the picture a 36px strip, 12px side
  padding, the title in `text-sm`, `text-text-primary`, one line with an ellipsis, on
  `bg-bg-card`.
- Mouse 320 idle (`MouseIdle.dc.html`): no buttons, a 3px track and no knob, the title
  strip as above.
- Mouse 192 idle (`Mouse192.dc.html`): 192x144 box, the 192x108 picture with the 3px
  track, the 36px title strip as above; hovered, the buttons and the raised track as in
  Mouse 320.
- Touch 320 (`Touch320.dc.html`) and Touch 192 (`Touch192.dc.html`): 320x180 / 192x108, the
  two buttons as above always shown, a 3px line along the bottom edge (`bg-white/25` track,
  accent fill), nothing else.

Decisions the owner made on 2026-12-01:

- A press on the box restores; the full-screen button, the Restore button, the centre play
  button, the remaining time and every other control of the player are removed from the box.
- Close moves to the top right with a larger target (its circle may stay as it is); play /
  pause sits at the top left.
- The touch / mouse split is the primary pointer (rejected: the width, under which an iPad
  in landscape would hide its buttons behind a hover it cannot do).
- Mouse: the buttons are shown on hover or focus; the title strip is below the picture; the
  seek bar is always shown and can be clicked and dragged.
- Touch: the buttons are always shown; the progress line stays, for display only.
- All three boxes take the layout, the iOS native box included.
- Space and ← / → act on the box from the whole page (rejected: only while focus is inside
  the box, which a press on the box can no longer give). Within that:
  - on a page that shows one file, ← / → keep their page meaning (previous / next file, PDF
    pages, the spreadsheet grid); elsewhere they seek the box;
  - Space on a control with keyboard focus (a button, a link, a file card, a menu item, a
    tab, reached with Tab) presses that control; the focus a mouse press leaves on a link
    or button does not count, so Space after such a press toggles the box;
  - every dialog, sheet and menu keeps the keys, the overlay sidebar included.
- The seek bar's drag moves the bar and the knob only; the time moves once, on release, as
  the file page's seek bar does.
- Captions the viewer turned on are drawn in the box.
- In the YouTube UI mode, YouTube's own controls drawn inside its iframe stay visible in the
  box; they take no press, and a press there restores.
- Toasts and notices in a browser keep their place (SPEC-CORE-202 I5).

## Required items

### 1. Normal flow

1. A session becomes Detached as today (SPEC-CORE-198, 200, 201, 202). The box's picture is
   192x108 below 768px of width and 320x180 at or above, as today.
2. The pointer mode is read with `usePointerMode` (`coarse` wins; `unknown` is taken as
   touch) by `PlayerLayerFrame`, which is mounted for the app's lifetime, so the mode is
   resolved before any box is drawn. It is re-read when the media query changes, and the
   box follows without remounting the player.
3. While Detached, in both sizes, the player draws none of Litloft's controls, as the phone
   box does today: `MediaControlsContainer` stays mounted and renders nothing (for native
   video and for the YouTube `.loft`, whose embed uses the same component), so its state —
   an open settings panel, the most-watched sequence — survives the trip; the browser's
   native `controls` are off. The player's subtree is `inert`, so neither the `<video>` nor a provider iframe takes
   focus or a pointer event. Captions are drawn as the viewer set them; the box never
   changes the caption track. In the YouTube UI mode, what YouTube draws inside its iframe
   stays, under the restore target.
4. Over the picture, the frame draws:
   - a restore target (a `<button>` named `miniPlayerRestore`) covering the whole box, below
     the buttons and the seek bar; a press on it navigates to `store.getRestoreHref()` as
     today's Restore does, and does nothing when that is null;
   - play / pause at the top left, Close at the top right: a 44x44 target, a 32px
     `bg-black/70` circle centred in it, the lucide icons used today (`Play` / `Pause`,
     `X`), accessible names `play` / `pause` and `miniPlayerClose`;
   - on touch, a 3px line along the picture's bottom edge, `bg-white/25` track and
     `bg-accent` fill at `currentTime / duration`, ignoring the pointer (a tap on it reaches
     the restore target);
   - on a mouse, the seek bar of step 5.
   A mouse press on the box's buttons, seek bar or restore target does not move focus to
   them, so the focus a press leaves never counts as keyboard focus (step 9).
5. The mouse seek bar is a `role="slider"` element named `seek`, with `aria-valuemin` 0,
   `aria-valuemax` the duration and `aria-valuenow` the time, in seconds. Its hit area is
   12px tall along the picture's bottom edge; its drawn track is 3px, and 5px with a 12px
   knob at the time while the pointer is over the box, the bar has keyboard focus or a drag
   is in progress.
   - A pointer press captures the pointer and starts a drag at the pressed fraction; while
     dragging the fill and the knob follow the pointer and the time does not change; on
     release the time is set once to the release fraction of the duration. A press never
     restores and never changes the play state.
   - `pointercancel`, the session leaving Detached, the box being hidden (a raised sheet,
     Picture-in-Picture), a change of pointer mode or of box size, or the duration ceasing
     to be known ends the drag with no seek; the fill returns to the time.
   - With keyboard focus on the bar, ← / → seek 10 seconds back / forward, on every page
     (a focused control keeps its keys, as step 9 says for Space).
   - Before the duration is known (not finite or not above 0), and while the controller is
     null, the bar is drawn empty, is not focusable, and a press on it reaches the restore
     target.
6. On a mouse, a 36px strip below the picture, inside the box's rounded frame, shows the
   file's title: `file.title || file.filename`, the same string as the media session's
   title, as registered by the slot when the session began. One line, ellipsis, `text-sm`,
   `text-text-primary`, 12px side padding, `bg-bg-card`. An empty title leaves the strip
   empty at its height. The strip is part of the restore target. The box is 320x216 at or
   above 768px and 192x144 below.
7. On a mouse, the buttons are drawn while the pointer is over the box, keyboard focus is
   inside it, or a seek-bar drag is in progress, and are transparent otherwise; they take
   presses either way (a pointer press always follows the pointer entering the box). They
   hide when the last of the three ends (a drag released outside the box hides them). The
   seek bar and the title are always drawn. On touch, the buttons and the line are always
   drawn.
8. The upload drawer keeps its distance from the box's full height, title strip included:
   `setMiniPlayerShown(shown, height)` reports 108, 144, 180 or 216. Toasts and notices in a
   browser keep their place, as SPEC-CORE-202 I5 states.
9. "Keyboard focus" below means an element other than the body that matches
   `:focus-visible`. While the session is Detached and its box is shown (not under a raised
   sheet, not in Picture-in-Picture), and the controller exists:
   - Space toggles play unless an element has keyboard focus; with keyboard focus on any
     element it does what it does with no session (it presses a focused button, opens a
     focused card, scrolls past a focused link). With keyboard focus on the box's own
     controls, Space presses that control once: play / pause toggles once, Close closes,
     the restore target restores. With keyboard focus on the seek bar it toggles play.
   - ← seeks to `currentTime − 10`, → to `currentTime + 10`, clamped to the media, unless
     the page shows one file (`/files/{id}`, or a drive page whose file pane is open with
     `?file=`), where they do what they do with no session; with keyboard focus on the seek
     bar they seek on every page (step 5).
   - A key that acts is consumed (`preventDefault`): the page does not scroll and no page
     context receives it. If the controller throws, the key is consumed and nothing
     changes.
   - Neither key acts, and neither is consumed, while focus is in an input, a textarea, a
     select or a content-editable element; with Ctrl, Meta, Alt or Shift held; or while a
     surface is open. A surface is an element with `aria-modal="true"`, `role="dialog"`,
     `role="alertdialog"`, `role="menu"` or `role="menuitem"` (the app's dialogs, the
     overlay sidebar, sheets, panels, the context menu, header and toolbar menus, the
     shortcut sheet), and it is open while it is in the document, rendered (not
     `display: none`, not `hidden`) and not inside an `aria-hidden="true"` element; a
     closed overlay sidebar, which keeps `role="dialog"` with `aria-hidden="true"`, is not
     open. This check is separate from the `i` key's, whose exemption for the
     overlay sidebar (SPEC-CORE-201 I4) stays. Focus inside an iframe (the EPUB reader, an
     HTML preview) keeps the keys in that iframe; nothing is forwarded.
   - A held key repeats as the player's own does.
10. ↑ / ↓, `m`, `f` and `p` do not act on the player while it is Detached, wherever focus
    is. `i` keeps its behaviour (SPEC-CORE-201).
11. The shortcut sheet's "Mini player" section lists, while the session is Detached and its
    box is not hidden by a raised sheet or Picture-in-Picture (the iOS box's hiding under
    an overlay, the shortcut sheet included, does not count), Space as play / pause and, on a page that does not show one file, ← / →
    as 10-second seeks, beside `I`. The player's own section is not listed while Detached.
12. In the iOS app (version-5 shell), a native shell video's box is drawn by the app
    (SPEC-IOS-004) with play / pause in a 44pt target at the top-left corner and Close in
    one at the top-right corner, its progress line as today, at either size and on any
    pointer. The page's keys of step 9 act on that video through its controller when a
    hardware keyboard is attached and the box is shown; while the box is hidden under an
    overlay (SPEC-CORE-202 I4) they do not act. A web player in the shell uses the web box
    and the keys of steps 3 to 11, as in a browser.

### 2. Failure cases

- The controller is null (the player has not reported one, or a backend switch dropped
  it): the keys do not act and are not consumed; play / pause does nothing; the line and
  the seek bar are empty and a drag in progress ends with no seek.
- The controller throws between two backends: the line and the seek bar draw empty for that
  frame (as the phone box's line does today); a key is consumed and changes nothing; a
  seek on release changes nothing.
- A seek-bar press before the duration is known: it reaches the restore target.
- The restore href is null: a press on the restore target does nothing.
- `matchMedia` is missing: the pointer mode is `unknown`, the touch layout is drawn.
- The title is empty: the strip keeps its height.
- An app and a web of different releases: an older v5 app with the new web draws its
  native box with the old button order, and a new app with an older web draws the new
  order beside an older web box. Both work; no contract version changes.

### 3. States

The session states of SPEC-CORE-198 do not change. The box has two independent axes:

| Axis | Values | Changes when |
|---|---|---|
| Size | picture 192x108 / 320x180 (+36 strip on a mouse) | the width crosses 768px |
| Pointer | touch / mouse | the `(pointer: coarse)` / `(pointer: fine)` query changes |

Mouse buttons: transparent → drawn when the pointer enters the box, keyboard focus enters
it, or a drag starts; drawn → transparent when none of the three holds any longer (the
pointer has left, keyboard focus is outside, and no drag is in progress). They take presses
in both states.

Seek bar (mouse only):

| From | Event | To |
|---|---|---|
| disabled | duration becomes known and the controller exists | raised if the pointer is over the box, else idle |
| idle, raised | duration stops being known, controller null | disabled |
| idle | pointer enters the box, keyboard focus on the bar | raised (5px, knob) |
| raised | the pointer is outside the box and keyboard focus is not on the bar (whichever of the two ends last) | idle |
| idle, raised | pointer press | dragging; no seek |
| dragging | pointer move | dragging; fill and knob follow, no seek |
| dragging | release | raised if the pointer is over the box, else idle; one seek to the release point |
| dragging | `pointercancel`, Detached ends, box hidden, pointer mode or size changes | idle, no seek |
| dragging | duration stops being known, controller null | disabled, no seek |

Not allowed: disabled → dragging; a seek before release; a press that restores while the
bar is not disabled; a drag that changes the play state; a second seek for one drag.

### 4. Data read and written

- Read: the session's controller (time, duration, paused), the title the slot registers,
  the pointer mode, the viewport width, the route (to tell a page that shows one file).
- Written: the player's time and play state through the controller. Progress and
  played-range writes follow from the player as today; nothing new is stored.
- `bottomChrome` state: the box's height includes the title strip on a mouse.

### 5. External services

None. YouTube's iframe is driven through its existing `MediaController`; the addon's embed
does not change.

### 6. Authorization

None changes. The box shows only a file the viewer already had open.

### 7. Effect on existing features

- The 320x180 box loses its hover Restore button and the player's compact controls
  (captions stay); the phone box and the iOS native box swap their button positions.
- `MediaControlsContainer` renders nothing in the 320x180 box as it does in the phone box
  today; it stays mounted, so its state is kept across the trip.
- The YouTube UI mode's always-shown buttons (SPEC-CORE-198 I11) go away: the player's
  subtree is inert and covered by the restore target in every mode, so hover reaches the
  page. YouTube's own controls drawn inside its iframe in that mode stay visible.
- Double-click full screen from the box (SPEC-CORE-198 I2) goes away: a press restores.
- While a box is shown, outside an editing element, a dialog or a menu, these lose a key:
  - Space, on every page, file pages included: page scrolling with no keyboard focus (a
    Markdown, text or PDF page no longer scrolls on Space), and any page context bound to
    Space with no keyboard focus.
  - ← / →, on a page that does not show one file: horizontal scrolling and any page-level
    shortcut context bound to them.
  Space on a file card, button or link with keyboard focus, and ← / → on a page that shows
  one file (previous / next file, PDF pages, the spreadsheet grid, the EPUB and archive
  viewers, the inspector's tabs, the most-watched frames list) are unchanged.
- The full-screen path from the 320x180 box (its full-screen button and double-click) goes
  away, so a box never enters full screen.
- The swipe down, `i`, Close's teardown, the overlay hiding of the iOS box, the box's place
  above the selection bar and peek strip, and the 320x180 box's `z-index: 40` are
  unchanged.
- `docs/user-guide/viewers-and-players.md` (Mini player),
  `docs/user-guide/keyboard-shortcuts.md` (Mini player section, and the player section's
  note that the keys do not act in the box) and `docs/user-guide/ios-app.md` change.

### 8. Error behavior

Nothing new is shown or logged. A player error while boxed shows as today (nothing in the
box; on the page after a restore).

### 9. User-visible behavior

- Touch, 192x108 and 320x180: picture; play / pause top left and Close top right, always;
  a 3px progress line along the bottom; a tap anywhere else restores.
- Mouse, 192x144 and 320x216: picture with the seek bar along its bottom edge, always; the
  title strip below; play / pause top left and Close top right on hover, keyboard focus or
  a drag; a click anywhere else restores.
- iOS native box: as touch.
- Space / ← / → as step 9; the shortcut sheet lists them under "Mini player" in ja and en.
- Accessible names: the restore target `miniPlayerRestore`, the buttons `play` / `pause`
  and `miniPlayerClose`, the seek bar `seek` (strings the player already has).

### 10. Non-functional

- The line and the seek bar advance with the picture via `requestAnimationFrame`, writing
  one style, as the phone box's line does; no re-render per frame.
- No new network request.
- Measured in a real browser (`frontend/e2e-components`, as the existing mini-player specs
  are): 1280x800 with a fine pointer and with a coarse pointer (`hasTouch`), and 390x844
  with a coarse pointer and with a fine pointer. jsdom lays nothing out.
- The iOS native box (I11) and a hardware keyboard on the iPad app (step 12) are checked by
  the owner on a device (`agent_cannot_verify`).

## Touch points

- `frontend/src/components/player/layer/PlayerLayer.tsx` — the box's overlay, size, title
  strip, seek bar, inert subtree and the keys.
- `frontend/src/components/player/layer/PlayerSlot.tsx` — the slot registers the file's
  title.
- `frontend/src/components/player/layer/PlayerLayerContext.ts` — the session carries the
  title.
- `frontend/src/components/player/layer/MiniPlayerBoxContext.tsx`,
  `frontend/src/components/player/layer/index.ts` — the phone-only context becomes "in any
  box".
- `frontend/src/components/VideoPlayer.tsx` — no native controls in the box.
- `frontend/src/components/player/MediaControls/MediaControlsContainer.tsx`
- `frontend/src/components/FilePreview.tsx` — passes the title to the slot.
- `frontend/src/lib/playerKeyGate.ts` — the player's held keys while Detached.
- `frontend/src/components/ShortcutsProvider.tsx` — the box's keys win over page contexts
  where step 9 says.
- `frontend/src/lib/bottomChrome.ts` — the box's height on a mouse.
- `frontend/src/components/player/hooks/usePointerMode.ts` (read)
- `frontend/src/components/player/ShellMediaHost.tsx` — the native video's keys.
- `frontend/src/messages-core/ja.json`, `frontend/src/messages-core/en.json`
- `ios/Litloft/Media/MiniPlayerBoxView.swift` — button positions.
- `ios/LitloftTests/MiniPlayerBoxTests.swift`
- Tests whose assertions this spec replaces (the old box layout, the hover Restore button,
  the focus-in-box keys, the box heights): `frontend/e2e-components/fixtures/miniPlayerChrome.tsx`,
  `frontend/e2e-components/fixtures/miniPlayerControlsBox.tsx`,
  `frontend/e2e-components/mini-player-box-desktop.spec.ts`,
  `frontend/e2e-components/mini-player-box-keys-desktop.spec.ts`,
  `frontend/e2e-components/mini-player-box-phone.spec.ts`,
  `frontend/e2e-components/mini-player-chrome-desktop.spec.ts`,
  `frontend/e2e-components/mini-player-controls-box-phone.spec.ts`,
  `frontend/e2e-components/mini-player-key-desktop.spec.ts`,
  `frontend/e2e-components/mini-player-resize-fullscreen-phone.spec.ts` (its full screen
  entered from the 320x180 box is replaced by full screen entered on the file page, then
  the rotation), `frontend/e2e-components/mini-player-box.measure.ts`,
  `frontend/e2e-components/mini-player-phone.measure.ts` (they read the box's height),
  `frontend/src/components/__tests__/ShortcutsProvider.player.test.tsx`,
  `frontend/src/__tests__/uploadDrawerPlacement.test.tsx`,
  `frontend/src/components/player/MediaControls/__tests__/MediaControlsContainer.test.tsx`,
  `frontend/src/components/player/layer/__tests__/` (MiniPlayerKey, OverlayHidesBox, the
  shell tests). Each change replaces an assertion of a revised invariant with the new
  one; no other assertion is loosened.
- `docs/user-guide/viewers-and-players.md`, `docs/user-guide/keyboard-shortcuts.md`,
  `docs/user-guide/ios-app.md`
- `docs/process/reviews/feature-mini-player-controls/design/`
- Rules: `.claude/rules/frontend-conventions.md` (`DESIGN.md`), `DESIGN.md`.

No protected path is edited.

## Invariants

I1. While Detached, in every web box (192 and 320, touch and mouse, native video and
YouTube `.loft`, the YouTube UI and browser-controls modes included), the box draws nothing
of `MediaControls` (it stays mounted), no centre play button, no time, no full-screen button and no Restore
button drawn by Litloft, the `<video>` has no `controls` attribute, and the player's
subtree is `inert`; the only focusable elements are the restore target, play / pause, Close
and, on a mouse with a known duration, the seek bar. The caption track the viewer chose is
unchanged throughout. After Restore the controls, their state (an open settings panel,
the most-watched sequence) and the `<video>`'s interactivity are as before the detach.

I2. A press anywhere on a box outside play / pause, Close and a mouse's enabled seek bar —
the title strip, a touch box's line and YouTube's own drawn controls included — navigates
to the last URL that showed the file without `t` and `find`, keeping the element, its time
within 0.5 s and its play state; with no recorded URL it changes nothing; no press on the
box reaches the `<video>` or the YouTube iframe.

I3. In every box, play / pause's 44x44 target touches the box's top-left corner and Close's
touches its top-right corner, each draws a 32px circle centred in its target, and on a
mouse each takes a press whether drawn or transparent.

I4. On a coarse or unknown pointer (no `matchMedia` included) both buttons are drawn at
every moment the box is shown, no title strip is drawn, and the line's width is
`currentTime / duration` of the box's width within 2px; on a fine pointer the buttons are
drawn exactly while the pointer is over the box, keyboard focus (`:focus-visible`) is
inside it or a seek-bar drag is in progress — a mouse press on a button leaves them
transparent once the pointer leaves — and the seek bar and the title strip are drawn at
all times, from the first painted frame of the box.

I5. On a fine pointer with a known duration, pressing the seek bar, dragging and releasing
at fraction `x` of its width sets `currentTime` once, on release, to `x · duration` within
1 s; before the release the time does not change; the URL and the play state never change;
a drag ended by `pointercancel`, a hidden box, a mode or size change, Detached ending or the
duration becoming unknown seeks nothing. The track is 5px with a knob while the pointer is
over the box, the bar has keyboard focus or a drag is in progress, else 3px. The box is the
picture plus 36px, the strip shows `file.title || file.filename` and keeps its height when
that is empty, and the upload drawer overlaps no part of the box.

I6. While a session is Detached, its box is shown and its controller exists, for native
video, the YouTube `.loft`, a version-5 shell's native video and a version-5 shell's web
player alike: Space toggles play when no element other than the body matches
`:focus-visible`, or when the seek bar does; ← / → move `currentTime` by −10 / +10 s
(within 1 s, clamped) on every page except one that shows one file, and on every page with
keyboard focus on the seek bar; each key that acts is consumed, so the page neither
scrolls nor runs another handler. Space with keyboard focus on play / pause toggles play
exactly once, on Close closes the box, and on the restore target restores. Space with
keyboard focus on any element outside the box, and ← / → on a page that shows one file
without keyboard focus on the seek bar, do exactly what they do with no session. After a
mouse press on a link, a button or the box itself, Space toggles play.

I7. The keys of I6 do nothing to the player and are not consumed in an input, a textarea, a
select or a content-editable element; with Ctrl, Meta, Alt or Shift held; while a
surface is open, as step 9 defines both words (the open overlay sidebar included, a closed
one not); while the session is Pending; while the box is hidden by a raised sheet,
Picture-in-Picture or an overlay over the iOS native box; while the controller is null; and
while focus is inside an iframe. `i` still acts with the overlay sidebar open, as
SPEC-CORE-201 I4 states.

I8. While the session is Detached, ↑, ↓, `m`, `f` and `p` change neither the play state,
the time, the mute nor the full screen of the session's player wherever focus is, and do on
the page what they do with no session; once attached again every player key acts as before.

I9. The shortcut sheet's "Mini player" section lists Space exactly while the session is
Detached and its box is not hidden by a raised sheet or Picture-in-Picture (an overlay over
the iOS native box, the sheet itself included, does not count), and ← / → exactly while, in addition, the page does not show
one file, in ja and en, beside `I` as SPEC-CORE-201 I5 states; the player's own section is
not listed while Detached.

I10. Switching the pointer mode or crossing 768px while boxed keeps the same element, time
and play state, ends any seek-bar drag without a seek, and redraws the box in the new
layout and size; the height reported to `bottomChrome` follows within the same frame.

I11. The iOS app's native box draws play / pause in a 44pt target at its top-left corner
and Close in one at its top-right corner, always shown at either size and on any pointer,
with the progress line as before; a tap elsewhere restores, and every bridge message it
sends is byte-for-byte as before.

## Revises

SPEC-CORE-198 I2. At 1280x800 and 1440x900 in a browser, a client-side navigation from the page of a playing boxable file (native video and YouTube `.loft`) to a page that is not a player page keeps the same `<video>` element or provider iframe: `currentTime` keeps advancing across the navigation, no new stream request starts at byte 0, and the box is drawn 320 wide, its picture 180 tall, plus the 36px title strip of SPEC-CORE-203 on a fine pointer, with its right edge 16px from the viewport's and its bottom edge 16px above the safe-area bottom, or 16px above the selection bar's top while that is shown; the upload drawer overlaps the box in neither position. Leaving from pseudo or system full screen ends with the box drawn and `document.fullscreenElement` null. The box is the same size in the browser-controls and YouTube UI modes. Below 768px the box is the phone box of SPEC-CORE-200.
SPEC-CORE-198 I6. While the session is Pending, pressing space, an arrow key, `m`, `f` or `p` outside an editing element changes neither the play state, the time, the mute nor the full screen of the session's player, and space and the arrow keys do on the page exactly what they do with no session. While it is Detached, only the keys of SPEC-CORE-203 I6 act on the player, under the conditions of SPEC-CORE-203 I6 and I7, and ↑, ↓, `m`, `f` and `p` act on it nowhere. While Pending or Detached, the shortcut sheet's player section is not listed, and the media session's `nexttrack` and `previoustrack` actions are unset. Once attached again, the shortcuts and the handlers the player asked for are back.
SPEC-CORE-198 I11. Every web box follows SPEC-CORE-203: play / pause at the top left and Close at the top right, always drawn on a coarse or unknown pointer, and on a fine pointer drawn while the pointer is over the box, keyboard focus is inside it or a seek-bar drag is in progress; no Restore button is drawn, and a press elsewhere on the box restores. The iOS app's native box always shows both buttons, at either size and on any pointer (SPEC-CORE-203 I11).
SPEC-CORE-194 I6. A chapter press, a description timestamp and an Ask time pill change the player's `currentTime`; the cast button, the frame capture and the addon `videoRef` read the layer's `<video>`; find-in-file frame outlines are drawn on the player as SPEC-CORE-135 I7 states; with focus on the page, space, the arrow keys, `m`, `f` and `p` act on the player as before while it is attached, and while it is in the mini player only as SPEC-CORE-203 I6 states; on a queue page the end of a file and the media session's next / previous move through the queue as SPEC-CORE-190 states, and do nothing while the player is in that mini player; focus mode's header reveals when the pointer enters the top strip over the player, an iframe included (SPEC-CORE-128 I10).
SPEC-CORE-151 I4. The button is rendered only with `MediaControls` mounted, a profile, a finite duration above 0, a seek bar that is not disabled, interactive controls and at least one spot, and `p` (as the matcher reads it, never while an editing element has focus) acts and is consumed only under those conditions and never while the player is in the mini player of SPEC-CORE-198, where `MediaControls` is not mounted; otherwise there is no button, `P` does nothing and is not consumed, and a label on screen hides, as it does on a change of the registered file or nickname.
SPEC-CORE-140 I6. In the pointer and compact layouts, the −10 / +10 buttons and the `useVideoShortcuts` arrow keys reveal the whole bar, and the arrow keys still seek by 10 and 60 seconds, while the player is attached; while it is in the mini player no bar is drawn and only ← / → act, as SPEC-CORE-203 I6 states.
SPEC-CORE-200 I1. At 390x844 and 393x851 in a browser, a client-side navigation from the page of a playing boxable file (native video and YouTube `.loft`) to a page that is not a player page keeps the same `<video>` element or provider iframe, `currentTime` keeps advancing, and the box is drawn with a 192x108 picture (plus the 36px title strip of SPEC-CORE-203 on a fine pointer), its right edge 16px from the viewport's and its bottom edge 16px above the safe-area bottom, or 16px above the selection bar's top while that is shown, or 16px above the inspector sheet's peek strip while the sheet is at peek; the upload drawer overlaps the box in no position.
SPEC-CORE-200 I4. Close on any box removes the box and the player, and after the teardown's sends no progress or played-range send for that file follows. Play / pause toggles the player's paused state and leaves the box shown, with the button's accessible name `pause` while playing and `play` while paused. On a coarse or unknown pointer the progress line's width is `currentTime / duration` of the box's width within 2px once the clock has ticked; on a fine pointer it is the seek bar of SPEC-CORE-203.
SPEC-CORE-200 I7. Resizing the window across 768px while the box is shown keeps the same element and play state, and the box's picture becomes 320x180 at 768px or wider and 192x108 below, with the title strip of SPEC-CORE-203 below it on a fine pointer.
SPEC-CORE-200 I9. In every box, Litloft's controls and the browser's native controls are not drawn, the same element keeps playing, and they are drawn again after Restore; while Detached the player's keys act only as SPEC-CORE-203 I6 states. With the overlay sidebar, a menu scrim or a bottom menu open over the phone box, a tap at the box's position dismisses that surface and does not navigate.
SPEC-CORE-200 I3. A press on any web box outside play / pause, Close and, on a fine pointer, an enabled seek bar — the title strip of SPEC-CORE-203 included — native video and YouTube `.loft` alike (also in YouTube UI mode), navigates to the last URL that showed the file without `t` and `find`, and the player there keeps its element, its `currentTime` (within 0.5 s) and its play state; no press on the box reaches the player's own controls or the YouTube iframe.
SPEC-CORE-155 I10. On an Excel file, once focus is outside the grid (moved by a click or by a shortcut that focuses a field), keys and paste reach the focused element unchanged, and the app shortcuts fire with the grid clicked or not; while a mini player box is shown, Space with no keyboard focus (`:focus-visible`) toggles the box, as SPEC-CORE-203 I6 states.
SPEC-CORE-201 I1. On a file page in a browser with a boxable file's player attached and focus on the page (not in an editing element), pressing `i` pushes the same destination the swipe of SPEC-CORE-200 would (the most recent route this tab committed that is not a player page, else the file's folder), and afterwards the box the viewport's width and the pointer pick (a 192x108 picture below 768px, 320x180 at or above, plus the title strip of SPEC-CORE-203 on a fine pointer) is drawn with the same `<video>` element or provider iframe, its time (within 0.5 s) and its play state, playing or paused, for native video and YouTube `.loft` alike, on a fine and a coarse pointer alike.

## Checked, no action

- **Double-click for full screen from the box.** Dropped: a press restores, and full screen
  is one press away on the file's page.
- **Seeking on touch.** YouTube's iPad box shows its line for display only; a 3px target is
  too small for a finger and would take taps meant to restore.
- **A hover-only seek bar on a mouse.** The owner chose a bar that is always shown, as
  YouTube's desktop box does.
- **↑ / ↓ (60 s) in the box.** The owner asked for ← / → only; ↑ / ↓ scroll the page.
- **Hiding captions in the box.** The owner chose to keep them: they are part of the
  picture, the phone box draws them today, and hiding them would mean switching the
  viewer's track off and on.
- **Removing YouTube's own UI in the YouTube UI mode.** It is drawn inside the cross-origin
  iframe; removing it would change the addon's embed and reload the player. The owner
  accepted it under the restore target.
- **Seeking while dragging.** The owner chose a seek on release, as the file page's bar
  does, so a drag across a playing video is never recorded as watched.
- **Moving toasts clear of the web box.** They keep their place in a browser
  (SPEC-CORE-202 I5); only the upload drawer moves.
- **A rename of the boxed file while it is boxed.** The strip keeps the title registered
  when the session began; the next session reads the new one.
- **Keys forwarded out of an iframe.** Focus inside an iframe keeps its keys; nothing is
  forwarded.
- **A contract version bump for the native box's order.** The bridge does not change;
  either side works with the other's previous release.
- **The 320x180 box's stacking.** It stays `z-index: 40`; only the phone box sits under the
  phone toolbar's menus (SPEC-CORE-200 I9's last sentence stays scoped to the phone box).
- **Moving the box or resizing it by drag.** Not asked.
- **Audio in the box.** Still not boxed (SPEC-CORE-198).
