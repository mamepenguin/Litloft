# Triage: r7

## Trajectory

This run:
- claude-read: Yes, the design is being patched. Each fix round adds another branch keyed on the same phone-box condition and removes none. a333cbe adds an `if (inPhoneBox) return null` gate in MediaControlsContainer, on top of the `!inPhoneBox` gate VideoPlayer already had for LitloftVideoControls and the browser controls, so native video is now gated twice. f635d57 then patches a consequence of the earlier unmount gate in two places at once: a new layout effect in VideoPlayer resets pseudoFullscreen on inPhoneBox, and PlayerLayer's leaveAllFullscreen effect gains a `|| phoneBox` branch and dependency. That second fix in turn breaks I10 (finding F1). The phone-box condition now drives behavior in VideoPlayer (three places), MediaControlsContainer, PlayerLayer and playerKeyGate.

Earlier runs:
- none

C findings so far: 0

## Verdict

Verdict: FAIL

Reasons:
- open finding claude-read:F1 is bucket A or BLOCKER

## Read coverage

Product files:
- frontend/e2e-components/fixtures/app.tsx — partial: Only the two diff hunks (imports near line 130, ARRANGEMENTS spread near line 2950).
- frontend/e2e-components/fixtures/miniPlayerBox.tsx — partial: Diff hunks only (UploadProgress, useUpload, __startUpload, UploadStarter, Shell).
- frontend/e2e-components/fixtures/miniPlayerControlsBox.tsx — full: New file, read whole in the diff.
- frontend/e2e-components/fixtures/miniPlayerMenuLayer.tsx — full: New file, read whole in the diff.
- frontend/e2e-components/mini-player-box-desktop.spec.ts — partial: The single diff hunk (the 767/768px case).
- frontend/e2e-components/mini-player-box-phone.spec.ts — full: New file, read whole in the diff.
- frontend/e2e-components/mini-player-controls-box-phone.spec.ts — full: New file, read whole in the diff.
- frontend/e2e-components/mini-player-menu-layer-phone.spec.ts — full: New file, read whole in the diff.
- frontend/e2e-components/mini-player-phone.measure.ts — full: New file, read whole in the diff.
- frontend/e2e-components/mini-player-resize-fullscreen-phone.spec.ts — full: New file, read whole in the diff.
- frontend/e2e-components/mini-player-swipe-phone.spec.ts — full: New file, read whole in the diff.
- frontend/e2e-components/spec-viewport.spec.ts — partial: The AT_THE_PHONE_WIDTH hunk only.
- frontend/e2e-components/stubs/next-navigation.ts — partial: Diff hunks (the global declaration and useRouter) only.
- frontend/src/components/AppShell.tsx — partial: Diff hunks only (imports, the minimizeHref memory, the PlayerLayerProvider props).
- frontend/src/components/VideoPlayer.tsx — partial: Diff hunks only, including the new inPhoneBox layout effect and the controls gates.
- frontend/src/components/epub/EpubPreview.tsx — full: Its single changed hunk, the useFullscreen call, read in the diff.
- frontend/src/components/player/MediaControls/MediaControlsContainer.tsx — full: Read the whole file (1-435) from disk.
- frontend/src/components/player/ShellVideoPlayer.tsx — partial: The changed hunk in Controls only.
- frontend/src/components/player/hooks/useFullscreen.ts — partial: Lines 30-59, 180-259 and 425-513 from disk, plus every diff hunk.
- frontend/src/components/player/layer/MiniPlayerBoxContext.tsx — full: Small file; the diff shows all of it.
- frontend/src/components/player/layer/PlayerLayer.tsx — partial: Lines 190-430 from disk, plus every diff hunk (the box buttons, the tap layer, the progress loop, the provider props).
- frontend/src/components/player/layer/PlayerLayerContext.ts — partial: Diff hunks only (rememberableRoute, driveFolderHref, minimize, canMinimize, takeMinimizeMark, canBox).
- frontend/src/components/player/layer/index.ts — full: The whole file is shown in the diff.
- frontend/src/lib/bottomChrome.ts — partial: Diff hunks only.
- frontend/src/lib/playerKeyGate.ts — partial: Diff hunks only (phoneBox flag, setPhoneMiniPlayerBox, playerKeysHeld).

Test files:
- frontend/src/__tests__/uploadDrawerPlacement.test.tsx — partial: Diff hunks only.
- frontend/src/components/__tests__/VideoPlayer.test.tsx — partial: The new I10 case, read in the diff.
- frontend/src/components/player/hooks/__tests__/useFullscreen.test.tsx — partial: Diff hunks only.
- frontend/src/components/player/hooks/__tests__/useFullscreenImmersive.test.tsx — partial: Diff hunks only.
- frontend/src/components/player/layer/__tests__/MiniPlayerMinimize.test.ts — full: New file, read whole in the diff.
- frontend/src/components/player/layer/__tests__/PlayerSession.test.ts — partial: The single diff hunk.

## Unspecified behavior, recorded

- claude-read: Turning a phone upright while in full screen entered from the 320x180 box ends full screen and shows the 192x108 phone box.
  - F2 × I4 = 8, claude-read: A viewer who goes full screen from the box in landscape and turns the phone upright finds the video shrunk to the corner box instead of still full screen.
  - F1 × I4 = 4, claude-verify: A user who enters full screen from the 320x180 box on a phone turned to landscape and then turns the phone upright loses full screen and sees the 192x108 box, which contradicts I10 and spec §7; it needs that rare sequence.
