# Design check

at: b297743bf06d10ef2acdb0a5377ec26693653f74
design: docs/process/reviews/feature-ai-tag-name-overlap-and-bulk-dismiss/design/

Scope (design/README.md:8-9): the two header buttons of the selected tag's pane, the confirmation
dialog, and the running, failed and done states. The tag list, the cards and the rest of the page are
drawn only for placement. Screenshots all live in `.../r5/`; every artboard has a matching one.

## Decisions read from the design
- Idle (880): header row = chip + "N ファイル" on the left, two buttons on the right, gap 8 (Idle.dc.html:21)
- Idle: "N 件すべて却下" is secondary (bg #e5e5e0, text #211922) and sits LEFT of "N 件すべて承認" primary (bg #d63031, white); both 14px/500, padding 9/16, radius 16 (Idle.dc.html:21)
- Confirm (880): dim overlay rgba(0,0,0,.45) over the whole board, dialog 440 wide, radius 16, padding 24, gap 16, centred (Confirm.dc.html:38-39)
- Confirm: title 18px/700 "「京都」を 12 件すべて却下しますか" (Confirm.dc.html:40); body 15px/1.6 "却下したタグは、この 12 件に再び提案されません。取り消しはできません。" (Confirm.dc.html:41)
- Confirm: actions right-aligned, gap 12: "キャンセル" secondary, "12 件を却下" ghost with red text #9e0a0a, no fill (Confirm.dc.html:42)
- Confirm: page beneath the overlay keeps its normal (enabled) look: red approve-all, enabled card buttons (Confirm.dc.html:21,27)
- Running (880): left button disabled, grey fill, spinner + "却下中…"; right button disabled grey "12 件すべて承認" (Running.dc.html:21)
- Running: tag list and card buttons are drawn unchanged, i.e. enabled and not dimmed (Running.dc.html:17,27)
- Failed (880): header buttons enabled and normal (Failed.dc.html:21); role=alert strip under the header, above the cards: pink bg, 1px red-tint border, radius 12, padding 8/12, 14px red text "却下できませんでした。何も変更されていません。" with a secondary small "再試行" button at its right (Failed.dc.html:23)
- Done (880): chosen tag gone from the list (Done.dc.html:17-21); result strip at the top of the pane: 1px border, bg #f6f6f3, radius 12, padding 10/12, 14px "12 件を却下しました" (Done.dc.html:22)
- Done: empty state is centred, no panel/card behind it, padding 48/16, gap 10; 44px round icon chip (#f6f6f3) with a tag icon; one title line 16px/700 "このタグの未承認ファイルはありません"; one secondary button "一覧に戻る"; NO second text line (Done.dc.html:22-26)
- Narrow (390): rows in order: "‹ タグ一覧" alone on its own row; chip + "12 ファイル" on the next row; then the buttons stacked full width with approve-all (primary) ABOVE dismiss-all (secondary), gap 8; then cards (Narrow.dc.html:17-19)
- NarrowConfirm (390): same dialog, width 100% of (390 - 2x16), actions right-aligned (NarrowConfirm.dc.html:33-37)

## Findings

### D-1 Done: empty state under the result strip is drawn differently
- design: no panel; content centred; 44px round icon chip; one bold title line; "一覧に戻る" button; no body line (Done.dc.html:22-26)
- implementation: a grey rounded panel (bg-bg-elevated, p-6, min-h 176, max-w-xl) with everything left-aligned, a bare tag icon (no round chip), the title, AND a second muted line "このタグの承認待ちファイルはありません。", then the button (r5/s1-04-done-880.png; AiTagsPagePresenter.tsx:129-150 StatePanel, used at :602-611). decisions.md already notes the extra line as observed.
- visible: at a glance

### D-2 Running: card buttons and tag list are disabled and dimmed; the design leaves them normal
- design: only the two header buttons change; every card still shows its normal 承認 / 却下 buttons, and the tag list is not greyed (Running.dc.html:17,21,27)
- implementation: all card 承認 / 却下 buttons are greyed (disabled), and every tag-list row, including the selected one, has its text greyed (r5/s2-02-running-880.png; AiTagsPagePresenter.tsx:240-249 `locked`, :891 and :904-906 `bulkLocked`, :772 `disabled={bulkLocked}`)
- visible: at a glance

### D-3 Confirm: the page beneath the overlay shows the approve-all button as disabled grey, not red
- design: under the overlay the header still reads as normal, red approve-all next to grey dismiss-all, and the card buttons are normal (Confirm.dc.html:21,27)
- implementation: under the overlay both header buttons are the pale disabled grey (the red is gone) and the card buttons and the tag list are greyed (r5/s1-02-confirm-880.png; AiTagsPagePresenter.tsx:461-468 `bulkLocked` includes `dismissConfirm !== null`)
- visible: side by side

### D-4 Narrow: back link shares a row with the chip and count; the design gives it its own row
- design: "‹ タグ一覧" on a row of its own, then a second row with chip + "N ファイル" (Narrow.dc.html:17-18, gap 16 between rows)
- implementation: "‹ タグ一覧", the chip and "5 ファイル" are on one row; the count ends at x~374, flush with the right gutter, so the row is full at 390 px with a 5-character tag name (r5/s5-01-narrow-idle.png; AiTagsPagePresenter.tsx:644-663, one `flex min-w-0 items-center gap-3` row holding all three). This row is the header of the selected tag's pane, i.e. in scope. The button order and full-width stacking below it match the design.
- visible: side by side

### D-5 Narrow failed: not drawn in the design; the 再試行 button wraps to two lines
- design: the Failed state is drawn only at 880 px; no 390 px artboard shows the error strip (canvas.json lists Narrow and NarrowConfirm only), so the narrow strip cannot be checked against a design. For reference, the 880 px strip has a single-line 再試行 button (Failed.dc.html:23).
- implementation: at 390 px the message wraps to two lines and the 再試行 label breaks vertically into "再試" / "行" inside a narrow, tall button (r5/s5-03-narrow-failed.png; AiTagsPagePresenter.tsx:732-741, button is a flex child with no `shrink-0` / `whitespace-nowrap`)
- visible: at a glance

### Checked, no difference seen
- Idle 880: button order, fill, size, spacing, right alignment (r5/s1-01-idle-880.png; AiTagsPagePresenter.tsx:664-707)
- Confirm 880 and 390: dialog width, title/body sizes and weights, cancel secondary + red ghost confirm, right alignment, full-width at 390 (r5/s1-02-confirm-880.png, r5/s5-02-narrow-confirm.png; :311-359). The title and body wrap more than the design only because the tag name and file counts differ.
- Running 880: spinner + "却下中…" and the greyed approve-all (r5/s2-02-running-880.png)
- Failed 880: strip position, colour, text, button (r5/s2-04-failed-880.png)
- Done 880: result strip look and position, tag removed from the list (r5/s1-04-done-880.png; :302-309)
- Narrow idle: approve-all above dismiss-all, full width, gap 8 (r5/s5-01-narrow-idle.png)

TOTAL: 5 findings
