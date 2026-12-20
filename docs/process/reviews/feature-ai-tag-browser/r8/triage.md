# Triage: r8

## Warnings

- R-5 ran at d1ade864d8c5125a3a149f1b27c4f5a1ebc4d5ca, and these files changed since: docs/addons/intelligence.md, docs/user-guide/tags-and-relations.md; run R-5 again if any of them changes what a user sees

## Trajectory

This run:
- claude-read: The r7 round (one fix commit) did three things. It replaced the encode call in valid_tag with a per-character sum, which removes the one new failure path that the r6 fix had added and adds no state. It added one line in runApproveAll that skips setResult and setCardErrors when the selected tag differs from the run's tag. It added one test for each. The r7 line is the second guard of the same family as the r6 R7 fix: r6 added selectedTagRef and a tag argument to dropHeldId, and r7 reuses that ref in a second place. Each round patches one more place where tag-keyed state meets a tag switch. The cause is still there. heldIds, files, result and cardErrors are not keyed by tag, and they are not cleared when the tag changes, only when the new ids arrive (S1). So the design is being patched case by case in that area, and the next round will probably add a third guard. A single reset or tag-keyed state would replace all of them. The round removed no branch, but it did remove the lone-surrogate failure path that the previous round introduced.

Earlier runs:
- r7 / claude-read: There is one fix round since r6 (the single fix commit). It fixed R6 by changing the length measure to UTF-16 units and adding two table rows. It fixed R7 by adding one ref (selectedTagRef) and a tag argument to dropHeldId, with two tests. It fixed R9 by deleting a dead block. The R6 fix is a one-line change in the rule itself and adds no state. The R7 fix adds one ref and a guard, which is small but is a piece of state that mirrors the route. Because the guard covers only the held ids and not the result panel or card errors (N2), the same family of race still exists at its edges, so that area is being patched case by case and is worth watching. The round removed one branch (the duplicate ten-tag block). The R6 change introduced one new failure path, the lone-surrogate crash (N1). R8 and R10 were not addressed.

C findings so far: 0

## Verdict

Verdict: FAIL

Reasons:
- open finding claude-read:S1 is bucket A or BLOCKER

## Read coverage

Scope: full (ordinal 2)

Product files:
- addons/intelligence/app/main.py — full: Both hunks (import and include_router) read in the supplied diff.
- addons/intelligence/app/routers/suggested_tag_index.py — full: Whole file opened in the working copy.
- addons/intelligence/frontend/AiTagsPage/AiTagsPageContainer.tsx — partial: Working copy lines 80-160, 290-365 and 555-655, plus the rest through the supplied diff.
- addons/intelligence/frontend/AiTagsPage/AiTagsPagePresenter.tsx — full: New file read in the supplied diff; not changed by r7.
- addons/intelligence/frontend/AiTagsPage/index.ts — full: One-line re-export in the diff.
- addons/intelligence/frontend/FolderAIActionsMenuItems.aiTags.test.tsx — full: New file read in the diff.
- addons/intelligence/frontend/FolderAIActionsMenuItems.test.tsx — partial: Only the changed hunk in the diff.
- addons/intelligence/frontend/FolderAIActionsMenuItems.tsx — partial: Changed hunks (Link import and the menu row) in the diff.
- addons/intelligence/frontend/SuggestedTagsSection.aiTags.test.tsx — full: New file read in the diff.
- addons/intelligence/frontend/SuggestedTagsSection.tsx — partial: Changed hunks (import swap, removed helper, new Link) in the diff.
- addons/intelligence/frontend/aiTagValidity.test.ts — full: New file read in the diff.
- addons/intelligence/frontend/aiTagsHarness.ts — full: New file read in the diff.
- addons/intelligence/frontend/api.ts — partial: Only the added hunk (types and three functions) in the diff.
- addons/intelligence/frontend/mergeAndSaveTags.ts — full: New file read in the diff.
- addons/intelligence/frontend/messages/en.json — partial: Only the added aiTags block and viewAiTags key in the diff.
- addons/intelligence/frontend/messages/ja.json — partial: Only the added aiTags block and viewAiTags key in the diff.
- addons/intelligence/frontend/pages/ai-tags.tsx — full: New file read in the diff.
- addons/intelligence/manifest.json — partial: Only the three added proxy routes in the diff.

