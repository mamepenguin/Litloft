# Triage: r6

## Warnings

- R-5 ran at 02af14928edabfeb6a996fc5b8bbdf0fd4e2063f, and these files changed since: backend/app/services/scanner.py, docs/developer-guide/known-issues.md, docs/user-guide/tags-and-relations.md; run R-5 again if any of them changes what a user sees

## Trajectory

This run:
- none

Earlier runs:
- none

C findings so far: 1

## Verdict

Verdict: FAIL

Reasons:
- open finding claude-deep:F3 is bucket A or BLOCKER

## Read coverage

Product files:
- backend/app/routers/files.py — full: I read the import hunk in the diff and the whole of `_inject_md_id` (lines 1742-1794), plus its call site at 1863-1909.; full: Read the whole of _inject_md_id (1742-1794) and its caller in put_file_content (1806-1907); the import hunk was read in the diff.
- backend/app/services/frontmatter.py — full: I read the whole file.; full: Read the whole file.
- backend/app/services/scanner.py — full: I read the import hunk and the whole of `_ensure_md_id_for_new_file` (lines 254-333).; full: Read the whole of _ensure_md_id_for_new_file (254-333); the import hunk was read in the diff.
- frontend/package.json — full: I read the changed dependency hunk and grepped the gray-matter and js-yaml entries.; full: Read the whole file.
- frontend/pnpm-lock.yaml — partial: I read the importer hunk and the js-yaml@3.15.2 and @4.3.2 package entries (around lines 3166-3173 and 7460-7468).; partial: Read the importer hunk in the diff and grepped the js-yaml package entries at lines 3166, 3170, 7460 and 7465; the rest was not read.
- frontend/src/components/EditableTagChips.tsx — full: I read lines 40-370 covering every changed hunk except the render hunk, which I read in the diff.; full: Read the whole file (1-496).
- frontend/src/components/SelectionBar.tsx — full: I read the whole of handleBatchTag (lines 306-338) and checked the `batchTag` type in api.ts.; full: Read the whole of handleBatchTag (306-338), the changed hunk; the rest of the file was only grepped.
- frontend/src/lib/frontmatter.ts — full: I read the whole file.; full: Read the whole file.
- frontend/src/lib/tags.ts — full: I read the whole file.; full: Read the whole file.
- frontend/src/messages-core/en.json — full: I read both changed hunks in the diff.; partial: Read the diff hunks and grepped the two new keys at lines 453 and 477; the rest of the file was not read.
- frontend/src/messages-core/ja.json — full: I read both changed hunks in the diff.; partial: Read the diff hunks and grepped the two new keys at lines 453 and 477; the rest of the file was not read.
- frontend/src/types/js-yaml.d.ts — full: I read the whole file.; full: Read the whole file.

Test files:
- backend/tests/fixtures/tag_edit_cases.json — full: I read the whole new file in the diff.; full: New file; read in full in the diff, not opened with a tool.
- backend/tests/test_md_id_text_stamp.py — full: I read the whole new file in the diff.; full: New file; read in full in the diff, not opened with a tool.
- backend/tests/test_scanner_md_id.py — partial: I read only the added hunk (the new CRLF test at the end of the file).; partial: Read only the added test hunk (lines 236-257) in the diff.
- backend/tests/test_tag_edit_parity.py — full: I read the whole new file in the diff.; full: New file; read in full in the diff, not opened with a tool.
- frontend/src/components/__tests__/EditableTagChips.tagEdit.test.tsx — full: I read the whole new file in the diff.; full: New file; read in full in the diff, not opened with a tool.
- frontend/src/components/__tests__/SelectionBar.tagSkipped.test.tsx — full: I read the whole new file in the diff.; full: New file; read in full in the diff, not opened with a tool.
- frontend/src/lib/__tests__/frontmatter.test.ts — partial: I read only the changed hunks (the editTags describe block).; partial: Read only the changed editTags hunks in the diff.
- frontend/src/lib/__tests__/tagEdit.parity.test.ts — full: I read the whole new file in the diff.; full: New file; read in full in the diff, not opened with a tool.
- frontend/src/lib/__tests__/tags.test.ts — partial: I read only the changed hunks (two rewritten .md cases).; partial: Read only the two changed .md test hunks in the diff.
- frontend/src/lib/__tests__/tags.twoArgument.test.ts — full: I read the whole new file in the diff.; full: New file; read in full in the diff, not opened with a tool.

