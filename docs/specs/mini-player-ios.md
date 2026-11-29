# The mini player in the iOS app

SPEC-ID: SPEC-CORE-202
SPEC-ID: SPEC-IOS-003

Approval:

## Summary

The browser keeps a playing video in a mini player after its page is left (SPEC-CORE-198,
200, 201). The iOS app does not: its video is a native `AVPlayerLayer` drawn beneath a
transparent web view, and leaving the file page unmounts the page's `ShellVideoPlayer`,
whose cleanup unloads the native player. This change brings the mini player to the app:

- SPEC-CORE-202 (the page): in the app the player layer keeps the shell player mounted
  across client-side navigation, as in the browser, so the native player is not unloaded;
  leaving, the swipe down and the `i` key minimize it, and Restore returns it, with the
  browser's rules. A YouTube `.loft` uses the browser's web box.
- SPEC-IOS-003 (the app): while a native video is boxed, the app draws it in a native box
  ABOVE the web view, at the phone box's place and size, with native close, play / pause
  and progress line, and a tap that restores; the box hides while the page reports an
  overlay; leaving the app from the box enters Picture-in-Picture as from the file page.

It is for the owner, who uses the iOS app on an iPhone and an iPad.

Agreed design: the phone box of SPEC-CORE-200
(`docs/process/reviews/feature-mini-player-phone/design/`), drawn natively with the same
size, place, corners, buttons and progress line; at a width of 768pt or more the 320x180
box of SPEC-CORE-198 with the same native buttons. Nothing new is drawn on the page.

Decisions the owner made on 2026-11-29:

- The native video's box is a native view drawn above the web view, looking and acting as
  the browser's phone box (rejected: iOS's own Picture-in-Picture window as the box).
- Leaving the app while a native video is boxed enters Picture-in-Picture automatically, as
  from the file page today; coming back closes it and shows the box again.
- While the overlay sidebar, a menu, a dialog or an inspector sheet at half or full is open,
  the native box is hidden and keeps playing; it is drawn again when they close.
- A YouTube `.loft` in the app uses the web box, like the browser; it does not keep playing
  once the app is left (as today).
- The swipe down and the `i` key work in the app; the box's size follows the width.

## Required items

### 1. Normal flow

Terms are SPEC-CORE-198's, 200's and 201's. The **shell** is the iOS app; a **shell video**
is a native video played by the app's `AVPlayer` through `ShellVideoPlayer`; the **native
box** is the app's view that draws it while Detached.

Page (SPEC-CORE-202):

1. In the shell with contract version 5 or later, the player layer is enabled, as in the
   browser. A shell video's `ShellVideoPlayer` and a `.loft`'s `LoftPlayer` are held by the
   session, so a client-side navigation away does not unmount them: no `media.unload` is
   sent, and the same `loadId` keeps being used.
2. While Attached, a shell video's picture is placed exactly as today (scroll-invariant
   geometry measured from the slot, the frame's ancestors kept transparent, the app
   following scroll each display frame): nothing about the attached player changes, and
   scrolling sends no extra `media.surface` message.
3. Leaving, the swipe down and the `i` key work as in the browser (SPEC-CORE-198 step 3,
   200 step 9, 201): the same gates (a paused file stops on a plain leave; audio, Vimeo,
   link and restricted cards stop), the same destination, Pending, then Detached.
4. When a shell video becomes Detached, the page stops sending a surface geometry and makes
   no hole, and sends `media.box {loadId, box}` with the box's size and its distance from
   the right edge and the bottom (as the browser places its box: 16pt from the right, 16pt
   above the safe area, the selection bar or the inspector sheet's peek strip; 192x108
   below 768pt of width, 320x180 at or above). It sends the message again when any of
   those change, and `media.box {loadId, box: null}` when the session attaches again or
   closes.
5. While a shell video is Detached and an overlay is open (the overlay sidebar, a menu
   with its scrim, a bottom menu, an `aria-modal` dialog or sheet, the inspector sheet at
   half or full, a full-screen viewer), the page sends `media.box.hidden {loadId,
   hidden: true}`, and `false` when none is open.
