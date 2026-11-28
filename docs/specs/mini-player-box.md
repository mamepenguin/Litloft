# A playing video keeps playing in a mini player after its page is left

SPEC-ID: SPEC-CORE-198

Approval: sha256:c25e5bddf84a800a3cce3651f1aea97195e6ed3ffe41d1ef20290cbc9840952d Yuichi Senga 2026-11-28

## Summary

Today a video stops the moment the viewer leaves its file page: the player is drawn by the
layer of SPEC-CORE-194, but it belongs to the file page's slot and unmounts with it. This
change lets a playing video or YouTube `.loft` keep playing in a small box at the bottom
right while the owner browses other screens, as YouTube does. The box has restore (back to
the file's page, at the current time), close (stop) and the existing compact controls. It
is for the owner, who wants to keep a video going while looking for the next one or tidying
files. Phase 1 is desktop width in a browser; the phone and audio may follow in a later
phase.

Agreed design: none new. The box takes the look of the scroll-out mini player that
SPEC-CORE-194 removed (`MiniPlayerContainer.tsx` at `7ed0d9d9a`): 320x180
(`w-[min(320px,calc(100vw-2rem))]`), `rounded-xl`, `bg-black`, `shadow-card`,
`ring-1 ring-bg-border`, 16px from the right edge and 16px above the safe-area bottom,
`z-40`; close and restore as round `bg-black/70` buttons at its top left, shown on hover
or focus; the compact controls the player already picks at that width; the
`miniPlayerClose`, `miniPlayerRestore` and `miniPlayerAnnounced` strings.

Decisions the owner made on 2026-11-28:

- The box starts only when the file is playing at the moment its page goes away. Leaving
  a paused file stops it as today.
- Phase 1: a viewport of 768px or wider, in a browser (not the iOS shell). Phone widths
  and audio are deferred to a later phase, not rejected.
- Boxable files are native videos and `.loft` files whose provider publishes a
  `MediaController` (YouTube). Vimeo publishes none and is not boxed.
- A queue (collection, folder playback, Smart Collection) does not advance from the box.
- Opening the page of another video, `.loft` or audio file closes the box. One player at
  a time.
- Restore returns to the last URL that showed the file, without its `t` and `find`
  parameters, so the player continues where it is.
- Back / Forward to a URL with `t` does not seek the boxed player; a fresh link with `t`
  does.
- Leaving the page in pseudo or system full screen leaves full screen and then shows the
  box. Leaving it in system Picture-in-Picture keeps playing there, and the box is shown
  when that window closes. The box adds no full-screen or Picture-in-Picture control of
  its own. Where the player's own UI offers one inside the frame (the browser's native
  controls, YouTube UI mode, the touch layout on a coarse pointer, a double click), it
  works, and leaving it returns to the box (owner's choice, 2026-11-28).
- The box closes when this tab trashes or purges its file. The browser's WebSocket events
  carry only `{drive}` (`drive.structure_changed`), so a trash, purge or loss in another
  tab or by the scanner is not detected. Trashing the playing file from its own page ends
  playback without a box.
- On other pages only the selection bar is avoided: while it is shown, the box sits 16px
  above it, and the upload drawer stays clear of the box. Toasts may overlap the box, and
  the full-screen viewers (image gallery, PDF, archive, EPUB) cover it.

## Required items

### 1. Normal flow

Terms:

- A **boxable file** is a native video (`playerKind` `video`) or a `.loft` whose provider
  publishes a `MediaController`. Vimeo and a `.loft` with no provider (the link card, the
  restricted card) are not boxable.
- A **player page** is the file page of any video, `.loft` or audio file.
- The **session** is the one player the layer holds, and its **file** is the file it
  plays.
- **Playing** means the controller reports not paused: buffering, a seek in progress and a
  YouTube ad (`isInterrupted`) count as playing.

Leaving the page:

1. The viewer plays a boxable file on its file page (any host of `RightPaneFile`: a
   folder, a view, a collection, a queue page, search).
2. Its slot unmounts by a client-side navigation: to another folder or file, the home
   page, another drive, `/admin`, a collection list, search. Every file change unmounts the
   file page (`FileDetailContent`'s `key={fileId}`).
3. If at that moment the file is not playing, the viewport is below 768px, or the page is
   in the iOS shell, the player unmounts as today. Otherwise it keeps playing without a
   reload and is drawn nowhere (**Pending**) until the destination is known:
   - The destination is known when the new route's content has committed and, if it
     opens a file page, that file's record has been read (an answer or a failure).
   - It shows the session's file → the player attaches to that page's slot (step 8).
   - It is a player page of another file → the session closes (step 6).
   - Anything else, including a file page that fails to load → the box is shown
     (**Detached**).
   - If the destination is not known 1 second after the slot unmounted, the box is shown
     then; a destination that turns out later to be a player page of another file still
     closes it.
4. Showing the box:
   - from pseudo or system full screen, the player leaves full screen first, the YouTube
     embed's own `useFullscreen` instance included (core asks every instance inside the
     layer to leave; the addon is not edited);
   - while system Picture-in-Picture is open, nothing is drawn; the box is shown when it
     closes;
   - `miniPlayerAnnounced` is announced through a polite live region.
5. In the box the viewer can play / pause, seek, mute and read the time through the
   controls the player draws at that size (the compact layout on a fine pointer, the touch
   layout on a coarse one, the browser's or YouTube's own controls in those modes). The
   box shows only the 16:9 frame: the buttons drawn below it on the page ("Use Litloft
   controls", "Back to Litloft player") are not shown. Full screen or Picture-in-Picture
   entered from the frame returns to the box when it ends. The box also has:
   - **Restore** (`miniPlayerRestore`): navigates client-side to the last URL that showed
     this file with its player attached, with `t` and `find` removed. The player attaches
     there and keeps its current time and play state.
   - **Close** (`miniPlayerClose`): pauses, then removes the box and the player. The
     player's teardown sends as today.
6. Opening a player page of another file while the session is Pending or Detached tears
   the session's player down (its teardown sends as today) before the new file's player
   is created, draws no box, and opens the new file as it opens today (it plays per
   SPEC-CORE-190 I11 and the Autoplay preference). Opening any other page keeps the box.
7. While Detached, watch progress and played ranges keep being sent for the session's
   file as on its page. When it ends, its final position is recorded as on its page. The
   box stays, showing the ended player, until the viewer closes or restores it. No next
   file is selected, whatever queue the file was opened from.
8. Opening the session's file page by any route attaches the player without a reload when
   its slot mounts; until then the box stays. On attach the page's `mediaController` and
   `videoRef` are the session's, and the page's queue, find marks and `onEnded` reach the
   player again:
   - by a link navigation (not Back / Forward, not Restore) whose URL carries `t`, the
     session's controller seeks to `t`, also when `t` equals an earlier link's;
   - by a queue action (the pane's row, previous / next), a native video also plays, as
     SPEC-CORE-190 I11 requires of a queue selection; a `.loft` keeps its play state, as
     that invariant's `.loft` exception says;
   - otherwise it keeps its time and play state.
9. A successful trash or purge from this tab that covers the session's file closes the
   session as Close does, in any state: `deleteFile`, `batchDelete` for the ids it
   answered as trashed, `deleteFolder` for a folder that holds the file at any depth,
   `purgeFile`, and `batchPurge` for the ids it answered as purged. The file's drive and
   folder path are the ones of the latest record of it the session saw (its start, and
   every attach). On the file's own page the trash closes it before the page navigates, so
   no box is drawn.

The player keeps, for the whole session, the element it was created with, and every
callback it was handed (`onMediaController`, its ref, `onEnded`, the queue's previous /
next) keeps its identity: each forwards to the attached slot's latest callback, and to
none while Pending or Detached. So detaching, attaching and restoring rebuild neither the
controller nor the YouTube iframe. A rebuild the player makes on its own (switching between
Litloft and YouTube UI, an embed becoming restricted) happens as today, and its new
controller reaches the attached page. Data follows the attached slot: its subtitles, title,
poster, duration, `mediaSessionMetadata`, queue page and find marks; while Pending or
Detached the last data values stay, with no queue page and no find marks. `initialTime`
also follows the attached slot, except that an attach keeps the value the player has, so
only a change made while attached reaches it (a same-file link with a new `t` reseeks as
today); step 8's seek on attach is a seek on the session's controller.
10. While the selection bar (`SelectionBar`) is shown, the box's bottom edge sits 16px
    above the bar's top, and the upload drawer stays clear of the box in that position. The
    box returns when the bar goes.

### 2. Failure cases

- The stream fails or the embed reports an error while Detached: the player's own error
  state is shown inside the box. Close still removes it.
- A progress or played-range send fails: ignored, as today. Playback continues.
- A full page load (a reload, Lock, Unlock, the end of `/setup`, a link that leaves the
  SPA): the page and the box go away and playback ends, with today's unload sends. This is
  by design (`.claude/rules/design-decisions.md`, Access control).
- The destination file page fails to load (404, a locked drive): the box is shown over the
  failure view (step 3).
- Restore's URL no longer shows the file: the page shows what that URL shows today. The box
  stays, unless that page is a player page of another file (step 6).
- Another tab, the MCP server or the scanner trashes, purges or loses the file: nothing
  tells this tab, and the box keeps playing until the stream fails or the viewer closes it.
- A trash or purge call from this tab fails: the session is untouched.

### 3. States

One session at most, held by the layer.

| State | Player | Drawn | Entered by | Left by |
|---|---|---|---|---|
| None | none | nothing | Close; step 6; step 9; the slot unmounting without step 3's conditions | a boxable file's player starts in a slot (→ Attached) |
| Attached | mounted | over its slot (SPEC-CORE-194) | a slot of the session's file mounts | the slot unmounts (→ Pending, or → None without step 3's conditions); step 9 (→ None) |
| Pending | mounted, playing | nothing | the slot unmounts with step 3's conditions | the destination shows the file (→ Attached); a player page of another file (→ None); anything else, or 1 second (→ Detached); step 9 (→ None) |
| Detached | mounted | box (nothing while system Picture-in-Picture is open) | Pending resolves to another page or times out | Close, step 6, step 9 (→ None); a slot of the session's file mounts (→ Attached); a full page load |

Not allowed: None → Pending or Detached directly; Detached → Pending; two sessions at once;
a session left Pending or Detached for a file that is not boxable.

Within Detached, playing, paused, ended, full screen and Picture-in-Picture are the
player's own states; the session stays Detached through all of them, and the box is drawn
again when full screen or Picture-in-Picture ends.

### 4. Data read and written

All of these are today's requests from today's hooks (`usePlaybackProgress`,
`watchedRangesStore`, `useFileDetailData`); only the lifetime of the player that sends them
changes.

- Written by the player: `POST /api/files/{id}/progress` (periodic, teardown, completion)
  and `POST /api/files/{id}/played-ranges` (every 15 s, `visibilitychange` / `pagehide`,
  teardown, completion), each for the session's file; the `recentlyPlayed` localStorage
  fallback without a profile.
- Read by the player: `GET /api/files/{id}/progress` once when a player starts, for resume;
  the stream, thumbnail and subtitle URLs.
- Detaching, attaching and restoring create no player, so they send no resume read, no
  stream request from byte 0 and no extra played-range send. The file page itself still
  does what every page open does today: `GET /api/files/{id}`, the view-only
  `POST /progress` (which never overwrites playback markers) and the recently-played
  localStorage write.
- Browser state: the `bottomChrome` store gains the selection bar's presence and height;
  the upload drawer reads the box's position from it. Restore's URL is held in memory only.
- No table, column, endpoint, event or storage key is added.

### 5. External services

`.loft` embeds load their provider's player (the YouTube IFrame API through the
media_import addon) as today. The provider's iframe is created once per session and not
reloaded by navigation. When the provider is slow or down, the player shows its own state
inside the box or over the slot, as today.

### 6. Authorization

Unchanged. The box plays a file the viewer had open, through the same stream URL and
cookie. Every page the viewer navigates to performs its own drive checks. Lock and Unlock
are full page loads, so a file never keeps playing past a change of the access cookie.

### 7. Effect on existing features

- The layer's store (SPEC-CORE-194) keeps the session's player past its slot's unmount
  while Pending or Detached, and hands it to a later slot of the same file. A slot of
  another file is still served only after the session is gone (SPEC-CORE-194 I13).
- The page's values the slot handed the layer (the queue page, the find marks, `onEnded`,
  `autoPlay`) stop reaching the player when its slot unmounts: no queue advance, no
  previous / next, no find outline in the box. `MiniPlayerBoxContext` is true inside the box
  (`FindOutlineLayer` draws nothing there).
