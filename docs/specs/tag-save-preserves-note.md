# A tag edit changes only the tags it names

SPEC-ID: SPEC-CORE-204
SPEC-ID: SPEC-CORE-205
SPEC-ID: SPEC-CORE-206

Approval: sha256:0224079c7ef4f25a0d29c29349350c8ca1c2add6cfb4b0c424caa68725aa0827 Yuichi Senga 2026-12-11

## Summary

Editing a note's tags in Litloft can rewrite parts of the note nobody asked it to.
`docs/developer-guide/known-issues.md` (Files) lists four ways, and the spec reviews found
two more:

1. A frontmatter tag the tag rules reject is dropped on the next chip edit. A tag with a
   space or one over 30 characters is never shown as a chip, and neither is anything past
   the tenth valid tag.
2. Adding a tag to a note whose frontmatter tags were never projected to `File.tags`
   replaces them. The chips are built from `File.tags`, and the whole chip list is written.
3. Removing the last tag can turn the top of the body into frontmatter. When the block
   held nothing but `tags:`, it is dropped, so a body that opens with a `---` line is read
   back as a new block.
4. Bulk tagging skips a note it cannot rewrite, and the selection bar does not say so.
5. Every chip save re-serialises the whole frontmatter through gray-matter. This turns
   `date: 2024-01-01` into `2024-01-01T00:00:00.000Z`, drops comments, and can change the
   blank lines around the body.
6. When core stamps a frontmatter `id:` on a note that lacks one, it re-serialises the
   whole block through PyYAML, which drops comments and changes quoting and layout. This
   happens on the first `PUT /api/files/{id}/content` (every web save, the Knowledge
   editor's autosave included) and when the scanner registers a new note.

What each id covers:

- **SPEC-CORE-204** covers the single-note chip edit and auto-tag Approve, which goes
  through the same function. Both change from "write this list" to "apply these additions
  and removals", and the edit is made in the file's text: only the lines of the
  frontmatter `tags:` key change. A note whose frontmatter block cannot be read is refused
  with its own message.
- **SPEC-CORE-205** makes the bulk tag action report the files it refused and leave them
  selected.
- **SPEC-CORE-206** makes core's `id:` stamp a text edit too: it inserts or replaces the
  `id:` line and leaves every other byte alone.

This is for the owner, editing tags on Markdown notes that were written or changed outside
Litloft (Obsidian and the like).

## Definitions

These follow core's parser (`backend/app/services/frontmatter.py`, `parse` and
`has_unreadable_frontmatter`), which is what core uses to project `File.tags`.

- **Block**: the note, after an optional leading BOM, starts with the line `---` followed
  by LF. The block ends at the first later line whose trimmed text is `---` (the
  **closing line**).
- **Body**: what core's `parse` returns as `body`: the text after the closing line minus
  one leading LF, or the whole note when there is no block.
- **Unreadable block**: any of these, matching `has_unreadable_frontmatter`:
  - the first line, with a trailing CR removed, is `---`, but it is not exactly `---`
    followed by LF (this covers a block written with CRLF);
  - there is no closing line;
  - the lines between the opening and closing lines do not load as YAML;
  - they load as something other than a mapping or empty.
- **Loading**: in the browser, YAML is loaded with js-yaml, duplicate keys allowed (last
  wins), as PyYAML does. A block core can read and js-yaml cannot is treated as
  unreadable; that is rare and fails safe.
- **Key span** (for a key K, used for `tags` and `id`): inside a readable block, the line
  that starts at column 0 with `K:`. The span also holds every following line, until the
  closing line or the next line that starts at column 0 with something other than `-`.
  The closing line is never part of a span. A blank line belongs to the span only when a
  later line of the span follows it.
- **`tags:` value**: the `tags` span loaded as YAML.
  - A missing key, a null value (bare `tags:`) or an empty string (`tags: ""`) counts as
    an empty list (decided 2026-12-11).
  - A list is a list.
  - Anything else (`tags: foo`, `tags: false`, a mapping) is a **non-list `tags:`**.
- **Flow form on one line**: the text after `tags:` on its own line, trimmed, starts with
  `[` and ends with `]`, and the span is that one line.
- **Block form**: the `tags:` line holds nothing after the colon (a bare `tags:` is block
  form with no items). The list is made of items. An item is an item line, which starts
  with `-` after the list's indentation, plus the lines after it that are indented further
  than its `-`, comment lines included, up to the next item line or the end of the span.
