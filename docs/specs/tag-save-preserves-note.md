# A tag edit changes only the tags it names

SPEC-ID: SPEC-CORE-204
SPEC-ID: SPEC-CORE-205

Approval:

## Summary

Editing a note's tags in the web UI can rewrite parts of the note nobody asked it to.
`docs/developer-guide/known-issues.md` (Files) lists four ways it happens, and the spec
review found a fifth:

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

SPEC-CORE-204 covers the single-note chip edit and auto-tag Approve, which goes through
the same function. Both change from "write this list" to "apply these additions and
removals", and the edit is made in the file's text:

- Only the lines of the frontmatter `tags:` key are rewritten.
- Every other byte of the note stays as it was.
- A note whose frontmatter cannot be read is refused with its own message.

SPEC-CORE-205 makes the bulk tag action report the files it refused and leave them
selected.

This is for the owner, editing tags on Markdown notes that were written or changed outside
Litloft (Obsidian and the like).

## Definitions

These are used throughout. They follow core's parser (`backend/app/services/frontmatter.py`,
`parse` and `has_unreadable_frontmatter`), which is what core uses to project `File.tags`.

- **Block**: the note, after an optional leading BOM, starts with the line `---` followed
  by LF. The block ends at the first later line whose trimmed text is `---` (the closing
  line).
- **Body**: what core's `parse` returns as `body`. That is the text after the closing
  line, minus one leading LF. A note with no block is all body.
- **Unreadable block**: any of these, matching `has_unreadable_frontmatter`:
  - the first line, with a trailing CR removed, is `---`, but it is not exactly `---`
    followed by LF;
  - there is no closing line;
  - the text between the opening and closing lines does not load as YAML;
  - it loads as something other than a mapping or empty.
- **`tags:` span**: inside a readable block, the line that starts at column 0 with
  `tags:`, plus every following line up to the next line that starts at column 0 with
  something other than `-`. A line that starts with a space or tab, or with `-`, belongs to
  the span; a blank line belongs to it only when a later line of the span follows it.
- **`tags:` value**: the span loaded as YAML.
  - A missing key or a null value (bare `tags:`) counts as an empty list.
  - A list is a list.
  - Anything else (`tags: foo`, a mapping) is a **non-list `tags:`**.
- **Entry text**: for a string or number entry, its text with surrounding whitespace
  removed. Other entries (booleans, mappings, nulls) have no entry text and never match.
- **Matches T**: an entry whose entry text equals T, ignoring case.

## Required items

### 1. Normal flow

**The edit (one function used by every path below).** It takes the note's text, a list
of tags to remove and a list of tags to add:

1. If the note has an unreadable block or a non-list `tags:`, refuse. Nothing is built.
2. Removals: delete every entry that matches a removed tag.
3. Additions: append each added tag at the end of the list, unless an entry already
   matches it. Additions that the tag rules reject (`^[\p{L}\p{N}_-]+$`, at most 30
   characters) are dropped. The list is not capped.
4. If the resulting list is equal to the old one (same entries, same order), return the
   note unchanged.
5. Write the result back:
   - **The list is not empty and a span exists**: replace the span's lines with the new
     list. The style of the old value is kept: a value written on the `tags:` line in
     flow form (`tags: [a, b]`) stays in flow form on one line. Anything else is written
     in block form, `tags:` followed by one `  - <entry>` line per entry.
     - An entry the user did not touch is written with the same value. A string stays a
       string, quoted when YAML would read it as something else; a number stays a number.
   - **The list is not empty and there is no span**: insert the new `tags:` lines just
     before the closing line.
   - **The list is not empty and there is no block**: put a new block in front of the
     note: `---`, the `tags:` lines, `---`, then one empty line. The rest of the note
     follows unchanged, so its body is what it was.
   - **The list is empty**: delete the span's lines.
     - If the block then holds nothing but blank lines, it is dropped together with the
       one LF core strips after it.
     - However, if the body's first line, with a trailing CR removed, is `---`, an empty
       block (`---`, `---`, one empty line) is kept in front of the body instead.
   - In every case, every byte outside the span is unchanged: the BOM, the other keys and
     their formatting, comments, and the body. Dropping or creating the block is the only
     exception, and then the body (as defined above) is unchanged.

