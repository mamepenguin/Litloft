# Triage: r7

## Warnings

- R-5 ran at d67145eb4b1a78b817978091f4ba2779949b88fa, and these files changed since: ios/LitloftShare/ShareSheetModel.swift, ios/LitloftShare/ShareSheetView.swift; run R-5 again if any of them changes what a user sees

## Trajectory

This run:
- claude-read: Only one fix round follows r6. cb95507 adds a wait on kindResolution to three more entry points (retryItem, saveAsLink, saveAsClip) and adds a `.disabled(resolvingKind)` to the row offers. Both repeat a guard that the earlier round added only to retry() and the toolbar 再試行, so the same kind-pending gate has now been added path by path, not once at the queue boundary. That is a mild sign of patching: the design blocks every entry point separately, and any future entry point must remember to do the same. The same commit removes a prediction rather than adding one: the unconditional `.stopped` becomes conditional on the queue's state. 6c9b5fe and ef742d2 change only tests and add no product branch or state.

Earlier runs:
- none

C findings so far: 0

## Verdict

Verdict: PASS

Reasons:
- none

## Read coverage

Product files:
- addons/media_import/backend/router.py — partial: I read lines 150-229, which cover create_loft with both changed hunks. The import hunk I read in the diff.
- addons/media_import/backend/schemas.py — full: The whole change, including the LoftCreateRequest class, is in the diff hunk I read.
- addons/media_import/backend/service.py — partial: I read lines 255-294 (_title_fetch_failure_code) and 745-844 (create_loft_sync). The import hunk I read in the diff.
- ios/LitloftShare/Localizable.xcstrings — full: I read every changed hunk (share.saveAsClip, share.video, share.videoUnavailable) in the diff.
- ios/LitloftShare/ShareAPIClient.swift — full: I read every changed hunk in the diff with its enclosing function: addonStatus, policyAllowsURLImport, importLink and the pathTemplate table.
- ios/LitloftShare/ShareNote.swift — full: The diff covers the whole enum.
- ios/LitloftShare/ShareSendQueue.swift — full: I read the whole file, lines 1-838.
- ios/LitloftShare/ShareSheetModel.swift — full: I read the whole file, lines 1-412.
- ios/LitloftShare/ShareSheetView.swift — full: I read the whole file, lines 1-474.
- ios/LitloftShare/ShareStrings.swift — full: I read both changed hunks with their enclosing switch statements in the diff.
- ios/LitloftTests/MiniPlayerShellContractTests.swift — full: I read the changed hunk with its enclosing function, webPlayerMessages, in the diff.
- ios/LitloftTests/ShareLogTests.swift — full: I read the changed hunk with its enclosing parameterised test in the diff.
- ios/LitloftTests/ShareNoteTests.swift — full: I read both changed hunks with their enclosing tests in the diff.
- ios/LitloftTests/ShareRoutingModelTests.swift — full: New file. I read all of it in the diff, including rowRetryWaitsForTheNewKind.
- ios/LitloftTests/ShareSendQueueTests.swift — full: I read the changed hunk with its enclosing test, textCreate, in the diff.
- ios/LitloftTests/ShareStringCatalogueTests.swift — full: New file. I read all of it in the diff.
- ios/LitloftTests/ShareVideoQueueTests.swift — full: New file. I read all of it in the diff.

Test files:
- addons/media_import/backend/tests/test_spec_addon_201_link_arrival.py — full: New file. I read all of it in the diff.

## Unspecified behavior, recorded

- claude-read: After a re-pick, resolveKindForQueue sets the preview's linkKind to the new drive's decision even when the queued item's kind is fixed (it fell back or was saved as another kind), so the preview label can disagree with what the row sends.
  - F1 × I2 = 2, claude-read: It needs a 403/404 stop on an item that already fell back, followed by a re-pick. The preview then reads 動画 while the row is a clip or a link note.
  - F0 × I2 = 0, claude-verify: It needs a 403/404 stop, a drive re-pick, and a link item whose kind was already fixed by a fallback or by save-as-other-kind, and in normal use that sequence almost never happens; when it does, the user sees only a preview label that disagrees with the kind the row actually sends.
- claude-read: A text item's row name is computed with folder "" (ShareSendQueue.swift:823), while a link note's row name includes the folder (:825), so the two note kinds are named differently in the status list.
  - F2 × I1 = 2, claude-read: A text share whose row stays visible after a failure shows a bare file name. A link-note row shows the folder path. This is cosmetic.
  - F3 × I1 = 3, claude-verify: A failed or pending text share lists its row as the bare file name, while a link note lists folder/name (ShareSendQueue.swift:823 vs :825); this is a small visual inconsistency, and the saved file itself is correct.
- claude-read: Any 2xx /link answer counts as saved, and if the answer has no filename string the row keeps showing the URL's host.
  - F0 × I1 = 0, claude-read: Media Import always answers 200 with LoftCreateResponse, which includes filename, so only a malformed server answer would reach this.
  - F0 × I2 = 0, claude-verify: Media Import's /link always returns a filename on success, so the host is shown only for a malformed 2xx answer, and the sheet closes once every item is saved anyway.

## Findings

A: 0
B: 2
C: 0

### claude-read:TP-1 — bucket B, INFO, open

Claim: ios/LitloftTests/MiniPlayerShellContractTests.swift is still part of this change with a mini-player message-path repair that has nothing to do with share routing.
Impact: Users see no effect. Scope: the ios/LitloftTests/ touch point covers tests for the URL shape, the kind, the answers and the names, not the mini player.
Evidence: MiniPlayerShellContractTests.swift:24 now reads frontend/src/messages-core/<locale>.json. This is unchanged since r6, and no fix commit addressed it.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Either name it in the touch points as an incidental test repair, or move it to its own change.

</details>

### claude-read:TP-2 — bucket B, INFO, open

Claim: The addons/media_import gitlink is still pinned to beb5da7, the addon's feature/link-arrival commit, but the touch point says to bump the gitlink only after the addon PR merges.
Impact: If the addon PR is squashed or rebased when it merges, the core pin points at a commit that is not on the addon's main line. A fresh clone or a submodule update could then fail to find it, or pair new core code with an addon state other than the one reviewed.
Evidence: The diff header still moves addons/media_import from 1c417af to beb5da7. docs/process/reviews/feature-share-routing/decisions.md:7 records beb5da7 as the feature/link-arrival commit. None of the fix commits cb95507, 6c9b5fe, ef742d2 or 9fc977c touches the gitlink. CLAUDE.md (Git section) requires merging inside the addon first and then bumping the pointer to the merged commit.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Before the core PR merges, re-pin addons/media_import to the addon's merged main commit.

</details>

## Not verified

- claude-read: I did not run the Swift or Python test suites, the build or the simulator. Every claim comes from reading the code.
- claude-read: I did not check whether addon commit beb5da7 has been merged to the addon's main branch.
- claude-read: I did not check whether SwiftUI's `.disabled` on StatusRow blocks the bordered offer buttons inside it in every case.
- claude-read: I did not read the conftest fixtures (media_import_db, drive_path) or the core inbox.record_arrival and notify implementations.
- claude-verify: The exact gitlink SHA in the core tree at 9fc977c; the binary index and objects cannot be read with these tools, so it was inferred from the reflog commit message and the submodule refs.
- claude-verify: Whether the addon PR has merged on the remote since the local fetch (local origin/main is 1c417af).
- claude-verify: The behaviour of the iOS and addon code against invariants I1-I11 beyond the two listed findings.

TOTAL: 2 findings
