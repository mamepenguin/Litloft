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
- open finding claude-read:CR-1 is bucket A or BLOCKER
- open finding claude-verify:V-1 is bucket A or BLOCKER
- open finding claude-verify:V-2 is bucket A or BLOCKER

## Read coverage

Scope: full (ordinal 1)

Product files:
- backend/app/routers/collections.py — full: Read the whole file.
- backend/app/schemas.py — full: Read the changed hunk with its whole class and the neighbouring collection request classes.
- frontend/e2e-components/collection-remove-bar.spec.ts — full: Read the whole file.
- frontend/e2e-components/fixtures/app.tsx — full: Read both changed hunks (an import and two entries in the ARRANGEMENTS table) with surrounding lines; the rest of the file was not read.
- frontend/e2e-components/fixtures/collectionRemove.tsx — full: Read the whole file.
- frontend/e2e-components/spec-viewport.spec.ts — full: Read the changed hunk with the enclosing list and the test that uses it.
- frontend/src/components/CollectionDetail.tsx — full: Read the whole file.
- frontend/src/components/CollectionItemsPane.tsx — full: Read the whole file.
- frontend/src/components/CollectionPicker.tsx — full: Read the whole file.
- frontend/src/components/FileContextMenu.tsx — full: Read the whole file.
- frontend/src/components/FileGrid.tsx — full: Read the whole file.
- frontend/src/components/FileList.tsx — full: Read the whole file.
- frontend/src/components/SelectionBar.tsx — full: Read the whole file.
- frontend/src/components/collection/useCollectionPage.ts — full: Read the whole file.
- frontend/src/hooks/useFileMenuItems.ts — full: Read the whole file.
- frontend/src/lib/api.ts — full: Read the changed hunk with its whole function and the neighbouring collection functions.
- frontend/src/messages-core/en.json — full: Read the changed hunks with the whole collection block.
- frontend/src/messages-core/ja.json — full: Read the changed hunks with the whole collection block.
- frontend/src/test/setup.ts — full: Read the whole file.

Test files:
- backend/tests/test_api_collections.py — full: Read every changed hunk, including the whole new test class, in the supplied diff.
- backend/tests/test_sidebar_change_events.py — partial: Read the changed hunks in the supplied diff; the test functions that consume the case table were not opened.
- frontend/src/components/__tests__/CollectionDetail.collectionActions.test.tsx — full: Read the only changed hunk, one line of the API mock, in the supplied diff.
- frontend/src/components/__tests__/CollectionDetail.queue.test.tsx — partial: Read the changed hunk in the supplied diff; the rest of the enclosing answer function was not opened.
- frontend/src/components/__tests__/CollectionDetail.queueState.test.tsx — full: Read the only changed hunk, one line of the API mock, in the supplied diff.
- frontend/src/components/__tests__/CollectionDetail.removeItems.actions.test.tsx — full: New file, read in the supplied diff.
- frontend/src/components/__tests__/CollectionDetail.removeItems.bulk.test.tsx — full: New file, read in the supplied diff.
- frontend/src/components/__tests__/CollectionDetail.removeItems.single.test.tsx — full: New file, read in the supplied diff.
- frontend/src/components/__tests__/CollectionDetail.test.tsx — partial: Read the changed hunks in the supplied diff; the rest of the file was not opened.
- frontend/src/components/__tests__/CollectionItemsPane.test.tsx — full: Read the only changed hunk, which contains the whole changed test, in the supplied diff.
- frontend/src/components/__tests__/CollectionPicker.removeItems.test.tsx — full: New file, read in the supplied diff.
- frontend/src/components/__tests__/helpers/collectionRemoveServer.ts — full: New file, read in the supplied diff.
- frontend/src/components/__tests__/noHorizontalScrollFixtureParity.test.tsx — full: Read the only changed hunk, one line of the API mock, in the supplied diff.

## Unspecified behavior, recorded

- claude-read: A selected file that is already in the chosen destination folder is counted as 'could not be moved' and stays selected.
  - F2 × I2 = 4, claude-read: A collection mixes files from several folders, so moving a selection into a folder that already holds one of them gives a not-moved toast for a file that is where the user wanted it.
  - F2 × I3 = 6, claude-verify: Moving a selection that spans folders into a folder that already holds one of the files shows it as 'could not be moved' and leaves it selected, which is misleading but harmless.
