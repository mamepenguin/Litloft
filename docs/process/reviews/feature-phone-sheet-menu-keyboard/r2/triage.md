# Triage: r2

## Trajectory

This run:
- claude-read: Yes for the error message, no for the rest. Before the first review the message already had its own direction measurement and a compact override that forces it upward on the strip. Commit c41411b88 added a third layer, a remembered width (roomPx state) and a separate phone class and style branch. Commit 165b03bfa then added a measureRoom option to the shared hook, only to switch off the cost of the state the commit before it had added. Each step added a state or a condition to the same small box and none removed one, so the message's placement is being patched; R1 comes from that remembered width. The Edit fix in c41411b88 adds a second raise callback but reuses the existing tab request mechanism without new state or prediction; it handles the leftover request where Edit uses it and leaves the request itself in place for the strip's name. Commit 75bec70ac changes records only. No commit in this round removed a branch or a state from product code; the rewritten mini player test did remove a point search.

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
- frontend/e2e-components/fixtures/app.tsx — full: Both changed hunks: the import, and the whole ARRANGEMENTS table with App and the mount code (lines 2755 to the end).
- frontend/e2e-components/fixtures/inspectorResponsive.tsx — full: The only change is exporting one top-level constant; read with lines 1-80 around it.
- frontend/e2e-components/fixtures/phoneSheetMenu.tsx — full: Whole file.
- frontend/e2e-components/mini-player-box-phone.spec.ts — full: The changed test in full with its enclosing describe (lines 440 to the end), plus lines 1-260 for the helpers.
- frontend/e2e-components/phone-sheet-menu.spec.ts — full: Whole file.
- frontend/e2e-components/spec-viewport.spec.ts — full: Whole file.
- frontend/e2e-components/stubs/addons.ts — full: Whole file.
- frontend/e2e-components/stubs/fileActionsMenuSlot.tsx — full: Whole file.
- frontend/e2e-layout/file-actions-menu.spec.ts — full: Whole file.
- frontend/e2e-layout/fixtures/file-actions-menu.html — full: Whole file.
- frontend/src/components/FileActions.tsx — full: Whole file.
- frontend/src/components/FileDetail/FileActionRow.tsx — full: Whole file.
- frontend/src/components/FileDetail/FileDetailContainer.tsx — full: Whole file.
- frontend/src/components/FileDetail/FileDetailPresenter.tsx — full: Whole file.
- frontend/src/components/FileDetail/ShellLayout.tsx — full: Whole file.
- frontend/src/components/MobileInspectorSheet.tsx — full: Whole file.
- frontend/src/components/PhoneMenuSheet.tsx — full: Whole file.
- frontend/src/hooks/useAnchoredDirection.ts — full: Whole file.
- frontend/src/hooks/useViewportHeight.ts — full: Whole file.

Test files:
- frontend/src/__tests__/popup-dismissal.test.ts — full: Every changed hunk with its enclosing block, lines 60 to the end.
- frontend/src/components/__tests__/fileActionsMenuFixtureParity.test.tsx — full: Whole file.
- frontend/src/components/__tests__/phoneSheetKeyboard.test.tsx — full: Whole file.
- frontend/src/components/__tests__/phoneSheetMenu.test.tsx — full: Whole file.

## Unspecified behavior, recorded

- claude-read: When a move or rename from the phone menu fails, the message is drawn under the still-open dialog's blurred backdrop and disappears after three seconds, so the now fully visible refusal text, including the file name, still cannot be read unless the dialog is cancelled at once.
  - F1 × I4 = 4, claude-read: Triggered by a refused or failed move or rename; the user sees the dialog stay open without a readable reason. It is older than this change and already recorded in the first review and in decisions.md.
  - F1 × I4 = 4, claude-verify: Triggered when a move, or a rename for a reason other than a subtitle refusal, fails from the phone menu: the dialog stays open at z-50 with a blurred backdrop over the z-30 message, which is removed after 3 seconds, so the user sees that nothing happened but cannot read why unless they cancel at once.
- claude-read: Raising the sheet by the strip's file name after closing Find opens it on the tab used before Find, while Edit from the same strip opens it on Info.
  - F1 × I1 = 1, claude-read: Triggered by opening and closing Find from the resting strip and then tapping the name; the user sees the earlier tab instead of Info, one tap away from it. decisions.md records the same observation, and it is older than this change.
  - F1 × I1 = 1, claude-verify: Triggered when the user selects another tab, opens and closes Find on a phone, then taps the strip's file name: the sheet opens on the tab used before Find instead of Info, which is harmless and one tap away from Info.

## Findings