## Needs a human

### unspecified_behavior

Note: New CRLF-frontmatter notes are no longer converted to LF at registration, so the Knowledge scanner's id fill stacks a second block in front of them.
- claude-deep: New CRLF-frontmatter notes are no longer converted to LF at registration, so the Knowledge scanner's id fill stacks a second block in front of them.
  - F2 × I8 = 16, claude-deep: With the knowledge addon on, such a note loses its chips and shows its frontmatter as body text after the next knowledge pass (F1).
  - F1 × I2 = 2, claude-verify: No stacking happens: Knowledge receives LF text from read_text. Its id-fill PUT gets a 412 because the If-Match hashes the LF text, not the CRLF bytes, so the user sees only a note that never gains an id line and repeated log warnings.

### rejected_high_consequence (claude-deep:F1)

Question: Core's scanner no longer converts a new note's CRLF frontmatter to LF with an id. The Knowledge scanner's `_maybe_fill_frontmatter_id`, which the touch points do not list, then reads that note as having no frontmatter and puts a second LF block in front of the original CRLF block.
Impact: With the knowledge addon running, a new note whose frontmatter uses Windows line endings gets an `---\nid: '…'\n---\n\n` block written in front of its real frontmatter on the first knowledge pass. Core then projects tags from the new block, which has none. The note's chips disappear and its original frontmatter shows as body text. This happens silently and has to be repaired by hand.
Evidence: backend/app/services/scanner.py:276-277,306-309: `content` comes from `read_text`, which converts newlines, so the CRLF block parses. Before this change `compose` wrote that LF text back with an id. Now `has_unreadable_frontmatter(exact)` is true, so the file is left as found; the new test `test_i9_spec_core_206_crlf_block_is_left_as_found_and_tags_projected` asserts exactly this. addons/knowledge/app/services/note_scanner.py:384-397 calls `_maybe_fill_frontmatter_id` for every fetched note. The content comes from internal_client.py:305 `r.text`, which keeps CRLF. addons/knowledge/app/services/frontmatter.py:110-111 returns `metadata={}` and `body=content` for a CRLF block. note_scanner.py:70,77-84 then sees no `id`, calls `compose({'id':…}, parsed_body)` and PUTs the result, so the result is the new block plus the whole original text.
Recommendation: Either keep core's registration-time CRLF→LF id stamp for notes whose block is unreadable only because of CRLF, or have the knowledge fill skip notes where `has_unreadable_frontmatter` is true (an addon change and a submodule bump). Add a known-issues row until one of these lands.
Note: Core's scanner no longer converts a new note's CRLF frontmatter to LF with an id. The Knowledge scanner's `_maybe_fill_frontmatter_id`, which the touch points do not list, then reads that note as having no frontmatter and puts a second LF block in front of the original CRLF block.

## Unspecified behavior, recorded

- claude-read: When the scanner registers a note whose frontmatter block uses CRLF, it records a freshly generated File.md_id in the database but does not write that id into the file.
  - F2 × I3 = 6, claude-read: Triggered by a Windows-written note with frontmatter that has no id. The database holds an md_id that the file does not carry until the next PUT content reuses it, so tools that read the file's id see none.
  - F1 × I3 = 3, claude-verify: When a CRLF note from a Windows editor is registered, File.md_id holds an id the file does not contain, so links and tools that read the file see no id, while core resolves one.
- claude-read: When stamp_id refuses at registration, md_id and the md_aliases projection are skipped entirely, not just the file write.
  - F0 × I3 = 0, claude-read: Needs a quoted or duplicate id key or an unequal-to-itself value such as .nan. The note's aliases then do not resolve for wiki links.
  - F0 × I3 = 0, claude-verify: This needs a quoted `"id":` key or a duplicate id key, which is unusual hand-written frontmatter. The note then has no md_id or aliases projected, so alias links do not resolve.
