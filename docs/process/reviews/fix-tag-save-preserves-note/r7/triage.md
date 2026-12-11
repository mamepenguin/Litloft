# Triage: r7

## Trajectory

This run:
- claude-deep: Round 911de7c (the only code round; 607934c and 9718c3c are review records) adds one predicate, `onlyTags`, to editTags' block-drop branch. It turns a path that had no step-6 check into one that falls through to `blockCheckPasses` unless the block held nothing but `tags`. The same round removes a branch from the scanner: the early `return` on a refused stamp is gone, and the stamp/no-stamp decision is folded into one expression. It also removes the special case that kept the BOM on a drop. The round before it (0aecc22) added the `exact` read and the `has_unreadable_frontmatter(exact)` guard. 911de7c keeps that guard and adds no new state on top of it. So this round removed two special cases and added one predicate that routes an edge case into the existing check. I see no sign of the design being patched through repeated new branches, though the redundant CRLF guard remains.
- claude-read: Only 911de7c changes code; 607934c and 9718c3c are review records. 911de7c adds one more condition (`onlyTags`) to the block-drop branch of `editTags`. That branch already carries special cases: blank key lines, a body opening with `---`, and dropping the one stripped LF. The new condition is a prediction of the same kind (when it is safe to drop without the step-6 check), so the drop path is being patched case by case. The same round removed a branch: the BOM re-prefix in the drop path, and in the scanner the early return on a refused stamp, which collapsed two nested conditionals into one. The BOM fix was applied to the drop half only, and the creation half has the same defect (R1). This is a sign the fixes follow individual findings rather than the invariant.

Earlier runs:
- none

C findings so far: 1

## Verdict

Verdict: FAIL

Reasons:
- open finding claude-read:R1 is bucket A or BLOCKER

## Read coverage

Product files:
- backend/app/routers/files.py — full: I read the whole of `_inject_md_id` (1742-1795) from disk, grepped the md_id assignment at its caller (1864-1906), and read the import hunk in the diff.; full: Read `_inject_md_id` and the `put_file_content` md_id projection (1742-1914); the import hunk was read in the diff.
- backend/app/services/frontmatter.py — full: I read the whole file from disk.; full: Read the whole file.
- backend/app/services/scanner.py — full: I read the whole of `_ensure_md_id_for_new_file` (254-332) from disk and the import hunk in the diff.; full: Read the whole of `_ensure_md_id_for_new_file` (254-331); the import hunk was read in the diff.
- frontend/package.json — full: Read the single changed hunk (js-yaml dependency) in the diff; unchanged since r6.; partial: I read only the one-line dependency hunk in the diff.
- frontend/pnpm-lock.yaml — partial: I read only the importer hunk in the diff.; partial: Read only the importer hunk in the diff; the package entries were not opened.
- frontend/src/components/EditableTagChips.tsx — full: Read lines 80-359 with a tool, covering the saver, the seed effects, commit, submitTag and removeTag; the render hunk was read in the diff.; partial: I read every changed hunk in the diff with its surrounding context (saver creation, seed effects, commit, addTag/removeTag, render), not the whole file from disk. 911de7c did not change this file.
- frontend/src/components/SelectionBar.tsx — full: Read the whole of handleBatchTag (306-338).; partial: I read only the handleBatchTag hunk in the diff.
- frontend/src/lib/frontmatter.ts — full: I read lines 255-404 (editTags) from disk and the rest of the new code in the diff, which shows the whole changed file.; full: Read editTags (255-404) with a tool and the rest of the file (splitBlock, span, scalar writer, check) in the diff.
- frontend/src/lib/tags.ts — full: I read every changed hunk in the diff, including the whole of saveFileTags, saveMarkdownTags and createDebouncedTagSaver.; full: Read the whole file.
- frontend/src/messages-core/en.json — full: Read both changed hunks in the diff.; partial: I read only the two added keys in the diff.
- frontend/src/messages-core/ja.json — full: Read both changed hunks in the diff.; partial: I read only the two added keys in the diff.
- frontend/src/types/js-yaml.d.ts — full: I read the whole new file in the diff.; full: Read the whole 7-line file in the diff.