- claude-read: A Move from the collection bar gives no notice when a video moved but its subtitle files could not follow.
  - F0 × I5 = 0, claude-read: It needs a subtitle file that fails to move after its video did, which ordinary use does not produce; the user would see a clean success.
  - F1 × I6 = 6, claude-verify: Name conflicts are refused before the move, so only a disk-level failure on a subtitle file triggers it, and the video then silently loses its subtitles with no message.
- claude-read: After the picker creates a collection and the add fails, editing the name and pressing Create adds to the collection created under the first name.
  - F0 × I4 = 0, claude-read: It needs an add failure straight after a successful create followed by a name edit; the files then land in a differently named collection.
  - F1 × I4 = 4, claude-verify: It needs an add failure right after a create and then an edited name, and the files land in a collection with the first name, which the user can see and rename.
- claude-read: Leaving the collection page aborts a removal request that is still in flight, and no message is shown if it did not take effect.
  - F1 × I3 = 3, claude-read: Removing a file and leaving within the request's short life may leave the file in the collection; the user finds it there later and removes it again.
  - F1 × I3 = 3, claude-verify: Leaving the page within moments of removing a file cancels the request, and in the rare case it had not reached the server the file is still in the collection on the next visit.
- claude-read: When both a single removal and its re-read fail after a reorder on the page, the list is shown in the order before the reorder.
  - F0 × I5 = 0, claude-read: It needs a reorder on the page and then two failed requests in a row; the user sees an old order that a later reorder would save.
  - F1 × I2 = 2, claude-verify: It needs a reorder on the page followed by a removal and a re-read that both fail, and the list shows the old order until the next successful read while the stored order is right.
- claude-verify: While a Move from the collection bar is running, the dialog can be cancelled although the move continues, and when it ends it clears or replaces whatever selection the user has made since.
  - F1 × I3 = 3, claude-verify: Triggered by cancelling the move dialog during a slow move; the files still move and a newer selection disappears.
  - single-scored

## Findings

A: 3
B: 6
C: 0

### claude-read:CR-1 — bucket A, MEDIUM, open

Claim: The collection-mode Move has no in-flight guard, so a second press of Move here while the first request is out starts a second run that reports files as not moved, and selects them, although they did move.
Impact: A user who double-clicks Move here, or presses it again because a slow move shows no progress, sees '{count} files could not be moved' and has files selected that are in fact already in the destination folder.
Evidence: frontend/src/components/SelectionBar.tsx:294-322: handleBatchMove in collection mode checks and sets neither runningRef nor running, and closes the dialog only after every batch has answered. frontend/src/components/MoveDialog.tsx:226-231: Move here is disabled only when the target equals the current path, and there is no busy prop. backend/app/services/fileops.py:669-674: a file whose target path already exists, which is the case once the first run has moved it, answers 409 'File already exists at target'; backend/app/routers/files.py:424-429 returns that as an errors entry. SelectionBar.tsx:302-317 turns each entry into failed, shows the notMoved toast and calls onSelectOnly(failed). The first run's onClear has by then set selecting to false (useCollectionPage.ts:251-256), so the ids re-enter the selection while the mode is off.
Repro: Derived by reading, not executed. Select two movable files on a collection page, open Move, choose another folder and click Move here twice before the first answer. Expected per I12: both files move, nothing is selected and no not-moved toast appears. By the code: the second PUT gets 409 for the files the first moved, the toast gives their number and onSelectOnly re-selects them. No test in CollectionDetail.removeItems.actions.test.tsx presses Move here a second time; the existing second-confirm test (SelectionBar.batchRun.test.tsx:251) covers runBatch only.
Introduced: introduced
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> Return early from the collection-mode Move while a run is in flight, using a ref as runBatch does, and add a test that presses Move here twice with the first answer held.

</details>

### claude-verify:V-1 — bucket A, LOW, open

