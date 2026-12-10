# The mini player in the iOS app

SPEC-ID: SPEC-CORE-202
SPEC-ID: SPEC-IOS-003

Approval: sha256:7a92e16b719c609883aa55447024a77d0168961ccbb5dbc2972891ad5a673337 Yuichi Senga 2026-11-29

## Summary

The browser keeps a playing video in a mini player after its page is left (SPEC-CORE-198,
200, 201). The iOS app does not: its native video is an `AVPlayerLayer` drawn beneath a
transparent web view, and leaving the file page unmounts the page's `ShellVideoPlayer`,
whose cleanup unloads the native player. This change brings the mini player to the app:

- SPEC-CORE-202 (the page): in a version-5 app the player layer is enabled. A native
  video's media (its connection to the native player, its controller, its progress and
  played-range tracking and its load state) is owned by one session-level host in the layer
  for the whole session; the file page's slot draws the frame, controls and captions as
  today, bound to that host. Leaving the page (or the swipe or `i`) keeps the host, so the
  native player is neither unloaded nor reloaded, and Restore binds a new slot to it.
  Web players (a YouTube `.loft`, a `src` video such as an X `.loft`) use the browser's
  web box.
- SPEC-IOS-003 (the app): while a native video is boxed, the app draws it in a native box
  above the web view, at the phone box's place and size, with native close, play / pause
  and progress line and a tap that restores; it hides while the page reports an overlay;
  leaving the app from a visible box enters Picture-in-Picture as from the file page.

It is for the owner, who uses the iOS app on an iPhone and an iPad.

Agreed design: the phone box of SPEC-CORE-200
(`docs/process/reviews/feature-mini-player-phone/design/`), drawn natively with the same
size, place, corners, buttons and progress line; at a width of 768pt or more, 320x180 with
the same native buttons. Nothing new is drawn on the page.

Decisions the owner made on 2026-11-29:

- The native video's box is a native view above the web view, looking and acting as the
  browser's phone box (rejected: iOS's Picture-in-Picture window as the box).
- On its file page the native video's frame and controls stay in its slot as today
  (rejected: moving the attached player into the layer, whose web controls would trail the
  native picture while scrolling).
- The media, controller and progress tracking live once per session, so detaching and
  restoring rebuild nothing (rejected: rebuilding them at each hand-over, with a resume
  read and a seek back each time).
- A `t` link and a queue action act on the shell video as in the browser (SPEC-CORE-198 I7,
  I8).
- Leaving the app while the native box is visible and playing enters Picture-in-Picture,
  as from the file page; coming back closes it and shows the box. Leaving while the box is
  hidden under an overlay keeps only the sound playing.
- Picture-in-Picture open when the page is left closes, and the video continues in the box.
- While the overlay sidebar, a menu, a dialog, a raised inspector sheet or a full-screen
  viewer is open, the native box is hidden and keeps playing.
- Toasts and notices at the bottom right are raised 16pt above the native box while it is
  shown, as the upload drawer is.
- The native box shows no buffering or error state and no captions; a tap opens the page,
  where they are shown.
- Web players use the web box; they do not keep playing once the app is left (as today).
- The swipe down and the `i` key work in the app; the box's size follows the width.
- Any of these may change where it proves hard to build or does not work on a device; the
  code must not grow too complex for them. A change goes back to the owner as a spec
  revision before it ships.

## Required items

### 1. Normal flow

Terms are SPEC-CORE-198's, 200's and 201's. The **shell** is the iOS app; a **shell video**
is a native video played by the app's `AVPlayer` through `ShellVideoPlayer`; its
**channel** is the page's live connection to it (the `MediaChannel` and its `loadId`); a
**web player** is a player the page draws in the shell (a YouTube `.loft`'s iframe, a `src`
`<video>`); the **native box** is the app's view that draws a shell video while Detached.

Page (SPEC-CORE-202):

1. In a shell with contract version 5 or later, the player layer is enabled from the first
   client render (the shell is known before the layer mounts, so no player mounts twice).
   Web players go through the layer as in the browser.