Test files:
- addons/intelligence/frontend/__tests__/aiTags.approveAll.test.tsx — full: New file read in the diff.
- addons/intelligence/frontend/__tests__/aiTags.card.test.tsx — full: New file read in the diff.
- addons/intelligence/frontend/__tests__/aiTags.followup.test.tsx — full: New file read in the diff, including the test added in r7.
- addons/intelligence/frontend/__tests__/aiTags.index.test.tsx — full: New file read in the diff.
- addons/intelligence/tests/ai_tag_index_db.py — full: New file read in the diff.
- addons/intelligence/tests/fixtures/ai_tag_validity_cases.json — full: Whole file read in the diff, including the astral rows.
- addons/intelligence/tests/test_spec_addon_218_ai_tag_index.py — full: New file read in the diff, including the lone-surrogate test added in r7.
- addons/intelligence/tests/test_spec_addon_218_ai_tag_manifest.py — full: New file read in the diff.
- addons/intelligence/tests/test_spec_addon_219_dismiss_tag.py — full: New file read in the diff.

## Needs a human

### unspecified_behavior

Note: After choosing another tag, the previous tag's cards stay visible and clickable until the new tag's ids arrive, and Approve then applies the new tag to them.; Every tag list, search, ids or Approve all confirmation request rebuilds the whole index from both databases.
- claude-read: After choosing another tag, the previous tag's cards stay visible and clickable until the new tag's ids arrive, and Approve then applies the new tag to them.
  - F2 × I8 = 16, claude-read: Clicking a card's Approve right after switching tags on a drive where the index request is slow silently writes a tag the file never had as a candidate.
  - F1 × I7 = 7, claude-verify: Clicking Approve or Dismiss on an old tag's card right after choosing another tag, or after the new tag's ids request failed, applies or dismisses the new tag on the wrong file with no visible sign, but the window is short and recoverable by editing the file's tags.
- claude-read: Every tag list, search, ids or Approve all confirmation request rebuilds the whole index from both databases.
  - F10 × I3 = 30, claude-read: Each debounced search and tag click loads all of the drive's file ids and tag pairs, so a large drive can feel slow.
  - F10 × I2 = 20, claude-verify: Every tag list, search, ids or confirmation request recomputes the index from both databases (suggested_tag_index.py:42-74, no cache), which costs a little latency on a home-LAN library of ordinary size.

## Unspecified behavior, recorded

- claude-read: After browser back during Approve all, the new tag's pane shows a progress bar and no cards until the old run ends.
  - F1 × I3 = 3, claude-read: The listing effect is paused while running, so the viewer sees an empty pane for the length of the run.
  - F1 × I3 = 3, claude-verify: Pressing browser back during a running Approve all shows the new tag's pane with a progress bar and no cards until the run ends, which is odd but self-resolving.
- claude-verify: Approve all can start while a single-card Approve is still in flight, because handleApproveAll does not check busyIds. Both then process the same file at once.
  - F1 × I4 = 4, claude-verify: It needs a click on Approve all within the milliseconds to seconds of a card Approve. The usual outcome is the same tag saved twice, or one ConflictError retry, and a possible false failure shown.
  - single-scored

## Findings

A: 1
B: 2
C: 0

### claude-read:S1 — bucket A, MEDIUM, open