- Shortcuts: while Pending or Detached and focus is outside the box, `useShortcuts` holds
  back every context pushed from inside the player, so neither `VideoPlayer`'s
  `video-player` context nor the media_import YouTube embed's `loft-player` context acts,
  without changing the addon, and the shortcut sheet does not list them. With focus
  anywhere inside the box (the frame after a click, or one of its controls) the player's
  keys act as on its page. Contexts pushed outside the player (focus mode's `T`, the page's
  own keys, overlays) are not affected.
- Close and step 6 tear the session's player down, its media-session cleanup included,
  before the next file's player (video, `.loft`, or the in-page `AudioPlayer`) reads its
  progress or sets the media session, so the new file's handlers and metadata survive.
- Media session: while Pending or Detached, `setupMediaSession` leaves the `nexttrack` and
  `previoustrack` actions unset, whoever asked for them (`VideoPlayer`'s queue handlers or
  the YouTube embed's `onNextTrack`). Play, pause, seek and the metadata stay. Attaching
  restores what the player asked for.
- `FileDetailContainer` and the addon slot props keep receiving `mediaController` and
  `videoRef` only from the page's own slot, so a page of another file gets `null` as today.
- `litloft:file-page-closed` still fires when the file page stops showing a file (the
  intelligence Ask store aborts on it). Playing on in the box does not delay or suppress it.
- The upload drawer keeps clear of the box (SPEC-CORE-030 I13) on every page and in both
  box positions.
- Folder navigations run inside `startViewTransition`, which freezes the page, the box
  included, in its snapshot for up to 200 ms. Audio continues.
- Addon contracts: no slot, prop or name is added or removed, `LoftEmbedProps` is
  unchanged, and no addon file is edited.

### 8. Error behavior

As in §2. No new message text. No logging is added.

### 9. User-visible behavior

- At 768px or wider in a browser, leaving a playing video or YouTube `.loft` keeps it
  playing in the box at the bottom right. Leaving a paused one stops it, as today. Vimeo
  and audio stop as today.
- The box's restore button returns to the file's page at the current time; its close
  button stops playback.
- Only one player plays at a time. Opening another video, `.loft` or audio file closes the
  box, and so does trashing or purging the boxed file in this tab.
- A video in the box does not advance to the next queue item and does not answer the media
  keys' next / previous.
- The player's keyboard shortcuts do not act while the viewer is on another page; that
  page's own keys work.
- With the selection bar up, the box sits above it.
- User docs: `docs/user-guide/viewers-and-players.md` (a "Mini player" bullet: when it
  appears, restore and close, what closes it, that a queue does not advance from it; the
  media-keys bullet, which no longer holds for the box) and
  `docs/user-guide/keyboard-shortcuts.md` (the player keys do not act while the video is in
  the mini player).

### 10. Non-functional

- No extra request per navigation beyond the page's own (§4). The player is not re-created
  and the stream is not re-requested from 0 when the page changes.
- The box is placed by CSS and reads no layout while the page is still.
- Memory: one player at most, as today.

## Touch points

- `frontend/src/components/player/layer/PlayerLayer.tsx`,
  `frontend/src/components/player/layer/PlayerLayerContext.ts`,
  `frontend/src/components/player/layer/PlayerSlot.tsx`,
  `frontend/src/components/player/layer/MiniPlayerBoxContext.tsx` (the session, its
  states, the box)
- `frontend/src/components/AppShell.tsx` (the layer reads the route for Pending)
- `frontend/src/components/FilePreview.tsx` (the file id and boxability handed to the slot;
  the callbacks it builds, which the session keeps for its whole life)
- `frontend/src/components/FileDetailContent.tsx`,
  `frontend/src/components/FileDetail/hooks/useFileDetailData.ts` (the destination's file
  record for Pending)
- `frontend/src/components/FileDetail/FileDetailContainer.tsx` (the delete action)
- `frontend/src/components/folder/RightPaneFile.tsx`,
  `frontend/src/components/queue/QueuePageContext.tsx` (a queue selection of the session's
  file plays it)
- `frontend/src/components/VideoPlayer.tsx`, `frontend/src/components/loft/LoftPlayer.tsx`
  (pause, leave full screen, Picture-in-Picture state for the session)
- `frontend/src/hooks/useShortcuts.ts`, `frontend/src/components/ShortcutsProvider.tsx`
- `frontend/src/components/player/hooks/useFullscreen.ts` (leaving every instance's full
  screen inside the layer)
- `frontend/src/components/AudioPlayer.tsx` (read: an audio destination's player starts
  after the session's teardown)
- `frontend/src/components/player/hooks/useVideoShortcuts.ts`
- `frontend/src/lib/mediaSession.ts`
- `frontend/src/lib/api.ts` (`deleteFile`, `batchDelete`, `deleteFolder`, `purgeFile`,
  `batchPurge`)
- `frontend/src/lib/bottomChrome.ts`
- `frontend/src/components/SelectionBar.tsx`
- `frontend/src/components/UploadProgress.tsx`
- `frontend/src/components/player/FindOutlineLayer.tsx` (read: draws nothing in the box)
- `frontend/src/lib/playbackProgress.ts`, `frontend/src/lib/watchedRangesStore.ts` (read:
  their per-file rule is invariant I1)
- `frontend/src/app/globals.css`
- Unit tests: new session-state tests beside the layer
  (`frontend/src/components/player/layer/__tests__/`), and
  `frontend/src/hooks/__tests__/useShortcuts.test.ts`,
  `frontend/src/lib/__tests__/mediaSession.test.ts`,
  `frontend/src/__tests__/uploadDrawerPlacement.test.tsx`,
  `frontend/src/lib/__tests__/bottomChrome.test.ts` where they exist.
- Real-browser tests: new desktop cases in `frontend/e2e-components/` that mount the real
  layer, slot and file page inside a client-side router fixture, for I1–I9 (element
  identity across navigation, `currentTime`, request log, box geometry, key handling),
  registered in `frontend/e2e-components/projects.ts` `DESKTOP_ONLY` and
  `frontend/e2e-components/spec-viewport.spec.ts`; the fixtures in
  `frontend/e2e-components/fixtures/` that host the layer.
- R-5 in the running app: I2, I4, I5, I7 and I8 with a real stream and a real YouTube
  `.loft`. System Picture-in-Picture (step 4, I2) is checked in Chromium where it opens
  under automation; otherwise it is recorded as pending.
- `docs/user-guide/viewers-and-players.md`, `docs/user-guide/keyboard-shortcuts.md`
- `DESIGN.md` (the z-index table's mini-player entry stays `z-40`; read)
- Rules passed through: `.claude/rules/design-decisions.md` (watch history: completion
  records the final position and never deletes; the view-only POST never overwrites
  playback markers; full page loads for Lock, Unlock and the end of `/setup`),
  `.claude/rules/frontend-conventions.md`, `DESIGN.md`.

No protected path is edited.

## Invariants

I1. Every progress and played-range send made by a player carries the id of the file that
player is playing. With file A in the box, opening the page of file B and playing B sends
nothing for A under B's id and nothing for B under A's id, and A's teardown sends go out
before B's `GET /progress`. While A is in the box, its periodic progress and played-range
sends continue.

I2. At 1280x800 and 1440x900 in a browser, a client-side navigation from the page of a
playing boxable file (native video and YouTube `.loft`) to a page that is not a player page
keeps the same `<video>` element or provider iframe: `currentTime` keeps advancing across
the navigation, no new stream request starts at byte 0, and the box is drawn 320x180 with
its right edge 16px from the viewport's and its bottom edge 16px above the safe-area bottom,
or 16px above the selection bar's top while that is shown; the upload drawer overlaps the
box in neither position. Leaving from pseudo or system full screen ends with the box drawn
and `document.fullscreenElement` null, and full screen entered from the box (a double
click, the browser's controls) ends with the same box, element and play state. The box is
320x180 in the browser-controls and YouTube UI modes too.

I3. A navigation away from a boxable file's page while it is paused, at a viewport below
768px, or in the iOS shell, and any navigation away from an audio, Vimeo, link-card or
restricted-card page, leaves no box and no mounted `<video>` or provider iframe for that
file.

I4. With a session Pending or Detached, opening the page of another video, `.loft` or audio
file leaves no box and no `<video>` element or provider iframe of the session's file once
that file's record has been read, before the new file's player is created; from Pending
with the record read within 1 second, no frame between the two pages draws the box; the
new file plays or not as SPEC-CORE-190 I11 and the Autoplay preference say. A successful trash or purge from this tab that covers the
session's file (each of the five calls of step 9) leaves no box and no mounted player for
it; trashing it from its own page draws the box at no frame. A failed call leaves the
session as it was.

I5. When the boxed file ends, its watch record holds `position = currentTime` and
`duration = duration`, no completion path calls `deleteWatchProgress` or `clearProgress`,
the URL does not change, and the box is still shown with the same element. Pausing in the
box leaves the box shown.

I6. While the session is Pending or Detached and focus is outside the box, pressing space,
an arrow key, `m`, `f` or `p` outside an editing element changes neither the play state,
the time, the mute nor the full screen of the session's player, for native video and for
the YouTube `.loft` alike, the shortcut sheet lists none of the player's keys, and the
media session's `nexttrack` and `previoustrack` actions are unset; with focus on the box's
frame, space toggles play and the arrow keys and `p` act as on its page. With focus
outside the box, space and the arrow keys do on the page exactly what they do with no
session (the file grid's arrow keys, the page's own contexts, the browser's scrolling).
Once attached again, the shortcuts and the handlers the player asked for are back.

I7. Restore navigates to the last URL that showed the file, with `t` and `find` removed,
and the player there keeps its element, its `currentTime` (within 0.5 s) and its play
state. Opening the session's file page by a link navigation with an explicit `t` seeks to
`t`, also when it equals the earlier link's; by Back / Forward to a URL with `t` it keeps
its time; by a queue action a native video plays and a `.loft` keeps its play state; for
native video and YouTube `.loft` alike.

I8. Close removes the box and the player, after the teardown's sends no progress or
played-range send for that file follows, and `navigator.mediaSession.metadata` is null.
After a video, `.loft` or audio file is opened from the box, the media session's metadata
and play / pause / seek handlers are the new file's. While Attached, a same-file link with
a new `t` seeks the player to it, for native video and YouTube `.loft` alike.

I9. A destination that fails to load, and a navigation whose destination file record is
still being read, never draw the session's player over that page: it is drawn nowhere while
Pending, and the box is drawn no later than 1 second after the slot unmounted. A file
ending in the box, and the media keys' next / previous while Pending or Detached, select no
next item and change no URL, from every queue kind.

I10. After an attach or a Restore, the page's `mediaController` and `videoRef` are the
session's controller and `<video>`, and SPEC-CORE-194 I6 holds on that page, a queue page's
end and next / previous included. Detaching, attaching and restoring send no
`GET /progress`, no stream request from byte 0, and no progress or played-range request
other than the periodic ones and Close's teardown; the YouTube iframe and the `<video>`
are the same objects throughout.

## Revises

SPEC-CORE-190 I2. Selection after an end: after a file in a ready queue ends while its slot is mounted on the queue page, the selected file is the first item after the ended one, in the queue's order, that is a playable item; with loop on, the search continues from the queue's start and stops at the ended item; when no item qualifies, the selected file does not change; the newly selected file starts playing. A file that ends in the mini player of SPEC-CORE-198 selects nothing.
SPEC-CORE-109 I5. Smart Collection playback is `/drive/{drive}?file={id}&queue=smart:{smartId}` (SPEC-CORE-191), and `/files/{id}?smart_collection=<id>` redirects there (SPEC-CORE-192). Ending a file while its slot is mounted on the queue page opens the next queued entry, and ending it in the mini player of SPEC-CORE-198 opens nothing; `queue=` survives next, previous, a queue-row choice, an advance and gallery close; no reorder or remove control is drawn. With no stored queue the page evaluates the saved query once with relevance, and the file starts playing only when the Autoplay preference is on. A failure shows the failure line in the queue pane and is not retried by later navigations. A file not in the queue shows no current row and nothing follows it.
SPEC-CORE-151 I4. The button is rendered only with `MediaControls` mounted, a profile, a finite duration above 0, a seek bar that is not disabled, interactive controls and at least one spot, and `p` (as the matcher reads it, never while an editing element has focus) acts and is consumed only under those conditions and, while the player is in the mini player of SPEC-CORE-198, only with focus inside the box; otherwise there is no button, `P` does nothing and is not consumed, and a label on screen hides, as it does on a change of the registered file or nickname.
SPEC-CORE-194 I6. A chapter press, a description timestamp and an Ask time pill change the player's `currentTime`; the cast button, the frame capture and the addon `videoRef` read the layer's `<video>`; find-in-file frame outlines are drawn on the player as SPEC-CORE-135 I7 states; with focus on the page, space, the arrow keys, `m`, `f` and `p` act on the player as before, except while it is in the mini player of SPEC-CORE-198 and focus is outside the box; on a queue page the end of a file and the media session's next / previous move through the queue as SPEC-CORE-190 states, and do nothing while the player is in that mini player; focus mode's header reveals when the pointer enters the top strip over the player, an iframe included (SPEC-CORE-128 I10).
SPEC-CORE-194 I13. While one slot is served, a second slot that mounts draws an empty box of its size and no player; when the served slot unmounts, the first player is gone before the second slot's player is created, except that the mini player of SPEC-CORE-198 keeps the player past its slot's unmount and a later slot of the same file takes that same player.
SPEC-CORE-140 I6. In the pointer and compact layouts, the −10 / +10 buttons and the `useVideoShortcuts` arrow keys reveal the whole bar, and the arrow keys still seek by 10 and 60 seconds, except while the player is in the mini player of SPEC-CORE-198 and focus is outside the box, where the arrow keys do not reach it.

## Checked, no action

- **Audio and phone widths.** Deferred by the owner to a later phase. Audio uses its own
  in-page `AudioPlayer` outside the layer, so boxing it later also moves it into the layer;
  the phone needs a box placement over its bottom chrome.
- **Queue advance from the box.** Out of phase 1 by the owner's choice. The queue lives in
  the queue page (`FolderQueueHost`, `QueuePageContext`).
- **SPEC-CORE-190 I11 (a queue selection starts playing).** Holds as written, its `.loft`
  exception included: a queue action that selects the session's file attaches it, and
  plays it when it is a native video (step 8).
- **A box drawn before a player page of another file is known.** From Detached, and after
  Pending's 1 second, the box stays until the destination's record arrives and then goes
  (I4). Hiding it during that read would need a Detached → hidden state for one fetch.
- **A file moved in this tab while detached, then its new folder trashed.** The session
  compares against the latest record it saw; a move made from a listing while the file is
  boxed is not seen, so that trash leaves the box playing until the stream fails.
- **`emptyTrash` and `purgeAllMissing`.** They reach the session's file only if it was
  already trashed or lost without the session noticing (another tab, the scanner), so they
  are not hooked.
- **The old file keeps sounding while Pending.** Between leaving a playing file and the
  destination's record arriving (one `GET /api/files/{id}` on the LAN, or the list's copy),
  the old file is still audible; at most 1 second. Stopping it at once would lose the box
  for every destination that turns out not to be a player page.
- **Viewport crossing 768px while the box is shown.** The width gate applies when the slot
  unmounts. A box already shown stays until closed.
- **Leaving the drive.** The box keeps playing on another drive's pages. It shows no title,
  drive or path, every page keeps its own access checks, and Lock is a full page load.
  Playing a file the viewer opened is not a cross-drive feature.
- **Overlap on other pages.** By the owner's choice only the selection bar is avoided.
  Toasts (`z-[100]`) and bottom-right notices may overlap the box; the image gallery, the
  PDF and archive full-screen viewers and EPUB pseudo full screen cover it.
- **Full screen and Picture-in-Picture from the box.** No control is added; the player's
  own UI may enter them and they return to the box (owner's choice). The `f` key reaches
  the boxed player only with focus inside the box (I6). Forcing the compact layout in the
  box was rejected: removing the native or YouTube full-screen button means rebuilding the
  player, which reloads the YouTube iframe.
- **Detection of other tabs' and the scanner's deletions.** Not possible with today's
  browser events (`drive.structure_changed` carries only the drive). Adding file ids to a
  browser event is a separate change.
- **The scroll-out box.** Removed by SPEC-CORE-194 and not brought back: scrolling the slot
  out of view on its own page still draws no box (SPEC-CORE-194 I7).
- **The view-transition snapshot** freezes the box for up to 200 ms during a folder
  navigation (§7). Not addressed.
- **CSS anchor positioning and `moveBefore()`** would avoid the hand-made layer, but are
  not available in every browser the owner uses.
- **Close's write.** Close and replacement use the existing teardown in
  `usePlaybackProgress` and `watchedRangesStore` with its guards (the 1 s minimum change, a
  pending resume, an ad, a usable duration). Close after the end writes only if that
  teardown would.
- **Earlier invariants.** Those that say full screen, focus mode or the beside state never
  remount the `<video>` or the `.loft` iframe (SPEC-CORE-194 I5, SPEC-CORE-128 I3,
  SPEC-CORE-105 I6 and I7, SPEC-CORE-126 I6), that leaving the file page aborts an Ask
  stream (SPEC-ADDON-053 I11), that played ranges go to the file they were captured for
  (SPEC-CORE-026 I10), that the upload drawer stays clear of the mini player
  (SPEC-CORE-030 I13, kept in both box positions by I2), that no cap applies to the
  mini-player frame (SPEC-CORE-113 I8, SPEC-CORE-104 I7) and that the box draws no find
  outline (SPEC-CORE-135 I7) hold as written.
- **Addon extension points.** No addon contract changes (§7), so `docs/ADDON-DEVELOPMENT.md`
  needs no Extension-point entry and no addon is edited.
- **Backend, iOS and `mcp-server/`.** Untouched.
