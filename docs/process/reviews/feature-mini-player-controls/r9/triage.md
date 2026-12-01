# Triage: r9

## Trajectory

This run:
- claude-read: Since r8 no product code changed. 010fd96, e84e67f, 85d9282, 7846767, 301e20e and 8df5a58 are an unrelated SPEC-ADDON-200 change (the intelligence submodule and its spec) arriving through a develop merge. acac23f only flips the ledger rows to implemented. The one commit in scope, 1dfd187, adds a branch and a state to the test helper rather than removing one: a `wrappedPages` WeakSet and a `__pointerAnswer` global choose between a new in-page answer path and the old touch-emulation path, which it keeps. It repeats the pattern of the earlier rounds (r6 to r7): each added a prediction layer, there for keys and here for the pointer. This one moves the test's control of the pointer mode from the browser into a JS stand-in. It does not cover the CSS media the box also depends on (hover, F2), and its first check runs before the stand-in exists (F1). The design itself is not being patched this round; the test rig is.

Earlier runs:
- r7 / claude-read: Yes, the design is being patched. Each round adds a branch, a state or a prediction that the round before it also added. 1c78d21 split one state (boxShown) into two (rowsShown and keysShown), added a shell-overlay gate, and added a third key path for the seek bar: a React onKeyDown with stopPropagation, beside the seek-bar branches already in the shortcut `when` closures. eda301c removed that React handler but added a native listener on the bar, an effect with its own dependency list, to stand in for the same prediction one layer lower. It left the `when` branches in place, so two paths still decide the bar's keys (F1). 5377f11 and 9d7ece2 added fixture modes (a document root and a neighbours flag) so the tests can see the new predictions. The earlier rounds, judging from the accumulated tests, repeatedly added cases to the focus-origin heuristic: the pointerFocused WeakSet, MODIFIER_KEYS, the menu trigger that gets focus back, and the box press. Each fix narrowed one gap with a new branch instead of removing one. The only removal in this stretch is the React onKeyDown, and it was replaced, not consolidated.
- r8 / claude-read: This round mostly removes rather than patches. e6d4133 deletes the two `document.activeElement === seekBarRef.current` branches from the Space and arrow `when` closures. That leaves one owner for a focused seek bar's keys (its native listener), the consolidation r7 found missing. It also stops the shell-overlay MutationObserver from running outside a shell video. That second fix does add one new state: an `enabled` flag on useShellOverlayOpen, gated on shellVideo. It is a gate on an existing prediction, not a new prediction about the page. Earlier rounds (1c78d21, eda301c and the focus-origin additions) each added a branch or a state: the rowsShown / keysShown split, the shell-overlay gate, the React handler and then the native listener, the pointerFocused set and MODIFIER_KEYS. This round is the first in the stretch to remove a duplicate path without replacing it. The focus-origin heuristic is unchanged and still carries the branches the earlier rounds added.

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
- frontend/e2e-components/mini-player-chrome-desktop.spec.ts — partial: The changed hunks in the diff, plus emulateFinePointer at lines 52-58 found by Grep.
- frontend/e2e-components/mini-player-controls-desktop.spec.ts — full: A new file, read whole in the diff.
- frontend/e2e-components/mini-player-controls-phone.spec.ts — full: A new file, read whole in the diff.
- frontend/e2e-components/mini-player-controls.measure.ts — full: A new file, read whole in the diff, together with this commit's hunks to installPointerChange and emulatePointer.
- frontend/e2e-components/mini-player-key-desktop.spec.ts — partial: Only the changed hunks in the diff.
- frontend/e2e-components/mini-player-resize-fullscreen-phone.spec.ts — partial: The changed hunks in the diff.
- frontend/e2e-components/mini-player-shell-desktop.spec.ts — partial: The added scrim test and its import, in the diff.
- frontend/e2e-components/projects.ts — full: Read the whole file.
- frontend/e2e-components/spec-viewport.spec.ts — partial: The two changed list hunks.
- frontend/src/components/FilePreview.tsx — partial: The two diff hunks that pass the title.
- frontend/src/components/ShortcutsProvider.tsx — partial: The one-line `s.when(e)` hunk in the diff.
- frontend/src/components/VideoPlayer.tsx — partial: The diff hunks: the import, the removed double-click handler, `controls` and the LitloftVideoControls condition.
- frontend/src/components/player/MediaControls/MediaControlsContainer.tsx — partial: The diff hunks: the import, the hook and the early return.
- frontend/src/components/player/ShellMediaHost.tsx — partial: The diff hunks: shellOverlayIsOpen, useShellOverlayOpen and the layout effect.
- frontend/src/components/player/layer/MiniPlayerBoxContext.tsx — partial: The removal hunk in the diff.
- frontend/src/components/player/layer/PlayerLayer.tsx — partial: Every diff hunk in the prompt (helpers, the frame body, the keys, the drag, the render); the file itself was not reopened this round.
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

