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
- open finding claude-read:R1 is bucket A or BLOCKER
- open finding claude-read:R2 is bucket A or BLOCKER

## Read coverage

Scope: full (ordinal 1)

Product files:
- frontend/e2e-components/fixtures/app.tsx — full: Both changed hunks, with the enclosing ARRANGEMENTS table and the App function.
- frontend/e2e-components/fixtures/inspectorResponsive.tsx — full: The only change is exporting one constant; read with the file's header and imports.
- frontend/e2e-components/fixtures/phoneSheetMenu.tsx — full: Whole new file.
- frontend/e2e-components/mini-player-box-phone.spec.ts — full: The changed test in full, plus the tests before it from line 500.
- frontend/e2e-components/phone-sheet-menu.spec.ts — full: Whole new file, read from the diff.
- frontend/e2e-components/spec-viewport.spec.ts — full: Whole file.
- frontend/e2e-components/stubs/addons.ts — full: Whole file.
- frontend/e2e-components/stubs/fileActionsMenuSlot.tsx — full: Whole new file, read from the diff.
- frontend/e2e-layout/file-actions-menu.spec.ts — full: Whole file.
- frontend/e2e-layout/fixtures/file-actions-menu.html — full: Whole file.
- frontend/src/components/FileActions.tsx — full: Whole file.
- frontend/src/components/FileDetail/FileActionRow.tsx — full: Whole file.
- frontend/src/components/FileDetail/FileDetailContainer.tsx — full: Whole file.
- frontend/src/components/MobileInspectorSheet.tsx — full: Whole file.
- frontend/src/components/PhoneMenuSheet.tsx — full: Whole new file.
- frontend/src/hooks/useViewportHeight.ts — full: Whole file.

Test files:
- frontend/src/__tests__/popup-dismissal.test.ts — full: All changed hunks with their enclosing blocks, lines 60 to the end.
- frontend/src/components/__tests__/fileActionsMenuFixtureParity.test.tsx — full: Whole file.
- frontend/src/components/__tests__/phoneSheetKeyboard.test.tsx — full: Whole new file, read from the diff.
- frontend/src/components/__tests__/phoneSheetMenu.test.tsx — full: Whole new file, read from the diff.

## Unspecified behavior, recorded

- claude-read: When a rename or move from the phone menu fails, the message is drawn under the still-open dialog's blurred backdrop for three seconds, so it is on screen but not readable.
  - F1 × I4 = 4, claude-read: Triggered by a failed rename or move, for example on a read-only drive; the user sees the dialog stay open without a readable reason. It is older than this change and already recorded in decisions.md.
  - F1 × I4 = 4, claude-verify: Triggered when a move, or a rename for a reason other than a subtitle refusal, fails from the phone menu: the dialog stays open at z-50 with a blurred backdrop over the z-30 message, which disappears after 3 seconds, so the user sees the action not happen but cannot read why unless they cancel the dialog at once.

## Findings

A: 2
B: 3
C: 0

### claude-read:R1 — bucket A, MEDIUM, open

Claim: Edit from the resting strip raises the sheet without selecting the Info tab, so a tab request left over from closing Find opens the sheet on another tab and the title field is hidden.
Impact: On a phone, a user who last left the sheet on Pages, Related or Chapters, then opened and closed Find from the resting strip, chooses Edit and gets a sheet at half showing that other tab. No editor is visible, which is the symptom SPEC-CORE-217 was meant to remove.
Evidence: FileDetailContainer.tsx:319-322 calls only startEditing() and raiseSheet(); nothing requests the Info tab. useFindInFile.ts:307-315 closeFind emits requestTab(remembered), where remembered is the last tab the sheet reported (line 290; the report is not cleared when the sheet is lowered). ShellLayout.tsx:383-385 copies that into tabRequest in the same passive-effect flush in which FileDetailShell.tsx:315-317 puts the sheet back to peek, so InspectorShell unmounts before it can retire the request. The next InspectorShell mount applies it at InspectorShell.tsx:94-105 (setActiveId(selectRequest.tabId), after the reset to the first tab). The header holding MetadataEditor is drawn only in the info panel (InspectorShell.tsx:253), and other panels are hidden (line 242).
Repro: Static trace, not executed. On a phone-width PDF page with the intelligence addon: raise the sheet, select Pages, lower the sheet; press Find in the header (the sheet rises on Find); close Find (the sheet returns to the strip); open the strip's menu and choose Edit. Expected by the trace: the sheet is at half on Pages and the title input is in a hidden panel. The I6 tests in phone-sheet-menu.spec.ts only choose Edit on a freshly loaded page, so they stay green.
Introduced: introduced
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> Have the strip's Edit also request the info tab (or drop any pending tab request) when it raises the sheet, and add an I6 case that leaves the sheet on another tab, opens and closes Find, then chooses Edit.

</details>

### claude-read:R2 — bucket A, MEDIUM, open

