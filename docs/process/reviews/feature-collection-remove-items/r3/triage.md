# Triage: r3

## Trajectory

This run:
- claude-read: There are two code fix rounds. Round 1 (83c5ea9d6) added a selection session (state plus ref), dialogStepRef, a runningRef guard for Move, a name stored beside the created collection id, and putBack, which inferred a place from a snapshot. Round 2 (bfbda2985) removed two of these: the session state and its ref are gone, and so is putBack with its inferred place. In their place it compares the selection itself through one ref, and keeps position correct at the reorder so that a plain sort is enough. It also extends the existing runningRef and running lock to Tag instead of adding a new token. So round 2 does not repeat the pattern of adding one token per case; it removes more state than it adds. One prediction remains and was reshaped rather than removed: both rounds decide whether a late answer still belongs to the current selection, first by session and now by Set identity. The identity check is stricter and introduces a small opposite error, ignoring answers when the page itself dropped a file (CR3-1). That is one spot being adjusted twice, not a sign that the whole design is being patched.

Earlier runs:
- r2 / claude-read: There is one code fix round (83c5ea9d6); 6e074de01 is described as recording the review run. That round adds state of the same kind the original already had. The original guards late answers with clockRef, pendingRef, succeededRef, removingRef and keyRef; the round adds a selection session (state plus ref) and dialogStepRef, a second use of runningRef for Move, a name stored beside the created collection id, and an Enter condition. So yes, for late answers the design is being patched: each case gets its own token, and the cases without one remain (CR2-1 and CR2-4). They share one cause, that a Tag run does not lock the bar as Trash and now Move do; one shared in-flight guard would replace several of these tokens. The round also removed things: four copies of the selection reset became one endSelection, and the sort by a stale position is gone, although its replacement putBack infers the place from a snapshot and fails for overlapping failures (CR2-2). With only one fix round, a pattern across rounds cannot be shown yet.

C findings so far: 0

## Verdict

Verdict: PASS

Reasons:
- none

## Read coverage

Scope: fixes since 6e074de019c9e496148200bf6c8eba602cae7189 (ordinal 3)

Product files:
- frontend/src/components/CollectionDetail.tsx — full: Read the whole file.
- frontend/src/components/SelectionBar.tsx — full: Read the whole file.
- frontend/src/components/collection/useCollectionPage.ts — full: Read the whole file.

Test files:
- backend/tests/test_sidebar_change_events.py — full: Read the whole file.
- frontend/src/components/__tests__/CollectionDetail.queue.test.tsx — full: Read the whole file.
- frontend/src/components/__tests__/CollectionDetail.removeItems.actions.test.tsx — full: Read lines 590 to the end in the file and the rest in the supplied diff, which holds the whole new file.
- frontend/src/components/__tests__/CollectionDetail.removeItems.single.test.tsx — full: Read lines 200 to the end in the file and the rest in the supplied diff, which holds the whole new file.
- frontend/src/components/__tests__/CollectionDetail.test.tsx — full: Read the whole file.

## Unspecified behavior, recorded

- claude-read: When the Move dialog is cancelled during a move and the selection is changed, the files that did not move are counted in a toast but are not selected.
  - F1 × I3 = 3, claude-read: Cancelling a slow move does not stop it, so a later toast gives a number of unmoved files without showing which ones they are.
  - F1 × I3 = 3, claude-verify: Cancelling the Move dialog during a slow move and then changing the selection leaves a toast with a number of files that did not move, without showing which ones.
- claude-read: While a Tag run is out, the bar's x, Select all and the tag field are disabled, although cards can still be clicked and the page menu can still end the mode.
  - F2 × I2 = 4, claude-read: During a slow tag run the bar cannot be closed with its own x; the user waits or uses the page's menu.
  - F3 × I1 = 3, claude-verify: Every Tag run from this bar greys its controls until the answer arrives, normally for a moment, and the user can simply wait.
- claude-read: A Tag run whose selection the viewer changed ends without ending selection mode, and its left-out and refused-files toasts are still shown.
  - F1 × I2 = 2, claude-read: Clicking cards during a slow tag run keeps the new selection, and a later message counts files that are not the ones selected.
  - F1 × I2 = 2, claude-verify: Clicking cards while a slow Tag run is out keeps the mode and the new selection, and the user sees a true but late toast about files no longer selected.
