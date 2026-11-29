# Decisions

decision:
ran_in_app: yes
at: 21f8b8e9feb5668b9c80d018985d9b7d475cce48
by: agent
evidence: |
  Run 4, at 21f8b8e9feb5668b9c80d018985d9b7d475cce48, after 21f8b8e9f (the phone's full-screen
  folder tree panel counts as an overlay). Narrow run on the iPhone 17 only. Stack on :3994 rebuilt
  from this tree; app unchanged, launched with .r5/sim.sh. Input only with idb ui tap. Screenshots
  in shots/r5d/. "Picture moves" is a pixel diff of the box area (x 194-386, y 716-824 pt) between
  full-resolution screenshots about 2 s apart; the box's presence was also read from idb ui
  describe-all (its close and Pause buttons at y 716). The progress line length was read from
  the full-resolution screenshots (row y 822 pt). The page's DOM was not read.
  T1 Box after leaving a playing video. PASS. Home -> Library -> アニメ -> 7417 card -> play, then
    Back (アニメ): box drawn at x 194, y 716 pt, picture moved (91% between T1-box-1 and T1-box-2).
  T2 Tree panel hides the box. PASS. The header's "Show tree" toggle opened the folder tree panel
    over the whole page below the header; no box was drawn and describe-all listed no box buttons,
    on two screenshots about 3 s apart (T2-tree-open-1, -2). Time continued: the box's progress line
    was 125 pt before the panel opened and 138 pt right after it closed (about 27 s at this video's
    length, roughly the time the panel was open).
  T3 Close the panel with its x. PASS. The box was drawn again at y 716 (describe-all) and its
    picture moved: T3-closed-1..6 diffs 0.6%, 1.2%, 88.2%, 88.0%, 0.7% (held cartoon frames between
    the large changes); the picture also showed a different scene from the one before the panel.
  T4 Open the tree again and pick a folder. FAIL. The panel opened and the box was hidden
    (T4-tree-open). A tap on 写真 in the tree highlighted 写真 but the panel stayed open, still after
    about 11 s (T4-picked-4, -5); a tap on 旅行 did the same (T4-picked2-1). No box was drawn while
    the panel stayed open (describe-all). After the panel's x: the page behind was 旅行 (the pick
    had opened the folder), the box was drawn at y 716 and its picture moved (T4-after-close-1..6
    diffs 1.9%, 0.1%, 76.3%, 83.5%, 89.2%).

  Run 3, at 0ca66978a7c3aa0c74261de36121b888320fb00e, after bae945213 (the box's offset above the
  selection bar). Narrow run on the iPhone 17 only. Stack on :3994 rebuilt from this tree; app
  unchanged from run 2, launched with .r5/sim.sh. Input only with idb ui tap. Screenshots in
  shots/r5c/, shrunk to 800 px after measuring; edges were read from the full-resolution
  screenshots (1206x2622 px, 3 px per pt), box frames also from idb ui describe-all (the box's
  buttons). The screenshots lagged the screen by several seconds in this run, so each was retaken
  until it matched describe-all. The page's DOM was not read: the app's web view was not listed by
  ios_webkit_debug_proxy, so the bar's own rect comes from pixels only.
  S1 Box after leaving a playing video. PASS. 7417 played from アニメ (Library -> アニメ -> card ->
    play), Back to アニメ: box at y 716-824 pt (close button frame y 716), bottom edge 50 pt above
    the screen bottom (S1-box).
  S2 Selection bar. PASS, with a 1 pt difference to note. Folder "..." -> Selection mode -> tap the
    7988 card: "1 selected" bar at the bottom; the box moved up to y 595-703 pt (describe-all: close
    button y 595; last box pixel row 702.67, white from 703.0). The bar's top edge is a 1 pt grey
    line (RGB 231) at y 718.0-719.0 pt, white above it from 703 to 717.67 (a faint 253-254 fade on
    the last px rows). Box bottom to the bar's top line: 15 pt to the line's outer edge, 16 pt to its
    inner edge; the spec value is 16 pt. Same numbers on the second entry (S4-selected-again).
    Before the fix the gap was about 50 pt (run 1 phone-21-select). (S2-selected)
  S3 Toast above the box with the bar shown. NOT DONE. The selection bar offers Tag, Move and "...";
    "..." opens Rename, Add to collection, Copy, Cut, Move to Trash (S3-selection-menu, box hidden
    while the menu was open). Only Copy changes no data; it ended selection mode and showed the
    "Copy 1 files / Paste here" banner at the top, no toast (S3-after-copy-1..3; -1 is a lagged frame
    still showing the menu). The box went back to y 716 when the bar went away. The banner was
    dismissed with its x. The other actions change data or open a dialog, so no toast was shown with
    the bar and the box together.
  S4 Clear the selection. PASS. Selection mode again, 7988 selected (box y 595, S4-selected-again),
    then the bar's x: the bar went away and the box returned to y 716-824 pt, bottom edge 50 pt above
    the screen bottom, as in S1 (S4-cleared).
  Also seen: a tap on the folder header's "Show tree" switch opened the folder tree panel over the
    page; the box stayed drawn over that panel (note-tree-panel-open). Closing the panel left the box
    in place.

  Run 2, at 8523a4b527b174285f019aea56098674f13f2ab6, after the fixes for run 1's step 6 failures.
  Same setup as run 1 (stack on :3994, app rebuilt from this tree, input only with idb ui
  tap/swipe/key). Screenshots in shots/r5b/ (phone-*, pad-*), shrunk to 800 px. "Picture moves"
  means a pixel diff of the box area (or the page frame) between screenshots taken about 1.5-2 s
  apart, read from the full-resolution screenshots before shrinking; files ending -1..-4 are those
  series. The video is a cartoon with held frames, so one pair can be 0% while the series moves.
  Steps 1-5 and 7-10 of run 1 were not repeated; step 11 stays not done. The inspector sheet was
  not tried on the iPad: at 1024 pt the file page shows the inspector as a side panel and a note
  page has no peek strip (pad-B7-note-page).
  A Quick regression. PASS on both. iPhone 7417 played and Back to アニメ: box drawn, picture
    moved (89% between phone-A2-box and phone-A2b-box); a tap on it opened the page playing at 0:24
    with the picture moving (89%) (phone-A3-restored, phone-A3b-restored). iPad 7442: same
    (pad-A2-box-1..4: 2%, 12%, 64%; pad-A3-restored-1..4: 74%, 3%, 85%).
  B Overlays over the box, then closed. PASS on both. Not drawn while open, drawn again after, and
    the picture moved in each closed series:
    - header search: iPhone full-screen panel (phone-B1-search-open; after: 0%, then 84% between
      phone-B1b and phone-B1c); iPad dialog (pad-B1-search-open; closed with Esc; 68%, 0%, 8%).
    - "Add to collection" from a card's long-press menu: iPhone (phone-B3-collection-open; 13%,
      17%, 1%); iPad (pad-B3-collection-open; 83%, 5%, 80%).
    - "Move" from the same menu: iPhone (phone-B4-move-open; 2%, 84%, 83%); iPad (pad-B4-move-open;
      0%, 4%, 80%).
    - sidebar: iPhone (phone-B5-sidebar-open; 0%, 0%, 72%); iPad (pad-B5-sidebar-open; 60%, 34%, 5%).
    - the file menu itself, closed by a tap outside: iPhone (phone-B6-file-menu-open; 4%, 1%, 2%,
      and 83% from -1 to -5 about 6 s later); iPad (pad-B2-file-menu-open; 88%, 88%, 8%).
    - inspector sheet raised on a note page (R5-vec-partition-note, reached by Notes) with 7417
      boxed, iPhone only: hidden while raised (phone-B7-inspector-raised); after a swipe down the
      box came back above the peek strip and moved (5%, 4%, then 63% from -1 to -5).
    Opening another video's page (7988) from the folder ended the box (phone-B7-other-page), so the
    inspector was tried on a note page instead.
  C Session detached while an overlay is open. PASS on the iPad; iPhone see below.
    - iPad: 7442 playing on its page, sidebar opened (pad-C1-sidebar-on-page), `i` (HID 12) with the
      sidebar open: the page behind became the folder and no box was drawn (pad-C2-after-i-sidebar-
      open); after the sidebar closed the box was drawn and moved (15%, 77%, 0%).
    - iPhone: 7417 playing, sidebar opened (phone-C1-sidebar-on-page), Notes picked. The sidebar closes
      on the pick, so the overlay is not open after the detach. A screenshot taken right after the tap
      (phone-C2-just-after-pick) shows the sidebar still sliding out at the left edge, the 7417 page
      still shown with its frame empty, and the box already drawn at the bottom right. Then Notes
      with the box moving (40%, 88%, 1%; phone-C3-after-close-1..4).
  D From the box back to the page after B. PASS on both. iPhone (from the note page): 7417 page,
    picture moved (24%, 0%, 70%; phone-D-restored-1..4). iPad (from the note page): 7442 page
    (1%, 3%, 81%; pad-D-restored-1..4).

  Run 1, at 82026ef265a5069f6904fb34f5f4b411828b2e89.
  iOS Simulator, Debug build of this tree (.r5/dd/.../Litloft.app) against the R-5 stack on :3994,
  driven only with idb ui tap/swipe/key. iPhone 17 (402x874 pt, iOS 26.5) and iPad Air 13-inch M4
  (1024x1366 pt). Screenshots in shots/r5/ (phone-*, pad-*). Measurements are read from the
  full-resolution screenshots. The page's DOM was not read: the app's web view did not show up
  in ios_webkit_debug_proxy (no pages listed), so no bridge messages were observed.

  1 Leave a playing native video (iPhone: 7417 from アニメ, Back). PASS. Native box at x 194-386,
    y 716-824 pt = 192x108, right margin 16, bottom 50 pt above the screen edge (34 inset + 16),
    rounded corners, close and pause at the top left (centres +22 / +66 pt), white 3 pt progress
    line along the bottom that grew 31 -> 47 pt over about 10 s; the time carried on, no restart
    (phone-02-box, phone-03-box, phone-03c-box-advance). iPad (7415): box x 688-1008,
    y 1145-1324 pt = 320x180, right margin 16, bottom 42 pt above the screen edge (pad-02b-box).
    The bottom safe-area inset of the iPad was not read, so 16 + inset was not checked exactly.
  2 Play/pause on the box. PASS on both. Icon flips, the picture and the progress line stop and
    restart, the box stays (phone-04b-paused-later, phone-05-resumed, pad-03b-paused, pad-04b-resumed).
  3 Tap the box. PASS on both. The file page opened with the video playing in its frame at the
    box's position (page bar 30% vs box line 28.5%), no restart (phone-06-restored, pad-05-restored).
  4 Swipe down on the playing video (idb swipe 170-190 pt down). PASS on both. The folder opened and
    the box showed the same video still playing (phone-07-swiped, pad-08-swiped).
  5 iPad `i` (HID 12). PASS. `i` on the file page minimized to the native box; `i` again restored the
    page with the video playing (pad-06-i-minimize, pad-07-i-restore).
  6 Overlays. FAIL.
    - The box hid while the sidebar, a bottom menu, the selection "..." menu, the trash confirm
      dialog and the raised inspector sheet were open, and came back after each closed; the time
      kept going (progress line 63 -> 75 pt across the sidebar) (phone-08-sidebar, phone-10-menu,
      phone-38-inspector-raised, phone-39-inspector-lowered, pad-09-sidebar, pad-10-menu,
      pad-11-search).
    - iPhone: the header search (the full-screen "Search in 動画..." panel) did NOT hide the box;
      it stayed drawn over the panel and over the keyboard accessory bar. Reproduced twice
      (phone-16-search, phone-16b-search, phone-33-search-again). On the iPad the search opens as a
      centred dialog and the box did hide (pad-11-search).
    - iPhone: the "Add to collection" dialog (selection mode -> "..." -> Add to collection), which
      dims the page, did NOT hide the box; the box stayed on top of the dim layer, next to the
      dialog (phone-24-collection, phone-24b-collection-dialog-box-shown).
    - After any hide and show (sidebar, menu, inspector sheet; iPhone and iPad) the box's picture
      froze on one frame while the progress line kept advancing and the pause icon stayed. Pixel
      diff of the box area across 5-40 s: identical, while the line moved 150 -> 155 pt
      (phone-14-sidebar-open, phone-14-after-sidebar-1..3, phone-15-after-menu-1/2,
      pad-12-closed-overlays, pad-12b-frozen). Restoring to the page kept the frozen frame in the
      page's frame (phone-12b-restore2); pause then play (on the page or on the box) made the
      picture move again. Before any overlay the picture moved (phone-03 vs phone-03c).
  7 Toast above the box. PASS on iPhone. "Copy ID" from a file page's "..." menu (image file in
    テスト画像, the 7442 box shown above the peek strip) showed "ID copied" with its bottom about
    18 pt above the box's top (phone-37-image-page, phone-42-toast-above-box). Not tried on the iPad.
  8 Close on the box. PASS on both. The box disappeared; reopening the file showed it paused at the
    time it was closed (0:28 on 7442, 2:57 on 7415) (phone-35-after-close, phone-36b-reopen-after-close,
    pad-13-closed, pad-14b-reopen).
  9 Pause on the page, then leave. PASS on both. No box (phone-31-left-paused, pad-16-left-paused).
  10 YouTube .loft played and left. PASS on both. A box appeared with the web box's buttons (iPad:
    close and restore); with the sidebar open it was drawn beneath the dim layer, so it is the page's
    box, not the native one (phone-44-yt-webbox, phone-45-yt-under-sidebar, pad-18-yt-webbox2,
    pad-19-yt-under-sidebar). Its close removed it.
  11 Rotation. NOT DONE. idb ui button only has APPLE_PAY, HOME, LOCK, SIDE_BUTTON and SIRI, and
    simctl has no rotate.
  Also seen:
    - When 7417 reached its end in the box, the box stayed with a play icon and a full progress line,
      and the URL did not change (phone-19-ended).
    - The selection bar raised the box above it, and the box went back down when selection mode
      ended (phone-21-select).
    - Switching drive from the sidebar (動画 -> テスト画像) kept the 7442 box playing on the other
      drive's pages (phone-37-image-page).
    - Star (favourite) on a card, trash and restore from Trash showed no toast in this build.
