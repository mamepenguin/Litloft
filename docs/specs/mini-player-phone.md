# The mini player on a phone browser

SPEC-ID: SPEC-CORE-200

Approval:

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
- A swipe down on the player on its file page minimizes it: the app goes to the previous
  page when the viewer came from a page of Litloft in this tab, otherwise to the file's
  folder, and the video keeps playing in the box.
- The box sits above the selection bar and above the inspector sheet's peek strip; a sheet
  pulled to half or full covers it while playback continues.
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

4. The player's own controls are not reachable in the phone box: a transparent layer over
   the whole frame takes every tap, the YouTube iframe's included, and the player's
   gestures, its swipe into pseudo full screen included, do not act there.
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
   stays clear of the box in every position.

Swipe down to minimize:

9. On a coarse pointer, on the attached player of its file page, outside pseudo and system
   full screen, a single-finger swipe that travels 80px or more downward and more
   vertically than sideways, starting outside the scrub bar and the swipe-exempt panels
   (`[data-player-scrub]`, `[data-swipe-exempt]`), minimizes the player:
   - if this tab reached the file page by a client-side navigation from another page of
     Litloft, the app goes back one history entry; otherwise it navigates client-side to
     the file's folder in its drive;
   - the session goes to Detached and the box is shown on the destination, whether the
     file was playing or paused, keeping its time and play state;
   - for a file that is not boxable, the swipe does nothing.
10. A swipe down in pseudo or system full screen leaves full screen, as today, and does not
    minimize. A swipe up enters pseudo full screen, as today.

### 2. Failure cases

- As SPEC-CORE-198 §2 (stream or embed error inside the box, failed sends, full page loads,
  a failing destination, a failing trash or purge call).
- The previous history entry is a Litloft page that now fails to load: the box is shown over
  its failure view.
- The swipe's navigation lands on the same file's page (the previous entry showed the same
  file): the player attaches there, as SPEC-CORE-198 step 8 says; no box is drawn.
- A tap on the box whose Restore URL no longer shows the file: as SPEC-CORE-198 §2.

### 3. States

SPEC-CORE-198's table holds with these changes:

| State | Change |
|---|---|
| Attached | Left also by the swipe of step 9 (→ Detached, whatever the play state; the destination's slot, if it shows the same file, attaches it again) |
| Pending | Entered at every width in a browser; still never in the iOS shell |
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
- The touch layout's single tap (show / hide the controls) and double tap (±10 s) on the
  file page are unchanged; a swipe is told apart by its travel, as today.
- The selection bar, the inspector sheet and the upload drawer keep their own placement;
  only the box moves.
- The keyboard rules of SPEC-CORE-198 (I6) hold on a phone with a keyboard; with focus on a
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
- A swipe down on the video on its page minimizes it into the box and goes back to the
  previous page, or to the file's folder.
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
  screen hands off to minimize)
- `frontend/src/components/AppShell.tsx` (whether this tab reached the page from another
  Litloft page)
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
- `docs/user-guide/viewers-and-players.md`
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

I5. On a coarse pointer, a single-finger swipe of at least 80px down and more vertical than
sideways on the attached player outside full screen, starting off the scrub bar, goes back
one history entry when the tab reached the page from another Litloft page, and otherwise to
the file's folder; afterwards the box is drawn with the same element, time and play state,
playing or paused. A swipe of 79px, a mostly sideways swipe, one starting on the scrub bar,
one during a long press, and one on a page whose file is not boxable change neither the URL
nor the player.

I6. In pseudo or system full screen a swipe down leaves full screen and does not minimize;
a swipe up outside full screen still enters pseudo full screen.

I7. Resizing the window across 768px while the box is shown keeps the same element and
play state, and the box becomes 320x180 at 768px or wider and 192x108 below.

I8. In the iOS shell no box is drawn at any width, and the player unmounts on leaving its
page, as before this change.

## Revises

SPEC-CORE-198 I2. At 1280x800 and 1440x900 in a browser, a client-side navigation from the page of a playing boxable file (native video and YouTube `.loft`) to a page that is not a player page keeps the same `<video>` element or provider iframe: `currentTime` keeps advancing across the navigation, no new stream request starts at byte 0, and the box is drawn 320x180 with its right edge 16px from the viewport's and its bottom edge 16px above the safe-area bottom, or 16px above the selection bar's top while that is shown; the upload drawer overlaps the box in neither position. Leaving from pseudo or system full screen ends with the box drawn and `document.fullscreenElement` null, and full screen entered from the box (a double click, the browser's controls) ends with the same box, element and play state. The box is 320x180 in the browser-controls and YouTube UI modes too. Below 768px the box is the phone box of SPEC-CORE-200.
SPEC-CORE-198 I3. A navigation away from a boxable file's page while it is paused (other than by the swipe of SPEC-CORE-200), or in the iOS shell, and any navigation away from an audio, Vimeo, link-card or restricted-card page, leaves no box and no mounted `<video>` or provider iframe for that file.
SPEC-CORE-198 I11. In the 320x180 box, Close and Restore are shown while the pointer is over the box or focus is inside it, and they are always shown while a provider iframe takes the pointer itself with no Litloft controls over it (YouTube UI mode), since hover over a cross-origin iframe does not reach the page; in the phone box of SPEC-CORE-200, close and play / pause are always shown.

## Checked, no action

- **The iOS app.** A separate spec (owner's choice): the native player surface has to follow
  the box through `SurfacePlacement` / `VideoSurface`, and the shell has to use the layer.
- **Dragging the box.** Not in this phase (owner's choice); the box avoids the selection bar
  and the sheet by itself.
- **A full-width bar like the YouTube app.** Rejected by the owner in favour of the small
  window.
- **Swipe down on a page reached by Back.** The swipe goes back one entry whenever this tab
  came from another Litloft page, so it can land on the page the viewer came from either
  way; the Back / Forward rule for `t` (SPEC-CORE-198 I7) applies to the attach, not here.
- **Phone landscape.** A phone in landscape is often 768px or wider and gets the 320x180
  box; below that, the phone box. No special case.
- **The touch layout in the 320x180 box on a coarse pointer at 768px or wider** (a tablet)
  stays as SPEC-CORE-198 says; the tap-to-restore layer is for the phone box only.
- **Earlier invariants.** SPEC-CORE-198's other invariants (I1, I4–I10, the I8 revision)
  hold at every width; SPEC-CORE-194's hold on the file page; the swipe into pseudo full
  screen and its exits (useFullscreen) are kept by I6.
- **Backend, iOS, `mcp-server/` and addons.** Untouched.
