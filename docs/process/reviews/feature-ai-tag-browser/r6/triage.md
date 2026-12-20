# Triage: r6

## Warnings

- R-5 ran at d1ade864d8c5125a3a149f1b27c4f5a1ebc4d5ca, and these files changed since: docs/addons/intelligence.md, docs/user-guide/tags-and-relations.md; run R-5 again if any of them changes what a user sees

## Trajectory

This run:
- none

Earlier runs:
- none

C findings so far: 0

## Verdict

Verdict: FAIL

Reasons:
- artifact of claude-read has confidence 68, below 70

## Read coverage

Scope: full (ordinal 1)

Product files:
- addons/intelligence/app/main.py — full: Both changed hunks (the import and the include_router) are in the diff.
- addons/intelligence/app/routers/suggested_tag_index.py — full: New file, read in full from the diff.
- addons/intelligence/frontend/AiTagsPage/AiTagsPageContainer.tsx — full: New file, read in full from the diff.
- addons/intelligence/frontend/AiTagsPage/AiTagsPagePresenter.tsx — full: New file, read in full from the diff.
- addons/intelligence/frontend/AiTagsPage/index.ts — full: A one-line re-export.
- addons/intelligence/frontend/FolderAIActionsMenuItems.aiTags.test.tsx — full: New file.
- addons/intelligence/frontend/FolderAIActionsMenuItems.test.tsx — partial: Only the changed hunk (the row-count test) from the diff.
- addons/intelligence/frontend/FolderAIActionsMenuItems.tsx — full: Opened lines 20-200 of the working copy, which holds the changed hunks and their enclosing component.
- addons/intelligence/frontend/SuggestedTagsSection.aiTags.test.tsx — full: New file.
- addons/intelligence/frontend/SuggestedTagsSection.tsx — partial: The changed hunks (import swap, removed helper, new Link) from the diff, not the rest of the component.
- addons/intelligence/frontend/aiTagValidity.test.ts — full: New file.
- addons/intelligence/frontend/aiTagsHarness.ts — full: New file.
- addons/intelligence/frontend/api.ts — partial: The added hunk (the index types and three functions) from the diff.
- addons/intelligence/frontend/mergeAndSaveTags.ts — full: New file.
- addons/intelligence/frontend/messages/en.json — partial: The added `aiTags` block and `viewAiTags` key from the diff.
- addons/intelligence/frontend/messages/ja.json — partial: The added `aiTags` block and `viewAiTags` key from the diff.
- addons/intelligence/frontend/pages/ai-tags.tsx — full: New file.
- addons/intelligence/manifest.json — partial: The three added proxy routes from the diff, plus the `scope` field.

Test files:
- addons/intelligence/frontend/__tests__/aiTags.approveAll.test.tsx — full: New file, read from the diff.
- addons/intelligence/frontend/__tests__/aiTags.card.test.tsx — full: New file, read from the diff.
- addons/intelligence/frontend/__tests__/aiTags.followup.test.tsx — full: New file, read from the diff.
- addons/intelligence/frontend/__tests__/aiTags.index.test.tsx — full: New file, read from the diff.
- addons/intelligence/tests/ai_tag_index_db.py — full: New file, read from the diff.
- addons/intelligence/tests/fixtures/ai_tag_validity_cases.json — full: New file.
- addons/intelligence/tests/test_spec_addon_218_ai_tag_index.py — full: New file, read from the diff.
- addons/intelligence/tests/test_spec_addon_218_ai_tag_manifest.py — full: New file, read from the diff.
- addons/intelligence/tests/test_spec_addon_219_dismiss_tag.py — full: New file, read from the diff.

## Needs a human

### incomplete_read

