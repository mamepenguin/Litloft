# Triage: r9

## Trajectory

This run:
- claude-read: Reading the fix diffs in order: r6 added selectedTagRef and a tag argument to dropHeldId (a ref and a guard). r7 added a second guard on setResult/setCardErrors that reads the same ref, and replaced the encode call in valid_tag with a per-character sum (which removed the one failure path the previous round had added). r8 adds a new state (loadedTag) and a render-phase reset block that drops cards, held ids, page, result and card errors in the render that sees another tag. This is the root-cause step that r8's review proposed, and it makes the old stale-card window impossible, but it removed nothing: the two earlier guards remain, and the same reset now lives in three places (render block, the `!selectedTag` branch of the ids effect, the `.then` of the ids request). So each round still adds a branch or a piece of state on top of the earlier one, and the design is being patched, though r8 is the first round that addresses the cause and not an edge. The edges that stay unguarded are the async tails of handleApproveAll and of the card-action error paths (T1), and the run that continues after browser back (S2). A single reset, with the guards deleted, or keying the container by tag, would end the series.

Earlier runs:
- r7 / claude-read: There is one fix round since r6 (the single fix commit). It fixed R6 by changing the length measure to UTF-16 units and adding two table rows. It fixed R7 by adding one ref (selectedTagRef) and a tag argument to dropHeldId, with two tests. It fixed R9 by deleting a dead block. The R6 fix is a one-line change in the rule itself and adds no state. The R7 fix adds one ref and a guard, which is small but is a piece of state that mirrors the route. Because the guard covers only the held ids and not the result panel or card errors (N2), the same family of race still exists at its edges, so that area is being patched case by case and is worth watching. The round removed one branch (the duplicate ten-tag block). The R6 change introduced one new failure path, the lone-surrogate crash (N1). R8 and R10 were not addressed.
- r8 / claude-read: The r7 round (one fix commit) did three things. It replaced the encode call in valid_tag with a per-character sum, which removes the one new failure path that the r6 fix had added and adds no state. It added one line in runApproveAll that skips setResult and setCardErrors when the selected tag differs from the run's tag. It added one test for each. The r7 line is the second guard of the same family as the r6 R7 fix: r6 added selectedTagRef and a tag argument to dropHeldId, and r7 reuses that ref in a second place. Each round patches one more place where tag-keyed state meets a tag switch. The cause is still there. heldIds, files, result and cardErrors are not keyed by tag, and they are not cleared when the tag changes, only when the new ids arrive (S1). So the design is being patched case by case in that area, and the next round will probably add a third guard. A single reset or tag-keyed state would replace all of them. The round removed no branch, but it did remove the lone-surrogate failure path that the previous round introduced.

C findings so far: 0

## Verdict

Verdict: HUMAN_REVIEW_REQUIRED

Reasons:
- unspecified_behavior

## Read coverage

Scope: fixes since 8d0adbeacf3b168c5c15cd3702c669fb617935da (ordinal 3)

Product files:
- addons/intelligence/frontend/AiTagsPage/AiTagsPageContainer.tsx — full: Lines 150-722 opened in the working copy, including the new block at 210-224; lines 1-150 read in the supplied diff.
- addons/intelligence/frontend/FolderAIActionsMenuItems.test.tsx — full: Whole working copy opened (lines 1-357).
- addons/intelligence/frontend/FolderAIActionsMenuItems.tsx — full: Whole working copy opened (lines 1-199).
- addons/intelligence/frontend/SuggestedTagsSection.tsx — full: Whole working copy opened (lines 1-252).
- addons/intelligence/frontend/aiTagsHarness.ts — full: Whole file read in the supplied diff as a new file, including the new filesGate hunk; not reopened in the working copy.
- addons/intelligence/frontend/api.ts — partial: Working copy lines 670-740 (the added index types and three functions); the rest of the file is unchanged by this change.
- addons/intelligence/frontend/messages/en.json — partial: The added `viewAiTags` key and the `aiTags` block in the supplied diff, plus the top-level namespace lines in the working copy.
- addons/intelligence/frontend/messages/ja.json — partial: The added `viewAiTags` key and the `aiTags` block in the supplied diff, plus the top-level namespace lines in the working copy.
- addons/intelligence/manifest.json — partial: Working copy lines 700-760 (the three added proxy routes and their neighbours).

Test files:
- addons/intelligence/frontend/__tests__/aiTags.followup.test.tsx — partial: The new test hunk (lines 404-429) and the neighbouring r6/r7 tests in the supplied diff, not the working copy.

## Needs a human

### unspecified_behavior

Note: Every tag list, search, ids or Approve all confirmation request rebuilds the whole index from both databases, with no cache.
- claude-read: Every tag list, search, ids or Approve all confirmation request rebuilds the whole index from both databases, with no cache.
  - F10 × I2 = 20, claude-read: Each debounced search keystroke and tag click repeats the full read, so a large drive may feel slow, but results stay correct.
  - F10 × I2 = 20, claude-verify: Every list, search or ids request rebuilds the index with no cache, so on a home-LAN personal tool the user may see a small latency but no wrong result.

## Unspecified behavior, recorded

