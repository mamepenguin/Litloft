# Triage: r1

## Trajectory

This run:
- none

Earlier runs:
- none

C findings so far: 0

## Verdict

Verdict: FAIL

Reasons:
- open finding claude-read:F1 is bucket A or BLOCKER

## Read coverage

Product files:
- frontend/e2e-components/fixtures/miniPlayerBox.tsx — partial: Changed hunks only, from the diff.
- frontend/e2e-components/mini-player-shell-desktop.spec.ts — full: New file, read in full in the diff.
- frontend/e2e-components/mini-player-shell.measure.ts — full: New file, read in full in the diff.
- frontend/e2e-components/projects.ts — full: The one-line hunk and its list.
- frontend/e2e-components/spec-viewport.spec.ts — full: The one-line hunk and its list.
- frontend/src/components/AppShell.tsx — full: Every changed hunk (import and enabled prop).
- frontend/src/components/BatchRenameDialog.tsx — full: The single aria-modal hunk.
- frontend/src/components/CollectionDetail.tsx — full: The single aria-modal hunk.
- frontend/src/components/CollectionPicker.tsx — full: The single aria-modal hunk.
- frontend/src/components/FolderContextMenu.tsx — full: Every changed hunk.
- frontend/src/components/GlobalSearch.tsx — full: The single aria-modal hunk.
- frontend/src/components/MoveDialog.tsx — full: The single aria-modal hunk.
- frontend/src/components/NameInputDialog.tsx — full: The single aria-modal hunk.
- frontend/src/components/SmartFolderSaveButton.tsx — full: Every changed hunk.
- frontend/src/components/SmartFolderSaveDialog.tsx — full: The single aria-modal hunk.
- frontend/src/components/ToastProvider.tsx — full: Every changed hunk, including the ToastViewport function.
- frontend/src/components/player/ShellMediaHost.tsx — full: New file, read in full.
- frontend/src/components/player/ShellVideoPlayer.tsx — full: Every changed hunk with its enclosing component.
- frontend/src/components/player/layer/PlayerLayer.tsx — partial: Changed hunks plus lines 175-214. The whole PlayerLayerFrame function was not read.
- frontend/src/components/player/layer/PlayerLayerContext.ts — partial: The changed hunks in canMinimize/canBox only.
- frontend/src/components/player/layer/PlayerSlot.tsx — partial: Changed hunks only.
- frontend/src/components/sidebar/SidebarCollectionsSection.tsx — full: Every changed hunk.
- frontend/src/lib/bottomChrome.ts — full: Whole file read.
- frontend/src/lib/nativeBridge.ts — full: Every changed hunk.
- frontend/src/lib/nativeMedia.ts — partial: Lines 95-194 plus the diff.
- ios/Litloft.xcodeproj/project.pbxproj — full: The knownRegions hunk.
- ios/Litloft/Bridge/ShellBridge.swift — full: Every changed hunk with its enclosing function.
- ios/Litloft/Bridge/ShellMessage.swift — full: Every changed hunk.
- ios/Litloft/Localizable.xcstrings — full: New file, read in full.
- ios/Litloft/Media/MediaPlayer.swift — full: Every changed hunk with its enclosing function.
- ios/Litloft/Media/MiniPlayerBoxView.swift — full: New file, read in full.
- ios/Litloft/Media/SurfacePlacement.swift — full: The added function.
- ios/Litloft/Media/VideoSurface.swift — partial: Changed hunks from the diff. watchLifecycle and the PiP code were not read.
- ios/Litloft/Web/WebView.swift — full: The changed hunk.
- ios/LitloftTests/ContractTests.swift — full: The changed hunks.
- ios/LitloftTests/MiniPlayerBoxBridgeTests.swift — full: New file, read in full.
- ios/LitloftTests/MiniPlayerBoxTests.swift — full: New file, read in full.
- ios/LitloftTests/MiniPlayerShellContractTests.swift — full: New file, read in full.
- ios/LitloftTests/VideoSurfaceBoxVisibilityTests.swift — full: New file, read in full.

