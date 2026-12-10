# Triage: r8

## Trajectory

This run:
- claude-read: The last round removed what the round before it had added, and added a new state in their place. f635d57 (r7's fix) had added a layout effect in VideoPlayer that reset pseudoFullscreen on inPhoneBox, and a `|| phoneBox` branch plus dependency on PlayerLayer's leaveAllFullscreen effect. f0aa08a deletes both and instead adds a new state, playerFullscreen, to PlayerLayer. It is fed by four listeners: fullscreenchange, resize and two MutationObservers. It also adds a third predicate to the phone-box condition (`&& !playerFullscreen`). b47fc5a and 6c9f8ec only record reviews. So no branch is stacked on the previous round's branch, but the design is still being patched around the same seam: the phone-box condition, which unmounts the player's controls. Full screen is now tracked in four places (useFullscreen's phase and nativeActive, VideoPlayer's pseudoFullscreen, follow()'s isFullscreenNow, PlayerLayer's playerFullscreen). The double gate on Litloft's controls from a333cbe (VideoPlayer and MediaControlsContainer) also remains.

Earlier runs:
- r7 / claude-read: Yes, the design is being patched. Each fix round adds another branch keyed on the same phone-box condition and removes none. a333cbe adds an `if (inPhoneBox) return null` gate in MediaControlsContainer, on top of the `!inPhoneBox` gate VideoPlayer already had for LitloftVideoControls and the browser controls, so native video is now gated twice. f635d57 then patches a consequence of the earlier unmount gate in two places at once: a new layout effect in VideoPlayer resets pseudoFullscreen on inPhoneBox, and PlayerLayer's leaveAllFullscreen effect gains a `|| phoneBox` branch and dependency. That second fix in turn breaks I10 (finding F1). The phone-box condition now drives behavior in VideoPlayer (three places), MediaControlsContainer, PlayerLayer and playerKeyGate.

C findings so far: 0

## Verdict

Verdict: PASS

Reasons:
- none

## Read coverage

Product files:
- frontend/e2e-components/fixtures/app.tsx — partial: Only the two diff hunks: the imports and the ARRANGEMENTS spread.
- frontend/e2e-components/fixtures/miniPlayerBox.tsx — partial: Only the diff hunks: UploadProgress, useUpload, __startUpload, UploadStarter and Shell.
- frontend/e2e-components/fixtures/miniPlayerControlsBox.tsx — full: New file, read whole in the diff.
- frontend/e2e-components/fixtures/miniPlayerMenuLayer.tsx — full: New file, read whole in the diff.
- frontend/e2e-components/mini-player-box-desktop.spec.ts — partial: Only the single diff hunk, the 767/768px case.
- frontend/e2e-components/mini-player-box-phone.spec.ts — full: New file, read whole in the diff.
- frontend/e2e-components/mini-player-controls-box-phone.spec.ts — full: New file, read whole in the diff.
- frontend/e2e-components/mini-player-menu-layer-phone.spec.ts — full: New file, read whole in the diff.
- frontend/e2e-components/mini-player-phone.measure.ts — full: New file, read whole in the diff.
- frontend/e2e-components/mini-player-resize-fullscreen-phone.spec.ts — full: New file, read whole in the branch diff and in the f0aa08a fix diff.
- frontend/e2e-components/mini-player-swipe-phone.spec.ts — full: New file, read whole in the diff.
- frontend/e2e-components/spec-viewport.spec.ts — partial: Only the AT_THE_PHONE_WIDTH hunk.
- frontend/e2e-components/stubs/next-navigation.ts — partial: Only the diff hunks: the global declaration and useRouter.
- frontend/src/components/AppShell.tsx — partial: Only the diff hunks: the imports, the minimizeHref memory and the PlayerLayerProvider props.
- frontend/src/components/VideoPlayer.tsx — partial: Lines 76-305 from disk (LitloftVideoControls and BrowserVideoPlayer, covering every changed hunk), plus the import hunk in the diff.
- frontend/src/components/epub/EpubPreview.tsx — partial: The changed useFullscreen hunk in the diff, plus a Grep of its pseudo full screen classes (lines 266-406).
- frontend/src/components/player/MediaControls/MediaControlsContainer.tsx — partial: Only the diff hunks: the import, the inPhoneBox hook and the early return.
- frontend/src/components/player/ShellVideoPlayer.tsx — partial: The changed hunk in Controls, plus a Grep for pseudoFullscreen.
- frontend/src/components/player/hooks/useFullscreen.ts — partial: Lines 30-280 and 440-499 from disk, plus every diff hunk.
- frontend/src/components/player/layer/MiniPlayerBoxContext.tsx — full: Small file that the diff shows in full.
- frontend/src/components/player/layer/PlayerLayer.tsx — partial: Lines 60-479 from disk, plus every diff hunk: the box buttons, the tap layer, the progress loop and the provider props.
- frontend/src/components/player/layer/PlayerLayerContext.ts — partial: Only the diff hunks: rememberableRoute, driveFolderHref, minimize, canMinimize, takeMinimizeMark and canBox.
- frontend/src/components/player/layer/index.ts — full: The whole file is shown in the diff.
- frontend/src/lib/bottomChrome.ts — partial: Only the diff hunks.
- frontend/src/lib/playerKeyGate.ts — partial: Only the diff hunks: the phoneBox flag, setPhoneMiniPlayerBox and playerKeysHeld.

Test files:
- frontend/src/__tests__/uploadDrawerPlacement.test.tsx — partial: Only the diff hunks.
- frontend/src/components/__tests__/VideoPlayer.test.tsx — partial: The new I10 case, read in the diff.
- frontend/src/components/player/hooks/__tests__/useFullscreen.test.tsx — partial: Only the diff hunks.
- frontend/src/components/player/hooks/__tests__/useFullscreenImmersive.test.tsx — partial: Only the diff hunks.
- frontend/src/components/player/layer/__tests__/MiniPlayerMinimize.test.ts — full: New file, read whole in the diff.
- frontend/src/components/player/layer/__tests__/PlayerSession.test.ts — partial: Only the single diff hunk.

## Unspecified behavior, recorded

- claude-read: Whether the box is the phone box now depends on any full screen in the document, not only the session's player: isFullscreenNow (PlayerLayer.tsx:71-76) is true for any document.fullscreenElement or any useFullscreen instance's data-player-fullscreen. So an EPUB entering pseudo or native full screen while a phone box is shown turns that box into the 320x180 z-40 box with Litloft's controls remounted, until the EPUB leaves full screen.
  - F1 × I1 = 1, claude-read: Reading an EPUB in full screen with a video boxed at a phone width swaps the box's size and controls under the EPUB's z-50 pinned frame, where the viewer does not see it; the phone box is back when the EPUB leaves full screen.
  - F1 × I3 = 3, claude-verify: isFullscreenNow (PlayerLayer.tsx:71-76) returns true for any document.fullscreenElement or data-player-fullscreen on <html>. So if a viewer such as the EPUB preview enters full screen while a phone box plays on that page, phoneBox (line 195) becomes false. The box then turns into the 320x180 box at z-40 with Litloft's controls until that full screen ends. This needs an unusual mix of a boxed video and a full screen reader on the same page.
- claude-read: When full screen held from the 320x180 box ends at a phone width, or when a page is left from full screen at a phone width, the frame is carried back to, and drawn at, the 320x180 box for the length of the closing transition (the phase 'closing' keeps data-player-fullscreen set). Only then does it snap to the 192x108 phone box at z-15.
  - F1 × I1 = 1, claude-read: After a viewer leaves full screen on a phone, the shrink animation lands in a 320x180 box that then jumps to 192x108, a brief visual pop.
  - F3 × I1 = 3, claude-verify: Leaving full screen at phone width keeps the full screen mark set through the closing transition. For those few frames the frame is drawn at the 320x180 size, then it snaps to the 192x108 phone box. The user sees only a brief size jump.
- claude-read: Turning upright while in full screen entered from the 320x180 box keeps the full screen, and the box stays 320x180 below 768px until it ends, so I7's 192x108 below 768px is deferred in that case.
  - F1 × I1 = 1, claude-read: This is the intended answer to r7 F1, but I7's wording does not mention it, so a person may want I7 to say so.
  - F1 × I2 = 2, claude-verify: phoneBox is gated on !playerFullscreen (PlayerLayer.tsx:195). If the user turns the phone upright while still in full screen entered from the 320x180 box, it stays 320x180 below 768px until full screen ends. That only happens after resizing across 768px into full screen, which is rare on a phone.
- claude-read: The phone box's progress line is driven by a per-frame requestAnimationFrame loop (PlayerLayer.tsx:474+) and not only by the media clock.
  - F8 × I1 = 8, claude-read: Whenever the phone box is shown, a style write runs every frame. The user sees a smooth line, at a small battery cost.
  - F8 × I1 = 8, claude-verify: While the phone box is shown and not hidden by the sheet, PlayerLayer.tsx:474-496 runs a requestAnimationFrame loop that writes one style per frame, even while paused. The user sees a smooth line, and the only cost is a little extra CPU and battery during each phone box session.
- claude-read: The phone box sits at z-index 15, so any fixed or sticky surface at z-20 or above paints over it, not only the surfaces named in step 8.
  - F3 × I2 = 6, claude-read: A toast or another raised surface near the bottom right briefly covers part of the box while it keeps playing.
  - F3 × I2 = 6, claude-verify: The phone box is set to z-index 15 (PlayerLayer.tsx:336), so every fixed or sticky surface at z-20 or above paints over it. This includes the sticky phone toolbar and toasts, as well as the named menus, so the box can be partly covered when such a surface overlaps the bottom-right corner.
- claude-read: Whether the box is the phone box depends only on width (useIsMobile), so a desktop window narrower than 768px with a mouse gets the tap-only 192x108 box, where the player keys act nowhere.
  - F2 × I3 = 6, claude-read: Narrowing a desktop window turns the keyboard-usable 320x180 box into the tap-only box. A click still restores, and widening the window brings the 320x180 box back.
  - F1 × I3 = 3, claude-verify: phoneBox depends only on useIsMobile width (PlayerLayer.tsx:189,195). A desktop window narrowed below 768px therefore gets the 192x108 tap-only box, where the player's keys do nothing. The user loses the keyboard control the 320x180 box gives, and can get it back by widening the window.

## Findings

A: 0
B: 0
C: 0


## Not verified

- claude-read: I ran no tests and no browser. Everything here comes from reading the code.
- claude-read: I did not check on a real iPhone what happens to a browser-controls video in iOS native video full screen when the turn flips the box to the phone box and controls are set to false.
- claude-read: I did not read useFrameTransition, so I did not confirm the exact frames during which the closing transition draws the 320x180 box at a phone width.
- claude-read: I did not read the full YouTubeEmbed.tsx, so I did not check whether its own useFullscreen marks behave the same as the hook's in the phone box.
- claude-read: I read PlayerLayerContext.ts, AppShell.tsx, bottomChrome.ts, playerKeyGate.ts and the fixtures only through the diff this round.
- claude-verify: I did not run any unit or e2e test.
- claude-verify: I did not check the EPUB preview's use of useFullscreen and whether it sets data-player-fullscreen on <html>.
- claude-verify: I did not inspect the useIsMobile implementation for pointer conditions.
- claude-verify: I did not check which other surfaces in the app use z-index 20 or above near the bottom-right corner.

TOTAL: 0 findings
