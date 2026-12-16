# Triage: r7

## Trajectory

This run:
- claude-read:
  > Yes: the design is being patched. Rounds add guards and branches for the same rule, and none has been removed.
  >
  > - 62c016b24 adds an isInScope branch to the reset key, as a second hand-copied key template that omits trustFilter.
  > - a45f5c984 fixes a later symptom of the same root cause: trust was added unconditionally to a shared key. It adds a second branch of the same shape, `inScope ? [trustFilter] : []`, to countedSubject in FolderBrowser.tsx.
  > - The scope decision itself is computed separately, in two places: FolderBrowser.inScope and useFolderFiles.isInScope.
  > - d469ea451 adds a third guard for 'no append during a reload': reloadActiveRef in the observer callback. It sits beside the `reloading` state dependency of the sentinel effect and the canAppend/waiting gate.
  > - b1a944dcc adds tests only.
  > - ab2cd70e8 (the reviewed commit) is docs-only.
  >
  > A grep of trustFilter and listingKey consumers found no third unguarded out-of-scope use. The scope split is now spread across those places, and the parity test checks only part of it (R7-2).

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
- backend/app/routers/files.py — partial: Read lines 1225-1316 (_image_media_type, _revalidating_image, get_thumbnail). Saw the import hunk and the _related_file_summary hunk (around line 2262) in the diff and via grep.
- backend/app/schemas.py — partial: Saw only the import hunk and the file_to_response thumbnail_url hunk (line 1332), in the diff and via grep.
- backend/app/services/thumbnail.py — partial: Read lines 618-647 (thumbnail_slot_rel, thumbnail_version, versioned_thumbnail_url).
- frontend/e2e-components/fixtures/app.tsx — partial: Only the import and ARRANGEMENTS hunks in the supplied diff.
- frontend/e2e-components/fixtures/listingRevisit.tsx — full: New file, read whole in the supplied diff.
- frontend/e2e-components/listing-revisit.spec.ts — full: New file, read whole in the supplied diff.
- frontend/e2e-components/spec-viewport.spec.ts — partial: Only the one-line list hunk in the supplied diff.
- frontend/src/app/drive/[name]/[...path]/page.tsx — partial: Only the key hunk in the supplied diff.
- frontend/src/app/drive/[name]/page.tsx — partial: Only the listingKey hunk (around lines 34-46) in the supplied diff.
- frontend/src/app/drive/[name]/search/page.tsx — partial: Only the searchPage prop hunk in the supplied diff.
- frontend/src/components/CollectionItemsPane.tsx — partial: Only the import and img src hunks in the supplied diff.
- frontend/src/components/DuplicatesSection.tsx — partial: Only the import and FileRow img src hunks in the supplied diff.
- frontend/src/components/FileActions.tsx — partial: Only the onRenamed prop and handleRename hunks in the supplied diff.
- frontend/src/components/FileCard.tsx — partial: Only the import and img src hunks in the supplied diff.
- frontend/src/components/FileDetail/FileActionRow.tsx — partial: Only the onRenamed prop hunks in the supplied diff.
- frontend/src/components/FileDetail/FileDetailContainer.tsx — partial: Only the onRenamed hunks (around lines 269 and 317) in the supplied diff.
- frontend/src/components/FileDetail/FileMetaBlock.tsx — partial: Only the onRenamed prop hunks in the supplied diff.
- frontend/src/components/FileDetail/hooks/useFileDetailData.ts — partial: Only the import, forgetListingSnapshots, rename, onRenamed and return hunks in the supplied diff.
- frontend/src/components/FileDetail/related/RelatedFileRow.tsx — partial: Only the import and img src hunks in the supplied diff.
- frontend/src/components/FileListRow.tsx — partial: Only the import and img src hunks in the supplied diff.
- frontend/src/components/FilePreview.tsx — partial: Only the import and posterUrl hunks in the supplied diff.
- frontend/src/components/FolderBrowser.tsx — partial: Read lines 590-700 (selection pruning, countedSubject, trusted/settled count). Also read every diff hunk, and grepped trustFilter uses (lines 125-131, 291, 579, 805-806, 878, 953).
- frontend/src/components/ImageCanvas.tsx — partial: Only the import and poster hunks in the supplied diff.
- frontend/src/components/JustifiedFileCell.tsx — partial: Only the import and img src hunks in the supplied diff.
- frontend/src/components/PropertiesPanel.tsx — partial: Only the import and SourceFileCard img src hunks in the supplied diff.
- frontend/src/components/folder/FolderContent.tsx — partial: Only the waiting hunks (props, folders, context menu, content, sentinel, continuation) in the supplied diff.
- frontend/src/components/folder/FolderToolbar.tsx — partial: Only the waiting prop and hideArrangingControls hunks in the supplied diff, plus a grep of its trustFilter uses.
- frontend/src/components/folder/useFolderFiles.ts — partial: Read lines 170-529 (keys, resetKey, hydration, fetchPage, useListingFolders and useInfiniteScroll wiring). Also read every diff hunk (waiting, refresh effects call, return) and grepped trustFilter uses (lines 756-795, 860-866).
- frontend/src/components/folder/useListingFolders.ts — full: New file, read whole in the supplied diff.
- frontend/src/components/folder/useListingRefreshEffects.ts — full: New file, read whole in the supplied diff, together with the 62c016b24 resetKey hunk.
- frontend/src/components/folder/useListingSnapshotPersistence.ts — full: New file, read whole in the supplied diff.
- frontend/src/components/inbox/InboxRow.tsx — partial: Only the import and img src hunks in the supplied diff.
- frontend/src/components/missing/MissingFileGrid.tsx — partial: Only the import and img src hunks in the supplied diff.
- frontend/src/components/missing/MissingFileList.tsx — partial: Only the import and img src hunks in the supplied diff.
- frontend/src/components/readingapp/ReadingCard.tsx — partial: Only the import and img src hunks in the supplied diff.
- frontend/src/components/search/MergedResultItem.tsx — partial: Only the import and img src hunks in the supplied diff.
- frontend/src/components/search/PassageList.tsx — partial: Only the import and thumbnailUrl hunks in the supplied diff.
- frontend/src/components/trash/TrashFileGrid.tsx — partial: Only the import and img src hunks in the supplied diff.
- frontend/src/components/trash/TrashFileList.tsx — partial: Only the import and img src hunks in the supplied diff.
- frontend/src/components/videoapp/VideoCard.tsx — partial: Only the import and img src hunks in the supplied diff.
- frontend/src/hooks/useInfiniteScroll.ts — full: Read lines 60-281 in the file. The diff covers lines 1-59 (options and return types).
- frontend/src/lib/api.ts — partial: Only the thumbnailSrc hunk (around lines 578-584) in the supplied diff.
- frontend/src/lib/listSnapshot.ts — full: Read lines 1-100 in the file. The diff covers the rest (save, loadMemorySnapshot, remove functions, test reset).
- frontend/src/test/setup.ts — partial: Only the import and beforeEach reset hunks in the supplied diff.

