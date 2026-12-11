# Triage: r8

## Trajectory

This run:
- claude-deep: 31863c1 is the only code round since r7; 4c8c4124f is a review record. It removes a branch: the BOM prefix on block creation (`bom + ... + content.slice(bom.length)`) becomes plain `front + content`. The earlier round, 911de7c, removed the same kind of special case on the drop side. Both halves now leave the BOM to the body rather than tying it to the block. No new branch, state or prediction was added. The test change pins the scanner's md_id-on-skipped-stamp behaviour, which 911de7c introduced, rather than reconciling it with the PUT path. That is a decision by assertion, not a new patch. The BOM fixes in two successive rounds each followed a single finding (drop, then create), but the end state is simpler than before, so this is convergence rather than piling on patches.
- claude-read: 31863c1 removes a branch: the BOM re-prefix on block creation. It mirrors 911de7c, which removed the same re-prefix on block drop. It adds no new branch, state or prediction, and its test change only pins existing scanner behaviour (md_id recorded). 4c8c412 is review records only. The BOM/I4 mismatch, however, has now been fixed one half per round (r6 drop, r7 create), following individual findings rather than the root cause: the browser treats a leading BOM differently from core's `lstrip("﻿")`. A third instance of the same class remains in the drop guard (R1), so the fixes are chasing cases, not patching the design with new branches.

Earlier runs:
- r7 / claude-deep: Round 911de7c (the only code round; 607934c and 9718c3c are review records) adds one predicate, `onlyTags`, to editTags' block-drop branch. It turns a path that had no step-6 check into one that falls through to `blockCheckPasses` unless the block held nothing but `tags`. The same round removes a branch from the scanner: the early `return` on a refused stamp is gone, and the stamp/no-stamp decision is folded into one expression. It also removes the special case that kept the BOM on a drop. The round before it (0aecc22) added the `exact` read and the `has_unreadable_frontmatter(exact)` guard. 911de7c keeps that guard and adds no new state on top of it. So this round removed two special cases and added one predicate that routes an edge case into the existing check. I see no sign of the design being patched through repeated new branches, though the redundant CRLF guard remains.
- r7 / claude-read: Only 911de7c changes code; 607934c and 9718c3c are review records. 911de7c adds one more condition (`onlyTags`) to the block-drop branch of `editTags`. That branch already carries special cases: blank key lines, a body opening with `---`, and dropping the one stripped LF. The new condition is a prediction of the same kind (when it is safe to drop without the step-6 check), so the drop path is being patched case by case. The same round removed a branch: the BOM re-prefix in the drop path, and in the scanner the early return on a refused stamp, which collapsed two nested conditionals into one. The BOM fix was applied to the drop half only, and the creation half has the same defect (R1). This is a sign the fixes follow individual findings rather than the invariant.

C findings so far: 1

## Verdict

Verdict: PASS

Reasons:
- none

## Read coverage

Product files:
- backend/app/routers/files.py — full: Read the whole of _inject_md_id (1742-1795) with a tool and grepped its md_id projection at 1864-1911. The import hunk was read in the diff.; partial: Unchanged since r7. I read the import and `_inject_md_id` hunks in the diff only, not from disk.
- backend/app/services/frontmatter.py — full: I read the whole file from disk.; full: Read the whole file with a tool.
- backend/app/services/scanner.py — full: I read the import hunk in the diff and the whole of `_ensure_md_id_for_new_file` (250-339) from disk.; full: Read the whole of _ensure_md_id_for_new_file (254-332) with a tool. The import hunk was read in the diff.
- frontend/package.json — partial: I read only the one-line js-yaml hunk in the diff.; partial: Read only the one-line js-yaml dependency hunk in the diff.
- frontend/pnpm-lock.yaml — partial: I read only the importer hunk in the diff.; partial: Read only the importer hunk in the diff.
- frontend/src/components/EditableTagChips.tsx — full: Read lines 160-259 with a tool (saver, seed effects, commit), and the remaining changed hunks (state, submitTag, removeTag, render) in the diff.; partial: Unchanged since r7. I read every changed hunk in the diff, not the file from disk.
- frontend/src/components/SelectionBar.tsx — full: Read the whole of handleBatchTag (306-338), the only changed hunk, with a tool.; partial: I read only the handleBatchTag hunk in the diff.
- frontend/src/lib/frontmatter.ts — full: I read editTags (255-404) from disk and the rest of the new code in the diff.; full: Read lines 250-405 (editTags) with a tool. Lines 1-250 were read in the diff, which shows them in full.
- frontend/src/lib/tags.ts — full: I read every changed hunk in the diff: saveFileTags, saveMarkdownTags and the whole of createDebouncedTagSaver.; full: Read the whole file with a tool.
- frontend/src/messages-core/en.json — full: Read both changed hunks in the diff.; partial: I read only the two added keys in the diff.
- frontend/src/messages-core/ja.json — full: Read both changed hunks in the diff.; partial: I read only the two added keys in the diff.
- frontend/src/types/js-yaml.d.ts — full: I read the whole 7-line new file in the diff.; full: Read the whole 7-line file in the diff.