- **Other list form**: any other list, such as a flow list spread over several lines, or
  `tags: ""`.
- **Entry text**: for a string or number entry, its value as js-yaml loads it, as text
  with surrounding whitespace removed. Other entries (booleans, mappings, nulls, dates)
  have no entry text and never match. Where YAML 1.1 and 1.2 read a plain scalar
  differently (`yes`, `010`, `1e3`), the js-yaml reading is the one used; see Checked, no
  action.
- **Matches T**: an entry whose entry text equals T, ignoring case.
- **Safe scalar**: a tag written plain (unquoted) when both YAML 1.1 (PyYAML) and YAML 1.2
  (js-yaml) read the plain text as that same string. Otherwise it is written in single
  quotes. `on`, `yes`, `null`, `001` and `1e3` are therefore quoted.

## Required items

### 1. Normal flow

**The tags edit** (one browser function used by every chip path below). It takes the
note's text, a list of tags to remove and a list of tags to add:

1. If the note has an unreadable block or a non-list `tags:`, refuse. Nothing is built.
2. Removals: every entry that matches a removed tag is deleted. A tag that is both
   removed and added (a change of case, `Foo` → `foo`) is removed first and then added.
3. Additions: each added tag is appended at the end of the list, unless an entry already
   matches it. Additions that the tag rules reject (`^[\p{L}\p{N}_-]+$`, at most 30
   characters) are dropped. The list is not capped.
4. If nothing was deleted or appended, the note is returned unchanged.
5. Otherwise the result is written back into the text:
   - **Block form, span exists**: each deleted entry's item (its item line and the lines
     that belong to it) is removed. Each appended
     tag is a new item line placed after the last item, with the same indentation and
     marker as the existing items (`  - ` when there are none), written as a safe scalar.
     Every other item line is kept byte for byte.
   - **Flow form on one line**: the line is rewritten as `tags: [e1, e2, …]`. Untouched
     entries are written from their loaded value: a string as a safe scalar, anything else
     as js-yaml writes that value in flow style. Added tags are written as safe scalars.
   - **Other list form**: the span is rewritten in block form from the loaded values,
     written the same way as the flow form's entries.
   - **No span, block exists**: the lines `tags:` and `  - <tag>` (safe scalars) are
     inserted just before the closing line.
   - **No block**: a new block is put in front of the note: `---`, the `tags:` lines,
     `---`, then one empty line. The original text follows unchanged, so its body is what
     it was.
   - **The list becomes empty**: the span's lines are deleted. If the block then holds
     only blank lines and the body's first line (with a trailing CR removed) is not
     `---`, the block is dropped: everything from the opening line through the closing
     line and the one LF core strips after it. In every other case the block stays.
   - In every case, every byte outside the span is unchanged, apart from dropping or
     creating the block as stated, and then the body is unchanged.
6. Check before returning, when the result still has a block: the new block is loaded
   again, an empty block counting as an empty mapping. Unless it loads as a mapping whose
   keys other than `tags` hold the same values as before, and whose `tags` is the intended
   list (or absent when the list became empty), the edit is refused as in step 1. When
   the block was dropped there is nothing to load, and the check is that core's `parse`
   gives the same body (I4). This catches a key the span rule cannot see (`"tags":`, an indented block, a
   duplicate key), a column-0 comment that splits a list, and any edit that would break
   the YAML.

**Chip edit, standalone mode** (the file inspector, or the properties panel, on a `.md`
file, with the chips saving on their own):

1. The user adds or removes chips. Each edit shows at once, and the host is told through
   `onTagsChange`, as today.
2. The debounced saver keeps a **base**: the last tag list known to be in the file.
   - It starts as the chips' first list for the file.
   - After each successful save it becomes the saved list.
   - A host **hands in** a list when the value of `initialTags` changes, compared by
     content as today, not on every render. While the saver is idle (nothing pending,
     nothing in flight), a handed-in list that differs from what the chips show replaces
     both the chips and the base. This is a refresh from the server. The properties
     panel hands in a new list when it reloads its source after a save; that arrives while
     idle and is applied. The inspector echoes the chips' own `onTagsChange` back as
     `initialTags`; an edit takes the saver out of idle before that echo can be handed in,
     so the echo is ignored.
   - While a save is pending or in flight, lists the host hands in are ignored: the chips
     keep the user's edits. The host refetches after that save succeeds, which lands
     when the saver is idle.
