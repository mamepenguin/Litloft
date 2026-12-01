# Decisions

decision:
ran_in_app: yes
at: 9d7ece23d7b2919d7f51c64294f74d6a53e2e88e
by: agent
evidence: Short re-run for r6 F1 and F6 (fixes 1c78d2133, 9d7ece23d). Playwright Chromium (headless, 1280x800, pointer fine) against the worktree's r5_stack, frontend image rebuilt at 2026-12-02 03:05 JST after 9d7ece23d (02:54). Box: video Alx1ShvKJ5ny playing, detached to the folder 動画/YouTube. FAIL (F1 not fixed, and a new double action): on the one-file page /files/H5EAfgYA3tCA (lands on 動画/Inbox?file=H5EAfgYA3tCA, folder with neighbours), Tab x67 put :focus-visible on the box's seek bar; -> seeked the box +10 s (8.1 -> 18.7) AND moved the page to the next file (?file=sfLxNNlLWzVk), a second -> again seeked +10 and moved on (?file=t15EQOIGMBl3), <- seeked -10 and moved back to the previous file; focus stayed on the bar throughout. Space with focus on the bar fired pause then play (net: still playing), every press. On the folder page with focus on the bar (Tab x118): Space likewise fired pause+play (no change) and -> moved the box +20 s (5.56 -> 26.14, one keypress); a window keydown listener saw neither key, so the bar stops propagation but another handler still acts. With focus moved off the bar by a click on the Markdown body (focus BODY), -> moved to the next file and the box did not seek (13.0 -> 15.5, playback only): pass. Shortcut sheet (Shift+/) with the box shown: folder page lists Mini player: Return the mini player I, Play / Pause Space, -10 sec <-, +10 sec ->; one-file page lists I and Space only: pass (F6's controller-null case not producible by ordinary use). Folder page with nothing focused: Space paused / resumed, -> 4.28 -> 14.5, <- 14.5 -> 4.6: pass. Earlier full run at 50954cea8 (layout, hover, drag-seek, restore, keys with nothing focused, upload drawer, Close, YouTube .loft, touch; screenshots and manifest in docs/process/reviews/feature-mini-player-controls/r5/) passed; those paths were not changed by the fixes beyond PlayerLayer.tsx's key handling and were not re-run.
pending: F5 (version-5 iOS shell native box: keys gated by the shell overlay) needs the iOS app with a hardware keyboard (agent_cannot_verify on device). The iOS native box layout (SPEC-IOS-004) was not run. Audio/picture quality and caption timing as seen (agent_cannot_verify). Pointer-mode change while a session is detached was not exercised.

## Design differences

Accepted by the human on 2026-12-02, by id, from design-check.md: D-1.
The box keeps `shadow-card`, the mini player's level in DESIGN.md; the drawn shadow was the design's, not a rule.
