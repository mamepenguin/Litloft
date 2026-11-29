# Triage: r3

## Trajectory

This run:
- claude-read: Only 21f8b8e's diff was shown. It adds an overlay marker (a conditional aria-modal and dialog role) to one more surface, the narrow full-screen tree pane. An earlier round did the same kind of thing: per r1 F2, aria-modal was added to seven dialogs and to the search panel so that they would hide the native box. So the same kind of prediction, 'this surface is an overlay', is being added one surface at a time, and the overlay detection is being patched instead of fixed as a design. Each addition is small and correct, but the closed list of markers keeps growing. This round removes nothing. The diffs of 0ca66978, 998e57bf and 69f50276 were not in the record, so I cannot say whether they follow the same pattern.

Earlier runs:
- r2 / claude-read: One fix round is visible: bae9452. It adds one new computation, a render-time probe of env(safe-area-inset-bottom), subtracted from the selection bar's height in the selection-bar branch of the box's bottom. No earlier round added a branch, state or prediction of the same kind (r1 was the first review), and this one removes nothing. It fixes the double-counted inset at its source and leaves the notice and drawer offsets alone, so for now the design is not being patched in a loop. The diffs of ff5424f and 6e1f8ad were not in the record, so I cannot judge them.

C findings so far: 0

## Verdict

Verdict: PASS

Reasons:
- none

## Read coverage

Product files:
- frontend/e2e-components/fixtures/miniPlayerBox.tsx — partial: Changed hunks only, from the diff in the brief.
- frontend/e2e-components/mini-player-shell-desktop.spec.ts — full: New file, read in full in the diff.
- frontend/e2e-components/mini-player-shell.measure.ts — full: New file, read in full in the diff.
- frontend/e2e-components/projects.ts — full: The one-line hunk in its list.
- frontend/e2e-components/spec-viewport.spec.ts — full: The one-line hunk in its list.
- frontend/src/components/AppShell.tsx — full: Every changed hunk (import and enabled prop) from the diff.
- frontend/src/components/BatchRenameDialog.tsx — full: The single aria-modal hunk.
- frontend/src/components/CollectionDetail.tsx — full: The single aria-modal hunk.
- frontend/src/components/CollectionPicker.tsx — full: The single aria-modal hunk.
- frontend/src/components/FolderContextMenu.tsx — full: Every changed hunk.
- frontend/src/components/GlobalSearch.tsx — full: The single aria-modal hunk.
- frontend/src/components/MoveDialog.tsx — full: The single aria-modal hunk.
- frontend/src/components/NameInputDialog.tsx — full: The single aria-modal hunk.
- frontend/src/components/SmartFolderSaveButton.tsx — full: Every changed hunk.
- frontend/src/components/SmartFolderSaveDialog.tsx — full: The single aria-modal hunk.
- frontend/src/components/ToastProvider.tsx — full: Every changed hunk, including ToastViewport.
- frontend/src/components/folder/TwoPaneLayout.tsx — partial: Lines 100-299 from the tree, which hold both changed hunks and the width and visibility logic they depend on, plus useTreeBeside.ts.
- frontend/src/components/player/ShellMediaHost.tsx — full: New file, read in full in the diff; lines 95-134 re-read from the tree.
- frontend/src/components/player/ShellVideoPlayer.tsx — full: Every changed hunk with its enclosing component, from the diff.
- frontend/src/components/player/layer/PlayerLayer.tsx — partial: Changed hunks from the diff only.
- frontend/src/components/player/layer/PlayerLayerContext.ts — partial: The changed hunks in canMinimize and canBox only.
- frontend/src/components/player/layer/PlayerSlot.tsx — partial: Changed hunks only.
- frontend/src/components/sidebar/SidebarCollectionsSection.tsx — full: Every changed hunk.
- frontend/src/lib/bottomChrome.ts — partial: Changed hunks from the diff only.
- frontend/src/lib/nativeBridge.ts — full: Every changed hunk.
- frontend/src/lib/nativeMedia.ts — partial: The diff hunks only (setBox, getLoadId).
- frontend/src/lib/safeArea.ts — full: The added function, with the existing one it mirrors.
- ios/Litloft.xcodeproj/project.pbxproj — full: The knownRegions hunk.
- ios/Litloft/Bridge/ShellBridge.swift — full: Every changed hunk with its enclosing function.
- ios/Litloft/Bridge/ShellMessage.swift — full: Every changed hunk.
- ios/Litloft/Localizable.xcstrings — full: New file, read in full.
- ios/Litloft/Media/MediaPlayer.swift — full: Every changed hunk with its enclosing function.
- ios/Litloft/Media/MiniPlayerBoxView.swift — full: New file, read in full.
- ios/Litloft/Media/SurfacePlacement.swift — full: The added function.
- ios/Litloft/Media/VideoSurface.swift — partial: Changed hunks from the diff only; watchLifecycle and the PiP code were not re-read.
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
- frontend/src/components/player/layer/__tests__/OverlayHidesBox.test.tsx — full: New file, read in full, including the two tree-pane cases added by 21f8b8e.
- frontend/src/components/player/layer/__tests__/PlayerLayer.shell.test.tsx — full: New file, read in full.
- frontend/src/components/player/layer/__tests__/PlayerLayer.shellHost.test.tsx — full: New file, read in full.
- frontend/src/components/player/layer/__tests__/PlayerSession.shell.test.ts — full: New file, read in full.
- frontend/src/components/player/layer/__tests__/PlayerSession.test.ts — partial: The one-line mock hunk only.
- frontend/src/lib/__tests__/fixtures/shell-contract.json — partial: Changed hunks only.
- frontend/src/lib/__tests__/shellContract.miniPlayer.test.ts — full: New file, read in full.