3. When the 500 ms debounce fires, the saver compares the chips with the base, case
   sensitively:
   - removals = entries of the base that are not on screen;
   - additions = entries on screen that are not in the base.
4. If there are neither additions nor removals, nothing is sent.
5. Otherwise `saveFileTags` reads the note through `getFileTextContent`
   (`GET /api/files/{id}/stream`, with its ETag) and applies the tags edit. If the edit
   returns the note unchanged, nothing is sent, and this counts as a success (step 7). If
   not, the result is written with
   `PUT /api/files/{id}/content` and that ETag. Core stamps `id:` if needed (SPEC-CORE-206)
   and projects `File.tags` from the new frontmatter, as today.
6. Saves of one saver never overlap. A debounce that fires while a save is in flight
   waits until that save has answered. Then, if the answer was a success, the waiting save
   starts at once (no new 500 ms wait) and compares against the base as it stands then.
   A burst whose timer has not fired yet keeps its timer.
7. On success the base becomes the list on screen when the save started,
   `onSaveSuccess` is called with it as today, and a refusal message is cleared.

**Chip edit, content mode** (the Knowledge editor holds the note and the chips edit its
buffer): each chip action applies the tags edit at once to the editor's current buffer,
read at the moment of the action as today. The removal or addition is that one action's
tag. The result goes to the editor through `onContentChange`, and the editor's autosave
writes it through `PUT` content, as today. The chips are seeded from the buffer, as today.

**Auto-tag Approve** (intelligence `SuggestedTagsSection`, unchanged addon code): it calls
`saveFileTags(file, merged)` with two arguments. Here `file` is the `FileItem` it holds
and `merged` is `file.tags` plus the approved tags. On a `.md` file with two arguments:

- removals are empty;
- additions are the entries of the list that match no entry of `file.tags` ignoring case,
  or all of them when `file.tags` is absent.

So Approve adds only what was approved. It neither removes a tag nor writes back one that
the caller's stale `file.tags` still lists. Its single retry on `ConflictError` is
unchanged.

**Non-`.md` files**: `File.tags` is canonical and is what the chips show.

- `saveFileTags` sends its `tags` argument, filtered through `extractValidTags` as
  today, to `PUT /api/files/{id}/tags`, with either arity.
- The standalone saver behaves as in steps 2–4, 6 and 7, including "nothing sent" when
  there are no additions or removals. When it sends, it sends the whole chip list.

**Bulk tag** (selection bar, SPEC-CORE-205):

1. The user selects files, types tags and confirms. `PUT /api/files/batch/tags` runs as
   today; in the inbox view it runs in batches, as today.
2. If no response lists an error, the bar closes and the selection clears, as today.
3. If any file is listed in `errors[]` (summed over all batches) and the bar was given
   `onSelectOnly`:
   - one error toast says how many files were not tagged;
   - the selection is narrowed to exactly those files through `onSelectOnly`;
   - the tag field closes, and `onComplete` refreshes the listing.
4. A bar given no `onSelectOnly` behaves as today: it clears and closes, with no toast.

**The `id:` stamp** (SPEC-CORE-206; `PUT /api/files/{id}/content` on a `.md`, and
`_ensure_md_id_for_new_file`, which runs for a new `.md` from the scan and from
`register_single_file`, the latter used by markdown image import, media import and
addons):

1. When to stamp is unchanged:
   - not when the text has no readable block with at least one key;
   - not when the block already holds a valid `id:` (12 to 17 digits);
   - otherwise yes.
2. The id value is chosen as today: `ensure_id`, reusing a valid `File.md_id` on `PUT`,
   with the millisecond suffix on a same-drive collision.
3. The text is edited, not re-serialised:
   - **No `id` key**: the line `id: '<id>'` is inserted right after the opening `---`
     line.
   - **An `id` key with a value that is not a valid id**: the `id` span is replaced by
     that one line, as today's re-serialisation also replaces it.
   - Every other byte of the text is unchanged.
   - Check: the stamped block is parsed again with core's `parse`. Unless the metadata is
     the old metadata with `id` set to the new id, nothing is stamped and the text is
     stored or left as it was (as today when the block cannot be read). This covers an
     `id` key the span rule cannot see.
4. The rest of the `PUT` (size check after the stamp, write, projections) and of the
   scanner's write (atomic replace, original mtime restored) is unchanged.

### 2. Failure cases

