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
- open finding claude-read:F1 is bucket A or BLOCKER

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
- frontend/src/components/AppShell.tsx — partial: The diff hunks, plus a grep for the router hooks.
- frontend/src/components/FilePreview.tsx — partial: Lines 60-210, which include all changed hunks inside FilePreview.
- frontend/src/components/SelectionBar.tsx — partial: The diff hunks only (the layout effect and the bar ref).
- frontend/src/components/ShortcutsProvider.tsx — full: Read lines 40-147, the whole provider.
- frontend/src/components/VideoPlayer.tsx — partial: Lines 135-334, the whole of BrowserVideoPlayer.
- frontend/src/components/folder/RightPaneFile.tsx — full: Read the whole file.
- frontend/src/components/player/MediaControls/hooks/usePlayerGestures.ts — partial: Lines 300-350, around handleDoubleClick.
- frontend/src/components/player/hooks/useFullscreen.ts — partial: Lines 150-240 (leave, exit, leaver registration), plus the diff hunk for leaveAllFullscreen.
- frontend/src/components/player/layer/PlayerLayer.tsx — full: Read the whole file.
- frontend/src/components/player/layer/PlayerLayerContext.ts — full: Read the whole file.
- frontend/src/components/player/layer/PlayerSlot.tsx — full: Read the whole file.
- frontend/src/components/player/layer/index.ts — full: A four-line file, seen whole in the diff.
- frontend/src/hooks/useShortcuts.ts — partial: The diff hunks only.
- frontend/src/lib/api.ts — partial: The diff hunks for deleteFile, deleteFolder, batchDelete, notifyAnsweredRemovals, purgeFile and batchPurge.
- frontend/src/lib/bottomChrome.ts — partial: The diff hunks, which cover most of the file.
- frontend/src/lib/fileRecordStatus.ts — full: New file, read whole in the diff.
- frontend/src/lib/mediaClock.ts — partial: Only the refreshMediaClock hunk.
- frontend/src/lib/mediaSession.ts — full: Read the whole file.
- frontend/src/lib/navigationKind.ts — full: New file, read whole in the diff, plus a grep for its callers.
- frontend/src/lib/playerKeyGate.ts — full: New file, read whole in the diff.
- frontend/src/lib/playerSessionEvents.ts — full: New file, read whole in the diff.
- frontend/src/lib/shortcuts.ts — partial: Only the ShortcutContextDef hunk.

Test files:
- frontend/src/__tests__/row-action-reveal.test.ts — partial: Only the count hunk.
- frontend/src/__tests__/uploadDrawerPlacement.test.tsx — partial: The diff hunks.
- frontend/src/components/__tests__/MenuButton.test.tsx — partial: Only the useRouter mock hunk.
- frontend/src/components/__tests__/ShortcutsProvider.player.test.tsx — full: New file, read whole in the diff.
- frontend/src/components/player/MediaControls/__tests__/MediaControlsContainer.test.tsx — partial: The diff hunks.
- frontend/src/components/player/layer/__tests__/PlayerSession.test.ts — full: New file, read whole in the diff.
- frontend/src/lib/__tests__/mediaSession.test.ts — partial: The diff hunks.
- frontend/src/lib/__tests__/playerSessionHooks.test.ts — full: New file, read whole in the diff.

## Needs a human

### unspecified_behavior

Note: Leaving pseudo full screen by its button calls history.back() (useFullscreen.ts:203), which fires popstate and sets the traversal mark. On the same page, the next description or chapter link that changes `t` then does not seek.
- claude-verify: Leaving pseudo full screen by its button calls history.back() (useFullscreen.ts:203), which fires popstate and sets the traversal mark. On the same page, the next description or chapter link that changes `t` then does not seek.
  - F3 × I5 = 15, claude-verify: The trigger is exiting pseudo full screen and then clicking a timestamp link to the same file; the user sees the video keep playing at its old time.
  - single-scored

## Unspecified behavior, recorded

- claude-read: Restore sets session.restoring before it navigates. If the Restore URL no longer shows the file, the flag stays set, and the next attach by a link with `t` keeps the current time instead of seeking.
  - F1 × I3 = 3, claude-read: This needs a Restore that lands on a page without the file, followed by a `t` link to that file. The viewer sees the link's time ignored.
  - F1 × I3 = 3, claude-verify: getRestoreHref (PlayerLayerContext.ts:299) sets restoring only when Restore is clicked; the flag stays set only if the remembered URL no longer shows the file, which is rare, and the user then sees a later t link keep the current time once.
- claude-read: When the box appears, leaveAllFullscreen exits every useFullscreen instance in the app and document full screen, not only the instances inside the layer.
  - F1 × I3 = 3, claude-read: This happens only if another viewer is in full screen at the moment Pending becomes Detached. That viewer drops out of full screen.
  - F1 × I2 = 2, claude-verify: leaveAllFullscreen (useFullscreen.ts:28) runs when the box appears. Another instance would have to be in full screen at that moment, which is unusual since navigating away usually unmounts the page, and the user would see that other full screen close.