Test files:
- frontend/src/components/__tests__/AppShell.shellLayer.test.tsx — full: New file, read in full.
- frontend/src/components/player/__tests__/ShellVideoPlayer.hostView.test.tsx — full: New file, read in full.
- frontend/src/components/player/__tests__/peakJump.shell.test.tsx — partial: The changed mock hunk only.
- frontend/src/components/player/layer/__tests__/MiniPlayerMinimize.test.ts — partial: The one-line mock hunk only.
- frontend/src/components/player/layer/__tests__/OverlayHidesBox.test.tsx — full: New file, read in full.
- frontend/src/components/player/layer/__tests__/PlayerLayer.shell.test.tsx — full: New file, read in full.
- frontend/src/components/player/layer/__tests__/PlayerLayer.shellHost.test.tsx — full: New file, read in full.
- frontend/src/components/player/layer/__tests__/PlayerSession.shell.test.ts — full: New file, read in full.
- frontend/src/components/player/layer/__tests__/PlayerSession.test.ts — partial: The one-line mock hunk only.
- frontend/src/lib/__tests__/fixtures/shell-contract.json — partial: Changed hunks only.
- frontend/src/lib/__tests__/shellContract.miniPlayer.test.ts — full: New file, read in full.

## Needs a human

### rejected_high_consequence (claude-read:F6)

Question: A real tap on the box body may not fire MiniPlayerBoxView's touchUpInside, because the full-size PlayerLayerView is inserted as an interactive subview and takes the hit test. No test performs a real hit-tested tap.
Impact: If UIKit does not pass the forwarded touch to the UIControl's tracking, tapping the box would not restore the page. That breaks I3's restore on a tap.
Evidence: VideoSurface.draw inserts `view` (a PlayerLayerView, isUserInteractionEnabled true by default) into boxView at index 0, with frame equal to boxView.bounds. MiniPlayerBoxView explicitly disables interaction only on progressTrack and progressFill. MiniPlayerBoxBridgeTests calls boxView.sendActions(for: .touchUpInside), which skips hit-testing. reachesTheBox accepts any descendant of boxView as a hit.
Recommendation: Disable user interaction on the PlayerLayerView while it is inside the box, and add a test that taps through hitTest.
Note: A real tap on the box body may not fire MiniPlayerBoxView's touchUpInside, because the full-size PlayerLayerView is inserted as an interactive subview and takes the hit test. No test performs a real hit-tested tap.

## Unspecified behavior, recorded

- claude-read: Adding aria-modal to seven dialogs and to the global search panel makes the find shortcut, the focus-mode shortcut and the mini player's `i` key yield while those surfaces are open, in the browser as well as the app.
  - F2 × I2 = 4, claude-read: Pressing Cmd/Ctrl+F or `i` while a Move or Rename dialog or the search panel is open now does nothing in Litloft, where before it might have acted.
  - F3 × I1 = 3, claude-verify: When a rename, move, collection or search dialog is open, find, focus-mode and `i` keystrokes go to the dialog. That is what a user expects, and nothing visibly breaks.
- claude-read: The native box hides whenever any element with role="menu" is in the document, including menus that are not drawn over the box's position.
  - F3 × I2 = 6, claude-read: Opening a toolbar sort or filter menu at the top of the screen makes the box at the bottom right vanish until the menu closes.
  - F4 × I2 = 8, claude-verify: Opening any menu (overflow, context or header) hides the native box even when the menu sits away from it. The box reappears when the menu closes, and spec step 6 already treats every menu scrim as an overlay.
