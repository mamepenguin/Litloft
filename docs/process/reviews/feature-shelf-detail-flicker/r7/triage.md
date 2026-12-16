# Triage: r7

## Trajectory

This run:
- claude-read: There is one fix round since r6, commit 13ef44f7. It adds no branch, state or prediction, and it removes a duplicated helper: discoverCache.ts's private stableJson is gone and the module re-exports the shared lib/stableJson.ts. This consolidates code and does not patch the design. The other open r6 findings were about touch-point bookkeeping, and this round leaves them as they were.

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
- frontend/e2e-components/build-bundle.ts — partial: Not changed by commit 13ef44f7; I read only the full-change diff hunk in the brief.
- frontend/e2e-components/discover-prefix.cases.ts — partial: Not changed by this commit; I read only the full-change diff hunks in the brief.
- frontend/e2e-components/fixtures/app.tsx — partial: Not changed by this commit; I read only the full-change diff hunks in the brief.
- frontend/e2e-components/fixtures/discoverPrefix.tsx — partial: Not changed by this commit; I read only the full-change diff hunk in the brief.
- frontend/e2e-components/fixtures/mermaidFrame.tsx — full: New file, read whole in the full-change diff; not changed by this commit.
- frontend/e2e-components/fixtures/videoCardSpacing.tsx — partial: Not changed by this commit; I read only the full-change diff hunks in the brief.
- frontend/e2e-components/mermaid-frame-desktop.spec.ts — full: New three-line file, read whole in the diff.
- frontend/e2e-components/mermaid-frame.cases.ts — full: New file, read whole in the diff; not changed by this commit.
- frontend/e2e-components/mermaid-frame.spec.ts — full: New three-line file, read whole in the diff.
- frontend/e2e-components/projects.ts — partial: Not changed by this commit; I read only the full-change diff hunk.
- frontend/e2e-components/spec-viewport.spec.ts — partial: Not changed by this commit; I read only the full-change diff hunks.
- frontend/e2e-components/stubs/mermaid.ts — full: New file, read whole in the diff.
- frontend/e2e-components/video-card-spacing.cases.ts — partial: Not changed by this commit; I read only the full-change diff hunk.
- frontend/src/app/globals.css — partial: Not changed by this commit; I read only the .mermaid-source hunk.
- frontend/src/components/DriveHome.tsx — partial: Not changed by this commit; I read only the full-change diff hunks.
- frontend/src/components/FileDetail/ShellLayout.tsx — partial: Not changed by this commit; I read only the Pages tab hunk.
- frontend/src/components/FileDetail/pdf/usePdfState.ts — partial: Not changed by this commit; I read only the NO_DOCUMENT hunk.
- frontend/src/components/FilePreview.tsx — partial: Not changed by this commit; I read only the full-change diff hunks.
- frontend/src/components/MarkdownPreview.tsx — partial: Not changed by this commit; I read only the full-change diff hunks.
- frontend/src/components/PdfPreview.tsx — partial: Not changed by this commit; I read only the full-change diff hunks.
- frontend/src/components/ProfileProvider.tsx — partial: Not changed by this commit; I read only the full-change diff hunks.
- frontend/src/components/appshell/CardFileMenu.tsx — partial: Not changed by this commit; I read only the clearAll hunks.
- frontend/src/components/readingapp/DiscoverFace.tsx — partial: Not changed by this commit; I read only the full-change diff hunks.
- frontend/src/components/readingapp/ReadingApp.tsx — partial: Not changed by this commit; I read only the full-change diff hunks.
- frontend/src/components/readingapp/ReadingAppHeader.tsx — partial: Not changed by this commit; I read only the full-change diff hunks.
- frontend/src/components/readingapp/useDiscover.ts — partial: Not changed by this commit; I read the full-change diff hunks and grepped its stableJson import (line 15).
- frontend/src/components/readingapp/useReadingApp.ts — partial: Not changed by this commit; I read only the countFailed hunks.
- frontend/src/components/videoapp/DiscoverFace.tsx — partial: Not changed by this commit; I read only the full-change diff hunks.
- frontend/src/components/videoapp/VideoApp.tsx — partial: Not changed by this commit; I read the full-change diff hunks and grepped its stableJson import (line 20).
- frontend/src/components/videoapp/VideoAppHeader.tsx — partial: Not changed by this commit; I read only the full-change diff hunks.
- frontend/src/components/videoapp/VideoCard.tsx — partial: Not changed by this commit; I read only the clearAll hunks.
- frontend/src/components/videoapp/discoverCache.ts — full: Changed by this commit; I read the whole file at HEAD (lines 1-110).
- frontend/src/components/videoapp/useDiscover.ts — partial: Not changed by this commit; I read the full-change diff hunks and grepped its stableJson use (lines 34, 98, 275, 809).
- frontend/src/components/videoapp/useRemovableItems.ts — partial: Not changed by this commit; I read only the full-change diff hunks.
- frontend/src/components/videoapp/useVideoApp.ts — partial: Not changed by this commit; I read only the countFailed hunks.
- frontend/src/hooks/useEntryVisibility.ts — full: The full-change diff covers the whole hook; not changed by this commit.
- frontend/src/hooks/useInboxCount.ts — full: The full-change diff covers the whole hook; not changed by this commit.
- frontend/src/lib/api.ts — partial: Not changed by this commit; I read only the clearAll hunks.
- frontend/src/lib/pdfController.ts — partial: Not changed by this commit; I read only the full-change diff hunks.
- frontend/src/lib/pdfPageProgress.ts — partial: Not changed by this commit; I read only the full-change diff hunks.
- frontend/src/lib/shelfSnapshot.ts — full: New file, read whole in the diff.
- frontend/src/lib/stableJson.ts — full: Read whole at HEAD (lines 1-17) and compared it with the code the commit removed.
- frontend/src/test/setup.ts — partial: Not changed by this commit; I read only the full-change diff hunks.

