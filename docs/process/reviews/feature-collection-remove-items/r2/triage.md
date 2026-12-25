# Triage: r2

## Trajectory

This run:
- claude-read: There is one code fix round (83c5ea9d6); 6e074de01 is described as recording the review run. That round adds state of the same kind the original already had. The original guards late answers with clockRef, pendingRef, succeededRef, removingRef and keyRef; the round adds a selection session (state plus ref) and dialogStepRef, a second use of runningRef for Move, a name stored beside the created collection id, and an Enter condition. So yes, for late answers the design is being patched: each case gets its own token, and the cases without one remain (CR2-1 and CR2-4). They share one cause, that a Tag run does not lock the bar as Trash and now Move do; one shared in-flight guard would replace several of these tokens. The round also removed things: four copies of the selection reset became one endSelection, and the sort by a stale position is gone, although its replacement putBack infers the place from a snapshot and fails for overlapping failures (CR2-2). With only one fix round, a pattern across rounds cannot be shown yet.

Earlier runs:
- none

C findings so far: 0

## Verdict

Verdict: FAIL

Reasons:
- open finding claude-read:CR2-1 is bucket A or BLOCKER

## Read coverage

Scope: full (ordinal 2)

Product files:
- backend/app/routers/collections.py — full: Read the whole file.
- backend/app/schemas.py — full: Read the only changed hunk, the whole new request class, with its neighbours and the id pattern.
- frontend/e2e-components/collection-remove-bar.spec.ts — full: Read the whole file.
- frontend/e2e-components/fixtures/app.tsx — full: Read both changed hunks (an import and two table entries) with surrounding lines; the rest of the file was not read.
- frontend/e2e-components/fixtures/collectionRemove.tsx — full: Read the whole file.
- frontend/e2e-components/spec-viewport.spec.ts — full: Read the whole file.
- frontend/src/components/CollectionDetail.tsx — full: Read the whole file.
- frontend/src/components/CollectionItemsPane.tsx — full: Read the whole file.
- frontend/src/components/CollectionPicker.tsx — full: Read the whole file.
- frontend/src/components/FileContextMenu.tsx — full: Read the whole file.
- frontend/src/components/FileGrid.tsx — full: Read the whole file.
- frontend/src/components/FileList.tsx — full: Read the whole file.
- frontend/src/components/SelectionBar.tsx — full: Read the whole file.
- frontend/src/components/collection/useCollectionPage.ts — full: Read the whole file.
- frontend/src/hooks/useFileMenuItems.ts — full: Read the whole file.
- frontend/src/lib/api.ts — full: Read the only changed hunk with its whole function and the neighbouring collection functions.
- frontend/src/messages-core/en.json — full: Read the changed hunks with the whole collection block.
- frontend/src/messages-core/ja.json — full: Read the changed hunks with the whole collection block.
- frontend/src/test/setup.ts — full: Read the whole file.

Test files:
- backend/tests/test_api_collections.py — full: Read every changed hunk, including the whole new test class, in the supplied diff.
- backend/tests/test_sidebar_change_events.py — partial: Read the changed hunks in the supplied diff and, by search excerpts, the start of the test functions that consume the case table.
- frontend/src/components/__tests__/CollectionDetail.collectionActions.test.tsx — full: Read the only changed hunk, one line of the API mock, in the supplied diff.
- frontend/src/components/__tests__/CollectionDetail.queue.test.tsx — partial: Read the changed hunk in the supplied diff; the rest of the enclosing answer function was not opened.
- frontend/src/components/__tests__/CollectionDetail.queueState.test.tsx — full: Read the only changed hunk, one line of the API mock, in the supplied diff.
- frontend/src/components/__tests__/CollectionDetail.removeItems.actions.test.tsx — full: New file, read in the supplied diff, with the fix commit's additions.
- frontend/src/components/__tests__/CollectionDetail.removeItems.bulk.test.tsx — full: New file, read in the supplied diff, with the fix commit's additions.
- frontend/src/components/__tests__/CollectionDetail.removeItems.single.test.tsx — full: New file, read in the supplied diff, with the fix commit's additions.
- frontend/src/components/__tests__/CollectionDetail.test.tsx — partial: Read the changed hunks in the supplied diff; the rest of the file was not opened.
- frontend/src/components/__tests__/CollectionItemsPane.test.tsx — full: Read the only changed hunk, which holds the whole changed test, in the supplied diff.
- frontend/src/components/__tests__/CollectionPicker.removeItems.test.tsx — full: New file, read in the supplied diff, with the fix commit's addition.
- frontend/src/components/__tests__/helpers/collectionRemoveServer.ts — full: New file, read in the supplied diff.
- frontend/src/components/__tests__/noHorizontalScrollFixtureParity.test.tsx — full: Read the only changed hunk, one line of the API mock, in the supplied diff.