A: 0
B: 2
C: 0

### claude-read:R1 — bucket B, LOW, open

Claim: On a phone the error message's measured width (roomPx) survives after the message disappears, so a later, longer message is first drawn at the earlier message's maximum width and can stay on the narrow side of the button.
Impact: In the raised sheet, with the file menu button in the left half of the row, a short failure that fitted on the button's left side makes a following long refusal (a move refused because of a subtitle) appear as a tall column about 100px wide, although the other side has about 300px. The text is hard to read in its 3 seconds. It stays on screen.
Evidence: useAnchoredDirection.ts:124 keeps roomPx in state and nothing clears it when open becomes false (line 127 returns early). FileActions.tsx:362-366 applies maxWidth = roomPx - 8 on the new message's first render. The hook then measures that already limited box (line 137), so at line 163 panelRect.width is at most preferred - 8, flip is false, and line 167 stores the same narrow room again. Without the stale value the natural width would exceed preferred and the message would move to the wider side. decisions.md records the button at [64,108] in the raised video sheet on a 402px page, which gives rooms of 108px on one side and 338px on the other.
Repro: Static trace, not executed. Raised sheet, button wrapper at x 64-108: (1) a failure whose message is at most 108px wide ('Failed to move' is estimated at about 106px) does not flip and stores roomPx = 108; (2) after it disappears, in the same raised sheet, a move answers 409 subtitle_name_taken with a name. The box starts at maxWidth 100 and stays on the 108px side. Every e2e case raises exactly one message per page load, so none reaches this. A message that flipped the first time, or lowering and raising the sheet in between (the component remounts), avoids it.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Give the limit no memory: reset roomPx to null when the panel closes, or compute the side from the message's unconstrained width.

</details>

### claude-read:R2 — bucket B, LOW, open

Claim: The new refusal cases use a file name made of short words, so they stay green when the rule that breaks a long unbroken name (wrap-anywhere) is removed.
Impact: An ordinary subtitle name without spaces, such as a long name joined by underscores, could run out of the red box and off the phone screen again after a later edit, and no test would fail.
Evidence: FileActions.tsx:358 sets 'w-max wrap-anywhere'. The only refusal fixture is phoneSheetMenu.tsx:145, 'holidays/2026/Fixture clip with a long name.en.vtt'. Its longest unbroken piece, 'holidays/2026/Fixture', is 21 characters, about 125px at 12px text, which fits even half of a 320px screen. phone-sheet-menu.spec.ts:852-858 checks the box and scrollWidth <= clientWidth, which normal wrapping at spaces already satisfies. No other test renders this message below 768px with a name.
Repro: Thought mutation, not executed: change 'w-max wrap-anywhere' to 'w-max' at FileActions.tsx:358. The nine 'a refusal that names a file fits' cases are expected to stay green, because every word fits the box.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Make the fixture's name one long unbroken token (for example underscores instead of spaces) in the existing refusal cases; no new test is needed.

</details>

## Not verified

- claude-read: No test, build or browser was run; every finding and every mutation result comes from reading the code.
- claude-read: The pixel widths of 'Failed to move' and of the fixture's longest word were estimated from character counts and one recorded measurement, not measured.
- claude-read: I10 and the iOS keyboard behavior were not checked independently; only the recorded R-5 notes were read, not the screenshots.
- claude-read: I11 and the AI menu in addons/intelligence are not part of this commit and were not examined.
- claude-read: vaul's source and the installed Tailwind version were not read; wrap-anywhere was seen in the checked-out fixture stylesheet and in other components only.
- claude-read: Android Chrome's resize path (I9) was not checked on a device.
- claude-read: The author's statement that the rewritten back-link case fails when the press is let through was not reproduced.
- claude-verify: No test, build, browser or simulator was run; both confirmations come from reading the code.
- claude-verify: Rendered text widths were estimated from character widths and the rectangles recorded in decisions.md, including the width of 'Failed to move' used in R1.
- claude-verify: The wrap-anywhere mutation described in R2 was not executed.
- claude-verify: The git diff could not be read, so what this change introduced versus what existed before was not checked.
- claude-verify: The working tree was read as the commit under review, based on the reported status and r2/head.txt; the checkout itself could not be confirmed with git.
- claude-verify: iOS keyboard behavior (I8, I10, I13) was not checked independently; only the recorded R-5 notes were read.
- claude-verify: The AI menu (I11, SPEC-ADDON-215) and Android Chrome behavior were not examined.
- claude-verify: MobileInspectorSheet.tsx, PhoneMenuSheet.tsx and useViewportHeight.ts were not read in this verification.

TOTAL: 2 findings
