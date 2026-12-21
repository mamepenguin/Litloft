# Triage: r7

## Warnings

- R-5 ran at d1ade864d8c5125a3a149f1b27c4f5a1ebc4d5ca, and these files changed since: docs/addons/intelligence.md, docs/user-guide/tags-and-relations.md; run R-5 again if any of them changes what a user sees

## Trajectory

This run:
- claude-read: There is one fix round since r6 (the single fix commit). It fixed R6 by changing the length measure to UTF-16 units and adding two table rows. It fixed R7 by adding one ref (selectedTagRef) and a tag argument to dropHeldId, with two tests. It fixed R9 by deleting a dead block. The R6 fix is a one-line change in the rule itself and adds no state. The R7 fix adds one ref and a guard, which is small but is a piece of state that mirrors the route. Because the guard covers only the held ids and not the result panel or card errors (N2), the same family of race still exists at its edges, so that area is being patched case by case and is worth watching. The round removed one branch (the duplicate ten-tag block). The R6 change introduced one new failure path, the lone-surrogate crash (N1). R8 and R10 were not addressed.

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
- addons/intelligence/app/main.py — full: Both hunks (import and include_router) read in the supplied diff; unchanged by the r6 fixes.
- addons/intelligence/app/routers/suggested_tag_index.py — full: Whole new file read in the diff; lines 1-50 also opened in the working copy, including the changed valid_tag.
- addons/intelligence/frontend/AiTagsPage/AiTagsPageContainer.tsx — full: Whole new file read in the diff; lines 80-160 (approveFile, where the duplicate block was removed) also opened in the working copy.
- addons/intelligence/frontend/AiTagsPage/AiTagsPagePresenter.tsx — full: Whole new file read in the diff; unchanged by the r6 fixes.
- addons/intelligence/frontend/AiTagsPage/index.ts — full: One-line re-export in the diff.
- addons/intelligence/frontend/FolderAIActionsMenuItems.aiTags.test.tsx — full: New file read in the diff.
- addons/intelligence/frontend/FolderAIActionsMenuItems.test.tsx — partial: Only the changed hunk (row-count test) in the diff.
- addons/intelligence/frontend/FolderAIActionsMenuItems.tsx — partial: Changed hunks (Link import and the menu Link row) in the diff.
- addons/intelligence/frontend/SuggestedTagsSection.aiTags.test.tsx — full: New file read in the diff.
- addons/intelligence/frontend/SuggestedTagsSection.tsx — partial: Changed hunks (import swap, removed helper, new Link) in the diff.
- addons/intelligence/frontend/aiTagValidity.test.ts — full: New file read in the diff.
- addons/intelligence/frontend/aiTagsHarness.ts — full: New file read in the diff.
- addons/intelligence/frontend/api.ts — partial: Only the added hunk (index types and three functions) in the diff.
- addons/intelligence/frontend/mergeAndSaveTags.ts — full: New file read in the diff.
- addons/intelligence/frontend/messages/en.json — partial: Only the added aiTags block and viewAiTags key in the diff.
- addons/intelligence/frontend/messages/ja.json — partial: Only the added aiTags block and viewAiTags key in the diff.
- addons/intelligence/frontend/pages/ai-tags.tsx — full: New file read in the diff.
- addons/intelligence/manifest.json — partial: Only the three added proxy routes in the diff.

Test files:
- addons/intelligence/frontend/__tests__/aiTags.approveAll.test.tsx — full: New file read in the diff.
- addons/intelligence/frontend/__tests__/aiTags.card.test.tsx — full: New file read in the diff.
- addons/intelligence/frontend/__tests__/aiTags.followup.test.tsx — full: New file read in the diff, including the two tests added by the r6 fix.
- addons/intelligence/frontend/__tests__/aiTags.index.test.tsx — full: New file read in the diff.
- addons/intelligence/tests/ai_tag_index_db.py — full: New file read in the diff.
- addons/intelligence/tests/fixtures/ai_tag_validity_cases.json — full: Whole file read in the diff, including the two astral rows added by the fix.
- addons/intelligence/tests/test_spec_addon_218_ai_tag_index.py — full: New file read in the diff.
- addons/intelligence/tests/test_spec_addon_218_ai_tag_manifest.py — full: New file read in the diff.
- addons/intelligence/tests/test_spec_addon_219_dismiss_tag.py — full: New file read in the diff.

## Unspecified behavior, recorded

- claude-read: A stored candidate with a lone surrogate now makes the index endpoints answer 500 for the whole drive.
  - F1 × I6 = 6, claude-read: A model-produced or damaged candidate row triggers it, and the user sees the tag list error state until that row is regenerated or dismissed.
  - F0 × I6 = 0, claude-verify: A lone surrogate cannot be stored by the addon's own writers (ensure_ascii=False plus SQLite UTF-8 binding), so it needs hand-edited data; the tag list would answer 500 and the page would show a failed state.
- claude-read: After the route changes during Approve all, the finished run's result panel and failure errors appear under the newly chosen tag.
  - F1 × I3 = 3, claude-read: The user presses browser back during a run and sees counts and errors that belong to another tag.
  - F1 × I3 = 3, claude-verify: Browser back during a long Approve all, finishing after the new tag's files have loaded, puts the old run's applied, skipped and failed counts and per-file errors under the new tag, which is confusing but writes nothing by itself.
