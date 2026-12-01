# Triage: r8

## Trajectory

This run:
- claude-read: This round mostly removes rather than patches. e6d4133 deletes the two `document.activeElement === seekBarRef.current` branches from the Space and arrow `when` closures. That leaves one owner for a focused seek bar's keys (its native listener), the consolidation r7 found missing. It also stops the shell-overlay MutationObserver from running outside a shell video. That second fix does add one new state: an `enabled` flag on useShellOverlayOpen, gated on shellVideo. It is a gate on an existing prediction, not a new prediction about the page. Earlier rounds (1c78d21, eda301c and the focus-origin additions) each added a branch or a state: the rowsShown / keysShown split, the shell-overlay gate, the React handler and then the native listener, the pointerFocused set and MODIFIER_KEYS. This round is the first in the stretch to remove a duplicate path without replacing it. The focus-origin heuristic is unchanged and still carries the branches the earlier rounds added.

Earlier runs:
- r7 / claude-read: Yes, the design is being patched. Each round adds a branch, a state or a prediction that the round before it also added. 1c78d21 split one state (boxShown) into two (rowsShown and keysShown), added a shell-overlay gate, and added a third key path for the seek bar: a React onKeyDown with stopPropagation, beside the seek-bar branches already in the shortcut `when` closures. eda301c removed that React handler but added a native listener on the bar, an effect with its own dependency list, to stand in for the same prediction one layer lower. It left the `when` branches in place, so two paths still decide the bar's keys (F1). 5377f11 and 9d7ece2 added fixture modes (a document root and a neighbours flag) so the tests can see the new predictions. The earlier rounds, judging from the accumulated tests, repeatedly added cases to the focus-origin heuristic: the pointerFocused WeakSet, MODIFIER_KEYS, the menu trigger that gets focus back, and the box press. Each fix narrowed one gap with a new branch instead of removing one. The only removal in this stretch is the React onKeyDown, and it was replaced, not consolidated.

C findings so far: 0

## Verdict

Verdict: PASS

Reasons:
- none

## Read coverage

