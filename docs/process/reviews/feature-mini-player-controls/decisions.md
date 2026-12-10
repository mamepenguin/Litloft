# Decisions

decision:
ran_in_app: yes
at: 5377f1173ce8cd0db297b640a0d409773caff772
by: agent
evidence: Re-run for the keyboard fixes (r6 F1, F6; 1c78d2133, eda301c6c). Playwright Chromium (headless, 1280x800, pointer fine) against the worktree's r5_stack, frontend image built 2026-12-02 03:31 JST after 5377f1173 (03:22). Box: video Alx1ShvKJ5ny playing, detached to the folder 動画/YouTube; media events (play/pause/seeked) logged on the document. (1) One-file page /files/H5EAfgYA3tCA (lands on 動画/Inbox?file=H5EAfgYA3tCA, folder with neighbours), Tab x68 put :focus-visible on the box's seek bar: -> one seeked event (+10 s, to 34.0), page stayed on the same file; <- one seeked (-10 s, to 24.5), same file; Space one pause, Space again one play, same file. Click on the Markdown body (focus BODY), -> moved the page to ?file=sfLxNNlLWzVk and the box did not seek: pass. (At 9d7ece23d the same steps seeked AND changed file, and Space fired pause+play per press; fixed.) (2) Folder page, seek bar focused (Tab x118): -> exactly one seeked (+10 s), Space exactly one pause, next Space one play: pass. (3) Folder page, nothing focused: Space paused / resumed, -> 4.6 -> 14.6, <- -> 5.1, one event each: pass. (4) Shortcut sheet (Shift+/): folder page lists Mini player: Return the mini player I, Play / Pause Space, -10 sec <-, +10 sec ->; one-file page lists I and Space only: pass. Still holding from the full run at 50954cea8 (paths not touched by the fixes, which changed only the key handling in PlayerLayer.tsx and ShellMediaHost.tsx): mouse box 320x216 / 192x144 with title strip and ellipsis, hover-only buttons (44x44 targets top-left / top-right), 3px -> 5px track with knob; drag-seek moves only the fill and seeks once on release, play state and URL unchanged; click on picture or title strip restores at the current time, playing or paused as it was; keys on PDF / Markdown pages keep their page meaning; upload drawer sits 12px above the box; Close removes the box and the video; YouTube .loft same layout, drag-seek and restore; touch 192x108 / 320x180 with always-drawn buttons, 3px line, no time or title, taps restore / toggle / close. Screenshots (light, and dark at ~35%) with manifest in docs/process/reviews/feature-mini-player-controls/r5/.
pending: F5 (version-5 iOS shell native box: keys gated by the shell overlay) needs the iOS app with a hardware keyboard (agent_cannot_verify on device). The iOS native box layout (SPEC-IOS-004) was not run. Audio/picture quality and caption timing as seen (agent_cannot_verify). Pointer-mode change while a session is detached was not exercised. F6's controller-null window cannot be produced by ordinary use.
author_resolutions:
- claude-read:F1 (r7) fix: the seek bar's keys are decided only by its own listener (e6d4133cd).
- claude-read:F2 (r7) fix: the shell overlay observer runs only for a version-5 shell video.
- unspecified 1 (r8) accept: needs the duration to become unknown mid-session while the bar has Tab focus; Space then does what it does on any focused control until Tab moves on.
- unspecified 2 (r8) accept: a press that keeps focus (a scrollbar drag) counts as a mouse press, which I6 gives to the box; Tab restores keyboard focus.
- unspecified 3 (r8) accept: the stale focus ring after a press on the box is what I6 asks for (Space toggles play after a press on the box).
- unspecified 4 (r8) accept: reportSkip only feeds the hidden controls' skip window, and the full-size bar's drag does not report either; nothing visible differs.
- claude-read:F1 (r9) accept: the CI image's Chromium starts with (pointer: fine) (measured in mcr.microsoft.com/playwright:v1.58.2-noble: {coarse:false, fine:true} before any emulation), so the beforeEach check holds where the suite runs; only turning touch emulation off loses it.
- claude-read:F2 (r9) accept: the same measurement covers hover; the hover cases ran green on CI before this change except where the pointer query had been switched off, and the next CI run on this commit shows them.

## Design differences

Accepted by the human on 2026-12-02, by id, from design-check.md: D-1.
The box keeps `shadow-card`, the mini player's level in DESIGN.md; the drawn shadow was the design's, not a rule.
