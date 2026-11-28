# Triage: r7

## Trajectory

This run:
- claude-read: cb14792 swaps the boolean popstate flag for a route-tied mark, so it replaces the earlier mechanism rather than layering on it. It also adds new state and predictions on top of the same idea, inferring Back / Forward from popstate: an internalSteps counter with markInternalHistoryStep at useFullscreen's history.back(), a committedRoute field and a commitRoute step in the store, noteRouteCommit retirement, and a reset of the restoring flag on every route change. Each of these patches a case the previous guess about navigation kind got wrong. That is the design being patched, not simplified, and the next uncovered history.back() caller (DirtyBlocker, for example) is where the next patch would go. 1b2bab2 removes a branch: it reverts data-player-layer to the slot id that existed before this branch and moves the file id to a separate attribute. Only the r6 record is available, so I cannot say whether earlier rounds added the same kind of patch.

Earlier runs:
- none

C findings so far: 0

## Verdict

Verdict: PASS

Reasons:
- none

## Read coverage

Product files:
- frontend/e2e-components/fixtures/app.tsx — partial: Only the two diff hunks (imports and ARRANGEMENTS spread).
- frontend/e2e-components/fixtures/miniPlayerBox.tsx — full: New file, read whole in the diff.
- frontend/e2e-components/fixtures/miniPlayerChrome.tsx — full: New file, read whole in the diff.
- frontend/e2e-components/mini-player-box-desktop.spec.ts — full: New file, read whole in the diff.
- frontend/e2e-components/mini-player-box-keys-desktop.spec.ts — full: New file, read whole in the diff.
- frontend/e2e-components/mini-player-box-requests-desktop.spec.ts — full: New file, read whole in the diff.
- frontend/e2e-components/mini-player-box.measure.ts — full: New file, read whole in the diff.
- frontend/e2e-components/mini-player-chrome-desktop.spec.ts — full: New file, read whole in the diff.
- frontend/e2e-components/projects.ts — partial: Only the DESKTOP_ONLY hunk.
- frontend/e2e-components/spec-viewport.spec.ts — partial: Only the AT_THE_DESKTOP_WIDTH hunk.
- frontend/e2e-components/stubs/next-navigation.ts — partial: The diff hunks for the header comment and useRouter.
- frontend/src/components/AppShell.tsx — partial: The diff hunks (route memo, navigate callback, provider props).
- frontend/src/components/FilePreview.tsx — partial: The diff hunks (PlayerSlot props, usePlayerSessionBlocks for audio).
- frontend/src/components/SelectionBar.tsx — partial: The diff hunks (the layout effect and the bar ref).
- frontend/src/components/ShortcutsProvider.tsx — partial: The diff hunks (gate subscription, player-context skip, sheet filter).
- frontend/src/components/VideoPlayer.tsx — partial: The diff hunks (double-click full screen in the box, browser-controls button hidden).
- frontend/src/components/folder/RightPaneFile.tsx — partial: The diff hunk (noteFileRecord/noteFileRecordFailed), plus grep of the initialTime derivation at line 106.
- frontend/src/components/player/MediaControls/hooks/usePlayerGestures.ts — partial: The handleDoubleClick diff hunk.
- frontend/src/components/player/hooks/useFullscreen.ts — partial: The diff hunks: leaveAllFullscreen, leaver registration, markInternalHistoryStep in unwindHistoryEntry.
- frontend/src/components/player/layer/PlayerLayer.tsx — partial: All diff hunks, plus the file at lines 340-419 (route effect with commitRoute, gate and full-screen effects) and grep of line 523-524.
- frontend/src/components/player/layer/PlayerLayerContext.ts — partial: All diff hunks, which cover nearly the whole store (register, update, resolve, commitRoute, attachExisting, closeSession), plus the cb14792 fix diff.
- frontend/src/components/player/layer/PlayerSlot.tsx — partial: The diff hunks (props and registration fields).
- frontend/src/components/player/layer/index.ts — full: A four-line file, seen whole in the diff.
- frontend/src/hooks/useShortcuts.ts — partial: The diff hunks only.
- frontend/src/lib/api.ts — partial: The diff hunks for deleteFile, deleteFolder, batchDelete, notifyAnsweredRemovals, purgeFile, batchPurge.
- frontend/src/lib/bottomChrome.ts — partial: The diff hunks, which cover most of the file.
- frontend/src/lib/fileRecordStatus.ts — full: New file, read whole in the diff.
- frontend/src/lib/mediaClock.ts — partial: Only the refreshMediaClock hunk.
- frontend/src/lib/mediaSession.ts — partial: The diff hunks (navigation suppression bindings and cleanup).
- frontend/src/lib/navigationKind.ts — full: New file, read whole in the branch diff and in the cb14792 fix diff.
- frontend/src/lib/playerKeyGate.ts — full: New file, read whole in the diff.
- frontend/src/lib/playerSessionEvents.ts — full: New file, read whole in the diff.
- frontend/src/lib/shortcuts.ts — partial: Only the ShortcutContextDef hunk.

