# Triage: r1

## Trajectory

This run:
- none

Earlier runs:
- none

C findings so far: 0

## Verdict

Verdict: PASS

Reasons:
- none

## Read coverage

Scope: full (ordinal 1)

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

- claude-read: When another AI offer arrives while the phone menu is open, the bottom-anchored panel grows upward and every earlier row moves up by one row height, so the new row takes the place of the former last row.
  - F1 × I3 = 3, claude-read: Opening the AI menu before a section's request has finished (decisions.md records the third row at 657-693 and, later, the chapters row at the same 657-693) can make a tap start the neighbouring generation job instead of the intended one.
  - F2 × I3 = 6, claude-verify: Opening the AI menu on a phone before every section has finished loading lets a late offer grow the bottom-anchored panel, so the rows above it jump up by one row height and a tap made at that moment can start a different generation job than intended.
- claude-verify: When a section withdraws its offer while the phone AI menu is open, for example because its content has arrived, the bottom-anchored panel shrinks and every row above the withdrawn one moves down by one row height.
  - F1 × I3 = 3, claude-verify: It needs a job to finish or a section to load its content during the few seconds the menu is open, and the user sees the rows shift under the finger.
  - single-scored

## Findings

A: 0
B: 7
C: 0

### claude-read:R5 — bucket B, LOW, open

Claim: The existing I2 browser cases for the file menu now close the menu with a press outside instead of Escape, so no browser case measures closing either menu with Escape over a raised sheet.
Impact: A regression in how Escape closes a menu above the sheet (the menu staying open, or the scroller changing) would pass the browser suite; only jsdom tests without a sheet cover Escape.
Evidence: frontend/e2e-components/phone-sheet-menu.spec.ts:311 calls pressOutsideMenu where the diff removed page.keyboard.press("Escape"); the remaining Escape presses in that file (:524, :585) are made with no menu open, and frontend/e2e-components/phone-ai-menu.spec.ts contains no Escape press. The addon's Escape case at 375px (addons/intelligence/frontend/FileAIActionsButton.test.tsx:738-745) renders no sheet.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Keep the press-outside cases and add one case per menu that presses Escape over a raised sheet and asserts only that the menu is gone.

</details>

### claude-read:R6 — bucket B, LOW, open

Claim: Below 768px with the sheet raised, one Escape press closes the open AI or file menu and also lowers the sheet to its resting strip.
Impact: A user with a hardware keyboard, or a narrow desktop window, who presses Escape to leave the menu also loses the raised sheet and its scroll position.
Evidence: Radix's escape hook listens on document in the capture phase (@radix-ui/react-use-escape-keydown dist/index.mjs:12) and dismisses the highest layer, which reaches onOpenChange(false) and dismiss() at frontend/src/components/MobileInspectorSheet.tsx:246-248. The same event then reaches the bubbling listener at frontend/src/components/ShortcutsProvider.tsx:132, which runs the menu's handler at addons/intelligence/frontend/FileAIActionsButton.tsx:90-93. PhoneMenuSheet is not a Radix layer, so the sheet is the highest layer.
Repro: not_reproduced; derived from the listeners. Steps: raise the sheet at 375px, open the AI menu, press Escape.
Introduced: pre-existing
Reviewer bucket: B | Author bucket: 

### claude-read:R7 — bucket B, LOW, open

Claim: No test asserts that the AI menu has no dim at 768px and wider.
Impact: A change that dims the page behind the desktop AI menu would reach the user with every test green, although I11 says that form is drawn as today.
Evidence: The scrim class is at addons/intelligence/frontend/FileAIActionsButton.tsx:267. The 768px browser case (frontend/e2e-components/phone-ai-menu.spec.ts:144-163) checks gap, alignment and the disabled row only; the addon unit tests check the menu's own classes and its container (FileAIActionsButton.test.tsx:659-682, 717-723); componentFixtureParity.test.tsx:91-138 checks only the menu's positioning classes. The file menu has this assertion at frontend/e2e-components/phone-sheet-menu.spec.ts:462-463.
Repro: Mutation by reading: change className="fixed inset-0 z-30" at FileAIActionsButton.tsx:267 to "fixed inset-0 z-30 bg-black/30"; no assertion found reads that class. Not executed.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> In the 768px browser case, assert that the [data-dismiss-scrim] element's computed background colour is transparent, as the file-menu I4 case does.