## Unspecified behavior, recorded

- claude-read: After the picker creates a collection and the add fails, changing the name and pressing Create makes a second collection and leaves the first one behind empty.
  - F0 × I2 = 0, claude-read: It needs an add failure right after a successful create followed by a name edit; the user later finds an empty collection and can delete it.
  - F1 × I3 = 3, claude-verify: Needs an add request to fail right after the picker created the collection and the user to change the name before retrying; an extra empty collection is then left in the sidebar and can be deleted.
- claude-read: The Move dialog can be cancelled while its move is running; the move continues, and when it ends it clears or replaces the selection made since.
  - F1 × I3 = 3, claude-read: Cancelling during a slow move does not stop it, so the files still move and a newer selection in the same mode disappears.
  - F1 × I4 = 4, claude-verify: Cancelling the Move dialog during a slow move of many or large files suggests the move stopped, but the files still move and the selection made since is cleared or replaced.
- claude-read: A Tag run whose selection mode has ended still shows its left-out and refused-files toasts, although no refused file is then selected.
  - F1 × I2 = 2, claude-read: Leaving selection mode during a slow tag run gives a later count of untagged files without showing which ones they were.
  - F1 × I2 = 2, claude-verify: Leaving selection mode while a Tag run is still out shows a true but late toast about refused or left-out files, with none of them selected.
- claude-read: A selected file that is already in the chosen destination folder is counted as could not be moved and stays selected.
  - F2 × I3 = 6, claude-read: A collection mixes files from several folders, so a move into a folder that already holds one of them reports a failure for a file that is where the user wanted it.
  - F2 × I2 = 4, claude-verify: Moving a selection gathered from several folders into a folder that already holds one of them gets a 409 for that file (fileops.py:673), so a toast says it could not be moved and it stays selected although it is already there.

## Findings

A: 1
B: 3
C: 0

### claude-read:CR2-1 — bucket A, LOW, open

Claim: A Tag run from the collection bar that finishes after the viewer has opened or confirmed the Remove dialog closes that dialog, and if the removal then fails no error is shown.
Impact: With a slow tag run (several batches, or Markdown files that are rewritten), a user who closes the tag field, presses Remove and confirms sees the dialog vanish mid-removal. If that removal fails, the files are still in the collection, the selection is gone and nothing says so.
Evidence: frontend/src/components/SelectionBar.tsx:367-406: handleBatchTag sets neither runningRef nor running, so the field's cancel button and then Remove stay usable while tag requests are out; on success it calls onClear (400). frontend/src/components/collection/useCollectionPage.ts:271-273: clearSelection only compares the session, which opening or confirming the dialog does not advance (325-329, 337-346), so endSelection (171-179) runs: it sets removingRef to false, drops the dialog and bumps dialogStepRef. The removal's catch branch then finds dialogUntouched() false (361) and skips the error line, and no toast replaces it.
Repro: Traced by reading, not executed. Select a file, open Tag, type a tag, press Apply with PUT /files/batch/tags held; press the field's cancel button, press Remove, confirm with POST items/remove held; release the tag answer with no errors: the dialog closes and selection mode ends while the removal is pending. Answer the removal with 500: no message is shown. No test combines a pending tag run with the Remove dialog.
Introduced: introduced
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> Give the collection-mode Tag run the same in-flight guard as Move (runningRef and running), so the bar's other actions wait for it.

</details>

### claude-read:CR2-2 — bucket B, LOW, open

