# Triage: r6

## Trajectory

This run:
- none

Earlier runs:
- none

C findings so far: 0

## Verdict

Verdict: FAIL

Reasons:
- open finding claude-read:D-1 is bucket A or BLOCKER

## Read coverage

Scope: full (ordinal 1)

Product files:
- backend/app/routers/files.py — partial: Read lines 1200-1316 (_if_none_match, _revalidating_image, get_thumbnail) and the _related_file_summary hunk around 2255-2265 via grep context; import hunk at 102.
- backend/app/schemas.py — partial: Read file_to_response in full (1318-1351), WatchHistoryItemResponse (740-760) and RelatedFileSummary fields (1058-1075); import hunk at 17.
- backend/app/services/thumbnail.py — partial: Read lines 1-40 (imports) and 615-650 (thumbnail_version, versioned_thumbnail_url).
- frontend/e2e-components/fixtures/app.tsx — partial: Only the two changed hunks (import and ARRANGEMENTS entry) in the supplied diff.
- frontend/e2e-components/fixtures/listingRevisit.tsx — full: New file, read whole in the supplied diff.
- frontend/e2e-components/listing-revisit.spec.ts — full: New file, read whole in the supplied diff.
- frontend/e2e-components/spec-viewport.spec.ts — partial: Only the one-line list hunk in the supplied diff.
- frontend/src/app/drive/[name]/[...path]/page.tsx — full: Opened whole file.
- frontend/src/app/drive/[name]/page.tsx — full: Opened whole file.
- frontend/src/app/drive/[name]/search/page.tsx — full: Opened whole file.
- frontend/src/components/CollectionItemsPane.tsx — partial: Changed hunks (import, img src around line 146) in the diff; enclosing component not opened.
- frontend/src/components/DuplicatesSection.tsx — partial: Changed hunks (import, FileRow img src around line 109) in the diff.
- frontend/src/components/FileActions.tsx — partial: Read lines 100-200 (handleRename, handleMove, handleDelete) plus the props hunks in the diff.
- frontend/src/components/FileCard.tsx — partial: Changed hunks (import, img src around line 130) in the diff.
- frontend/src/components/FileDetail/FileActionRow.tsx — partial: Changed hunks (props, FileActions call around line 97-103) in the diff.
- frontend/src/components/FileDetail/FileDetailContainer.tsx — partial: Changed hunks around lines 269 and 317 in the diff.
- frontend/src/components/FileDetail/FileMetaBlock.tsx — partial: Changed hunks (props, FileActionRow call around line 130) in the diff.
- frontend/src/components/FileDetail/hooks/useFileDetailData.ts — partial: Read lines 160-210 (forgetListingSnapshots, rename, onRenamed) plus import/return hunks in the diff.
- frontend/src/components/FileDetail/related/RelatedFileRow.tsx — partial: Changed hunks (import, img src at line 34) in the diff.
- frontend/src/components/FileListRow.tsx — partial: Changed hunks (import, img src around line 125) in the diff.
- frontend/src/components/FilePreview.tsx — partial: Changed hunks (import, posterUrl at line 112) in the diff; grep of getThumbnailUrl use at line 140.
- frontend/src/components/FolderBrowser.tsx — partial: Read lines 80-410 and 580-710 plus all diff hunks (toolbar and content props around 782 and 897).
- frontend/src/components/ImageCanvas.tsx — partial: Changed hunks (import, poster at line 163) in the diff.
- frontend/src/components/JustifiedFileCell.tsx — partial: Changed hunks (import, img src around line 113) in the diff.
- frontend/src/components/PropertiesPanel.tsx — partial: Changed hunks (import, SourceFileCard img src around line 258) in the diff.
- frontend/src/components/folder/FolderContent.tsx — full: Read the whole FolderContent component (108-340) and the props hunk in the diff.
- frontend/src/components/folder/FolderToolbar.tsx — partial: Read lines 140-180 (hide rules) plus the props hunk in the diff.
- frontend/src/components/folder/useFolderFiles.ts — partial: Read lines 160-520 plus every diff hunk (imports, waiting computation, refresh effects call, return).
- frontend/src/components/folder/useListingFolders.ts — full: New file, read whole in the supplied diff.
- frontend/src/components/folder/useListingRefreshEffects.ts — full: New file, read whole in the supplied diff.
- frontend/src/components/folder/useListingSnapshotPersistence.ts — full: New file, read whole in the supplied diff.
- frontend/src/components/inbox/InboxRow.tsx — partial: Changed hunks (import, img src around line 244) in the diff.
- frontend/src/components/missing/MissingFileGrid.tsx — partial: Changed hunks (import, img src around line 139) in the diff.
- frontend/src/components/missing/MissingFileList.tsx — partial: Changed hunks (import, img src around line 101) in the diff.
- frontend/src/components/readingapp/ReadingCard.tsx — partial: Changed hunks (import, img src around line 58) in the diff.
- frontend/src/components/search/MergedResultItem.tsx — partial: Changed hunks (import, img src at line 67) in the diff.
- frontend/src/components/search/PassageList.tsx — partial: Changed hunks (import, thumbnailUrl at line 206) in the diff.
- frontend/src/components/trash/TrashFileGrid.tsx — partial: Changed hunks (import, img src around line 160) in the diff.
- frontend/src/components/trash/TrashFileList.tsx — partial: Changed hunks (import, img src around line 118) in the diff.
- frontend/src/components/videoapp/VideoCard.tsx — partial: Changed hunks (import, img src around line 73) in the diff.
- frontend/src/hooks/useInfiniteScroll.ts — full: Opened whole file.
- frontend/src/lib/api.ts — partial: Read via grep lines 23 (API_BASE), 192-195 (ShelfItem), 489-497 (RelatedFileSummary), 578-583 (getThumbnailUrl, thumbnailSrc), 791-796 (InboxItem).
- frontend/src/lib/listSnapshot.ts — full: Opened whole file.
- frontend/src/test/setup.ts — partial: Only the changed hunks (imports, beforeEach reset) in the diff.