- claude-read: While a shell-video session exists, a MutationObserver over the whole document subtree runs querySelectorAll('[role]') on every DOM mutation, including while attached.
  - F5 × I2 = 10, claude-read: On large file grids with frequent DOM updates this adds work on every mutation, which could make scrolling or loading stutter on a phone.
  - F8 × I1 = 8, claude-verify: While a shell video session exists, every DOM mutation runs one querySelectorAll over [role] elements. That is a small CPU cost a user is unlikely to notice on a phone.
- claude-read: An inline picture that is not drawn now has its PlayerLayerView removed from the view tree (hidePicture) rather than hidden. The plan does not describe what this does to Picture-in-Picture opened from the settings sheet when the page reports no geometry.
  - F1 × I3 = 3, claude-read: With in-app PiP open, a page state that removes the frame could take the PiP source layer out of the window and may end PiP unexpectedly.
  - F1 × I3 = 3, claude-verify: If Picture-in-Picture is started from the settings sheet while the page reports no geometry, the player layer may be out of the window, and PiP may fail to start. The user can scroll the frame into view and try again.
- claude-verify: While the selection bar is shown, the native box itself sits one bottom safe-area inset (about 34pt on a notched iPhone) higher above the bar than the 16pt gap spec step 11 describes.
  - F2 × I2 = 4, claude-verify: Entering selection mode with a boxed video raises the box an extra inset above the bar. The decisions.md R-5 run only noted that the box moved up.
  - single-scored

## Findings

A: 2
B: 4
C: 0

### claude-read:F1 — bucket A, HIGH, open

Claim: With the selection bar shown, the native box's `bottom` already includes the bottom safe-area inset, and the app then adds the inset again, so toasts and the upload drawer land on the box.
Impact: On an iPhone with a home indicator (inset about 34pt), select files while a video is boxed. The native box is drawn about 34pt higher than the browser box (about 50pt above the bar, not 16). A toast's bottom then sits about 18pt below the box's top, so it covers the box. The upload drawer's bottom sits about 34pt inside the box. Both break I5.
Evidence: SelectionBar.tsx:165 measures the bar with getBoundingClientRect().height, and SelectionBar.tsx:522 gives the bar paddingBottom env(safe-area-inset-bottom). bottomChrome.ts:73 documents the height as 'safe area included'. ShellMediaHost.tsx sends boxBottom = 16 + chrome.selectionBarHeight. SurfacePlacement.boxFrame then subtracts webView.safeAreaInsets.bottom again. bottomNoticeOffset (bottomChrome.ts:132-134) returns selectionBarHeight + h + 32, and bottomChromeOffset (bottomChrome.ts:109-110) returns selectionBarHeight + h + 16. Neither includes the extra inset the app adds. The peek and no-chrome branches add env(safe-area-inset-bottom) to match the app, so only the selection-bar branch is off. Spec step 4 says 'the selection bar's ... height above the safe area'.
Repro: not_reproduced. Worked through by arithmetic with inset S: box top from the viewport bottom = S + selBar + 16 + h. Toast bottom = selBar + h + 32, so the gap is 16 - S, which is negative for S = 34. Drawer bottom = selBar + h + 16, so the overlap is S. The e2e case at mini-player-shell-desktop.spec.ts asserts bottom == innerHeight - barTop + 16, which includes the safe area. It runs in Chromium, where the inset is 0, so it cannot tell the two apart.
Introduced: introduced
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> Send the bar's height without the safe-area padding, or have the notice and drawer offsets add env(safe-area-inset-bottom) in the shell's selection-bar branch. Add a test that has a non-zero inset.

</details>

### claude-read:F6 — bucket A, MEDIUM, rejected