pending: |
  Picture-in-Picture (from the box, from the page, closing when a box is stored), leaving the app
  from a visible box and from a hidden box (sound only), background audio, Now Playing controls,
  orientation and rotation on a real device (step 11 not done in the simulator), audio heard while
  the box is hidden, playback on the real LAN and other devices (PROJECT.md agent_cannot_verify).
  Not attempted: bridge-message checks (media.box sent only on change, no media.load on restore),
  because the web view could not be inspected (run 2 did not read the DOM either); the iPad's exact
  bottom inset; a toast on the iPad; the raised inspector sheet on an iPad (no sheet at 1024 pt in
  run 2); on the iPhone, a detach that leaves an overlay open (the sidebar closes on a pick and the
  iPhone has no `i`; run 2 step C).
  Run 3: a toast shown while both the selection bar and the box are up (no action in the selection
  bar shows one without changing data; S3); which of the bar's top line edges is the element's edge
  (15 or 16 pt gap; the DOM could not be read); the selection-bar offset on the iPad (run 3 was
  iPhone only).
  Run 4: Picture-in-Picture, leaving the app, background sound and the rest of agent_cannot_verify
  were not attempted; sound while the tree panel is open was not heard (only the progress line
  was read); the tree panel on the iPad (run 4 was iPhone only).