Test files:
- backend/tests/fixtures/tag_edit_cases.json — full: I read the whole file in the diff, including the two rows 911de7c added.; full: Read the whole file in the diff, including the two rows added in 911de7c.
- backend/tests/test_md_id_text_stamp.py — full: I read the whole new file in the diff.; full: Read the whole new file in the diff.
- backend/tests/test_scanner_md_id.py — partial: I read only the added tests at the end (the CRLF test and the aliases test).; partial: Read only the added hunks (the CRLF test and the aliases test, 236-279).
- backend/tests/test_tag_edit_parity.py — full: I read the whole new file in the diff.; full: Read the whole new file in the diff.
- frontend/src/components/__tests__/EditableTagChips.tagEdit.test.tsx — full: I read the whole new file in the diff.; full: Read the whole new file in the diff.
- frontend/src/components/__tests__/SelectionBar.tagSkipped.test.tsx — full: I read the whole new file in the diff.; full: Read the whole new file in the diff.
- frontend/src/lib/__tests__/frontmatter.test.ts — partial: I read only the editTags describe block hunks in the diff.; partial: Read only the changed editTags hunks in the diff.
- frontend/src/lib/__tests__/tagEdit.parity.test.ts — full: I read the whole new file in the diff.; full: Read the whole new file in the diff.
- frontend/src/lib/__tests__/tags.test.ts — partial: I read only the two rewritten .md cases in the diff.; partial: Read only the two changed .md hunks in the diff.
- frontend/src/lib/__tests__/tags.twoArgument.test.ts — full: I read the whole new file in the diff.; full: Read the whole new file in the diff.

## Unspecified behavior, recorded

- claude-read: When the scanner's id stamp is refused or skipped (a CRLF block, a quoted id key), core still records a generated File.md_id that the file does not contain, while PUT content records none in the same situation.
  - F1 × I3 = 3, claude-read: Triggered by a new note with Windows line endings in its frontmatter. Core resolves links through an id that exists only in the database, and that id never appears in the file.
  - F1 × I2 = 2, claude-verify: A note arriving with a CRLF block or a quoted id key is registered with a DB md_id that the file never holds, so the id is not durable across a rebuild, but nothing visibly breaks.
- claude-read: In content mode, adding a chip to a BOM-prefixed buffer with no frontmatter puts the BOM before the new block, so core's parsed body loses the BOM.
  - F0 × I1 = 0, claude-read: Needs an editor buffer that starts with U+FEFF, which the res.text() loaders strip. If reached, the difference is invisible.
  - F0 × I1 = 0, claude-verify: Content-mode buffers are loaded through BOM-stripping decoders, so a BOM-prefixed buffer with no frontmatter does not reach editTags in ordinary use.
- claude-deep: When registration skips the id stamp (a CRLF block or a refused check), the scanner still records a generated File.md_id that the file never holds, while PUT /content in the same situation leaves File.md_id untouched.
  - F1 × I3 = 3, claude-deep: Triggered by registering a Windows-written note that has frontmatter: core resolves links by an id that the file and external tools never see, and the Knowledge id fill cannot write it (412).
  - F1 × I2 = 2, claude-verify: Registering a note with a CRLF block or a refused stamp records an md_id absent from the file, which PUT /content would not record; the user sees no difference unless the index is rebuilt.
- claude-deep: Removing the last tag of a note whose block holds only `tags` and blank lines drops the block, including a leading BOM in content mode, so the saved buffer loses its BOM.
  - F0 × I1 = 0, claude-deep: Needs a BOM to survive into the Knowledge editor buffer, which res.text() normally strips; the only visible effect is the missing invisible BOM.
  - F0 × I1 = 0, claude-verify: The browser loaders already strip the BOM before the buffer exists, so dropping the block of a BOM buffer does not occur in ordinary use, and the web save drops the BOM anyway as the spec records.