Claim: A real tap on the box body may not fire MiniPlayerBoxView's touchUpInside, because the full-size PlayerLayerView is inserted as an interactive subview and takes the hit test. No test performs a real hit-tested tap.
Impact: If UIKit does not pass the forwarded touch to the UIControl's tracking, tapping the box would not restore the page. That breaks I3's restore on a tap.
Evidence: VideoSurface.draw inserts `view` (a PlayerLayerView, isUserInteractionEnabled true by default) into boxView at index 0, with frame equal to boxView.bounds. MiniPlayerBoxView explicitly disables interaction only on progressTrack and progressFill. MiniPlayerBoxBridgeTests calls boxView.sendActions(for: .touchUpInside), which skips hit-testing. reachesTheBox accepts any descendant of boxView as a hit.
Repro: not_reproduced (no simulator access). The way to check: tap the box with idb, or set view.isUserInteractionEnabled = false while it is boxed and compare.
Introduced: unverified
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> Disable user interaction on the PlayerLayerView while it is inside the box, and add a test that taps through hitTest.

</details>

### claude-read:F2 — bucket B, LOW, open

Claim: The diff reaches seven dialog and panel components that are not in the touch-point list, adding aria-modal="true" to each.
Impact: aria-modal is also read by canTakeFindShortcut, canTakeFocusModeShortcut (findShortcut.ts:12,25) and the browser mini player's `i` gate (PlayerLayer.tsx:191). In the browser too, the find and focus-mode shortcuts and `i` now yield while these surfaces are open. The spec does not plan this.
Evidence: BatchRenameDialog.tsx, CollectionDetail.tsx, CollectionPicker.tsx, GlobalSearch.tsx (full-screen panel), MoveDialog.tsx, NameInputDialog.tsx and SmartFolderSaveDialog.tsx each gain aria-modal="true". None of them is in the spec's touch points; the overlay signal named there is DismissScrim and MobileInspectorSheet.
Repro: Read the diff hunks, then grep for '[aria-modal' consumers in frontend/src.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:F3 — bucket B, INFO, open

Claim: The new module frontend/src/components/player/ShellMediaHost.tsx is not named in the touch-point list.
Impact: Reviewers who go by the list would miss the file that holds the session's channel, controller, progress tracker, overlay detection and media.box logic.
Evidence: The spec names ShellVideoPlayer.tsx, useShellMedia.ts and nativeMediaController.ts for the split. The host is a new file at frontend/src/components/player/ShellMediaHost.tsx, and useShellMedia.ts is not changed (only AudioPlayer still uses it).
Repro: Compare the diff's file list with the touch points.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:F4 — bucket B, INFO, open

Claim: ios/Litloft/Web/WebView.swift is listed as 'read' only, but the diff edits it.
Impact: The plan understates the app-side wiring: box presses are now delivered to the page through the coordinator.
Evidence: WebView.swift adds player.onBoxPress = { bridge?.deliver(press) }.
Repro: Read the diff hunk.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:F5 — bucket B, INFO, open

Claim: The test file frontend/src/components/__tests__/AppShell.shellLayer.test.tsx is outside the planned test locations.
Impact: Minor. The plan names the lib, layer, slot and shell player tests, not AppShell's.
Evidence: A new file under frontend/src/components/__tests__/.
Repro: Compare the diff with the Tests touch point.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

## Not verified

- claude-read: Whether WKWebView's env(safe-area-inset-bottom) equals webView.safeAreaInsets.bottom in this app's configuration (assumed for F1).
- claude-read: Whether UIControl tracking fires touchUpInside for touches forwarded from an interactive PlayerLayerView subview (F6).
- claude-read: VideoSurface watchLifecycle and the PiP automatic-start code paths, which were not read in full.
- claude-read: Whether FilePreview or its parents remount VideoPlayer on a file change in a version-4 shell.
- claude-read: Nothing was run: no tests, build or simulator.
- claude-verify: The commit's actual diff (git diff not available). Whether the aria-modal attributes and the WebView.swift edit were added by this commit is inferred from the working tree and decisions.md.
- claude-verify: Runtime behavior on a simulator or device, including the real overlap size in F1.
- claude-verify: Whether useShellMedia.ts is unchanged by this commit.
- claude-verify: PiP behavior when hidePicture removes the player layer from the window.

TOTAL: 6 findings
