# Triage: r4

## Warnings

- R-5 ran at d988ef034242053eb9d446b1ed3b3c87d7a54ad9, and these files changed since: DESIGN.md; run R-5 again if any of them changes what a user sees

## Trajectory

This run:
- claude-read: There are three fix rounds on this branch, all in the browser tests and all on the same six Escape cases. acee9153b added the cases with an assertion that the menu is eventually gone. 699faf49e removed that assertion and replaced it with a read on the first frame after the key, which adds the prediction that the close is committed by then. b652c3492 adds no case and no product branch or state, but it adds a second timing prediction to the same helper: that an idle page has registered the menu's Escape entry. So the last two rounds each added one timing assumption to one test helper, and none was removed in this round. The second assumption is a precondition for pressing the key and does not correct the first. The test helper has been patched twice; the product design has not been patched by any round. The other commits in the range come from the merge of develop and are not fixes to this change.

Earlier runs:
- r2 / claude-read: There is one fix round so far, acee9153b. It adds six browser test cases (two for the AI menu, four for the file menu) and adds or removes no product branch, state or prediction, so the design is not being patched. The round does not fully do what it claimed: the outcome it asserts, that the menu is gone after Escape, is also produced by the sheet's existing collapse, so the cases do not isolate the menu's own Escape handling.
- r3 / claude-read: There are two fix rounds, both limited to the browser tests. The first, acee9153b, added six Escape cases that waited for the menu to be gone eventually. The second, 699faf49e, adds no case and no product branch or state. It removes that eventual-absence assertion from the same six cases and replaces it with a read on the first frame after the key. So both rounds touched the same assertion, but the second replaces the first's prediction instead of stacking another on it. It does what it claims, by reading, and the product design is not being patched.

C findings so far: 0

## Verdict

Verdict: PASS

Reasons:
- none

## Read coverage

Scope: fixes since 699faf49e495d01f894e458d4fce275cee48d8f8 (ordinal 4)

Product files:
- frontend/e2e-components/phone-ai-menu.spec.ts — full: Read the whole file.
- frontend/e2e-components/phone-sheet-menu.spec.ts — full: Read the whole file.
- frontend/e2e-components/spec-viewport.spec.ts — full: Read the whole file.

Test files:
- none

## Unspecified behavior, recorded

- claude-read: An Escape pressed in the task or two between a menu being drawn and its entry reaching the shortcut stack is not handled by the menu, so over a raised sheet only the sheet answers it.
  - F0 × I2 = 0, claude-read: It needs a key within milliseconds of the press that opened the menu, and the user would see the menu stay until the sheet has left and takes it away; this is older than the change and shared by every menu on the shortcut stack.
  - F0 × I2 = 0, claude-verify: It needs an Escape to land in the task or two between the opening press and the shortcut stack receiving the menu's entry, which no ordinary hand does; the user would see the raised sheet leave and take the menu with it, or on the resting strip would press Escape again.
- claude-read: When an AI offer arrives or is withdrawn while the phone AI menu is open, the bottom-anchored panel grows or shrinks and the rows above the change move by one row height.
  - F1 × I3 = 3, claude-read: Opening the AI menu before a section has finished loading, or just as its content arrives, moves the rows under the finger, so a tap at that moment can start a neighbouring generation job; already recorded and accepted in r1 to r3.
  - F2 × I3 = 6, claude-verify: The AI sections fetch again each time they mount and poll while a job runs, so opening the AI menu right after raising the sheet or just as a result lands moves the rows above the change by one row height, and a tap at that instant can start a neighbouring job.

## Findings

A: 0
B: 0
C: 0


## Not verified

- claude-read: No unit, browser or type check was run; that the cases no longer fail now and then is derived from reading, not from repeated runs.
- claude-read: That Chromium runs the idle callback only after React's queued tasks rests on knowledge of its scheduler and was not measured.
- claude-read: The React scheduling was read in the production build of react-dom; which build the fixture bundle uses was not checked.
- claude-read: The specs list was compared with the directory for the entries the merge added, not entry by entry for all of them.
- claude-read: The fix diffs supplied for this review were cut at 600000 bytes, so the end of the merge from develop was not read as a diff.
- claude-read: The develop changes brought in by the merge (press tracker, hover variants, panel motion, picture loading) were not reviewed here; they are outside the listed files.
- claude-read: The submodule was read from the working tree and its HEAD was not compared with the pinned commit.
- claude-read: The simulator checks recorded as pending in decisions.md (a running job's row, 768px and wider), Android Chrome and a physical device remain unchecked.
- claude-verify: No test, build, type check or browser was run; every conclusion comes from reading the code.
- claude-verify: No diff or git history was available; the scope of this round was taken from r4/change-files.txt and r4/scope.txt, and that the working tree equals b652c3492 rests on r4/head.txt and the status snapshot.
- claude-verify: The checked-out addons/intelligence commit was not matched to the submodule pointer of the reviewed commit.
- claude-verify: That the Escape cases no longer fail intermittently was not measured; the order of React's effects, the idle callback and the animation frame was inferred.
- claude-verify: How Radix and vaul answer Escape was not read in the installed packages.
- claude-verify: FileDetailContainer, useViewportHeight and useSheetHalfSnap were not read in this round, and I5 to I10, I12 and I13 were not checked again.
- claude-verify: How often an AI offer changes while the menu is open was estimated from SummarySection and SuggestedTagsSection, not measured.
- claude-verify: Behavior on iOS Safari, Android Chrome and a physical device was not checked.

TOTAL: 0 findings