2. A shell video's media is owned by a **shell media host** that the layer mounts when the
   session starts (the first slot of the file registers) and unmounts when the session
   ends. The host is headless and holds, for the whole session: the `MediaChannel` and its
   `loadId` (`media.load` once at its mount, `media.unload` once at its unmount), the
   session's controller, one progress and played-range tracker (resume once at the first
   load, the teardown write once at its unmount, before `media.unload`), the load state
   (ready, waiting, failed, ended) and `onEnded`'s completion write. The queue's `onEnded`
   and the page's `autoPlay` reach it through the slot's latest values, as the browser's
   callbacks do (SPEC-CORE-198), and none while Detached. Its inputs: `fileId` and `kind`
   from the slot's registration; the lock-screen `title` and `artist` and the first
   `initialTime` from the props of the registration's player element (`FilePreview` passes
   `title`, `subtitleText` and `initialTime` to `VideoPlayer` as today).
   - **One controller per session.** The host builds the session's controller once; it is
     the object the page receives (through the store's `forwardTo`, as in the browser), the
     one the bound view's `MediaControls` and `useMediaClock` use, and the one registered
     once in the played-range store. Its `toggleFullscreen`, `getCaptions` and
     `setCaptions` act on the view bound now and do nothing while none is. A view bound to
     the host never calls the page's `onMediaController` itself.
   - **Teardown order.** The teardown progress write is sent before `media.unload`, in every
     shell version (the channel keeps its last reading for the write).
3. The slot renders `ShellVideoPlayer` in place, as today, bound to the host, only while
   the slot is the served slot of a session for its own file. Any other slot (a second slot
   of the file, a slot whose file is not the session's while that session is Pending or
   Detached, a slot before it registers) draws the empty box of its size as today and sends
   nothing. The bound view draws: the frame,
   `MediaControls`, captions, the buffering and error text from the host's load state, the
   surface geometry and the hole. Its unmount sends neither `media.unload` nor
   `media.surface null` and writes no progress. Leaving, the swipe and `i` follow the
   browser's rules (SPEC-CORE-198 step 3, 200 step 9, 201): when they say the leave stops
   playback, the session ends and the host's unmount unloads; this also covers a session
   that ends in the same commit as the leave (the host is unmounted, in React's order,
   before the next file's host mounts, so the old `media.unload` precedes the new
   `media.load`). The swipe's gate reads the slot's own Litloft controls in the shell.
   For a shell-video session the layer renders no frame element in any state: no
   `session.player`, no `follow()`, no wheel forwarding, no slot-height write, no
   `[data-player-layer]` box; the slot keeps its own size. Its side signals follow the
   native box: the upload drawer's and the bottom chrome's box (`setMiniPlayerShown`,
   `setPhoneMiniPlayerBox`) are set while the box is sent and not hidden, no box element is
   set, and the player's keys are held back while Pending or Detached as in the browser.
4. While a shell video is Detached, the layer draws nothing at the box's place (no frame,
   no buttons, nothing focusable) and sends no `media.surface`. It sends
   `media.box {loadId, box: {width, height, right, bottom}, hidden}`:
   - `width`/`height`: 192x108 below 768 CSS px of viewport width, 320x180 at or above;
   - `right`: 16; `bottom`: the distance above the safe area: 16, or 16 plus the selection
     bar's or the inspector sheet's peek strip's height above the safe area when shown; CSS
     px are the web view's points; the app adds its own bottom safe-area inset;
   - `hidden`: whether an overlay is open (step 6);
   - once on detaching and again only when one of these values changes; and, only after a
     box was sent, `media.box {loadId, box: null, hidden: false}` when a slot binds to the
     host again or the session closes. A session that never detached sends no `media.box`.
5. Restore, a queue action or a link that opens the session's file page mounts a slot that
   binds to the same host (no `media.load`, no resume read), and the page sends
   `media.box null` and then the slot's surface geometry. As in the browser, a link with
   `t` seeks, a same-file `t` change while attached seeks, and a queue action plays a native
   video (SPEC-CORE-198 I7, I8); otherwise the time and play state are the player's.