## Findings

A: 1
B: 3
C: 0

### claude-read:R1 — bucket A, LOW, open

Claim: When `editTags` creates a block on a note that starts with a BOM and has no block, it writes the BOM in front of the new block. Core's `parse` then returns a body without the BOM, while before the edit it returned the whole note with the BOM. This is the creation-side mirror of r6 F3, which the fix in 911de7c only closed for the drop side.
Impact: In content mode, when a buffer starts with U+FEFF and has no frontmatter, adding a chip makes core's parsed body lose the BOM. I4 does not hold for the returned text. Standalone mode does not reach this, because `getFileTextContent` decodes with `res.text()` (frontend/src/lib/fileContent.ts:60), which strips the BOM.
Evidence: frontend/src/lib/frontmatter.ts:307-308: `const bom = ...; const result = bom + front + content.slice(bom.length)`. backend/app/services/frontmatter.py:146-148: for the input `﻿body\n`, the stripped text does not start with `---`, so `body=content` keeps the BOM. For the output `﻿---\ntags:\n  - a\n---\n\nbody\n`, `parse` strips the BOM, reads the block and returns `body\n`. backend/tests/fixtures/tag_edit_cases.json has a BOM row only for the drop case, and frontend/src/lib/__tests__/frontmatter.test.ts:117-121 also covers only the drop case.
Repro: not_reproduced. Traced by hand: `editTags('﻿body\n', [], ['a'])` returns '﻿---\ntags:\n  - a\n---\n\nbody\n'. Core's `parse` gives body '﻿body\n' before the edit and 'body\n' after.
Introduced: introduced
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> Leave the BOM in the body (`front + content`), which keeps core's parsed body identical. Add a fixture row for a BOM note with no block, plus an `editTags` unit case, since the vitest parity path strips the BOM through `Response.text()`.

</details>

### claude-deep:D1 — bucket B, LOW, open

Claim: Since 911de7c, `_ensure_md_id_for_new_file` records a freshly generated `File.md_id` that the file does not hold whenever the stamp is skipped, for a CRLF block or a refused check. The `PUT /content` path in the same situation leaves `File.md_id` unchanged, so the two stamp paths now disagree on what a refused stamp projects.
Impact: A new note with a CRLF frontmatter block is common for notes written in a Windows editor. After registration it has a database-only id. Tools that read the file see no `id:`, and the Knowledge id fill keeps failing with 412 (r6 V1), so the id never reaches the file. Nothing is lost, and the user cannot tell the id exists only in the database.
Evidence: backend/app/services/scanner.py:306-323: `stamped = None if has_unreadable_frontmatter(exact) else stamp_id(exact, new_id)`. When `stamped is None` it falls through to `file_record.md_id = new_id`. Before 911de7c a refused stamp returned early, and a CRLF block skipped the stamp but still assigned md_id. backend/app/routers/files.py:1791-1793 returns `(body, None)` on refusal, and the caller (files.py:1904-1906) assigns md_id only when it is not None. The new test `test_i9_spec_core_206_a_note_left_unstamped_still_projects_its_aliases` asserts the bytes and md_aliases but not md_id, so either md_id behaviour passes.
Repro: not_reproduced. Traced from the code: register `---\r\naliases: [Foo]\r\n---\r\nbody\r\n`. The file stays the same, md_aliases is ["Foo"], and md_id is a 14-digit id that appears nowhere in the file.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Decide whether a skipped stamp records md_id, make the scanner and `_inject_md_id` agree, and assert md_id in the unstamped tests.

</details>

### claude-read:R2 — bucket B, LOW, open