- claude-verify: Unticking the last selected file while a Tag run is out unmounts the selection bar, and selecting another file mounts a new bar that is not locked although the first run is still out.
  - F1 × I1 = 1, claude-verify: Needs the whole selection to be changed during a slow Tag run; the user sees an enabled bar, and the first run's answer leaves the new selection alone.
  - single-scored

## Findings

A: 0
B: 2
C: 0

### claude-read:CR3-1 — bucket B, LOW, open

Claim: A Tag run whose selection shrinks because a selected file left the collection during the run no longer ends selection mode or narrows the selection to the refused files.
Impact: A user who applies a tag to a slow batch and meanwhile removes one of the selected files with the left pane's button sees the tag field close, but all other files stay selected. If some were refused, the toast counts them while the selection still holds the tagged files too, so the refused ones cannot be told apart.
Evidence: frontend/src/components/collection/useCollectionPage.ts:254-263 compares the identity of the selection Set captured at the start of the run. Lines 197-199 call keepOnly whenever the items change, and frontend/src/hooks/useSelection.ts:64-67 returns a new Set when a selected file is gone. The pane's remove button stays enabled during a run (frontend/src/components/CollectionItemsPane.tsx:193-203); only the bar is locked. SelectionBar.tsx:396-397 and 405 then call onSelectOnly or onClear, which do nothing. The session check that commit bfbda2985 replaced let both through in this case.
Repro: Traced by reading, not executed. Select a1, b2 and c3, press Apply with PUT /files/batch/tags held, press the pane's Remove from collection on a1 and let it succeed, then answer the tag request with b2 refused. The toast says one file was not tagged, but b2 and c3 both stay selected. With no refusal, b2 and c3 stay selected and the mode stays on. The 'choosing other files' tests change the selection only by clicking cards.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Treat a selection that only lost files which left the collection as the run's own selection, for example by changing the compared token only on the viewer's own selection actions.

</details>

### claude-read:CR3-2 — bucket B, LOW, open

Claim: No test exercises Move down on the real collection page, although this round rewrote its reorder through the shared swapNeighbours helper with a different index from Move up.
Impact: A wrong index in handleMoveDown would move the wrong file and save that order to the server with every test still passing.
Evidence: frontend/src/components/CollectionDetail.tsx:285-302 calls swapNeighbours(detail.items, index), while Move up at 269 passes index - 1. A search of frontend/src, frontend/e2e and frontend/e2e-components for 'Move down', onMoveDown and handleMoveDown finds only checks that the button exists and a CollectionItemsPane unit test with a mock handler (CollectionItemsPane.test.tsx:115-122). CollectionDetail.queue.test.tsx:571 and 595 and CollectionDetail.removeItems.single.test.tsx:345 press Move up only.
Repro: Mutation by reading, not executed: change line 288 to swapNeighbours(detail.items, index - 1). Move up is unaffected and no test found presses Move down on the page, so the mutant should survive. The current code is correct by reading.
Introduced: pre-existing
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Add one page test that presses Move down and checks both the drawn order and the item ids sent.

</details>

## Not verified

- claude-read: No test, type check, lint or build was run; every repro is derived from reading.
- claude-read: The bar's geometry (I10) was not measured in a browser.
- claude-read: The product files outside this round's list were not re-reviewed, apart from reading CollectionItemsPane.tsx, MoveDialog.tsx and useSelection.ts for context.
- claude-read: Whether a browser keeps focus on the tag input when it is disabled and enabled again.
- claude-read: Whether an aborted removal request still reaches the backend through the proxy.
- claude-verify: Nothing was executed: no tests, type check, lint or browser run; both confirmations come from reading the code.
- claude-verify: Git history was not available, so the behavior before commit bfbda2985 was not checked.
- claude-verify: The working tree was read and assumed to equal commit 557945aa8, since git status shows only an untracked review directory.
- claude-verify: The backend, CollectionPicker, FileGrid, FileList, the file menu, message files and documentation were not reviewed.
- claude-verify: The I10 layout at 375px and 640px was not measured.

TOTAL: 2 findings
