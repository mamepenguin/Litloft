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
- open finding claude-read:I7-1 is bucket A or BLOCKER

## Read coverage

Product files:
- addons/media_import/backend/router.py — partial: Read lines 1-229 (imports, _scoped_drive, create_loft and the changed hunks with their enclosing function).
- addons/media_import/backend/schemas.py — full: Read the whole file.
- addons/media_import/backend/service.py — partial: Read lines 1-45 (imports), 255-289 (_title_fetch_failure_code) and 745-844 (create_loft_sync), which cover every changed hunk and its enclosing function.
- ios/LitloftShare/Localizable.xcstrings — full: Read the whole file.
- ios/LitloftShare/ShareAPIClient.swift — full: Read the whole file.
- ios/LitloftShare/ShareNote.swift — full: Read the whole file.
- ios/LitloftShare/ShareSendQueue.swift — full: Read the whole file.
- ios/LitloftShare/ShareSheetModel.swift — full: Read the whole file.
- ios/LitloftShare/ShareSheetView.swift — full: Read the whole file.
- ios/LitloftShare/ShareStrings.swift — full: Read the whole file.
- ios/LitloftTests/MiniPlayerShellContractTests.swift — full: Read the changed hunk with its enclosing function (webPlayerMessages) in the diff, and confirmed the messages-core files exist.
- ios/LitloftTests/ShareLogTests.swift — full: Read the changed hunk with the enclosing parameterised test in the diff.
- ios/LitloftTests/ShareNoteTests.swift — full: Read both changed hunks with their enclosing tests in the diff.
- ios/LitloftTests/ShareRoutingModelTests.swift — full: New file; read in full in the diff.
- ios/LitloftTests/ShareSendQueueTests.swift — full: Read the changed hunk and its enclosing test textCreate (lines 362-391), and grepped for name assertions.
- ios/LitloftTests/ShareStringCatalogueTests.swift — full: New file; read in full in the diff.
- ios/LitloftTests/ShareVideoQueueTests.swift — full: New file; read in full in the diff.

Test files:
- addons/media_import/backend/tests/test_spec_addon_201_link_arrival.py — full: New file; read in full in the diff.

## Unspecified behavior, recorded

- claude-read: After a re-pick, resolveKindForQueue updates the preview label (linkKind) to the new drive's kind even when the queue item's kind is fixed (it fell back or was saved as another kind), so the preview can read 動画 while the row is a clip or link note.
  - F0 × I2 = 0, claude-read: It needs a 403/404 stop after a fallback and then a re-pick. The viewer sees a preview label that disagrees with what is sent.
  - F1 × I3 = 3, claude-verify: It needs a 403/404 stop followed by a re-pick on an item that already fell back or was saved as another kind (ShareSheetModel.swift:313 sets linkKind regardless of fixedKinds), and the preview then shows a kind label that differs from the row.
- claude-read: resolveKindForQueue sets the sheet state to .stopped(.driveNotAvailable) unconditionally when it finishes, even if a row-level retry saved the item meanwhile.
  - F0 × I3 = 0, claude-read: It needs a row retry during the re-pick resolution. The sheet then says the drive is unavailable and does not auto-close, although the item was saved.
  - F0 × I3 = 0, claude-verify: It needs a row retry during the short kind fetch after a re-pick; then ShareSheetModel.swift:318 shows the drive-not-available stop even though the item was saved, and the sheet does not auto-close.
- claude-read: A 2xx /link answer without a `filename` string leaves the saved row showing the URL's host, and any 2xx (not only 200) counts as saved.
  - F0 × I1 = 0, claude-read: Media Import always returns LoftCreateResponse with filename, so this occurs only with a malformed server answer.
  - F0 × I2 = 0, claude-verify: Media Import always answers 200 with filename, so only a non-conforming server would leave the host as the row name; the sheet closes on save anyway.
- claude-read: A failed video row truncates the host and wraps この動画は取り込めませんでした over several lines beside the two offer buttons (observed in R-5).
  - F2 × I1 = 2, claude-read: Any video-unavailable answer shows a cramped row. The text is still readable.
  - F2 × I1 = 2, claude-verify: Each time a video cannot be imported, the failed row shows a truncated host and a message wrapped over three lines beside two buttons; cosmetic only.
- claude-verify: A text item's row name is computed with folder "" (ShareSendQueue.swift:823), while a link note's row name includes the folder (:825), so the two note kinds are named inconsistently in the status list.
  - F2 × I1 = 2, claude-verify: In a mixed or failed share that leaves rows visible, a text row shows a bare file name while a link-note row shows the folder path.
  - single-scored

## Findings

A: 1
B: 4
C: 0

### claude-read:I7-1 — bucket A, LOW, open

Claim: After a re-pick that follows a 403/404 stop, a row-level 再試行 on the stopped link item is enabled during kind resolution and does not wait for it, so it sends the item's old kind to the new drive before its kind is decided.
Impact: The trigger is a stop on a video or clip share, a pick of another drive, the drive picker closed with its Cancel before the status/policy answers arrive (up to 30 s), and then the row's 再試行. The item is then sent as the old drive's kind: for example a /link to a drive whose policy is off, or a clip where a video was due. resolveKindForQueue then sets the sheet state to .stopped(.driveNotAvailable) unconditionally, which can overwrite a .saved state that the retry produced meanwhile.
Evidence: ShareSheetModel.swift:266-271: retryItem does not await kindResolution, while retry() at :258-259 does. ShareSheetView.swift:162-178: StatusRow offer buttons have no .disabled for .resolvingKind; only the toolbar 再試行 at :49 is disabled. ShareSendQueue.swift:302-304: a stopped item gets offers(for: .driveNotAvailable) = [.retry]. ShareSheetModel.swift:296-319: pickDriveForQueue has already switched queue.destination before the kind is fetched, and :318 sets state = .stopped unconditionally. DrivePicker (ShareSheetView.swift:386-391) normally stays up until pickDrive returns, but its Cancel at :405 dismisses it early.
Repro: Reasoning, not run. Use stoppedThenRepicked with a delayed Notes status, call sheet.model.retryItem(at: 0) instead of model.retry(), and expect a POST with X-Lit-Drive Notes before the status answer. The existing test nothingSentWhileTheNewKindIsPending exercises only model.retry(), so it would not catch this.
Introduced: introduced
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> Have retryItem/saveAsLink/saveAsClip await kindResolution (or disable row offers while state == .resolvingKind), and only set .stopped in resolveKindForQueue when the queue is still stopped.