| Where | What | What happens |
|---|---|---|
| Standalone read | Reading the note fails | Nothing is written. The failure path below runs. |
| Tags edit | Unreadable block, or non-list `tags:` | Refused. Standalone: nothing is sent, and the failure path runs with the refusal message. Content mode: the buffer is not changed, the chips go back to the buffer's tags, and the refusal message shows. |
| Standalone write | `PUT` answers 412 (another writer changed the note since the read) or fails otherwise | The failure path runs. The chip path has no retry. |
| Failure path (standalone) | Any of the above | The base is unchanged. The chips and the host (`onTagsChange`) go back to the base. A pending burst is dropped. The next edit compares against the base, so whatever failed is part of the next save if it is still on screen. |
| Approve | Refusal | `saveFileTags` sends nothing and throws an error that is not `ConflictError`, so the addon does not retry. The addon logs it with `console.error` and re-enables its button. Nothing shows on screen (accepted, see Checked, no action). |
| Approve | Write failure | As today. |
| Bulk | A file is refused (`errors[]`) | See section 1, bulk steps 3 and 4. The other files are tagged. |
| Bulk | A request throws | Unchanged: the tag field stays open, the selection is unchanged, and no toast is shown. |
| `id:` stamp | The block cannot be read, or the text is not UTF-8 | No stamp, as today. |

A note with no block is not a failure: adding a tag creates one. A note whose body uses
CRLF but has no block, or an LF block, is edited normally. Only a block written with CRLF
is refused.

### 3. States

**A note**, as seen by the tags edit:

- no block;
- a readable block without `tags:`, or with an empty or null `tags:`;
- a readable block with a non-empty list `tags:`;
- an unreadable block, or a non-list `tags:`.

The edit moves a note only among the first three:

- adding to "no block" or "without tags" → "non-empty list";
- removing the last tag → "no block" (the block was dropped), or "without tags" (the
  block stays);
- any other edit → "non-empty list".

The fourth state is never entered or left; it only refuses. The `id:` stamp leaves a note
in the state it was in.

**The standalone saver** (one per mounted chip group):

| State | Meaning |
|---|---|
| idle | Nothing pending, nothing in flight |
| pending | A debounce timer is running |
| in flight | A save has been sent and has not answered |
| in flight + pending | A save is in flight, and a newer burst's timer is still running |
| in flight + waiting | A save is in flight, and a newer burst's timer has fired |

Transitions:

- An edit: idle → pending; pending → pending (timer restarted); in flight → in flight +
  pending; in flight + pending → in flight + pending (timer restarted); in flight +
  waiting → in flight + pending (timer started again).
- The timer fires: pending → in flight, or pending → idle when there is nothing to send;
  in flight + pending → in flight + waiting.
- The answer arrives:
  - success → the base is updated; then in flight + waiting → in flight at once (or idle
    when there is nothing to send), in flight + pending → pending, in flight → idle;
  - failure → the base is unchanged, any newer burst is dropped, and the chips reset;
    then idle.
- A host list: applied in idle (step 2), ignored otherwise.
- `flush()` fires a pending timer at once and resolves when every save has answered.
- `cancel()` (unmount, or a switch to another file) drops a pending burst. A save already
  in flight finishes, but its answer changes nothing on screen.

Not allowed: two saves of one saver in flight at once, and a save whose base is anything
but the last success or a host refresh taken while idle.

**The refusal message** (`tag.frontmatterUnreadable`): shown on a refusal, in the same
inline slot as the other chip messages. It is cleared by:

- the next chip action, which is adding or removing a chip (opening the add field or
  typing is not one);
- a local validation message (`maxLength`, `invalidChars`, `maxCount`) replacing it in the
  slot;
- in standalone mode, a successful save;
- a switch to another file.

Closing the add field does not clear it. `tag.updateFailed` and the validation messages
keep today's lifecycle, including being cleared when the field closes.

### 4. Data read and written

- **The note file on disk**: read through `GET /api/files/{id}/stream` and written through
  `PUT /api/files/{id}/content`. The scanner also writes it when it stamps `id:`. Only the
  `tags:` span or the `id:` line changes, plus the block's delimiters when the block is
  created or dropped.
- **`File.tags` / `Tag` rows, `File.md_id`**: written by core's existing projections.
  Nothing new.
- **The Knowledge editor buffer** (content mode): written through `onContentChange`.
- **Bulk**: no new reads or writes. The response's existing `errors[]` is now read by the
  selection bar.

### 5. External services

None. No outside call is added.

### 6. Authorization

Unchanged. The stream, `PUT` content and `PUT /api/files/batch/tags` already check drive
access. The frontend adds no check.