Test files:
- frontend/src/__tests__/row-action-reveal.test.ts — partial: Only the count hunk.
- frontend/src/__tests__/uploadDrawerPlacement.test.tsx — partial: The diff hunks.
- frontend/src/components/__tests__/MenuButton.test.tsx — partial: Only the useRouter mock hunk.
- frontend/src/components/__tests__/ShortcutsProvider.player.test.tsx — full: New file, read whole in the diff.
- frontend/src/components/player/MediaControls/__tests__/MediaControlsContainer.test.tsx — partial: The diff hunks.
- frontend/src/components/player/layer/__tests__/PlayerLayer.test.tsx — partial: The new reading-anchor case from the 1b2bab2 diff, plus grep of line 94.
- frontend/src/components/player/layer/__tests__/PlayerSession.test.ts — full: New file, read whole in the diff, plus the cb14792 changes.
- frontend/src/lib/__tests__/mediaSession.test.ts — partial: The diff hunks.
- frontend/src/lib/__tests__/playerSessionHooks.test.ts — full: New file, read whole in the diff.

## Unspecified behavior, recorded

- claude-read: The traversal mark compares window.location.search byte for byte with Next's searchParams.toString(), so a Back / Forward to a URL whose query was not written in URLSearchParams form is not recognised as a traversal (SmartFolderSaveButton.tsx:375 writes `queue=smart:` with a raw colon).
  - F0 × I2 = 0, claude-read: It matters only when such a URL also carries `t`. No producer I found writes both (passage links go through the /files redirect, which canonicalises with URLSearchParams), so the boxed player would seek on Back only in a case that ordinary use does not create.
  - F1 × I3 = 3, claude-verify: The case needs a session to exist for a file. The user then goes Back or Forward to that file's smart-queue URL (written with a raw `queue=smart:` colon at SmartFolderSaveButton.tsx:375), and that URL also has to carry `t`. window.location.search keeps the raw colon while AppShell.tsx:136 builds the query with searchParams.toString(), which encodes it as %3A, so the traversal is not recognised. The player then jumps to the old `t` instead of keeping its time, a rare and easily corrected seek.
- claude-read: While the session is Pending or Detached the layer element keeps an empty data-player-layer attribute, so a reading-anchor probe that lands on the box resolves to an element inside the box instead of to a slot.
  - F1 × I1 = 1, claude-read: The box sits at the bottom right and the probes run near the top of the content, so a focus-mode layout change would rarely, if ever, take its anchor from the box.
  - F1 × I2 = 2, claude-verify: readingAnchor.ts:52-57 probes only 2-60px below the top of the visible content, while the box sits in the bottom-right corner (PlayerLayer.tsx:523 sets the attribute to an empty string when not attached). A probe almost never lands on the box. If it does, it resolves to an element inside the box and not a slot, and at worst a reading position is restored slightly off.

## Findings

A: 0
B: 1
C: 0

### claude-read:F1 — bucket B, LOW, open

Claim: The retirement of a traversal mark for another location in noteRouteCommit (navigationKind.ts) is not exercised by any test, so removing it would leave every test green.
Impact: Without the retirement, a viewer could press Back to `?file=A&t=10`, leave for another page by a link, and later follow a link back to the identical `?file=A&t=10` while A is boxed. Attach would then read the old mark as a traversal and skip the seek that I7 requires ('also when it equals the earlier link's'). Today's code handles this. The gap is that nothing would catch a regression.
Evidence: navigationKind.ts:59-62 noteRouteCommit clears `landed` when it differs from the committing route. PlayerSession.test.ts 'a session started on a page reached by Back seeks a later t link' commits the same route the mark landed on, and then updates with a different t. takeRouteTraversal's own comparison (navigationKind.ts:49-55) already makes that update return false, so the test passes with or without the retirement. No e2e case dispatches a popstate: the fixture's __fixtureNavigate is always a push, so I7's Back / Forward clause has no real-browser test.
Repro: not_reproduced. Mutation reasoning: replace the body of noteRouteCommit with `internalSteps = 0;`. Every case in PlayerSession.test.ts still passes, because none of them commits a route different from the mark and then returns to the marked route by a link.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Add a unit case: traverse to R with t, commit a different route, then set the route back to R by a link and register a slot. Expect a seek.

</details>

## Not verified

- claude-read: I ran no test, build or browser. All conclusions come from reading the code.
- claude-read: I did not confirm that the popstate listener in navigationKind runs before Next's router renders, in every Next version the project might use.
- claude-read: I did not read every product file in full. Most were reviewed through the diff hunks given in the prompt.
- claude-read: I did not check whether a queue page's autoPlay can be true on a Restore attach, which would play a paused boxed video (pre-existing in r6 if so).
- claude-read: I did not trace DirtyBlocker's history manipulation against the new mark.
- claude-verify: I did not run the unit or e2e suites, and I did not mutate line 61 to confirm that every test stays green. The claim rests on tracing the code by hand.
- claude-verify: I did not check whether other query values, such as spaces or folder paths, differ between window.location.search and URLSearchParams.toString() in ordinary links.
- claude-verify: I did not check the box's on-screen geometry against readingAnchor probe positions in a real browser.

TOTAL: 1 findings