Test files:
- backend/tests/fixtures/tag_edit_cases.json — full: I read the whole file in the diff.; full: Read the whole file in the diff.
- backend/tests/test_md_id_text_stamp.py — full: I read the whole new file in the diff.; full: Read the whole new file in the diff.
- backend/tests/test_scanner_md_id.py — partial: I read only the added tests (236-280), including the md_id assertion that 31863c1 added.; partial: Read only the added tests (236-280) in the diff and the 31863c1 hunk.
- backend/tests/test_tag_edit_parity.py — full: I read the whole new file in the diff.; full: Read the whole new file in the diff.
- frontend/src/components/__tests__/EditableTagChips.tagEdit.test.tsx — full: I read the whole new file in the diff.; full: Read the whole new file in the diff.
- frontend/src/components/__tests__/SelectionBar.tagSkipped.test.tsx — full: I read the whole new file in the diff.; full: Read the whole new file in the diff.
- frontend/src/lib/__tests__/frontmatter.test.ts — partial: I read lines 60-139 (the editTags describe block) from disk.; partial: Read only the editTags hunks in the diff, including the 31863c1 BOM rows.
- frontend/src/lib/__tests__/tagEdit.parity.test.ts — full: I read the whole new file in the diff.; full: Read the whole new file in the diff.
- frontend/src/lib/__tests__/tags.test.ts — partial: I read only the two rewritten .md hunks in the diff.; partial: Read only the two changed .md hunks in the diff.
- frontend/src/lib/__tests__/tags.twoArgument.test.ts — full: I read the whole new file in the diff.; full: Read the whole new file in the diff.

## Unspecified behavior, recorded

- claude-read: When registration skips the id stamp (a CRLF block or a refused check), the scanner records a generated File.md_id that the file does not hold, and a test now asserts this. PUT content in the same situation records none, but reuses an existing DB id when it later stamps.
  - F1 × I2 = 2, claude-read: Triggered by a new note with Windows line endings in its frontmatter. Core resolves the note by an id that only the database holds until the next web save writes it into the file.
  - F1 × I3 = 3, claude-verify: A note that arrives with a CRLF frontmatter block (for example, written on Windows) is registered with a DB md_id that the file never holds. A wiki link by id can then resolve in the DB while the file has no id, and a later PUT stamps a different id or reuses this one. The user rarely notices.
- claude-read: After a block is created on a BOM-prefixed note with no frontmatter, the BOM sits inside the file right after the new block's blank line.
  - F0 × I1 = 0, claude-read: Needs a content-mode buffer that starts with U+FEFF, which the res.text() loaders strip. If reached, the BOM is invisible and core's body is unchanged.
  - F1 × I2 = 2, claude-verify: Adding a first tag to a BOM-prefixed note with no frontmatter leaves an invisible U+FEFF at the start of the body, after the new block. Rendering hides it and core reads the same body, so the user almost never sees a difference.
- claude-deep: When registration skips the id stamp (a CRLF block or a refused check), the scanner records a generated File.md_id that the file never holds, and a test now pins this, while PUT /content in the same situation records none.
  - F1 × I2 = 2, claude-deep: A Windows-written note with frontmatter gets a database-only id. Links resolve, but the id is lost on an index rebuild, and the user sees no difference.
  - F1 × I3 = 3, claude-verify: This is the same as claude-read index 0. Registering a note with a CRLF block or an unstampable id key records a generated md_id that the file never holds, while PUT records none. The user sees this only as an id mismatch in rare link cases.
- claude-deep: Adding a chip to a content-mode buffer that starts with a BOM and has no block leaves the BOM mid-file, between the new block and the body, instead of at the start of the file.
  - F0 × I1 = 0, claude-deep: Needs a BOM to survive into the editor buffer, which the res.text() loaders strip. The only result is an invisible character at the start of the body.
  - F1 × I2 = 2, claude-verify: This is the same as claude-read index 1. A chip added to a BOM-prefixed buffer with no block leaves the BOM mid-file, between the block and the body. It is invisible in the editor and in rendering, and core's parse keeps the same body.

## Findings

A: 0
B: 3
C: 0

### claude-deep:E1 — bucket B, INFO, open

Claim: The browser's `splitBlock` strips only one leading U+FEFF, but core's `parse`, `has_unreadable_frontmatter` and `stamp_id` strip all of them with `lstrip`. A note that starts with two or more BOMs before a readable block is therefore 'no block' to the browser and a readable block to core.
Impact: If such a note were edited, adding a chip would put a new block in front of the original one. Core would then read only the new block and treat the original frontmatter as body text, so other keys and tags would stop being projected. This needs a hand-made text with repeated BOMs, and the standalone read strips one BOM through `Response.text()`, so ordinary notes do not reach it.
Evidence: frontend/src/lib/frontmatter.ts (splitBlock): `content.startsWith("﻿") ? "﻿" : ""` strips one BOM. frontend/src/lib/frontmatter.ts:302-315: the no-block path returns `front + content`. backend/app/services/frontmatter.py:146 (`content.lstrip("﻿")`), :193 and :91 strip every leading BOM.
Repro: not_reproduced. Traced by hand: `editTags('﻿﻿---\ntags: [a]\n---\nbody\n', [], ['b'])` takes the `block.kind === 'none'` path and returns '---\ntags:\n  - b\n---\n\n﻿﻿---\ntags: [a]\n---\nbody\n'. Core's parse body changes from 'body\n' to the whole original text.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Strip leading BOMs in `splitBlock` the same way core's `lstrip` does, or refuse when more than one leading BOM is present.