Test files:
- backend/tests/test_thumbnail_version.py — full: New file, read whole in the supplied diff.
- frontend/src/__tests__/DriveHome.test.tsx — partial: Mock hunk only, in the diff.
- frontend/src/__tests__/DuplicatesSection.test.tsx — partial: Mock hunk only, in the diff.
- frontend/src/__tests__/FileCard.test.tsx — partial: Mock hunk only, in the diff.
- frontend/src/__tests__/accent-budget.test.tsx — partial: Mock hunk only, in the diff.
- frontend/src/__tests__/driveHomeFailureState.test.tsx — partial: Mock hunk only, in the diff.
- frontend/src/__tests__/driveHomeSectionOrder.test.tsx — partial: Mock hunk only, in the diff.
- frontend/src/__tests__/folderCountSubjectParity.test.ts — full: Opened the whole file.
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
- frontend/src/components/__tests__/FolderBrowser.outOfScopeTrust.test.tsx — full: New file, read whole in the supplied diff (final version after a45f5c984).
- frontend/src/components/__tests__/FolderBrowser.passages.test.tsx — partial: listSnapshot and selection mock hunks only, in the diff.
- frontend/src/components/__tests__/FolderBrowser.paste.test.tsx — partial: listSnapshot mock hunk only, in the diff.
- frontend/src/components/__tests__/FolderBrowser.playAll.test.tsx — partial: listSnapshot mock hunk only, in the diff.
- frontend/src/components/__tests__/FolderBrowser.refreshWhileWaiting.test.tsx — full: New file, read whole in the supplied diff.
- frontend/src/components/__tests__/FolderBrowser.revisit.test.tsx — full: New file, read whole in the supplied diff.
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
- frontend/src/components/__tests__/thumbnailSrcSurfaces.versionedExtras.test.tsx — full: New file, read whole in the supplied diff.
- frontend/src/components/trash/__tests__/trashMetaSelect.test.tsx — partial: Mock hunk only, in the diff.
- frontend/src/hooks/__tests__/useInfiniteScroll.test.ts — partial: Read the new test hunk in the diff and grepped the MockIntersectionObserver class (lines 7-22) and its fire() uses.
- frontend/src/lib/__tests__/api.thumbnailSrc.test.ts — full: New file, read whole in the supplied diff.

