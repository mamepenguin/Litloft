# Design check

at: 50954cea8f517ff9f4cec7e16a5066ae02b2513f
design: docs/process/reviews/feature-mini-player-controls/design/

Note: the screenshots were taken at the sha above (decisions.md); the branch head is d41753c31. The three `-dark.png` shots are listed in r5/manifest.md and are at about 35% progress.

## Decisions read from the design
- Main (mouse 320 hover): box 320x216, radius 12px, picture 320x180 over a 36px title strip (Main.dc.html:17-18,37)
- Main: box bg #1c1c1b, shadow 0 8px 24px rgba(0,0,0,.45) + 1px ring rgba(255,255,255,.08) (Main.dc.html:17)
- Main: play/pause 44x44 hit area at top-left, 32px circle rgba(0,0,0,.7), two 3x11 white bars (Main.dc.html:19-23)
- Main: Close 44x44 at top-right, 32px circle, 16px X, stroke 2 (Main.dc.html:25-28)
- Main: seek hit area 12px at picture bottom, track 5px rgba(255,255,255,.25), fill #e85d5e at 38%, 12px knob at top -4px (Main.dc.html:30-34)
- Main: title 14px #eeeeea, one line, ellipsis, strip padding 0 12px (Main.dc.html:37-38)
- MouseIdle: same box, no buttons, track 3px with 38% fill, no knob, title strip kept (MouseIdle.dc.html:17-27)
- Touch320: box 320x180, no title strip, buttons always drawn, 3px display line with 38% fill at the bottom edge (Touch320.dc.html:17-31)
- Touch192: box 192x108, same as Touch320 (Touch192.dc.html:17-31)
- Mouse192: box 192x144, picture 192x108, idle, 3px track, title strip (Mouse192.dc.html:17-27)

## Comparison notes
- Dark shots (r5/mouse-320-hover-dark.png, mouse-320-idle-dark.png, touch-192-dark.png): strip is #1c1c1b-dark with light title and ellipsis, fill is red (bg-accent = #e85d5e in dark, globals.css:77) at about 35%, hover shows the 5px track and a red knob at the fill end, buttons are dark circles with white glyphs, touch has only the line and two buttons. All match the boards. Light-theme shots differ only by theme tokens.
- Touch 320 in dark is not shown; the touch-192 dark shot has the same structure, and the touch-320 light shot shows the same layout.

## Findings
### D-1 all boards: box shadow is much weaker than drawn
- design: 0 8px 24px rgba(0,0,0,0.45) plus 1px ring (Main.dc.html:17, same in all five boards)
- implementation: `shadow-card` (--shadow-card: 0 1px 2px / 0 1px 3px, 0.04 light, 0.35/0.25 dark; globals.css:58,94) plus ring-1 ring-bg-border (frontend/src/components/player/layer/PlayerLayer.tsx:991). In the dark shots the box has only a hairline edge and no soft lift off the page behind it (r5/mouse-320-hover-dark.png, r5/mouse-320-idle-dark.png, r5/touch-192-dark.png); the light shots are the same.
- visible: side by side

TOTAL: 1 findings
