# Decisions

decision:
ran_in_app: yes
at: 792e0006e2831b89b7e8ee6104ada207d0e61a7b
by: agent
evidence: |
  Environment: the worktree's own stack (`scripts/dev/r5_stack.py clone`, port 3101, cloned data,
  drives read-only, frontend image built from this tree at 2026-11-29 14:17 JST), opened at
  http://video-share-mini-key.localhost:3101. Browser: the installed Google Chrome 158, run with
  `--headless=new --window-size=1280,800 --autoplay-policy=no-user-gesture-required` and a fresh
  profile, driven over CDP by Playwright (`page.keyboard.press("i")`, CDP mouse). The window is
  1280x800, so the page is 1280x713. Viewer profile "r5-agent" set at /settings. Files: native
  video 動画/アニメ Alx1ShvKJ5ny, YouTube .loft 動画/YouTube l5LekH6cdRk3, audio 動画/JdjUZq4ThkJv.
  The player element was tagged (`data-r5`) and the document given an id. Unless a step says
  otherwise, after each `i` below the tag and the document id were unchanged (no reload, same
  element) and the time kept running from where it was. Native playback was started with
  `video.play()`, the .loft with Litloft's Play button, YouTube UI mode with a click inside the
  iframe. Focus was moved to the body before each `i` unless the step names another focus.
  Screenshots are in docs/process/reviews/feature-mini-player-key/r5/ (gitignored) and are
  described below.

  Minimize and restore, native video, Litloft controls, 1280:
  - アニメ listing -> card -> file page, playing at 2.7 s, `i`: URL became the listing, the same
    <video> drawn at 944,604 320x180 bottom-right, still playing (03-boxed-playing.png). Note: a
    second <video> appears on the listing when the pointer rests on a card; that is the card's
    hover preview, not the player.
  - Box on the listing, `i`: file page URL (`?file=...&sort=...&nav=folder`) back, same element,
    28.1 -> 29.7 s over 1.5 s, playing (04).
  - Box on the other drive's home (テスト画像, reached by the drive switcher), `i`: back to the file
    page, 46.7 -> 48.9 s (05, 06). Box on /admin (reached by the sidebar), `i`: back, 52.4 -> 54.4 s
    (07).
  - Box on /admin with focus on each of the box's buttons in turn (Pause, Mute, Close mini player,
    Return player to original position), `i`: each time it returned to the file page, playing, the
    focused button not activated (08-focus-*.png).
  - Paused at 92.1 s, `i`: boxed on /admin, still paused at 92.1 s 1.5 s later (09); `i`: back,
    paused at 92.1 s. (The destination was /admin, the last non-player route this tab committed.)
  - Litloft's Full screen button: `document.fullscreenElement` = player-frame, video 1280x713
    (10). `i`: full screen left (`fullscreenElement` null, no pseudo frame), boxed at 320x180 on
    the listing, playing, same element (11).
  - Player settings panel open (Playback speed sheet, 12), `i`: nothing, not consumed.
  - Browser controls mode (settings toggle; `video.controls` true, 13): `i` with focus on the body
    boxed it and `i` restored it (14), still in browser controls mode.
  - Browser controls mode, the video's own full-screen button: `fullscreenElement` = VIDEO (16).
    The first `i` never reached the page (window capture listener saw no keydown) and nothing
    happened (17). After a click on the picture (which paused it), `i` left full screen and boxed
    it paused (17c). See difference 1.
  - Browser controls mode, after a click on the native seek bar: no key at all reaches the page
    (`i`, `x`: zero keydowns seen by a window capture listener) until focus moves; `i` after a
    click on the picture, or with focus on the body, acts (18, 20). See difference 1.
  - A video played to its end (`ended` true), `i`: boxed, paused at the end (19).

  YouTube .loft, 1280:
  - Litloft controls, playing at 0:38, focus on the body, `i`: boxed 320x180 on the YouTube
    listing, the time shown by Litloft's controls went 0:40 -> 0:43 in the box, iframe `load`
    count 0 (no reload) (23); `i`: back, 0:46, playing (24).
  - Paused at 0:56, `i`: boxed, still 0:56 and Play shown 2 s later (25); `i`: back, 0:56 paused.
  - Settings panel open on the .loft page (26), `i`: nothing, not consumed.
  - YouTube UI mode (Player setting): a click inside the iframe put focus in it; `i` then never
    reached the page and nothing happened. After a click on the page outside the player (focus
    body), `i` boxed it with YouTube's UI in the box, iframe load count 0 (30). Playing case: the
    picture in the box changed between two shots 2.5 s apart, and `i` restored it, still moving
    (34, 35).
  - Litloft full screen on the .loft (`fullscreenElement` = player-frame, 36), `i`: full screen
    left, boxed 320x180, 1:43 and still playing (37).

  Nothing happens (each with the key reaching the page and `defaultPrevented` false, the URL, the
  box and the element unchanged; each followed by a positive control where `i` then acted):
  - Box shown: typing `i` into the folder's "Filter in this folder..." input (field became "i",
    40); in the search palette's input (41) and with the palette open and focus on the body; in
    the quick note textarea (42) and with it open and focus on the body; with the shortcut sheet
    open (43). Positive control after closing all: `i` restored.
  - File page attached (.loft): the comment box (field became "i", 46); the rename dialog's name
    field (field became "i.loft", not submitted, 48); the player settings panel (49); search
    palette open; quick note open; shortcut sheet open. Positive control: `i` minimized.
  - Audio page (m4a, playing): `i` did nothing, not consumed, audio kept playing, no box (53).
  - Listing with no session: nothing, not consumed.
  - With the File actions menu open on the .loft page (inspector, not the header), `i` minimized
    the player (47). The spec's blocking list names only menus opened from the header.

  Overlay sidebar (page width 900, the sidebar's `aria-modal="true"` panel open):
  - Box shown, `i`: returned to the file page with the sidebar still open over it (57).
  - File page attached, sidebar open, `i`: boxed 320x180 (58).

  Shortcut sheet (`?`):
  - en, playing .loft page: a "Mini player" section first, with "Send to the mini player  I",
    separate from "Video Player" (50). Boxed: "Mini player / Return the mini player  I" (51).
    Listing with no session, and audio page: no Mini player section (52).
  - ja (language switched at /settings): playing video page "ミニプレイヤー / ミニプレイヤーにする  I"
    (54); boxed "ミニプレイヤー / ミニプレイヤーから戻す  I" (55); listing with no session: no
    ミニプレイヤー section.

  390x844 (CDP device metrics mobile:true, touch emulation, pointer coarse; `innerWidth` 390):
  - The box already shown became 192x108 at 182,720 (60). `i`: back to the file page, video
    390x219 (61). `i`: boxed 192x108, playing, same element (62).
  - `f` entered system full screen (`fullscreenElement` set, 63); `i`: full screen left, boxed
    192x108, playing (64); `i` restored.
  - Holding `i` (one keydown plus five auto-repeat keydowns, then keyup) from attached: boxed once;
    the first keydown consumed, the five repeats `repeat: true` and not consumed (65).

  Holding `i` at 1280: from the box, restored once (repeats not consumed); from the file page,
  boxed once (66).

  Differences from the spec, for the author:
  1. Browser's own full screen in browser controls mode (SPEC-CORE-201 step 3, step 4): after the
     video's native full-screen button is clicked, focus sits on Chrome's media controls and no
     key reaches the page, so `i` does nothing until the viewer clicks the picture (which also
     pauses it). The same holds after any click on the native controls (seek bar) outside full
     screen. Step 4 lists the browser-controls mode with focus on the page; whether focus on the
     native controls counts as "on the page" is not said.
  2. Not a difference in behavior, recorded for the reader: `i` acts while an inspector menu
     (File actions) is open, since only header menus block.
pending: |
  - Pseudo full screen: not produced. On desktop Chrome the Fullscreen API succeeded every time
    (also at 390 coarse), so the pseudo path (native refused on a coarse pointer) never opened;
    covered only by the e2e-components tests.
  - A menu opened from the header (`isHeaderMenuOpen`): not produced. No header control in this
    build and addon set carries `aria-expanded` at 1280, 900 or 390 (search, quick note and
    capture basket open `aria-modal` dialogs; the avatar navigates to /settings).
  - Picture-in-Picture and the box hidden under a raised inspector sheet (restore from those
    states): not attempted.
  - From PROJECT.md agent_cannot_verify: audio and video as seen and heard, playback on the real
    home LAN and other household devices, the iOS app (no layer in the shell).
  - A real keyboard on a physical phone-width device (the 390 run was device emulation in Chrome).
author_resolutions:
- claude-read:TC-1 accept: R-5 drove `i` on a YouTube `.loft` in Litloft controls and YouTube UI mode (boxed, restored, no iframe reload); the boxable check is shared with the swipe.
- claude-read:TP-1..TP-4 accept: e2e registries, the shared fixture's locale switch, the SPEC-CORE-198 I6 sheet test now comparing the sheet without the new Mini player section (I6 protects that none of the player's keys are listed, which still holds), and the store publishing a controller change so a late controller lists the row; none changes behaviour beyond the spec.
- unspecified 1 accept: Super+I reaching the page on Linux toggles the box; the OS usually takes the chord.
- unspecified 2 accept: needs a push that never commits, which ordinary client-side navigation does not produce.
- unspecified 3 accept: a non-modal menu outside the header does not block `i` (spec step 1); the viewer can go back.
- unspecified 4 accept: the Mini player section changing its place in the sheet between attached and detached is visual only.
- unspecified 5 accept: one extra layer render per controller change, nothing visible.
- R-5 notes accept: with focus on Chrome's own media controls (browser-controls mode) no key reaches the page, as for every shortcut today; the inspector's File actions menu does not block `i`, as the spec says.