Claim: The re-read that follows a failed bulk removal overwrites the ids of whatever remove dialog is open when it answers, so a dialog cancelled and reopened with a different selection is switched back to the files of the failed attempt.
Impact: If the re-read is slow, the viewer can cancel, choose other files, press Remove again, and then confirm a dialog that now targets the earlier files. Files that are no longer selected leave the collection and the chosen ones stay. Only the count in the dialog text could reveal it.
Evidence: frontend/src/components/collection/useCollectionPage.ts:337-358: the catch branch clears removingRef and enables the dialog before `await reload()`, then runs setRemoveDialog(previous => previous && !previous.removing ? {...previous, ids: left} : previous), where left comes from the failed attempt's targetIds. Nothing ties the update to the dialog instance that failed. closeRemoveDialog (308-311) and openRemoveDialog (303-306) are both usable during that wait. The left.length === 0 branch at 350-354 likewise closes any open dialog and clears the current selection, even when a retry is already running.
Repro: Traced by reading, not run: make POST items/remove fail for [a,b] and hold the following GET; press Cancel, deselect a and b, select c, press Remove (dialog ids = [c]); release the GET; the dialog ids become [a,b]; Confirm sends [a,b].
Introduced: introduced
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> Give each dialog opening a token and apply the re-read's result only when the same opening is still current.

</details>

### claude-verify:V-2 — bucket A, LOW, open

Claim: A Tag or Move run from the collection bar that finishes with refused files after the mode has ended puts those files back into the selection while selection mode is off.
Impact: The selection holds hidden files with no bar shown. A later Cmd/Ctrl+click turns the mode on with those files already selected as well as the clicked one, so the next bulk action covers more files than the viewer picked.
Evidence: frontend/src/components/SelectionBar.tsx:315-317 (Move) and 380-382 (Tag) call onSelectOnly after their awaits with no check that the bar is still mounted; only runBatch checks an abort signal (258). onSelectOnly is the raw `replace` (frontend/src/components/collection/useCollectionPage.ts:388), which does not look at `selecting`. Opening a file clears the mode and selection at useCollectionPage.ts:181-187, and the hook stays alive after the bar unmounts (CollectionDetail.tsx:649). handleMetaSelect (232-238) toggles onto the existing selection without clearing it.
Repro: Traced by reading, not run: select files, Apply a tag with the batch/tags response held, click a file in the left pane (the mode ends), then answer with one refused id; selectedIds becomes that id while selecting is false.
Introduced: introduced
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> Ignore onSelectOnly from a run whose selection session has ended.

</details>

### claude-read:CR-2 — bucket B, MEDIUM, open

Claim: The collection-mode Move discards the server's sidecar_errors, so a video that moved without its subtitles is reported as a plain success.
Impact: After moving videos from the collection bar the user is not told that some subtitle files stayed behind; the same move from a folder's bar or from the file's own menu shows 'Some subtitles could not be moved' with the names.
Evidence: frontend/src/components/SelectionBar.tsx:300-307 reads only answer.errors. The folder and Inbox path collects answer.sidecar_errors at lines 331 and 336 and shows sidecarErrorMessage at 344-346. backend/app/services/fileops.py:726-728 fills the list for a move that otherwise succeeded, and backend/app/routers/files.py:445 returns it.
Repro: By reading: answer PUT /api/files/batch/move with {moved:1, errors:[], sidecar_errors:['movie.ja.srt']} on the collection page. No toast is shown, the selection clears and the dialog closes. No collection-page test uses a non-empty sidecar_errors, so the suite passes. Not executed.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Collect sidecar_errors across the batches and show sidecarErrorMessage as the folder path does.

</details>

### claude-read:CR-5 — bucket B, LOW, open

Claim: After a failed single removal the item is put back by sorting on position, but a reorder made on the page leaves the local position values stale, so the whole list returns to its order before the reorder.
Impact: With the server unreachable, a user who had reordered the collection and then fails to remove a file sees the earlier order. The next Move up or Move down sends that displayed order and overwrites the saved one.
Evidence: frontend/src/components/collection/useCollectionPage.ts:288-293 sorts every item by position. frontend/src/components/CollectionDetail.tsx:257-269 and 281-293 swap array entries without updating position and ignore the reorder response. The re-read at useCollectionPage.ts:297 corrects the order only when it succeeds, and lines 148-150 keep the state when it fails.
Repro: By reading: load a, b, c; Move c up, which succeeds and shows a, c, b; make the remove POST and the detail GET fail; remove a. The restored list is sorted by the stale positions and shows a, b, c. The 're-read fails' case in CollectionDetail.removeItems.single.test.tsx does not reorder first, so it passes. Not executed.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Reinsert the item relative to its former neighbours, or renumber position locally when reordering.