</details>

### claude-read:R1 — bucket B, INFO, open

Claim: The diff adds frontend/e2e-components/phone-ai-menu.spec.ts, which the declared touch-point list does not name.
Impact: None for a user; the touch-point list was incomplete for the browser coverage of the AI menu.
Evidence: frontend/e2e-components/phone-ai-menu.spec.ts:1-163 is a new file; the touch points in docs/specs/phone-sheet-menu-keyboard.md:173-227 name only frontend/e2e-components/phone-sheet-menu.spec.ts as a new browser spec.
Repro: Compare the diff's paths with docs/specs/phone-sheet-menu-keyboard.md:173-227.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:R2 — bucket B, INFO, open

Claim: The diff edits frontend/e2e-components/fixtures/phoneSheetMenu.tsx, which the declared touch-point list does not name.
Impact: None for a user; the fixture shared with the file-menu spec gains an `ai` query parameter that adds offers, a slot entry and merged addon messages, all inactive when the parameter is absent.
Evidence: frontend/e2e-components/fixtures/phoneSheetMenu.tsx:39-64, 155-164 and 286-288; the file is absent from docs/specs/phone-sheet-menu-keyboard.md:173-227.
Repro: Compare the diff's paths with docs/specs/phone-sheet-menu-keyboard.md:173-227.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:R3 — bucket B, INFO, open

Claim: The diff edits frontend/e2e-components/stubs/addons.ts, which the declared touch-point list does not name.
Impact: None for a user; the stub is shared by every component-fixture arrangement, so the whole fixture bundle now also needs FileAIActionsButton (it already needed ScenesSection from the same addon).
Evidence: frontend/e2e-components/stubs/addons.ts:3 and :34; the file is absent from docs/specs/phone-sheet-menu-keyboard.md:173-227.
Repro: Compare the diff's paths with docs/specs/phone-sheet-menu-keyboard.md:173-227.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:R4 — bucket B, INFO, open

Claim: The diff edits frontend/e2e-components/spec-viewport.spec.ts, which the declared touch-point list does not name.
Impact: None for a user; the one-line registration is required for any new spec in that directory.
Evidence: frontend/e2e-components/spec-viewport.spec.ts:75 adds "phone-ai-menu.spec.ts"; the test at :196-218 fails when a spec on disk is not listed. The file is absent from docs/specs/phone-sheet-menu-keyboard.md:173-227.
Repro: Compare the diff's paths with docs/specs/phone-sheet-menu-keyboard.md:173-227.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

## Not verified

- claude-read: No unit, browser or type check was run; every statement about tests comes from reading them.
- claude-read: The mutation in R7 and the Escape sequence in R6 were not executed.
- claude-read: The scroller's actual scrollTop at the start of the AI browser cases was not measured.
- claude-read: The submodule was read from the working tree; its HEAD file matches the bumped commit, but a clean working tree there was not confirmed.
- claude-read: Simulator checks 5 (a row with a running job) and 6 (768px and wider) are recorded as pending in decisions.md.
- claude-read: Android Chrome and a physical device were not checked.
- claude-read: The ledger hash in docs/specs/INDEX.md was not recomputed.
- claude-verify: No test, build or browser was run; every conclusion comes from reading the code.
- claude-verify: No diff or git history could be read, so what the change added or removed is inferred from r1/product-files.txt, commit subjects and the files as they stand.
- claude-verify: The working tree was matched to the commit by the branch ref (83ae3f8e2) and the clean status only; that the commit's submodule pointer equals the checked-out addon commit 9a5ceda was not read from the commit itself.
- claude-verify: R6 was traced through the code and not reproduced in a browser.
- claude-verify: Behavior on a real iOS device, on Android Chrome and in the iOS app was not checked, and the simulator results in decisions.md were not repeated.
- claude-verify: I5 to I10, I12 and I13 belong to the already merged core change and were not re-checked.

TOTAL: 7 findings