- claude-read: While the phone box is shown, MediaControlsContainer's hooks (state polling, gesture state, the jump subscription, publishJumpAvailable) stay live, because the early return comes after every hook; only the drawing is skipped.
  - F8 × I1 = 8, claude-read: Whenever the phone box is up the controls' timers and subscriptions keep running with nothing drawn; the user sees nothing beyond a small battery cost.
  - F6 × I1 = 6, claude-verify: Each time the phone box is shown, the hidden controls' polling and subscriptions keep running. The user sees no difference, and the only cost is a little extra work.
- claude-read: The phone box's progress line is driven by a per-frame requestAnimationFrame loop rather than only by the media clock.
  - F8 × I1 = 8, claude-read: Whenever the phone box is shown and not hidden by the sheet, a per-frame style write runs; the user sees a smooth line.
  - F6 × I1 = 6, claude-verify: Each time the phone box plays, a requestAnimationFrame loop redraws the progress line every frame. The user sees a smoother line, and the cost is a small amount of CPU and battery.
- claude-read: The phone box sits at z-index 15, so any fixed or sticky surface at z-20 or above paints over it, not only the surfaces named in step 8.
  - F3 × I2 = 6, claude-read: A toast or another raised surface near the bottom right covers part of the box for a moment while it keeps playing.
  - F2 × I2 = 4, claude-verify: A fixed or sticky surface at z-20 or above that reaches the bottom-right corner of the viewport is drawn over the phone box and covers it. The box is still there once the surface closes.
- claude-read: Whether the box is the phone box depends only on width, so a desktop window narrower than 768px with a mouse gets the tap-only 192x108 box with no player keys.
  - F2 × I3 = 6, claude-read: Narrowing a desktop window turns the keyboard-usable 320x180 box into the tap-only phone box; widening restores it.
  - F2 × I3 = 6, claude-verify: A desktop window narrowed below 768px shows the tap-only 192x108 box. The player's keys do nothing there and there is no hover Restore, but a click restores the player, so the workaround is easy.
- claude-read: rememberableRoute treats any route without a `file=` parameter as a non-player page and remembers it as the swipe destination.
  - F1 × I2 = 2, claude-read: Only a player page under another URL shape would be remembered wrongly; the user would land there with the box over it.
  - F1 × I1 = 1, claude-verify: Player pages are always routes with file=, so a route without file= really is a non-player page. Remembering it as the swipe destination gives the expected result in ordinary use.

## Findings

A: 1
B: 0
C: 0

### claude-read:F1 — bucket A, MEDIUM, open

Claim: Since fix f635d57, turning a phone from landscape (viewport 768px or wider, so the 320x180 box) to portrait while the viewer is in pseudo or native full screen entered from the box ends that full screen, because the box becoming the phone box now calls leaveAllFullscreen and resets VideoPlayer's pseudoFullscreen.
Impact: Common phones are at least 768px wide in landscape (844x390, 851x393). On one of them, a viewer who enters full screen from the 320x180 box and then turns the phone upright is dropped out of full screen into the 192x108 box. I10 says turning the viewport leaves a full screen the viewer entered as it was, in the box of either size.
Evidence: PlayerLayer.tsx:197 sets `phoneBox = mobile && state === "detached"`, where mobile is `window.innerWidth < 768` (hooks/useIsMobile.ts:12). PlayerLayer.tsx:422-424 runs `if (state === "detached" || phoneBox) leaveAllFullscreen()` with phoneBox among its deps, so it fires when the width crosses 768px while detached. leaveAllFullscreen (useFullscreen.ts:39-54) exits every instance and also calls document.exitFullscreen. VideoPlayer.tsx:168-172 resets pseudoFullscreen when inPhoneBox turns true. The new e2e mini-player-resize-fullscreen-phone.spec.ts asserts exactly this exit when the viewport goes from 844x390 to 390x844 (a landscape-to-portrait turn), and labels it I7.
Repro: not_reproduced. By reading, on a coarse pointer at 844x390: box a playing video (320x180), tap it, press Full screen (pseudo when requestFullscreen is refused, native on Android), then resize to 390x844. The added spec shows playerFullscreen is removed and the frame is no longer fixed.
Introduced: introduced
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> While the 320x180 box's player is in full screen, keep phoneBox false (keep its controls) and switch to the phone box only once full screen ends; or amend I10 to exclude this transition.

</details>

## Not verified

- claude-read: Ran no tests and no browser; everything above is by reading.
- claude-read: Did not read useFrameTransition, so whether exit() on the unmounting LitloftVideoControls leaves transform or animation styles on the frame is unknown.
- claude-read: Did not confirm that history.back() from that exit() leaves the history stack clean after the resize.
- claude-read: Did not read the full YouTubeEmbed.tsx, so other Litloft-drawn surfaces outside MediaControls in the embed frame (end-screen cover, unmute prompts) were not checked for the phone box.
- claude-read: Read PlayerLayerContext.ts and the unchanged parts of the test files only through the diff this round.
- claude-verify: I did not run the e2e or unit tests; I could only read code.
- claude-verify: I did not check how a real device behaves in native full screen during rotation, or whether innerWidth updates the same way there.
- claude-verify: I did not review the parts of PlayerLayer.tsx after line 449 or MediaControlsContainer.tsx in detail.

TOTAL: 1 findings
