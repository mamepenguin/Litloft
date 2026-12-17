# R-5 on the iOS app web view and iOS 26.5 Safari

- commit: a7695be4383c81f351f4de1667b526a235c13863
- date: 2026-12-17
- environment: iPhone simulator iOS 26.5 (UDID 48F6FADD-638C-4695-84F1-29938DDB9E43), iOS app Litloft (debug build, com.mamepenguin.Litloft.dev) pointed at http://127.0.0.1:3102 (cloned data). On-screen (Japanese kana) keyboard shown in every keyboard step. Real touches through idb. The app's web view is not inspectable: judged from screenshots. Safari measured with ios_webkit_debug_proxy.
- Shots: `shots/app-*.png` (402x874 points). Test files: video "Test video" (LJf_ZkPc1NKP), Markdown "sample.md" (YER7lPTnxmzJ).
- Skipped: the AI menu (I11), as instructed.
- Nothing was saved: edits were cancelled, every rename failed. Title and description unchanged.

## iOS app, video (Test video)

1. Menu from the strip: panel 8px from each side, bottom ~16px above the strip, 11 rows all visible, no scroll needed, header and page dimmed, strip not dimmed. (app-video-strip-menu.png) Nothing under the home indicator or status bar. Menu from the raised sheet at half: panel bottom at 823 of 874 (16px above the bottom safe area), all rows visible, sheet did not move, dim over the sheet. (app-video-sheet-half-menu.png) Sheet at full for the video: not opened with the menu (done at full on the Markdown file only).
2. Tap on the strip's name with the menu open: menu closed, sheet stayed at rest. Tap on the header's icon with the menu open (Markdown file): closed, nothing else happened. A tap on the dim at half and full (Markdown): closed, page unchanged.
3. Edit from the strip's menu: menu closed, sheet rose to half, Info tab, title field "Test video" and description field on screen, no keyboard. (app-video-edit-half.png)
4. Half: title focus, then description focus. Title, description and Save are above the keyboard (the page scrolled up by iOS, the sheet unchanged relative to the page). After the keyboard was closed the sheet was back at the same place. (app-video-title-focus-half.png, app-video-desc-focus-half.png, app-video-after-keyboard-close-half.png) Full: same, title and description (app-video-title-focus-full.png, app-video-desc-focus-full.png). Comment box (after opening Comments and scrolling), at half: visible above the keyboard (app-video-comment-focus-half.png); sheet back after closing.
5. Typed "hello" in the description with the keyboard up, dragged the handle from y=103 to y=700: sheet lowered to the strip, keyboard closed. Edit from the strip again: sheet at half, description still "hello". Cancel. (app-video-drag-down-keyboard.png, app-video-edit-again-text-kept.png)
6. Failed rename (Rename, add a character, Change; read-only drive): the rename dialog stays open and the error shows only for a few seconds. From the raised sheet at half: a red pill appears under the dialog, below the sheet's `⋮`, x 65-180, y 571-599, partly covered by the dialog and dimmed; its text is not readable. From the strip: a red pill appears under the dialog at the bottom right, x 268-385, y 837-865, i.e. below the strip's `⋮` (813), above the screen's bottom edge 874 but inside the home-indicator band; text not readable. Closing the dialog removes it. (app-video-rename-fail-behind-dialog.png, app-video-rename-fail-strip.png)

## iOS app, Markdown (sample.md)

1. Menu from strip: 12 rows (adds Version history), all visible, same position as the video. Sheet at half and at full: same panel, bottom 823, all rows visible, sheet unchanged. (app-md-strip-menu.png, app-md-sheet-half-menu.png, app-md-sheet-full-menu.png)
2. Outside tap: see above, closed without side effect.
3. Edit from strip: sheet at half with title "Sample" and description field; Save at the bottom edge (y 790-835). (app-md-edit-half.png)
4. Half and full, title and description focus: fields and Save above the keyboard. Comment box and tag field at full: visible above the keyboard. (app-md-title-focus-half.png, app-md-desc-focus-half.png, app-md-edit-full.png, app-md-title-focus-full.png, app-md-desc-focus-full.png, app-md-comment-focus-full.png, app-md-tag-focus-full.png) My first tap on the description at half landed on the keyboard (the page had scrolled) and typed "ま" in the title; I deleted it. This is my touch, not the app.
5. Typed in description, dragged handle down with the keyboard up: sheet lowered to strip; Edit again: sheet at half, the typed text kept (it shows "HELLO"; I picked a different IME candidate). (app-md-drag-down-keyboard.png, app-md-edit-again-text-kept.png)
6. Failed rename from the sheet at full: a red element visible only at the left edge of the dialog (x 10-30, y 450-480), the rest behind the dialog. Not readable. (app-md-rename-fail-sheet-full.png)

## iOS 26.5 Safari (video), rectangles

- Strip menu: panel [8,227]-[394,642], 11 rows from 232 to 637; viewport 714; strip top about 658. (app-safari-strip-menu.png)
- Edit from strip: sheet rose to half, drawer top 282, height 643; title input 361-405 with value "Test video". (app-safari-edit-half.png)
- Title focus at half: vvh 376, innerHeight 518, scrollY 196; title 165-209, description 221-309, Save 328-372 (all within 0-376); drawer height 643 unchanged. Description focus: vvh 376, scrollY 274; description 143-231, Save 250-294; drawer height 643. After closing the keyboard: drawer top 282, height 643, scrollY 0. (app-safari-title-focus-half.png, app-safari-desc-focus-half.png)
- Menu from the sheet at half: panel [8,283]-[394,698], bottom = 714-16, drawer top still 282.13, scrollTop 0. (app-safari-sheet-half-menu.png)

## Differences from the spec

- I12: in the rename dialog, the error message is behind the dialog and its dim, and disappears when the dialog is closed. From the strip it sits below the `⋮` (spec: above the trigger on the strip). Whether the dialog's behaviour is older is not known to me.
- No other difference seen.