- claude-read: A debounced burst that ends with the chips equal to the base calls onSaveSuccess without sending anything, so the inspector host refetches the file and refreshes the sidebar.
  - F2 × I1 = 2, claude-read: Triggered by an add followed by a removal within 500 ms. The user sees nothing beyond a redundant refetch.
  - F2 × I1 = 2, claude-verify: When the user adds and removes a chip within 500 ms, the burst ends equal to the base and the host refetches the file and sidebar for nothing. Nothing visible changes.
- claude-read: In content mode, adding a chip that matches an existing non-string entry (for example `tags: [42]` with a chip `42`) shows the chip but leaves the buffer unchanged, because editTags appends nothing.
  - F0 × I2 = 0, claude-read: Needs a numeric tag in the frontmatter. The chip appears, but core never projects it, because the entry stays a number.
  - F1 × I2 = 2, claude-verify: In the Knowledge editor, adding a chip such as `2024` when the note has `tags: [2024]` shows the chip while the buffer stays the same. Core already counts that integer as the tag, so the mismatch is only on screen.
- claude-verify: After a CRLF-block note is registered unstamped, the Knowledge scanner's id fill fails with 412 on each pass that refetches it, because its If-Match hashes LF-converted text, so the note never gains an id line.
  - F1 × I2 = 2, claude-verify: Triggered by a CRLF note dropped into a Knowledge-scanned folder; the user sees no id in the file and only log warnings.
  - single-scored
- claude-deep: When a new CRLF-frontmatter note is left unstamped, the scanner still writes a freshly generated `File.md_id` that the file does not hold.
  - F2 × I3 = 6, claude-deep: A note created in a Windows editor gets a database id with no `id:` line in the file. The id is written only later, by an editor save or by the knowledge fill (see F1).
  - F1 × I3 = 3, claude-verify: When a CRLF-frontmatter note is registered, core records a generated md_id that is never written into the file.
- claude-deep: In content mode, adding a chip that matches an entry the chips never show (a numeric entry such as 42) leaves the buffer unchanged but keeps the new chip on screen.
  - F1 × I2 = 2, claude-deep: The chip stays until the buffer changes, then disappears, with no message.
  - F1 × I2 = 2, claude-verify: Adding a chip that matches a numeric entry the chips hide, in content mode, leaves the buffer unchanged and the chip on screen until the buffer next changes.
- claude-deep: A standalone burst that ends equal to the base, or an edit that leaves the note unchanged, is treated as a success: `onSaveSuccess` fires and the refusal message clears.
  - F3 × I1 = 3, claude-deep: Hosts such as the properties panel reload their source after a save that sent nothing. This is harmless and adds an extra request.
  - F2 × I1 = 2, claude-verify: When a burst ends equal to the base, or the edit is a no-op, onSaveSuccess fires and the refusal message clears without any write. The only visible effect is a host refresh.
- claude-deep: An untouched integer beyond JavaScript's safe range in a one-line flow tags list is rewritten from js-yaml's rounded value.
  - F0 × I5 = 0, claude-deep: Core would read a different integer afterwards. This needs a 17+ digit number as a tag in a flow list.
  - F0 × I3 = 0, claude-verify: This needs an integer tag above 2^53 in a one-line flow list while another tag is edited, which does not occur in ordinary notes. If it did, the number would be rewritten rounded.

## Findings

A: 1
B: 8
C: 1

### claude-deep:F3 — bucket A, LOW, open

Claim: When the last tag is removed and the block is dropped, a leading BOM is kept in front of the body. Core's `parse` of the result then returns a body that starts with U+FEFF, while before the edit it returned the body without it.
Impact: This applies in content mode with a buffer that starts with a BOM. Core's parsed body gains a BOM character after the edit, which is almost invisible. Standalone mode never reaches it, because `Response.text()` strips the BOM.
Evidence: frontend/src/lib/frontmatter.ts:335-336 returns `block.bom + body`. backend/app/services/frontmatter.py:146-148: when the BOM-stripped text does not start with `---`, `parse` returns `body=content`, BOM included. No fixture row in backend/tests/fixtures/tag_edit_cases.json covers a BOM note whose block is dropped.
Repro: not_reproduced. Mentally run `editTags('﻿---\ntags: [a]\n---\nbody\n', ['a'], [])`: it returns '﻿body\n'. Core's parse of the input gives body 'body\n' and of the output gives '﻿body\n'.
Introduced: introduced
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> Drop the BOM together with the block, or add a BOM row to the shared fixture table and decide which behaviour is wanted.

