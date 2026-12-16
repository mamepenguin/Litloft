# Decisions

decision:
author_resolutions:
- claude-read:R7-1 accept: a trust toggle in a listing in scope sends page 1 twice and draws the later answer; both requests leave together, so on the home LAN the cost is one extra query, the same doubling develop already has for sort and type changes.
- claude-read:R7-2 accept: the out-of-scope reset key is a copied template no test pins; dropping an axis later would only stop a reset on the search page or watch-history views (frequency low, impact 3), below the fix threshold.
- claude-read:0 accept: a move or delete from file detail leaves the gone row in the memory entry until revalidation (one round trip; past 16 pages, until the next structure event); the spec's failure cases accept stale rows from a memory entry, and an action on the gone row fails as it does today.
- claude-read:1 accept: same as R7-1.
- claude-read:2 accept: a failed first page in a folder with no subfolders drops its saved entry, so the next visit loads normally instead of drawing from memory; nothing wrong is shown.
- claude-read:3 accept: a reload starting during a page append removes the bottom spinner, and a viewer parked at the end can see a 24 px offset clamp; it needs a structure event to land during an append, and no row is lost or duplicated (R-5 T3).
ran_in_app: yes
at: b740718aacde49b6813928a1b6e3370c19966b81
by: agent
evidence: |
  Re-run at b740718aa (code as of a45f5c984), limited to the a45f5c984 fix (header item count on out-of-scope
  listings during a trust-filter answer) and the in-scope rule beside it (208 step 3). Stack: this worktree's own
  stack, rebuilt from b740718aa via `scripts/dev/r5_stack.py clone --with-drives` + `up` (frontend image built
  17:52, after a45f5c984), opened at http://video-share-listing-flicker.localhost:3101; the develop stack on :3000
  was left running and only read (GET requests). Playwright Chromium, desktop 1440x900, viewer cookie set. Each
  toggle: Filter menu opened unthrottled, then 1500 ms browser latency added (CDP), radio clicked; header text read
  500 ms after the click and after the answer, header screenshot at both points, per-frame (rAF) log of header
  count, rows and spinner. Probe scripts: /private/tmp/claude-502/s/074383021450/scratchpad/r5c/s40_count.mjs,
  s41_reqtiming.mjs; raw logs in .../r5c/out/*.json. Screenshots copied to
  docs/process/reviews/feature-listing-flicker/r5/s4x-*.png (gitignored).

  U1. The fix. Search page, blank q (/drive/<d>/search?q=): "Verified only" -> branch frames 918 items (30 rows)
     -> 918 items (0 rows, spinner) at 53 ms -> 911 items (30 rows) at 1545 ms; "All" -> 911 items kept with the
     spinner -> 918 items at 1550 ms. Develop: the same frames (918 -> 918 + spinner at 66 ms -> 911 at 1556 ms;
     911 -> 918 at 1549 ms). Header 500 ms into the wait on both: "動画 / 918 items / Play / Grid view"
     (s4x-br-search-verified-waiting.png, s4x-dev-search-verified-waiting.png). Same single request per toggle on
     both (trust=verified page 1, then page 1 without trust). ?view=recent: "Verified only" and "All" on both
     stacks: 50 items (50 rows) -> 50 items (0 rows, spinner) at ~60 ms -> 50 items (50 rows) at ~1560 ms; header
     500 ms into the wait "動画 / 50 items / Grid view / Newest first" on both (s4x-br-recent-verified-waiting.png,
     s4x-dev-recent-verified-waiting.png); one watch-history request per toggle on both. The count stayed drawn
     while waiting and changed value on the answer, as on develop. The difference recorded in the previous run is
     no longer observed.
  U2. In-scope rule, folder YouTube (249 files): "Verified only" -> frames 249 items (30 rows) -> no count, 0 rows,
     no spinner at 52 ms -> 248 items with 30 rows in one frame at 3063 ms; "All" -> no count at 66 ms -> 249 items
     with the rows at 3091 ms. Header 500 ms into the wait "動画 / YouTube / Add / Grid view" (no count)
     (s4x-br-folder-verified-waiting.png, s4x-br-folder-verified-answered.png). Matches 208 step 3.
     Observed alongside (as in the previous run): each folder trust toggle sends two identical page-1 requests,
     here started 40 and 55 ms after the click; under the emulated 1500 ms latency they finished at 1550 and
     3045 ms, and the rows and count were drawn at 3059 ms, after the second. The first answer was not drawn.
     Develop, same folder and latency: one request per toggle; count kept with a spinner while waiting, rows and
     248 items drawn at 1551 ms. Whether real network latency spaces the two answers the same way as the CDP
     emulation was not measured.

  Earlier run at a8f854f1b (not re-run here):
  Re-run at a8f854f1b, limited to the review fixes since 5f2a70fc7 (62c016b24 trust reset key out of scope,
  d469ea451 no append during a background reload) and one in-scope regression point. Stack: this worktree's own
  stack, rebuilt from a8f854f1b via `scripts/dev/r5_stack.py clone --with-drives` + `up`, opened at
  http://video-share-listing-flicker.localhost:3101; the develop stack on :3000 was left running and only read
  (GET requests, no writes). Playwright Chromium, desktop 1440x900, viewer cookie set so the watch-history views
  have rows. Probe scripts: /private/tmp/claude-502/s/074383021450/scratchpad/r5b/s30_trust.mjs, s31_count.mjs,
  s32_dup.mjs, s33_append.mjs; raw logs in .../r5b/out/*.json. Screenshots copied to
  docs/process/reviews/feature-listing-flicker/r5/s3x-*.png (gitignored). A per-frame (rAF) logger recorded rows,
  spinner, header count and scroll offset; every scrollTop write, Element.scrollTo and window.scrollTo was
  instrumented.

  T1. Trust filter on out-of-scope listings, branch vs develop, each run unthrottled and at 4x CPU + 150 ms.
     Search page, blank q (/drive/<d>/search?q=, window-scrolled), scrolled to 3000: Filter -> "Verified only",
     then -> "All". Both stacks: no scroll write recorded by the hooks (scrollTop setter, Element.scrollTo,
     window.scrollTo; window.scroll, scrollBy and scrollIntoView were not hooked); rows 60 -> 30 -> 60 with the
     offset 3000 -> 1978 -> 3000 (throttled: 3000 -> 24 with a spinner -> 1978 -> 2002 -> 3000); final offset 3000; requests trust=verified page 1 then page 2 (and back without trust), identical on
     both. ?view=recent (50 rows), scrolled to 2825: both stacks end at offset 0 after "Verified only" with no
     scroll write recorded by the same hooks on either; one watch-history request each. ?view=continue has no rows on this data
     ("Nothing in progress"; s3x-br-continue.png), so it was not scrolled. Scroll: same on both stacks.
     DIFFERENCE: the header item count. On the branch it disappears from the frame after the click until the
     answer, on the search page (918 items -> none -> 911 items) and on recent (50 items -> none -> 50 items).
     On develop it stays drawn while waiting and changes on the answer. With 1500 ms latency, read 500 ms after the
     click: branch "動画 / Play / Grid view", develop "動画 / 918 items / Play / Grid view"; recent the same
     (s3x-br-search-count-waiting.png vs s3x-dev-search-count-waiting.png, s3x-*-recent-count-waiting.png).
     Spec I10 says these listings show the same loading look as before.
  T2. Regression, in-scope folder (YouTube, 249 files), scrolled to 3600 (90 rows): "Verified only" -> one
     Element.scrollTo({top:0}) on the scroller; next frame 0 rows, 0 folders, no spinner, count hidden, offset 0;
     then 3 folders + 30 rows + "248 items" together (unthrottled 30 ms later, throttled 380 ms later). "All"
     the same back to "249 items" (s3x-br-folder-t0-verified.png, s3x-br-folder-t1-verified.png). Matches 208
     step 6. Observed alongside: each trust toggle in the folder sends two identical page-1 requests 4-14 ms
     apart, both completing 200 (develop sends one for a trust toggle; both stacks send two for a sort change and
     on first load).
  T3. Append and reload (D-2), YouTube, 60 rows loaded, parked 1400 px above the end; rename of the 6th file via
     PUT /api/files/{id}/rename while the wheel scrolls to the end. Runs: rename first at browser latency 0, 150,
     600 and 1500 ms; wheel first (append triggered, then rename) at 0 (four runs), 150, 600 and 1500 ms.
     (a) Rename first, every latency: WS structure_changed -> reload page=1&limit=60; no append request started
     until it answered (page 3 requested 9-390 ms after). (b) Wheel first at 600 and 1500 ms: page 3 was in flight
     when the reload page=1&limit=60 started; its answer arrived before the reload's and was not drawn (rows stayed
     60); page 3 was requested again after the reload answered, then drawn. At 0 and 150 ms the append answered
     before the rename, so there was no overlap. In every run: after scrolling to the end, 249 rows, 0 duplicates,
     0 missing, order identical to the API's full list; renames reverted and confirmed. The renamed card showed the
     new name once the reload had answered; in the first 1500 ms wheel-first run the check came 4 s after the
     event, before the reload answered, and read 60 rows with the old name; rerun with a 9 s wait it read 90 rows
     and the new name. Scroll: in (a) and the no-overlap runs the offset never decreased.
     DIFFERENCE (against "the scroll must not jump"): in (b), at both 600 and 1500 ms, the offset went 3542 -> 3518
     (24 px up) in the frame the in-flight append's spinner disappeared as the reload started; my reading, not
     measured, is that the shorter content clamped the offset since the user was at the end. No spinner was then
     drawn while the reload ran (about 2.5 s at 600 ms latency, about 7 s at 1500 ms), with the user at the end of 60
     rows; the spinner came back with the re-requested page 3 (s3x-append-append-first-600.png,
     s3x-append-append-first-1500.png, s3x-append-rename-first-1500.png).

  Earlier run at 02c431027 (not re-run here):
  Re-run at 02c431027, limited to the two paths fixed since 9c2d38682 (414752f7c, 02c431027) and one
  regression point each. Stack: this worktree's own stack, rebuilt from 02c431027 via
  `scripts/dev/r5_stack.py clone --with-drives` + `up`, opened at http://video-share-listing-flicker.localhost:3101
  (the develop stack on :3000 was left running). Playwright Chromium, desktop 1440x900. Probe scripts:
  /private/tmp/claude-502/s/074383021450/scratchpad/r5/s20_scroll.mjs, s21_menu_rename.mjs, s22_card_rename.mjs;
  raw logs in .../r5/out/ (s20-*.json, s22-card-rename.json, s20frames-*/). Screenshots and contact sheets copied to
  docs/process/reviews/feature-listing-flicker/r5/ (s20-*, s21-*, s22-*; gitignored). Scroller scrollTop writes,
  scrollTo calls and hv_list_snapshot saves were instrumented; a per-frame (rAF) logger recorded rows, count,
  scroll offset and thumbnails.

  R1. Fixed path, view page -> folder (was item 3c). YouTube scrolled to 4800 (90 rows), left by the sidebar's
     Favorites link, returned by the sidebar pin YouTube: the snapshot saved on leaving held scrollY=4800; on
     arrival scrollTop was written 4800, the listing showed 90 rows at 4800 and stayed there 1.5 s later; the slot
     afterwards held YouTube scrollY=4800 (not overwritten with 0) (s20-sidebar.png). Same with return by browser
     Back from Favorites (s20-favback.png). At 4x CPU + 150 ms latency the first logged frame of YouTube was already
     at 4800 with 90 rows and "249 items"; the screencast's first YouTube frame shows the rows at the saved offset
     (s20-sidebar-thr-sheet.jpg). Its picture boxes were empty on that frame and filled about 30 ms later, as
     recorded at item 3a of the earlier run.
  R2. Regression, folder -> folder and Back. YouTube at 4800 -> sidebar pin Knowledge -> pin YouTube: restored to
     4800, 90 rows (s20-pin.png). -> pin Knowledge -> browser Back: 4800 (s20-pinback.png). YouTube at 4800 ->
     browser Back to the drive root -> Forward: 4800 (s20-back.png). Throttled (4x CPU + 150 ms), the pin -> pin
     arrival logged one rAF sample with YouTube's rows at scrollTop 0 (8 visible cards) before 4800 in four of
     four runs, and in the one unthrottled run: the synchronous write of 4800 in the layout effect read back as 0
     at the next rAF, and the rAF follow-up wrote 4800 again (throttled: at the same timestamp as the 0 sample). In
     the throttled screencast (s20-pin-thr-sheet.jpg, frames at 509/526/543 ms) no painted frame is at the top: the
     first painted YouTube frame is at the saved offset. No screencast was taken of the unthrottled run. Pin -> Back throttled did not show the 0 sample.
  R3. Fixed path, file detail "File actions" -> Rename, then Back (was item 10). A video in YouTube renamed to
     R5-menu-25792.loft from the file detail's File actions menu; server confirmed the name. Back (4x CPU + 150 ms):
     first frame the waiting look (toolbar, no rows, no spinner), next frame 30 rows + 3 folders + "249 items";
     the renamed card's first drawn text was "R5-menu-25792"; the old name was never drawn (s21-menu-back.png).
  R4. Regression, rename from a listing card's context menu with the listing mounted. YouTube scrolled to 2400
     (60 rows); right-click a visible card -> Rename -> R5-card-690.loft (4x CPU + 150 ms): rows stayed 60, no
     spinner, no empty frame, scroll stayed 2400, "249 items" unchanged; the card's text changed from the old name
     to "R5-card-690" about 380 ms after Enter (s22-after-rename.png). Requests after the PUT: two page-1 reloads
     (files?...&page=1&limit=60 plus folders, each twice), listed in the order files, folders, files, folders; their
     timing was not recorded, so whether the second started after the first answered (I9) was not measured. The
     earlier run's renames came from a second browser context and gave one reload; this path was not run at
     9c2d38682. Then pin Knowledge -> browser Back: YouTube drawn at 2400
     with the card reading "R5-card-690" (s22-revisit.png).
  Renames were reverted through the API and confirmed (both files carry their original names on the clone).

  Earlier run at 9c2d38682 (items 3c and 10 there are superseded by R1 and R3 above; the rest was not re-run):
  Stack: this worktree's own stack via `scripts/dev/r5_stack.py clone --with-drives` + `up`, opened at
  http://video-share-listing-flicker.localhost:3101 (clone of the main checkout's data and drives; the develop
  stack on :3000 was left running and only read). Driven with Playwright Chromium (desktop 1440x900, mobile
  390x844). Probe scripts and raw JSON logs: /private/tmp/claude-502/s/074383021450/scratchpad/r5/ (out/);
  the spec's measurement output: /private/tmp/claude-502/s/074383021450/scratchpad/nav/r5out/. Screenshots and
  contact sheets copied to docs/process/reviews/feature-listing-flicker/r5/ (gitignored). A per-frame
  (requestAnimationFrame) logger recorded file/folder counts, spinner, toolbar text, header count, scroll offset
  and loaded/visible thumbnails at every change; sessionStorage and scrollTop writes were instrumented where noted.

  1. Spec measurement (nav/rec.mjs, 150 ms latency, 4x CPU, sheet.py; "looks" include the pre-action state, as
     in the develop baseline of 6/6). DIFFERENCE: the spec expects at most 2 for each path; folder-to-sub gave
     6 looks, settling at 1629 ms (develop 6 / 1490), and spa-sub-again (reopen 3 s later) gave 3 looks,
     settling at 710 ms (develop 6 / 922). Observed context: folder-to-sub's looks are start, empty content area
     with full toolbar and no spinner, cards with empty picture boxes, then thumbnails arriving in three steps
     (rec-folder-to-sub.jpg); rec.mjs opens a fresh browser context, so no thumbnail was cached. spa-sub-again's
     third look is a hover video preview under the parked pointer (rec-spa-sub-again.jpg). Added scenarios with a
     warm HTTP cache and no snapshot (full load of the drive root after visiting the folder): warm-folder-to-sub
     (アニメ, desktop) 3 looks, settles 1412 ms, third look again the hover preview (rec-warm-folder-to-sub.jpg);
     m-warm-folder-to-sub 2 looks; warm-folder-to-youtube 4 looks (start, sidebar pin highlight, empty area,
     rows with thumbnails; the click hit the sidebar pin). Others: m-folder-to-sub 4, m-spa-sub-again 2,
     cold-folder 6, back-from-file 3 (develop 5), to-favorites 5, to-tag 4, to-recent 2, search 4.
  2. Loading look, root -> YouTube (3 folders + 249 files), 4x CPU + 150 ms: one frame with empty content area and
     toolbar "Add / Grid view / Newest first / Filter" (no spinner, no Play), next frame 3 folders + 30 files +
     "249 items" + Play together (s1-YouTube.png). Same for Knowledge (7 folders + files), where View switched
     Grid -> List in place when rows arrived (s1k-Knowledge.png). Empty folder 旅行: View/Sort/Filter shown while
     waiting, then "Add" only with the "No files" empty state and "0 items" in one frame (s1-empty-folder.png).
     Mobile: same shape (m-s1-YouTube.png).
  3. Revisit from memory. (a) YouTube scrolled to 2400 (60 rows), left by browser Back, returned by clicking the
     folder card, screencast at 4x CPU: the first painted frame is the listing at the saved offset with the rows
     and count, no empty frame (s9-revisit-frames.jpg). DIFFERENCE: at 4x CPU the visible cards were painted with
     empty picture boxes, and the cached thumbnails filled them in over the next 30-80 ms. The spec has them on
     the first frame. Unthrottled, all 12 visible thumbnails were complete on the first sampled frame. Of the 12
     thumbnail fetches, the 8 versioned ones came from disk cache (no server hit). The 4 unversioned ones (no
     stored thumbnail) went to the server, as before. (b) Instrumented runs at 4800 / 90 rows: left by Back, or by
     a sidebar pin to another folder (Knowledge), then returned by card or pin click: the saved scrollY=4800 was
     written back to the scroller and the offset restored (s2diag-back.png, s2diag-pin.png). Card -> file detail
     -> Back kept 3200. (c) DIFFERENCE: left YouTube at 4800 by the sidebar's Favorites link (a view page without
     the folder tree pane), returned by the sidebar pin: the snapshot saved on leaving held scrollY=4800 and the
     90 rows were drawn, but nothing wrote the scroller's scrollTop on arrival, so the listing showed the top. The
     next save then overwrote the entry with scrollY=0 (s2diag-sidebar.png). A full reload of the scrolled
     folder also lands at 0, the same on develop :3000. A run that left through the breadcrumb is not counted:
     Playwright scrolled the breadcrumb into view (offset 0) before clicking. Window-scrolled views (?view=all)
     kept their offset across sidebar links.
  4. LRU: root + 8 folders visited in turn; the first folder (YouTube) then opened with the waiting look
     (dropped), the third (アニメ) was drawn on the first frame. A folders-only listing (R5-fonly/sub) was drawn
     from memory on the first frame.
  5. Refresh in place (YouTube scrolled to 3200, 90 rows; events from a second browser context): rename, upload and
     trash each caused one request files?...&page=1&limit=90 plus folders. Rows never dropped below 90, with no
     spinner. The scroll offset went from 3200 to 3180 after the rename and held there; my reading, not measured,
     is that browser scroll anchoring moved it when a card above the viewport got shorter. The count went 249 ->
     250 -> 249. The renamed title, the new upload and the trashed row's removal all appeared in place (s5-*.png).
     Upload through Add -> Upload files in _r5: the count went 23 -> 24 and the row appeared without a blank
     (s12-upload.png). In a one-file folder, trashing the file while it was open went rows -> empty state in place.
     Reopening the folder showed the waiting look, so its key had been removed (s13-emptied*.png). Six renames at
     150 ms latency produced five sequential, never-overlapping reloads, and the final names were correct. A
     rename landing as アニメ's first page answered was followed by a second page-1 load, and the new name showed.
  6. Sort/filter (YouTube scrolled to 3200): Title A->Z, type Video, trust "Verified only", trust "All", Random and
     Reshuffle each emptied the content area at once (no spinner), scrolled to 0 and drew the new first page; the
     count stayed for sort/random and was hidden until the answer for type and trust changes (s7-*.png).
  7. Listings over 16 pages (?view=all, 540 rows, scroll 32068): left by sidebar, returned by sidebar "All Files":
     drawn at 32068 with no listing request; a rename event then reset it to the top with one page-1 request.
  8. Search page: q blank and q=ポケモン keep the spinner on load. Instrumented storage showed no sessionStorage
     write or remove while on it, and the slot key was unchanged, including after a sort change and a structure
     event there. A blank q issues page-1 requests and does not draw the root's rows. On a blank q the rows ->
     spinner -> rows flash and the duplicate page-1 request look the same on develop :3000. Trash view shows a
     spinner on load, as develop does.
  9. Thumbnails (curl): current v -> 200 "private, max-age=31536000, immutable" + ETag, 304 with the same headers on
     If-None-Match; no v and a stale v -> "no-cache" + ETag, 304 "no-cache". Items with a null thumbnail_path (101 of
     500 in the drive) carry the unversioned URL.
  10. Rename in file detail, then Back. Markdown title rename (EditableTitle, Knowledge) -> Back: the waiting look,
     then rows with the new name; the old name was never drawn (s4-title-back.png). DIFFERENCE: a video renamed
     from the file detail's "File actions" menu -> Rename, then Back (YouTube): the listing was drawn from memory
     with the old name, and the new name replaced it about 70 ms later (s4-menu-back.png).
  Not exercised: a locked drive's thumbnail 404 (the test data has no protected drive); thumbnail regeneration while
  a page holds an old v; the 2-hour TTL; an append in flight when a reload starts. Test edits were reverted
  (renames restored, uploads and test folders removed) on the clone.
pending: none