6. An overlay is open while any of these is: the overlay sidebar, a `DismissScrim` (every
   menu's scrim), a bottom menu, an `aria-modal="true"` element (the image gallery, the PDF
   and archive full-screen viewers included), the inspector sheet at half or full, EPUB
   pseudo full screen.
7. While the native box is shown (not hidden), toasts and the bottom-right notices
   (`ToastProvider`, the error notices of `FolderContextMenu`, `SmartFolderSaveButton` and
   `SidebarCollectionsSection`) sit 16 above the box's top; the upload drawer keeps clear
   of it as in the browser. In the browser they do not move.
8. A web player in the shell is boxed by the web layer as in the browser (the phone box
   with its web buttons, or the 320x180 box); no `media.box` is sent for it.
9. On `box.tap {loadId}` the page does Restore (SPEC-CORE-198 step 5); on
   `box.close {loadId}` it does Close (the session ends; the page sends `media.box null`
   and `media.unload`). Play / pause from the native box is the app's own and reaches the
   page through `media.state`.

App (SPEC-IOS-003):

10. The app keeps two stored fields for the current `loadId`: the last surface geometry and
    the last box. While a box is stored it wins: the video view is above the web view at
    the box, and any `media.surface` received is stored but not applied. With no box, the
    view is beneath the web view at the geometry, as today.
11. While a box is stored, the app draws the native box: the video at that size, its right
    edge `right` from the web view's, its bottom edge `bottom` plus the bottom safe-area
    inset above the web view's bottom, 12pt corners; a close button and a play / pause
    button at its top left (32pt circles in 44pt targets); a 3pt progress line along the
    bottom from the player's own time. Nothing else (no buffering or error state, no
    captions). The same `AVPlayer` item keeps playing; nothing is reloaded.
12. A tap on the native box outside its buttons sends `box.tap {loadId}`; close sends
    `box.close {loadId}`; play / pause toggles the player and reports `media.state`.
13. While the stored `hidden` is true, the native box is not drawn and takes no touches;
    playback continues.
14. `media.box` with `null`, unload, a `media.load` with a new `loadId` and a full
    navigation clear the stored box.
15. When a box is stored where none was (Inline to Boxed) while Picture-in-Picture is open,
    the app stops Picture-in-Picture first, then draws the box; a `media.box` that only
    updates a stored box never stops Picture-in-Picture.
16. Leaving the app while the native box is drawn and playing enters Picture-in-Picture
    automatically; coming back closes it and draws the native box. Leaving while it is
    hidden keeps only the sound playing (the layer is let go as today); coming back draws
    what the stored fields say.
17. A system back swipe does not move the native box.
18. A full navigation (Lock, a reload, a content-process restart) stops playback as today.

### 2. Failure cases

- An older app (contract version below 5): the page keeps today's shell behaviour: no
  layer, leaving the page stops playback, the swipe and `i` do nothing.
- A message (`media.box`, `box.tap`, `box.close`) with a stale `loadId`: ignored by the side
  that receives it.
- The stream stalls or fails while boxed: the native box shows nothing more (the progress
  line stops); the page's buffering and error states are seen after a tap opens the page.
- The page is suspended while the app is away: on return the app keeps the stored fields
  and the page re-sends `media.box` if anything changed.
- As SPEC-CORE-198 §2 and 200 §2 otherwise.

### 3. States

SPEC-CORE-198's session states hold in the shell. The app, for a shell video:

| App state | Video view | Entered by | Left by |
|---|---|---|---|
| Inline | beneath the web view at the stored geometry | load; the stored box cleared | a box stored |
| Boxed | above the web view at the stored box, native buttons | a box stored with `hidden` false | box cleared, unload, full navigation (→ Inline or none); `hidden` true; Picture-in-Picture by leaving the app |
| Boxed, hidden | above, not drawn, no touches | a box stored with `hidden` true | `hidden` false (→ Boxed); box cleared, unload, full navigation; leaving the app (→ sound only) |
| Picture-in-Picture | system window | leaving the app from Inline or Boxed while playing; Settings → Picture-in-Picture while Inline | coming back or closing it (→ the stored fields' state); a box stored (→ Boxed); unload |
| Sound only | none | leaving the app from Boxed, hidden while playing | coming back (→ the stored fields' state) |

Not allowed: a box drawn while `hidden` is stored true; Picture-in-Picture with a box stored
(entering from Boxed ends the box's drawing while away and returns to it); two `AVPlayer`
items.

### 4. Data read and written

No server request is added. Progress and played ranges keep going through the page from
`media.state` for the session's file (the session's shell media host, the same one while
Attached, Pending and Detached). Bridge messages added: page → app
`media.box {loadId, box: {width, height, right, bottom} | null, hidden}`; app → page
`box.tap {loadId}`, `box.close {loadId}`. The shell contract version becomes 5, with the
messages in `frontend/src/lib/__tests__/fixtures/shell-contract.json`. No storage key.

### 5. External services

None new. A YouTube `.loft` loads its iframe as today.

### 6. Authorization

Unchanged. Bridge messages are accepted as today (main frame, same origin).

### 7. Effect on existing features

- `AppShell` enables the layer in a version-5 shell; the store's shell gates (`canMinimize`,
  `canBox`) allow a version-5 shell.
- The attached shell video is unchanged: its slot, geometry, hole, controls, captions and
  pseudo full screen stay as they are.
- `ShellVideoPlayer` is split into the session's shell media host (the channel, the
  controller, progress, load state) and the slot's view (frame, controls, captions,
  surface); in a shell below version 5 and outside the layer the two are mounted together
  in the slot, as today.
- `bottomChrome` gives toasts and the bottom-right notices an offset above the native box
  in the shell only.
- The app's `VideoSurface` gains the stored box and its precedence over the geometry;
  Inline placement, PiP from inline, background audio and back-swipe following stay.
- Rotation enters no full screen anywhere (SPEC-CORE-200 I10), unchanged.
- No addon file is edited.

### 8. Error behavior

No new message text: the native buttons use the wording of the web box's strings
(`miniPlayerClose`, play / pause, `miniPlayerRestore`), in a new string catalogue for the
app, `ios/Litloft/Localizable.xcstrings`, in en and ja (the project's `knownRegions` gains
`ja`).

### 9. User-visible behavior

- In the app, leaving a playing video, swiping it down or pressing `i` keeps it playing in
  the small box at the bottom right; tapping it returns to the file's page.
- The box has close, play / pause and a progress line, as in the browser.
- Leaving the app while the box is shown continues in Picture-in-Picture; with the sidebar
  or a menu over it, only the sound continues.
- The box hides while the sidebar, a menu, a dialog, a raised sheet or a full-screen viewer
  is open; notices at the bottom right move above it.
