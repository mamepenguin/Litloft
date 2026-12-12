# Swipe up in a YouTube .loft's full screen opens the iOS player

SPEC-ID: SPEC-ADDON-206

Approval: sha256:9aa20566a6d4f5e0c7ba6989d12a498731c53ab9a598fe43c581769738df2518 Yuichi Senga 2026-12-12

## Summary

In the iOS app, a YouTube `.loft` plays in the page and stops when the app goes to the
background; only the iOS full-screen player moves it into picture in picture on leaving the
app. Today that player is reached through **Open in the iOS player** in the settings sheet.
This change adds a gesture: while the YouTube `.loft` is in Litloft's full screen inside the
iOS app, an upward swipe on the picture opens the same iOS player, through the same
`embed.fullscreen` message the settings row sends. Closing the iOS player returns to
Litloft's full screen, unchanged. It is for the owner, who wants picture in picture on
leaving the app to be one gesture away.

## Required items

### 1. Normal flow

1. The viewer plays a YouTube `.loft` in the iOS app and enters Litloft's full screen
   (pseudo full screen; on iPhone the WKWebView has no element full screen).
2. The viewer swipes up on the picture: a single-finger touch whose vertical travel upward
   is at least 80 px (`SWIPE_DISMISS_PX`) and larger than its horizontal travel, starting
   inside the gesture overlay (`[data-player-gestures]`) and outside
   `[data-player-scrub], [data-swipe-exempt]`.
3. `useFullscreen`'s touch handler sees the frame is full screen and the touch started in
   the gesture overlay, and calls the caller's new `onSwipeUpInFullscreen` option instead
   of `enter()`. A touch that started anywhere else in the frame (the control bar, the
   settings sheet, a letterbox bar the overlay does not cover or lets through) calls
   `enter()`, a no-op in full screen, as today.
4. `YouTubeEmbed` passes that option only when `shellHasSystemFullscreen()` is true; it
   calls `requestEmbedFullscreen(videoId)`, which posts `embed.fullscreen {videoId}`.
5. The shell (unchanged) removes `playsinline`, calls `webkitEnterFullscreen()` on the
   embed's `<video>`, and the iOS player opens. Leaving the app now enters picture in
   picture.
6. The viewer closes the iOS player; the shell restores `playsinline` on
   `webkitendfullscreen`. Litloft's full screen is still on, as it was before the swipe.

### 2. Failure cases

- The shell has no frame for the video id yet, or `webkitEnterFullscreen()` throws (no
  metadata yet): the shell already restores `playsinline` and does nothing visible. The
  swipe does nothing; Litloft's full screen stays.
- The page is not in the iOS app, or the shell is older than version 3:
  `shellHasSystemFullscreen()` is false, the option is not passed, and an upward swipe in
  full screen does nothing, as today.
- The gesture overlay is absent or lets touches through: in YouTube-UI mode
  (`MediaControls` is not mounted), before the player is ready (no `activeMc`), and while
  an ad plays (`pointer-events: none`, SPEC-ADDON-168 I3). A touch then starts on the
  iframe, which the page never sees, or on the frame outside any overlay, so the swipe
  does nothing. This is the owner's choice: the iOS player opens only from the picture in
  Litloft's UI mode.
- A long-press speed boost is holding the picture (`suppressSwipe`), or the frame is
  carrying in or out (`transition.isMoving()`): the gesture is dropped before any
  direction is read, as today.

### 3. States

Litloft's full-screen state machine (`off` / `opening` / `on` / `closing`, plus native
element full screen) is not changed and gains no state. The iOS player is owned by the
system and not tracked by the page, as with the settings row. The swipe acts only when
`isFullscreen` is true (native full screen, or pseudo phase `on`).

### 4. Data read and written

None. No store, table, cache or `localStorage` key is read or written.

### 5. External services

None new. The YouTube embed is already loaded; the shell's frame lookup is local.

### 6. Authorization

None. The page message is the existing `embed.fullscreen`, which the shell accepts only
from the main frame at the server's origin; that check is unchanged.

### 7. Effect on existing features

- `useFullscreen` is also used by `VideoPlayer`, `ShellVideoPlayer` and `EpubPreview`.
  They do not pass the new option, so their upward swipe in full screen still calls
  `enter()`, a no-op.
- Swipe down, pinch in/out, the swipe up outside full screen (enter full screen), and the
  swipe down outside full screen (mini player) are unchanged.
- At ENDED in full screen the gesture overlay is interactive (SPEC-ADDON-168), so a swipe
  up at the end screen also sends `embed.fullscreen`; the shell opens the player at the end
  or does nothing.
- The settings row **Open in the iOS player** stays.

### 8. Error behavior

Nothing is shown on failure (see 2); nothing is logged by the page. The shell's existing
handling is unchanged.

### 9. User-visible behavior

- In the iOS app, in a YouTube `.loft`'s full screen with Litloft's controls, an upward
  swipe on the picture opens the iOS full-screen player. Done returns to Litloft's full
  screen. Scrolling the settings sheet, dragging on the control bar, during an ad and in
  YouTube-UI mode it does not.
