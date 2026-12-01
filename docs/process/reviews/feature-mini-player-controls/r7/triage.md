# Triage: r7

## Trajectory

This run:
- claude-read: Yes, the design is being patched. Each round adds a branch, a state or a prediction that the round before it also added. 1c78d21 split one state (boxShown) into two (rowsShown and keysShown), added a shell-overlay gate, and added a third key path for the seek bar: a React onKeyDown with stopPropagation, beside the seek-bar branches already in the shortcut `when` closures. eda301c removed that React handler but added a native listener on the bar, an effect with its own dependency list, to stand in for the same prediction one layer lower. It left the `when` branches in place, so two paths still decide the bar's keys (F1). 5377f11 and 9d7ece2 added fixture modes (a document root and a neighbours flag) so the tests can see the new predictions. The earlier rounds, judging from the accumulated tests, repeatedly added cases to the focus-origin heuristic: the pointerFocused WeakSet, MODIFIER_KEYS, the menu trigger that gets focus back, and the box press. Each fix narrowed one gap with a new branch instead of removing one. The only removal in this stretch is the React onKeyDown, and it was replaced, not consolidated.

Earlier runs:
- none

C findings so far: 0

## Verdict

Verdict: PASS

Reasons:
- none

## Read coverage

Product files:
- frontend/e2e-components/fixtures/app.tsx — partial: Only the diff hunks: the import, the ARRANGEMENTS spread and the document-root mount at the end of the file.
- frontend/e2e-components/fixtures/miniPlayerBox.tsx — partial: Only the diff hunks: the untitled seed, STREAMED, and the /neighbors branch in install().
- frontend/e2e-components/fixtures/miniPlayerControls.tsx — full: A new file, read whole in the diff.
- frontend/e2e-components/mini-player-box-desktop.spec.ts — partial: Only the changed hunks in the diff.
- frontend/e2e-components/mini-player-box-keys-desktop.spec.ts — partial: The changed hunks in the diff, including every new test in full; the unchanged queue tests not read.
- frontend/e2e-components/mini-player-box-phone.spec.ts — partial: Only the changed test in the diff.
- frontend/e2e-components/mini-player-chrome-desktop.spec.ts — partial: Only the changed hunks in the diff.
- frontend/e2e-components/mini-player-controls-desktop.spec.ts — full: A new file, read whole in the diff.
- frontend/e2e-components/mini-player-controls-phone.spec.ts — full: A new file, read whole in the diff.
- frontend/e2e-components/mini-player-controls.measure.ts — full: A new file, read whole in the diff.
- frontend/e2e-components/mini-player-key-desktop.spec.ts — partial: Only the changed hunks in the diff.
- frontend/e2e-components/mini-player-resize-fullscreen-phone.spec.ts — partial: The changed hunks in the diff, which cover most of its single test.
- frontend/e2e-components/mini-player-shell-desktop.spec.ts — partial: The added scrim test and its import, from the diff.
- frontend/e2e-components/projects.ts — partial: The one changed hunk.
- frontend/e2e-components/spec-viewport.spec.ts — partial: The two changed list hunks.
- frontend/src/components/FilePreview.tsx — partial: The two diff hunks that pass the title to PlayerSlot.
- frontend/src/components/ShortcutsProvider.tsx — full: Read the whole file.
- frontend/src/components/VideoPlayer.tsx — partial: Only the diff hunks: the import, the removed double-click handler, `controls`, and the LitloftVideoControls condition.
- frontend/src/components/player/MediaControls/MediaControlsContainer.tsx — partial: Only the diff hunks: the import, the inMiniBox hook, and the early return.
- frontend/src/components/player/ShellMediaHost.tsx — full: Lines 90-369 from the file, which contain every changed hunk with its enclosing function (shellOverlayIsOpen, useShellOverlayOpen, the ShellMediaHost body).
- frontend/src/components/player/layer/MiniPlayerBoxContext.tsx — partial: The removal hunk in the diff only.
- frontend/src/components/player/layer/PlayerLayer.tsx — full: Lines 150-1188 from the file, plus the import hunks in the diff. Every changed hunk with its enclosing function.
- frontend/src/components/player/layer/PlayerLayerContext.ts — partial: The three diff hunks: the registration title, the session title, and its assignment.
- frontend/src/components/player/layer/PlayerSlot.tsx — partial: The four diff hunks that add the title prop and pass it through.
- frontend/src/components/player/layer/index.ts — partial: The export hunk in the diff.
- frontend/src/lib/bottomChrome.ts — full: Read the whole file.
- frontend/src/lib/playerKeyGate.ts — partial: The diff hunks, which cover playerKeysHeld and the removed setters.
- frontend/src/lib/shortcuts.ts — full: Read the whole file.
- ios/Litloft/Media/MiniPlayerBoxView.swift — partial: The layoutSubviews hunk in the diff only.
- ios/LitloftTests/MiniPlayerBoxTests.swift — partial: The added cornerButtons test in the diff only.