### 7. Effect on existing features

- `saveFileTags(file, tags, base?)` gains an optional third argument, the base. With it,
  on a `.md`, additions and removals are computed as in standalone step 3. Without it, the
  two-argument rule above applies. Its only other caller, intelligence
  `SuggestedTagsSection`, passes two arguments; no addon code changes. The type of `file`
  is widened to accept an optional `tags`.
- `withTags` in `frontend/src/lib/frontmatter.ts` is replaced by the tags edit. Its only
  callers are `saveFileTags` and `EditableTagChips` content mode. No addon imports it.
  `parseNote` and `extractValidTags` stay, and chip seeding uses them as today.
- **Every `.md` write through `PUT` content and every scan registration** gets the
  text-level `id:` stamp (SPEC-CORE-206). That includes the Knowledge editor's autosave,
  the MCP `update_file_content` / `edit_file_content` tools, and clips. Their notes keep
  comments and layout where they used to be re-serialised once.
- Existing tests that assert the old semantics are superseded by this spec. They are
  rewritten to the new behaviour, not deleted without a replacement:
  - the `withTags` cases in `frontend/src/lib/__tests__/frontmatter.test.ts` (the function
    goes away);
  - `.md files round-trip content → rewrite frontmatter → PUT content` and `.md: no-op
    when the new frontmatter matches current content` in
    `frontend/src/lib/__tests__/tags.test.ts` (whole-list rewrite);
  - any case in `frontend/src/components/__tests__/EditableTagChips.test.tsx` that asserts
    the exact rewritten text of a content-mode buffer;
  - any backend test that asserts the re-serialised layout produced by the `id:` stamp
    (for example `id:` moved to the first key, or `---\n\n` forced before the body).
- The backend tag endpoints (`PUT /api/files/{id}/tags`, `PUT /api/files/batch/tags`) are
  not changed. They still re-serialise the block through PyYAML; see Checked, no action.
- Core's projection and the Knowledge scanner read the same block. What this writes stays
  readable by both: only the `tags:` span or the `id:` line changes, and a kept block with
  no keys reads as no metadata in both parsers.
- The properties panel seeds its standalone chips from the raw frontmatter value
  (`toStringArray(entry.value)`), so rejected tags and numbers show there as chips.
  Removing one removes the matching entry (I2). A note with `tags: foo` shows the chip
  `foo`, and any edit there is refused (I5).
- The inspector chips and the properties-panel chips can be mounted for the same note at
  once, each with its own saver. Edits in both within one save's time can make one of
  them answer 412. That one then runs the failure path, and the next edit carries its
  change again.
- An inbox row closes when a write changes the file's tag set (SPEC-CORE-032 I8). A chip
  edit that changes nothing sends nothing, so the row stays open, as I8 requires.

### 8. Error behavior

- Refusal (unreadable block, non-list `tags:`): a new inline message,
  `tag.frontmatterUnreadable`, in `frontend/src/messages-core/ja.json` and `en.json`:
  - ja: "frontmatter を読み取れないため、このノートのタグは変更できません"
  - en: "This note's frontmatter can't be read, so its tags can't be changed here"
- Any other chip save failure: the existing `tag.updateFailed`, "タグの更新に失敗しました".
- Bulk refusal: one toast through `useToast`, with a new key `selection.tagSkipped`:
  - ja: "{count} 件にはタグを付けられませんでした"
  - en: "{count} files were not tagged"
- Nothing new is logged in the browser. The backend logs what it already logs.

### 9. User-visible behavior

- Chips look and behave as today.
- Unseen frontmatter tags (spaces, too long, past the tenth) and tags not yet projected
  survive chip edits and Approve.
- On a chip edit or an Approve, other frontmatter keys keep their exact text: dates stay
  `2024-01-01`, and comments, quoting and key order stay. This also holds for the first
  save of a note without `id:`, where core adds one `id:` line at the top of the block.
  Bulk tagging, the backend tag endpoints and the Knowledge scanner's own `id:` fill still
  re-serialise the block (see Checked, no action).
- An added tag goes to the end of the frontmatter list, written in the list's own style.
  A change of case (`Foo` → `foo`) also moves the tag to the end. A flow list spread over
  several lines is rewritten in block form.
- A note with an unreadable block (for example one written with Windows line endings in
  its frontmatter) or a non-list `tags:` shows the refusal message on any chip edit, and
  is not written.