</details>

### claude-deep:F2 — bucket B, LOW, open

Claim: The change adds a runtime dependency (`js-yaml` ^4.3.2 in frontend/package.json and frontend/pnpm-lock.yaml) and a hand-written ambient type module (frontend/src/types/js-yaml.d.ts). None of these three files is in the touch-point list.
Impact: The browser now holds two js-yaml versions. gray-matter still pulls js-yaml 3.15.2 for `parseNote`, which seeds content-mode chips and the chips restored after a refusal. `editTags` and its step-6 check use js-yaml 4. A scalar the two versions read differently would show chips that disagree with what the edit matches. The local d.ts also hides the real js-yaml API, so a later `@types/js-yaml` install would conflict with it.
Evidence: frontend/package.json:28 has gray-matter ^4.0.3 and :32 has js-yaml ^4.3.2. frontend/pnpm-lock.yaml:3166 has js-yaml@3.15.2 and :3170 has js-yaml@4.3.2. frontend/src/lib/frontmatter.ts:1-2 imports both `matter` and `{dump, load}` from js-yaml. frontend/src/types/js-yaml.d.ts:1-7 types `load` options as `{json?: boolean}` only.
Repro: not_reproduced. This is a scope observation from the diff.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Add the dependency and the type shim to the touch points. Optionally seed content-mode chips with the same js-yaml 4 loader that `editTags` uses.

</details>

### claude-deep:F5 — bucket B, LOW, open

Claim: In `_ensure_md_id_for_new_file`, when `stamp_id` returns None the function returns before it projects `File.md_id` and `File.md_aliases`, although the tags were already projected.
Impact: A new note whose block fails the stamp's check (a quoted `"id"` key, a `.nan` value, lone-CR line endings) is registered with no aliases. Its wiki-link aliases do not resolve until another path projects them.
Evidence: backend/app/services/scanner.py:307-309 has `if stamped is None: return`. The aliases projection is at lines 327-333. The new tests in backend/tests/test_md_id_text_stamp.py for `_UNSTAMPED` assert only the file bytes and mtime.
Repro: not_reproduced. Register `---\n"id": nope\naliases: [x]\n---\nbody\n`. `md_aliases` stays None.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Skip only the write when the stamp is refused, and keep the aliases projection, leaving md_id unset.

</details>

### claude-read:R3 — bucket B, LOW, open

Claim: The scanner's `_ensure_md_id_for_new_file` returns early when `stamp_id` refuses, before it assigns `md_id` and projects `md_aliases`. Before this change, that path always assigned both.
Impact: A newly registered note whose `id` key the span rule cannot reach (for example a quoted `"id":` key or a duplicate `id:`), or whose metadata does not compare equal to itself after a re-parse (for example a `.nan` value), gets no File.md_id and no md_aliases projection. Wiki links that use its aliases do not resolve until another path projects them. Nothing tells the user.
Evidence: backend/app/services/scanner.py:306-309: `stamped = stamp_id(exact, new_id)`, then `if stamped is None: return`. This skips `file_record.md_id = new_id` at :325 and the aliases projection at :327-333. Before the change, `compose_frontmatter` could not refuse, so only an OSError skipped them. backend/tests/test_md_id_text_stamp.py `_UNSTAMPED` asserts only the file bytes and mtime, not md_aliases or md_id.
Repro: Register a note whose text is `---\n"id": nope\naliases: [Foo]\n---\nbody\n` through register_single_file. Reading the code, File.md_aliases stays None (not executed).
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> When the stamp refuses, skip only the file write and still run the md_aliases projection (and decide whether md_id is recorded).

</details>

### claude-verify:V1 — bucket B, LOW, open

Claim: A new note whose frontmatter block uses CRLF is now left unstamped at registration. The Knowledge scanner's id fill then sends an If-Match computed over LF-converted text, so core answers 412, the fill is logged as an etag conflict, and the file never gains an `id:` line. Core's `File.md_id` meanwhile holds a generated id that appears nowhere in the file.
Impact: Wiki-link resolution depends on an id that exists only in the database. Every Knowledge pass that refetches the note logs a spurious etag-conflict warning. No data is lost and no block is stacked.
Evidence: backend/app/services/scanner.py:306 skips the stamp when has_unreadable_frontmatter(exact) is true, then :325 still assigns md_id = new_id. backend/app/routers/internal.py:298 serves read_text, which converts CRLF to LF. addons/knowledge/app/services/note_scanner.py:81 hashes that LF text for If-Match. backend/app/routers/files.py:1852-1858 hashes the raw CRLF bytes from disk and returns 412 on mismatch. note_scanner.py:86-92 treats a 412 as a soft retry.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-deep:F4 — bucket B, INFO, open

