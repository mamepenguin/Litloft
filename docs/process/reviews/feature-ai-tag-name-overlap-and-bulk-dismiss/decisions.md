# Decisions

decision:
ran_in_app: yes
at: f6b7d60ebd3eaa30f60c5b90847cf5c05a81a511
by: agent
evidence: |
  Setup. Own clone stack (`scripts/dev/r5_stack.py clone` + `up backend frontend intelligence`) at
  http://video-share-tag-noise.localhost:3101, on a CoW copy of the main data/ (live DBs snapshotted inside
  their containers). The worktree needed the `.cmux/setup` links (.env, drives.json, passwords.json, override,
  data, test_images, search-config.yml) and the knowledge / media_import / cloud-sync submodules checked out,
  or the frontend image build fails in `tsc` on fixtures that import them. addons/intelligence was at 143eed0.
  Driven with Playwright (real Chromium) from the scratchpad, since the Chrome extension was not connected.
  DB state was read with `sqlite3 mode=ro` inside the intelligence container, never from the host; before/after
  dumps were diffed after each scenario. Screenshots: docs/process/reviews/feature-ai-tag-name-overlap-and-bulk-dismiss/r5/*.png
  (gitignored; names below). Local LLM profile (ollama gemma4:e4b, not offhost) was available, so item 4 ran with an LLM.

  SPEC-ADDON-231 (drive 動画, tag 音楽 held by 21 pending files; two of the rows were first set to the single
  candidate ["音楽"] in the clone's search DB to see the `dismissed` outcome).
  1. Header at 880 px (s1-01-idle-880.png): "21 件すべて却下" (secondary, grey, x=588) left of "21 件すべて承認" (primary,
     red, x=730), both 36 px high, same row: the order of the artboards. At 390 px (s5-01-narrow-idle.png) they
     stack full width, Approve all (y=233) above Dismiss all (y=277); no horizontal overflow (scrollWidth 390).
  2. Press Dismiss all: GET /files?tag=音楽 then dialog "「音楽」を 21 件すべて却下しますか / 却下したタグは、この 21 件に再び
     提案されません。取り消しはできません。 / キャンセル / 21 件を却下" (s1-02-confirm-880.png, s5-02-narrow-confirm.png at 390).
     Cancel: dialog gone, no POST, DB dump identical.
  3. Confirm: one POST /suggested-tag-index/dismiss-tag with the 21 ids -> 200 {"status":"ok","dismissed":21}; page showed
     "21 件を却下しました" above the empty state "このタグの未承認ファイルはありません" (s1-04-done-880.png); tag list lost 音楽
     (81 -> 80 tags); after reload 音楽 absent (s1-05). DB: the two single-candidate rows are `[]`/`dismissed`, the other
     19 rows keep their other candidates and stay `pending`; rejected_tags gained exactly 21 rows with tag `音楽`.
     English locale (s11-en-*.png): "Dismiss all 5", dialog "Dismiss “サウンド” for all 5 files? / The tag will not be
     suggested again for these 5 files. This cannot be undone. / Cancel / Dismiss 5", "Dismissing…", "Dismissed 5 files".
  4. Locks (tag サウンドトラック, dismiss-tag delayed 6 s): with the dialog open every page button (Dismiss all, Approve all,
     card Approve/Dismiss) is `disabled` and a real click on a card is blocked by the overlay. While running (s2-02-running-880.png:
     "却下中…" disabled + Approve all disabled) all card buttons and all tag-list items are disabled; DOM-clicking every
     button produced no request; exactly one POST dismiss-tag was sent. With 65 files (2 pages) the pager's 次へ is enabled when idle and
     disabled with the dialog open and while running. Browser Back during the request (BGM <- R5ページ): page returned
     to BGM (4 files) with no result line; the 65 files were dismissed.
  5. Failure: route stub 500 -> dialog closes, role=alert "却下できませんでした。何も変更されていません。" + 再試行 (s2-04-failed-880.png),
     counts and 6 cards unchanged, buttons enabled, DB dump identical. 再試行 reopened the dialog with the count of that
     moment (6) and the error line disappeared; confirm then dismissed 6. Real failure: stopped the clone's intelligence
     container after the dialog was open -> confirm showed the same error line, nothing changed; 再試行 with the addon still
     down -> "対象のファイルを取得できませんでした。再試行", no dialog (s2-06, s2-07); after `docker start` and healthy, 再試行
     opened the dialog again (s2-08). DB unchanged throughout.
  6. Held-count / carried / changed-after-dialog (tag R5テスト, 70 rows written into the clone, spellings R5テスト x62,
     r5テスト x3 lower-case, 5 rows also carrying r5keep): one file already carried the tag in core -> list and dialog
     showed 69 (page shows 60 cards plus pager, dialog counted all 69, not the page). After the dialog opened, another
     "tab" (API) applied the tag to file A and hand-dismissed file B. Confirm -> request carried 69 ids, server answered
     dismissed:67, result line "67 件を却下しました". File A and the pre-carried file kept their row and got no rejection;
     the 3 lower-case and 5 r5keep rows were handled; rejected_tags holds only the lower-case `r5テスト`.
     API with curl (X-Lit-Drive): 10,001 ids -> 422; 10,000 unknown ids -> dismissed 0; empty list -> dismissed 0;
     repeat of a finished dismissal -> dismissed 0; invalid tag -> dismissed 0; no drive header -> 400; unknown drive -> 403.
  SPEC-ADDON-230 (with the local LLM). File -iWOBYQ_nr7v (title アニメ『おでかけ子ザメ』第4話「チューチューアイス」, folder
  YouTube/おでかけ子ザメ): its row from before the change held おでかけ子ザメ, アニメ, 第4話, チューチューアイス. Regenerate from the
  file page (作り直す) gave ["ザメ","エピソード","子供向け","日常"]: none of the four name words, and ザメ (part of the run
  おでかけ子ザメ) is kept. Control, 3 regenerations: エピソード/子供向け/日常 appear in 2 of 3. Then the title was set to
  "<title> エピソード 子供向け 日常" and Regenerate x3 gave ["ファミリー","ザメ"], ["ファミリー"], ["ザメ"]: the three title words
  are gone, the run-internal ザメ stays; title restored afterwards. rejected_tags holds no row for that file.
  SPEC regression: card Approve (PUT /api/files/<id>/tags, card removed), card Dismiss (POST .../dismiss, card removed,
  rejection recorded), Approve all BGM (dialog, "4 件に追加しました" and 0 skipped, 4 PUTs), file page AI tag section:
  Add (chip 雨 -> file tag), 閉じる (section gone, row dismissed), すべて追加 (3 tags applied), 作り直す (new candidates).
  Nothing in the intelligence log reported an error or traceback.
  Stack stopped and the clone removed with `r5_stack.py destroy` (own stack only).

  Re-run at f6b7d60eb (core) / f37badd (addons/intelligence): the Retry button in the Dismiss all error strips
  now has `shrink-0 whitespace-nowrap`. Own clone stack again (`r5_stack.py clone` + `up backend frontend
  intelligence`, frontend image rebuilt), Playwright Chromium, ja locale, drive 動画. Both strips were produced
  with route stubs (500 on POST .../dismiss-tag for the request failure; 500 on GET .../suggested-tag-index/files
  after the page had loaded for the list-fetch failure). Measured in the page (getBoundingClientRect / Range
  rects), screenshots r5/s6-<width>-*.png (a = request failure, b = list-fetch failure, *-retry-dialog, *-done).
  1. 390 px, request failure (tag サウンド, s6-390-a-request-failure.png) and list-fetch failure (tag 音声,
     s6-390-b-list-fetch-failure.png): strip x=16..374 inside the 390 viewport, document scrollWidth 390; 再試行
     is one line (66x32 px, one text line rect); the message wraps to 2 lines inside its span with no clipping
     (scrollWidth <= clientWidth, scrollHeight <= clientHeight). Cards and counts unchanged (6 before, 6 after).
  2. Retry, 390 px: request failure, 再試行 with the 500 still stubbed reopened the dialog; after the stub was
     removed, 件を却下 closed the dialog and showed the result line "件を却下しました" (s6-390-a-retry-done.png).
     List-fetch failure, 再試行 with the stub still on left the strip in place (same measurements, still one
     line, no dialog); after the stub was removed 再試行 opened 「音声」を 6 件すべて却下しますか, and confirming
     dismissed them (s6-390-b-*). 880 px: same sequence for request failure (tag サウンドトラック, 8 files:
     retry reopened the dialog, confirm after fault removal dismissed, result line shown) and list-fetch failure
     (tag エンターテイメント, 5 files: strip persisted on a failing retry, dialog after fault removal, dismissed).
  3. 880 px (s6-880-a-request-failure.png, s6-880-b-list-fetch-failure.png): strip x=360..864 in the content
     column, 1 message line, 再試行 66x32 on one line at the strip's right end, no overflow (scrollWidth 880).
     Compared by eye with the first run's s2-04-failed-880.png: same strip (red tint, message left, grey
     再試行 right). Dismissals in this re-run (4 tags) changed only the throwaway clone.
  Observed, not judged (880 px, tag サウンドトラック, s6-880-a-request-failure.png): in the header the two
  buttons "8 件すべて却下" and "8 件すべて承認" are each broken over two lines ("却/下", "承/認") beside the long
  tag chip + "8 ファイル"; with the short tag 音声 (s2-04-failed-880.png) they were on one line. These are the
  header buttons, not the strips, and the strips themselves are not affected.
pending: |
  Not verified: a tag with more than 10,000 files (cap text "first 10,000 of M" and the cap itself in the UI; only the 422
  on 10,001 ids and the 10,000-id request were run by curl); `auto_tags` set to "false" (400); core unreadable (503) and a
  failed write (500 with rollback), only a stubbed 500 and a stopped addon were run; SPEC-ADDON-230 fail-open when the core
  read fails and the all-candidates-are-name-words case (no row written); name words for a file whose candidates come from
  CLIP, TF-IDF or k-NN (the run used the LLM path with local candidates as references; the scan to find a TF-IDF overlap
  could not be run outside the app); the ASCII `party` / `art` example; Japanese-only data, so no Latin folder / file-name
  run. Observed, not judged: in the Done state the empty state carries a second line "このタグの承認待ちファイルはありません。"
  that the Done artboard does not draw; at 1280 px with the sidebar open the existing card's 却下 button is cut off
  ("Dism") (card layout is not in this diff). Design comparison of every artboard is left to the design-checker.
  The agent_cannot_verify items in PROJECT.md do not apply to this change.