- Removing the last tag of a tags-only note drops the block, as today. When the body opens
  with `---`, the block stays, so the raw file keeps `---` / `---` at the top. The preview
  does not show it.
- Bulk tag with refused files: a toast with the count, and the refused files stay
  selected.
- `docs/user-guide/tags-and-relations.md`, "Tags on Markdown files", gains one sentence:
  editing a note's tag chips changes only its `tags:` list, and Litloft cannot change the
  tags of a note whose
  frontmatter it cannot read (for example frontmatter with Windows line endings); such a
  note shows a message saying so.

### 10. Non-functional

- One read and at most one `PUT` per debounced save, as today. No new requests.
- Bulk: no new requests.
- The tags edit and the `id:` stamp are linear in the note's length, and core's 1 MB text
  write limit bounds them.

## Touch points

- `frontend/src/lib/frontmatter.ts`: `withTags` replaced by the text-level tags edit;
  readability check mirroring `has_unreadable_frontmatter`; key-span reader; safe-scalar
  writer
- `frontend/src/lib/tags.ts`: `saveFileTags` (base argument, two-argument rule, widened
  `file` type) and `createDebouncedTagSaver` (base, serialised saves, failure reset, host
  refresh while idle)
- `frontend/src/lib/fileContent.ts`: `getFileTextContent`, read only
- `frontend/src/components/EditableTagChips.tsx`: both modes pass removals and additions;
  the refusal message and when it clears; host reset on failure; host lists ignored while
  a save is pending or in flight
- Chip hosts, reached through `onTagsChange` / `initialTags` / `onSaveSuccess` and not
  expected to be edited:
  - `frontend/src/components/MarkdownAwareTagChips.tsx`
  - `frontend/src/components/FileDetail/FileDetailContainer.tsx`
  - `frontend/src/components/FileDetail/hooks/useFileDetailData.ts`
  - `frontend/src/components/PropertiesPanel.tsx`
  - `frontend/src/components/MarkdownFileViewer.tsx`
  - `frontend/src/components/MarkdownPreview.tsx`
  - `frontend/src/components/FilePreview.tsx`
- `frontend/src/components/SelectionBar.tsx`: `handleBatchTag` reads `errors[]`
- `frontend/src/lib/api.ts`: `batchTag` response type (read only)
- `frontend/src/messages-core/ja.json`, `frontend/src/messages-core/en.json`:
  `tag.frontmatterUnreadable`, `selection.tagSkipped`
- `frontend/src/lib/__tests__/frontmatter.test.ts`, `frontend/src/lib/__tests__/tags.test.ts`,
  `frontend/src/components/__tests__/EditableTagChips.test.tsx`: superseded assertions
  (section 7)
- `backend/app/services/frontmatter.py`: the reference for "block", "body", "unreadable"
  and the key span. It gains a text-level `id:` stamp beside `ensure_id`, and `compose`
  stays for the tag endpoints.
- `backend/app/routers/files.py`: `_inject_md_id` (the `PUT /api/files/{id}/content` path)
  uses the text-level stamp. `_write_md_tags` is not changed.
- `backend/app/services/scanner.py`: `_ensure_md_id_for_new_file` uses the text-level
  stamp, for the scan and for `register_single_file`
- `backend/tests/`: any test asserting the re-serialised stamp layout (section 7)
- `addons/intelligence/frontend/SuggestedTagsSection.tsx`: reached as a caller, not edited
- `addons/knowledge/frontend/Editor.tsx`: reached through content mode, not edited
- `GET /api/files/{id}/stream`, `PUT /api/files/{id}/content`, `PUT /api/files/batch/tags`:
  their request and response shapes do not change
- `.claude/rules/design-decisions.md`, Tag editing: `saveFileTags` stays the only save path,
  and the 500 ms debounce and Approve's single retry stay. The frontmatter parser bullet
  gains the browser's readability check and span reader as a third copy, kept in step with
  core's by the shared fixture table below rather than by review alone
- A shared fixture table of tag-edit cases (input note, removals, additions, expected
  output or "refused"), read by both a vitest suite (the browser edit gives the expected
  output) and a backend pytest (core's `parse`, `extract_valid_tags` and
  `has_unreadable_frontmatter` agree with each expected output and with each refusal).
  Its path is chosen at implementation; both suites cite SPEC-CORE-204