## Unspecified behavior, recorded

- claude-read: A move or delete from the file detail's File actions menu removes no memory entry, so the source listing is drawn from memory with the gone row until its revalidation answers. In a listing past 16 pages, the row stays until the next structure event.
  - F3 × I3 = 9, claude-read: After moving or trashing a file from file detail and going Back, the user briefly sees the gone row; for a deep listing it stays until something else changes in the drive. Only rename got the onRenamed removal.
  - F3 × I3 = 9, claude-verify: After moving or deleting a file from the file detail's File actions menu, returning to the source listing briefly draws the gone row from memory until revalidation replaces it (useFileDetailData.ts:173 removes entries only on rename), and in a listing past 16 pages the row stays and opening it fails.
- claude-read: In a listing in scope, each trust-filter toggle sends two identical page-1 requests and discards the first answer.
  - F1 × I1 = 1, claude-read: Toggling Verified only or All in a folder costs one wasted backend query, and the rows wait for the later answer; develop sent one request for a trust toggle.
  - F2 × I2 = 4, claude-verify: Toggling the trust filter in a folder sends page 1 twice and draws only after the second answer, so the listing appears later than on develop; on a home LAN the extra delay is small.
- claude-read: When the first page fails in a folder with no subfolders, the answered state holds neither files nor folders, so the save path removes that key from memory and from the sessionStorage slot.
  - F1 × I2 = 2, claude-read: A transient network failure on opening such a folder deletes its saved entry, so the next visit shows the waiting look instead of the saved rows.
  - F1 × I1 = 1, claude-verify: When page 1 fails in a folder without subfolders (useListingSnapshotPersistence.ts:81-82), the saved memory and session entry is removed, so the next visit does a normal load instead of drawing from memory; nothing wrong is shown.
- claude-read: When a background reload starts while a page append is in flight, the sentinel's spinner is removed at once (setLoadingMore(false)), no spinner shows while the reload runs, and a user parked at the end of the list can see the offset clamp up by the spinner's height.
  - F1 × I1 = 1, claude-read: It needs a structure event to land while an append is outstanding. With 600 ms or more of latency the author measured a 24 px upward shift and a spinnerless wait at the list end (decisions.md T3(b)).
  - F1 × I1 = 1, claude-verify: A structure event arriving while an append is in flight clears the bottom spinner (useInfiniteScroll.ts:188), so a user parked at the end of the list may see a small scroll-offset jump and no spinner until the reload answers.

## Findings

A: 0
B: 2
C: 0

### claude-read:R7-1 — bucket B, LOW, open

