# Decisions

decision:
ran_in_app: yes
at: 9ed24b51e843e0846a81fb4a97ecfb26617d1207
by: agent
evidence: |
  Scope: a re-run limited to the fix commit 9ed24b51e (Close / Restore in the box, invariant I11) and a
  quick regression of box / Restore / Close. D1 and the rest of the earlier evidence (below) were not
  re-run.
  Environment: worktree video_share-mini-box at the sha above, own clone stack
  (scripts/dev/r5_stack.py clone, port 3101, read-only drives; frontend image built 22:11 JST from this
  tree, its bundle contains the new player-frame check), http://video-share-mini-box.localhost:3101 in
  installed Google Chrome 158 (own profile), window resized over CDP so the viewport is 1280x800.
  Driven only over CDP with Playwright (connectOverCDP): pointer = page.mouse
  (Input.dispatchMouseEvent), keys = page.keyboard. No OS cursor move and no OS-level input. The
  YouTube embed's own <video> time was read through its iframe debug target. Files: .loft
  【日本橋 八重洲】… (folder YouTube), native 6635-ボタンとリボン (folder テスト). Each box was made by
  playing on the file page with a real (CDP) click and leaving by the breadcrumb (client-side).
  "Opacity" is the computed opacity of the Close / Restore container; "hit" means
  elementFromPoint at each button's centre returns that button. Screenshots:
  docs/process/reviews/feature-mini-player-box/r5/rerun-9ed2-*.png (gitignored).

  .loft, YouTube UI mode (the page opened in that mode; iframe src controls=1, no Litloft controls in
  the frame), boxed at x944 y604 320x180:
  - Pointer away over the listing (500,420): opacity 1 (inline style opacity: 1), both buttons hit,
    box not :hover (r1-ytui-p-away). Pointer over the box centre, bottom-middle and bottom-right (hit
    IFRAME, box never :hover): opacity 1. Pointer back on the listing: opacity 1.
  - Restore (CDP click straight from the listing): client-side navigation to ?file=jqdkGcXK972p, box
    gone, same iframe element, 0 iframe load events, same document, embed 386.35 -> 388.76 -> 390.26
    playing (r1-ytui-restored). Left again: boxed, opacity 1 with the pointer away, same iframe. Close:
    box gone, no YouTube iframe target left, same document (r1-ytui-closed).

  .loft, switched back on its page with "Back to the Litloft player" (iframe src without controls=1),
  boxed again:
  - Pointer away over the listing: opacity 0, no inline style, box not :hover; the frame holds the
    Litloft controls (r2-loftlit-p-away). Pointer at the box centre (hit DIV), bottom-middle over the
    Litloft controls (hit INPUT, the seek bar) and bottom-right: opacity 1, box :hover
    (r2-loftlit-p-hover). Pointer back on the listing: opacity 0.
  - Second run in the same mode (r4): the same readings; Shift+Tab from the document reached Restore
    (focus in the box): opacity 1 (r4-loftlit-f-tabfocus); after blur with the pointer away: 0.
  - Restore: same iframe, 0 loads, same document, embed 406.53 -> 408.95 -> 410.45 playing. Re-boxed:
    opacity 0 with the pointer away. Close: box gone, no YouTube iframe target left.

  Native video, Litloft controls mode, boxed at x944 y604 320x180:
  - Pointer away: opacity 0, box not :hover (r3-native-p-away). Pointer at the centre, bottom-middle
    (seek bar) and bottom-right: opacity 1, box :hover (r3-native-p-hover). Pointer back: 0.
  - Shift+Tab from the document: the 29th press reached Restore in the box; opacity 1
    (r3-native-f-tabfocus). After blur with the pointer away: 0.
  - Restore: client-side navigation to the file URL, same <video>, 83.69 -> 86.20 -> 87.71 playing,
    same document (r3-native-restored). Re-boxed: same <video>, 90.34 playing, opacity 0. Close: box
    and <video> gone, same document (r3-native-closed).

  No full document load after each script's first page.goto in any of the four runs.

  Differences from the spec: none seen in this scope. YouTube UI mode now shows Close / Restore with
  the pointer anywhere (I11); .loft Litloft mode and native video hide them with the pointer away and
  show them on hover and on Tab focus.
