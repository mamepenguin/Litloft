# Decisions

decision:
ran_in_app: yes
at: 149c8eb5968e5311222dcfa1e88ea6989f244ece
by: agent
evidence: >-
  Stack at http://localhost:3993 (drive 動画), driven with Playwright/Chromium from
  `.r5/` (iPhone 13 device for the phone steps, 1280x800 for desktop). Every step was
  done through the UI: drive home → folder tree → アニメ (or YouTube) list → a video →
  header search → a second result (the click logs a `history.pushState` to
  `/files/<id>`, then a replace to the file page) → play → `i` or a CDP touch swipe.
  Screenshots in `docs/process/reviews/fix-mini-player-redirect-route/shots/`.

  Step 1a, phone, `i` (expected: the link comes through /files/{id}, then `i` on the
  second video opens the アニメ folder list with the 192x108 box of that video):
  home /drive/動画?view=home hist=2; アニメ list /drive/動画/アニメ hist=3; first video
  7417-父さんポツンと /drive/動画/アニメ?file=pzIoDOoWFeqf&sort=created_at&order=desc&nav=folder
  hist=4, playing t=1.7; search "7417" → second result click pushed `/files/avDVaYmov12T`
  then replaced with /drive/動画/アニメ?file=avDVaYmov12T hist=5, playing t=1.9. `i` →
  /drive/動画/アニメ hist=6, box 192x108 at (182,540), 16px from the right and bottom,
  data-player-file=avDVaYmov12T, the same marked `<video>` still playing t=4.1. Back →
  /drive/動画/アニメ?file=avDVaYmov12T hist=6, the same element attached, t=6.3.
  Shots phone-i-1-home … phone-i-6-back (phone-i-5-minimized.png shows the folder grid
  with the box bottom-right).

  Step 1b, phone, swipe (same path, a 150px CDP touch swipe from (195,111) to (195,261);
  the player frame is y=56..275, so the start is on the upper picture, off the scrub
  bar): before the swipe /drive/動画/アニメ?file=avDVaYmov12T hist=5, playing t=1.9.
  After → /drive/動画/アニメ hist=6, box 192x108, right/bottom 16px, file
  avDVaYmov12T, same element playing t=4.3. Back → the file page hist=6, same element
  t=6.5. Shots phone-swipe-1-home … phone-swipe-6-back.

  Step 2, desktop 1280x800 mouse, `i` (expected: the folder list and the 320x180 box):
  first video /drive/動画/アニメ?file=pzIoDOoWFeqf&… hist=4; second via
  `/files/avDVaYmov12T` → /drive/動画/アニメ?file=avDVaYmov12T hist=5. `i` →
  /drive/動画/アニメ hist=6, box 320x180 at (944,604), 16px from the right and bottom,
  file avDVaYmov12T. A repeat run with the element and the iframe/video marked showed
  the same `<video>` element inside the box 1.1s later, time advancing (1.9 → 3.1); the
  other `<video>` on that page is a grid preview, not the box. Shots desktop-i-* and
  desktop-recheck-*.png.

  Step 3, desktop, `.loft` from YouTube as the second file via search (expected: `i`
  boxes it and the folder list opens): YouTube list /drive/動画/YouTube hist=2; first
  .loft y0gom26Ih13z hist=3; search "デスクツアー2026" pushed `/files/9zhKJUY5_lek`
  then replaced with /drive/動画/YouTube?file=9zhKJUY5_lek hist=4. `i` →
  /drive/動画/YouTube hist=5, box 320x180, file 9zhKJUY5_lek, with the same marked
  YouTube `<iframe>` (embed/NcDAkHJoJ3Q) inside the box at 320x180, paused before and
  after. Shots loft-i-1-folder … loft-i-4-minimized.png, loft-i-recheck.png.

  Step 4, regression, phone list → video → `i` with no /files link (expected: the list
  and the box, as before): アニメ list hist=3; 7442 video
  /drive/動画/アニメ?file=pzIoDOoWFeqf&… hist=4, playing t=1.9; `i` →
  /drive/動画/アニメ hist=5, box 192x108, file pzIoDOoWFeqf, same element playing t=4.
  Shots regression-1-home … regression-4-minimized.

  No differences from SPEC-CORE-200 I5, SPEC-CORE-201 I1 or the SPEC-CORE-198 I2
  revision were seen in these steps. Environment note: the stack answers 502 for some
  addon endpoints (intelligence search/subtitles, knowledge summaries); it did not
  affect the walked path (the built-in search still returned the results).
pending: >-
  Audio and video as heard and seen (sync, timing, picture quality) of the boxed native
  video and of the .loft's YouTube iframe, which loaded but stayed paused at 0:00;
  playback on the real home LAN and on other household devices; the iOS app on a real
  device (not walked here).

author_resolutions:
- r1 unspecified 1 (a /files/{id} route is never remembered, even for a note) accept: the redirect target is remembered once its record answers, so the destination is the same page.
- r1 unspecified 2 (a /files link to a missing file leaves the earlier page as the destination) accept: the earlier list page is the right place to go back to.