- claude-read: While Detached, a cached `ok` record of a video for a `?file=` route that draws no player page (an addon or recovery route) closes the box.
  - F1 × I3 = 3, claude-read: The record cache keeps every record read in the session. The box disappears on a page that has no player.
  - F1 × I3 = 3, claude-verify: The detached branch of resolve() (PlayerLayerContext.ts:273-277) closes the session for any cached video record on a ?file= route; a ?file= route with no player page is rare, and the user sees the box disappear and must reopen the file.
- claude-read: The shortcut sheet's player-context filter is computed at render time from the current focus. Focusing the box does not re-render the provider, so the sheet can list or hide player keys based on focus at an older render.
  - F1 × I1 = 1, claude-read: The sheet is opened with `?`, which first moves focus checks. The viewer may see a sheet that is slightly stale.
  - F2 × I2 = 4, claude-verify: ShortcutsProvider.tsx:141 filters at render time and focus changes do not re-render it. Opening the sheet usually re-renders it, so a stale list shows only if focus moves while the sheet is open, and the only effect is that player keys are listed or hidden wrongly.
- claude-read: The layer's data-player-layer attribute now carries the file id, which other code reads as a slot id.
  - F3 × I3 = 9, claude-read: Toggling focus mode with the video at the top of the visible content may lose the reading position (F2).
  - F2 × I2 = 4, claude-verify: readingAnchor's resolveLayerHit no longer maps a probe on the layer to its slot (PlayerLayer.tsx:522 compared with readingAnchor.ts:68), so after a layout change on a scrolled player page the reading position may be restored against the layer and not the slot, and the user sees a small scroll jump.

## Findings

A: 1
B: 11
C: 0

### claude-read:F1 — bucket A, HIGH, open

Claim: The Back / Forward mark in navigationKind.ts is a global flag that is set by every popstate and cleared only when the layer attaches or a slot's initialTime changes, so a stale mark from an unrelated earlier Back makes a later link navigation with `t` count as a traversal and not seek.
Impact: Here is one path. The viewer reaches a video's page with Back, or presses Back anywhere earlier, or leaves pseudo full screen, which calls history.back(). Nothing consumes the mark after that. Later the viewer follows a same-file link with a new `t` while Attached (I8), or a link with `t` to the boxed file's page (I7). The player keeps its old time. For a YouTube `.loft` this also stops the same-file `t` reseek that worked before this change, because renderInitialTime becomes the current time instead of the requested one.
Evidence: frontend/src/lib/navigationKind.ts:10-21 sets `traversed = true` on any popstate and clears it only in consumeTraversal(). It has exactly two callers: PlayerLayerContext.ts:199, in update(), which runs only when initialTime changed, and PlayerLayerContext.ts:385, in attachExisting(). startSession (PlayerLayerContext.ts:345) never clears it. useFullscreen.ts:199-205 unwindHistoryEntry calls window.history.back(), which fires popstate. When the mark is stale, update() takes the else branch at line 210 and does not seek, and it sets renderInitialTime = readTime(), which reaches LoftPlayer's initialTime through the cloneElement override at PlayerLayer.tsx:502-506.
Repro: not_reproduced. Reasoning: load the page of video A by pressing Back from another page (popstate sets traversed=true, and startSession does not consume it). Then client-side navigate to `?file=A&t=30`. RightPaneFile passes initialTime=30, store.update sees a changed initialTime, consumeTraversal() returns true, and no seek follows. PlayerSession.test.ts resets the flag in beforeEach, so no test covers a stale mark.
Introduced: introduced
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> Record the traversal against the navigation it belongs to, for example by clearing the mark on the next route commit in PlayerLayerFrame's route effect, or by comparing history.state keys, instead of keeping a sticky global flag.

</details>

### claude-read:F2 — bucket B, MEDIUM, open

Claim: The layer's `data-player-layer` attribute now holds the session's file id instead of the served slot's id, so readingAnchor.ts's resolveLayerHit no longer finds the matching `[data-player-slot]`. This reaches a file outside the touch-point list.
Impact: When focus mode changes the layout while the player sits at the top of the visible content, the reading anchor is taken from an element inside the fixed layer, outside the page's scroller, not from the slot. The reader's place on a video page can then jump when focus mode toggles. This is SPEC-CORE-128 behavior, which this spec does not revise.
Evidence: Before this change, PlayerLayer.tsx rendered `data-player-layer={served.id}`. It now renders `data-player-layer={session.fileId ?? served?.id ?? "session"}` (PlayerLayer.tsx:522). PlayerSlot.tsx:117 writes `data-player-slot={id}`, where id comes from useId. readingAnchor.ts:63-70 matches `slot.getAttribute("data-player-slot") === layer.getAttribute("data-player-layer")`, and that is no longer ever true when a fileId is set. readingAnchor.ts is not in the touch-point list.
Repro: not_reproduced. Reasoning from the code: probeAt calls resolveLayerHit, which returns the element inside the layer because no slot id equals the file id.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Keep `data-player-layer` equal to the attached slot's id, or add a separate data attribute for the file id.