## Unspecified behavior, recorded

- claude-read: Below md, the folder tree pane or the queue pane opened full screen is now an aria-modal dialog. In the browser too, the find shortcut, the focus-mode shortcut and the mini player's `i` key yield while it is open, including on a file page with the queue pane over it.
  - F2 × I2 = 4, claude-read: On a phone or a narrow window with the queue pane open over a playing video's page, pressing `i` or the find shortcut does nothing until the pane is closed.
  - F3 × I2 = 6, claude-verify: Below md, opening the folder tree or queue pane full screen marks it aria-modal (frontend/src/components/folder/TwoPaneLayout.tsx:250), so the find, focus-mode and mini-player `i` shortcuts do nothing while it is open; this is consistent with the other modal sheets and is cleared by closing the pane.
- claude-read: The native box hides whenever any element with role="menu" exists anywhere in the document, including menus drawn far from the box.
  - F5 × I2 = 10, claude-read: Opening a sort or overflow menu at the top of the screen makes the box at the bottom right vanish until the menu closes. Playback continues.
  - F4 × I2 = 8, claude-verify: overlayIsOpen (frontend/src/components/player/ShellMediaHost.tsx:104-106) returns true for any role="menu" in the document, so opening any context or header menu, even one far from the box, briefly hides the native box while playback continues; it comes back when the menu closes.
- claude-read: While a shell video session exists, a whole-document MutationObserver runs querySelectorAll('[role]') on every DOM mutation, attached or detached.
  - F5 × I1 = 5, claude-read: On large file grids with frequent DOM updates this adds work on every mutation. The user is unlikely to notice it.
  - F10 × I1 = 10, claude-verify: useOverlayOpen observes document.documentElement with subtree and childList (ShellMediaHost.tsx:115-130), so every DOM change during a shell video session runs a querySelectorAll('[role]') scan; the cost is small and batched per microtask, and the user does not see it in normal use.
- claude-read: An inline picture that is not drawn now has its PlayerLayerView removed from the view tree rather than hidden, which can affect Picture-in-Picture started from the settings sheet while the page reports no geometry.
  - F1 × I3 = 3, claude-read: Picture-in-Picture started in the app while the frame is unreported may fail to start, and the user has to scroll back and retry.
  - F1 × I3 = 3, claude-verify: When the inline picture has no frame to draw, hidePicture (ios/Litloft/Media/VideoSurface.swift:167-171) removes the AVPlayerLayer view from the window, so Picture-in-Picture started from that same layer (VideoSurface.swift:424) is likely to fail to start in that rare state; the user sees PiP not opening and can scroll the player back into view to retry.

## Findings

A: 0
B: 0
C: 0


## Not verified

- claude-read: The diffs of fix commits 0ca66978, 998e57bf and 69f50276 are not in the record; only 21f8b8e's diff was shown, so the other fixes were not judged on their own.
- claude-read: Nothing was run: no unit tests, e2e, build or simulator.
- claude-read: How VoiceOver behaves with the new dialog role on the tree pane.
- claude-read: The full PlayerLayer.tsx, PlayerLayerContext.ts, PlayerSlot.tsx and nativeMedia.ts beyond their diff hunks.
- claude-read: Whether every other full-screen narrow surface (for example addon panels) carries an overlay marker.
- claude-verify: Did not run any tests or the iOS Simulator; PiP behavior with a removed AVPlayerLayer was inferred from code, not observed.
- claude-verify: Did not confirm the files read match commit 69f50276e5682baa2c7d4916f577796089e7d107 exactly (read the working tree).
- claude-verify: Did not do a full independent pass over every touch point for new defects.

TOTAL: 0 findings