human_resolutions:
- r1 claude-read:F6 (a real tap on the box body may not reach MiniPlayerBoxView): accepted by the owner on 2026-11-29 ("このまま受け入れでよい"). Evidence: in R-5 runs 1 and 2, idb taps (UIKit hit-tested touches) on the box away from its buttons restored the file page on the iPhone 17 and the iPad Air.

author_resolutions:
- claude-read:F1 fix: bae945213 sends the selection bar's height above the safe area; a unit test with a 34px inset covers it.
- claude-read:F2 accept: the seven dialogs are modal, so marking them aria-modal is what step 6 needs; the find, focus-mode and `i` keys yielding while a modal dialog is open is the existing rule for modal surfaces.
- claude-read:F3 accept: ShellMediaHost.tsx is the "shell media host" the spec names in step 2; the touch points name the files it was split from.
- claude-read:F4 accept: WebView.swift gains one line that forwards box presses to the bridge, the wiring step 12 requires.
- claude-read:F5 accept: AppShell's shell gate is a touch point (AppShell.tsx); its test sits beside it.
- unspecified 2 (any role="menu" hides the box) accept: step 6 counts every menu as an overlay; the box returns when the menu closes.
- unspecified 3 (a MutationObserver while a shell session exists) accept: one attribute query per mutation, only in the app during a session; R-5 saw no stutter.
- unspecified 4 (the hidden inline picture is removed from the view tree) accept: scored 3 by both readers (in-app Picture-in-Picture started while the page reports no geometry may fail to start; scrolling the frame into view and starting it again works); not reproduced, checked on a device later.
- unspecified 5 (selection bar inset) fix: same as claude-read:F1.
- r2 unspecified 1 (any role="menu" hides the box) accept: as r1 unspecified 2.
- r2 unspecified 2 (aria-modal on the seven dialogs) accept: as r1 claude-read:F2.
- r2 unspecified 3 (the hidden inline picture removed from the view tree) accept: as r1 unspecified 4.
- R-5 run 4 T4 (the tree panel does not close after a folder is picked) accept: the expectation came from the author's brief, not the spec; the panel stays open after a pick on develop as well, and 21f8b8e9f only adds the modal marker. While it stays open the box stays hidden, as step 6 says.
- r3 unspecified 1 (the narrow full-screen tree or queue pane is aria-modal, so find, focus mode and `i` yield while it is open) accept: the pane covers the page, as the other modal panels do; closing it brings the keys back.
- r3 unspecified 2 (any role="menu" hides the box) accept: as r1 unspecified 2.
- r3 unspecified 3 (the MutationObserver during a shell session) accept: as r1 unspecified 3.
- r3 unspecified 4 (the hidden inline picture removed from the view tree) accept: as r1 unspecified 4.