Test files:
- backend/tests/test_thumbnail_version.py — full: New file, read whole in the supplied diff.
- frontend/src/__tests__/DriveHome.test.tsx — partial: Mock hunk only, in the diff.
- frontend/src/__tests__/DuplicatesSection.test.tsx — partial: Mock hunk only, in the diff.
- frontend/src/__tests__/FileCard.test.tsx — partial: Mock hunk only, in the diff; grep of its fixture thumbnail_url.
- frontend/src/__tests__/accent-budget.test.tsx — partial: Mock hunk only, in the diff.
- frontend/src/__tests__/driveHomeFailureState.test.tsx — partial: Mock hunk only, in the diff.
- frontend/src/__tests__/driveHomeSectionOrder.test.tsx — partial: Mock hunk only, in the diff.
- frontend/src/__tests__/folderCountSubjectParity.test.ts — partial: Changed hunks (axis counts, trustFilter) in the diff.
- frontend/src/__tests__/helpers/listingHarness.tsx — full: New file, read whole in the supplied diff.
- frontend/src/__tests__/section-rows.test.tsx — partial: Mock hunk only, in the diff.
- frontend/src/app/drive/[name]/__tests__/page.listingKey.test.tsx — full: New file, read whole in the supplied diff.
- frontend/src/components/FileDetail/__tests__/FileDetail.renameListings.test.tsx — full: New file, read whole in the supplied diff.
- frontend/src/components/FileDetail/__tests__/useFileDetailData.renameFailure.test.tsx — partial: Mock hunk only, in the diff.
- frontend/src/components/__tests__/ContinueWatchingSection.test.tsx — partial: Mock hunk only, in the diff.
- frontend/src/components/__tests__/FilePreview.slot.test.tsx — partial: Mock hunk only, in the diff.
- frontend/src/components/__tests__/FilePreview.test.tsx — partial: Mock hunk only, in the diff.
- frontend/src/components/__tests__/FolderBrowser.batchParents.test.tsx — partial: listSnapshot mock hunk only, in the diff.
- frontend/src/components/__tests__/FolderBrowser.continueView.test.tsx — partial: listSnapshot mock hunk only, in the diff.
- frontend/src/components/__tests__/FolderBrowser.firstLoad.test.tsx — full: New file, read whole in the supplied diff.
- frontend/src/components/__tests__/FolderBrowser.folderAnchor.test.tsx — partial: listSnapshot mock hunk only, in the diff.
- frontend/src/components/__tests__/FolderBrowser.hasMore.test.tsx — partial: listSnapshot mock hunk only, in the diff.
- frontend/src/components/__tests__/FolderBrowser.header.test.tsx — partial: listSnapshot mock hunk only, in the diff.
- frontend/src/components/__tests__/FolderBrowser.homeShortcut.test.tsx — partial: listSnapshot mock hunk only, in the diff.
- frontend/src/components/__tests__/FolderBrowser.imageQuery.test.tsx — partial: listSnapshot mock hunk only, in the diff.
- frontend/src/components/__tests__/FolderBrowser.passages.test.tsx — partial: listSnapshot and selection mock hunks only, in the diff.
- frontend/src/components/__tests__/FolderBrowser.paste.test.tsx — partial: listSnapshot mock hunk only, in the diff.
- frontend/src/components/__tests__/FolderBrowser.playAll.test.tsx — partial: listSnapshot mock hunk only, in the diff.
- frontend/src/components/__tests__/FolderBrowser.revisit.test.tsx — full: New file, read whole in the supplied diff; grepped for waiting-time events.
- frontend/src/components/__tests__/FolderBrowser.sceneUrl.test.tsx — partial: listSnapshot mock hunk only, in the diff.
- frontend/src/components/__tests__/FolderBrowser.searchPageMemory.test.tsx — full: New file, read whole in the supplied diff.
- frontend/src/components/__tests__/FolderBrowser.selectionFilter.test.tsx — partial: listSnapshot mock hunk only, in the diff.
- frontend/src/components/__tests__/FolderBrowser.snapshotScroll.test.tsx — partial: listSnapshot mock hunk only, in the diff.
- frontend/src/components/__tests__/GlobalSearch.jump.test.tsx — partial: Mock hunk only, in the diff.
- frontend/src/components/__tests__/GlobalSearch.scope.test.tsx — partial: Mock hunk only, in the diff.
- frontend/src/components/__tests__/GlobalSearch.test.tsx — partial: Mock hunk only, in the diff.
- frontend/src/components/__tests__/ImageCanvas.test.tsx — partial: Mock hunk only, in the diff.
- frontend/src/components/__tests__/SearchPage.filtered.test.tsx — partial: listSnapshot mock hunk only, in the diff.
- frontend/src/components/__tests__/SearchPage.inSmartCollection.loading.test.tsx — partial: listSnapshot mock hunk only, in the diff.
- frontend/src/components/__tests__/SearchPage.inSmartCollection.test.tsx — partial: listSnapshot mock hunk only, in the diff.
- frontend/src/components/__tests__/SearchPage.negation.test.tsx — partial: listSnapshot mock hunk only, in the diff.
- frontend/src/components/__tests__/SearchPage.queryHeader.test.tsx — partial: listSnapshot mock hunk only, in the diff.
- frontend/src/components/__tests__/SearchPage.resultsBar.test.tsx — partial: listSnapshot mock hunk only, in the diff.
- frontend/src/components/__tests__/SearchPage.semanticContinuation.test.tsx — partial: listSnapshot mock hunk only, in the diff.
- frontend/src/components/__tests__/SearchPage.smartCollectionPlay.test.tsx — partial: listSnapshot mock hunk only, in the diff.
- frontend/src/components/__tests__/SearchPage.smartCollectionSlot.test.tsx — partial: listSnapshot mock hunk only, in the diff.
- frontend/src/components/__tests__/SearchPage.smartFolderOverwrite.test.tsx — partial: listSnapshot mock hunk only, in the diff.
- frontend/src/components/__tests__/componentFixtureParity.test.tsx — partial: Arrangement-list hunk only, in the diff.
- frontend/src/components/__tests__/fileGridAppCardMenu.test.tsx — partial: Mock hunk only, in the diff.
- frontend/src/components/__tests__/fileMenuExtraRows.test.tsx — partial: Mock hunk only, in the diff.
- frontend/src/components/__tests__/justifiedGrid.test.tsx — partial: Mock hunk only, in the diff.
- frontend/src/components/__tests__/justifiedGridFixtureParity.test.tsx — partial: Mock hunk only, in the diff.
- frontend/src/components/__tests__/listMetaRendering.test.tsx — partial: Mock hunk only, in the diff.
- frontend/src/components/__tests__/listRowFurnitureFixtureParity.test.tsx — partial: Mock hunk only, in the diff.
- frontend/src/components/__tests__/openGhostFromCards.test.tsx — partial: Mock hunk only, in the diff.
- frontend/src/components/__tests__/primaryMetaRendering.test.tsx — partial: Mock hunk only, in the diff.
- frontend/src/components/__tests__/sourceCardExcerpt.test.tsx — partial: Mock hunk only, in the diff.
- frontend/src/components/__tests__/sourceCardExcerptText.test.tsx — partial: Mock hunk only, in the diff.
- frontend/src/components/__tests__/thumbnailSrcSurfaces.fetching.test.tsx — full: New file, read whole in the supplied diff.
- frontend/src/components/__tests__/thumbnailSrcSurfaces.test.tsx — full: New file, read whole in the supplied diff.
- frontend/src/components/trash/__tests__/trashMetaSelect.test.tsx — partial: Mock hunk only, in the diff.
- frontend/src/lib/__tests__/api.thumbnailSrc.test.ts — full: New file, read whole in the supplied diff.

