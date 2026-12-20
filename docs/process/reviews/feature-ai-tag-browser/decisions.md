# Decisions

decision: ship. The human wrote "ship" on 2026-12-21, after being shown the one recorded item (every index request rebuilds the index with no cache; measured 1.28 to 1.46 s on 50,000 files x 10 candidates against the 5 s target, not yet measured through the proxy or on the real search.db).
ran_in_app: yes
at: e305b34770e64d6010fa3c8d597cba9ef63a1590
by: agent
evidence: |
  Third R-5 run, targeted at what changed after the second run (addon commits 7164053, b8e8145, 9a9ecfc: the stale-tag render, the stale save, tag length in
  UTF-16 units). The second and first runs are kept verbatim below under their own headings.
  Environment: R-5 clone stack with drives, http://video-share-ai-tag-browser.localhost:3101. Images were built 23:53-23:55 (intelligence 23:53:41, frontend 23:55:01), after
  the addon commit 9a9ecfc (23:53:33); containers had been up about a minute when the run started. Chrome extension not connected: headless Chromium through Playwright
  (scripts in the session scratchpad r5/, no repository file touched), NEXT_LOCALE=ja, drive テスト画像. No container was started or stopped; the addon DB was read and seeded
  inside video_share-ai-tag-browser-intelligence-1 (docker cp of a script + docker exec python).

  State found: suggested_tags 388 pending + 1 dismissed; テスト画像 pending tags beach 63, sunset 3, street 1, 旅行 1 (earlier runs' approvals). Seeded in this run (suggested_tags,
  model "r5-seed", status pending, free jpgs in file-id order); nothing else was removed or changed:
    - alpha [alpha,bravo] 2mUlTgypuEf5 2qBlleIVISE9 3DmBN1dO9HDd; alpha 3EJl4_3v5kyd 3QQW2FWZJgwr 3_DpxhZtDk1J; bravo 3tIH_dLMOjP9 3vZUkDW-HRW0 3y1hZthJBrrU
    - gamma [gamma,delta] 4-jiKY6fttxf 460Z3edacWf0 47R4NwDKtBQN; delta 4NrAB-6RcCk3
    - 4Xf4WKhMSI22 with one candidate of 16 x U+20BB7; 4Y8GB4tRR5Oo with one candidate of 15 x U+20BB7
    - epsilon [epsilon,zeta] 4kx42N-89pKM 4mBaZOq0zBDq 4pwA7eT7jERH 5-9pkfx9f_x0; zeta 59IEsOOOIlao 5EEIvpxiDCs6
    - theta [theta,iota] 5GdMvhvH5R44 5KgAJ_YU1F92 5MzsdZTfvqVu; iota 5N0siBtDADzm
    - kappa 5Xgp0lhnBxyV 5aczAqn1Mcww
  Core writes made by the app during the run (tags written by the runs below): alpha on the six alpha files, gamma on the three gamma files, epsilon on the four epsilon files, theta on
  5MzsdZTfvqVu, iota on 3 files (and on 5N0siBtDADzm by an out-of-band PUT I made while the confirm dialog was open), kappa on 2 files, beach approved on -S-Al4FlR5ld, beach dismissed on 1TeJOtBM1wXp.

  1. Choose another tag, ids request held. Page on ?tag=alpha (6 cards, "6 件すべて承認"); a requestAnimationFrame sampler recorded the Approve/Dismiss buttons and the "N 件すべて承認"
     button every frame; the browser's request to suggested-tag-index/files?tag=bravo was held 2,202 ms. Clicking the bravo row: the very next sampled frame (363 frames in all) had 0
     承認, 0 却下 and no "件すべて承認" button, and the pane read "ファイルを読み込んでいます…"; a real mouse click at the old first 承認 button's coordinates 150 ms later sent no request
     (no PUT/POST). After the release, one 25 ms stretch showed "6 件すべて承認" with 0 cards and the loading text (the new tag's own ids arrived, cards not yet); then 6 bravo cards.
     Core tags afterwards of the six alpha files and the three bravo-only files: all [] (unchanged). PASS. Screenshots hold-1440, after-hold-1440.
     Also (not in the list): after an Approve-all result was shown on kappa, choosing bravo with its ids held 2 s: result panel gone in the next frame, loading text, 0 cards, then 6 cards.
  2. Approve all, then leave while the PUTs are delayed. (a) alpha (6 files), PUTs delayed 1.5 s, "承認中 0 / 6", browser Back to ?tag=bravo: 4 PUTs had started, 6 started and 6 finished by
     2.4 s; after the end: no result panel, no "やり直す", 0 error texts, bravo pane "6 ファイル" with 6 cards; the six alpha files' core tags ["alpha"], the three bravo-only files [].
     Column after: alpha gone, bravo 6; same after reload. (b) gamma (3 files) with a Next client navigation (window.next.router.push('?tag=delta')): same: no panel/retry/errors, delta 4 cards,
     the three gamma files ["gamma"], 4NrAB-6RcCk3 []. Seen while the run was still going under the new tag (epsilon -> zeta, PUTs delayed 3 s, Back after 0.5 s; sampled every 0.3 s):
     the zeta pane showed the chip, "6 ファイル", a progress bar "承認中 0 / 4" (the old run's progress) and 0 cards for about 2.5 s (until the PUTs finished); then 6 cards, no panel. Screenshot mid-run-back-1440.
     PASS for the stated expectations.
  3. Card Approve in flight, then another tag. ?tag=theta (3 cards), Approve on the first card (file 5MzsdZTfvqVu, PUT delayed 2 s), then clicked the iota row: 0.6 s later (PUT still in flight)
     iota showed 4 cards incl. that file; after the PUT ended (1/1) still 4 cards, "4 ファイル", "4 件すべて承認"; the file's core tags ["theta"]; reload: iota 4 cards, theta 2. PASS.
  4. 16 x U+20BB7 vs 15 x. The tag list response held 9 tags (beach, alpha, bravo, delta, gamma, sunset, street, 旅行, and the 15 x U+20BB7 tag, 15 code points / 30 UTF-16 units, count 1);
     the 16 x tag (4Xf4WKhMSI22) was absent from the list and from total_tags (9); searching U+20BB7 returned only the 15 x row. PASS.
  5. Regression. No ?tag= at 1440: tags request at 388 ms, files?tag=beach at 475 ms, files/query at 512 ms, cards visible at 600 ms; URL ?tag=beach; "10 種類の候補", row beach 63, pane "63 ファイル",
     button "63 件すべて承認", 60 cards, pager "1 / 2". Approve one card: PUT /api/files/-S-Al4FlR5ld/tags ["beach"]; row 62, pane 62, button 62, header 10, first card changed. Dismiss one: POST dismiss
     {"file_id":"1TeJOtBM1wXp","tag":"beach"}; row 61, pane 61, button 61, header 10; after reload 61/61/61/10. 390 px: list only (10 rows, header "10 種類の候補"), 0 cards, no files request, scrollWidth 390;
     choosing sunset: URL ?tag=sunset, 3 cards, "タグ一覧" button 92 x 28 at (16, 193); click: back to the list, URL without ?tag=, 0 cards. Measured at 1440x900 (getBoundingClientRect):
     head row 44 px high (top 172.8), first card top 232.8 = 60 px below the pane top, gap between the last card's bottom (4143.2) and the pager buttons' top (4151.2) = 8 px. PASS.
  6. Screenshots retaken (gitignored, docs/process/reviews/feature-ai-tag-browser/r5/): main-1440 (beach 63), confirm-1440 (iota, "「iota」を 4 件すべて承認しますか"), running-1440 ("承認中 1 / 4", cards disabled,
     3 cards), result-1440 ("3 件に追加しました / 1 件はすでにタグが付いていたので飛ばしました / 0 件は追加できませんでした", the tag gone from the column, no-files message with "一覧に戻る").
     Not retaken: no failure case in this result (the earlier results' failure list is not repeated). The running capture shows "3 ファイル" against "承認中 1 / 4" because the file I tagged out of band
     was already skipped and dropped from the held ids. Also taken: hold-1440, after-hold-1440, mid-run-back-1440, card-inflight-iota-1440, card-inflight-after-1440, mid-run-after-leave-push-1440,
     running2-back-1440, running2-push-1440, after-leave-back-1440, after-leave-push-1440.
  The scripts printed no console error and no HTTP status >= 400.
pending: |
  Not produced (unchanged from the second run): a locked drive for real, a drive with the addon policy off or auto_tags "false" through the real proxy, the core database being unreadable (503),
  ConflictError retry, Approve on a non-.md file holding an invalid tag, the manifest timeout, the 50,000-file timing through the proxy. Not re-run this time: the .md frontmatter writes, the
  ten-tag refusal, the 502/403/404 states, the file-detail and folder-menu entry points (code unchanged there since the second run, per the commit list). agent_cannot_verify items are not part of this change.


author_resolutions: |
  Latest review (r9), B findings and recorded entries:
  - claude-read:T1 accept: the answer of a request that started for another tag can blank the new tag's pane or open a dialog that names the old tag, only when a tag is chosen inside one request time; nothing is written with the wrong tag (the dialog names its tag and the confirmed run uses the stored one).
  - claude-read:T2 accept: removing the result and card-error resets from the render-phase block would show nothing different, because the loading panel hides them while the held ids are null; the missed defect is invisible.
  - claude-read:T3 accept: three reset sites for tag-scoped state is a maintenance cost with no user-visible effect today.
  - claude-read:entry-1 accept: a tag chosen while Approve all fetches its ids can show a dialog for the old tag or an empty pane until reload; rare, visible, recoverable, and nothing is written with the wrong tag.
  - claude-read:entry-2 accept: the pane now blanks to a loading panel for the length of the ids request on every tag switch; this is the effect of fixing review r8 S1, which let Approve write the new tag onto the previous tag's cards.
  Earlier reviews (r6 to r8), B findings left open:
  - R1, R2, R3, R4 accept: reaches into core modules and endpoints that the touch list did not name (`_get_indexed_file_or_404`, `GET /api/files/{id}`, the file-seed cache, the addon page loader); each is read-only or an existing contract, and a change to any of them breaks a test or the page visibly.
  - R5 accept: the test harness reads the merged message file, which every frontend test run already needs (the merge runs before tests in CI and in the image build).
  - R8 accept: Approve all can start while a card action on one of its files is still saving only if the confirmation is opened and confirmed inside that window; the worst result is one retried conflict or a failure shown for that file.
  - R10 accept: a wrong reason text on a refused note when the refusal class is renamed; the card still fails and is not retried (those assertions exist).
  - S2 accept: after browser back during Approve all, the new tag's pane shows the old run's progress bar and no cards until the run ends; seen in R-5 run 3, self-resolving, writes nothing wrong, and the spec does not say what the pane shows in that window.
  - S3 accept: restates R8 and R10 and notes that the surrogate fix is tested on `valid_tag` only.

## Second R-5 run (kept verbatim; superseded by the fields above for `at:`)

```
decision:
ran_in_app: yes
at: d1ade864d8c5125a3a149f1b27c4f5a1ebc4d5ca
by: agent
evidence: |
  Second R-5 run, after the fixes for the defects the first run found (the first run is kept verbatim below, under "First R-5 run").
  Environment: the R-5 clone stack with the drives cloned (read-write backend mounts), http://video-share-ai-tag-browser.localhost:3101, intelligence
  container video_share-ai-tag-browser-intelligence-1. The frontend image (22:42:41) was built after commit f370f2892 (22:41:15); the intelligence
  Python code is unchanged since the first run. The Chrome extension was not connected, so the page was driven with headless Chromium through
  Playwright (scripts in the session scratchpad, no repository file touched). NEXT_LOCALE=ja. Drive: テスト画像 (no passwords.json, nothing locked).

  Seeded in this run (inside the intelligence container, search.db, suggested_tags, model "r5-seed", status pending; the clone is new, the first run's seed
  was gone; its 299 existing rows contribute no tag to テスト画像 and were left alone):
    - beach on 65 jpg files (first 65 free jpgs by file id, --suYvI7D4LV ... ; e.g. -gT0XG5qsech, 1ziEYLKbXt17, -qeh-MexswQf)
    - mixed on 4 files: two hash-named jpgs (3plwQ7YZQ__2 0013e81caff9a7b2.jpg, 47Rhc8NssHoP 00e5682d509f4b26.jpg: one-line names) and two .loft videos with
      long titles (-hY6OLKqmEVK "Touch on Mac Group Lab ...", 1p-heHNRYfzj "WWDC26 Bring an LLM provider ..."): two-line names
    - 旅行 on 4 jpgs (2zOAWOWS0mtC 349BBFhkohIY 352uFSJR3Ez- 36cfrYPNPX1L) then on 7 more hash-named jpgs (4B0jJwZMNcOO 4HDCXLJ-_fHW 4NFom_qfx-kX 4dC1NVo2_2rc
      5EDcTyxmEl5u 5KD-CfInjfNp 5dfgNB18t0wl) = 11 files
    - sunset on 3 jpgs (2yS18l3bfkOC 2ySzPnRJoSyl 2zIAF_qsFg2Y); solo-tag on 2yHztEeclhs1
    - street on 3 files: Lens Choice.md (Di36BQOY-8oW, frontmatter with a tags: block of knowledge, photography, gear), api.md (-TGDI1ihqFoA, docs/reference, no
      frontmatter) and one jpg (3A-PY2rMeHTS)
    - outdoor on 3 files: Lighting Basics.md (xL5YURI_wa0f), RAW Editing Workflow.md (KyaYxnFj_i7G), one jpg (3AVV3DELTwY9)
    - (two jpg rows first seeded for "mixed", 2mUlTgypuEf5 and 2qBlleIVISE9, were deleted again because their names wrapped to two lines.)
    - one core call PUT /api/files/4B0jJwZMNcOO/tags with t01..t10 (a file at ten tags that also has the candidate 旅行).
  First load seen: 7 tags: beach 65, mixed 4, 旅行 4, outdoor 3, street 3, sunset 3, solo-tag 1 (count desc, then name).

  Re-checks of the first run's defects:
  1. No ?tag=, 1440 px: URL became ?tag=beach, first GET tags then files?tag=beach then files/query; at 1.2 s the pane already showed "beach / 65 ファイル / 65 件すべて承認" and
     60 cards, no loading text. 390 px: URL stayed without ?tag=, only the tag list (7 rows), 0 cards, no files request. PASS.
  2. beach 65: Approve on a card -> row beach 64, pane "64 ファイル", button "64 件すべて承認", header "7 種類の候補" (beach still present). Dismiss -> 63/63/63. Reload: 63/63.
     solo-tag (1 file) Approve -> row gone, header "7" -> "6 種類の候補", pane "このタグの未承認ファイルはありません / このタグの承認待ちファイルはありません。 / 一覧に戻る";
     the button returned to ?tag=beach (63 ファイル, 60 cards). Approve all on 旅行 (11 files, one out of band, one at ten tags): result 9 added, 1 skipped, 1 failed (00a1f2a6e7f78ac5.jpg,
     "タグが 10 件に達しています"); afterwards row "旅行 1", pane "1 ファイル", header 6, equal after reload. Approve all on outdoor (3 files): "3 件に追加しました", the tag left the column
     (header 6 -> 5) and the pane showed the no-files message with "一覧に戻る". PASS.
  3. Search "zzzz" with beach chosen: column "一致するタグがありません", header "7 種類の候補" unchanged, pane "65 ファイル" with 60 cards, URL unchanged. "SUN" -> sunset 3 only, header 7, pane
     still beach 65. Cleared -> full list. Requests were tags?q=zzzz, tags?q=SUN, tags. PASS.
  4. Card button alignment, tag mixed (4 files, one grid row), measured with getBoundingClientRect at 1440x900: names 0013e81caff9a7b2 (1 line) and 00e5682d509f4b26 (1 line), two loft titles (2 lines,
     line clamp 2). Name box height 22.4 / 22.4 / 44.8 / 44.8. Card y 224.8, h 229.9 for all four. 承認 button box y 406.7, h 36, w 102 for all four (x 612, 822, 1032, 1242); 却下 y 406.7 h 36 w 60 for all
     four. No difference in y or height. Folder-path line is 18.8 high for the jpgs and 0 high for the two videos (empty folder path), without moving the buttons. Card width 194 at 1440 (4 across, 16 px gap,
     columns from x 600 to 1424; the left app sidebar takes 240 px, the tag column is 320 px wide at x 256, gap 24). PASS.
  5. File detail (a file with a row, 2yS18l3bfkOC): the suggested-tags section shows "AI タグを見る"; marker set on window before the click survived (window.__marker === 1), no load event, URL became
     /drive/テスト画像/addons/intelligence/ai-tags (then ?tag=beach). Folder menu on the folder test_images: item "AI タグを見る" in "その他の操作"; marker survived, no load event, same page. A file without a
     row (4-jiKY6fttxf) shows no link. PASS.
  6. 390 px, files view: "タグ一覧" button (92 x 28 px) left of the chip; click: back to the tag list (URL without ?tag=), marker survived (no full load); browser Back returned to ?tag=beach. At 1440 the control
     is absent (0 elements). scrollWidth 390 (no horizontal overflow); 2 cards per row, 173 px wide, 237 high; "65 件すべて承認" button 358 x 36. PASS.
  7. The browser's files?tag= request answered 502: the pane showed "読み込めませんでした / このタグのファイル一覧を取得できませんでした。 / 再読み込み" while the tag column stayed listed; after the
     interception was removed, 再読み込み loaded the sunset files (3 ファイル, 3 cards). PASS.
  8. ?tag=nevertag-xyz: column listed, pane "このタグの未承認ファイルはありません / このタグの承認待ちファイルはありません。 / 一覧に戻る". Neutral. PASS.

  New: successful .md writes (drives read-write in this clone). Texts were read back through GET /api/files/{id}/stream; before = the file as seeded (identical to the file on disk).
    - Lens Choice.md (Di36BQOY-8oW) had frontmatter with tags: [knowledge, photography, gear]; core File.tags was [] before. Approve of street sent PUT /content. After: 854 bytes (was 843), a diff of
      the whole text shows exactly one added line, after line 7 ("  - gear"): "  - street". Every other line unchanged; the frontmatter after:
        ---
        id: "20260518100400"
        title: Lens Choice
        tags:
          - knowledge
          - photography
          - gear
          - street
        created: "2026-05-18T10:04:00Z"
        ---
      Core tags afterwards ["knowledge","photography","gear","street"]; the file detail's tag row shows knowledge, photography, gear, street and the suggested-tags section shows street as applied.
    - api.md (-TGDI1ihqFoA, no frontmatter; starts "# HTTP API reference"; 10,117 bytes). Approve of street sent PUT /content whose first lines were "---", "tags:", "  - street", "---", "". After
      the save the stored text is 10,164 bytes: six lines added at the top and the rest unchanged (diff: only 0a1,6 added). The six lines:
        ---
        id: '20261220135007'
        tags:
          - street
        ---
        (blank line)
      The line "id: '20261220135007'" was not in the browser's PUT; the backend added it when saving (backend/app/routers/files.py _inject_md_id, existing behaviour for every .md content PUT).
      Core tags afterwards ["street"]; the file detail lists street.
    - Approve all on outdoor wrote both notes through the same path: Lighting Basics.md gained exactly one line "  - outdoor" after "  - lighting" (894 -> 906 bytes, diff "7a8"); RAW Editing Workflow.md gained
      exactly one line "  - outdoor" after "  - workflow" (1,106 -> 1,118 bytes, diff "9a10"); no other line changed. Core tags ["knowledge","photography","outdoor","lighting"] and
      ["knowledge","photography","outdoor","workflow"]; the jpg got ["outdoor"].

  Other states seen again, by intercepting the browser's request: tags 502, 403, 404, available:false, empty list, tags?q= failing (error line over the kept list, 60 cards stay), files/query page 2 failing
  (cards stay, inline error with 再読み込み, retry loaded 2 / 2). Approve all dialog: refetched the ids once on open, text "「旅行」を 11 件すべて承認しますか", 11 件を承認; progress "承認中 0 / 11" (PUTs delayed 1.5 s);
  every tag row, 承認 and 却下 button was disabled while running; the first batch started 4 PUTs (later batches not counted).

  Screenshots (gitignored) retaken in docs/process/reviews/feature-ai-tag-browser/r5/: main-1440 (beach, 65), confirm-1440, running-1440, result-1440 (9/1/1 with the ten-tag failure), states-1440 (the real
  no-files state after solo-tag), states-load-failure / locked / unavailable / disabled / nothing-pending / search-fail / listing-fail-p2 / ids-fail-1440 (simulated), list-390, files-390, files-390-full, pager-1440,
  travel-1440, mixed-1440, check4-mixed-1440, search-nomatch-1440, file-detail-1440, folder-menu-1440, md-before-1440, after-md-1440, outdoor-result-1440, detail-md-1440. Files of the first run not named here
  (after-approve-1440, card-limit-1440, card-dismiss-fail-1440, search-1440, states-notag-1440, states-disabled... from the first run) may still be the first run's.
pending: |
  Not produced: a locked drive for real (no passwords.json), a drive with the addon policy off or auto_tags "false" through the real proxy (seen only through an intercepted response), the core database
  being unreadable (503), ConflictError retry, Approve on a non-.md file holding an invalid tag, the manifest timeout, the 50,000-file timing through the proxy (the first run measured it on the router
  functions). Not rechecked this run: the ten-tag refusal on a single card (seen in the Approve all result only), the card-level dismiss/approve failure texts. agent_cannot_verify items (iOS device,
  audio/video, home LAN playback, third-party services) are not part of this change.
```

## Design check: disposition of each D- finding

Source: docs/process/reviews/feature-ai-tag-browser/design-check.md (24 findings, taken at f370f2892).
The human accepted the accept list below by id on 2026-12-20 ("推奨通りで"), after being shown each finding
with its reason; the fixes were made as the human agreed.

Fixed (addon commit 91707f8; re-measured in the running app after the fix, see the R-5 re-measure below):
- D-5 files-pane head held at 44 px (`sm:min-h-11`).
- D-11 the same change: the head no longer shrinks when the run starts, so the grid keeps its position.
- D-8 pager gap `mt-4` -> `mt-2`.

Accepted by the human, by id:
- D-1, D-2, D-3, D-4: page gutters, header gaps, header bottom padding and top space follow the app's
  PageFrame / PageHeader values; the design drew its own.
- D-6, D-15: card width follows the pane (the design is drawn without the app sidebar); States is one panel
  per state, the design shows all six at once.
- D-7: card shadow is the DESIGN.md `shadow-card` token.
- D-9: duration pill radius is the existing component's.
- D-10: card name is the file title without extension, as on every other card in the app.
- D-13: a failed card carries a retry control, needed to redo one file (found in R-5).
- D-14: the States artboard header is a drawing device.
- D-16: "no files" sentence is neutral, because the earlier wording was false for a tag that never had candidates
  (R-5 finding 8).
- D-17, D-20: the sentence under the title states that candidates are not yet tags (spec required item 9).
- D-18: phone title, icon and count sizes follow DESIGN.md (H1 24 px).
- D-19: nothing is chosen at first on a phone, so no row is highlighted.
- D-21: back control to the tag list on the phone files view (R-5 finding 6).
- D-22, D-23, D-24: phone chip, count, card width (follows the screen) and card name (DESIGN.md 16 px).

Not a difference, recorded as unchecked:
- D-12: the disabled pager during a run was not drawn in R-5 (the run had 11 files, so no pager).
  The code disables both buttons while a run is going.

## Re-measure after design fixes

Driven with headless Chromium through Playwright at 1440x900 (locale ja), measured with getBoundingClientRect, against the stack at http://video-share-ai-tag-browser.localhost:3101. Screenshots (gitignored): r5/main-after-fix-1440.png, r5/running-after-fix-1440.png.

1. Head row on /drive/テスト画像/addons/intelligence/ai-tags?tag=beach: the head is 44 px high (top 172.8 px, bottom 216.8 px); the first card's top is 232.8 px, which is 60 px below the files pane's top (172.8 px). Expected at least 44 px and 60 px: matches.
2. Approve all on the tag mixed (4 files, tag PUTs delayed 1.5 s in the browser). Before the run: head height 44 px, head top 172.8 px, first card top 232.8 px (60 px below the pane top). While the run was going ("承認中 0 / 4", sampled three times over about 1.2 s): head height 44 px, head top 172.8 px, first card top 232.8 px, the same in every sample. The run finished with "4 件に追加しました". Expected the same values before and during: matches.
3. beach (63 files, 60 cards on page 1, pager "1 / 2"): the bottom of the last card is 4143.2 px and the top of the pager buttons is 4151.2 px, a gap of 8 px. Expected about 8 px: matches.

## First R-5 run (kept verbatim; superseded by the fields above for `at:`)

```
decision:
ran_in_app: yes
at: cff05a2d5ac0944f94522b0604109c2194771539
by: agent
evidence: |
  Environment: the R-5 clone stack at http://video-share-ai-tag-browser.localhost:3101 (core 3101, intelligence container
  video_share-ai-tag-browser-intelligence-1). The Chrome extension was not connected, so the page was driven with headless
  Chromium through Playwright (scripts in the session scratchpad, no repository file touched). Locale cookie NEXT_LOCALE=ja
  for the design comparison (en text seen once, no problems). Drive used: テスト画像 (no passwords.json, so no drive is locked).

  Seeded (inside the intelligence container, search.db, INSERT OR REPLACE into suggested_tags, model "r5-seed"; plus one core
  call PUT /api/files/--suYvI7D4LV/tags with t01..t10). Rows already in the clone (299 rows, 28 in drive 動画) were left alone.
    - beach on 65 jpg files of テスト画像 (ids --suYvI7D4LV .. by id order, first 65 images); later +10 beach rows (7 more
      ids) to restore a second page after approvals; 2zIAF_qsFg2Y has status dismissed with [beach, hidden]
    - --suYvI7D4LV: ten core tags t01..t10, candidates [旅行, beach]
    - --v7qif4v_MO: [beach, 旅行, Foo, FOO, "bad tag"]; -3p8lP5N3ffr: [beach, 旅行, Foo, 31+ char tag]; -4ca55RFtIBO: [beach, 旅行, foo]
    - 旅行 also on -TGDI1ihqFoA (api.md, no frontmatter, plus "notes"), Paa9RQdw77Ya (Photography Hub.md, tags knowledge/photography/moc,
      candidates [photography, Photography, 旅行]), two .loft videos 0SsS9VLIQQbZ and -hY6OLKqmEVK (plus "sunrise")
    - sunset on 3 files, solo-tag on 1; 67J5hS5_if8b (drive 動画) beach
  Expected and seen on first load: 7 tags, beach 65, 旅行 11, Foo 3 (spelling Foo), sunset 3, sunrise 2, notes 1, solo-tag 1; no photography,
  hidden, "bad tag", 31+ char tag; 動画 drive shows its own list (beach 1). Order count desc then name.

  Steps and what was seen:
  1. Address /drive/テスト画像/addons/intelligence/ai-tags loads; GET suggested-tag-index/tags sent with X-Lit-Drive. Header, tag column
     (search 44px, rows 44px, 320px wide, chosen row 1px accent outline + 8% tint), chip, "N ファイル", "N 件すべて承認" (only accent fill),
     cards 4 across with 16px gap and 12px radius, pager "前へ / 1 / 2 / 次へ" with 前へ disabled on page 1. main-1440.png, pager-1440.png.
  2. Search SUN -> sunset, sunrise; oO -> Foo; "  Beach " -> beach; 旅 -> 旅行; zzzz -> empty (see findings). ?tag=beach keeps the choice;
     ?tag=foo (lower case) lists the 3 Foo files; ?tag=nonexistent-tag shows "このタグの未承認ファイルはありません" with "一覧に戻る".
  3. Approve beach on -gT0XG5qsech: PUT /api/files/-gT0XG5qsech/tags {"tags":["beach"]}; card left, count 65 -> 64; core tags now [beach].
     Dismiss beach on -DMDr8uB29f1: POST dismiss; card left, 63; its row became [旅行, sunset] status pending and the file detail shows 旅行 and sunset.
     Dismissing the only candidate of 1ziEYLKbXt17 left status dismissed. Dismiss Foo on --v7qif4v_MO removed Foo and FOO, kept beach/旅行/"bad tag".
     Approve Foo on a file whose candidate was "foo" wrote ["旅行","Foo"]. Paging 1/2 -> 2/2 -> back did not bring cards back.
  4. Ten-tag file: Approve refused with "タグが 10 件に達しています", no PUT sent, core tags unchanged (card-limit-1440.png).
  5. .md notes: Approve on api.md and Photography Hub.md sent PUT /content with the new frontmatter text (---/tags: 旅行 ---, and Hub with 旅行 appended),
     the backend answered 500 (OSError 30, drives are mounted read-only in this clone), card stayed with "保存できませんでした" and 再試行, count unchanged,
     core tags unchanged. A successful .md frontmatter write was therefore NOT observed.
  6. Approve all on 旅行 (11 files): confirmation names the tag and 11, ids refetched once on open; a file was tagged out of band while the dialog was open;
     confirm -> progress "承認中 2 / 11" (PUTs delayed 1.5s by the browser to hold the state), every card button, tag row and search disabled (sand fill);
     result panel: "7 件に追加しました / 1 件はすでにタグが付いていたので飛ばしました / 3 件は追加できませんでした" listing the ten-tag jpg and both .md notes with reasons,
     button "失敗した 3 件をやり直す" (it re-ran and failed the same 3), failed cards stayed with their reason. After reload: beach 63, 旅行 3, counts match the core tags.
  7. Navigating away during Approve all on beach (62): 8 file PUTs had started, none started after leaving (counter unchanged for 6s).
  8. Entry points: file detail suggested-tags section shows "AI タグを見る" (present on a file with a row, absent on a file with no row); folder "その他の操作" menu shows
     "AI タグを見る" beside "AIタグ候補を作成…". Both lead to the page.
  9. States produced by intercepting the browser's request (the stack was not stopped or reconfigured, auto_tags needs a restart): 502, 403, 404, available:false,
     empty list, search failing, files/query page 2 failing then retry, ids request failing. Dismiss 502 -> "却下できませんでした" + 再試行; tag PUT answered 200 without
     saving -> "タグの追加は反映されませんでした". Real states: unknown ?tag, ten-tag refusal, .md save failure.
  10. Performance: synthetic 50,000 files x 10 candidates (5,000 distinct tags, 2 applied per file) run against the router functions inside the container on temp
      SQLite files: tags 1.34s, tags?q 1.28s, files 1.46s (target 5s). Not measured through the proxy and not on the real 4 GB search.db.
  11. 390px: list view and files view, no horizontal overflow (scrollWidth 390), 2 cards per row, full-width accent button.

  Screenshots (gitignored) in docs/process/reviews/feature-ai-tag-browser/r5/: main-1440, confirm-1440, running-1440 (caught), result-1440, states-1440 (real no-files state),
  states-load-failure/locked/unavailable/disabled/nothing-pending/search-fail/listing-fail-p2/ids-fail-1440 (simulated), pager-1440, travel-1440 (video pill, notes cards),
  after-md-1440, card-limit-1440, card-dismiss-fail-1440, search-1440, search-nomatch-1440, file-detail-1440, folder-menu-1440, list-390, files-390, files-390-full.
pending: |
  Not produced: a locked drive (no passwords.json in the clone); a drive with the addon policy off and auto_tags "false" with the real proxy (both need a restart or
  config change; seen only through an intercepted response); the core database being unreadable (503); ConflictError retry; Approve on a non-.md file holding an invalid tag
  ("its tags cannot be saved here"); a successful .md frontmatter write (drive mounts are read-only in this clone, needs a stack with --with-drives); the manifest timeout
  and the real-data 50,000-file timing through the proxy. agent_cannot_verify items (iOS device, audio/video, home LAN playback, third-party services) are not part of this change.
```