pending: |
  - Carried from the earlier runs (not re-run here): hardware media keys next / previous while
    boxed; whether the polite live region is spoken by a screen reader; leaving full screen with
    Escape and closing Picture-in-Picture with its own button; audio and video as heard and seen
    (agent_cannot_verify).
  - The 61f527103 run's open item, a hardware pointer over the YouTube iframe in YouTube UI mode, is
    no longer needed: in that mode the buttons are shown without a hover (read above with the
    pointer away and over the iframe). Native browser-controls mode was not re-run at this sha.
author_resolutions:
- claude-read:F1 accept: the untested retirement only matters when the viewer reaches the exact same URL with t by Back, leaves, and returns to it by a link while the file is boxed; the seek missed once is visible and easily redone.
- unspecified 1 accept: needs a Back / Forward to a smart-queue URL that also carries t; no producer writes both.
- unspecified 2 accept: the reading-anchor probes run near the top of the content and the box sits at the bottom right.
- r6 claude-read:F2 fix: the layer is named with its slot's id again (1b2bab2df).
- r6 claude-read:F3..F12 accept: new modules and test files missing from the touch-point list, and the double-click preventDefault that stops the frame and the gesture layer from toggling full screen twice; no behaviour beyond the spec.
- r6 unspecified (Restore flag, leaveAllFullscreen scope, cached record on a ?file= route without a player page, stale shortcut-sheet filter) accept, except the Restore flag, fixed in cb1479210: each needs an uncommon sequence and the user sees it and can redo the action.

## Earlier R-5 at 61f527103 (history)