**Chip edit, standalone mode** (the file inspector or the properties panel on a `.md`
file, with no Knowledge editor holding the note):

1. The user adds or removes chips. Each edit shows at once, and the host is told through
   `onTagsChange`, as today.
2. The debounced saver keeps a **base**: the last tag list known to be in the file.
   - It starts as the chips' first list when the saver is created for a file.
   - It becomes the saved list after each successful save.
   - It also becomes a new list the host hands in, when that list is not the one the chips
     last reported through `onTagsChange` and the saver is idle (nothing pending, nothing
     in flight). This is a refresh from the server, not the chips' own optimistic update.
3. When the 500 ms debounce fires, the saver compares the chips with the base, case
   sensitively:
   - removals = entries of the base that are not on screen;
   - additions = entries on screen that are not in the base.
   - Removing `Foo` and adding `foo` in one burst therefore writes the new spelling.
4. If there are neither additions nor removals, nothing is sent.
5. Otherwise `saveFileTags` reads the note (`GET /api/files/{id}/content`, with its ETag),
   applies the edit, and writes the result with `PUT /api/files/{id}/content` and that ETag.
   If the edit returns the note unchanged, no `PUT` is sent. Core projects `File.tags` from
   the new frontmatter, as today.
6. Saves never overlap. A debounce that fires while a save is in flight waits until that
   save has answered and then compares against the base as it stands then.
7. On success the base becomes the list that was saved, and `onSaveSuccess` is called with
   it, as today.

**Chip edit, content mode** (the Knowledge editor holds the note and the chips edit its
buffer): each chip action applies the edit to the editor's current buffer at once. The
removal or addition is that one action's tag. The result goes to the editor through
`onContentChange`, and the editor's autosave writes it, as today. The chips are seeded
from the buffer, as today.

**Auto-tag Approve** (intelligence `SuggestedTagsSection`, unchanged addon code): it calls
`saveFileTags(file, merged)` with two arguments. Here `file` is the `FileItem` it holds
and `merged` is `file.tags` plus the approved tags. With two arguments:

- removals are empty;
- additions are the entries of the list that do not match an entry of `file.tags`
  ignoring case (all of them when `file.tags` is absent).

So Approve adds only what was approved. It neither removes a tag nor writes back one the
caller's stale `file.tags` still lists. Its single retry on `ConflictError` is unchanged.

**Non-`.md` files**: unchanged. `File.tags` is canonical and is what the chips show, so
the chip list is still sent whole to `PUT /api/files/{id}/tags`.

**Bulk tag** (selection bar, SPEC-CORE-205):

1. The user selects files, types tags and confirms. `PUT /api/files/batch/tags` runs as
   today; in the inbox view it runs in batches, as today.
2. If no response lists an error, the bar closes and the selection clears, as today.
3. If any file is listed in `errors[]` (summed over all batches):
   - one error toast says how many files were not tagged;
   - the selection is narrowed to exactly those files, through the bar's existing
     `onSelectOnly`;
   - the tag field closes, and `onComplete` refreshes the listing.

### 2. Failure cases

| Where | What | What happens |
|---|---|---|
| Standalone read | `GET` content fails | Nothing is written. The failure path below runs. |
| Edit | Unreadable block, or non-list `tags:` | Refused. Standalone: no `PUT`, and the failure path runs with the refusal message. Content mode: the buffer is not changed, the chips go back to the buffer's tags, and the refusal message shows. |
| Standalone write | `PUT` answers 412 (the note changed since the read) or fails otherwise | The failure path runs. The chip path has no retry. |
| Failure path (standalone) | Any of the above | The base is unchanged. The chips and the host (`onTagsChange`) go back to the base. A pending burst is dropped. The next edit compares against the base, so whatever failed is part of the next save if it is still on screen. |
| Approve | Refusal or a write failure | `saveFileTags` throws as today. The addon logs it with `console.error` and re-enables its button; nothing is shown on screen (addon not edited, see Checked, no action). |
| Bulk | A file is refused (`errors[]`) | See section 1, bulk step 3. The other files are tagged. |
| Bulk | A request fails (it throws) | Unchanged: the tag field stays open, the selection is unchanged, and no toast is shown. |

