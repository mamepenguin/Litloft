# Triage: r6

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
- frontend/e2e-components/build-bundle.ts — partial: diff hunk only (mermaid alias)
- frontend/e2e-components/discover-prefix.cases.ts — partial: diff hunks only
- frontend/e2e-components/fixtures/app.tsx — partial: diff hunks only (import and arrangement entry)
- frontend/e2e-components/fixtures/discoverPrefix.tsx — partial: diff hunk only (STEPS)
- frontend/e2e-components/fixtures/mermaidFrame.tsx — full: new file, read whole in diff
- frontend/e2e-components/fixtures/videoCardSpacing.tsx — partial: diff hunks only
- frontend/e2e-components/mermaid-frame-desktop.spec.ts — full: new file, read whole in diff
- frontend/e2e-components/mermaid-frame.cases.ts — full: new file, read whole in diff
- frontend/e2e-components/mermaid-frame.spec.ts — full: new file, read whole in diff
- frontend/e2e-components/projects.ts — partial: diff hunk only
- frontend/e2e-components/spec-viewport.spec.ts — partial: diff hunks only
- frontend/e2e-components/stubs/mermaid.ts — full: new file, read whole in diff
- frontend/e2e-components/video-card-spacing.cases.ts — partial: diff hunk only (Discover spacing case)
- frontend/src/app/globals.css — partial: diff hunk only (.mermaid-source rule)
- frontend/src/components/DriveHome.tsx — partial: all diff hunks, which cover most of the component; unchanged surrounding lines not opened
- frontend/src/components/FileDetail/ShellLayout.tsx — partial: diff hunk only (pages tab content)
- frontend/src/components/FileDetail/pdf/usePdfState.ts — partial: diff hunk only (NO_DOCUMENT)
- frontend/src/components/FilePreview.tsx — partial: diff hunks only (lazy PdfPreview, placeholder, PDF branch)
- frontend/src/components/MarkdownPreview.tsx — partial: diff hunks plus repository lines 270-309 and 460-579
- frontend/src/components/PdfPreview.tsx — partial: diff hunks only
- frontend/src/components/ProfileProvider.tsx — partial: diff hunks covering the provider body and default value
- frontend/src/components/appshell/CardFileMenu.tsx — partial: diff hunks only (clearAll calls)
- frontend/src/components/readingapp/DiscoverFace.tsx — partial: diff hunks only
- frontend/src/components/readingapp/ReadingApp.tsx — partial: diff hunks only
- frontend/src/components/readingapp/ReadingAppHeader.tsx — partial: diff hunks only
- frontend/src/components/readingapp/useDiscover.ts — partial: diff hunks, which cover nearly the whole hook
- frontend/src/components/readingapp/useReadingApp.ts — partial: diff hunks only (countFailed)
- frontend/src/components/videoapp/DiscoverFace.tsx — partial: diff hunks only
- frontend/src/components/videoapp/VideoApp.tsx — partial: diff hunks plus a grep of its imports
- frontend/src/components/videoapp/VideoAppHeader.tsx — partial: diff hunks only
- frontend/src/components/videoapp/VideoCard.tsx — partial: diff hunks plus grep for clearAll
- frontend/src/components/videoapp/useDiscover.ts — partial: diff hunks only
- frontend/src/components/videoapp/useRemovableItems.ts — partial: diff hunks only
- frontend/src/components/videoapp/useVideoApp.ts — partial: diff hunks only (countFailed)
- frontend/src/hooks/useEntryVisibility.ts — full: diff covers the whole hook
- frontend/src/hooks/useInboxCount.ts — full: diff covers the whole hook
- frontend/src/lib/api.ts — partial: diff hunks only (clearAll after each listed mutation)
- frontend/src/lib/pdfController.ts — partial: diff hunks only
- frontend/src/lib/pdfPageProgress.ts — partial: diff hunks, which cover most of the hook
- frontend/src/lib/shelfSnapshot.ts — full: new file, read whole in diff
- frontend/src/lib/stableJson.ts — full: new file, read whole in diff
- frontend/src/test/setup.ts — partial: diff hunks only