Claim: The block-drop path of `editTags` has no step-6 check. A column-0 key that begins with `-` (for example `-x: y`) right after `tags:` is counted inside the tags span and deleted with it when the last tag is removed.
Impact: A frontmatter key is silently lost. This needs a key name that starts with a hyphen, which is outside ordinary use.
Evidence: frontend/src/lib/frontmatter.ts:109: `spanEndFor` keeps any line whose first character is `-`. Lines 326-336 then splice the span and return the body when `keyLines.every(isBlank)`, without calling `blockCheckPasses`. The non-drop paths call `blockCheckPasses`, and `sameOtherKeys` would refuse there.
Repro: not_reproduced. Mentally run `editTags('---\ntags: [a]\n-x: y\n---\nbody\n', ['a'], [])`: it returns 'body\n'.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:R1 — bucket B, INFO, open

Claim: The change adds a new runtime dependency, js-yaml ^4.3.2, to frontend/package.json and frontend/pnpm-lock.yaml. Neither file is in the declared touch-point list.
Impact: The browser bundle gains a direct dependency on js-yaml 4 alongside gray-matter's bundled js-yaml 3. Neither the spec nor the approval mentions this dependency or how it should be upgraded. The browser readability check and the step 6 check depend on js-yaml 4 behaviour, such as the `json: true` duplicate-key handling, so a major upgrade would change refusals without any planned review point.
Evidence: frontend/package.json:32 adds "js-yaml": "^4.3.2". The importers section of frontend/pnpm-lock.yaml gains a js-yaml specifier for version 4.3.2. The js-yaml@4.3.2 package entries already existed at lines 3170 and 7465, next to js-yaml@3.15.2 at 3166 and 7460. The spec's Touch points name neither file.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Add frontend/package.json and frontend/pnpm-lock.yaml (the js-yaml dependency) to the spec's touch points.

</details>

### claude-read:R2 — bucket B, INFO, open

Claim: The change adds a hand-written ambient module declaration, frontend/src/types/js-yaml.d.ts, which is not in the touch-point list. It types `load` options as only `{ json?: boolean }` and `dump` options as `Record<string, unknown>`.
Impact: Type checking no longer protects calls to js-yaml. A misspelled dump option (for example the `flowLevel` / `lineWidth` / `noRefs` passed in writeValue) compiles silently, and this shim would shadow any `@types/js-yaml` added later. The file is a new place the change reaches that the approved plan does not list.
Evidence: frontend/src/types/js-yaml.d.ts:1-7 is the new file. frontend/src/lib/frontmatter.ts:191 calls dump with `{ flowLevel: 0, lineWidth: -1, noRefs: true }`, which is unchecked against `Record<string, unknown>`.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> List the shim in the touch points, or replace it with @types/js-yaml as a devDependency.

</details>

### claude-read:R4 — bucket B, INFO, open

Claim: New acceptance test files that the touch-point list does not name: EditableTagChips.tagEdit.test.tsx, SelectionBar.tagSkipped.test.tsx and tags.twoArgument.test.ts. The list names only the existing frontmatter/tags/EditableTagChips tests and the shared fixture suite.
Impact: None at runtime. The planned test locations differ from where the tests landed: EditableTagChips.test.tsx, a listed touch point, is unchanged.
Evidence: The diff creates frontend/src/components/__tests__/EditableTagChips.tagEdit.test.tsx, frontend/src/components/__tests__/SelectionBar.tagSkipped.test.tsx and frontend/src/lib/__tests__/tags.twoArgument.test.ts. The spec's Touch points list frontend/src/components/__tests__/EditableTagChips.test.tsx, which the diff does not touch.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-deep:F1 — bucket C, HIGH, rejected