- claude-read: If the seek bar keeps keyboard focus after it becomes disabled (the duration stops being known while the controller stays non-null), Space neither toggles play nor is consumed, and on a one-file page ← / → go to the page's own context.
  - F1 × I3 = 3, claude-read: A backend loses its duration mid-session while a keyboard user is on the bar; Space then does nothing to the box until focus moves.
  - F1 × I3 = 3, claude-verify: The seek bar must have keyboard focus when the duration stops being known, which seldom happens; the user's Space then does nothing for the box and ← / → act on the page until they move focus.
- claude-read: The capture pointerdown handler marks the focused element as pointer-focused whenever the pressed target contains it, so a press that moves no focus (for example on a scrollbar around a keyboard-focused card) makes Space toggle the box instead of activating that card.
  - F1 × I3 = 3, claude-read: A keyboard user drags a list's scrollbar and then presses Space on the card that still shows its focus ring; the box toggles instead.
  - F2 × I3 = 6, claude-verify: After keyboard-focusing a card, a mouse press on a surrounding scrollbar makes the next Space toggle the box instead of activating the card, which is surprising but easy to recover from.
- claude-read: A mouse press on the box marks the page element that has keyboard focus as pointer-focused, so that element keeps its focus ring while Space goes to the box.
  - F2 × I2 = 4, claude-read: After tabbing to a page button and then clicking the box's play / pause, the button still looks focused but Space toggles the box.
  - F3 × I1 = 3, claude-verify: After a mouse press on the box, a page element that had keyboard focus keeps its focus ring while Space goes to the box; this is only a cosmetic mismatch.
- claude-read: On a device whose JS pointer mode is fine but whose CSS `(hover: hover)` is false, the box's buttons, raised track and knob never appear on hover, because they are revealed only through Tailwind's hover-gated group-hover.
  - F0 × I3 = 0, claude-read: Ordinary hardware with a fine primary pointer also reports hover, so this needs an unusual device; there the user would see the buttons only with keyboard focus or during a drag.
  - F1 × I5 = 5, claude-verify: Only on an unusual device whose primary pointer is fine but whose CSS reports hover: none: the box's buttons, raised track and knob never appear on hover, although keyboard focus and drag still reveal them.
- claude-verify: The fine-layout buttons also reveal through `group-focus-within/mini`, which matches any focus inside the box, not only `:focus-visible`. Programmatic or mouse focus that is not prevented could therefore show them, while I4 names `:focus-visible`.
  - F1 × I1 = 1, claude-verify: Mouse presses on the buttons and the seek bar preventDefault their mousedown, so the user would rarely see buttons stay drawn after a non-keyboard focus.
  - single-scored

## Findings

A: 0
B: 2
C: 0

### claude-read:F1 — bucket B, LOW, open