Test files:
- frontend/src/__tests__/DriveHome.test.tsx — partial: diff hunks only
- frontend/src/__tests__/ProfileProvider.test.tsx — partial: diff hunks only
- frontend/src/__tests__/accent-budget.test.tsx — partial: diff hunks only
- frontend/src/__tests__/driveHomeFailureState.test.tsx — partial: diff hunks only
- frontend/src/__tests__/driveHomeHiddenEntries.test.tsx — partial: diff hunks only
- frontend/src/__tests__/driveHomeSectionOrder.test.tsx — partial: diff hunks only
- frontend/src/__tests__/driveHomeTreeClosable.test.tsx — partial: diff hunks only
- frontend/src/__tests__/homeAppEntries.test.tsx — partial: diff hunks only
- frontend/src/__tests__/homeAppShortcuts.test.tsx — partial: diff hunks only
- frontend/src/__tests__/homeContinueDesk.test.tsx — partial: diff hunks only
- frontend/src/__tests__/homeDrawOnce.test.tsx — full: new file, read whole in diff
- frontend/src/__tests__/homeLoadingStates.test.tsx — full: new file, read whole in diff
- frontend/src/__tests__/homeMemoryAfterTrash.test.tsx — full: new file, read whole in diff
- frontend/src/__tests__/homeResumeRows.test.tsx — partial: diff hunks only
- frontend/src/__tests__/homeShortcuts.test.tsx — partial: diff hunks only
- frontend/src/__tests__/smartCollectionHomeIcon.test.tsx — partial: diff hunks only
- frontend/src/__tests__/uploadZoneHosts.test.tsx — partial: diff hunks only
- frontend/src/app/drive/[name]/__tests__/page.listingKey.test.tsx — partial: diff hunks only
- frontend/src/app/drive/[name]/__tests__/page.test.tsx — partial: diff hunks only
- frontend/src/components/FileDetail/__tests__/DocumentController.test.tsx — partial: diff hunk only
- frontend/src/components/FileDetail/__tests__/DocumentSideJump.test.tsx — partial: diff hunks only
- frontend/src/components/FileDetail/__tests__/DocumentSideSlot.test.tsx — partial: diff hunks only
- frontend/src/components/FileDetail/__tests__/FindInFile.epub.test.tsx — partial: diff hunk only
- frontend/src/components/FileDetail/__tests__/InspectorTabsSlot.test.tsx — partial: diff hunks only
- frontend/src/components/FileDetail/__tests__/PdfPagesTabFromStart.test.tsx — full: new file, read whole in diff
- frontend/src/components/FileDetail/__tests__/ViewerShell.test.tsx — partial: diff hunks only
- frontend/src/components/__tests__/ArchivePreview.resume.test.tsx — partial: diff hunk only
- frontend/src/components/__tests__/DriveHome.driveChange.test.tsx — partial: diff hunks only
- frontend/src/components/__tests__/DriveHome.icons.test.tsx — partial: diff covers nearly the whole file
- frontend/src/components/__tests__/FilePreview.pdfPlaceholder.test.tsx — full: new file, read whole in diff
- frontend/src/components/__tests__/MarkdownPreview.mermaidMemory.test.tsx — full: new file, read whole in diff
- frontend/src/components/__tests__/PdfPreview.openingPage.test.tsx — full: new file, read whole in diff
- frontend/src/components/__tests__/PdfPreview.states.test.tsx — full: new file, read whole in diff
- frontend/src/components/__tests__/PdfPreview.test.tsx — partial: diff hunks only
- frontend/src/components/__tests__/archiveResume.extra.test.tsx — partial: diff hunk only
- frontend/src/components/__tests__/componentFixtureParity.test.tsx — partial: diff hunk only
- frontend/src/components/__tests__/peakJump.shortcuts.test.tsx — partial: diff hunk only
- frontend/src/components/__tests__/persistentHighlights.test.tsx — partial: diff hunk only
- frontend/src/components/__tests__/readingVideoLayoutFixtureParity.test.tsx — partial: diff hunks only
- frontend/src/components/__tests__/textScrollResume.extra.test.tsx — partial: diff hunk only
- frontend/src/components/__tests__/textScrollResume.test.tsx — partial: diff hunk only
- frontend/src/components/__tests__/watchedBand.shortcuts.test.tsx — partial: diff hunk only
- frontend/src/components/appshell/__tests__/CardFileMenu.itemActionMemory.test.tsx — full: new file, read whole in diff
- frontend/src/components/epub/__tests__/EpubPreview.test.tsx — partial: diff hunk only
- frontend/src/components/player/MediaControls/__tests__/peakJump.controls.test.tsx — partial: diff hunk only
- frontend/src/components/player/MediaControls/__tests__/peakJump.order.test.tsx — partial: diff hunk only
- frontend/src/components/player/MediaControls/__tests__/watchedBand.data.test.tsx — partial: diff hunk only
- frontend/src/components/player/MediaControls/__tests__/watchedBand.visibility.test.tsx — partial: diff hunk only
- frontend/src/components/player/__tests__/peakJump.shell.test.tsx — partial: diff hunk only
- frontend/src/components/readingapp/__tests__/ReadingApp.discover.test.tsx — partial: diff hunks only
- frontend/src/components/readingapp/__tests__/ReadingApp.discoverDrawOnce.test.tsx — full: new file, read whole in diff
- frontend/src/components/videoapp/__tests__/VideoApp.discoverCache.test.tsx — partial: diff hunks only
- frontend/src/components/videoapp/__tests__/VideoApp.discoverDrawOnce.test.tsx — full: new file, read whole in diff
- frontend/src/components/videoapp/__tests__/VideoApp.discoverPrefix.test.tsx — partial: diff hunks only
- frontend/src/components/videoapp/__tests__/VideoApp.discoverProviders.test.tsx — partial: diff hunks only
- frontend/src/components/videoapp/__tests__/VideoApp.menuScopes.test.tsx — partial: diff hunks only
- frontend/src/components/videoapp/__tests__/VideoApp.states.test.tsx — partial: diff hunks only
- frontend/src/components/videoapp/__tests__/discoverHarness.ts — partial: diff hunk only
- frontend/src/hooks/__tests__/useEntryVisibility.test.tsx — partial: diff hunks only
- frontend/src/hooks/__tests__/useInboxCount.test.tsx — full: new file, read whole in diff
- frontend/src/lib/__tests__/epubProgress.test.ts — partial: diff hunk only
- frontend/src/lib/__tests__/pdfPageProgress.test.ts — partial: diff hunks only
- frontend/src/lib/__tests__/playbackProgress.playedRanges.test.ts — partial: diff hunks only
- frontend/src/lib/__tests__/playbackProgress.test.ts — partial: diff hunks only
- frontend/src/lib/__tests__/shelfSnapshot.test.ts — full: new file, read whole in diff
- frontend/src/lib/__tests__/shelfSnapshotApi.test.ts — full: new file, read whole in diff