Claim: When two single removals overlap and both fail, putBack can restore the files in the wrong relative order, because the later removal's snapshot no longer contains the earlier removed file.
Impact: With the server unreachable, removing two neighbouring files from the top down puts them back swapped when the re-read fails too. The wrong order stays on screen, and a later Move up or Move down would save it.
Evidence: frontend/src/components/collection/useCollectionPage.ts:284-297 takes `current` after the first optimistic removal, and 30-42 places the file after the last item that preceded it in that snapshot. The first removed file is missing from the snapshot, so it does not count as earlier. The sort by position that commit 83c5ea9d6 replaced restored this case correctly when no reorder had been made.
Repro: Traced by reading, not executed. Items a, b, c; remove a, then b, before either answers. Snapshot for a is [a,b,c], for b is [b,c]. a fails: [c] becomes [a,c]. b fails: nothing preceded b in its snapshot, so it is inserted at index 0, giving [b,a,c]. With the re-read failing this remains. The tests cover overlapping successes and one failed removal at a time, never two failures.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Decide the place from an order that still includes files with a pending removal, for example by keeping pending files in the list and hiding them when drawing.

</details>

### claude-read:CR2-3 — bucket B, LOW, open

Claim: The collection-mode Tag run has no in-flight guard, so pressing Enter or Apply twice sends every batch twice and shows the left-out toast and the refused-files toast twice.
Impact: A double press on a slow tag run shows the same count messages twice. The stored tags are unaffected, because tagging is additive.
Evidence: frontend/src/components/SelectionBar.tsx:367-406 never checks or sets runningRef, and `running` stays false, so the input and Apply (818, 823, 835) remain enabled during the run. showLeftOut (389) and the tagSkipped toast (391) are called unconditionally by each run; only onClear and onSelectOnly are session-gated. The fix commit added this guard to Move only (296-298).
Repro: Traced by reading, not executed. Select one normal and one Missing file, open Tag, type a tag, press Enter twice with the first PUT held: two PUT requests go out and two left-out toasts appear. No test presses Apply or Enter twice.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Same guard as CR2-1.

</details>

### claude-read:CR2-4 — bucket B, LOW, open

Claim: The session token advances only when selection mode ends, so a Tag or Move run whose selection the viewer has since changed inside the same mode still clears or replaces the new selection.
Impact: A user who applies a tag to a slow batch and meanwhile unticks those files and picks others loses the new selection when the answer arrives, or sees it replaced by the refused files.
Evidence: frontend/src/components/collection/useCollectionPage.ts:171-179 is the only place that increments sessionRef; 271-280 compare only that. Toggling files (toggle) and unticking the last one, which unmounts the bar (frontend/src/components/CollectionDetail.tsx:649) but keeps the mode on, do not advance it. Cards stay clickable during a Tag run, and during a Move once its dialog is cancelled, which frontend/src/components/SelectionBar.tsx:772 allows while running.
Repro: Traced by reading, not executed. In selection mode select a1, Apply a tag with the answer held, click a1 to untick it, click b2 and c3, then answer with no errors: onClear passes the session check and ends the mode. The I8 test in CollectionDetail.removeItems.actions.test.tsx leaves only through Deselect, which advances the session.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

## Not verified

- claude-read: No test, type check, lint or build was run; every repro is derived from reading.
- claude-read: The bar's geometry (I10) was not measured in a browser.
- claude-read: Whether every supported browser has Array.prototype.findLastIndex, which useCollectionPage.ts uses and no other file in src does.
- claude-read: Whether the whole Vitest suite passes with the plural change in src/test/setup.ts.
- claude-read: Whether Next.js remounts the page when the collection id in the URL changes.
- claude-read: Whether an aborted removal request still reaches the backend through the proxy.
- claude-read: docs/reference/api.md and docs/user-guide/playlists-favorites.md were seen only in the diff.
- claude-verify: Nothing was executed; all confirmations come from reading the code.
- claude-verify: The claim in CR2-2 about the behavior before commit 83c5ea9d6 was not checked, because git history was not available.
- claude-verify: Test coverage was judged from test titles only; test bodies were not read.
- claude-verify: The I10 layout at 375px and 640px was not measured.
- claude-verify: The working tree was read and assumed to equal commit 6e074de01, as the git status shows only an untracked review directory.
- claude-verify: The file menu, grid, list, pane, message files and documentation were not reviewed.

TOTAL: 4 findings
