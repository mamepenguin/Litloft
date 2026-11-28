# Decisions

decision:
ran_in_app: yes
at: c369bb7d24f08f301418db934ac97ea96617dc78
by: agent
evidence: |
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
pending: |
  - Hardware media keys next / previous while boxed: only the handler state was observed
    (nexttrack / previoustrack null); no real key press.
  - Whether the polite live region is spoken by a screen reader, including while
    Picture-in-Picture hides the frame.
  - Leaving full screen with the Escape key and closing the Picture-in-Picture window with its own
    button (exitFullscreen / exitPictureInPicture were called instead).
  - Audio and video as heard and seen (agent_cannot_verify).