## Unspecified behavior, recorded

- claude-read: When a listing's first page fails in a folder with no subfolders, the answered state has neither files nor folders, so the save path removes that key from memory and from the sessionStorage slot.
  - F1 × I2 = 2, claude-read: A network failure on first load of an empty-of-subfolders folder whose saved entry was ineligible deletes that entry; the user only sees a waiting look on the next visit instead of the saved rows.
  - F1 × I2 = 2, claude-verify: A failed first page (or step-7 reset) in a folder with no subfolders on a home LAN is rare; removeListSnapshot (listSnapshot.ts:125-142) then drops the memory entry and the matching slot, so the next visit to that folder loads fresh instead of drawing instantly.
- claude-read: A move or delete from the file detail's File actions menu does not remove any memory entry, so returning to the source listing draws the moved or deleted row from memory and removes it one round trip later.
  - F3 × I2 = 6, claude-read: After moving a file out of a folder from file detail and going Back, the old row is visible briefly, the same symptom the rename fix (onRenamed) was added to avoid.
  - F3 × I3 = 9, claude-verify: After a move or delete from the full-page file detail (FileActions.tsx:155-181 never calls forgetListingSnapshots), going back draws the gone row from memory for one round trip, and in a listing loaded past 16 pages it stays until the next refresh event because no revalidation runs.