</details>

### claude-read:CR-6 — bucket B, LOW, open

Claim: After the picker creates a collection and the add fails, changing the name and pressing Create adds the files to the collection created under the first name.
Impact: The files go into a collection whose name is not the one in the field, with no message; a collection with the typed name is never created.
Evidence: frontend/src/components/CollectionPicker.tsx:102-108 uses createdId whenever it is set. The input's onChange at lines 182-185 updates newName and clears only the name-in-use state. createdId is cleared only on open (line 53), on success (line 110) and in closeCreate (line 127).
Repro: By reading: create 'Reading' with the first add answering 500, change the field to 'Books' and press Create. No second POST /collections is sent, and the add goes to the 'Reading' collection. CollectionPicker.removeItems.test.tsx retries only with the name unchanged. Not executed.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Clear createdId when the name changes, or make the field read-only once the collection exists.

</details>

### claude-read:CR-7 — bucket B, LOW, open

Claim: With the tag field open and only Missing or trashed files selected, Enter still runs the tag action although Apply is disabled.
Impact: Nothing is tagged, yet the field closes, the selection is dropped and selection mode ends; the only message is the left-out count.
Evidence: frontend/src/components/SelectionBar.tsx:811-815 calls onSubmit on Enter without checking disabled, while the Apply button at 821-826 is disabled. handleBatchTag at 357-391 has no check for an empty eligibleIds, so the loop sends nothing and the code reaches onClear.
Repro: By reading: select one normal and one Missing file, open Tag, type a tag, untick the normal file and press Enter. No request is sent and the mode ends. The disabled-state test in CollectionDetail.removeItems.bulk.test.tsx checks the buttons only, before the field is opened. Not executed.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Ignore Enter while Apply is disabled.

</details>

### claude-read:CR-3 — bucket B, INFO, open

Claim: The diff adds frontend/src/components/collection/useCollectionPage.ts, which is not in the touch-point list.
Impact: No direct user effect; the loading, re-read, overlap filtering, selection and removal logic behind I2, I6 and I8 now lives in a file the approved plan does not name.
Evidence: frontend/src/components/collection/useCollectionPage.ts:1-395 is a new file. The touch points name CollectionDetail.tsx and useSelection.ts, but no path under frontend/src/components/collection/.
Repro: Compare the product file list with the Touch points section of docs/specs/collection-remove-items.md.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:CR-4 — bucket B, INFO, open

Claim: The diff changes the global next-intl mock in frontend/src/test/setup.ts, which is not in the touch-point list and applies to every Vitest file.
Impact: Tests of unrelated features that use the shared mock now see plural messages resolved instead of raw ICU text; a user is not affected.
Evidence: frontend/src/test/setup.ts:118-124 adds a one/other plural replacement ahead of the placeholder substitution. Existing keys it now affects include fileCount, passageCount, filesCount, deleteOthers, pasteFailed, videoCount and bookCount in messages-core/en.json.
Repro: Compare the product file list with the Touch points section. The full Vitest suite was not run, so whether any existing assertion depended on the raw text is unknown.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

## Not verified

- claude-read: No test, type check, lint or build was run; every repro is derived from reading.
- claude-read: The bar's geometry was not measured in a browser (I10).
- claude-read: Whether existing tests that share the next-intl mock still pass after the plural change in setup.ts.
- claude-read: The effect of SQLite's bound-parameter limit on a very large removal; the SQLite version in the image was not checked.
- claude-read: Whether an aborted removal request still reaches the backend through the Next.js proxy.
- claude-read: The screenshots recorded for the in-app run were not opened.
- claude-verify: No test, build or app run was possible; every confirmation is by reading code.
- claude-verify: The git diff was not available, so 'introduced' and 'new file' rest on the changed-file lists and the spec, not on a comparison with the base.
- claude-verify: I10 layout at 375px and 640px in ja and en was not measured.
- claude-verify: The backend tests, the e2e-components specs, ja.json, docs/reference/api.md and docs/user-guide/playlists-favorites.md were not read.
- claude-verify: Whether Next.js remounts the page when the collection id in the URL changes was not checked.

TOTAL: 9 findings