Test files:
- frontend/src/__tests__/popup-dismissal.test.ts — partial: The GLOBAL_POINTER_EXCEPTIONS hunk in the diff.
- frontend/src/__tests__/row-action-reveal.test.ts — partial: The count hunk in the diff.
- frontend/src/components/__tests__/ShortcutsProvider.player.test.tsx — partial: The diff hunks only.
- frontend/src/components/player/MediaControls/__tests__/MediaControlsContainer.test.tsx — partial: The replaced describe block in the diff.
- frontend/src/components/player/layer/__tests__/PlayerLayer.test.tsx — partial: The added harness and test in the diff.

## Unspecified behavior, recorded

- claude-read: The capture pointerdown handler marks the active element as pointer-focused whenever the pressed target contains it (`target.contains(active)`). A press that does not move focus, such as one on a scroll container's scrollbar around a keyboard-focused card, therefore makes Space toggle the box instead of activating the element that still shows its focus ring.
  - F1 × I3 = 3, claude-read: A keyboard user scrolls a list by dragging its scrollbar and then presses Space on the focused card. The box toggles and the card does not open.
  - F1 × I3 = 3, claude-verify: This needs a keyboard-focused element inside a container whose scrollbar the user then presses with the mouse while a box is shown. The user then sees Space toggle the box instead of activating the still-ringed element, which is rare and easy to recover from.
- claude-read: A mouse press on the box marks the page element that has keyboard focus as pointer-focused until keyboard focus re-enters it. That element keeps its visible focus ring, but Space goes to the box.
  - F2 × I2 = 4, claude-read: After clicking play / pause in the box, the page button still looks keyboard-focused while Space toggles the box. The tests intend this, but the focus ring now gives a misleading cue.
  - F2 × I2 = 4, claude-verify: After tabbing to a page element and then clicking the box, the next Space goes to the box although the element keeps its focus ring. This is consistent with I6's 'after a mouse press on ... the box itself, Space toggles play' and is only mildly confusing.
- claude-read: A seek made by a drag-and-release on the seek bar does not call watchedRangesStore.reportSkip, while the ← / → seeks do.
  - F3 × I1 = 3, claude-read: The two seek paths in the box report a skip differently. Nothing visible differs while boxed.
  - F3 × I1 = 3, claude-verify: reportSkip only feeds MediaControls' skip-window UI state through subscribeSkip (MediaControlsContainer.tsx:121-124), not the watched ranges. The main bar's scrub does not call it either, so a drag seek in the box has no visible effect.
- claude-verify: If the seek bar keeps keyboard focus after it becomes disabled (for example, the duration becomes unknown), ← / → on a one-file page still seek the box via the `activeElement === seekBarRef.current` branch, and the upper clamp is Infinity.
  - F1 × I2 = 2, claude-verify: The duration has to become unknown while the bar has keyboard focus. The user then sees the arrows seek the box on a file page instead of doing the page's own action.
  - single-scored