Claim: After 911de7c, `_ensure_md_id_for_new_file` assigns `File.md_id = new_id` even when `stamp_id` refused. For the same refused note, `_inject_md_id` on `PUT` content returns None and records nothing. The two paths now disagree on whether an id that is not in the file is projected.
Impact: A note registered by the scanner whose stamp is refused (a quoted `"id":` key, or a CRLF block) holds a DB-only `md_id` that wiki links resolve against, although the file never carries it. The same note first saved through `PUT` content gets no `md_id`. This is harmless in practice but inconsistent. The new aliases test does not assert `md_id`.
Evidence: backend/app/services/scanner.py:306-323: `stamped = None if ... else stamp_id(...)`; `if stamped is not None:` write; then `file_record.md_id = new_id` runs unconditionally. backend/app/routers/files.py:1791-1793 returns `(body, None)` on refusal, and :1904 skips the projection when the value is None. backend/tests/test_scanner_md_id.py:260-279 asserts only the bytes and `md_aliases`.
Repro: not_reproduced. Register `---\n"id": nope\naliases: [Foo]\n---\nbody\n`: md_id becomes a generated 14-digit id, and the file is unchanged.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Decide whether a refused stamp records `md_id`, make the scanner and `_inject_md_id` agree, and assert `md_id` in the new aliases test.

</details>

### claude-deep:D2 — bucket B, INFO, open

Claim: The new shared-fixture row 'dropping the block of a note with a BOM drops the BOM with it' cannot reach the BOM branch in the browser parity suite. That suite feeds the note through `new Response(note).text()`, whose UTF-8 decode strips a leading BOM, so `editTags` never sees the BOM there.
Impact: The parity table appears to guard I4 for a BOM buffer, but a revert to `return block.bom + body` passes tagEdit.parity.test.ts. Only the direct `editTags` case added to frontmatter.test.ts would catch it. The fixture table is the declared drift guard between core and the browser (design-decisions.md), so a reader may trust it for a case it does not exercise.
Evidence: frontend/src/lib/__tests__/tagEdit.parity.test.ts: stubServer returns `new Response(note, …)`, and saveFileTags reads it through getFileTextContent, which calls `Response.text()`. The fixture row is in backend/tests/fixtures/tag_edit_cases.json (last two entries). The direct check is frontend/src/lib/__tests__/frontmatter.test.ts:117-121. The fix is at frontend/src/lib/frontmatter.ts:335-337.
Repro: Mutation in my head: change frontmatter.ts:337 back to `return block.bom + body`. The parity row still passes, because its input has no BOM after decoding. The frontmatter.test.ts I4 case fails, so the mutant is killed by that suite only.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Keep the direct unit case, and note in the parity suite or the fixture that BOM rows are only meaningful for content mode. Alternatively, drive the parity table through `editTags` directly as well as through `saveFileTags`.

</details>

## Not verified

- claude-deep: I ran no tests. Every mutation result comes from tracing the code by reading it.
- claude-deep: I did not confirm that undici's Response.text() strips a leading BOM in the vitest environment (jsdom or node). D2 relies on the Fetch spec's 'UTF-8 decode'.
- claude-deep: I did not re-read the chip hosts, the Knowledge addon or the repository rules files in this round. I relied on the r6 record for those.
- claude-deep: I did not read frontmatter.ts lines 1-254 from disk in this round. I relied on the branch diff, which shows that code in full.
- claude-deep: I did not check that js-yaml 4 loads `-x: y` after `tags: [a]` as a mapping key, which the `onlyTags` refusal relies on.
- claude-read: I ran no tests. All traces come from reading the code.
- claude-read: I did not confirm that the Knowledge editor buffer can ever start with U+FEFF, which is needed to reach R1.
- claude-read: I did not confirm that js-yaml 4 loads `-x: y` at column 0 as a mapping key, which the fixture row assumes.
- claude-read: I did not read the chip hosts or the earlier test files beyond their diff hunks.
- claude-read: I did not check the review history before r6 for the trajectory question.
- claude-verify: Whether 911de7c introduced the unconditional md_id assignment in the scanner, or whether it was there before (no git diff available).
- claude-verify: Whether any content-mode host besides the Knowledge Editor could hand editTags a BOM-prefixed buffer.
- claude-verify: That has_unreadable_frontmatter returns true for every CRLF block.

TOTAL: 4 findings