6. A YouTube `.loft` in the shell is boxed by the web layer as in the browser (the phone
   box with its web buttons); no `media.box` message is sent for it.
7. When the native box reports a tap, the page does Restore (SPEC-CORE-198 step 5); when it
   reports close, the page does Close (the session ends, `media.unload` is sent). Play /
   pause from the native box is the app's own and reaches the page through `media.state`.

App (SPEC-IOS-003):

8. On `media.box` with a box for the current `loadId`, the app moves the video view above
   the web view, at that size and position, with 12pt corners, and draws over it: a close
   button and a play / pause button at its top left (32pt circles in 44pt targets, as the
   design), and a 3pt progress line along the bottom from the player's own time. The video
   keeps playing on the same `AVPlayer` item; nothing is reloaded.
9. A tap on the native box outside its buttons sends `box.tap {loadId}`; close sends
   `box.close {loadId}`; play / pause toggles the player and reports `media.state` as any
   play or pause does.
10. While `media.box.hidden` is true, the native box is not drawn and takes no touches;
    playback continues.
11. On `media.box` with `null`, the app returns the video view beneath the web view and
    resumes following the page's surface geometry when it comes.
12. Leaving the app while the native box is playing enters Picture-in-Picture
    automatically, as from the file page; coming back closes it and draws the native box
    again (not the page frame).
13. A system back swipe does not move the native box.
14. A full navigation (Lock, a reload, a content-process restart) stops playback as today.

### 2. Failure cases

- An older app (contract version below 5): the page keeps today's shell behaviour: no
  layer, leaving the page stops playback, the swipe and `i` do nothing (SPEC-CORE-200 I8,
  201 I4 as they stand).
- A `media.box` or `media.box.hidden` with a stale `loadId`: ignored by the app.
- A `box.tap` or `box.close` for a `loadId` that is not the session's: ignored by the page.
- The page is suspended while the app is away: on return the app keeps the box as it was
  and the page re-reports its box state.
- As SPEC-CORE-198 §2 and 200 §2 otherwise.

### 3. States

SPEC-CORE-198's session states hold in the shell. The app adds, for a shell video:

| App state | Video view | Entered by | Left by |
|---|---|---|---|
| Inline | beneath the web view, following the surface geometry | load; `media.box null` | `media.box` with a box |
| Boxed | above the web view at the box, native buttons | `media.box` with a box | `media.box null`; unload; full navigation |
| Boxed, hidden | above, not drawn | `media.box.hidden true` while Boxed | `media.box.hidden false`; `media.box null`; unload |
| Picture-in-Picture | system window | leaving the app while Inline or Boxed and playing | coming back (to the state left) ; unload |

### 4. Data read and written

No server request is added. Progress and played ranges keep going through the page from
`media.state`, for the session's file, as today (the page stays mounted). Bridge messages
added: page → app `media.box`, `media.box.hidden`; app → page `box.tap`, `box.close`. The
shell contract version becomes 5, with the new messages in
`frontend/src/lib/__tests__/fixtures/shell-contract.json`. No storage key.

### 5. External services

None new. A YouTube `.loft` loads its iframe as today.

### 6. Authorization

Unchanged. Bridge messages are accepted as today (main frame, same origin).

### 7. Effect on existing features

- `AppShell` enables the player layer in a version-5 shell; `PlayerLayerContext`'s shell
  gates (`canMinimize`, `canBox`) allow the shell.
- `useShellMedia` no longer unloads on a navigation while the session holds the player; it
  still unloads on Close, on a file change and on a full navigation.
- `useShellSurface` measures the slot, not the fixed layer frame, so `openHole` treats the
  attached frame as in flow and never hides the page.
- The app's `VideoSurface` gains the boxed placement; inline placement, PiP from inline,
  background audio and the back-swipe following stay as they are for Inline.
- Rotation does not enter full screen anywhere (SPEC-CORE-200 I10) and is not affected.
- No addon file is edited.

### 8. Error behavior