Claim: When the viewer chooses another tag, the page keeps the previous tag's held ids, cards and Approve all result until the new ids response arrives, while Approve, Dismiss and Retry failed already act on the new tag.
Impact: Within the request time of the ids endpoint (it rebuilds the whole index on every request, with a 5 s target on large drives), the cards of tag A are still on screen under tag B's chip. Approve on one of them saves tag B onto a file that never had B as a candidate, and the card then leaves. Dismiss sends B for that file, which is a harmless no-op. Retry failed in a leftover result panel of tag A runs A's failed file ids with tag B. This is a silent wrong tag write on real files, and it needs a click inside the loading window.
Evidence: AiTagsPageContainer.tsx:298-345: when selectedTag changes the effect only sets tagFilesLoading and clears the error. heldIds, files, result and cardErrors are reset only inside the .then (lines 322-328). handleApprove (~line 470), handleDismiss and handleRetryFailed (640-645) read selectedTag, which is already the new tag. The listing effect (355-) does not clear files either. The Presenter disables card buttons only for running !== null or busy (AiTagsPagePresenter.tsx, AiTagCard locked).
Repro: not_reproduced. Open ?tag=beach, then click the row 'sunset' and click Approve on a beach card before the sunset ids response returns (delay the /suggested-tag-index/files response). The file gets 'sunset' as a tag.
Introduced: introduced
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> Clear heldIds, files, result and cardErrors synchronously when selectedTag changes, or disable card actions and Retry failed while tagFilesLoading is true, or key the held state by tag and ignore it when the tag differs.

</details>

### claude-read:S2 — bucket B, LOW, open

Claim: The r7 fix for N2 and V1 (a tag check before setResult in runApproveAll) covers only a run that ends after the route changed. A run whose route changes stays running and keeps starting files for the old tag, and the new tag's pane then shows no cards while it runs.
Impact: After browser back during Approve all, the page shows the new tag's chip, a progress bar and no cards (the listing effect is skipped while running !== null) until the whole run for the old tag ends. Nothing is written wrongly. The viewer sees an empty pane for the duration of the run.
Evidence: AiTagsPageContainer.tsx:355-364 returns early when running !== null; runTokenRef is bumped only on unmount (lines ~219-221); handleSelectTag blocks only the in-page buttons (647-651), not browser navigation.
Repro: not_reproduced. Start Approve all on a large tag, press browser back to another ?tag=, observe the pane.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:S3 — bucket B, INFO, open

Claim: The r7 round did not address R8 (Approve all is not guarded by busyIds) or R10 (the TagEditRefusedError reason text is never asserted), and the lone-surrogate fix has a test only for valid_tag, not for the endpoint answering 200 with such a stored row.
Impact: A card Approve can overlap an Approve all on the same file in a narrow window, and approveErrorKey could stop recognising TagEditRefusedError without a test failing. Both are small.
Evidence: AiTagsPageContainer.tsx:524-531 (handleApproveAll checks running and confirmBusy only); aiTags.card.test.tsx and aiTags.approveAll.test.tsx throw a plain Error for the refused-note case; test_spec_addon_218_ai_tag_index.py:262-267 tests valid_tag only.
Repro: not_reproduced. Mutation: make approveErrorKey always return errorSaveFailed; no listed test should fail.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

## Not verified

- claude-read: I could not run any test, type-check or lint.
- claude-read: I read most files through the supplied diff. In the working copy I opened suggested_tag_index.py in full, AiTagsPageContainer.tsx lines 80-160, 290-365 and 555-655, and the TAG_RE and length rules in frontend/src/lib/frontmatter.ts.
- claude-read: I did not trace the Presenter's card disabling in the working copy, so the S1 claim that card buttons stay enabled during loading rests on the diff.
- claude-read: I did not measure the 5 s target for 50,000 files, which the spec assigns to R-5.
- claude-read: I did not recheck r6 findings R1 to R5 against the code. I took them as unchanged.
- claude-read: I did not compare Python \w with \p{L}\p{N} over every Unicode category.
- claude-verify: I did not run any test. I could not run commands.
- claude-verify: I did not read the backend routers, core validators or manifest beyond locating the index-building function.
- claude-verify: I did not check mergeAndSaveTags or the ConflictError retry path (I14).
- claude-verify: I did not check the exact timing window of the ids request in a real browser.
- claude-verify: I did not read the Presenter lines 1-440, the card component or the messages files in full.

TOTAL: 3 findings