A note with no block is not a failure: adding a tag creates one.

### 3. States

**A note**, as seen by the edit:

- no block;
- a readable block without `tags:`, or with an empty or null `tags:`;
- a readable block with a non-empty list `tags:`;
- an unreadable block, or a non-list `tags:`.

The edit moves a note only among the first three:

- adding to "no block" or "without tags" → "non-empty list";
- removing the last tag → "without tags" (the block keeps other keys, or is the kept
  empty block) or "no block";
- any other edit → "non-empty list".

The fourth state is never entered or left by the edit; it only refuses.

**The standalone saver**:

| State | Meaning |
|---|---|
| idle | Nothing pending, nothing in flight |
| pending | A debounce timer is running |
| in flight | A save has been sent and has not answered |
| in flight + pending | A save is in flight, and a newer burst waits for it |

Transitions:

- An edit: idle → pending; pending → pending (timer restarted); in flight → in flight +
  pending.
- The timer fires: pending → in flight, or pending → idle when there is nothing to send.
  In "in flight + pending", firing waits for the answer.
- The answer arrives:
  - success → the base is updated, then idle, or pending if a burst waits;
  - failure → the base is unchanged, any waiting burst is dropped, and the chips reset;
    then idle.
- `flush()` fires a pending timer at once and resolves when every save has answered.
- `cancel()` (unmount, or a switch to another file) drops a pending burst. A save already
  in flight finishes, but its outcome changes nothing on screen.

Not allowed: two saves of the same saver in flight at once, and a save whose base is
anything but the last success or a host refresh.

### 4. Data read and written

- **The note file on disk**: read and written through `GET` / `PUT
  /api/files/{id}/content`. Only the `tags:` span changes, plus the block's delimiters when
  the block is created or dropped.
- **`File.tags` / `Tag` rows**: written by core's existing projection inside the `PUT`
  handler. Nothing new.
- **The Knowledge editor buffer** (content mode): written through `onContentChange`.
- **Bulk**: no new reads or writes. The response's existing `errors[]` is now read by the
  selection bar.

### 5. External services

None. No outside call is added.

### 6. Authorization

Unchanged. `GET` and `PUT` content and `PUT /api/files/batch/tags` already check drive
access. The frontend adds no check.

### 7. Effect on existing features

- `saveFileTags(file, tags, base?)` gains an optional third argument, the base. With it,
  additions and removals are computed as in standalone step 3. Without it, the
  two-argument rule above applies. Its only other caller, intelligence
  `SuggestedTagsSection`, passes two arguments; no addon code changes. The type of `file`
  is widened to accept an optional `tags`.
- `withTags` in `frontend/src/lib/frontmatter.ts` is replaced by the edit function. Its
  only callers are `saveFileTags` and `EditableTagChips` content mode. `parseNote` and
  `extractValidTags` stay; the chip seeding uses them as today.
- Existing tests that assert the old semantics are superseded by this spec. They are
  rewritten to the new behaviour, not deleted without a replacement:
  - the `withTags` cases in `frontend/src/lib/__tests__/frontmatter.test.ts` (the function
    goes away);
  - `.md files round-trip content → rewrite frontmatter → PUT content` and `.md: no-op
    when the new frontmatter matches current content` in
    `frontend/src/lib/__tests__/tags.test.ts` (whole-list rewrite);
  - any case in `frontend/src/components/__tests__/EditableTagChips.test.tsx` that asserts
    the exact rewritten text of a content-mode buffer.
- The backend tag endpoints (`PUT /api/files/{id}/tags`, `PUT /api/files/batch/tags`) are
  not changed. They already refuse unreadable frontmatter. They still re-serialise the
  block through PyYAML; see Checked, no action.
- Core's projection and the Knowledge scanner read the same block. What this writes stays
  readable by both: only the `tags:` span changes, and an empty block reads as no metadata
  in both parsers.
- The properties panel seeds its standalone chips from the raw frontmatter value
  (`toStringArray(entry.value)`), so rejected tags and numbers show there as chips. Removing
  one removes the matching entry (I2). A note with `tags: foo` shows the chip `foo`, and
  any edit there is refused (I5).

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
- Other frontmatter keys keep their exact text: dates stay `2024-01-01`, and comments,
  quoting and key order are kept.