Claim: A move refused because of a subtitle file shows a one-line, non-wrapping message that is wider than a phone screen, so its rectangle extends past the screen edge.
Impact: On a phone, moving a video whose subtitle name already exists in the destination shows a message whose beginning is cut off at the left from the strip, or whose end is cut off from the raised sheet, so the reason or the file name cannot be read.
Evidence: FileActions.tsx:184 sets the error to subtitleFailure(...), which appends every named file (subtitleErrors.ts:51-58). The English text is 'A subtitle with that name is already in the destination.' (messages-core/en.json:596) followed by drive-relative paths; the backend returns those names for a single move (fileops.py:551-558, called at 678). The box is 'absolute whitespace-nowrap ... text-xs' with no max width (FileActions.tsx:354). On the strip the trigger's right edge is about 16px from the screen edge, leaving about 359px at a 375px width, while the English sentence plus a short path is roughly 75 characters, about 450px. useAnchoredDirection only chooses a side and cannot make it fit.
Repro: Static calculation, not executed. At 375px, choose Move from the strip's menu for a video with clip.en.vtt into a folder that already holds a different clip.en.vtt; the API answers 409 subtitle_name_taken with names. The I12 e2e cases only exercise a 500 answer, which gives the short 'Failed to move', so they do not reach this text.
Introduced: pre-existing
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> Below 768px let the message wrap within a max width of the viewport less its margins, and add an I12 case whose move answer is a 409 with a subtitle code and a name.

</details>

### claude-read:R3 — bucket B, LOW, open

Claim: The rewritten SPEC-CORE-200 I9 file-menu test taps a point chosen to have no link, button, input, iframe or video under it, so its 'no navigation' assertion passes even if the click is not swallowed; this spec file is also outside the declared touch points.
Impact: A regression that lets the dismissing tap through would not be caught here. The only remaining check for the mini player is a stand-in anchor in the phone-sheet fixture, not the real box.
Evidence: mini-player-box-phone.spec.ts:590-614 skips any hit matching closest('a,button,input,iframe,video') and then asserts that the router call count did not change. The earlier version tapped a point of the box itself. phoneSheetMenu.tsx:224-230 draws the I3 'phone mini player' as a plain fixed anchor at the top of the page. The file does not appear in the spec's Touch points section.
Repro: Thought mutation, not executed: remove swallowTheClickThisPressProduces(e) from DismissScrim.tsx:117. The menu still closes and the tapped element has no click target that navigates, so this test stays green. The link and button cases of I3 in phone-sheet-menu.spec.ts would go red.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Tap a point over a page link or button outside the panel, or drop the navigation claim from this test and keep the coverage assertion.

</details>

### claude-read:R4 — bucket B, INFO, open

Claim: The diff changes frontend/src/components/FileDetail/FileActionRow.tsx and adds a compact prop to FileActions, and FileActionRow.tsx is not in the declared touch-point list.
Impact: No user-visible harm; the plan did not name a product file that the error-direction rule for the strip now depends on.
Evidence: FileActionRow.tsx:104 passes compact={compact}; FileActions.tsx:60-64 and 108 use it to force the message upward. The touch points describe the error message only as measuring its own direction.
Repro: Compare the diff's product files with the spec's Touch points section.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:R5 — bucket B, INFO, open

Claim: The diff changes end-to-end test scaffolding that is not in the declared touch-point list: the fixtures app.tsx, inspectorResponsive.tsx and phoneSheetMenu.tsx, the stubs addons.ts and fileActionsMenuSlot.tsx, and spec-viewport.spec.ts.
Impact: None for a user; a reader of the plan would not expect shared fixtures to change.
Evidence: app.tsx:128 and 2951 register the new arrangements, inspectorResponsive.tsx exports WEBM_BASE64, stubs/addons.ts:32 adds a slot component, and spec-viewport.spec.ts:74 lists the new spec. The touch points name only phone-sheet-menu.spec.ts for this directory.
Repro: Compare the diff's file list with the spec's Touch points section.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

## Not verified

- claude-read: No test, build or browser was run; every finding is from reading the code.
- claude-read: I10 on a real iOS device or simulator; only the author's R-5 notes were read, not the screenshots.
- claude-read: I11 and SPEC-ADDON-215: the AI menu change is not part of this commit.
- claude-read: Android Chrome behavior with interactiveWidget resizes-content.
- claude-read: vaul's compiled source was not read; only the repository's patch and the calling code were.
- claude-read: The exact pixel width of the subtitle refusal message was estimated, not measured.
- claude-verify: No test, build or browser was run; every result comes from reading the code at the checked-out commit.
- claude-verify: The rendered pixel width of the subtitle refusal message in R2 was estimated from character count, not measured.
- claude-verify: The git diff was not readable, so which files changed is taken from r1/product-files.txt, and the earlier version of the SPEC-CORE-200 I9 test in R3 was not seen.
- claude-verify: I10 and the rest of the iOS keyboard behavior were not checked independently; only the recorded R-5 notes were read.
- claude-verify: I11 and the AI menu in addons/intelligence were not examined.
- claude-verify: Android Chrome behavior for I9 was not checked.

TOTAL: 5 findings