</details>

### claude-read:R1 — bucket B, INFO, open

Claim: The block-drop path of editTags checks whether the body opens with `---` without stripping a leading U+FEFF, while core's `parse` strips every leading BOM before it looks for a block. A body whose first line is `﻿---` is therefore dropped to, and core then reads that body's top as a new frontmatter block.
Impact: Removing the last tag of a tags-only note whose body starts with a BOM and then `---` makes core read the top of the body as frontmatter: the text vanishes from the preview, and any `tags:` in it become the note's tags. This needs a BOM in the middle of the file right after the closing line, which only hand-made text produces.
Evidence: frontend/src/lib/frontmatter.ts:333 `bodyFirstLine = body.split("\n")[0].replace(/\r$/, "")` keeps a leading U+FEFF, so the guard at :335 `bodyFirstLine !== BLOCK_DELIM` passes and :336 returns the body. backend/app/services/frontmatter.py:146-147 `stripped = content.lstrip("﻿"); if not stripped.startswith(_DELIM)` then reads `﻿---\n...` as a block. This is the same browser-versus-core BOM mismatch as r6 F3 and r7 R1, now in the keep-the-block guard (I4 second sentence).
Repro: not_reproduced. Traced by hand: `editTags('---\ntags: [a]\n---\n﻿---\nk: v\n---\nrest\n', ['a'], [])` returns '﻿---\nk: v\n---\nrest\n'. Core's parse body is '﻿---\nk: v\n---\nrest\n' before the edit and 'rest\n' (metadata {k: v}) after.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Strip leading U+FEFF characters from bodyFirstLine before comparing it with `---`, as core's parse does, and add an editTags unit case.

</details>

### claude-read:R2 — bucket B, INFO, open

Claim: The fix commit 31863c1 adds `assert row.md_id is not None` to the unstamped-note test. This fixes the scanner's choice to record a generated File.md_id that the file does not hold, but it does not change the PUT path, which records nothing when the stamp is refused. The scanner-versus-PUT difference from r7 R2/D1 is pinned by a test, not resolved.
Impact: A new note with a CRLF frontmatter block (common from Windows editors), or a refused stamp, is registered with a database-only md_id. The next PUT content reuses that id through `ensure_id(existing_id=file.md_id)`, so the id is not lost when the note is later saved through the web. Until then, tools that read the file see no id. Nothing visibly breaks.
Evidence: backend/app/services/scanner.py:306-323 assigns `file_record.md_id = new_id` unconditionally after `stamped is None`. backend/app/routers/files.py:1765-1767 reuses file.md_id, and :1791-1793 returns (body, None) on refusal, with :1904 projecting only a non-None id. backend/tests/test_scanner_md_id.py:280 now asserts md_id is not None for both the 'stamp refused' and 'crlf block' cases.
Repro: not_reproduced. Register `---\r\naliases: [Foo]\r\n---\r\nbody\r\n`: the file is unchanged, and md_id is a generated id that appears nowhere in the file.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

## Not verified

- claude-deep: I ran no tests. Every result comes from tracing the code by reading it.
- claude-deep: I did not confirm that core's `parse` and js-yaml behave as traced for the BOM-in-body output beyond reading frontmatter.py:146-183.
- claude-deep: I did not re-read the chip hosts, tags.ts, EditableTagChips.tsx or SelectionBar.tsx from disk in this round. They are unchanged since r7, and I relied on the diff and the earlier records.
- claude-deep: I did not check whether any content-mode host can hand editTags a buffer with a leading BOM, or with more than one.
- claude-deep: I did not read the repository rules beyond the design-decisions hunk in the diff.
- claude-read: I ran no tests. All traces come from reading the code.
- claude-read: I did not confirm that Response.text() strips a leading BOM in the vitest environment.
- claude-read: I did not confirm whether the Knowledge editor buffer can ever start with, or contain right after the block, a U+FEFF.
- claude-read: I did not confirm that js-yaml 4 loads `-x: y` at column 0 as a mapping key.
- claude-read: I did not read docs/process/*.md beyond .claude/rules/process.md, or the chip hosts.
- claude-verify: I did not run vitest or pytest. Every claim was traced by reading the code.
- claude-verify: I did not inspect the shared fixture table for BOM cases.
- claude-verify: I did not check whether js-yaml's load tolerates or strips a leading U+FEFF inside the block text.
- claude-verify: I did not verify the hosts' or the editor's handling of BOM in content mode.

TOTAL: 3 findings