Claim: In a listing in scope, a trust-filter toggle now sends two identical page-1 file requests and throws away the answer to the first.
Impact: Every trust toggle in a folder, view or tag listing costs one extra full page-1 request. The rows wait for the second answer. Under the emulated 1500 ms latency recorded in decisions.md U2, the rows were drawn at about 3060 ms, against 1551 ms on develop, which sends one request. On a home LAN the cost is one wasted backend query. A sort or type change already did the same on develop.
Evidence: The fetchPage deps include trustFilter (useFolderFiles.ts:457), and resetKey includes trustFilter in scope (useFolderFiles.ts:223, 227-229). In the commit that changes trust, the loadPage effect (useInfiniteScroll.ts:225-251) reruns on the new loadPage identity and calls loadPage(1). The reset-key effect (useListingRefreshEffects.ts:66-72) then calls reset(), which bumps epoch and fetchIdRef, so the effect runs loadPage(1) a second time and the first answer is dropped at useInfiniteScroll.ts:121. useFolderFiles.test.ts:684-692 already documents this doubling for location changes. decisions.md U2 and T2 record two page-1 requests per in-scope trust toggle, against one on develop.
Repro: not_reproduced by me (no commands available). Observed in the author's R-5 record: decisions.md lines 34-39 (U2) and 70-73 (T2).
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Skip the loadPage(1) the fetchPage-identity change triggers when the reset key changed in the same commit, or make the reset path the only one that starts page 1 for an in-scope arrangement change.

</details>

### claude-read:R7-2 — bucket B, LOW, open

Claim: The out-of-scope reset key at useFolderFiles.ts:229 is a hand-copied template, and no test checks it. Dropping an axis from it, such as typeFilter, sort or order, would fail no test.
Impact: Suppose a later edit drops typeFilter from the copy. The search page and Recently viewed / Continue would then stop resetting and scrolling to the top on a type change, which I10 requires to stay as before, and the suite would stay green.
Evidence: folderCountSubjectParity.test.ts:65-71 (resetAxes) reads only the `const key =` template. Lines 84-91 only check that resetKey starts with `isInScope ? key :`. FolderBrowser.outOfScopeTrust.test.tsx exercises only a trust toggle. A grep for top-0 scroll assertions under frontend/src finds only the in-scope FolderBrowser.firstLoad and FolderBrowser.revisit tests and the unrelated textScrollResume tests. The out-of-scope count still works without the axis, because fetchPage changes, loadPage(1) sets loading, and `trusted` is set.
Repro: Mutation (reasoned, not run): delete `${typeFilter ?? ""}\u0000` from the template at useFolderFiles.ts:229. Predicted result: survives in every listed test.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Build both keys from one parts array, with trust omitted out of scope, or extend the parity test to scan the out-of-scope template.

</details>

## Not verified

- claude-read: I ran no test, mutation or app. Every mutation outcome is reasoned, and R7-1 rests on code reading plus the author's R-5 record.
- claude-read: I did not re-read FileActions.tsx handleMove/handleDelete. The move/delete unspecified entry relies on r6's verified reading and on no fix commit touching that file.
- claude-read: I did not check whether the double request in R7-1 is serialized by the backend under real LAN latency, or only under CDP emulation.
- claude-read: I did not read the enclosing components of most one-line thumbnailSrc hunks beyond the supplied diff.
- claude-read: I did not check ?view=continue's trust-toggle behaviour with rows present. The author's data had none.
- claude-read: I did not check React StrictMode double effects against the hydratedRef and hydratedFoldersRef skip logic.
- claude-verify: Develop's request count for a trust toggle: taken from decisions.md and not traced in develop's code.
- claude-verify: No tests or mutations were executed. R7-2's claim that dropping an axis fails no test rests on static search only.
- claude-verify: Whether file detail unmounts the source listing, which index 0 depends on, was not traced through the routing.
- claude-verify: Backend touch points (thumbnail token, Cache-Control) were not reviewed in this pass.

TOTAL: 2 findings
