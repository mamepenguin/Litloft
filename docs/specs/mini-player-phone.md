# The mini player on a phone browser

SPEC-ID: SPEC-CORE-200

Approval: sha256:98dd51d777e96e07f3cb25d9b1350bf207180308be905e693c30c50ee42edc0e Yuichi Senga 2026-11-29

## Summary

SPEC-CORE-198 keeps a playing video or YouTube `.loft` going in a mini player after its
page is left, but only at a viewport 768px or wider. This change brings the mini player to
phone widths in a browser (Safari on an iPhone, Chrome on Android): a small box at the
bottom right that is tapped to return to the file's page, with close and play / pause
buttons, and a swipe down on the player that minimizes it into that box. It is for the
owner, who browses Litloft on a phone too. The iOS app (the native shell) follows in a
separate spec; it is unchanged here.

Agreed design: `docs/process/reviews/feature-mini-player-phone/design/` (artboards Main,
SelectionBar, Sheet, Swipe; agreed 2026-11-29 as
https://claude.ai/artifact/CbTDgcRoTA7udPhQCa6ptc). The phone box is 192x108, 16px from
the right edge and 16px above the safe-area bottom, `rounded-xl`, `bg-black`,
`shadow-card`, `ring-1 ring-bg-border`, `z-40`; at its top left a close button and a
play / pause button, each a 32px `bg-black/70` circle inside a 44px target, always shown;
a 3px progress line along its bottom edge in the accent color on a translucent white
track.

Decisions the owner made on 2026-11-29:

- The phone box is a small window at the bottom right (not a full-width bar). It cannot be
  dragged.
- A tap on the box (anywhere but its buttons) opens the file's page, as Restore does, and
  the video keeps playing there.
- A swipe down on the player on its file page minimizes it: the app opens the most recent
  page this tab showed that is not the page of a video, `.loft` or audio file (a list,
  search, home); with none, the file's folder. The video keeps playing in the box
  (YouTube-like; the owner's proposal). The page is opened by a new navigation, not by
  traversing history, so it never lands on another video by miscounting entries; its
  scroll position starts at the top, and Back afterwards returns to the file's page
  (owner's choice).
- At any width on a touch device (a tablet, a phone turned sideways), the swipe minimizes
  into the box of that width.
- The box sits above the selection bar and above the inspector sheet's peek strip; a sheet
  pulled to half or full covers it while playback continues.
- The overlay sidebar, a menu's scrim and the phone's bottom menus paint over the phone box,
  which keeps playing under them.
- In the phone box the player's own Litloft controls and the browser's native controls are
  not drawn; YouTube's own UI in YouTube UI mode stays drawn inside its iframe (removing it
  would reload the iframe).
- Turning a phone or tablet to landscape no longer enters full screen, anywhere (the page,
  the box, the iOS app): the owner retired the turn-to-landscape full screen, since phone
  users mostly keep rotation lock on. Full screen is entered by its button, a double tap
  where the player offers it, a swipe up or a pinch.
- The downward arrow on the Swipe artboard illustrates the gesture; nothing like it is drawn.
- The iOS app is a later, separate spec.

Decided by the author, shown to the owner with the design: the swipe needs 80px of mostly
vertical travel, as the existing swipe up into pseudo full screen does; a swipe down in
full screen still only leaves full screen; a swipe down minimizes a paused video too,
because the swipe asks for the box explicitly.

## Required items

### 1. Normal flow

Terms are SPEC-CORE-198's: boxable file, player page, session, playing, Pending, Detached.
A **phone viewport** is narrower than 768px.

Leaving the page (the SPEC-CORE-198 flow, now at every width in a browser):

1. At a phone viewport, leaving the page of a playing boxable file by a client-side
   navigation keeps it playing through Pending, as SPEC-CORE-198 step 3 says, and shows the
   phone box. The iOS shell still unmounts the player as today.
2. The gates of SPEC-CORE-198 step 3 apply unchanged except the width: a paused file stops,
   and audio, Vimeo, link-card and restricted-card pages stop.
3. The box's size follows the viewport while it is shown: 192x108 at a phone viewport,
   320x180 at 768px or wider; crossing 768px resizes it in place without remounting the
   player.

The phone box:

4. The player's own controls are neither drawn nor reachable in the phone box: Litloft's
   controls and the browser's native controls are not drawn (without rebuilding the player);
   YouTube's UI in YouTube UI mode stays drawn but is covered; a transparent button
   (`miniPlayerRestore`) over the whole frame takes every tap, the YouTube iframe's
   included; the player's gestures, its swipe into pseudo full screen included, do not
   act there. The player's keyboard shortcuts do not
   act in the phone box either, wherever focus is; Enter and Space on a focused box button
   (restore, close, play / pause) press it.
5. A tap on the box outside its two buttons does what Restore does (SPEC-CORE-198 step 5):
   it navigates client-side to the last URL that showed the file, without `t` and `find`,
   and the player attaches there with its time and play state.
6. Close stops playback and removes the box and the player, as SPEC-CORE-198's Close does.
   Play / pause toggles playback and shows the state it will change to (pause while
   playing, play while paused); the box stays.
7. The progress line shows `currentTime / duration` as a fraction of the box's width,
   updated as the player's clock ticks; with no finite duration it is empty.
8. Placement: 16px above the safe-area bottom; 16px above the selection bar's top while it
   is shown; 16px above the inspector sheet's peek strip while the sheet rests at peek.
   While the sheet is at half or full the box is not drawn, takes no focus and keeps
   playing; it is drawn again when the sheet returns to peek or closes. The upload drawer
   stays clear of the box in every position (peek strip, gap and box height included).
   The overlay sidebar and its backdrop, the menu scrims and the bottom-anchored phone
   menus paint over the phone box, so a tap on a scrim over the box dismisses the menu.

Swipe down to minimize:

9. In a browser (not the iOS shell), on a coarse pointer at any width, on the attached
   player of its file page with Litloft's controls, outside pseudo and system full screen,
   a single-finger swipe that travels 80px or more downward and more vertically than
   sideways, starting outside the scrub bar and the swipe-exempt panels
   (`[data-player-scrub]`, `[data-swipe-exempt]`), and not held back by a long press,
   minimizes the player:
   - Checked first, before anything navigates: the file is boxable and its controller is
     present. Otherwise the swipe does nothing.
   - The destination: Litloft remembers, in memory, the URL of the most recent route this
     tab committed that was not the page of a video, `.loft` or audio file (a route whose
     file record had not resolved when it was left counts as not known and is not
     remembered). The swipe pushes that URL client-side; with none remembered, it pushes the
     file's folder in its drive. Either way Back afterwards returns to the file's page and
     attaches the player there.
   - The session marks itself minimizing before it navigates. The first route commit after
     the swipe, within 1 second, ends the mark: the session goes through Pending as
     SPEC-CORE-198 step 3 says with the "playing" gate waived, so a paused file is boxed
     too and keeps its play state; SPEC-CORE-198's destination rules still decide (the
     remembered page is not a player page, so they end in the box). A route committing
     more than 1 second after the swipe finds no mark, and SPEC-CORE-198's gates apply to
     it as to any leave (a paused file then stops).
   - The swipe is not available where the frame does not receive the touch or Litloft's
     controls are not mounted: the browser-controls mode of a native video, YouTube UI
     mode, a YouTube ad and its in-page end screen (the iframe takes the pointer,
     SPEC-ADDON-168). There a swipe does what the frame or the iframe does today.
   - In the iOS shell the swipe does nothing.
10. A swipe down in pseudo or system full screen leaves full screen, as today, and does not
    minimize. A swipe up enters pseudo full screen, as today.

### 2. Failure cases

- As SPEC-CORE-198 §2 (stream or embed error inside the box, failed sends, full page loads,
  a failing destination, a failing trash or purge call).
- The remembered page now fails to load: the box is shown over its failure view.
- The route commits more than 1 second after the swipe: as any leave (step 9).
- A tap on the box whose Restore URL no longer shows the file: as SPEC-CORE-198 §2.

### 3. States

SPEC-CORE-198's table holds with these changes:

| State | Change |
|---|---|
| Attached | Left also by the swipe of step 9, when its navigation commits (→ Pending, whatever the play state) |
| Pending | Entered at every width in a browser; still never in the iOS shell; "mounted, playing" becomes "mounted, playing, or paused when entered by the swipe" |
| Detached | Drawn as the phone box at a phone viewport, as the 320x180 box otherwise; not drawn while the inspector sheet is at half or full |

The phone box's play / pause is the player's own state; the session stays Detached.

### 4. Data read and written

As SPEC-CORE-198 §4: today's progress and played-range requests for the session's file, no
new request on detach, attach, swipe or tap. The `bottomChrome` store's mini-player entry
gains the box's current height (108 or 180) so the upload drawer clears either size. No
table, column, endpoint, event or storage key is added. Whether this tab reached the file
page from another Litloft page is held in memory only.

### 5. External services

As SPEC-CORE-198 §5. The YouTube iframe is covered by the box's tap layer in the phone box
and is not reloaded.

### 6. Authorization

Unchanged (SPEC-CORE-198 §6).

### 7. Effect on existing features

- `useFullscreen`'s touch handling (swipe up to enter, swipe down and pinch to leave) is
  unchanged; the new swipe down acts only outside full screen on the attached player, and a
  long press (the speed boost) still holds every swipe back, as `suppressSwipe` does today.
  It never acts for `EpubPreview` (no layer session) or in the iOS shell.
- The turn-to-landscape full screen is removed for every caller of `useFullscreen` (the
  browser's video and `.loft` players, the iOS shell's player, EPUB already off). Leaving a
  full screen by turning back to portrait goes with it.
- On a tablet or a turned phone (768px or wider, coarse pointer), a swipe down outside full
  screen now minimizes into the 320x180 box; before, it did nothing.
- The touch layout's single tap (show / hide the controls) and double tap (±10 s) on the
  file page are unchanged; a swipe is told apart by its travel, as today.
- The selection bar, the inspector sheet and the upload drawer keep their own placement;
  only the box moves.
- The keyboard rules of SPEC-CORE-198 (I6, as revised below) hold in the 320x180 box; in
  the phone box the player's keys act nowhere, and with focus on a
  box button, Enter and Space press it.
- SPEC-CORE-198's 320x180 box at 768px or wider is unchanged, its controls included.
- No addon file is edited; no slot, prop or name changes.

### 8. Error behavior

As in §2. No new message text: the buttons reuse `miniPlayerClose`, the player's `play`
and `pause` labels, and the tap layer `miniPlayerRestore`. No logging is added.

### 9. User-visible behavior

- On a phone browser, leaving a playing video or YouTube `.loft` keeps it playing in a small
  box at the bottom right. Tapping it returns to the file's page.
- The box has a close button, a play / pause button and a progress line, always visible.
- A swipe down on the video on its page minimizes it into the box and goes back past the
  video pages to the page the viewer came from (a list, search, home), or to the file's
  folder.
- The box moves above the selection bar and the inspector sheet's strip, and hides while
  the sheet is pulled up.
- User docs: `docs/user-guide/viewers-and-players.md` (the "Mini player" bullet: phones
  too, tap to return, swipe down to minimize).

### 10. Non-functional

- No extra request per navigation, swipe or tap (§4).
- The progress line updates from the existing media clock, with no extra timer.
- One player at most, as today.

## Touch points

- `frontend/src/components/player/layer/PlayerLayer.tsx`,
  `frontend/src/components/player/layer/PlayerLayerContext.ts`,
  `frontend/src/components/player/layer/MiniPlayerBoxContext.tsx` (width gate, phone box,
  tap layer, buttons, progress line, sheet placement, minimize)
- `frontend/src/components/player/hooks/useFullscreen.ts` (the swipe down outside full
  screen hands off to minimize; the turn-to-landscape full screen is removed)
- `frontend/src/components/VideoPlayer.tsx`, `frontend/src/components/player/ShellVideoPlayer.tsx`,
  `frontend/src/components/epub/EpubPreview.tsx` (the `autoRotateEnabled` option goes away;
  the media_import `YouTubeEmbed` still passes it and it is ignored, so no addon edit)
- `frontend/src/components/AppShell.tsx` (remembers, in memory, the URL of the most recent
  committed route that is not a player page)
- `frontend/src/components/player/MediaControls/MediaControlsContainer.tsx`,
  `frontend/src/components/VideoPlayer.tsx` (not drawing Litloft's and the browser's
  controls in the phone box)
- `frontend/src/components/Sidebar.tsx`, `frontend/src/components/DismissScrim.tsx`,
  `frontend/src/components/SortButton.tsx`, `frontend/src/components/ToolbarMenu.tsx` (read:
  the tiers that paint over the phone box)
- `frontend/src/lib/navigationKind.ts` (read: the traversal mark the attach already uses)
- `frontend/src/lib/bottomChrome.ts`, `frontend/src/components/UploadProgress.tsx`
- `frontend/src/components/MobileInspectorSheet.tsx` (read: publishes the sheet state)
- `frontend/src/components/SelectionBar.tsx` (read)
- `frontend/src/lib/mediaClock.ts` (read: the progress line)
- `frontend/src/app/globals.css`
- Unit tests beside the layer (`frontend/src/components/player/layer/__tests__/`),
  `frontend/src/__tests__/uploadDrawerPlacement.test.tsx`,
  `frontend/src/components/player/hooks/__tests__/` for the swipe hand-off.
- Real-browser tests: new phone cases in `frontend/e2e-components/` at Pixel 5 width (and
  iPhone width where the config has one), registered in
  `frontend/e2e-components/spec-viewport.spec.ts`, using the SPEC-CORE-198 fixture
  (`frontend/e2e-components/fixtures/miniPlayerBox.tsx`) or a phone variant of it.
- R-5 in iOS Simulator Safari and a phone-width Chrome: native video and YouTube `.loft`,
  leaving, tapping, close, play / pause, swipe down, sheet and selection bar placement.
- `docs/user-guide/viewers-and-players.md` (the Mini player bullet: phones and tablets,
  tap to return, swipe down to minimize; the Gestures bullet, line 101: swipe up or pinch
  for full screen, swipe down to leave it or, outside full screen, to minimize),
  `docs/user-guide/keyboard-shortcuts.md` (the touch row, line 280: swipe up or pinch
  enters full screen, swipe down leaves it, and outside full screen minimizes into the mini
  player; turning the phone no longer enters full screen),
  `docs/user-guide/ios-app.md` (line 37: the gestures are the browser's except that a swipe
  down outside full screen does nothing in the app)
- Rules passed through: `.claude/rules/design-decisions.md` (watch history),
  `.claude/rules/frontend-conventions.md`, `DESIGN.md`.

No protected path is edited.

## Invariants

I1. At 390x844 and 393x851 in a browser, a client-side navigation from the page of a
playing boxable file (native video and YouTube `.loft`) to a page that is not a player page
keeps the same `<video>` element or provider iframe, `currentTime` keeps advancing, and the
box is drawn 192x108 with its right edge 16px from the viewport's and its bottom edge 16px
above the safe-area bottom, or 16px above the selection bar's top while that is shown, or
16px above the inspector sheet's peek strip while the sheet is at peek; the upload drawer
overlaps the box in no position.

I2. With the box shown and the inspector sheet at half or full, no pixel of the box is
painted and no element in it takes focus, and `currentTime` keeps advancing if it was
playing; back at peek the box is drawn with the same element.

I3. A tap on the phone box outside its buttons, native video and YouTube `.loft` alike
(also in YouTube UI mode), navigates to the last URL that showed the file without `t` and
`find`, and the player there keeps its element, its `currentTime` (within 0.5 s) and its
play state; no tap on the box reaches the player's own controls or the YouTube iframe.

I4. Close on the phone box removes the box and the player, and after the teardown's sends no
progress or played-range send for that file follows. Play / pause toggles the player's
paused state and leaves the box shown, with the button's accessible name `pause` while
playing and `play` while paused. The progress line's width is
`currentTime / duration` of the box's width within 2px once the clock has ticked.

I5. In a browser on a coarse pointer at any width, a single-finger swipe of at least 80px
down and more vertical than sideways on the attached player with Litloft's controls,
outside full screen, starting off the scrub bar, pushes the URL of the most recent route
this tab committed that was not the page of a video, `.loft` or audio file (A list → B
video → C video → D video, swiped on D, pushes A's URL), and with none pushes the file's
folder; Back afterwards returns to the file's page with the same element attached.
Afterwards the box (192x108 below 768px, 320x180 at or above) is drawn with the same
element, time and play state, playing or paused, and no frame draws the box while the
swiped file's page is still shown. A swipe of 79px, a mostly sideways swipe, one starting
on the scrub bar, one during a long press, one on a page whose file is not boxable, one in
the browser-controls mode, and any swipe in the iOS shell change neither the URL nor the
player.

I6. In pseudo or system full screen a swipe down leaves full screen and does not minimize;
a swipe up outside full screen still enters pseudo full screen.

I7. Resizing the window across 768px while the box is shown keeps the same element and
play state, and the box becomes 320x180 at 768px or wider and 192x108 below.

I8. In the iOS shell no box is drawn at any width, the player unmounts on leaving its page,
and a swipe down on the player changes neither the URL nor the player, as before this
change.

I9. In the phone box, Litloft's controls and the browser's native controls are not drawn,
the same element keeps playing, and they are drawn again after Restore; space, the arrow keys, `m`, `f` and `p` change
nothing on the boxed player wherever focus is. With the overlay sidebar, a menu scrim or a
bottom menu open over the box, a tap at the box's position dismisses that surface and does
not navigate.

I10. On a coarse pointer, turning the viewport between portrait and landscape while a video
or YouTube `.loft` plays, on its page, in the box of either size, and in the iOS shell,
enters no full screen (`document.fullscreenElement` stays null and no pseudo-full-screen
frame is drawn) and leaves a full screen the viewer entered as it was.

## Revises

SPEC-CORE-198 I2. At 1280x800 and 1440x900 in a browser, a client-side navigation from the page of a playing boxable file (native video and YouTube `.loft`) to a page that is not a player page keeps the same `<video>` element or provider iframe: `currentTime` keeps advancing across the navigation, no new stream request starts at byte 0, and the box is drawn 320x180 with its right edge 16px from the viewport's and its bottom edge 16px above the safe-area bottom, or 16px above the selection bar's top while that is shown; the upload drawer overlaps the box in neither position. Leaving from pseudo or system full screen ends with the box drawn and `document.fullscreenElement` null, and full screen entered from the box (a double click, the browser's controls) ends with the same box, element and play state. The box is 320x180 in the browser-controls and YouTube UI modes too. Below 768px the box is the phone box of SPEC-CORE-200.
SPEC-CORE-198 I3. A navigation away from a boxable file's page while it is paused (other than by the swipe of SPEC-CORE-200), or in the iOS shell, and any navigation away from an audio, Vimeo, link-card or restricted-card page, leaves no box and no mounted `<video>` or provider iframe for that file.
SPEC-CORE-198 I6. While the session is Pending or Detached and focus is outside the box, pressing space, an arrow key, `m`, `f` or `p` outside an editing element changes neither the play state, the time, the mute nor the full screen of the session's player, for native video and for the YouTube `.loft` alike, the shortcut sheet lists none of the player's keys, and the media session's `nexttrack` and `previoustrack` actions are unset; in the 320x180 box, with focus on the box's frame, space toggles play and the arrow keys and `p` act as on its page, while in the phone box of SPEC-CORE-200 the player's keys act nowhere and Enter or Space press the focused box button. With focus outside the box, space and the arrow keys do on the page exactly what they do with no session (the file grid's arrow keys, the page's own contexts, the browser's scrolling). Once attached again, the shortcuts and the handlers the player asked for are back.
SPEC-CORE-198 I9. A destination that fails to load, and a navigation whose destination file record is still being read, never draw the session's player over that page: it is drawn nowhere while Pending, and the box is drawn no later than 1 second after the slot unmounted, or, when an inspector sheet stands at half or full at that moment, no later than 1 second after it returns to peek or closes (SPEC-CORE-200). A file ending in the box, and the media keys' next / previous while Pending or Detached, select no next item and change no URL, from every queue kind.
SPEC-CORE-140 I6. In the pointer and compact layouts, the −10 / +10 buttons and the `useVideoShortcuts` arrow keys reveal the whole bar, and the arrow keys still seek by 10 and 60 seconds, except while the player is in the mini player of SPEC-CORE-198 and focus is outside the box, and except in the phone box of SPEC-CORE-200, where the arrow keys do not reach it wherever focus is.
SPEC-CORE-198 I11. In the 320x180 box, Close and Restore are shown while the pointer is over the box or focus is inside it, and they are always shown while a provider iframe takes the pointer itself with no Litloft controls over it (YouTube UI mode), since hover over a cross-origin iframe does not reach the page; in the phone box of SPEC-CORE-200, close and play / pause are always shown.

## Checked, no action

- **The iOS app.** A separate spec (owner's choice): the native player surface has to follow
  the box through `SurfacePlacement` / `VideoSurface`, and the shell has to use the layer.
- **Dragging the box.** Not in this phase (owner's choice); the box avoids the selection bar
  and the sheet by itself.
- **A full-width bar like the YouTube app.** Rejected by the owner in favour of the small
  window.
- **Traversing history to the earlier page.** Rejected by the owner for the push: Litloft
  adds entries of its own (the pseudo-full-screen marker, the unsaved-edit guard) and a
  traversal cannot read its own position on every phone browser, so counting entries could
  land on another video and stop playback. The pushed page starts scrolled to the top.
- **The Navigation API** would give the history position, but not on iOS before 26; a
  second mechanism for those was declined.
- **`emptyTrash`, the queue overlay and other phone surfaces** not named in step 8 keep
  their own tiers; only the named ones were checked against the phone box.
- **The turn-to-landscape full screen** is removed (owner's decision), so a turned phone's
  320x180 box and the page behave alike; no width special case remains.
- **The touch layout in the 320x180 box on a coarse pointer at 768px or wider** (a tablet)
  stays as SPEC-CORE-198 says; the tap-to-restore layer is for the phone box only.
- **Earlier invariants.** SPEC-CORE-198's other invariants (I1, I4–I10, the I8 revision)
  hold at every width; SPEC-CORE-194's hold on the file page; the swipe into pseudo full
  screen and its exits (useFullscreen) are kept by I6.
- **Backend, iOS, `mcp-server/` and addons.** Untouched.