Claim: Core's scanner no longer converts a new note's CRLF frontmatter to LF with an id. The Knowledge scanner's `_maybe_fill_frontmatter_id`, which the touch points do not list, then reads that note as having no frontmatter and puts a second LF block in front of the original CRLF block.
Impact: With the knowledge addon running, a new note whose frontmatter uses Windows line endings gets an `---\nid: '…'\n---\n\n` block written in front of its real frontmatter on the first knowledge pass. Core then projects tags from the new block, which has none. The note's chips disappear and its original frontmatter shows as body text. This happens silently and has to be repaired by hand.
Evidence: backend/app/services/scanner.py:276-277,306-309: `content` comes from `read_text`, which converts newlines, so the CRLF block parses. Before this change `compose` wrote that LF text back with an id. Now `has_unreadable_frontmatter(exact)` is true, so the file is left as found; the new test `test_i9_spec_core_206_crlf_block_is_left_as_found_and_tags_projected` asserts exactly this. addons/knowledge/app/services/note_scanner.py:384-397 calls `_maybe_fill_frontmatter_id` for every fetched note. The content comes from internal_client.py:305 `r.text`, which keeps CRLF. addons/knowledge/app/services/frontmatter.py:110-111 returns `metadata={}` and `body=content` for a CRLF block. note_scanner.py:70,77-84 then sees no `id`, calls `compose({'id':…}, parsed_body)` and PUTs the result, so the result is the new block plus the whole original text.
Repro: not_reproduced. Steps from reading the code: with the knowledge addon on, drop `---\r\ntags: [a, b]\r\n---\r\nbody\r\n` into a drive and let core register it. The file stays as written, and File.tags is [a, b] because tags are projected from the LF-normalised text. On the next knowledge pass `tags_synced_at` is null, so the note is fetched and `compose` prepends a block. Core's PUT then projects tags from the new block, so File.tags becomes empty.
Introduced: introduced
Reviewer bucket: C | Author bucket: 

<details><summary>Proposed fix</summary>

> Either keep core's registration-time CRLF→LF id stamp for notes whose block is unreadable only because of CRLF, or have the knowledge fill skip notes where `has_unreadable_frontmatter` is true (an addon change and a submodule bump). Add a known-issues row until one of these lands.

</details>

## Not verified

- claude-deep: I did not run any test or reproduce F1. The knowledge-scanner interaction is inferred from reading note_scanner.py, internal_client.py and knowledge frontmatter.py. I did not open the endpoint behind `put_file_content`.
- claude-deep: I did not check that js-yaml 4.3.2 exists on the registry, or its exact `load`/`dump` behaviour for the `json` option and Date values.
- claude-deep: I did not read the chip hosts (PropertiesPanel, FileDetailContainer, useFileDetailData, MarkdownAwareTagChips and the others) to confirm their echo and refetch timing against the idle rule.
- claude-deep: I did not read the existing EditableTagChips.test.tsx or the rest of tags.test.ts beyond the diff hunks.
- claude-deep: I did not check whether the Knowledge editor keeps a BOM in its buffer (which F3 needs).
- claude-read: No tests or type checks were run; all conclusions come from reading the code.
- claude-read: I did not check whether existing SelectionBar tests cover I8's no-onSelectOnly and request-throws branches.
- claude-read: I did not check whether the Knowledge addon's _maybe_fill_frontmatter_id writes a different id for a CRLF note whose File.md_id was recorded without a file stamp.
- claude-read: I did not verify js-yaml 4.3.2 behaviour for `load(..., { json: true })` with duplicate keys, or for dump flowLevel 0, beyond what the code assumes.
- claude-read: The full contents of tests that existed before this change (frontmatter.test.ts, tags.test.ts, test_scanner_md_id.py) were not read beyond the diff hunks.
- claude-verify: The base (origin/develop) contents: whether js-yaml, the .d.ts file and the new test files are additions, and whether the pre-change scanner always assigned md_id and aliases.
- claude-verify: I ran no tests. All traces are by reading code.
- claude-verify: Whether js-yaml actually loads `-x: y` at column 0 after an indented sequence as a mapping key (assumed from YAML grammar).
- claude-verify: How often the Knowledge scanner refetches a note after the first 412, which depends on the metadata_stale and tags_synced_at gating.

TOTAL: 10 findings