- `docs/user-guide/tags-and-relations.md`: one sentence (section 9)
- `docs/developer-guide/known-issues.md`:
  - remove the rows for problems 1, 3 and 4;
  - reword the row for problem 2 to its remaining display-only symptom;
  - add one row: Approve on a refused note fails with no on-screen message
  - add one row: bulk tagging and the tag endpoints (MCP `add_tags` / `update_tags`)
    re-serialise the whole frontmatter block, dropping comments and changing quoting
  - add one row: the Knowledge scanner's `id:` fill re-serialises the whole frontmatter
    block of a note that gained frontmatter outside Litloft

## Invariants

All of I1 to I5 are stated on the text the tags edit returns: the `PUT` body in standalone mode, the new buffer in content mode. The stored file is that text with, at most, the one `id:` line of I9.

I1. After a chip edit or an Approve on a `.md` note, every `tags:` entry that matches no removed tag is still in the list, in the same relative order, with the same value as js-yaml reads it. This includes entries the tag rules reject, entries past the tenth valid one, non-string entries and entries never shown as chips. In block form its item lines are byte-identical.
I2. After an edit that removes T and adds no tag matching T, no entry matches T. After an edit that removes T and adds a tag U matching T that the tag rules accept, exactly one entry matches T, its text is U, and it is last. After an edit that adds a tag T the tag rules accept and removes nothing matching T, at least one entry matches T, and nothing was appended when an entry already matched T before the edit. Both js-yaml and core's PyYAML read every appended entry as the string that was added.
I3. When a tags edit neither creates nor drops the block, every byte outside the `tags:` span is unchanged, including the BOM, the other keys' lines, comments, both delimiters and the body.
I4. When a tags edit creates or drops the block, core's `parse` returns the same body before and after. Removing the last tag of a tags-only note whose body's first line is `---` keeps the block.
I5. The browser refuses a tags edit exactly when core's `has_unreadable_frontmatter` is true for the note, js-yaml cannot load the block, the block has a `tags` key whose value is neither a list, null nor `""`, or the step 6 check fails. A block with no `tags` key is not refused. A refused chip edit sends no `PUT` (standalone) or leaves the editor buffer unchanged (content mode), shows `tag.frontmatterUnreadable` until one of the clearing events in section 3, and puts the chips back to the base (standalone) or the buffer's tags (content mode). A note whose only CRLF is in its body is edited.
I6. One standalone saver never has two saves in flight. A save sends no `PUT` when the screen equals the base or when the tags edit leaves the note unchanged. After a failed save, the chips and the host show the base, and a later save carries every difference between the screen and that base. A changed `initialTags` that arrives while idle replaces the chips and the base; one that arrives while a save is pending or in flight changes neither.
I7. On a `.md`, `saveFileTags(file, tags)` with two arguments removes no entry, and adds only tags that match no entry of `file.tags`. On a refused note it sends nothing and throws an error that is not `ConflictError`. On a non-`.md` file, `saveFileTags` sends `extractValidTags` of its `tags` argument to `PUT /api/files/{id}/tags` with either arity, as before.
I8. After a bulk tag whose responses list N > 0 refused files in total, and given `onSelectOnly`, exactly one toast reports N, the selection is exactly those N files, and the tag field is closed. With no refused file, or with no `onSelectOnly`, no toast is shown and the selection is cleared. When a request throws, the field stays open and the selection is unchanged.
I9. When `PUT /api/files/{id}/content` or `_ensure_md_id_for_new_file` (from the scan or from `register_single_file`) stamps `id:` on a `.md` note, the stored file equals the text before the stamp with exactly one change: the line `id: '<id>'` inserted after the opening `---` line, or, when an invalid `id` key was present, put in place of that key's span. A note that already holds a valid `id:`, has no readable block with a key, or fails the stamp's check, is stored byte for byte as sent or found. A note stamped at registration keeps the `st_mtime` and `modified_at` it had before the stamp (SPEC-CORE-137 I14).

## Revises

SPEC-CORE-020 I7. A `.md` file keeps the Markdown editor, Split, wiki links, formatting shortcuts, toolbar and rename exactly as before, and its frontmatter tag handling is as SPEC-CORE-204 states; a `.md` recorded with `mime_type` `text/plain` keeps today's canvas with no editor.

## Checked, no action

- **A server-side add/remove endpoint.** It would put the merge under the backend's write
  lock. Not taken: content mode edits an unsaved editor buffer and must merge in the
  browser anyway, and `.claude/rules/design-decisions.md` sends `.md` tag saves through
  `PUT` content. Within one saver, saves are serialised, so a 412 comes only from another
  writer or the second chip group, and the failure path handles it.
