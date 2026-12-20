# Design check

at: f370f2892de42a7ce6b1fef21bc8ef608d5329fa
design: docs/process/reviews/feature-ai-tag-browser/design/

Screenshots compared are in docs/process/reviews/feature-ai-tag-browser/r5/. All screenshots were taken at 1440 px (desktop) or 390 px (phone), the same widths as the artboards. The app sidebar and header around the page are not compared. Pixel values for the screenshot are read off the PNGs (the app's own 240 px sidebar means the page content area is 1200 px wide, not 1440 px). Design source line numbers are the single long line 16 of each `*.dc.html` (artboard body), so the element is named instead of a line.

## Decisions read from the design

Main (1440 x 940, "通常: タグ選択中", canvas.json:14-19; Main.dc.html:16)
- Page header padding = 20px 24px 16px, column gap 8px (Main.dc.html:16, first div)
- Trail line = chevron-left 16px + drive name, 13px/1.4, muted #62625b (Main.dc.html:16)
- Title row = amber sparkle 22px, h1 "AI タグ" 700 24px/1.35, count "214 種類の候補" 14px muted with margin-left 4px, gap 10px (Main.dc.html:16)
- One sentence under the title, 14px/1.5 muted (Main.dc.html:16)
- Body row = flex, gap 24px, padding 0 24px 24px, align-items flex-start (Main.dc.html:16)
- Tag column = 320px, search box 44px high, radius 16px, 1px border rgba(145,145,140,0.2), placeholder "タグを検索" 15px, search icon 16px; gap 12px to rows (Main.dc.html:16)
- Tag rows = min-height 44px, gap 2px between rows, padding 0 14px, radius 12px, tag 15px/400 left, count 13px/500 muted tabular right (Main.dc.html:16)
- Chosen row = inset 1px #d63031 outline, rgba(214,48,49,0.08) tint, tag weight 600 (Main.dc.html:16)
- Files-pane head = row, min-height 44px, margin-bottom 16px, space-between; left: chip (pill, 1px dashed amber #78350f, amber 8% fill, sparkle 12px, 15px/500) + "128 ファイル" 14px muted, gap 12px; right: "128 件すべて承認" accent #d63031 fill, white, 14px/500, radius 16px, min-height 36px (Main.dc.html:16)
- Card grid = 4 columns, gap 16px; card width 246px, thumbnail height 138px (16:9), radius 12px, shadow 0 1px 3px rgba(33,25,34,0.12), padding 12px, text gap 4px (Main.dc.html:16)
- Duration pill = bottom 8px right 8px, rgba(0,0,0,0.7), radius 6px, padding 1px 6px, 12px/500 (Main.dc.html:16)
- Card name = 16px/500, line-clamp 2, shows the file name with extension (IMG_2041.heic, 夕方の海.jpg) (Main.dc.html:16)
- Folder path = 13px muted, one line; every card has one (Main.dc.html:16)
- Card buttons = row gap 8px, margin-top 8px; "承認" secondary (#e5e5e0) flex:1; "却下" ghost (transparent); both radius 16px min-height 36px (Main.dc.html:16)
- Pager = centred, gap 16px, margin-top 8px below the grid; "前へ" disabled (sand fill, #91918c text), "1 / 3" 14px muted, "次へ" secondary (Main.dc.html:16)

Confirm (1440 x 940, "一括承認の確認"; Confirm.dc.html:16)
- Dimmed page rgba(19,19,18,0.45); dialog 440px, radius 16px, padding 24px, gap 16px, shadow 0 8px 32px (Confirm.dc.html:16, last div)
- Title 18px/700 "「beach」を 128 件すべて承認しますか"; body 15px/1.6 one sentence; buttons right-aligned gap 12px: "キャンセル" secondary then "128 件を承認" accent (Confirm.dc.html:16)

Running (1440 x 940, "一括承認の実行中"; Running.dc.html:16)
- Files-pane head keeps min-height 44px; right side = progress bar (min-width 340px, track 6px high #e5e5e0, fill #d63031) + "承認中 54 / 128" 14px/500 (Running.dc.html:16)
- Every tag row's tag text #91918c (selected row included); counts stay muted (Running.dc.html:16)
- Every card button disabled: sand fill #e5e5e0, text #91918c, "却下" also sand; pager "前へ" and "次へ" both disabled (Running.dc.html:16)

Result (1440 x 700, "一括承認の結果"; Result.dc.html:16)
- Panel above the files head: radius 12px, rgba(16,60,37,0.08), padding 16px 20px, margin-bottom 16px, gap 10px (Result.dc.html:16)
- Line 1 = check icon 18px + "120 件に追加しました", teal #103c25 16px/600; line 2 = muted 14px; line 3 = alert icon 16px + "2 件は追加できませんでした" #9e0a0a 14px/600 (Result.dc.html:16)
- Failed list = rows with border-top 1px, padding 6px 0, name left, reason right in #9e0a0a, 14px (Result.dc.html:16)
- Secondary button "失敗した 2 件をやり直す" (Result.dc.html:16)
- Failed card = reason line under the folder path: alert icon 14px + text 13px #9e0a0a, gap 6px, no other control; "承認" and "却下" remain (Result.dc.html:16)

States (1440 x 520, "異常・空の状態"; States.dc.html:16)
- Header drawn with the count "214 種類の候補" and an empty sentence (States.dc.html:16, first div, empty `<p>`)
- 3 x 2 tile grid, gap 16px, padding 0 24px 24px; tile = radius 12px, #f6f6f3, padding 24px, gap 8px, min-height 176px, icon 22px, title 16px/600, sentence 14px/1.55 muted, optional secondary button (margin-top 4px) (States.dc.html:16)
- Tiles: load failure (red alert icon, "読み込めませんでした", "タグの一覧を取得できませんでした。", "再読み込み"); locked (lock icon, "このドライブはロックされています", "解除するとAI タグを表示できます。", "ロックを解除"); unavailable (alert icon, "このドライブでは使えません", "AI タグはこのドライブで無効になっています。", no button); suggestions off (amber sparkle, "AI タグの提案は無効です", "設定でオンにすると、ファイルごとに候補が作られます。", no button); no files (tag icon, "このタグの未承認ファイルはありません", "すべて承認または却下されました。", "一覧に戻る"); nothing pending (teal check, "承認待ちの候補はありません", "新しい候補が作られるとここに並びます。") (States.dc.html:16)

PhoneList (390 x 844, "スマホ: タグ一覧"; PhoneList.dc.html:16)
- Header padding 16px 16px 12px, gap 8px: trail + title row only, no sentence; icon 20px, h1 700 22px, count 13px (PhoneList.dc.html:16)
- Search box + tag rows full width, gap 12px; the first row ("beach") is drawn as the chosen row (accent outline + tint) (PhoneList.dc.html:16)

PhoneFiles (390 x 844, "スマホ: ファイル"; PhoneFiles.dc.html:16)
- Same header as PhoneList (no sentence), no back-to-list control (PhoneFiles.dc.html:16)
- Chip (14px/500) + "128 ファイル" 13px muted, gap 10px, margin-bottom 12px; full-width accent button "128 件すべて承認", margin-bottom 16px (PhoneFiles.dc.html:16)
- 2 columns, gap 12px; card width 165px, thumbnail height 93px, card name 15px/500, same buttons as at 1440 (PhoneFiles.dc.html:16)

## Findings

### D-1 Main: page gutters are 16 px, the design has 24 px
- design: header padding and body row padding 24px left and right (Main.dc.html:16)
- implementation: content starts at x=256 (sidebar edge 240 + 16) and the cards/button end at x=1424 (1440 - 16), so both gutters are 16 px (r5/main-1440.png; AiTagsPagePresenter.tsx:712 `px-4`, PageHeader.tsx:97 `px-4`)
- visible: side by side

### D-2 Main: gaps inside the page header are 4 px, the design has 8 px
- design: trail, title row and sentence in a column with gap 8px (Main.dc.html:16)
- implementation: trail to title and title to sentence are tighter (trail centre y=92, title y=122, sentence y=154: pitches 30 and 32 against about 33 and 35 in the design) (r5/main-1440.png; PageHeader.tsx:97 `gap-1`, :227 `mt-1`)
- visible: only by measuring

### D-3 Main: header bottom padding is 8 px, the design has 16 px, so the tag column and files pane start closer to the sentence
- design: header padding-bottom 16px before the body row (Main.dc.html:16)
- implementation: sentence bottom is about y=165 and the search box / files head start at y=173, about 8 px apart (r5/main-1440.png; PageHeader.tsx:97 `py-2`)
- visible: side by side

### D-4 Main: space above the trail line is 28 px, the design has 20 px
- design: header padding-top 20px (Main.dc.html:16)
- implementation: PageFrame `pt-5` (20) plus the header's own `py-2` (8) = 28 px; the trail line sits about 8 px lower than drawn (r5/main-1440.png; PageFrame.tsx:26, PageHeader.tsx:97)
- visible: only by measuring

### D-5 Main: files-pane head is 36 px high, the design holds it at 44 px, so the cards start 8 px higher
- design: files-pane head `min-height:44px; margin-bottom:16px`, so the first card row starts 60px below the pane top (Main.dc.html:16)
- implementation: the head is only as tall as its 36 px button, the first card row starts 52 px below the pane top (pane top y=173, cards y=225) and the chip is centred about 5 px above the centre of the search box row (r5/main-1440.png; AiTagsPagePresenter.tsx:546 `mb-4` with no min height)
- visible: side by side

### D-6 Main: cards are 194 px wide, the design has 246 px (consequence of the page being drawn without the app sidebar)
- design: 4 columns, each 246px wide, thumbnail 138px high, "承認" 154px wide (Main.dc.html:16)
- implementation: 4 columns, 16 px gap, each 194px wide, thumbnail 109px high (still 16:9), "承認" 102px wide; the files pane is 824 px wide because the app sidebar takes 240 px (r5/main-1440.png; decisions.md measured layout)
- visible: at a glance

### D-7 Main: the card shadow is much fainter than drawn
- design: `box-shadow: 0 1px 3px rgba(33,25,34,0.12)` (Main.dc.html:16)
- implementation: `shadow-card` = 0 1px 2px rgba(33,25,34,0.04), 0 1px 3px rgba(33,25,34,0.04), so card edges are barely visible against the white page (r5/main-1440.png; AiTagsPagePresenter.tsx:171, globals.css:61)
- visible: side by side

### D-8 Main: the pager sits 16 px below the grid, the design has 8 px
- design: pager `margin-top:8px` below the card grid (Main.dc.html:16)
- implementation: last card bottom y=824, pager buttons start y=841 (about 17 px) (r5/pager-1440.png; AiTagsPagePresenter.tsx:648 `mt-4`)
- visible: side by side

### D-9 Main: the duration pill corner radius is 8 px, the design has 6 px
- design: radius 6px (Main.dc.html:16)
- implementation: `rounded-lg` = 8 px (r5/mixed-1440.png shows the pill; AiTagsPagePresenter.tsx:191)
- visible: only by measuring

### D-10 Main: the card name is the file's title without extension, the design shows the file name with extension
- design: names such as "IMG_2041.heic", "夕方の海.jpg", "旅のメモ 2024.md" (Main.dc.html:16)
- implementation: names show `file.title` ("00075905539074f2", "Api", "Lens Choice", "Touch on Mac Group Lab ..."); no extension is drawn on any card (r5/main-1440.png, r5/md-before-1440.png; AiTagsPagePresenter.tsx:197-199)
- visible: side by side (the sample data may be a factor: the R-5 files have titles without extension)

### D-11 Running: the card grid moves up 8 px when the run starts
- design: head keeps `min-height:44px`, so the grid is at the same position as in Main (Running.dc.html:16)
- implementation: with the button replaced by the progress bar the head shrinks to the chip's height, and the first card row starts at y=217 against y=225 in the same state before the run (r5/running-1440.png against r5/main-1440.png; AiTagsPagePresenter.tsx:546,567)
- visible: side by side (the content jumps when "すべて承認" is confirmed)

### D-12 Running: the disabled pager is not shown in R-5, cannot be checked
- design: pager with "前へ" and "次へ" both disabled during the run (Running.dc.html:16)
- implementation: the running screenshot has 11 files, so no pager is drawn (r5/running-1440.png); code disables both buttons while `running !== null` (AiTagsPagePresenter.tsx:651,664)
- visible: not shown in R-5, cannot be checked

### D-13 Result: a failed card carries an extra "再試行" button and its reason wraps to three lines
- design: the reason (alert icon 14px + 13px text on one line) sits under the folder path; the card has no control other than "承認" and "却下" (Result.dc.html:16)
- implementation: a ghost "再試行" button is on the reason line, the reason "タグが 10 件に達しています" wraps to three short lines ("タグが 10 件 / に達していま / す") (r5/result-1440.png; AiTagsPagePresenter.tsx:203-222)
- visible: at a glance

### D-14 States: the header differs from the drawn header (sentence shown, count missing)
- design: the States header shows the count "214 種類の候補" and an empty sentence line (States.dc.html:16)
- implementation: in load failure, locked, unavailable and disabled the header shows the sentence "AI が提案したタグです。..." and no count (r5/states-load-failure-1440.png, states-locked-1440.png, states-unavailable-1440.png, states-disabled-1440.png); the nothing-pending state shows the count "0 種類の候補" and the sentence (r5/states-nothing-pending-1440.png)
- visible: side by side

### D-15 States: each state is one panel 576 px wide, the design has six tiles in a 3 x 2 grid of about 453 px (consequence of the artboard showing all states at once)
- design: tile width about 453px ((1392 - 32) / 3), 3 columns x 2 rows on one surface (States.dc.html:16)
- implementation: one panel at a time, `max-w-xl` = 576px wide, left aligned (r5/states-*.png; AiTagsPagePresenter.tsx:126); the no-files panel sits in the files pane next to the tag column (r5/states-1440.png)
- visible: side by side

### D-16 States: the "no files" sentence differs
- design: "すべて承認または却下されました。" (States.dc.html:16)
- implementation: "このタグの承認待ちファイルはありません。" (r5/states-1440.png)
- visible: side by side

### D-17 PhoneList: a sentence is drawn under the title, the design has none
- design: header is the trail and the title row only (PhoneList.dc.html:16)
- implementation: the two-line sentence "AI が提案したタグです。..." is shown under the title at 390 px (r5/list-390.png; PageHeader `scope`, AiTagsPagePresenter.tsx:705)
- visible: at a glance

### D-18 PhoneList and PhoneFiles: title, icon and count are larger than drawn
- design: h1 22px, sparkle 20px, count 13px (PhoneList.dc.html:16, PhoneFiles.dc.html:16)
- implementation: h1 24px (`text-2xl`, no phone size), sparkle 22px, count 14px, the same as at 1440 (r5/list-390.png, r5/files-390.png; AiTagsPagePresenter.tsx:691,699, PageHeader.tsx:87)
- visible: side by side

### D-19 PhoneList: the first tag row is not drawn as chosen
- design: "beach" is drawn with the accent outline and 8% tint at the top of the list (PhoneList.dc.html:16)
- implementation: with no tag chosen on a phone no row is highlighted (r5/list-390.png; decisions.md item 1: URL stays without `?tag=`)
- visible: side by side

### D-20 PhoneFiles: a sentence is drawn under the title, the design has none
- design: header is the trail and the title row only (PhoneFiles.dc.html:16)
- implementation: the two-line sentence is shown above the chip row (r5/files-390.png)
- visible: at a glance

### D-21 PhoneFiles: a "タグ一覧" back control is added left of the chip
- design: the chip row starts with the chip; no back control (PhoneFiles.dc.html:16)
- implementation: a "‹ タグ一覧" button (about 92 x 28 px) sits left of the chip, and the chip/count row is pushed right (r5/files-390.png; AiTagsPagePresenter.tsx:548-558)
- visible: at a glance

### D-22 PhoneFiles: the chip row gap and count size differ
- design: chip 14px/500, count 13px, gap 10px (PhoneFiles.dc.html:16)
- implementation: chip 15px/500, count 14px, gap 12px (r5/files-390.png; AiTagsPagePresenter.tsx:547,559,563)
- visible: only by measuring

### D-23 PhoneFiles: cards are 173 px wide, the design draws 165 px
- design: card width 165px, thumbnail 93px high (PhoneFiles.dc.html:16)
- implementation: 2 columns of 173 px (x 16-189 and 201-374) with 12 px gap, thumbnail about 97 px high (r5/files-390.png; decisions.md item 6)
- visible: only by measuring

### D-24 PhoneFiles: the card name is 16 px, the design has 15 px
- design: card name 15px/500 at 390 px (PhoneFiles.dc.html:16)
- implementation: 16px at every width (r5/files-390.png; AiTagsPagePresenter.tsx:197 `text-base`)
- visible: only by measuring

### Compared, no difference found
- Main: tag column 320 px, search box 44 px / 16 px radius, row pitch 46 px (44 + 2), chosen row outline and tint, 24 px gap to the pane, chip, count, accent button (the only accent fill), 4 columns with 16 px gap, 16:9 thumbnails, 12 px card padding, name/path sizes, "承認" fill and "却下" ghost, pager labels and the disabled "前へ" (r5/main-1440.png, r5/pager-1440.png).
- Confirm: 440 px dialog, 16 px radius, title, body, button order and labels (r5/confirm-1440.png).
- Running: progress bar with "承認中 n / m", sand-filled disabled card buttons, dimmed tag text (r5/running-1440.png), apart from D-11 and D-12.
- Result: teal panel, three lines, failed list, "失敗した n 件をやり直す" (r5/result-1440.png), apart from D-13.
- States: load failure, locked, unavailable, off, nothing pending tiles' icons, titles, bodies and buttons (r5/states-*.png), apart from D-14 to D-16.

TOTAL: 24 findings