- claude-read: Toggling the trust filter on the blank-q search page or on Recently viewed / Continue now resets the listing and scrolls to the top.
  - F1 × I2 = 2, claude-read: The reset key gained trustFilter without an in-scope guard; the user sees the list jump to the top on those out-of-scope pages, which kept their position before.
  - F1 × I2 = 2, claude-verify: Toggling the trust filter on the blank-q search page or on Recently viewed / Continue (reachable via FolderToolbar.tsx:386-392) now scrolls to the top, and on the search page it also empties the rows until page 1 answers.

## Findings

A: 1
B: 11
C: 0

### claude-read:D-1 — bucket A, LOW, open

Claim: The listing reset key now includes trustFilter and the reset effect is not limited to listings in scope, so toggling the trust filter on out-of-scope listings (blank-q search page, ?view=recent, ?view=continue) now runs reset() and scrolls to the top, where before it did neither.
Impact: On the blank-q search page a trust-filter toggle now clears the rows and jumps to the top instead of keeping the scroll position; on Recently viewed and Continue it now jumps to the top. I10 says these listings keep the same reset as before.
Evidence: useFolderFiles.ts:223 key includes trustFilter; useListingRefreshEffects.ts:64-71 calls reset(); scrollToTop() on any key change without an isInScope check; FolderBrowser.tsx:129 trustFilterAvailable = !isSearch, so the blank-q search page and recent/continue offer the trust filter (FolderBrowser.tsx:804). The removed reset key (`${driveName}|${folderPath}|${view}|${tagFilter}|${typeFilter}|${sort}|${order}|${searchQuery}`) had no trustFilter.
Repro: not_reproduced. Predicted: open /drive/<d>/search?q= , scroll down, choose Filter > Verified only: the list empties and the page is at the top (develop keeps the offset). Same scroll-to-top on ?view=recent.
Introduced: introduced
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> Include trustFilter in the reset key only when isInScope (or skip reset/scrollToTop for a trust-only change out of scope).

</details>

### claude-read:D-2 — bucket B, LOW, open

