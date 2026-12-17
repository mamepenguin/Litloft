# Triage: r2

## Trajectory

This run:
- claude-read: There is one fix round so far, acee9153b. It adds six browser test cases (two for the AI menu, four for the file menu) and adds or removes no product branch, state or prediction, so the design is not being patched. The round does not fully do what it claimed: the outcome it asserts, that the menu is gone after Escape, is also produced by the sheet's existing collapse, so the cases do not isolate the menu's own Escape handling.

Earlier runs:
- none

C findings so far: 0

## Verdict

Verdict: PASS

Reasons:
- none

## Read coverage

Scope: full (ordinal 2)

Product files:
- addons/intelligence/frontend/FileAIActionsButton.test.tsx — full: Read the whole file.
- addons/intelligence/frontend/FileAIActionsButton.tsx — full: Read the whole file.
- frontend/e2e-components/fixtures/phoneSheetMenu.tsx — full: Read the whole file.
- frontend/e2e-components/phone-ai-menu.spec.ts — full: Read the whole file.
- frontend/e2e-components/phone-sheet-menu.spec.ts — full: Read the whole file.
- frontend/e2e-components/spec-viewport.spec.ts — full: Read the whole file.
- frontend/e2e-components/stubs/addons.ts — full: Read the whole file.

Test files:
- none

## Unspecified behavior, recorded

- claude-read: When an AI offer arrives or is withdrawn while the phone AI menu is open, the bottom-anchored panel grows or shrinks and the rows above the change move by one row height.
  - F1 × I3 = 3, claude-read: Opening the AI menu before a section has finished loading, or just as its content arrives, moves the rows under the finger, so a tap made at that moment can start a neighbouring generation job.
  - F2 × I3 = 6, claude-verify: It is triggered when a section's request or job finishes during the few seconds the phone AI menu is open, and the user sees the rows above the change jump by one row height, so a tap at that instant can land on the neighbouring action.

## Findings

A: 0
B: 1
C: 0

### claude-read:R1 — bucket B, LOW, open

Claim: The six Escape cases added by the fix cannot detect a broken menu Escape handler, because the same key press collapses the sheet and unmounts the component that owns the menu well within the assertion's polling time.
Impact: The regression that r1's R5 asked to cover (Escape no longer closes the AI or file menu over a raised sheet) would still pass the browser suite, so a reader of the record would believe it is covered there.
Evidence: frontend/e2e-components/phone-ai-menu.spec.ts:144-153 and frontend/e2e-components/phone-sheet-menu.spec.ts:320-336 assert only that role=menu reaches count 0 after Escape. The sheet takes the same key: Radix's layer calls onDismiss, frontend/src/components/MobileInspectorSheet.tsx:246-248 calls dismiss(), and frontend/src/hooks/useSheetDismissMotion.ts:77-100 finishes in at most 320 ms plus a 100 ms grace (frontend/src/lib/sheetDismiss.ts:6-7). At peek, MobileInspectorSheet.tsx:218-231 renders only the strip, so FileMetaBlock's action row (FileMetaBlock.tsx:128), which owns both open menus and their portals, unmounts. The strip's row does not render the AI slot (FileActionRow.tsx:90-96) and its FileActions is a new instance with the menu closed. frontend/playwright-components.config.ts sets no expect timeout, so the assertion polls for Playwright's default 5 s. That Escape reaches peek in a browser is already asserted at phone-sheet-menu.spec.ts:542-543 and :603-605.
Repro: Mutation by reading, not executed: remove the Escape shortcut at addons/intelligence/frontend/FileAIActionsButton.tsx:81-98, or the one at frontend/src/components/FileActions.tsx:126-143. Predicted result: the menu stays until the sheet has left, then unmounts with it, and all six new cases stay green. The jsdom cases without a sheet (FileAIActionsButton.test.tsx:357-372 and :738-745, FileActions.test.tsx:859-867) would fail.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Assert that the menu is gone while the sheet is still mounted: from a window keydown listener, sample on following animation frames whether role=menu is absent while [data-testid='mobile-inspector-sheet'] is still attached, in the way sheet-gesture.spec.ts:585-606 samples the surface. Whether React has committed the menu's close by the first frame was not checked. Otherwise delete the six cases and rely on the jsdom ones.

</details>

## Not verified

- claude-read: No unit, browser or type check was run; the mutation result in R1 is derived from reading the code.
- claude-read: Whether React commits the menu's close before the first animation frame after the key press, on which the proposed assertion depends, was not checked.
- claude-read: Playwright's 5 s default expect timeout is from knowledge of the library; only the absence of an override in the config was read.
- claude-read: The scroller's actual scrollTop at the start of the AI browser cases was not measured.
- claude-read: The submodule was read from the working tree and its HEAD was not compared again with the pinned commit.
- claude-read: The simulator results in decisions.md were not repeated; its pending checks (a running job's row, 768px and wider), Android Chrome and a physical device remain unchecked.
- claude-read: The ledger hash in docs/specs/INDEX.md was not recomputed.
- claude-verify: No test, build or browser was run; R1 and its mutation were traced by reading only.
- claude-verify: The collapse time of about 320 to 420 ms was derived from constants and not measured in Chromium.
- claude-verify: The link inside Radix Dialog from onDismiss to onOpenChange(false) was not read: a search for it in the installed package returned nothing. It is inferred from the existing browser cases at phone-sheet-menu.spec.ts:542-543 and :603-605, which expect Escape to lower the sheet.
- claude-verify: No diff or git history was available; that the working tree equals acee9153b rests on r2/head.txt and the status snapshot.
- claude-verify: The checked-out addons/intelligence commit was not matched to the submodule pointer of the reviewed commit.
- claude-verify: I5 to I10, I12 and I13 were not re-checked.
- claude-verify: Behavior on iOS Safari, Android Chrome and a physical device was not checked.

TOTAL: 1 findings