Test files:
- frontend/src/__tests__/DriveHome.test.tsx — partial: Full-change diff hunks only; not touched by this commit.
- frontend/src/__tests__/ProfileProvider.test.tsx — partial: Full-change diff hunks only.
- frontend/src/__tests__/accent-budget.test.tsx — partial: Full-change diff hunks only.
- frontend/src/__tests__/driveHomeFailureState.test.tsx — partial: Full-change diff hunks only.
- frontend/src/__tests__/driveHomeHiddenEntries.test.tsx — partial: Full-change diff hunks only.
- frontend/src/__tests__/driveHomeSectionOrder.test.tsx — partial: Full-change diff hunks only.
- frontend/src/__tests__/driveHomeTreeClosable.test.tsx — partial: Full-change diff hunks only.
- frontend/src/__tests__/homeAppEntries.test.tsx — partial: Full-change diff hunks only.
- frontend/src/__tests__/homeAppShortcuts.test.tsx — partial: Full-change diff hunks only.
- frontend/src/__tests__/homeContinueDesk.test.tsx — partial: Full-change diff hunks only.
- frontend/src/__tests__/homeDrawOnce.test.tsx — full: New file, read whole in the diff.
- frontend/src/__tests__/homeLoadingStates.test.tsx — full: New file, read whole in the diff.
- frontend/src/__tests__/homeMemoryAfterTrash.test.tsx — full: New file, read whole in the diff.
- frontend/src/__tests__/homeResumeRows.test.tsx — partial: Full-change diff hunks only.
- frontend/src/__tests__/homeShortcuts.test.tsx — partial: Full-change diff hunks only.
- frontend/src/__tests__/smartCollectionHomeIcon.test.tsx — partial: Full-change diff hunks only.
- frontend/src/__tests__/uploadZoneHosts.test.tsx — partial: Full-change diff hunks only.
- frontend/src/app/drive/[name]/__tests__/page.listingKey.test.tsx — partial: Full-change diff hunks only.
- frontend/src/app/drive/[name]/__tests__/page.test.tsx — partial: Full-change diff hunks only.
- frontend/src/components/FileDetail/__tests__/DocumentController.test.tsx — partial: Full-change diff hunk only.
- frontend/src/components/FileDetail/__tests__/DocumentSideJump.test.tsx — partial: Full-change diff hunks only.
- frontend/src/components/FileDetail/__tests__/DocumentSideSlot.test.tsx — partial: Full-change diff hunks only.
- frontend/src/components/FileDetail/__tests__/FindInFile.epub.test.tsx — partial: Full-change diff hunk only.
- frontend/src/components/FileDetail/__tests__/InspectorTabsSlot.test.tsx — partial: Full-change diff hunks only.
- frontend/src/components/FileDetail/__tests__/PdfPagesTabFromStart.test.tsx — full: New file, read whole in the diff.
- frontend/src/components/FileDetail/__tests__/ViewerShell.test.tsx — partial: Full-change diff hunks only.
- frontend/src/components/__tests__/ArchivePreview.resume.test.tsx — partial: Full-change diff hunk only.
- frontend/src/components/__tests__/DriveHome.driveChange.test.tsx — partial: Full-change diff hunks only.
- frontend/src/components/__tests__/DriveHome.icons.test.tsx — partial: Full-change diff hunks only.
- frontend/src/components/__tests__/FilePreview.pdfPlaceholder.test.tsx — full: New file, read whole in the diff.
- frontend/src/components/__tests__/MarkdownPreview.mermaidMemory.test.tsx — full: New file, read whole in the diff.
- frontend/src/components/__tests__/PdfPreview.openingPage.test.tsx — full: New file, read whole in the diff.
- frontend/src/components/__tests__/PdfPreview.states.test.tsx — full: New file, read whole in the diff.
- frontend/src/components/__tests__/PdfPreview.test.tsx — partial: Full-change diff hunks only.
- frontend/src/components/__tests__/archiveResume.extra.test.tsx — partial: Full-change diff hunk only.
- frontend/src/components/__tests__/componentFixtureParity.test.tsx — partial: Full-change diff hunk only.
- frontend/src/components/__tests__/peakJump.shortcuts.test.tsx — partial: Full-change diff hunk only.
- frontend/src/components/__tests__/persistentHighlights.test.tsx — partial: Full-change diff hunk only.
- frontend/src/components/__tests__/readingVideoLayoutFixtureParity.test.tsx — partial: Full-change diff hunks only.
- frontend/src/components/__tests__/textScrollResume.extra.test.tsx — partial: Full-change diff hunk only.
- frontend/src/components/__tests__/textScrollResume.test.tsx — partial: Full-change diff hunk only.
- frontend/src/components/__tests__/watchedBand.shortcuts.test.tsx — partial: Full-change diff hunk only.
- frontend/src/components/appshell/__tests__/CardFileMenu.itemActionMemory.test.tsx — full: New file, read whole in the diff.
- frontend/src/components/epub/__tests__/EpubPreview.test.tsx — partial: Full-change diff hunk only.
- frontend/src/components/player/MediaControls/__tests__/peakJump.controls.test.tsx — partial: Full-change diff hunk only.
- frontend/src/components/player/MediaControls/__tests__/peakJump.order.test.tsx — partial: Full-change diff hunk only.
- frontend/src/components/player/MediaControls/__tests__/watchedBand.data.test.tsx — partial: Full-change diff hunk only.
- frontend/src/components/player/MediaControls/__tests__/watchedBand.visibility.test.tsx — partial: Full-change diff hunk only.
- frontend/src/components/player/__tests__/peakJump.shell.test.tsx — partial: Full-change diff hunk only.
- frontend/src/components/readingapp/__tests__/ReadingApp.discover.test.tsx — partial: Full-change diff hunks only.
- frontend/src/components/readingapp/__tests__/ReadingApp.discoverDrawOnce.test.tsx — full: New file, read whole in the diff.
- frontend/src/components/videoapp/__tests__/VideoApp.discoverCache.test.tsx — partial: Full-change diff hunks only.
- frontend/src/components/videoapp/__tests__/VideoApp.discoverDrawOnce.test.tsx — full: New file, read whole in the diff.
- frontend/src/components/videoapp/__tests__/VideoApp.discoverPrefix.test.tsx — partial: Full-change diff hunks only.
- frontend/src/components/videoapp/__tests__/VideoApp.discoverProviders.test.tsx — partial: Full-change diff hunks only.
- frontend/src/components/videoapp/__tests__/VideoApp.menuScopes.test.tsx — partial: Full-change diff hunks only.
- frontend/src/components/videoapp/__tests__/VideoApp.states.test.tsx — partial: Full-change diff hunks only.
- frontend/src/components/videoapp/__tests__/discoverHarness.ts — partial: Full-change diff hunk only.
- frontend/src/hooks/__tests__/useEntryVisibility.test.tsx — partial: Full-change diff hunks only.
- frontend/src/hooks/__tests__/useInboxCount.test.tsx — full: New file, read whole in the diff.
- frontend/src/lib/__tests__/epubProgress.test.ts — partial: Full-change diff hunk only.
- frontend/src/lib/__tests__/pdfPageProgress.test.ts — partial: Full-change diff hunks only.
- frontend/src/lib/__tests__/playbackProgress.playedRanges.test.ts — partial: Full-change diff hunks only.
- frontend/src/lib/__tests__/playbackProgress.test.ts — partial: Full-change diff hunks only.
- frontend/src/lib/__tests__/shelfSnapshot.test.ts — full: New file, read whole in the diff.
- frontend/src/lib/__tests__/shelfSnapshotApi.test.ts — full: New file, read whole in the diff.

## Findings

A: 0
B: 0
C: 0


## Not verified

- claude-read: I did not run the type check, the unit tests or the e2e fixtures.
- claude-read: I did not reread the product files from the full change beyond the diff hunks in the brief, so issues outside this commit are not checked again.
- claude-read: I did not open every importer of stableJson to check its compile-time types; I relied on the grep, which shows they all use the unchanged export name.
- claude-verify: That the working tree matches commit 13ef44f71ce623036cc4a74c76c5a695f72d1491; I could not run git.
- claude-verify: I1, I4 and I5, the frame-by-frame drawing rules in DriveHome.tsx and the Discover components.
- claude-verify: I6, unchanged useProfile, Inbox badge and visibility timing.
- claude-verify: I7 and I8, PDF placeholder and Pages tab behaviour; and I9, mermaid frame and SVG memory limit.
- claude-verify: I10, layout-shift (CLS) measurements, which need a real browser.
- claude-verify: A one-by-one check that every api.ts mutation listed in the spec calls clearAll, and that playback progress saves do not.

TOTAL: 0 findings