Product files:
- frontend/e2e-components/fixtures/app.tsx — partial: Only the diff hunks: the import, the ARRANGEMENTS spread and the document-root mount.
- frontend/e2e-components/fixtures/miniPlayerBox.tsx — partial: Only the diff hunks: the untitled seed, STREAMED and the /neighbors branch.
- frontend/e2e-components/fixtures/miniPlayerControls.tsx — full: A new file, read whole in the diff.
- frontend/e2e-components/mini-player-box-desktop.spec.ts — partial: Only the changed hunks in the diff.
- frontend/e2e-components/mini-player-box-keys-desktop.spec.ts — partial: The changed hunks in the diff, including every new test.
- frontend/e2e-components/mini-player-box-phone.spec.ts — partial: Only the changed test in the diff.
- frontend/e2e-components/mini-player-chrome-desktop.spec.ts — partial: Only the changed hunks in the diff.
- frontend/e2e-components/mini-player-controls-desktop.spec.ts — full: A new file, read whole in the diff.
- frontend/e2e-components/mini-player-controls-phone.spec.ts — full: A new file, read whole in the diff.
- frontend/e2e-components/mini-player-controls.measure.ts — full: A new file, read whole in the diff.
- frontend/e2e-components/mini-player-key-desktop.spec.ts — partial: Only the changed hunks in the diff.
- frontend/e2e-components/mini-player-resize-fullscreen-phone.spec.ts — partial: The changed hunks in the diff.
- frontend/e2e-components/mini-player-shell-desktop.spec.ts — partial: The added scrim test and its import, in the diff.
- frontend/e2e-components/projects.ts — partial: The one changed hunk.
- frontend/e2e-components/spec-viewport.spec.ts — partial: The two changed list hunks.
- frontend/src/components/FilePreview.tsx — partial: The two diff hunks that pass the title.
- frontend/src/components/ShortcutsProvider.tsx — partial: The one-line `s.when(e)` hunk in the diff.
- frontend/src/components/VideoPlayer.tsx — partial: Only the diff hunks: the import, the removed double-click handler, `controls` and the LitloftVideoControls condition.
- frontend/src/components/player/MediaControls/MediaControlsContainer.tsx — partial: Only the diff hunks: the import, the hook and the early return.
- frontend/src/components/player/ShellMediaHost.tsx — partial: Lines 85-144 from the file (shellOverlayIsOpen and useShellOverlayOpen, which hold this commit's change), plus the import, overlay-call and useLayoutEffect hunks from the diff.
- frontend/src/components/player/layer/MiniPlayerBoxContext.tsx — partial: The removal hunk in the diff.
- frontend/src/components/player/layer/PlayerLayer.tsx — full: Lines 150-1199 from the file, plus the import hunks from the diff: every changed hunk with its enclosing function.
- frontend/src/components/player/layer/PlayerLayerContext.ts — partial: The three diff hunks.
- frontend/src/components/player/layer/PlayerSlot.tsx — partial: The four diff hunks.
- frontend/src/components/player/layer/index.ts — partial: The export hunk in the diff.
- frontend/src/lib/bottomChrome.ts — partial: The constants and comment hunks in the diff.
- frontend/src/lib/playerKeyGate.ts — partial: The diff hunks covering playerKeysHeld and the removed setters.
- frontend/src/lib/shortcuts.ts — partial: The `when` signature hunk in the diff.
- ios/Litloft/Media/MiniPlayerBoxView.swift — partial: The layoutSubviews hunk in the diff.
- ios/LitloftTests/MiniPlayerBoxTests.swift — partial: The added cornerButtons test in the diff.

Test files:
- frontend/src/__tests__/popup-dismissal.test.ts — partial: The GLOBAL_POINTER_EXCEPTIONS hunk in the diff.
- frontend/src/__tests__/row-action-reveal.test.ts — partial: The count hunk in the diff.
- frontend/src/components/__tests__/ShortcutsProvider.player.test.tsx — partial: The diff hunks only.
- frontend/src/components/player/MediaControls/__tests__/MediaControlsContainer.test.tsx — partial: The replaced describe block in the diff.
- frontend/src/components/player/layer/__tests__/PlayerLayer.test.tsx — partial: The added harness and test in the diff.

## Unspecified behavior, recorded

- claude-read: If the seek bar keeps keyboard focus after it becomes disabled (the backend starts reporting a non-finite or zero duration while the controller stays non-null), Space neither toggles play nor is consumed, because the bar still matches :focus-visible. On a one-file page ← / → then go to the page's own context instead of the box.
  - F1 × I2 = 2, claude-read: The duration has to stop being known mid-session while the bar has Tab focus (mediaClock.ts:57-71 reports duration 0 only in that case; a controller swap reads synchronously and a throw holds the last reading). The user then sees Space scroll the page instead of toggling the box until they press Tab.
  - F1 × I3 = 3, claude-verify: The bar keeps tabIndex -1 focus when seekEnabled turns false (PlayerLayer.tsx:1130, 448, 500), so if the duration becomes unknown while the bar has keyboard focus, Space does nothing until the user moves focus. This needs a backend that loses its duration mid-session while a keyboard user sits on the bar, which is rare.
- claude-read: The capture pointerdown handler marks the focused element as pointer-focused whenever the pressed target contains it. A press that does not move focus, such as one on a scrollbar around a keyboard-focused card, therefore makes Space toggle the box instead of activating that card.
  - F1 × I3 = 3, claude-read: A keyboard user drags a list's scrollbar and then presses Space on the card that still shows its focus ring. The box toggles and the card does not open.
  - F1 × I3 = 3, claude-verify: A mouse press whose target contains the keyboard-focused element without moving focus, such as a scrollbar drag, marks that element pointer-focused (PlayerLayer.tsx:337-343). The next Space then toggles the box instead of activating the card. Pressing Tab again restores the expected behavior.
- claude-read: A mouse press on the box marks the page element that has keyboard focus as pointer-focused, so that element keeps its focus ring while Space goes to the box.
  - F2 × I2 = 4, claude-read: After tabbing to a page button and then clicking the box's play / pause, the button still looks focused but Space toggles the box, as I6 intends. The visible cue is misleading.
  - F1 × I1 = 1, claude-verify: After a keyboard user presses the box on a part that keeps focus, such as the seek bar whose mousedown is prevented (PlayerLayer.tsx:1131), the page element keeps its focus ring while Space goes to the box as I6 requires. The only effect is a stale ring.
- claude-read: A seek made by dragging and releasing the seek bar does not call watchedRangesStore.reportSkip, while the ← / → seeks do.
  - F3 × I1 = 3, claude-read: The two seek paths in the box notify the hidden controls' skip window differently. Nothing visible differs while the player is boxed.
  - F3 × I1 = 3, claude-verify: A drag seek on the box's bar (PlayerLayer.tsx:1009-1023) does not call reportSkip. The skip listener only feeds MediaControls' noteSkip window, and the full-size seek bar does not report its drags either, so the user sees no difference.

## Findings

A: 0
B: 0
C: 0


## Not verified

- claude-read: I did not run any test or browser; every conclusion comes from reading the code.
- claude-read: I did not confirm in a browser that focus stays on the bar once its tabIndex changes to -1 and it becomes pointer-events-none.
- claude-read: I did not check which real backends can report a non-finite duration mid-session while boxed, beyond reading mediaClock.ts.
- claude-read: I did not re-read the e2e specs, the fixtures or the iOS files beyond their diff hunks, since this commit does not touch them.
- claude-verify: I did not run any tests or a browser, so the behavior is inferred from reading the code.
- claude-verify: I did not read ShortcutsProvider.tsx, playerKeyGate.ts, the iOS Swift files or the e2e specs.
- claude-verify: I did not check how browsers treat focus on a div whose tabIndex changes to -1 while it is focused.

TOTAL: 0 findings