- claude-read: If the viewer switches tag while 'Approve all' is fetching its ids, the answer for the old tag can open a confirmation dialog for that old tag, or reset the new tag's held ids to an empty list.
  - F0 × I3 = 0, claude-read: It needs a tag switch inside one request time; the viewer sees a dialog naming the other tag, or a 'no files' pane for the new tag until reload.
  - F1 × I4 = 4, claude-verify: Switching tag in the sub-second window while Approve all fetches its ids can open a confirmation for the old tag (the tag is named in it) or blank the new tag's cards until reload, which is a rare, visible and recoverable glitch.
- claude-read: Choosing another tag now drops the previous cards at once and shows a loading panel until the new ids arrive, where the old cards used to stay visible.
  - F8 × I1 = 8, claude-read: On every tag switch the pane blanks for the length of the ids request; this is the intended effect of the fix.
  - F10 × I1 = 10, claude-verify: Every tag switch now shows a brief loading panel instead of the old cards, which is a deliberate and harmless visual change that prevents acting on stale cards.

## Findings

A: 0
B: 3
C: 0

### claude-read:T1 — bucket B, LOW, open

Claim: The render-phase reset clears the page's tag-scoped state, but the async tails of handleApproveAll, handleApprove and handleDismiss still write shared state from a closure that holds the tag they started for, without checking the currently selected tag.
Impact: If the viewer switches tag while 'Approve all' is fetching its ids, a zero-id or available:false answer for the old tag overwrites heldIds, tagFiles and files of the new tag (the new tag then shows 'no files' or the disabled state), or a confirmation dialog for the old tag opens over the new tag's page. A card Approve or Dismiss that fails after a switch puts its error on the same file's card under the new tag. Nothing is written to a file with the wrong tag, because the dialog names its tag and the confirmed run uses the stored tag. It needs a tag switch inside one request time.
Evidence: AiTagsPageContainer.tsx:552-569 (handleApproveAll sets setTagFiles/setHeldIds([])/setFiles([]) or setConfirm({tag: selectedTag...}) after the await, with no selectedTagRef check); :482-486 and :514-519 (setCardErrors on failure without a tag check). dropHeldId (421-426) and the result guard (633) are the only guarded writes.
Repro: not_reproduced. By reading: click 'Approve all' on tag A, then choose tag B before the ids response returns; with a zero-id response for A, B's pane shows 'no files'.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Compare the tag the call started for with selectedTagRef before each post-await state write, or key the held state by tag so a write for another tag is ignored.

</details>

### claude-read:T2 — bucket B, INFO, open

Claim: The new test is named for 'cards and result are gone at once, so no action can write the new tag onto them', but it asserts only that one card is absent and that no 'Approve all' button exists; the reset of result, cardErrors and page, and the absence of any Approve/Retry action during the loading window, are not asserted.
Impact: Removing setResult(null), setCardErrors({}) or setPage(1) from the new render-phase block would leave the test green, because the presenter shows the loading panel while heldIds is null and so hides the stale state. The test pins the heldIds reset only.
Evidence: aiTags.followup.test.tsx:404-429 asserts hasCard('x1.md') false, approveAllButtons length 0, then saveFileTags not called. AiTagsPageContainer.tsx:214-224 holds the nine setters. Mutation: delete setResult(null) and setCardErrors({}) from the block; the test still passes.
Repro: Mutation as above: expected survivor.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:T3 — bucket B, INFO, open

Claim: The tag-scoped reset now exists in three places (the new render-phase block, the `!selectedTag` branch of the ids effect, and the `.then` of the ids request), and the r7 guards on dropHeldId and on setResult remain next to it.
Impact: A later edit to one reset site (a new piece of tag-scoped state) can miss another, and the next reader cannot tell which reset is the one that matters. No user-visible effect today.
Evidence: AiTagsPageContainer.tsx:214-224, 314-328, 334-347; guards at 421-426 and 633.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Keep the render-phase reset as the single reset, and delete the duplicated setters in the effect's `!selectedTag` branch and in the `.then`, or key the container by tag.

</details>

## Not verified

- claude-read: I could not run any test, type-check or lint, so I do not know that the new test or the edited existing tests pass.
- claude-read: I did not check whether the host that renders FolderAIActionsMenuItems gates the slot on auto_tags (I17).
- claude-read: I did not run the page under Next's real router, where useSearchParams updates inside a transition, so the render-phase reset is judged by reading only.
- claude-read: I did not read en.json and ja.json beyond the namespace boundaries and the diff's aiTags block, and I did not check ja/en parity tests.
- claude-read: I did not read the backend router, the presenter or mergeAndSaveTags again in this round, because the r8 fix does not touch them.
- claude-read: I did not measure the 5 s target for 50,000 files (R-5).
- claude-verify: I did not read the backend router, the SQL, or I1-I7 and I12-I14 and I16-I17.
- claude-verify: I could not run the tests or the mutation, so the T2 mutation result comes from reading the code.
- claude-verify: I did not read the Presenter dialog to confirm how the old tag appears in the stale confirmation.
- claude-verify: I did not check ja.json or en.json, the docs or the manifest.

TOTAL: 3 findings