</details>

### claude-read:F4 — bucket B, LOW, open

Claim: New module frontend/src/lib/fileRecordStatus.ts, fed from RightPaneFile, is the destination-record source. The touch points name FileDetailContent.tsx and useFileDetailData.ts for this, and neither is changed.
Impact: Only hosts that go through RightPaneFile report a record. A `?file=` route that does not mount RightPaneFile reports nothing, so Pending falls back to the 1 s timer.
Evidence: frontend/src/lib/fileRecordStatus.ts is new. RightPaneFile.tsx:68-80 calls noteFileRecord and noteFileRecordFailed. useFileDetailData.ts:81 also calls getFileShared but reports nothing.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:F9 — bucket B, LOW, open

Claim: usePlayerGestures.ts now calls preventDefault on every fine-pointer double click, for every player and not only in the box. It is not in the touch-point list.
Impact: Small. Any ancestor listener that checks defaultPrevented on a double click over the player now sees it prevented on the file page too.
Evidence: usePlayerGestures.ts:327-337
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:F10 — bucket B, INFO, open

Claim: frontend/src/components/player/layer/index.ts (it now exports usePlayerSessionBlocks) is not in the touch-point list.
Impact: None.
Evidence: The index.ts hunk.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:F11 — bucket B, INFO, open

Claim: The shared e2e stub frontend/e2e-components/stubs/next-navigation.ts now follows pushes when `__fixtureFollowPushes` is set. The stub is outside the fixtures/ directory the touch points name.
Impact: It is opt-in, so existing fixtures are unaffected unless they set the flag.
Evidence: stubs/next-navigation.ts:66-73
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:F12 — bucket B, INFO, open

Claim: Test files outside the planned list were changed or added: components/__tests__/ShortcutsProvider.player.test.tsx, lib/__tests__/playerSessionHooks.test.ts, MediaControls/__tests__/MediaControlsContainer.test.tsx, components/__tests__/MenuButton.test.tsx (a useRouter mock that AppShell now needs) and __tests__/row-action-reveal.test.ts (its count went from 14 to 15).
Impact: None for users. MenuButton needed the mock because AppShell now calls useRouter. The other AppShell tests I checked already mock it.
Evidence: See the diff hunks. The planned tests were useShortcuts.test.ts and bottomChrome.test.ts, and neither was changed.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:F3 — bucket B, INFO, open

Claim: New module frontend/src/lib/playerKeyGate.ts (the key gate and PlayerShortcutsScope) is not in the touch-point list.
Impact: None directly. It is the shared state that ShortcutsProvider and useShortcuts read, and anything it does wrong affects every player shortcut.
Evidence: The diff adds frontend/src/lib/playerKeyGate.ts. The touch points name only useShortcuts.ts and ShortcutsProvider.tsx.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:F5 — bucket B, INFO, open

Claim: New module frontend/src/lib/navigationKind.ts installs a window-level popstate listener at import time. It is not in the touch-point list.
Impact: See F1. It is a global side effect at module load.
Evidence: frontend/src/lib/navigationKind.ts:10-14
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:F6 — bucket B, INFO, open

Claim: New module frontend/src/lib/playerSessionEvents.ts (the removal bus that api.ts publishes on) is not in the touch-point list.
Impact: None observed.
Evidence: frontend/src/lib/playerSessionEvents.ts; api.ts calls noteFileRemoved and noteFolderRemoved.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:F7 — bucket B, INFO, open

Claim: frontend/src/lib/mediaClock.ts gains an exported refreshMediaClock, which runs a tick outside the heartbeat. It is not in the touch-point list.
Impact: An extra tick when the session goes Pending. Low risk.
Evidence: mediaClock.ts adds refreshMediaClock, called from PlayerLayerContext.ts:442.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:F8 — bucket B, INFO, open

Claim: frontend/src/lib/shortcuts.ts gains a `player` field on ShortcutContextDef. It is not in the touch-point list.
Impact: None observed.
Evidence: The shortcuts.ts hunk adds `player?: boolean`.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

## Not verified

- claude-read: I ran no test and no build. All conclusions come from reading the code.
- claude-read: I did not confirm in a browser that the focus-mode reading anchor regresses visibly.
- claude-read: I did not check which other components use useFullscreen, which leaveAllFullscreen would also affect.
- claude-read: I did not read the full LoftPlayer, AudioPlayer or usePlaybackProgress code to confirm the teardown ordering for I1.
- claude-read: I read the e2e spec and fixture files only as they appear in the diff and did not trace the arrangements they depend on (inspectorResponsive, queue-page-video).
- claude-verify: Could not run git diff, so I did not confirm which lines are new compared with origin/develop (F9 preventDefault; that FileDetailContent.tsx, useFileDetailData.ts, useShortcuts.test.ts and bottomChrome.test.ts are unchanged).
- claude-verify: Did not run any test or browser reproduction of F1; the analysis comes from reading the code.
- claude-verify: Did not check whether description timestamps navigate by URL t or seek directly.

TOTAL: 12 findings