- An added tag goes to the end of the frontmatter list. The list keeps its flow or block
  style, except that a multi-line flow list is rewritten in block form.
- A note with an unreadable block, a CRLF block or a non-list `tags:` shows the refusal
  message on any chip edit and is not written. Today the edit stacks a second block in
  front, rewrites a CRLF block as LF, or replaces the scalar.
- Removing the last tag of a tags-only note whose body opens with `---` leaves an empty
  `---` / `---` pair at the top of the raw file. The preview does not show it. Otherwise
  the block goes away, as today.
- Bulk tag with refused files: a toast with the count, and the refused files stay
  selected.
- `docs/user-guide/tags-and-relations.md`, "Tags on Markdown files", gains one sentence:
  Litloft changes only the `tags:` list, and it cannot change the tags of a note whose
  frontmatter it cannot read (for example one with Windows line endings); such a note
  shows a message saying so.

### 10. Non-functional

- One `GET` and at most one `PUT` per debounced save, as today. No new requests.
- Bulk: no new requests.
- The edit is linear in the note's length. It runs on notes up to core's text write limit
  without a visible pause.

## Touch points

- `frontend/src/lib/frontmatter.ts`: `withTags` replaced by the text-level edit; a
  readability check mirroring `has_unreadable_frontmatter`; the `tags:` span reader
- `frontend/src/lib/tags.ts`: `saveFileTags` (base argument, two-argument rule, widened
  `file` type) and `createDebouncedTagSaver` (base, serialised saves, failure reset)
- `frontend/src/components/EditableTagChips.tsx`: both modes pass removals and additions;
  the refusal message; host reset on failure
- `frontend/src/components/MarkdownAwareTagChips.tsx`,
  `frontend/src/components/PropertiesPanel.tsx`,
  `frontend/src/components/FileDetail/FileDetailContainer.tsx`: the chip hosts; reached
  through `onTagsChange` / `initialTags`, not expected to be edited
- `frontend/src/components/SelectionBar.tsx`: `handleBatchTag` reads `errors[]`
- `frontend/src/lib/api.ts`: `batchTag` response type (read only)
- `frontend/src/messages-core/ja.json`, `frontend/src/messages-core/en.json`:
  `tag.frontmatterUnreadable`, `selection.tagSkipped`
- `frontend/src/lib/__tests__/frontmatter.test.ts`, `frontend/src/lib/__tests__/tags.test.ts`,
  `frontend/src/components/__tests__/EditableTagChips.test.tsx`: superseded assertions (see
  section 7)
- `addons/intelligence/frontend/SuggestedTagsSection.tsx`: reached as a caller, not edited
- `addons/knowledge/frontend/Editor.tsx`: reached through content mode, not edited
- `backend/app/services/frontmatter.py`: the reference for "block", "body" and "unreadable";
  not edited
- `GET /api/files/{id}/content`, `PUT /api/files/{id}/content`, `PUT /api/files/batch/tags`:
  called, not changed
- `.claude/rules/design-decisions.md`, Tag editing: `saveFileTags` stays the only save path,
  and the 500 ms debounce and Approve's single retry stay
- `docs/user-guide/tags-and-relations.md`: one sentence (section 9)
- `docs/developer-guide/known-issues.md`:
  - remove the rows for problems 1, 3 and 4;
  - reword the row for problem 2 to its remaining display-only symptom;
  - add one row: Approve on a refused note fails with no on-screen message

## Invariants