- claude-verify: After the route changes during a running Approve all, Retry failed in the leftover result panel approves the new tag onto the old run's failed files.
  - F1 × I6 = 6, claude-verify: Browser back mid-run followed by pressing Retry failed applies the wrong tag to those files with no warning.
  - single-scored

## Findings

A: 0
B: 4
C: 0

### claude-read:N1 — bucket B, LOW, open

Claim: The R6 fix computes the tag length with `tag.encode("utf-16-le")` with no error handler, so a candidate that contains a lone surrogate raises UnicodeEncodeError inside `_load_index`, which is outside the try block that converts core errors into 503.
Impact: One stored candidate with a lone surrogate (JSON text such as "\ud800", which `json.loads` accepts) makes both read endpoints answer 500 for the whole drive, so the tag list and the ids endpoint fail until that row is regenerated or dismissed. Before the fix, `len()` plus the regex simply rejected the tag. Model-produced text with a lone surrogate is rare.
Evidence: addons/intelligence/app/routers/suggested_tag_index.py:33 `len(tag.encode("utf-16-le")) // 2`, called from the candidate loop in `_load_index` (valid_tag(tag)), where only the core DB read is wrapped in try/except. The encode runs before the `_TAG_RE.fullmatch` check, so the regex never gets to reject it.
Repro: not_reproduced. By reading: json.loads('["\\ud800"]') returns a str with a lone surrogate, and str.encode('utf-16-le') raises UnicodeEncodeError (surrogates not allowed).
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Run the regex first, or count units without encoding, e.g. sum(2 if ord(c) > 0xFFFF else 1 for c in tag).

</details>

### claude-read:N2 — bucket B, LOW, open

Claim: The R7 fix guards only `dropHeldId`; when the route changes during a running Approve all (browser back), the run's final `setResult` and `setCardErrors` still apply to the newly chosen tag's view.
Impact: The result panel (applied, skipped and failed counts and the failed file list) of tag A is shown under tag B, and a failed file's error and retry appear on B's card for the same file id. Retry on that card then approves B, not A. This needs a route change during a run, because tag buttons are disabled while it runs. No data is lost.
Evidence: AiTagsPageContainer.tsx runApproveAll end: `setRunning(null); setResult({applied, skipped, failed});` and `setCardErrors(... item.fileId ...)`, with no check against selectedTagRef. The tag-change effect only does setResult(null) and setCardErrors({}) at the moment of the change. The new test 'an Approve all still running when the route changes' asserts only the card count and never the result panel.
Repro: not_reproduced. Start Approve all on 'beach' with a file that fails, press browser back to ?tag=sunset before it ends, and read the result panel.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-verify:V1 — bucket B, LOW, open

Claim: After the route changes during a running Approve all, handleRetryFailed runs the old run's failed file ids against the newly selected tag.
Impact: If the user presses Retry failed in the result panel that N2 leaves under the new tag, the new tag is approved onto files that were failures of the previous tag and may not carry the new tag as a candidate. This is a silent wrong tag write.
Evidence: AiTagsPageContainer.tsx:639-644: handleRetryFailed takes ids from result.failed and calls runApproveAll(selectedTag, ids) with the current selectedTag, not the tag the result belongs to. runApproveAll's final setResult at lines 616-617 is not guarded against a route change (see N2), so result.failed can belong to the previous tag.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Store the tag in the ApproveAllResult and use it for retry, or drop result when the selected tag differs from the run's tag.

</details>

### claude-read:N3 — bucket B, INFO, open

Claim: R8 (Approve all not guarded by busyIds) and R10 (the note-refused reason text is never asserted) were left open by the fix round, and the astral fix is covered only by case-table rows.
Impact: Overlap of a card Approve with Approve all on one file stays possible in a narrow window, and `approveErrorKey` could stop recognising TagEditRefusedError with no test failing. Both are small.
Evidence: AiTagsPageContainer.tsx handleApproveAll still checks only running and confirmBusy; aiTags.card.test.tsx and aiTags.approveAll.test.tsx still throw a plain Error for the refused-note case.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

## Not verified

- claude-read: I could not run any test, type-check or lint.
- claude-read: I did not read the whole working copy of most files. I read the new and changed files through the supplied diff, and opened only suggested_tag_index.py lines 1-50, frontmatter.ts around TAG_RE and extractValidTags, and AiTagsPageContainer.tsx lines 80-160 in the working copy.
- claude-read: I did not compare Python \w with \p{L}\p{N} over all Unicode categories (combining marks, rare numeric categories).
- claude-read: I did not measure the 5 s target for 50,000 files, which the spec assigns to R-5.
- claude-read: I did not recheck the findings from r6 that the fix round did not touch (R1 to R5, R8, R10) against the code. I took them as unchanged.
- claude-verify: I did not run any test or the code, so the N1 exception and the N2 sequencing are confirmed by reading only.
- claude-verify: I did not read the Presenter, mergeAndSaveTags, manifest.json, main.py registration, the docs or the i18n files.
- claude-verify: I did not check the frontend aiTagValidity.test.ts against the same case table.
- claude-verify: I did not check git history to establish which lines the R6 and R7 commits introduced.

TOTAL: 4 findings