Claim: The append gate canAppend only checks the waiting flag, not whether a background reload is in flight; the 'no append during a reload' rule relies solely on the sentinel effect disconnecting its IntersectionObserver after the re-render that follows setReloading(true).
Impact: If an IntersectionObserver notification is delivered between runReload starting and React re-rendering (e.g. the initial notification of the observer created in the same commit as the mount revalidation of a snapshot restored near its bottom), an append starts during the reload; because runReload bumped fetchIdRef before the append, that append is applied, possibly on top of the reloaded rows.
Evidence: useInfiniteScroll.ts:237 (runReload in the mount effect), 253-271 (sentinel effect in the same commit still sees reloading=false), 263 (canAppendRef only); useListingFolders.ts:74 canAppend = !waitingGateRef.current.
Repro: not_reproduced; depends on the ordering of the IO notification task and React's scheduled render.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Make the observer callback also refuse while reloadActiveRef.current is true.

</details>

### claude-read:T-1 — bucket B, LOW, open

Claim: No test covers I9's last clause: a refresh (structure event or refreshKey) while the listing is waiting restarts the first-page load.
Impact: A regression in the waiting branch of the refresh effect would pass the suite; removing the branch sends the event into reload(), which bumps fetchIdRef so the first page never sets answered, and the folder stays blank until left (and an upload finishing during a first load could be missing).
Evidence: useListingRefreshEffects.ts:78-82 (waiting branch). Grep of FolderBrowser.revisit/firstLoad tests finds no event emitted while waiting: firstLoad tests have no WebSocket provider; revisit's events all fire in the rows state or before a sort change.
Repro: Mutation (reasoned, not run): delete the `if (waitingRef.current) {...}` block; predicted surviving: all listed tests.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Add a test: mount without snapshot, emit a structure event before answering, answer the second files/folders calls and assert the rows are drawn and the first answer is dropped.

</details>

### claude-read:T-2 — bucket B, LOW, open

Claim: For RelatedFileRow, PropertiesPanel and PassageList, no test renders an item whose thumbnail_url is versioned, so reverting them to the per-id URL would not fail any test.
Impact: A regression would silently give those surfaces the unversioned, no-cache URL (I3), with no visible failure.
Evidence: thumbnailSrcSurfaces.test.tsx tests RelatedFileRow and PropertiesPanel only with thumbnail_url "" (fallback); PassageList is not in CASES and PassageList*.test.tsx use thumbnail_url "/api/files/f1/thumbnail", identical to the fallback.
Repro: Mutation (reasoned, not run): RelatedFileRow.tsx:34 src={getThumbnailUrl(file.id)}; predicted: survives.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Add versioned-URL cases for these three surfaces to thumbnailSrcSurfaces.test.tsx.

</details>

### claude-read:TP-1 — bucket B, INFO, open

Claim: frontend/src/components/FileActions.tsx is changed (new optional onRenamed prop invoked after a successful rename) but is not in the touch-point list; the list names only useFileDetailData.ts for the rename path.
Impact: No user-visible defect; the component is only rendered inside file detail (FileActionRow), so the callback reaches exactly the rename-in-file-detail path the spec's step 8 describes. A reader of the touch-point list would not expect a shared menu component to change.
Evidence: frontend/src/components/FileActions.tsx:131-153 calls onRenamed?.(updated) before onUpdate; grep shows <FileActions is rendered only at FileDetail/FileActionRow.tsx:97.
Repro: not_reproduced (scope observation from the diff)
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:TP-2 — bucket B, INFO, open

Claim: frontend/src/components/FileDetail/FileActionRow.tsx is changed (onRenamed prop threaded to FileActions) but is not in the touch-point list.
Impact: None for the user; plumbing for the rename-in-file-detail snapshot removal.
Evidence: Diff hunks at FileActionRow.tsx props interface and the <FileActions onRenamed={onRenamed}> call (around line 97-103).
Repro: not_reproduced (scope observation from the diff)
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:TP-3 — bucket B, INFO, open

Claim: frontend/src/components/FileDetail/FileDetailContainer.tsx is changed (passes data.onRenamed to FileMetaBlock and FileActionRow) but is not in the touch-point list.
Impact: None for the user; plumbing only.
Evidence: Diff hunks at FileDetailContainer.tsx around lines 269 and 317 adding onRenamed={data.onRenamed}.
Repro: not_reproduced (scope observation from the diff)
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:TP-4 — bucket B, INFO, open