I1. After a chip edit or an Approve on a `.md` note, every `tags:` entry that matches no removed tag is still in the list with the same YAML value and in the same relative order, including entries the tag rules reject, entries past the tenth valid one, non-string entries and entries never shown as chips.
I2. After an edit that removes T, no entry matches T. After an edit that adds T, at least one entry matches T, and no entry is appended when one already matched T before the edit.
I3. When an edit keeps the block (with or without `tags:`), every byte outside the `tags:` span is unchanged: the BOM, every other key's lines, comments, the delimiters and the body.
I4. When an edit creates or drops the block, core's `parse` returns the same body before and after. Removing the last tag of a tags-only note whose body's first line is `---` keeps an empty block. Otherwise a dropped block leaves no `---` line ahead of the body.
I5. A chip edit on a note with an unreadable block or a non-list `tags:` sends no `PUT` (standalone) or leaves the editor buffer unchanged (content mode). It shows `tag.frontmatterUnreadable`, and the chips return to what they showed before the edit. A null `tags:` is edited as an empty list.
I6. The standalone saver never has two saves of one file in flight. A burst whose additions and removals cancel out sends no `PUT`. After a failed save the chips and the host show the base, and a later edit's save carries every difference between the screen and that base.
I7. `saveFileTags(file, tags)` with two arguments removes no entry, and adds only tags that match no entry of `file.tags`.
I8. A chip edit on a non-`.md` file sends the full chip list to `PUT /api/files/{id}/tags`, as before.
I9. After a bulk tag whose responses list N > 0 refused files in total, exactly one toast reports N, the selection is exactly those N files, and the tag field is closed. With no refused file, no toast is shown and the selection is cleared. When a request throws, the field stays open and the selection is unchanged.

## Revises

SPEC-CORE-020 I7. A `.md` file keeps the Markdown editor, Split, wiki links, formatting shortcuts, toolbar and rename exactly as before, and its frontmatter tag handling is as SPEC-CORE-204 states; a `.md` recorded with `mime_type` `text/plain` keeps today's canvas with no editor.

## Checked, no action

- **A server-side add/remove endpoint.** It would put the merge under the backend's write
  lock. Not taken: content mode edits an unsaved editor buffer and must merge in the
  browser anyway, and `.claude/rules/design-decisions.md` sends `.md` tag saves through
  `PUT` content. With saves serialised per saver, the only remaining 412 comes from
  another writer, and the failure path handles it.
- **The backend tag endpoints still re-serialise the block through PyYAML** (`compose`),
  dropping comments. Those endpoints back bulk tagging, MCP and other API clients, not the
  chip edit. PyYAML keeps a date a date. Making them text-level too is a separate change.
- **Projecting frontmatter tags during the core scan.** This would close the
  "never projected" gap at its source. With additions and removals, a stale `File.tags`
  shows stale chips but deletes nothing. The chips still lag on such notes until the
  Knowledge scanner runs or the note is saved, so the known-issues row is reworded rather
  than removed.
- **Adding past the tenth tag.** When a note already holds ten or more valid tags, an added
  tag lands after the tenth and is not projected. The chip disappears after the save
  (chips), or Approve looks like a success with no new chip. The chip field stops at ten
  chips, so the chip case needs more than ten valid tags with some removed first. Rare and
  not destructive.
- **Approve's silent failure on a refused note.** The addon only calls `console.error`.
  Showing it would mean an addon change and a submodule bump for a rare case, so it gets a
  known-issues row instead (decided 2026-12-11).
- **CRLF notes.** Refused, as bulk tagging already does (decided 2026-12-11). Core cannot
  read a CRLF block, so a write would not show up as chips anyway. Supporting CRLF would
  mean changing both parsers.
- **Why a bulk file was refused.** `errors[].error` is the backend detail (unreadable
  frontmatter, `tags` not a list, not UTF-8, too large). The toast gives only the count.
  The refused files stay selected, and a chip edit on one shows the specific message.
- **A bulk request that throws after an earlier inbox batch returned refusals.** This
  needs more than 100 selected inbox files and a failing request. The selection stays
  whole, which can be retried; the earlier refusals are not shown.
- **Keeping the empty block always** (what the backend's `_write_md_tags` does). Not
  copied: every note whose last tag is removed would keep a `---` / `---` pair. Keeping it
  only when the body opens with `---` is enough for I4.
- **A comment inside the `tags:` span** is lost when the span is rewritten. Comments
  elsewhere in the block are kept (I3).
- **The second frontmatter parser in knowledge** (`addons/knowledge/app/services/frontmatter.py`)
  is not touched. It reads what this writes, and its block rules are the same as core's.
- **SPEC-CORE-020 I7** said `.md` tag handling stays "exactly as before". It was written to
  keep the `.txt` change away from `.md`; this spec changes that handling on purpose, so
  `## Revises` restates it.
