# R-5 screenshots (SPEC-CORE-203)

Taken at 50954cea8f517ff9f4cec7e16a5066ae02b2513f with Playwright Chromium against the
worktree's r5_stack. Each image is clipped to the box plus a small margin; the box sits
16px from the right and bottom edges of the viewport.

| File | State | Viewport, pointer | Compare with |
|---|---|---|---|
| mouse-320-hover.png | Mouse 320, pointer over the picture: play/pause and Close drawn, 5px seek track with knob, title strip | 1280x800, fine | design/Main.dc.html |
| mouse-320-idle.png | Mouse 320, pointer outside the box: no buttons, 3px track, no knob, title strip | 1280x800, fine | design/MouseIdle.dc.html |
| mouse-192-idle.png | Mouse 192 (192x144 box), pointer outside | 700x800, fine | design/Mouse192.dc.html |
| mouse-192-hover.png | Mouse 192, pointer over the picture | 700x800, fine | design/Mouse192.dc.html (hovered note) |
| touch-320.png | Touch 320 (320x180), buttons always drawn, 3px line | 1024x768, coarse, hasTouch, isMobile | design/Touch320.dc.html |
| touch-192.png | Touch 192 (192x108), buttons always drawn, 3px line | 390x844, coarse, hasTouch, isMobile | design/Touch192.dc.html |
| mouse-320-upload-drawer.png | Full page: upload drawer (an error item; drives are read-only in the R-5 stack) above the 320x216 box | 1280x800, fine | spec step 8 |
| youtube-mouse-320-idle.png | YouTube .loft in the box, pointer outside | 1280x800, fine | design/MouseIdle.dc.html |
| youtube-mouse-320-hover.png | YouTube .loft in the box, pointer over it (captions drawn) | 1280x800, fine | design/Main.dc.html |
| mouse-320-idle-dark.png | Mouse 320 idle, dark theme (`prefers-color-scheme: dark`, `data-theme="dark"`), playback at ~35% (fill 113/320px) | 1280x800, fine | design/MouseIdle.dc.html |
| mouse-320-hover-dark.png | Mouse 320 hovered, dark theme, ~35%: knob at the time | 1280x800, fine | design/Main.dc.html |
| touch-192-dark.png | Touch 192, dark theme, ~35% (line fill 68/192px) | 390x844, coarse, hasTouch, isMobile | design/Touch192.dc.html |