Note: addons/intelligence/app/main.py (missing), addons/intelligence/app/routers/suggested_tag_index.py (missing), addons/intelligence/frontend/AiTagsPage/AiTagsPageContainer.tsx (missing), addons/intelligence/frontend/AiTagsPage/AiTagsPagePresenter.tsx (missing), addons/intelligence/frontend/AiTagsPage/index.ts (missing), addons/intelligence/frontend/FolderAIActionsMenuItems.aiTags.test.tsx (missing), addons/intelligence/frontend/FolderAIActionsMenuItems.test.tsx (missing), addons/intelligence/frontend/FolderAIActionsMenuItems.tsx (missing), addons/intelligence/frontend/SuggestedTagsSection.aiTags.test.tsx (missing), addons/intelligence/frontend/SuggestedTagsSection.tsx (missing), addons/intelligence/frontend/aiTagValidity.test.ts (missing), addons/intelligence/frontend/aiTagsHarness.ts (missing), addons/intelligence/frontend/api.ts (missing), addons/intelligence/frontend/mergeAndSaveTags.ts (missing), addons/intelligence/frontend/messages/en.json (missing), addons/intelligence/frontend/messages/ja.json (missing), addons/intelligence/frontend/pages/ai-tags.tsx (missing), addons/intelligence/manifest.json (missing)
Paths:
- addons/intelligence/app/main.py
- addons/intelligence/app/routers/suggested_tag_index.py
- addons/intelligence/frontend/AiTagsPage/AiTagsPageContainer.tsx
- addons/intelligence/frontend/AiTagsPage/AiTagsPagePresenter.tsx
- addons/intelligence/frontend/AiTagsPage/index.ts
- addons/intelligence/frontend/FolderAIActionsMenuItems.aiTags.test.tsx
- addons/intelligence/frontend/FolderAIActionsMenuItems.test.tsx
- addons/intelligence/frontend/FolderAIActionsMenuItems.tsx
- addons/intelligence/frontend/SuggestedTagsSection.aiTags.test.tsx
- addons/intelligence/frontend/SuggestedTagsSection.tsx
- addons/intelligence/frontend/aiTagValidity.test.ts
- addons/intelligence/frontend/aiTagsHarness.ts
- addons/intelligence/frontend/api.ts
- addons/intelligence/frontend/mergeAndSaveTags.ts
- addons/intelligence/frontend/messages/en.json
- addons/intelligence/frontend/messages/ja.json
- addons/intelligence/frontend/pages/ai-tags.tsx
- addons/intelligence/manifest.json

## Findings

A: 2
B: 8
C: 0

### claude-read:R6 — bucket A, LOW, open

Claim: The addon's tag rule measures length in code points (Python `len`), while the frontend and `extractValidTags` measure UTF-16 units (`name.length`). A tag of 16 to 30 astral characters is counted by the addon and then refused or dropped by the frontend rule. The shared case table has no astral case.
Impact: A candidate such as sixteen CJK Extension-B characters is counted and listed, then Approve on a non-.md file is refused as 'cannot be saved here', or a note's tag is dropped. Very rare.
Evidence: suggested_tag_index.py:30-31 `len(tag) <= _MAX_TAG_LEN`; frontend/src/lib/frontmatter.ts:41 `name.length > MAX_TAG_LEN`; tests/fixtures/ai_tag_validity_cases.json has no astral case.
Repro: not_reproduced. By reading: ['𠮷'*16] gives Python len 16 (valid) and JS length 32 (dropped).
Introduced: introduced
Reviewer bucket: A | Author bucket: 

### claude-read:R7 — bucket A, LOW, open

Claim: A card Approve or Dismiss that finishes after the viewer has chosen another tag removes that file's id from the held ids of the newly chosen tag. `dropHeldId(file.id)` is called without checking the tag the action started for. The same happens to a running Approve all when the route changes by browser back.
Impact: A file that carries both tags (for example 'beach' and 'sunset') disappears from the second tag's cards and count although it is still pending there. It returns after a reload. This needs a tag switch within the request time of an Approve.
Evidence: AiTagsPageContainer.tsx handleApprove and handleDismiss call `dropHeldId(file.id)` unguarded (lines ~337-345 and ~362-364), and the runApproveAll worker calls `dropHeldId(id)` (line ~452). Tag selection is disabled only while `running !== null`, not during a card action.
Repro: not_reproduced. Click Approve on a file with two candidates, then immediately click the other tag before the save and re-read return.
Introduced: introduced
Reviewer bucket: A | Author bucket: 