No new message text: the native buttons use the strings of the web box
(`miniPlayerClose`, the player's play / pause, `miniPlayerRestore`), localized by the app
from its own strings with the same wording.

### 9. User-visible behavior

- In the app, leaving a playing video, swiping it down or pressing `i` keeps it playing in
  the small box at the bottom right; tapping it returns to the file's page.
- The box has close, play / pause and a progress line, as in the browser.
- Leaving the app while it is in the box continues in Picture-in-Picture.
- The box hides while the sidebar, a menu, a dialog or a raised sheet is open.
- User docs: `docs/user-guide/ios-app.md` (lines that say leaving the file's page stops
  playback and that the app has no mini player: replaced by the mini player's behaviour),
  `docs/user-guide/viewers-and-players.md` (the Mini player bullet: also in the iOS app).

### 10. Non-functional

- No per-frame bridge message while scrolling, Attached or Detached; a box message only on
  a change.
- One `AVPlayer` item at most; no reload on detach, attach or restore.

## Touch points

- Page: `frontend/src/components/AppShell.tsx`,
  `frontend/src/components/player/layer/PlayerLayer.tsx`,
  `frontend/src/components/player/layer/PlayerLayerContext.ts`,
  `frontend/src/components/player/ShellVideoPlayer.tsx`,
  `frontend/src/hooks/useShellMedia.ts`, `frontend/src/hooks/useShellSurface.ts`,
  `frontend/src/lib/shellSurface.ts`, `frontend/src/lib/nativeBridge.ts`,
  `frontend/src/lib/nativeMedia.ts`, `frontend/src/lib/bottomChrome.ts` (read: the box's
  place), `frontend/src/lib/__tests__/fixtures/shell-contract.json`
- App: `ios/Litloft/Bridge/ShellBridge.swift` (contract version 5),
  `ios/Litloft/Bridge/ShellMessage.swift`, `ios/Litloft/Media/MediaPlayer.swift`,
  `ios/Litloft/Media/VideoSurface.swift`, `ios/Litloft/Media/SurfacePlacement.swift`,
  `ios/Litloft/Media/PictureInPicture.swift`, a new native box view under
  `ios/Litloft/Media/`, `ios/Litloft/Web/WebView.swift` (read), the app's string catalogue
- Tests: `ios/LitloftTests/` (box placement, buttons and their messages, hidden, PiP from
  the box, back swipe, stale `loadId`, contract), `frontend/src/lib/__tests__/` and the
  layer's and shell player's unit tests with the shell stub (`frontend/src/test/shellStub.ts`),
  e2e-components cases for the page side with a shell stub if the fixture allows.
- R-5: iOS Simulator (an iPhone and an iPad) with a build of this tree, driven with idb:
  box, restore, close, play / pause, hidden under overlays, swipe, rotation; PiP and
  background on a real device are agent_cannot_verify.
- `docs/user-guide/ios-app.md`, `docs/user-guide/viewers-and-players.md`
- Rules passed through: `.claude/rules/design-decisions.md` (watch history),
  `.claude/rules/frontend-conventions.md`, `DESIGN.md`.

No protected path is edited.

## Invariants

I1. In a version-5 shell, a client-side navigation from the page of a playing shell video to
a page that is not a player page sends no `media.unload`, keeps the same `loadId` and
`AVPlayer` item (no new `media.load`, no reload), and ends with the native box drawn above
the web view at 192x108 (iPhone portrait) or 320x180 (768pt or wider), 16pt from the right
and 16pt above the safe area, with the playback time continuing.

I2. While Attached in a version-5 shell, the picture matches the frame on every display
frame while the page or a scroller scrolls, as before this change, no `media.surface` is
sent by scrolling alone, and no element of the page outside the frame's ancestors is made
transparent or hidden.

I3. A tap on the native box outside its buttons restores to the last URL that showed the
file without `t` and `find`, with the same item, its time (within 0.5 s) and its play
state, and the video back beneath the web view in the page's frame; close removes the box,
sends `media.unload`, and nothing more is sent for that file; play / pause toggles the
player, the box stays, and the progress line follows the player's time.

I4. While the overlay sidebar, a menu, an `aria-modal` dialog or sheet, or the inspector
sheet at half or full is open over a page with a native box, the box is not drawn and takes
no touches, and playback continues; when they close, the box is drawn again with the same
item.

I5. Leaving the app while a native box is playing enters Picture-in-Picture with the same
item and keeps playing; coming back closes Picture-in-Picture and draws the native box, not
the page frame.

I6. A YouTube `.loft` in a version-5 shell is boxed by the web layer exactly as in the
browser's phone box (same iframe, no reload, tap restores), and no `media.box` message is
sent for it.

I7. In a shell below version 5, every behaviour is as before this change: leaving the page
stops playback, no box is drawn, and the swipe and `i` change neither the URL nor the
player.

I8. A `media.box`, `media.box.hidden`, `box.tap` or `box.close` carrying a `loadId` other
than the current one changes nothing on either side; a full navigation stops playback and
removes any box.

I9. During a system back swipe the native box does not move.

## Revises

SPEC-CORE-194 I1. While a video or `.loft` file page is open in a browser, the document holds exactly one `<video>` element or provider iframe for it, rendered by the layer outside the slot. After a file-to-file change it holds exactly one, of the new file; the old file's last progress and played-range sends carry the old file's id and are sent before the new file's `GET /progress`. In a shell below contract version 5 and outside the layer's provider the player is inside the slot; in a version-5 shell the layer holds the shell player, whose picture is the app's native layer placed from the slot (SPEC-CORE-202).
SPEC-CORE-198 I3. A navigation away from a boxable file's page while it is paused (other than by the swipe of SPEC-CORE-200 or the `i` key of SPEC-CORE-201), or in a shell below contract version 5, and any navigation away from an audio, Vimeo, link-card or restricted-card page, leaves no box and no mounted `<video>` or provider iframe for that file.
SPEC-CORE-200 I8. In a shell below contract version 5 no box is drawn at any width, the player unmounts on leaving its page, and a swipe down on the player changes neither the URL nor the player, as before this change; a version-5 shell follows SPEC-CORE-202.
SPEC-CORE-200 I5. In a browser or a version-5 shell on a coarse pointer at any width, a single-finger swipe of at least 80px down and more vertical than sideways on the attached player with Litloft's controls, outside full screen, starting off the scrub bar, pushes the URL of the most recent route this tab committed that was not the page of a video, `.loft` or audio file (A list → B video → C video → D video, swiped on D, pushes A's URL), and with none pushes the file's folder; Back afterwards returns to the file's page with the same element attached. Afterwards the box (192x108 below 768px, 320x180 at or above) is drawn with the same element, time and play state, playing or paused, and no frame draws the box while the swiped file's page is still shown. A swipe of 79px, a mostly sideways swipe, one starting on the scrub bar, one during a long press, one on a page whose file is not boxable, one in the browser-controls mode, and any swipe in a shell below version 5 change neither the URL nor the player.
SPEC-CORE-201 I4. `i` changes neither the URL nor the player, and is not consumed, when focus is in an input, a textarea, a select or a content-editable element; with the platform's primary modifier or Alt held; for a repeated keydown of a held `i` (a held `i` acts exactly once); while an `aria-modal` dialog or sheet, a header menu or the player's settings panel is open; on the page of an audio, Vimeo, link-card or restricted-card file, or before its controller exists; while the session is Pending; and in a shell below contract version 5. With the overlay sidebar open, and in pseudo or system full screen, it acts.

## Checked, no action

- **iOS's own Picture-in-Picture window as the box.** Rejected by the owner: a different look
  from the browser, and the simulator has no Picture-in-Picture to check it.
- **Drawing the native box beneath the page.** The page under the box is opaque (a list),
  so the picture would show only through a hole that hides page content.
- **Overlays painting over the native box**, as in the browser. Not possible above the web
  view; the box hides instead (owner's choice).
- **Background playback and PiP for a YouTube `.loft`.** Not possible from a web iframe
  (as today); the web box plays only while the app is open.
- **A drag to move the box.** Not in the browser either.
- **Earlier shell review records** (`docs/developer-guide/reviews/ios-*`): the immersive and
  landscape items hold; rotation enters no full screen (SPEC-CORE-200 I10) unchanged.
- **Backend, `mcp-server/` and addons.** Untouched.