- **The backend tag endpoints still re-serialise the block through PyYAML** (`compose` in
  `_write_md_tags`), dropping comments. They back bulk tagging, MCP tag tools and other
  API clients, not the chip edit. They keep entries the tag rules reject
  (`_merged_tag_list` appends), so problem 1 does not occur there. Making them text-level
  means porting the tags edit to Python, a separate change with a known-issues row
  (decided 2026-12-11).
- **The BOM on a web save.** `getFileTextContent` decodes with `Response.text()`, which
  strips a leading BOM. Every web save of such a note, the editor's included, already
  drops it today. The tags edit keeps whatever the text it is handed starts with. The
  `id:` stamp on the backend keeps a BOM, because it edits the bytes it is given.
- **Text that is not valid UTF-8** is decoded with replacement characters by the browser
  read, as for every web edit today. Not changed.
- **Projecting frontmatter tags during every core scan.** This would close the
  "never projected" gap at its source. With additions and removals, a stale `File.tags`
  shows stale chips but deletes nothing. The chips still lag on such notes until the
  Knowledge scanner runs or the note is saved, so the known-issues row is reworded rather
  than removed.
- **Adding past the tenth tag.** When a note already holds ten or more valid tags, an added
  tag lands after the tenth and is not projected. The chip disappears after the save, or
  Approve looks like a success with no new chip. The chip field stops at ten chips, so
  the chip case needs more than ten valid tags with some removed first. Rare and not
  destructive.
- **Approve's silent failure on a refused note.** The addon only calls `console.error`.
  Showing it needs an addon change and a submodule bump for a rare case, so it gets a
  known-issues row instead (decided 2026-12-11).
- **CRLF.** Only a block written with CRLF is refused (decided 2026-12-11). Core cannot read
  such a block, so a write would not show as chips anyway. A CRLF note without a block
  gets an LF block, which core reads; the line endings in that file are then mixed.
- **Where js-yaml and PyYAML disagree on an untouched entry** (`yes`, `010`, `1e3`). In
  block form the item line is kept byte for byte, so nothing changes in the file. In a
  one-line flow list or other list form the entry is rewritten from the js-yaml value, so
  core may read a different value afterwards (`yes` becomes the string `'yes'`, `010`
  becomes `10`). A removal is matched against the js-yaml reading, so a chip showing core's
  reading of such an entry may not remove it. All need such a scalar in a flow list in a
  note's tags. Odd input; accepted.
- **Why a bulk file was refused.** `errors[].error` is the backend detail (unreadable
  frontmatter, `tags` not a list, not UTF-8, too large). The toast gives only the count.
  The refused files stay selected, and a chip edit on one shows the specific message.
- **A bulk request that throws after an earlier inbox batch returned refusals.** This
  needs more than 100 selected inbox files and a failing request. The selection stays
  whole, which can be retried, and the earlier refusals are not shown.
- **Keeping an empty block always** (what the backend's `_write_md_tags` does). Not
  copied: every note whose last tag is removed would keep a `---` / `---` pair. Keeping it
  only when the body opens with `---` is enough for I4.
- **A comment inside the `tags:` span** is kept in block form (only matching item lines
  are removed) and lost in a one-line flow list rewrite. Comments elsewhere in the block
  are kept (I3).
- **Coordinating the two chip groups on one note.** A per-file lock across components
  adds shared state for a case that needs edits in both panels within half a second. The
  412 and failure path already keep the file correct.
- **The Knowledge scanner's `id:` fill** (`addons/knowledge/app/services/note_scanner.py`,
  `_maybe_fill_frontmatter_id`) re-serialises the block through PyYAML and writes it with
  `PUT` content. A note created in Litloft without frontmatter and later given properties
  in Obsidian reaches it. Fixing it is an addon change and a submodule bump, so it is a
  separate change with a known-issues row (decided 2026-12-11).
- **The second frontmatter parser in knowledge** (`addons/knowledge/app/services/frontmatter.py`)
  is not touched. It reads what this writes, and its block rules are the same as core's.
- **SPEC-CORE-020 I7** said `.md` tag handling stays "exactly as before". It was written to
  keep the `.txt` change away from `.md`. This spec changes that handling on purpose, so
  `## Revises` restates it.
- **SPEC-CORE-120 I13** ("a SelectionBar given neither `onSelectOnly` nor `onProcessed`
  behaves as before") is kept by bulk step 4, so it is not revised.