Claim: In mini-player-controls-desktop.spec.ts the beforeEach call `emulatePointer(page, context, "fine")` runs its `the page sees a fine pointer` poll on the initial about:blank page. The installPointerChange init script has not run on that page, so the poll reads the browser's real matchMedia and checks the runner's default pointer, not the wrapped answer the commit introduces.
Impact: No user impact. The guard stops checking what it claims to check. On a runner whose real default is not `(pointer: fine)` (the no-mouse Linux situation the commit message cites), every case in the spec fails in beforeEach before the wrapper ever takes effect. On a runner that does default to fine, the check passes trivially.
Evidence: mini-player-controls.measure.ts:264-303: installPointerChange only calls page.addInitScript, which does not apply to the already-loaded initial about:blank. :315-322: the wrapped branch sets window.__pointerAnswer through addInitScript and page.evaluate. :331-341: the poll then evaluates matchMedia on the current document. mini-player-controls-desktop.spec.ts:56-61: the beforeEach runs recordKeys, installPointerChange and emulatePointer before any page.goto (openMiniBox/openControls navigate later).
Repro: not_reproduced. By reading: on a Chromium whose real `(pointer: fine)` is false, the beforeEach poll gets {coarse:false, fine:false} against an expected {coarse:false, fine:true} and times out.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> In the wrapped branch, skip the poll until the first navigation, or move the initial emulatePointer after the fixture page has loaded.

</details>

### claude-read:F2 — bucket B, INFO, open

Claim: The new wrapper answers only the JS `(pointer: coarse|fine)` queries. The fine-pointer box's hover reveals (`group-hover/mini:opacity-100`, `group-hover/mini:h-[5px]`, `group-hover/mini:block`) are Tailwind v4 hover variants that compile under the real CSS `@media (hover: hover)`, and the spec never emulates that query. The I4/I5 hover cases therefore still depend on the runner's real hover capability, which is the dependency the commit set out to remove.
Impact: No user impact. On a runner without a hover-capable primary pointer, the cases 'drawn while the pointer is over the box', '5px track with a knob while hovered' and 'after a mouse press on play / pause, Space toggles play' (which polls opacity 1) fail, even though the JS pointer mode now reads fine. Unlike mini-player-chrome-desktop.spec.ts and mini-player-key.measure.ts, which emulate `hover: hover` through Emulation.setEmulatedMedia, this spec has no such emulation.
Evidence: frontend/package.json:59 tailwindcss ^4. globals.css defines no hover override, only `@custom-variant mouse`. PlayerLayer.tsx render hunk: the buttons use `opacity-0 group-hover/mini:opacity-100`, the track `group-hover/mini:h-[5px]`, the knob `group-hover/mini:block`. mini-player-chrome-desktop.spec.ts:52-58 and mini-player-key.measure.ts:124-130 emulate `{ name: "hover", value: "hover" }`. mini-player-controls.measure.ts emulatePointer does not.
Repro: not_reproduced. Requires a Chromium runner whose real `(hover: hover)` is false.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Also call Emulation.setEmulatedMedia with `hover: hover` (and `pointer: fine` for the CSS side) in the wrapped fine branch, as the chrome and key specs do.

</details>

## Not verified

- claude-read: I did not run any test or browser, so it is unconfirmed what Playwright's headless Chromium on the CI runner reports for `(pointer: fine)` and `(hover: hover)` by default.
- claude-read: I did not confirm that Playwright never applies addInitScript to a page's initial about:blank in the version this repo pins.
- claude-read: I did not re-read the product files beyond their diff hunks this round, since this commit does not touch them.
- claude-read: I did not review the SPEC-ADDON-200 submodule changes merged from develop; they are not part of this change's product list.
- claude-verify: Did not run the Playwright specs on macOS or Linux to see whether the beforeEach poll actually passes or times out.
- claude-verify: Did not check the compiled Tailwind CSS output to confirm the exact @media (hover: hover) wrapping of group-hover in this build.
- claude-verify: Did not review the rest of the diff beyond the two findings and the PlayerLayer render block.

TOTAL: 2 findings