earlier_r5_61f527103_ran_in_app: yes
earlier_r5_61f527103_at: 61f527103a666b4d6ae697d2fa7ab3fda851ba6e
earlier_r5_61f527103_by: agent
earlier_r5_61f527103_evidence: |
  Scope: a re-run limited to D1, D2 and a regression pass of box / Restore / Close, after fix commit
  61f527103. D3 and D4 and the rest of the earlier evidence (below, at c369bb7d2) were not re-run.
  Environment: worktree video_share-mini-box at the sha above, own clone stack
  (scripts/dev/r5_stack.py clone, port 3101, read-only drives, frontend image built 21:26 JST from
  this tree), http://video-share-mini-box.localhost:3101 in installed Google Chrome 158 (headed, own
  profile, no --autoplay-policy), window resized so the viewport is 1280x800, driven over CDP with
  Playwright (connectOverCDP): pointer = page.mouse (CDP Input.dispatchMouseEvent), keys =
  page.keyboard. The YouTube embed's own <video> time was read through its iframe debug target.
  Files: native 6635-ボタンとリボン (テスト), .loft 【日本橋 八重洲】… (YouTube). Each box was made by
  playing on the file page with a real click and leaving by the breadcrumb (client-side). Screenshots:
  docs/process/reviews/feature-mini-player-box/r5/rerun-61f5-*.png (gitignored).

  D1 (controls below the frame, scrolling):
  - .loft, YouTube UI mode, boxed: "Back to the Litloft player" is in the box's DOM with an inert
    ancestor. Close focused with element.focus(), then Shift+Tab x4: focus went into the YouTube
    iframe (its own controls) and stayed there; never on "Back to the Litloft player". Tab from
    Close: Restore, then out of the box to the sidebar. End and PageDown with focus on Restore, and a
    wheel over the box: no element in the box had scrollTop/scrollLeft != 0 at any step; the player
    frame and the iframe stayed at 0,0 320x180 inside the box (rerun-61f5-r5-ytui-shifttab1,
    -r5-ytui-tabwalk). Same iframe element, 0 iframe loads, embed kept playing.
  - Native, browser-controls mode: "Use Litloft controls" is shown on the page under the frame; while
    boxed it is not in the DOM at all (not merely inert). Shift+Tab from Close went to the <video>
    (its native controls), then on to the listing; no scrolled element; video at 0,0 320x180; same
    <video> element, playing (rerun-61f5-r7-native-browser-shifttab1).
  - .loft Litloft mode and native Litloft mode: Shift+Tab from Close walked Seek, Mute, Pause, the
    iframe/video; no scrolled element; frame at 0,0 320x180.
  - After Restore the below-frame button is back and usable: YouTube UI "Back to the Litloft player"
    inert=false and displayed; native browser mode "Use Litloft controls" inert=false and displayed.

  D2 (Close / Restore revealed on hover), CDP pointer moved in steps from the listing into the box:
  - Native, browser-controls mode: at the box center (hit VIDEO), bottom-right, top-middle and
    bottom-left the button group read opacity 1 and the box matched :hover; back to 0 when the pointer
    left (rerun-61f5-r7-native-browser-hover-center, -hover-left).
  - Native Litloft mode: same, opacity 1 at the four points, 0 after leaving (-r11-native-lit-hover-center).
  - .loft Litloft mode: same, opacity 1 at the four points and while resting 4 s at the center, 0
    after leaving (-r6-loftlit-cdp-hover-center, -hover-left).
  - .loft YouTube UI mode: at the box center (hit IFRAME), bottom-right, top-middle and bottom-left
    the group stayed at opacity 0 and the box did not match :hover (rerun-61f5-r2-ytui-hover-center,
    -r5-ytui-cdp-hover-center). They are shown only while one of them has focus or the pointer is
    on their own top-left spot. Control on the attached file page in YouTube UI mode: with the CDP
    pointer over the iframe, iframe:hover and its parent's :hover were false too, and the document's
    :hover chain stayed on the element last crossed before the iframe. So this driver does not make
    the embedder see hover over the cross-origin YouTube iframe at all.
  - OS cursor (CGEvent mouse moves, Chrome activated with NSRunningApplication): not a clean
    measurement. In the one run where Chrome visibly received the moves (YouTube drew its own hover
    controls in the box), Close/Restore stayed at opacity 0 over the iframe at +600 and +1500 ms
    (rerun-61f5-r5-ytui-os-cursor-over-box). But runs with activation also had clicks this script
    never sent: one opened the listing card under the parked cursor, one paused the embed and focused
    the iframe, and one coincided with a page load; Litloft-mode readings flipped between runs. A
    guarded attempt without activation failed its control (a listing card did not get :hover and
    YouTube drew no hover controls), so its samples are discarded (rerun-61f5-r13-ytui-os-guarded).

  Regression (CDP pointer, Restore and Close clicked on the box's own buttons):
  - Native browser mode: Restore -> client-side navigation to the file URL, same <video>, time
    42.03 -> 44.61 -> 46.12 playing, no document load; left again -> box, same element; Close -> box
    and <video> gone, same document (-r8-native-browser-restored, -closed).
  - Native Litloft mode: Restore -> same <video>, 68.95 -> 70.45 playing; re-boxed; Close -> gone.
    (The first "boxed" line of that run read a listing preview <video>, not the boxed one.)
  - .loft Litloft mode: Restore -> same iframe, embed 320.35 -> 322.89 -> 324.40 playing; re-boxed;
    Close -> box gone, no YouTube iframe target left (-r9-loftlit-restored, -closed).
  - .loft YouTube UI mode: Restore -> same iframe, embed 339.81 -> 342.32 -> 343.82 playing; re-boxed;
    Close -> gone (-r10-ytui-restored, -closed).
  - A paused .loft left by the breadcrumb (YouTube UI mode, first click had not started it): no box,
    no iframe.

  Differences from the spec:
  - D1: not reproduced at this sha in either YouTube UI mode or native browser-controls mode.
  - D2: YouTube UI mode still does not reveal Close / Restore while the pointer is over the YouTube
    iframe, as far as this driver can observe; hover over the embed is not observable with the CDP
    pointer (see the attached-page control above), and the OS-cursor reading that agrees is not clean.
    Litloft mode and native video (both modes) reveal and hide as specified.
earlier_r5_61f527103_pending: |
  - D2 with a hardware pointer over the YouTube iframe in YouTube UI mode: whether Close / Restore
    appear. The CDP pointer cannot make the page see hover over the embed, and the OS-cursor runs
    were contaminated by clicks not sent by the agent.
  - Carried from the earlier run (not re-run here): hardware media keys next / previous while boxed;
    whether the polite live region is spoken by a screen reader; leaving full screen with Escape and
    closing Picture-in-Picture with its own button; audio and video as heard and seen
    (agent_cannot_verify).

## Earlier R-5 at c369bb7d2 (history)

earlier_r5_c369bb7d2_ran_in_app: yes
earlier_r5_c369bb7d2_at: c369bb7d24f08f301418db934ac97ea96617dc78
earlier_r5_c369bb7d2_by: agent
earlier_r5_c369bb7d2_evidence: |
  Environment: worktree video_share-mini-box at the sha above, own clone stack
  (scripts/dev/r5_stack.py clone, port 3101, read-only drives), opened at
  http://video-share-mini-box.localhost:3101 in installed Google Chrome 158 (headed, own profile),
  driven over CDP with Playwright (connectOverCDP). Viewer profile set at /settings. Autoplay
  preference left at its default (OFF). Viewport set by resizing the real window. After a first
  pass Chrome was relaunched without --autoplay-policy, and play/pause went through real clicks on
  the player's buttons. Request evidence: an in-page fetch/sendBeacon wrapper plus a
  PerformanceObserver on video and iframe resources, and a CDP request log with Range headers. That
  CDP log does not see the YouTube iframe's own requests; iframe evidence is the element identity, a
  load-event counter on the iframe, resource-timing iframe entries, and the embed's own <video>
  time read through the iframe's debug target. Screenshots:
  docs/process/reviews/feature-mini-player-box/r5/*.png (gitignored).

  Native video (6635-ボタンとリボン, 7 min, folder テスト), 1280x800:
  - Played on its page, left by the breadcrumb to the folder listing: box at x944 y604 320x180,
    16px from the right and bottom edges; same <video> element; currentTime 60.4 -> 61.9 -> 66.0
    across the navigation; live region text "Player moved to bottom-right corner"
    (07-box-folder-1280). Hover shows Close and Restore top-left plus Pause/Mute and the time
    (08-box-hover). No page reload.
  - Home view, the other drive (テスト画像) and /admin: box kept, same element, time advancing
    (08-box-home, 09-box-other-drive, 10-box-admin). On /admin and the media_import page the
    document has a scrollbar: the box is 31px from innerWidth and 16px from
    documentElement.clientWidth, i.e. 16px left of the scrollbar.
  - Periodic POST /progress (5 s) and POST /played-ranges (15 s) for the boxed file continued.
  - Restore: navigated to the file's last URL (?file=…&sort=created_at&order=desc&nav=folder, no
    t/find), same element, time 105.77 -> 105.80 across the click, still playing. After the click:
    GET /api/files/{id} (+comments, relations, neighbors), the view-only POST /progress {}, then only
    periodic sends. No GET /progress; the only stream request was Range bytes=37191680-, none from
    byte 0 (11-restored).
  - Close: box and <video> gone; teardown sent POST played-ranges and POST /progress;
    navigator.mediaSession.metadata null, playbackState none; nothing sent for the file in the next
    20 s (12-closed).
  - Leaving while paused: no box, no <video>. At a 760px-wide window, leaving a playing video by
    Back: no box, no <video> (13-narrow-left).
  - 1440x900: box at x1104 y704 320x180, 16px right and bottom (a1-1440-box).

  YouTube .loft (【日本橋 八重洲】…, folder YouTube), 1280x800:
  - Litloft controls mode: played, left to a non-player page: box 320x180, same iframe element,
    0 iframe load events, no resource-timing iframe entry after the page's own, playback continued
    (15-loft-box). Restore: same iframe, 0 loads, time 0:21 -> 0:23, only the view-only
    POST /progress {} (16-loft-restored). GET /api/files/{id}/subtitles/0 was requested twice on
    Restore.
  - YouTube UI mode (Player switch -> YouTube): the switch itself created a new iframe and a
    resource-timing iframe entry appeared, so the measure sees iframe creation. Leaving: box
    320x180, same iframe, 0 loads, embed time 71.5 -> 74.6 playing (25-ytui-box). Restore: same
    iframe, 0 loads, embed time 129.61 -> 129.71 -> 131.12 playing (30-ytui-restored).
  - 1440x900: .loft box at x1104 y704 320x180 (c6-loft-fs-left-box).

  Opening another file from the box (1440x900):
  - Native box -> native video (6929-母のちから) from the listing: box gone at 150 ms; old file's
    teardown POST /progress at 72182 ms, new file's GET /progress at 72297 ms; new file paused
    (Autoplay OFF); media session metadata is the new file's and play/pause/seek handlers are set
    again (a6-other-opened). The old file's last 9.6 s stretch (after an arrow-key seek) was not
    sent as a played range: below MIN_COUNTED_SECONDS (10), as today.
  - Native box -> audio (Test audio2): box gone; old teardown played-ranges and progress at
    122597 ms before the audio's GET /progress at 122619 ms; <audio> paused; metadata "Test audio2"
    (a7-audio-from-box).
  - Native box -> .loft: box gone after the record read; old teardown POST /progress at 152433 ms
    before the .loft's GET /progress at 152863 ms. The .loft started playing on open (Autoplay OFF).
    Control without any box: opening the same .loft from the folder also starts it playing
    (a10-loft-control-open).
  - Opening a native video page while a .loft box was shown closed the .loft box (c8).

  Trash (1440x900, cloned DB):
  - Single: boxed 耳ソージ… trashed from the listing's context menu and its in-app confirm: DELETE
    succeeded, box and <video> gone within 200 ms, teardown sends followed (e2, e3).
  - Batch: boxed 玄関ぐらし… plus another file selected with Cmd+click, selection bar Move to
    Trash, confirm: POST /api/files/batch/delete, box gone within 200 ms (e6, e7).
  - Own page: playing アメリカ人が… trashed from File actions on its own page: the page navigated
    to the listing; a MutationObserver plus requestAnimationFrame watcher saw zero frames with
    [data-mini-player-box] (e8).
  - Selection bar shown: box bottom 16px above the bar's top at 1440x900 (767 vs 783, a3) and
    1280x800 (667 vs 683, f1); back to 16px from the bottom when the bar goes.

  Keys (native box on the listing, focus on body): Space, ArrowRight, ArrowLeft, ArrowDown, m, f, p
  changed neither the boxed video's time (kept advancing), play state, mute nor full screen;
  Space/arrows scrolled the listing (a4). After clicking the box frame (that click itself paused, as
  on the page): Space played, Space paused, ArrowRight +10 s, m muted (a5). Pausing in the box left
  the box shown.

  Queue and end (folder Play queue, 新型MacBook Pro… 31 s): selected from the queue pane, seeked
  to 18 s, left to the listing. On leaving, nexttrack and previoustrack were set to null and
  play/pause/seek handlers set again (wrapped navigator.mediaSession.setActionHandler). The file
  ended in the box: URL unchanged, no next item selected, box shown with the same ended element;
  POST played-ranges and POST /progress {position 31.277279, duration 31.277279}; no delete call;
  own GET /progress read back {position 31.277279, duration 31.277279} (d4). Control: the same file
  ending on the queue page advanced to the next item.

  Links with t (search result timestamp links /files/{id}?t=N):
  - Native boxed at 230 s, link t=172: attached, same element, currentTime 172.02 (b5). Folder
    (box), then Back to the t=172 URL: attached at 184.24, no seek; Forward (box) and Back again: no
    seek (b6). Boxed again, the same t=172 link again: seeked to 172.56. While attached, a same-file
    navigation to t=60: seeked to 60.01, no GET /progress.
  - .loft boxed at 409 s, link t=174: attached, embed time 175.19, same iframe, 0 loads. Folder,
    then Back to the t=174 URL: time kept (180.2 -> 181.6). While attached, same-file navigation to
    t=60: embed time 61.74, same iframe.
  - The while-attached same-file navigation used window.next.router.push (the app's own router):
    no in-page link with t to the open file was found on the file page (the Find tab and the
    transcript seek without a link).

  Full screen and Picture-in-Picture (1440x900; the Chrome window had to be in front for
  requestFullscreen to succeed):
  - .loft in system full screen (the player's Full screen button), then a client-side navigation
    to the folder: box drawn, document.fullscreenElement null, same iframe, playing (c6).
  - Double click in the .loft box: full screen (c7-loft-box-dblclick-fs); leaving returned to the
    same box, same iframe, playing. Escape sent over CDP did not leave full screen, so
    document.exitFullscreen() was used.
  - Native the same: full screen then navigation -> box, fullscreenElement null (c8); double click
    in the box -> full screen; exitFullscreen -> same box, same element, playing.
  - Native Picture-in-Picture from the player's settings, then navigation to the folder: PiP stayed
    open and the layer frame was present with visibility hidden, nothing drawn (c10-pip-left);
    after document.exitPictureInPicture() the box was drawn with the same element, playing
    (c10-pip-closed-box).

  Failure case: from the box, navigation to a missing file id (?file=ZZZZZZZZZZZZ): box stays over
  the failure view (d5).

  Navigation method: the full-screen and Picture-in-Picture leaves in the first pass, the b12
  navigation to the .loft page and the 404 destination used window.next.router.push (the app's own
  client-side router), not a click on a link.

  A paused .loft left by a link click: no box and no iframe (a10, b1, and the second pass below).

  Second pass (fresh clone of the data, Chrome without --autoplay-policy, 1280x800, every play and
  pause through the player's buttons):
  - Native paused with the Pause button, left by the breadcrumb: no box, no <video>. At 760px wide,
    played with the Play button, left by the breadcrumb: no box, no <video>.
  - Native in system full screen, left with the browser's Back (page.goBack) to the listing: box
    drawn, fullscreenElement null, same element, playing (h3-native-fs-back-box).
  - Autoplay: the settings switch read aria-checked=false (OFF) before; switched ON, then a native
    video opened from the box started playing (t 0.02 -> 2.53); switched back OFF.
  - .loft keys, Litloft controls mode, focus on body, listing scrolled to 0: Space, ArrowDown,
    ArrowRight, ArrowLeft, m, f, p left the embed's time advancing, play state, mute and full screen
    unchanged; the listing scroller moved 0 -> 704 (Space) -> 744 (ArrowDown), exactly as the same
    keys with no session (baseline run on the same listing). The shortcut sheet (?) listed only File
    Browser and Global keys (i2-shortcut-sheet-loft-box). After clicking the box frame (focus inside
    the box; the click did not pause the .loft): Space paused, Space played, ArrowRight +10.9 s, m
    muted and unmuted the embed.
  - .loft keys, YouTube UI mode: the same seven keys with focus on body: embed unchanged, scroller
    0 -> 704 -> 744 as the baseline. After clicking the iframe (focus in the iframe; the click itself
    paused, YouTube's own behaviour): Space played, Space paused.
  - .loft Close: box and iframe gone, no YouTube iframe target left, teardown POST /progress
    {position 70.89, duration 1445}, metadata null, playbackState none, nothing more for the file in
    20 s. No played-ranges send at that Close.
  - .loft from the YouTube folder's Play queue: seeked to 1417 s on the queue page, left by the header
    breadcrumb: box drawn; nexttrack set to null on leaving (previoustrack had not been set). The
    embed ended in the box (ended true at 1444.52): URL unchanged, box still shown with the same
    iframe, no next item; final sends POST played-ranges and POST /progress {position 1444.521,
    duration 1445}; own GET /progress read back {position 1444.521, duration 1445} (i9). Control: the
    same .loft seeked near its end on the queue page advanced to the next queue item (i8).

  Not run by this R-5: a queue action that selects the boxed file (native plays, .loft keeps its
  state); system Picture-in-Picture with a .loft; Restore and Back/Forward for the .loft at
  1440x900 (they ran at 1280x800).

  Progress read back with own GET /progress after the runs: 6635… {position 127.34, duration
  415.02}; .loft {position 217.47, duration 1445}.

  Differences from the spec:
  - D1. YouTube UI mode: the "Back to the Litloft player" button is inside the box. It is clipped
    at rest but focusable: Shift+Tab from the box's Close button focuses it, and the box content
    then scrolls so the button is drawn inside the 320x180 box with the frame shifted up
    (28-ytui-shifttab). Spec step 5: the buttons drawn below the frame are not shown in the box.
  - D2. YouTube UI mode: moving the pointer into the box over the YouTube iframe does not reveal
    Close / Restore (their container stayed at opacity 0, 28-ytui-hover-enter). They appear only
    when the pointer passes over their own top-left spot (29-ytui-hover-topleft). In Litloft
    controls mode and for native video, hover shows them.
  - D3. On teardown of a boxed file (opening another file, Close), setActionHandler("nexttrack")
    is called with a handler and then with null within 1 ms, before the next file's handlers are
    set.
  - D4. Autoplay OFF, a .loft with stored progress starts playing when its page opens by a
    client-side link: from the box (a9) and with no box at all. The second pass isolated it: a .loft
    with no stored progress opened paused three times in a fresh document (also right after a native
    box was closed); after it was played to 10.46 s, paused and left (no box), reopening it from the
    folder started it playing at 17 s. A full page load of the same .loft stayed paused (s14). So
    the .loft-from-box path matches the no-box path; the mismatch with the Autoplay preference is
    not specific to the box. Native and audio files opened from the box followed the preference
    (paused with OFF, playing with ON).
earlier_r5_c369bb7d2_pending: |
  - Hardware media keys next / previous while boxed: only the handler state was observed
    (nexttrack / previoustrack null); no real key press.
  - Whether the polite live region is spoken by a screen reader, including while
    Picture-in-Picture hides the frame.
  - Leaving full screen with the Escape key and closing the Picture-in-Picture window with its own
    button (exitFullscreen / exitPictureInPicture were called instead).
  - Audio and video as heard and seen (agent_cannot_verify).