- In a browser, the PWA, or any other player, an upward swipe in full screen still does
  nothing.
- Docs: the touch gesture table in `docs/user-guide/keyboard-shortcuts.md`,
  `docs/user-guide/ios-app.md`, `docs/user-guide/viewers-and-players.md` (its player
  gestures and settings cover the `.loft` player) and `docs/addons/media-import.md`
  mention the swipe.

### 10. Non-functional

No limits engaged: one message per gesture, no timers, no network.

PROJECT.md: the iOS-device behavior is `agent_cannot_verify`; R-5 checks that the swipe
sends `embed.fullscreen`, and the owner confirms on a device:

- the iOS player opens, and leaving the app enters picture in picture;
- after Done, Litloft's full screen is intact (the frame pinned at full size, the status
  bar still hidden, the page not scrolled, a swipe down still leaves), in portrait and in
  landscape;
- the home-indicator swipe from the bottom edge in full screen leaves the app as before.
  If it also opens the iOS player, the owner decides whether that is acceptable.

## Touch points

- `frontend/src/components/player/hooks/useFullscreen.ts`: new optional
  `onSwipeUpInFullscreen` in `UseFullscreenOptions`, read through a ref by the touch
  handler (not a dependency of the listener effect), and called only for a touch that
  started inside `[data-player-gestures]`.
- `frontend/src/components/player/MediaControls/GestureOverlay.tsx`: read only; it carries
  `data-player-gestures`.
- `addons/media_import/frontend/players/YouTubeEmbed.tsx` (submodule, merged in the addon
  repository first): passes the option when `shellHasSystemFullscreen()`.
- `addons/media_import` gitlink: bumped to the merged addon commit.
- `frontend/src/lib/nativeBridge.ts`: read only (`shellHasSystemFullscreen`,
  `requestEmbedFullscreen`).
- `ios/Litloft/Bridge/ShellBridge.swift`: read only; the `embed.fullscreen` handling is not
  changed.
- `docs/user-guide/keyboard-shortcuts.md`, `docs/user-guide/ios-app.md`,
  `docs/user-guide/viewers-and-players.md`, `docs/addons/media-import.md`.

No protected path is edited.

## Invariants

I1. In the iOS app (shell version 3 or later), with a YouTube `.loft` in full screen with Litloft's controls and no ad, a single-finger upward swipe of at least 80 px that travels further vertically than horizontally, starting inside `[data-player-gestures]` and outside `[data-player-scrub], [data-swipe-exempt]`, posts exactly one `embed.fullscreen` message carrying that embed's video id.
I1b. In the same setup, a 79 px upward swipe, a mostly sideways swipe, a swipe starting on the seek bar, and an upward drag starting in the settings sheet or on the control bar post no `embed.fullscreen` message.
I1c. In the iOS app in full screen, while an ad plays or in YouTube-UI mode, an upward swipe that starts on the frame posts no `embed.fullscreen` message.
I2. That swipe leaves Litloft's full-screen state as it was: `isFullscreen` stays true and no history entry is pushed or popped.
I3. Where `shellHasSystemFullscreen()` is false (browser, PWA, shell older than version 3), an upward swipe in a YouTube `.loft`'s full screen posts no message and leaves the full-screen state unchanged.
I4. An upward swipe outside full screen enters full screen and posts no `embed.fullscreen` message, in the iOS app as elsewhere.
I5. In full screen, a swipe down and a closing pinch still leave full screen, a spreading pinch still changes nothing, and none of them posts an `embed.fullscreen` message.
I6. While `suppressSwipe` is true or the frame is moving, an upward swipe in full screen posts no message.
I7. A `useFullscreen` caller that does not pass `onSwipeUpInFullscreen` (`VideoPlayer`, `ShellVideoPlayer`, `EpubPreview`) behaves on every swipe and pinch exactly as before.
I8. In the iOS app (shell version 3 or later), the settings sheet still shows **Open in the iOS player**, and pressing it posts one `embed.fullscreen` message with the embed's video id.

## Checked, no action

- Site-relayed `.loft` played by core `VideoPlayer` with `src`: out of scope (owner's
  choice). Whether its `<video>` enters picture in picture from `webkitEnterFullscreen()`
  on leaving the app is unmeasured.
- Leaving Litloft's full screen when the iOS player opens, so that Done returns to the page:
  rejected by the owner; keeping full screen adds no state and returns to where the viewer
  was.
- iOS Safari and the PWA: the measured PWA could not keep playing in the background from
  the iOS player (hako PTZLL-5MVXxs7j8-T1CZi), and the request is for the app.
- A hint or toast to teach the gesture: none; the docs mention it and the settings row
  stays.
- Shell version bump: not needed; the message already exists since version 3.
- Shell-native video (`ShellVideoPlayer`): already enters picture in picture from inline.
- The home-indicator swipe from the bottom edge: the shell does not defer system edge
  gestures, so iOS may deliver the start of that swipe to the page. Not changed here; the
  owner checks it on a device (section 10).
- The opening phase of pseudo full screen: `isFullscreen` is still false and the frame is
  moving, so an upward swipe there calls `enter()` as today (I6).