</details>

### claude-read:T-1 — bucket B, LOW, open

Claim: No test asserts a saved video row's name, so the I6 clause 'a saved video's row shows the response's filename' can regress unnoticed; the same holds for the `.txt` row name of a text item.
Impact: A regression in the row name would pass the suite. R-5 (decisions.md:19) also states that the successful video row's filename was never observed in the app.
Evidence: ShareSendQueue.swift:429 sets statuses[index].name from the response. A grep of ios/LitloftTests for statuses...name or .name == finds no share-queue assertion. ShareVideoQueueTests sendsOnce checks only state. ShareSendQueue.swift:823 (the .txt display name) is likewise unasserted.
Repro: Mutation in thought: delete `if let filename = Self.filename(of: response) { statuses[index].name = filename }` at ShareSendQueue.swift:429. The tests in ShareVideoQueueTests and ShareRoutingModelTests still pass, because none reads statuses[].name.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> In sendsOnce, assert harness.queue.statuses.map(\.name) == ["Shared Video (1).loft"]. Add a row-name assertion for a text item ending in .txt.

</details>

### claude-read:T-2 — bucket B, INFO, open

Claim: ShareStringCatalogueTests matches catalogue entries by their ja/en values only, never by key, so a renamed or misspelled key in Localizable.xcstrings would still pass while the sheet shows the raw key.
Impact: A key typo such as share.videoUnavailable vs share.videoUnavaliable would show the raw key in the sheet and not fail this I8 test.
Evidence: ShareStringCatalogueTests.swift:13-19 maps strings.values and discards the keys. ShareStrings.swift:20 and :37 and ShareSheetView.swift:227 reference the keys share.videoUnavailable, share.saveAsClip and share.video.
Repro: Mutation in thought: rename "share.video" to "share.videos" in Localizable.xcstrings:220. newStrings still passes.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Key the test by the catalogue key used in ShareStrings and ShareSheetView (share.video, share.videoUnavailable, share.saveAsClip).

</details>

### claude-read:TP-1 — bucket B, INFO, open

Claim: The diff reaches ios/LitloftTests/MiniPlayerShellContractTests.swift with a mini-player change (frontend/src/messages -> frontend/src/messages-core) that has nothing to do with share routing, so it is outside the purpose of every touch point even though it sits under the ios/LitloftTests/ umbrella.
Impact: No user-visible effect. The change repairs a contract test whose message path moved (messages-core/{ja,en}.json both contain `player`). It is an unplanned place: the touch point for ios/LitloftTests/ is scoped to 'tests for the URL shape, the kind, the answers and the names'.
Evidence: ios/LitloftTests/MiniPlayerShellContractTests.swift:24 now reads frontend/src/messages-core/<locale>.json; it came from commit 9b0be998e 'fix(ios): read mini player strings from messages-core'. The touch-point list names no mini-player file. frontend/src/messages-core/ja.json and en.json exist and contain a `player` key.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Either name it in the touch points as an incidental test-path repair, or move it to its own change.

</details>

### claude-read:TP-2 — bucket B, INFO, open

Claim: The addons/media_import gitlink is pinned to beb5da7 on the addon's feature/link-arrival branch 'for review', while the touch point says the gitlink is bumped after the addon PR merges.
Impact: If the addon branch is squashed or rebased on merge, the core pin points at a commit that is not on the addon's main line. A later checkout or submodule update could then fail to find the commit, or silently diverge from what was reviewed.
Evidence: Commit 424b29f message: 'pin media_import to the link-arrival branch for review'. The diff moves the gitlink 1c417af -> beb5da7. Touch point: 'The addons/media_import gitlink in the core repository (bumped after the addon PR merges)'. decisions.md:7 says the stack was built with addons/media_import at beb5da7 (feature/link-arrival).
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Re-pin the gitlink to the addon's merged commit before the core PR merges.

</details>

## Not verified

- claude-read: No test suite, build or simulator was run; every claim is from reading.
- claude-read: Whether the addon commit beb5da7 has been merged to the addon's main branch.
- claude-read: How Foundation's URL.path handles a trailing slash on player.vimeo.com/video/N/ and /watch/; I did not check whether those inputs are video-shaped.
- claude-read: Whether a SwiftUI sheet's presentation actually blocks taps on the StatusRow behind it in every detent (this affects the frequency of I7-1).
- claude-read: The body of test_spec_addon_201_link_arrival.py beyond the diff, and conftest fixtures (media_import_db, drive_path).
- claude-verify: I did not run the tests or the app. The I7-1 race was traced statically, not reproduced.
- claude-verify: I did not read the gitlink SHA from the core repository's tree objects; I relied on the addon checkout's HEAD ref and decisions.md.
- claude-verify: I did not review the backend changes in addons/media_import (arrival, inbox transaction, _title_fetch_failure_code).

TOTAL: 5 findings