### claude-read:R10 — bucket B, LOW, open

Claim: The note-refused path (`TagEditRefusedError` mapped to `errorNoteRefused`) is not tested. The page tests mock `@/lib/tags` and make `saveFileTags` throw a plain `Error`, and they never assert which reason text is shown.
Impact: If `approveErrorKey` stopped recognising the refusal class (a rename, or a different import), the card would say 'Could not save' instead of 'the note's tags cannot be edited here', and no test fails. I8 is held only through the 'not retried' assertions.
Evidence: aiTags.card.test.tsx 'an error that is not a conflict' uses `new Error("tags is not a list")` and asserts only call count and card presence. aiTags.approveAll.test.tsx f11 uses `new Error(...)`. Neither asserts the message text.
Repro: Mutation: change `approveErrorKey` to always return errorSaveFailed. No listed test should fail.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:R3 — bucket B, LOW, open

Claim: The page reaches shared core frontend modules that are not in the touch list. These are `@/lib/api` (`fetchJSON`, `thumbnailSrc`, and `getDriveFilesWithFileIds`, which calls `seedFiles`), `@/lib/fileSeed`, `@/lib/format`, `@/lib/primaryMeta`, `@/lib/textExcerpt`, `@/components/{Button,PageFrame,PageHeader,FileTypeIcon,CurrentDriveProvider}`, and the core `/unlock` route.
Impact: The listing call writes the file-seed cache (`api.ts:195`) with each card's pre-approve `tags`. If the file detail trusts a seed on first paint, it can show stale tags for a file approved from this page. I did not trace whether the detail revalidates.
Evidence: AiTagsPageContainer.tsx:6-8 and 245-250; frontend/src/lib/api.ts:180-197 `seedFiles(page.data)`; AiTagsPagePresenter.tsx:10-24 and 262.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:R5 — bucket B, LOW, open

Claim: `aiTagsHarness.ts` sits in the addon's frontend source directory as a non-test file. It imports `vitest`, `@testing-library/react` and `node:fs`, and reads the core file `frontend/src/messages/ja.json`, which `frontend/.gitignore` lists under `/src/messages/` (so it is probably generated).
Impact: The tests depend on a generated, untracked core file and on `process.cwd()` layout. A clean checkout without the message-merge step fails every AI-tags page test. A test-only module in the product tree is also visible to the addon's type-check and lint.
Evidence: aiTagsHarness.ts:6-10 and 258-270 (`nextIntlJa` reads `src/messages/ja.json`); frontend/.gitignore:47 `/src/messages/`.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:R8 — bucket B, LOW, open

Claim: `handleApproveAll` does not check `busyIds`. Approve all can be confirmed and started while a card Approve or Dismiss on one of its files is still in flight, so two saves of the same file's tag set can overlap.
Impact: The overlap is the case the spec's disabling rule is meant to prevent. The window is the time between opening the confirmation and a card action finishing, and the dialog needs a click, so it is narrow. If both writes hit, one gets a ConflictError and retries, or the post-save check fails and the file is reported as 'not applied'.
Evidence: AiTagsPageContainer.tsx handleApproveAll (~line 380) guards only `running` and `confirmBusy`. runApproveAll is not guarded by `busyIds`.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:R1 — bucket B, INFO, open

Claim: The dismiss endpoint reaches the private helper `_get_indexed_file_or_404` in `app/routers/files.py`, plus `app.drive_context.require_drive` and `app.config.settings`. None of these is in the touch-point list, and the 404 rule in I12 (active indexed file of the request drive) is inherited from that helper.
Impact: A later change to `files.py` silently changes what dismiss answers 404 for. The router also depends on another router's private function, and no test pins that rule apart from the dismiss tests.
Evidence: addons/intelligence/app/routers/suggested_tag_index.py:15-17 imports `_get_indexed_file_or_404` from `app.routers.files`; files.py:56-67 reads `IndexedFile` through `get_search_db_read` and returns 404 for another drive.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:R2 — bucket B, INFO, open

