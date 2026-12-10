# Triage: r2

## Trajectory

This run:
- claude-read: One fix round is visible: bae9452. It adds one new computation, a render-time probe of env(safe-area-inset-bottom), subtracted from the selection bar's height in the selection-bar branch of the box's bottom. No earlier round added a branch, state or prediction of the same kind (r1 was the first review), and this one removes nothing. It fixes the double-counted inset at its source and leaves the notice and drawer offsets alone, so for now the design is not being patched in a loop. The diffs of ff5424f and 6e1f8ad were not in the record, so I cannot judge them.

Earlier runs:
- none

C findings so far: 0

## Verdict

Verdict: PASS

Reasons:
- none

## Read coverage

Product files:
- frontend/e2e-components/fixtures/miniPlayerBox.tsx — partial: Changed hunks only, from the diff.
- frontend/e2e-components/mini-player-shell-desktop.spec.ts — full: New file, read in full in the diff.
- frontend/e2e-components/mini-player-shell.measure.ts — full: New file, read in full in the diff.
- frontend/e2e-components/projects.ts — full: The one-line hunk in its list.
- frontend/e2e-components/spec-viewport.spec.ts — full: The one-line hunk in its list.
- frontend/src/components/AppShell.tsx — partial: The diff hunks, plus lines 240-339 (the observers).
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
- frontend/src/components/player/ShellMediaHost.tsx — full: Whole file read from the tree.
- frontend/src/components/player/ShellVideoPlayer.tsx — full: Every changed hunk with its enclosing component, from the diff.
- frontend/src/components/player/layer/PlayerLayer.tsx — partial: Lines 170-369 and 540-769, plus the diff hunks.
- frontend/src/components/player/layer/PlayerLayerContext.ts — partial: The changed hunks in canMinimize and canBox only.
- frontend/src/components/player/layer/PlayerSlot.tsx — partial: Changed hunks only.
- frontend/src/components/sidebar/SidebarCollectionsSection.tsx — full: Every changed hunk.
- frontend/src/lib/bottomChrome.ts — full: Whole file read.
- frontend/src/lib/nativeBridge.ts — full: Every changed hunk.
- frontend/src/lib/nativeMedia.ts — partial: The diff hunks only (setBox, getLoadId).
- frontend/src/lib/safeArea.ts — full: Whole file read.
- ios/Litloft.xcodeproj/project.pbxproj — full: The knownRegions hunk.
- ios/Litloft/Bridge/ShellBridge.swift — full: Every changed hunk with its enclosing function.
- ios/Litloft/Bridge/ShellMessage.swift — full: Every changed hunk.
- ios/Litloft/Localizable.xcstrings — full: New file, read in full.
- ios/Litloft/Media/MediaPlayer.swift — full: Every changed hunk with its enclosing function.
- ios/Litloft/Media/MiniPlayerBoxView.swift — full: New file, read in full.
- ios/Litloft/Media/SurfacePlacement.swift — full: The added function.
- ios/Litloft/Media/VideoSurface.swift — full: Whole file read from the tree.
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
- frontend/src/components/player/layer/__tests__/PlayerLayer.shell.test.tsx — full: New file, read in full, including the safe-area case added by bae9452.
- frontend/src/components/player/layer/__tests__/PlayerLayer.shellHost.test.tsx — full: New file, read in full.
- frontend/src/components/player/layer/__tests__/PlayerSession.shell.test.ts — full: New file, read in full.
- frontend/src/components/player/layer/__tests__/PlayerSession.test.ts — partial: The one-line mock hunk only.
- frontend/src/lib/__tests__/fixtures/shell-contract.json — partial: Changed hunks only.
- frontend/src/lib/__tests__/shellContract.miniPlayer.test.ts — full: New file, read in full.

## Unspecified behavior, recorded

- claude-read: The native box hides whenever any element with role="menu" exists anywhere in the document, including menus drawn far from the box.
  - F4 × I2 = 8, claude-read: Opening a sort or overflow menu at the top of the screen makes the box at the bottom right disappear until the menu closes.
  - F5 × I2 = 10, claude-verify: overlayIsOpen in frontend/src/components/player/ShellMediaHost.tsx:104-106 returns true whenever any element with role="menu" is in the document, so opening any toolbar, sort or overflow menu while the native box is shown hides the box until the menu closes; playback continues and the box comes back on its own.
- claude-read: Adding aria-modal="true" to seven dialogs and to the global search panel also makes the find shortcut, the focus-mode shortcut and the browser mini player's `i` key yield while those surfaces are open, in the browser as well as the app.
  - F2 × I1 = 2, claude-read: Pressing `i` or the find shortcut while a Move, Rename or search panel is open does nothing in Litloft, which is what a user would expect.
  - F3 × I2 = 6, claude-verify: When a dialog or the global search panel that now has aria-modal="true" is open, the find shortcut, the focus-mode shortcut and the mini player's `i` key do nothing (frontend/src/lib/findShortcut.ts:12, PlayerLayer.tsx:191), which matches what a modal is expected to do and is barely noticeable.
- claude-read: An inline picture that is not drawn now has its PlayerLayerView removed from the view tree rather than only hidden, which also affects Picture-in-Picture started from the settings sheet when the page reports no geometry.
  - F1 × I3 = 3, claude-read: Picture-in-Picture started in the app while the video frame is scrolled out or unreported may fail to start or may end, and the user has to scroll back and try again.
  - F1 × I3 = 3, claude-verify: hidePicture in ios/Litloft/Media/VideoSurface.swift:167-171 now removes the inline PlayerLayerView from the view tree when the picture is not drawn, so starting Picture-in-Picture from the settings sheet while the page reports no geometry could fail to start or show a stale picture; this is a rare path and the user can retry from the page.

## Findings

A: 0
B: 0
C: 0


## Not verified

- claude-read: The diffs of the fix commits ff5424f and 6e1f8ad, which the record does not show. Only bae9452's diff was available.
- claude-read: Whether WKWebView's env(safe-area-inset-bottom) equals webView.safeAreaInsets.bottom in this app.
- claude-read: Whether the selection bar and the inspector peek strip can be shown at the same time.
- claude-read: Nothing was run: no unit tests, e2e, build or simulator.
- claude-read: PlayerSlot.tsx, PlayerLayerContext.ts and nativeMedia.ts beyond their diff hunks.
- claude-verify: Whether Picture-in-Picture from the settings sheet still starts after hidePicture removes the inline view (ios/Litloft/Media/PictureInPicture.swift not read).
- claude-verify: Behavior on a real device or the simulator; nothing was run.
- claude-verify: Which seven dialogs got aria-modal in this commit, and how each shortcut handler reacts to them beyond findShortcut.ts and PlayerLayer.tsx.

TOTAL: 0 findings