## Findings

A: 0
B: 2
C: 0

### claude-read:F2 — bucket B, LOW, open

Claim: useShellOverlayOpen is now called unconditionally in PlayerLayerFrame, which is mounted for the app's lifetime in every browser. Every browser session therefore runs a document-wide subtree MutationObserver that runs querySelector plus querySelectorAll('[role]') on every childList or attribute mutation batch, although its value is used only for a version-5 shell video.
Impact: Before this change only ShellMediaHost ran this observer, and ShellMediaHost exists only in the iOS shell. Now every page in a desktop or phone browser pays a full [role] scan on each DOM insertion or removal, for example while virtualised lists scroll or search results stream in. Nothing is wrong functionally, but the cost is new and is paid where the result is never read.
Evidence: PlayerLayer.tsx:273 `const shellOverlay = useShellOverlayOpen();` is unconditional. It is read only at :308 `keysShown = rowsShown && !(shellVideo && shellOverlay)`. ShellMediaHost.tsx:107-131 observes document.documentElement with childList and subtree, and :95-105 scans every [role] element.
Repro: not_reproduced. Read the hook call site and the observer.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Gate the observer on shellKeepsSession() (for example, pass an `enabled` flag to useShellOverlayOpen), or compute shellOverlayIsOpen() inside the `when` closures at keypress time instead of observing.

</details>

### claude-read:F1 — bucket B, INFO, open

Claim: After the native seek-bar listener was added, the box's Space and ← / → are still decided in two places: the shortcut-context `when` closures keep their `document.activeElement === seekBarRef.current` branches. Those branches can now run only when the bar keeps focus after it has become disabled.
Impact: When the bar is focused and the duration then becomes unknown (seekEnabled turns false, tabIndex -1, but focus stays), the native listener returns early. The provider's branches then toggle play on Space and seek on ← / → with an upper bound of Infinity. On a one-file page the arrows instead go to whichever priority-0 context was pushed last (file-nav). This edge is rare. The bigger risk is the duplication itself: a later change to one path does not reach the other.
Evidence: PlayerLayer.tsx:437-464: the native listener exits on `!seekEnabled`. PlayerLayer.tsx:500 (Space when) and :527 (arrow when) still test `document.activeElement === seekBarRef.current`. seekBy at :416-429 falls back to `Infinity` when the duration is not known.
Repro: not_reproduced. By reading: on the mini-controls fixture, keyboard-focus the seek bar, call setScripted({duration: NaN}), then press →. The native listener ignores the key, and the arrow `when` matches through the seek-bar branch.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Delete the `document.activeElement === seekBarRef.current` disjuncts from the Space and arrow `when` closures, so only the bar's own listener handles a focused bar.

</details>

## Not verified

- claude-read: I did not run any test or browser. Every conclusion comes from reading the code.
- claude-read: I did not check that React 19, rendering into the document container, keeps the fixture's Vite-injected styles, or that body dataset attributes set in the effect survive later commits.
- claude-read: I did not check every rendered element with role=menu, menuitem or dialog for one that is always present and would leave surfaceOpen() permanently true on some page.
- claude-read: I did not read the PlayerLayer.test.tsx, MediaControlsContainer.test.tsx or ShortcutsProvider.player.test.tsx files beyond their diff hunks.
- claude-read: I did not check whether Chromium fires pointerdown without moving focus on a scrollbar press (unspecified entry 0).
- claude-verify: I did not diff against origin/develop to confirm that the useShellOverlayOpen call in PlayerLayerFrame was introduced by this branch.
- claude-verify: I did not measure the observer's runtime cost.
- claude-verify: I did not run any tests or e2e specs.
- claude-verify: I did not check whether React's focus handling actually leaves focus on the bar when its tabIndex changes to -1 in every browser.

TOTAL: 2 findings