Claim: Approve reads and re-reads each file through core `GET /api/files/{id}` (`readFile` in AiTagsPageContainer.tsx). The touch list names only `POST /api/drives/{drive}/files/query`, so this endpoint, which I7 and I8 depend on, is an unlisted reach.
Impact: I7's ten-tag check, the unsavable-tag check and the post-save check all depend on this endpoint's `tags` field. A change to its shape or to the `.md` tag projection breaks Approve without touching any listed file.
Evidence: AiTagsPageContainer.tsx:77-79 `fetchJSON(`/api/files/${fileId}`)`, used at approveFile lines ~85 and ~128. mergeAndSaveTags.ts:5-7 uses the same endpoint for its refetch.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:R4 — bucket B, INFO, open

Claim: The new page is served by core's generic drive-scoped addon page loader (`frontend/src/app/drive/[name]/addons/[addon]/[slug]/page.tsx`). That loader dynamic-imports `@/addons/<name>/pages/<slug>` and requires the manifest `scope` to be `drive` or `both`. It is not in the touch list, and neither are `manifest.json` `scope` or the core architecture tests that scan addon sources (`ime-enter-guard.test.ts`, which counts addon text-field files).
Impact: Whether the page is reachable depends on this loader and on `scope: drive`. A change to either 404s the page, and no test in the diff covers the route end to end. The new page has an `<input>` with no Enter handler, so the guard test should not trip, but I could not run it.
Evidence: [slug]/page.tsx:22 and 57-60; manifest.json:6 `scope: drive`; frontend/src/__tests__/ime-enter-guard.test.ts:19-20 and 110-113.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:R9 — bucket B, INFO, open

Claim: approveFile has the ten-tag check `if (file.tags.length >= MAX_TAGS) return failed` written twice in a row, so the second block is dead code. When the first file read fails, the failure record uses the raw file id as `fileName`, so the Approve all result lists an id instead of a name.
Impact: The duplicate block is a cosmetic risk of a later partial edit. A viewer sees a raw id in the failed-files list for read failures.
Evidence: AiTagsPageContainer.tsx lines ~95-107 (duplicate block) and ~84 `fileName: fileId`.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Delete the second identical `if` block.

</details>

## Not verified

- claude-read: I could not run any test, type-check or lint, so I cannot say whether the new tests pass.
- claude-read: I did not measure the 5 s target for 50,000 files, which the spec assigns to R-5.
- claude-read: I did not check whether the file detail revalidates a seeded file on first paint (R3).
- claude-read: I did not read the core `saveFileTags` or `TagUpdate` validator, so core-side agreement with the addon rule is only the case table.
- claude-read: I did not check the host that renders `FolderAIActionsMenuItems`, so I did not confirm that I17 holds exactly where 'generate folder tags' is gated.
- claude-read: I did not verify that the `viewAiTags` key sits in the same namespace as the section's `t()`, or the ja/en parity tests.
- claude-read: I read the new files through the supplied diff. I opened the working copy only for FolderAIActionsMenuItems.tsx, parts of frontmatter.ts, api.ts, addon_proxy.py, the slug page loader and two core tests.
- claude-verify: I did not run any test or build; I only read the code.
- claude-verify: I did not read manifest.json routes, proxy pre_checks, database.py helpers or the docs and i18n messages (I13, I14 and I17 are only partly checked).
- claude-verify: I did not check the presenter's confirmation text for the '10,000 of M' wording (I10) or the presenter state for locked and unavailable pages.
- claude-verify: I did not check SuggestedTagsSection.tsx or FolderAIActionsMenuItems.tsx for I14 and I17.
- claude-verify: I did not check the Python side of the shared case table against core's validator.

TOTAL: 10 findings