- User docs: `docs/user-guide/ios-app.md` (the lines that say leaving the file's page stops
  playback and that the app has no mini player), `docs/user-guide/viewers-and-players.md`
  (the Mini player bullet, and the paragraph that says the iOS app has no mini player),
  `docs/user-guide/keyboard-shortcuts.md` ("click the mini player first" does not apply to
  the app's native box).

### 10. Non-functional

- No per-frame bridge message while scrolling or Detached; `media.box` only on a change.
- One `AVPlayer` item at most; no reload on detach, attach or restore.

## Touch points

- Page: `frontend/src/components/AppShell.tsx`,
  `frontend/src/components/player/layer/PlayerLayer.tsx`,
  `frontend/src/components/player/layer/PlayerLayerContext.ts`,
  `frontend/src/components/player/layer/PlayerSlot.tsx`,
  `frontend/src/components/player/ShellVideoPlayer.tsx`,
  `frontend/src/components/VideoPlayer.tsx` (the shell dispatch),
  `frontend/src/components/FilePreview.tsx` (read: the player's `title`, `subtitleText`,
  `initialTime`), `frontend/src/hooks/useShellCaptions.ts` (read: kept in the view),
  `frontend/src/hooks/useShellMedia.ts`, `frontend/src/lib/nativeMediaController.ts`,
  `frontend/src/lib/playbackProgress.ts` (read: one tracker per session, used unchanged),
  `frontend/src/components/player/layer/MiniPlayerBoxContext.tsx` (the swipe's gate),
  `frontend/src/components/AudioPlayer.tsx` (read: still unloads on leaving),
  `frontend/src/lib/nativeBridge.ts`,
  `frontend/src/lib/nativeMedia.ts`, `frontend/src/lib/bottomChrome.ts`,
  `frontend/src/components/ToastProvider.tsx`, `frontend/src/components/FolderContextMenu.tsx`,
  `frontend/src/components/SmartFolderSaveButton.tsx`,
  `frontend/src/components/sidebar/SidebarCollectionsSection.tsx`,
  `frontend/src/hooks/useShellSurface.ts`, `frontend/src/lib/shellSurface.ts` (read: kept as
  today), `frontend/src/components/DismissScrim.tsx`,
  `frontend/src/components/MobileInspectorSheet.tsx` (read: the overlay signal),
  `frontend/src/lib/__tests__/fixtures/shell-contract.json`
- App: `ios/Litloft/Bridge/ShellBridge.swift` (contract version 5),
  `ios/Litloft/Bridge/ShellMessage.swift`, `ios/Litloft/Media/MediaPlayer.swift`,
  `ios/Litloft/Media/VideoSurface.swift`, `ios/Litloft/Media/SurfacePlacement.swift`,
  `ios/Litloft/Media/PictureInPicture.swift`, a new native box view under
  `ios/Litloft/Media/`, `ios/Litloft/Localizable.xcstrings` (new),
  `ios/Litloft.xcodeproj/project.pbxproj` (`knownRegions`), `ios/Litloft/Web/WebView.swift`
  (read)
- Tests: `ios/LitloftTests/` (the stored-field rule, box placement with the inset, `hidden`,
  buttons and their messages, PiP stopped by a box, sound only from a hidden box, back
  swipe, stale `loadId`, contract, both locales' strings), `frontend/src/lib/__tests__/`
  and the layer's, slot's and shell player's unit tests with the shell stub
  (`frontend/src/test/shellStub.ts`), e2e-components cases for the page side with a shell
  stub where the fixture allows.
- R-5: iOS Simulator (an iPhone and an iPad) with a build of this tree, driven with idb:
  box, restore, close, play / pause, hidden under overlays, toasts above the box, swipe,
  `i` on an iPad keyboard, rotation; Picture-in-Picture and background are
  agent_cannot_verify (real device).
- `docs/user-guide/ios-app.md`, `docs/user-guide/viewers-and-players.md`,
  `docs/user-guide/keyboard-shortcuts.md`
- Rules passed through: `.claude/rules/design-decisions.md` (watch history),
  `.claude/rules/frontend-conventions.md`, `DESIGN.md`.

No protected path is edited.

## Invariants

I1. In a version-5 shell, a client-side navigation from the page of a playing shell video to
a page that is not a player page sends no `media.unload` and no second `media.load`, keeps
the same `loadId` and `AVPlayer` item, and ends with the native box drawn above the web view
at 192x108 (below 768pt of width) or 320x180 (at or above), 16pt from the right and 16pt
above the safe area, with the time continuing and progress still saved for the file; the
page draws nothing visible or focusable at the box's place.

I2. While a shell video's page is open in a version-5 shell, the player's frame, surface
geometry, hole, controls, captions, buffering and error text and pseudo full screen are as
in a version-4 shell (same DOM place, same surface messages); the only added messages are a
`t` link's or a queue action's `media.seek` / `media.play` (SPEC-CORE-198 I7, I8) and, on a
Restore after a detach, one `media.box null`. The page's controller, the bound view's
`MediaControls` and the played-range registration are the same object across detach and
Restore, and `GET /played-segments` is sent once per file and viewer for the session; no
slot other than the served one sends a bridge message or draws a player.
Detaching and restoring send no `GET /progress`, no `media.load` and no progress or
played-range request other than the periodic ones and Close's teardown; a failure or stall
that began while Detached is shown on the page after Restore.

I3. A tap on the native box outside its buttons restores to the last URL that showed the
file without `t` and `find`, with the same `loadId` and item (no `media.load`), its time
(within 0.5 s) and its play state, and the picture back in the page's frame; close removes
the box, sends the teardown progress write and then `media.unload`, and nothing more is
sent for that file afterwards; a file ending while boxed writes `position = currentTime`,
`duration = duration`, selects nothing and changes no URL; play / pause
toggles the player, the box stays, and the progress line follows the player's time.

I4. While any overlay of step 6 is open over a page with a native box, the box is hidden
before the overlay can take a tap at the box's position (a tap there reaches the overlay),
including when the session detaches while the overlay is already open, and playback
continues; when the last one closes, the box is drawn again with the same item.

I5. While the native box is shown, every toast and bottom-right notice sits at least 16pt
above the box's top and its buttons take taps; the upload drawer overlaps the box in no
position; in a browser none of them moves.

I6. `media.box` is sent once on detaching and again exactly when the box's size, position or
`hidden` changes (the selection bar, the peek strip, crossing 768pt, a rotation, an overlay
opening or closing), and never while nothing changes; the native box follows each one.

I7. In a version-5 shell, `i` on the file page minimizes a shell video and `i` restores it
from the native box, as SPEC-CORE-201 I1 and I2 say for the browser; the swipe down does as
SPEC-CORE-200 I5 says.

I8. The app applies the stored box over the stored geometry: a `media.surface` arriving
while a box is stored does not move the video; clearing the box places it at the latest
geometry; a `media.load` with a new `loadId` clears the box. A box stored where none was
while Picture-in-Picture is open stops it and draws the box; an update of a stored box does
not.
Leaving the app while the native box is drawn and playing enters Picture-in-Picture with the
same item, and coming back draws the box; leaving while it is hidden keeps only the sound.

I9. A web player in a version-5 shell (a YouTube `.loft`, a `src` video) is boxed by the web
layer exactly as in the browser, and no `media.box` is sent for it.

I10. In a shell below version 5 every behaviour is as before this change, except that the
teardown progress write is sent before `media.unload` in every version. Shell audio still
unloads on leaving its page in every version. Navigating from a playing shell video
straight to another video's or a `.loft`'s page, with the new file's record read within 1
second, unloads the first before the second loads and stores no box. A `media.box`,
`box.tap` or `box.close` with another `loadId` changes nothing on either side; a full
navigation stops playback and removes any box; a system back swipe does not move the native
box; the box's strings are present in en and ja.

## Revises

SPEC-CORE-194 I1. While a video or `.loft` file page is open in a browser, the document holds exactly one `<video>` element or provider iframe for it, rendered by the layer outside the slot. After a file-to-file change it holds exactly one, of the new file; the old file's last progress and played-range sends carry the old file's id and are sent before the new file's `GET /progress`. In the iOS shell (any version) a native shell video is rendered inside the slot, and outside the layer's provider the player is inside the slot; in a version-5 shell web players are rendered by the layer as in a browser (SPEC-CORE-202).
SPEC-CORE-198 I3. A navigation away from a boxable file's page while it is paused (other than by the swipe of SPEC-CORE-200 or the `i` key of SPEC-CORE-201), or in a shell below contract version 5, and any navigation away from an audio, Vimeo, link-card or restricted-card page, leaves no box and no mounted `<video>` or provider iframe for that file.
SPEC-CORE-198 I6. While the session is Pending or Detached and focus is outside the box, pressing space, an arrow key, `m`, `f` or `p` outside an editing element changes neither the play state, the time, the mute nor the full screen of the session's player, for native video and for the YouTube `.loft` alike, the shortcut sheet lists none of the player's keys, and the media session's `nexttrack` and `previoustrack` actions are unset; in the browser's 320x180 box, with focus on the box's frame, space toggles play and the arrow keys and `p` act as on its page, while in the phone box of SPEC-CORE-200 the player's keys act nowhere and Enter or Space press the focused box button, and in the iOS app's native box of SPEC-CORE-202 the player's keys act nowhere (the native box takes no web focus). With focus outside the box, space and the arrow keys do on the page exactly what they do with no session (the file grid's arrow keys, the page's own contexts, the browser's scrolling). Once attached again, the shortcuts and the handlers the player asked for are back.
SPEC-CORE-198 I11. In the browser's 320x180 box, Close and Restore are shown while the pointer is over the box or focus is inside it, and they are always shown while a provider iframe takes the pointer itself with no Litloft controls over it (YouTube UI mode), since hover over a cross-origin iframe does not reach the page; in the phone box of SPEC-CORE-200 close and play / pause are always shown; the iOS app's native box of SPEC-CORE-202 always shows close and play / pause, at either size, and restores on a tap.
SPEC-CORE-200 I5. In a browser or a version-5 shell on a coarse pointer at any width, a single-finger swipe of at least 80px down and more vertical than sideways on the attached player with Litloft's controls, outside full screen, starting off the scrub bar, pushes the URL of the most recent route this tab committed that was not the page of a video, `.loft` or audio file (A list → B video → C video → D video, swiped on D, pushes A's URL), and with none pushes the file's folder; Back afterwards returns to the file's page with the same element attached. Afterwards the box (192x108 below 768px, 320x180 at or above) is drawn with the same element, time and play state, playing or paused, and no frame draws the box while the swiped file's page is still shown. A swipe of 79px, a mostly sideways swipe, one starting on the scrub bar, one during a long press, one on a page whose file is not boxable, one in the browser-controls mode, and any swipe in a shell below version 5 change neither the URL nor the player.
SPEC-CORE-200 I8. In a shell below contract version 5 no box is drawn at any width, the player unmounts on leaving its page, and a swipe down on the player changes neither the URL nor the player, as before this change; a version-5 shell follows SPEC-CORE-202.
SPEC-CORE-201 I4. `i` changes neither the URL nor the player, and is not consumed, when focus is in an input, a textarea, a select or a content-editable element; with the platform's primary modifier or Alt held; for a repeated keydown of a held `i` (a held `i` acts exactly once); while an `aria-modal` dialog or sheet, a header menu or the player's settings panel is open; on the page of an audio, Vimeo, link-card or restricted-card file, or before its controller exists; while the session is Pending; and in a shell below contract version 5. With the overlay sidebar open, and in pseudo or system full screen, it acts.

## Checked, no action

- **iOS's Picture-in-Picture window as the box**, and **moving the attached shell video into
  the layer**: rejected by the owner (a different look; web controls trailing the picture).
- **Drawing the native box beneath the page.** The page under the box is opaque.
- **Overlays painting over the native box**, as in the browser. Not possible above the web
  view; the box hides instead (owner's choice). The overlay list is closed: a future overlay
  without one of its markers would open under the box.
- **Picture-in-Picture from a hidden box when leaving the app.** iOS starts it only from a
  visible layer, and a request issued while the app resigns does not complete (measured
  2026-09-17); sound only (owner's choice).
- **In-app Picture-in-Picture across navigation.** Closed by the box (owner's choice, for
  simplicity); the archived shell invariant #12 (PiP ends with the file's page) holds.
- **Buffering, errors and captions in the native box.** Not shown (owner's choice).
- **Keeping the chosen caption track and the `c` toggle across a detach and Restore.** They
  stay in the view, so Restore shows the first track again; the saved on/off preference
  still applies (owner's choice, 2026-11-29, for simplicity).
- **Background playback for web players.** Not possible from a web iframe or a WebKit
  `<video>` (as today).
- **SPEC-CORE-198 I10 (no resume read, no reload on detach, attach and restore)** holds in a
  version-5 shell because the host lives for the session (I2).
- **The archived shell invariants** (gitignored
  `docs/superpowers/specs/2026-09-17-ios-native-video-invariants.md`) and the
  `docs/developer-guide/reviews/ios-*` records: kept, since the attached shell video is
  unchanged (I2).
- **A drag to move the box.** Not in the browser either.
- **Backend, `mcp-server/` and addons.** Untouched.