Claim: frontend/src/components/FileDetail/FileMetaBlock.tsx is changed (onRenamed prop threaded to FileActionRow) but is not in the touch-point list.
Impact: None for the user; plumbing only.
Evidence: Diff hunks in FileMetaBlock.tsx props interface and the FileActionRow call around line 130.
Repro: not_reproduced (scope observation from the diff)
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:TP-5 — bucket B, INFO, open

Claim: New module frontend/src/components/folder/useListingFolders.ts carries the folders wait, the waiting gate for appends, the background reload fetch/apply and the mount scroll-to-top, but it is not in the touch-point list, which assigns that behavior to useFolderFiles.ts.
Impact: None directly; reviewers and later readers looking for I4/I8/I9 logic in the listed files will not find it there.
Evidence: frontend/src/components/folder/useListingFolders.ts (new, 159 lines): foldersPending, settledListingKey, canAppend, fetchBackgroundReload (Promise.all of files and getFolders), requestFolders, mount scrollToTop.
Repro: not_reproduced (scope observation from the diff)
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:TP-6 — bucket B, INFO, open

Claim: New module frontend/src/components/folder/useListingRefreshEffects.ts carries the reset-key effect and the refresh dispatch (waiting restart, step 7 resets, in-place reload) but is not in the touch-point list.
Impact: None directly; the I8/I9 decision table lives outside the listed files.
Evidence: frontend/src/components/folder/useListingRefreshEffects.ts:64-102 (reset on listingKey change, refresh branches by waiting / pagesLoaded > 16 / random / trust).
Repro: not_reproduced (scope observation from the diff)
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:TP-7 — bucket B, INFO, open

Claim: New module frontend/src/components/folder/useListingSnapshotPersistence.ts carries the debounced save, the unmount flush, the no-save-while-waiting rule and the removal of an emptied listing, but it is not in the touch-point list, which assigns them to FolderBrowser.tsx.
Impact: None directly; I7/I10 save rules live outside the listed files.
Evidence: frontend/src/components/folder/useListingSnapshotPersistence.ts:68-95 (save guards inScope / scrollRestored / waiting / random / trust; removeListSnapshot when files and folders are both empty).
Repro: not_reproduced (scope observation from the diff)
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:TP-8 — bucket B, INFO, open

Claim: frontend/src/test/setup.ts (global test setup, outside __tests__/) is changed to clear the module-level memory cache before every test, and listSnapshot.ts exports a test-only _resetListSnapshotMemoryForTests for it; neither the setup file nor the test-only export is in the touch-point list.
Impact: No user impact; every frontend test in the suite now runs with this reset, and production code ships a test-only export.
Evidence: frontend/src/test/setup.ts beforeEach(() => _resetListSnapshotMemoryForTests()); frontend/src/lib/listSnapshot.ts:160-162.
Repro: not_reproduced (scope observation from the diff)
Introduced: introduced
Reviewer bucket: B | Author bucket: 

## Not verified

- claude-read: Did not run any test, mutation or the app; all mutation outcomes are reasoned.
- claude-read: Did not verify whether the search page and recent/continue views render inside a ScrollContainerContext scroller, which decides whether D-1's scroll-to-top is visible there.
- claude-read: Did not verify the browser ordering of the IntersectionObserver initial notification versus React's scheduled re-render (D-2).
- claude-read: Did not read the enclosing functions of most one-line thumbnailSrc hunks beyond the supplied diff.
- claude-read: Did not check whether a scroll-container ref can be provided but never attached, in which case the restore retry loop runs every frame and the listing never saves.
- claude-read: Did not check React StrictMode double effects in development against the hydratedFoldersRef / hydratedRef skip logic.
- claude-verify: The base revision (origin/develop) and the actual diff were not viewed; claims about prior behavior (the old reset key without trustFilter) rely on the reader's quote and on docs/specs/listing-flicker.md:85/:232.
- claude-verify: No tests were run (vitest, Playwright e2e-components, or backend pytest).
- claude-verify: Backend files (schemas.py, routers/files.py, services/thumbnail.py) and the backend tests were not read.
- claude-verify: Other refresh triggers in tests (scan, paste, upload in FolderBrowser.paste.test.tsx and uploadLock.test.tsx) were not individually read for a refresh fired before the first page answers.
- claude-verify: Real-browser timing of IntersectionObserver delivery relative to React's re-render (D-2) was not measured.

TOTAL: 12 findings