## Unspecified behavior, recorded

- claude-read: The PDF viewer's Full screen button and keyboard shortcuts stay disabled until the opening page is resolved (document loaded and any resume read answered), on top of the earlier document-loaded gate.
  - F5 × I1 = 5, claude-read: Opening any PDF with a profile delays the shortcuts by the resume read's round trip. A key pressed in that window does nothing.
  - F8 × I1 = 8, claude-verify: Each time a PDF opens, the Full screen button and the shortcuts stay disabled a moment longer, until the resume read answers, and the user is unlikely to notice.
- claude-read: The resume read (`getWatchProgress`) is now sent when the PDF viewer mounts, before the document has loaded, so it is sent even for a PDF that then fails to load.
  - F3 × I1 = 3, claude-read: Opening a broken PDF with a profile sends one extra progress request, which the user does not see.
  - F1 × I1 = 1, claude-verify: Opening a PDF that fails to load still sends one resume-progress GET, which the user never sees.
- claude-read: The card file menu and the Discover item-action path clear every Home and Discover memory entry on any successful card trash or item action, on every surface that uses these components, including the Library faces.
  - F5 × I2 = 10, claude-read: Trashing a card from an app's Library makes the next Home or Discover visit draw fresh instead of from memory. This is consistent with the api.ts clear, but the spec's wording ties the item-action clear to Discover and Recommended See all only.
  - F3 × I1 = 3, claude-verify: Trashing a card or running an item action on any surface, Library included, empties the Home and Discover memory, so the next visit draws fresh once instead of from memory; I3 asks for this.
- claude-read: When the mermaid module fails to load, the fence loses its `mermaid-source` class and shows its source as an unstyled `pre`, not as a `code-block`-styled block. Each later application of the HTML briefly brings back the hidden 10rem frame until the effect removes the class again.
  - F0 × I2 = 0, claude-read: This needs the mermaid chunk to fail to load. The user would see a brief empty frame, then plain source text.
  - F1 × I2 = 2, claude-verify: When the mermaid module chunk fails to load, a fence shows its source as an unstyled pre, and each later HTML application briefly brings back the empty 10rem frame.

## Findings

A: 0
B: 7
C: 0

### claude-read:F1 — bucket B, LOW, open

Claim: The diff changes the shared PDF document state shape (a new `loadFailed` field) in frontend/src/lib/pdfController.ts and frontend/src/components/FileDetail/pdf/usePdfState.ts, and neither file is in the touch-point list.
Impact: `PdfDocumentState`/`PdfController` is the controller handed out through `onPdfController`. A reviewer working from the touch-point list would not check other readers of this state, such as the Pages panel or any addon that reads the controller, against the new field.
Evidence: frontend/src/lib/pdfController.ts: `loadFailed: boolean` is added to PdfDocumentState and to the change check in `set`. frontend/src/components/FileDetail/pdf/usePdfState.ts: NO_DOCUMENT gains `loadFailed: false`. ShellLayout.tsx reads `pdfState.loadFailed` to remove the Pages tab.
Repro: Compare the touch-point list (212 lists FilePreview, PdfPreview, PdfCanvas, pdfPageProgress, ShellLayout, MarkdownPreview, globals.css, messages-core) with the diff's file list.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Add pdfController.ts and usePdfState.ts to the spec's 212 touch points. If the controller is part of an addon-facing surface, check whether docs/ADDON-DEVELOPMENT.md needs a line.

