# Decisions

decision:
ran_in_app: yes
at: 862ecdf04ddc9e5b49e5706b8da60c0f0a320111
by: agent
evidence: |
  Run 3: re-measured only the run 2 difference (I8, knowledge's Editor drawn by 800 ms after its body fetch resolved
  when batch/get does not answer), after commit 862ecdf04 set the wait to 750 ms (LOFT_SIZE_WAIT_MS = 750 in
  frontend/src/lib/loftImageSizes.ts). Everything else stands as measured in run 2 at 1b838bf59 (history below).
  Tree: HEAD 862ecdf04, addon checkouts as in run 2 (knowledge 8f78737, intelligence b7312cb, cloud-sync f7cd94a,
  uncommitted pointer moves). Stack :3101, frontend image built 2026-12-17 21:36:51 JST (after the 21:34:51 commit),
  not started, stopped or rebuilt by this run; one warm-up load first. Same harness as run 2 (rerun3/ed.cjs, c1.cjs,
  c2.cjs; the setTimeout hook now logs 750 ms timers), Playwright Chromium 1440x900, fresh browser per run, image
  bytes delayed 2 s. "fetch->draw" = Response.text() of the body resolved -> first rAF frame with the body.
  - The wait timer is 750 ms: it started 3-17 ms after the body read and fired 750-752 ms later in every run.
  - Mount, batch/get hung (never answered within the run): OrxZ1NTIvgnT 795, 778; XZu7PqwNExmk 791, 780;
    AWUtM4Rcnihw 782; 6J2XM5GWwOcT 788; 6J2XM5GWwOcT in Edit (?edit=1) 794 (CodeMirror pane drawn);
    6CezbarUNJVE 822, 818, 832.
  - Mount, batch/get answered after 3 s: AcqJQsVbvMKB 801, 802; 6CezbarUNJVE 832. Images drawn unsized; when the
    answer came (3611 ms) the same <img> (tag #1, not replaced) got 400x267 in the next frame.
  - File change by the -> key from a note without loft images, batch/get hung: 8ffEVB6EjXEw -> OrxZ1NTIvgnT 766, 766,
    from Edit 770 (lands in Preview); ywiG3tMvDQ32 -> 6CezbarUNJVE 811, 810. Answered after 3 s: -> OrxZ1NTIvgnT 766,
    -> 6CezbarUNJVE 810. No frame showed the previous note's body; the loading card was shown until the draw.
  - Summary over 20 runs: 11 at or under 800 ms (766-795), 9 over: AcqJQsVbvMKB mount 801 and 802, and
    6CezbarUNJVE 810-832 in all seven of its runs (mount and file change, hung and late). The time from the timer firing to the first frame with
    the body was 12-43 ms for the other notes and 56-73 ms for 6CezbarUNJVE (its render, the same ~60 ms seen in
    run 2 when its answer came after 300 ms).
  - DIFFERENCE remaining against I8 "drawn by 800 ms after its fetch resolved": 6CezbarUNJVE is drawn 810-832 ms
    after its fetch in every run, and AcqJQsVbvMKB on mount at 801-802 ms.
pending: |
  Owner, on an iPhone, an iPad and the iOS app (agent_cannot_verify): the press appears without a perceptible delay;
  scrolling lists lights nothing; a long press on a video card opens only the menu (including whether the WebKit
  link-preview lift seen in the simulator in run 1 also appears on the device); the tree slides in at md and wider.
  Not exercised: the Editor's restore reload, the conflict's Reload and Overwrite; split at open (not reachable);
  MarkdownFileViewer's wait with knowledge disabled for a drive (not reachable on this stack); the cloud-sync drive
  bar with a configured provider; the Ask source thumbnail fill on an Ask run.
  Run 2 observations not re-measured in run 3: the I5 fade values against "+-1 frame" and the 81-113 ms press delay.

author_resolutions: |
  - claude-read:F1 accept: the ci.yml changes (vitest shards with --retry=1, Node 24) are cloud-sync commits 04c8d3c and 92d68fd, already merged on cloud-sync main through its own PRs #11 and #12; the core pointer only catches up to them.
  - claude-read:F2 accept: the README rewrite is cloud-sync commit 95514d1, already merged on cloud-sync main through PR #13; same catch-up.
  - claude-read:F3 accept: the press tracker listens to pointer events only to set data-pressed and never dismisses or prevents anything (no preventDefault or stopPropagation in pressTracker.ts); the exemption carries that reason.
  - claude-read:F4 accept: registering the new suites and absorbing the new press-layer span in VideoCard's pinned tree; nothing a user sees.
  - claude-read:F5 accept: F1 x I5 = 5, below the fix threshold; it reaches only a drive with the knowledge editor disabled (every drive here runs the editor, which already guards the parse), and the failure is shown, not silent.
  - unspecified:1 accept: same as claude-read:F1.
  - unspecified:2 accept: same as claude-read:F5.
  - unspecified:3 accept: F0, a mouse click within 100 ms of a touch on a hybrid device leaves a highlight for at most one flash.
  - unspecified:4 accept: F1 x I1, only a missing press look on an explicitly non-editable island, if one exists.
  - r5:I8 accept: with batch/get unanswered for over 750 ms the body is drawn 801-832 ms after its fetch on two notes; the timer fires at 750 ms and the rest is the note's own render (about 60 ms on the heaviest). It needs a lookup that hangs, which a LAN does not do in normal use, and costs tens of milliseconds.
  - r5:I5 accept: the fade ends 148-165 ms after the press look is removed, within 150 ms plus one 60 Hz frame.
  - r5:press-delay accept: 103-113 ms from pointerdown to the press look in the first seconds after a load (81-82 ms once the page is idle); the 80 ms timer runs on a busy main thread, as any JS timer does.

## History: run 2 (at 1b838bf599901554d1f7d62efc08ddda37f95860, ran_in_app yes, by agent)

Evidence:

  Run 2 (re-run after the run 1 finding on the Markdown file page).
  Tree: HEAD 1b838bf59 with the addon checkouts ahead of the committed gitlinks (uncommitted pointer moves):
  knowledge 8f78737a48f14d12deb7d559c81b14ecb6a4a28d, intelligence b7312cb029ad6549ed824b30ea2ce0a8fe2d2ddf,
  cloud-sync f7cd94a6bf082833f0b941e7da057297c26a5083. Stack: http://video-share-press-motion.localhost:3101, frontend
  image built 2026-12-17 21:03 JST (after the 20:53 HEAD and knowledge commits), containers recreated 21:11. Not
  started, stopped or rebuilt by this run. Tool: Playwright Chromium (1440x900 unless stated), page clock from
  navigation start; fetch/Response.text and setTimeout(800) wrapped in the page, every rAF sampled. batch/get delayed
  300 ms (or held 10 s = "hung", or 3 s = "late"); image bytes delayed 2 s. Scripts:
  /private/tmp/claude-502/s/074383021450/scratchpad/r5/rerun3/ (ed.cjs, c1-c6.cjs, fade.cjs).
  Screenshots 40-50 in docs/process/reviews/feature-press-feedback-motion/r5/ (gitignored).
  Every .md below was drawn by knowledge's Editor (.cm-editor attached), on both drives and on /files/<id>
  (which redirects to the folder route).

  215 knowledge Editor (§1 "knowledge's Editor", I8 Editor paragraph):
  - Mount, preview, 300 ms: OrxZ1NTIvgnT body read 694 ms, batch/get [lI3A_Mv_YrNA] sent 704, answered 1015; loading
    card until then; body first drawn 1033 with the img 560x315 (box 560x315), text after it at 669 px; image bytes
    3052, text still 669. 40-editor-mount-preview-300.png.
  - Mount, edit (?edit=1), 300 ms: AWUtM4Rcnihw body 614, batch/get 631 -> 941, loading card until 968, then the
    CodeMirror pane appeared (mode Edit). 45-editor-mount-edit.png.
  - Mount at 390x844: AWUtM4Rcnihw body 538, batch/get 555 -> 864, drawn 879 with 1920x1440 attrs (box 326x245),
    text 584 px before and after the bytes. 50-editor-phone-mount.png.
  - Split: not reachable at open by ordinary use (MarkdownDocumentLayout opens every note in Preview, or Edit with
    ?edit=1, and resets to that on a file change). Reached by clicking Split while the loading card showed
    (6CezbarUNJVE, batch/get 600 ms): one body request and one batch/get; at 1315 the preview drew the img with
    1280x670 (box 344x180), text after it 522 px, unchanged when the bytes came (3340). The CodeMirror pane appeared
    one sampled frame later (1336). 48-editor-split-during-wait.png.
  - File change by the -> key (next file in the folder, after opening the note from the listing, nav=folder; no
    Next file button is drawn on a .md page outside a queue) from 8ffEVB6EjXEw (no loft image)
    to OrxZ1NTIvgnT, 300 ms, from Preview, Edit and Split: each time the loading card replaced the previous body in
    the first frame after the key, body read, batch/get sent 3-4 ms later, answered ~310 ms later, then drawn
    560x315 with text at 669 px, no move when the bytes came. The new note landed in Preview each time (the layout's
    reset on file change). 42/43/44-editor-next-from-*.png. Also OrxZ1NTIvgnT -> XZu7PqwNExmk: drawn 1200x675
    (box 752x423), text 797 px before and after the bytes.
  - Two file changes during the wait (8ffEVB6EjXEw -> OrxZ1NTIvgnT -> XZu7PqwNExmk, keys 150 ms apart, 300 ms
    batch/get; and 400 ms apart with batch/get hung): OrxZ1NTIvgnT's body was in no frame; only the loading card,
    then XZu7PqwNExmk. 46-editor-double-next-hang.png.
  - Back to the listing during a hung wait: listing shown, no .cm-editor, no console or page errors.
  - Known sizes / revisit in the same tab: <- back to OrxZ1NTIvgnT after visiting it: no batch/get, drawn 10 ms
    after its body read with 560x315 from the first frame. <- to 8ffEVB6EjXEw (no loft image): no batch/get, drawn
    15 ms after its body read.
  - Late answer (AcqJQsVbvMKB, batch/get answered 3 s): drawn 1521 unsized (box 0x0, text at 335), image bytes 3537
    moved the text to 583; batch/get answered 3670 and the same <img> element (tag #1, not replaced) got 400x267.
    41-editor-mount-batch-late.png.
  - DIFFERENCE (I8 "with batch/get unanswered, it is drawn by 800 ms after its fetch resolved"): with batch/get not
    answered within 800 ms the body was drawn 822-873 ms after its body read resolved, in six runs: hung
    6CezbarUNJVE 873, XZu7PqwNExmk 849 and 833, 6J2XM5GWwOcT in edit 842, XZu7PqwNExmk after a file change 822; and
    the 3 s late-answer run AcqJQsVbvMKB 869. The 800 ms timer started 4-17 ms after the body read (after the loft
    ids were parsed) and fired 800-802 ms later; the first frame with the body came 17-33 ms after it fired.
    Images were drawn unsized, as the failure case says.
  - batch/get answering 500 (6J2XM5GWwOcT, fresh tab): error answer 3 ms after the send, body drawn 642 ms (28 ms
    after its body read) with the img unsized; the preview then asked batch/get once more for the same id (also
    500); text moved 400 -> 696 px when the bytes came.
  - View-mode change after loading (AcqJQsVbvMKB; also t5JwEqvtbM6t, whose loft:// references are links, not
    images): Edit, Split, Preview, Split, Edit, Preview
    sent no body request, no batch/get and no PUT/POST; .cm-content text identical before and after; the same <img>
    element throughout (400x267; box 344x230 in Split). 47-editor-mode-split-after-load.png.
  - Plain-text document (動画 root, H3UXc_gTQzqw, Editor mounted, mode buttons Edit/Preview), batch/get hung: body
    read 612 ms, text drawn 642 ms, no batch/get and no 800 ms timer. None of the .txt files read contains loft://,
    so only "no request sent" was observed. 49-editor-txt.png.

  215 MarkdownFileViewer (knowledge off): not reachable. Knowledge is enabled on both drives (動画 and テスト画像
  open .md files in the Editor) and no .md on テスト画像 has a loft image; drive policy was not changed.

  213 picture-card layer fade (revised I5), テスト画像/test_images JustifiedFileCell in Selection mode (More actions
  -> Selection mode) so the click toggles selection and the card stays mounted (outside selection mode the click
  navigates and unmounts the card before the fade). CSS: .picture-card-press-layer transition opacity 140ms ease-out,
  0s while pressed. Samples every ~8 ms:
  - Mouse press held 300 ms (1440): opacity 1 one frame after pointerdown; after pointerup opacity reached 0 in 148,
    159 and 157 ms.
  - Touch held 300 ms (390x844): layer 1 while pressed; data-pressed cleared at pointerup; opacity reached 0 in
    165 (8.8e-6 at 154), 148, 157 and 157 ms after it.
  - Quick tap (30 ms): data-pressed set at pointerup, layer 1 in the next frame, cleared 100.6 ms later; opacity
    reached 0 148.8 ms after the clear.
  - Against I5 (opacity 0 within 150 ms, +-1 frame): sampled frames were 8-10 ms apart. Values over 150 ms: mouse
    157 and 159, held touch 157, 157 and 165 (154 to 8.8e-6). All are within 150 + one 60 Hz frame (16.7 ms); 157,
    159 and 165 are beyond 150 + one sampled 8-10 ms frame. The fade starts one sampled frame after the release
    (opacity still 1 at +8-18 ms), then runs the 140 ms transition.
  - Card box unchanged (341x256 / 169x127) in every frame; box-shadow went from none to a transparent 0px ring when
    the click selected the card.

  213 press delay, observed while measuring the fade (same JustifiedFileCell, 390x844, held touch through CDP):
  data-pressed was set 81-113 ms after the pointerdown listener fired. 81-82 ms in three runs started 6 s after
  load with only a MutationObserver (delay.cjs); 103-113 ms in runs started 2.5 s after load, with or without the
  per-frame sampler (fade.cjs, fade_ns.cjs), and in the 8 s-settle runs with the sampler (fade8.cjs). The cause was
  not isolated. Step 3 / I1 say the press is shown once 80 ms have passed.

  Run 1 regressions checked on the Markdown path: same-tab revisit sends no batch/get and draws sized (above); the
  standalone /files/<id> route now waits (6J2XM5GWwOcT: batch/get 629 -> 937, drawn 952 sized 560x315, text 696 px
  unchanged when the bytes came).

Pending at run 2:

  Owner, on an iPhone, an iPad and the iOS app (agent_cannot_verify): the press appears without a perceptible delay;
  scrolling lists lights nothing; a long press on a video card opens only the menu (including whether the WebKit
  link-preview lift seen in the simulator in run 1 also appears on the device); the tree slides in at md and wider.
  Not exercised in run 2: the Editor's restore reload, the conflict's Reload and Overwrite (no wait expected);
  split at open (not reachable). Also left: MarkdownFileViewer's wait with knowledge disabled for a drive (not reachable on this stack), the
  cloud-sync drive bar with a configured provider, and the Ask source thumbnail fill on an Ask run.

## History: run 1 (at 67786105b9ed292758e8272f653cca6db7c3b3b6, ran_in_app yes, by agent)

Evidence:

  Tree: HEAD 67786105b with the addon checkouts ahead of the committed gitlinks (uncommitted pointer moves):
  intelligence b7312cb029ad6549ed824b30ea2ce0a8fe2d2ddf, cloud-sync f7cd94a6bf082833f0b941e7da057297c26a5083,
  knowledge 6b3412491e60583981ee4ca473b8da89ca8d4b92. Stack: r5_stack.py clone at
  http://video-share-press-motion.localhost:3101, frontend image built 2026-12-17 19:36 JST (after the HEAD commit).
  The served CSS contains the [data-pressed] / html[data-input=touch] variants, group-hover-only (incl. /cue and
  /inbox-row) and -webkit-tap-highlight-color: transparent.
  Tools: Playwright Chromium against the stack (touch input through CDP Input.dispatchTouchEvent, so the browser
  generated the pointer events and scrolls; mouse through Playwright), and Mobile Safari on the iOS 27.2 iPhone 17 Pro
  simulator with real UIKit touches through idb (page state read with ios_webkit_debug_proxy).
  Screenshots are in docs/process/reviews/feature-press-feedback-motion/r5/ (gitignored); what each showed is written here.

  BUG 1 (SPEC-CORE-215, Markdown file page, I8): the file page does not wait for loft image sizes.
  /drive/動画/Knowledge?file=AcqJQsVbvMKB (one loft image, 400x267) at 1024x1366, batch/get delayed 300 ms and image
  bytes 2 s. Page clock: body fetch answered 787 ms; batch/get sent 808 ms; body drawn 864 ms with the loft <img>
  unsized (no width/height attributes, box 0x0); batch/get answered 1123 ms; at 1124 ms the img got width=400
  height=267 and the paragraph after it moved from top 335 px to 583 px. Image bytes arrived 2893 ms with no
  further move. Same on OrxZ1NTIvgnT (560x315): drawn at 818 ms unsized, sized at 1153 ms, text below moved
  373 -> 669 px. With batch/get hung 5 s the body was drawn 34 ms after its fetch, unsized. The standalone route
  /files/AcqJQsVbvMKB behaves the same: body drawn 61 ms after its fetch with the img unsized, sized when the answer
  came (937 ms), text below moved 335 -> 583 px; with batch/get hung, drawn 58 ms after its fetch. In every run
  one batch/get was sent, 15-21 ms after the body answered, and the "Loading" card was shown only while the body
  itself was fetched. Arriving by "Next file" from another note was not tried. Expected (spec §1 Markdown file page, State sizing, I8): keep the
  loading card until the lookup answers (or 800 ms), then draw each loft img with width/height in its first frame.
  Both notes have YAML frontmatter, as every loft-image note on this stack does. 22-md-*.png.
  Parts of 215 that did hold: once the answer arrived the attributes were set on the existing <img> with the
  bg-bg-elevated fill (rgb 246,246,243); an in-tab revisit (Knowledge folder, then Back) sent no batch/get and drew
  the img with 400x267 from its first sampled frame.

  213 press tracker, phone 390x844 Chromium touch:
  - Held press on the Inbox folder card: no mark at 40 ms; at 82 ms data-pressed on the card chain and the card
    background turned rgb(246,246,243) (= hover:bg-bg-elevated); cleared at pointerup; one click, navigated to
    Inbox. 02-phone-folder-card-held.png shows the card in its hover colour.
  - Quick tap (30 ms) on Filter: marked at pointerup (34 ms), click once at 38 ms, cleared at 138 ms.
  - Swipe from the Knowledge card (20 px steps): pointercancel at 18 ms, no data-pressed in any mutation, page
    scrolled 397 px. Hold 150 ms then drag: shown at 82 ms, cleared with pointercancel when the scroll began.
  - While held: scrolling the (closed) sidebar nav, an unrelated scroller, kept the mark (14 -> 14 elements);
    a second finger cleared it; pagehide cleared it; a faked visibilitychange-to-hidden cleared it.
  - Home drive card held: card bg 246,246,243 with transition-duration 0s, title (group-hover:text-accent) turned
    rgb(214,48,49); on release the bg eased back over ~160 ms. 09-phone-home-drive-card-held.png.
  - Ignored targets: holding the xlsx grid (data-press-ignore present) and the knowledge CodeMirror editor set no
    data-pressed; the grid selected a cell and the editor took focus. 10b-tablet-xlsx-after-tap.png, 11-*.png.
  - Mouse after touch (1440, touch emulation on): mouse down removed data-input and :active applied again.
  Mobile Safari, iPhone 17 Pro simulator, real touches:
  - Swipe from a folder card: pointerdown, pointercancel at +23 ms, scroll; no data-pressed set.
  - 0.5 s hold on the Inbox card: data-pressed set at +88 ms, cleared at pointerup; 30-ios-sim-folder-card-held.png
    shows the card in its hover grey.
  - Tap on Filter: set at pointerup (+17 ms), one click, cleared at +103 ms.
  - 0.6 s drag over the アニメ picture grid: 264 frames sampled, every press layer stayed at opacity 0
    (neither :active nor data-pressed lit anything).
  - 0.9 s hold on the first video card: data-pressed at +83 ms, the app's 8-item menu opened, no <video> was ever
    mounted, no navigation. In the frame at 0.75 s (31-ios-sim-video-card-long-press-held.png) the card is also drawn
    lifted and enlarged on a white plate behind the app menu, which looks like WebKit's own link long-press preview;
    after release only the app menu remains (31b-*.png). Not compared against the build before this change.

  213 hover-only reveals and picture cards:
  - Mouse at 1440: missing list/grid item actions, inbox and folder-row actions, card hearts, sidebar drag handles,
    mini player controls (opacity 0 -> 1, seek 3 -> 5 px, thumb shown) and the intelligence transcript cue actions
    (group-hover-only/cue, opacity 0 -> 1) all appear on hover.
  - Touch press: sidebar drag handles at 1366x1024 stayed opacity 0 while pressed (data-pressed on 7-8 elements).
    Missing/inbox/row actions are already opacity 1 on a coarse pointer, so a press could not change them.
    The transcript cue and mini-player reveals were not found on screen in touch emulation, so their press
    behaviour was not observed.
  - Picture card press layer: FileCard (動画 root), JustifiedFileCell (test_images), VideoCard (apps/video),
    ReadingCard (apps/reading), knowledge ClipCard (clips): mouse down gives opacity 1 at once with the layer
    exactly covering the picture box; card box and box-shadow unchanged. Children of the picture box as found:
    FileCard img > LAYER > video-preview container > heart; JustifiedFileCell img > LAYER > justified-grid-name >
    heart; VideoCard img > LAYER (no badge on the card pressed); ReadingCard picture > LAYER > format badge;
    ClipCard img > LAYER (no unread dot on any clip seen; a clip without a picture has the layer alone).
    The duration badge, progress bar, resume tick and selection check were not present in any box measured. Release fade reached 0 at about 128 ms.
    The CSS fade is 140 ms (.picture-card-press-layer transition: opacity 140ms), where §1 says 150 ms; I5 says
    "within 150 ms". Touch hold on a FileCard: opacity 0 at 40 ms, 1 at 120 ms.
  - Video hover preview, stream delayed 2 s: <video> mounted at ~260 ms with opacity 0 and the thumbnail visible;
    opacity 1, mute button and seek track appeared together at ~2650 ms (readyState 4); leaving unmounted it.
    On the phone, a 1 s touch hold opened the menu, compatibility mouseenter events fired, no <video> mounted.
  - SimilarFiles thumbnail: transform none at rest and on mouse hover.

  214 panels, Chromium 4x CPU throttle, test_images (995 files), sampled every rAF across each click:
  - 1440, sidebar open -> close -> open: right pane 1200 -> 1440 -> 1200 in one frame each; content column
    padding 240 <-> 0 px with no transition; only the sidebar's translate animation ran.
  - 1440, Show tree with sidebar open: aside 0 -> 280, padding 240 -> 0, right pane 1200 -> 1160 in the same
    frame; tree panel ran tree-panel-in, translateX -280 -> 0 over ~150 ms; the sidebar slid out (translate).
    Hide tree: right pane 1160 -> 1200 in one frame, no panel animation, sidebar slid back.
  - 1440, sidebar closed: Show tree 1440 -> 1160 once with the 150 ms panel slide; Hide tree 1160 -> 1440 once,
    no animation. No width or padding transition on the aside or content column in any run.
  - 820: Show tree slides; Hide tree instant. 390: Show tree right pane 390 -> 0 and Hide tree back, both in
    one frame with no animation.
  - Reduced motion at 1440: Show tree drew no tree-panel-in frame.
  - Bars: admin usage bar fill offsetWidth 950 = track 950, transform scaleX(0.778), transition transform +
    background-color 150 ms, track overflow hidden and rounded. Intelligence index bars on /admin: width = track,
    scaleX(1) (all queues at 100 %, so no partial fill could be seen). Mini player hairline after leaving a playing
    file: width 320 = track 320, scaleX advancing 0.00495 -> 0.00609 over 1.2 s.
  - Toast (Copy ID): transition-property opacity, translate, 150 ms. Batch rename mode buttons: colour
    properties only, 150 ms. Missing grid cells: colour properties only, 200 ms.

  215 other parts:
  - Gallery (test_images, 1440): with image bytes delayed 300 ms each turn kept the previous face until the new
    one was ready, counter updated in the frame after the key press, no spinner and no frame without a picture.
    With 1500 ms delay the spinner appeared at 505 ms and the picture at ~1545 ms. Three turns 100 ms apart: counter
    131 -> 132 -> 133 at once, the face went straight to the newest page. Escape returned file=GZGOTmZWSY6x
    (the last page) in the URL.
  - Collection queue thumbnails with thumbnails delayed 3 s: 16 thumbs with background rgb(246,246,243) while not
    loaded. 25b-queue-pane-thumbs-loading.png.

  Not exercised: upload progress bar (drives are mounted read-only on this clone), markdown-images bar (no run in
  progress), cloud-sync drive bar (no cloud drive configured; the admin section shows its empty state), trash grid
  (trash empty), gallery pairs, Pen input, PropertiesPanel line-clamp on press, Ask source thumbnails (need an LLM run).

Pending at run 1:

  Owner, on an iPhone, an iPad and the iOS app (agent_cannot_verify): the press appears without a perceptible delay;
  scrolling lists lights nothing; a long press on a video card opens only the menu (including whether the WebKit
  link-preview lift seen in the simulator also appears on the device); the tree slides in at md and wider.
  Also left: the cloud-sync drive bar with a configured provider, and the Ask source thumbnail fill on an Ask run.