</details>

### claude-read:F2 — bucket B, LOW, open

Claim: The item-action memory clear is in frontend/src/components/appshell/CardFileMenu.tsx and frontend/src/components/videoapp/VideoCard.tsx, neither of which is a touch point. VideoShelfPage.tsx, the planned place, is not changed.
Impact: The clear now runs wherever a card with item actions or the card file menu is used. That is wider than 'run from Discover or from the Recommended See all page', and reviewers checking the planned files would miss it.
Evidence: VideoCard.tsx:204 and :221 call `clearAll()` on item-action success and on undo success. CardFileMenu.tsx calls `clearAll()` before `owner.onRemoved` and on undo. Grep shows VideoShelfPage.tsx has no clearAll.
Repro: grep clearAll in frontend/src/components: matches in VideoCard.tsx and CardFileMenu.tsx, none in VideoShelfPage.tsx or videoapp/useDiscover.ts.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Name VideoCard.tsx and CardFileMenu.tsx in the 'Shared memory and its upkeep' touch points in place of VideoShelfPage.tsx.

</details>

### claude-read:F3 — bucket B, INFO, open

Claim: frontend/src/components/videoapp/useRemovableItems.ts gains a module-wide version counter and `useRemovableItemsVersion` subscription, and the file is not in the touch-point list.
Impact: Every item-action removal or undo anywhere now re-renders the video app's useDiscover. A reader working from the touch-point list would not look for this cross-component coupling.
Evidence: useRemovableItems.ts adds `anyListeners`, `operationsVersion` and `useRemovableItemsVersion()`. videoapp/useDiscover.ts calls `useRemovableItemsVersion()` so that `withoutRemovedItems` filtering is reflected in the save.
Repro: Read the diff of useRemovableItems.ts and its import in videoapp/useDiscover.ts.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:F4 — bucket B, INFO, open

Claim: frontend/src/components/videoapp/useVideoApp.ts and frontend/src/components/readingapp/useReadingApp.ts gain a `countFailed` field on the app state, and neither file is in the touch-point list.
Impact: The app-state interface used by both apps' headers and shelf pages changes outside the planned files.
Evidence: useVideoApp.ts and useReadingApp.ts each add `countFailed: counted.status === "failed"` to the returned state and to the interface.
Repro: Compare the diff file list with the 211 touch points.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:F5 — bucket B, INFO, open

Claim: A new module frontend/src/lib/stableJson.ts is added outside the touch-point list, and it duplicates the `stableJson` already exported by videoapp/discoverCache.ts.
Impact: The two apps now build memory keys with two separate serializers. If one is changed later, the reading app's and the video app's key rules can drift apart without anything noticing.
Evidence: lib/stableJson.ts is a new file. readingapp/useDiscover.ts imports `@/lib/stableJson`. VideoApp.tsx:20 and VideoShelfPage.tsx:25 import `stableJson` from `./discoverCache`.
Repro: grep stableJson in frontend/src.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:F6 — bucket B, INFO, open

Claim: The global test setup frontend/src/test/setup.ts now clears shelf memory before every test, and the file is not listed among the planned test touch points.
Impact: Every unit test in the suite resets the memory. A suite that depends on memory surviving across tests can only see it within one test.
Evidence: setup.ts imports `clearAll` from ../lib/shelfSnapshot and calls it in the global beforeEach.
Repro: Read the diff of frontend/src/test/setup.ts.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:F7 — bucket B, INFO, open

Claim: The diff edits docs/user-guide/reading.md and docs/user-guide/video.md, and neither page is in the touch-point list.
Impact: The user guide changes outside the plan. The edits only remove the description of staged loading, which CLAUDE.md requires to stay in step with the behaviour.
Evidence: docs/user-guide/video.md removes the placeholder-shelf sentence. docs/user-guide/reading.md drops 'each loading on its own'.
Repro: Look at the diff headers for docs/user-guide/*.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

## Not verified

- claude-read: I did not run any tests or the e2e fixtures.
- claude-read: I did not read whole files for DriveHome.tsx, PdfPreview.tsx, the two useDiscover.ts files or pdfPageProgress.ts outside the diff hunks.
- claude-read: I did not check whether PdfController or PdfDocumentState is exposed to addons through a documented extension point.
- claude-read: I did not check whether the outline loader sets `outline` to [] on failure, which the Pages tab's removal rule depends on.
- claude-verify: I did not run the diff against origin/develop, so the user-guide removals and the claim that VideoShelfPage.tsx is unchanged rest on the files as they stand at this commit.
- claude-verify: I did not check the CLS measurements or the e2e layout tests.
- claude-verify: I did not check whether the touch-point list in the spec file differs from the list quoted in the brief.

TOTAL: 7 findings
