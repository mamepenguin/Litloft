# A tag edit changes only the tags it names

SPEC-ID: SPEC-CORE-204
SPEC-ID: SPEC-CORE-205

Approval:

## Summary

Editing a note's tags in the web UI can rewrite parts of the note nobody asked it to.
`docs/developer-guide/known-issues.md` (Files) lists four ways it happens:

1. A frontmatter tag the tag rules reject is dropped on the next chip edit. A tag with a
   space or one over 30 characters is never shown as a chip, and neither is anything after
   the tenth valid tag.
2. Adding a tag to a note whose frontmatter tags were never projected to `File.tags`
   replaces them. The chips are built from `File.tags` and the whole chip list is written.
3. Removing the last tag can turn the top of the body into frontmatter. When the block
   held nothing but `tags:`, it is dropped, so a body that opens with a `---` line is read
   back as a new block.
4. Bulk tagging skips a note it cannot rewrite, and the selection bar does not say so.

SPEC-CORE-204 changes the single-note chip edit (and auto-tag Approve, which goes through
the same function) from "write this list" to "apply these additions and removals". The
note's frontmatter `tags:` list is edited in place. Anything the user did not touch stays
in the file. A note whose frontmatter cannot be read safely is refused instead of written.

SPEC-CORE-205 makes the bulk tag action report the notes it refused and leave them
selected.

This is for the owner, editing tags on Markdown notes that were written or changed outside
Litloft.

## Required items

### 1. Normal flow

**Chip edit, standalone mode** (file inspector or properties panel, `.md` file, no
Knowledge editor open on it):

1. The user adds or removes chips. Each edit is shown at once, as today.
2. After the 500 ms debounce, the saver works out what changed. Additions are tags on
   screen now that were not on screen when this burst of edits began. Removals are tags on
   screen then that are not on screen now. Both are compared ignoring case.
3. `saveFileTags` reads the note (`GET /api/files/{id}/content`, with its ETag) and applies
   the changes to the frontmatter `tags:` list:
   - Every entry equal to a removed tag, ignoring case and surrounding whitespace, is
     deleted.
   - Each added tag is appended at the end, unless an entry equal to it, ignoring case and
     surrounding whitespace, is already there.
   - Every other entry stays where it was and as it was spelled, whether or not the tag
     rules accept it.
4. If the list ends up empty, the `tags:` key is removed. If that leaves no other key, the
   block is dropped, except when the body's first line is `---`; then an empty block
   (`---\n---\n\n`) is kept in front of the body.
5. The result is written with `PUT /api/files/{id}/content` and the ETag from step 3.
   Core projects `File.tags` from the new frontmatter, as it does today.
6. If the additions and removals change nothing (an added tag is already there, a removed
   tag is already gone), nothing is written.

**Chip edit, content mode** (the Knowledge editor has the note open and the chips edit its
buffer): steps 1, 3 and 4 run against the editor's current buffer instead of a fetched
copy. The additions and removals are those of the single chip action. The result goes to
the editor through `onContentChange`, and the editor's autosave writes it, as today.

**Auto-tag Approve** (intelligence `SuggestedTagsSection`, unchanged addon code): it calls
`saveFileTags(file, merged)` with two arguments. Without a list of what was on screen,
every tag in `merged` counts as an addition and nothing counts as a removal. The note
gains the approved tags and keeps all the others.

**Non-`.md` files**: unchanged. `File.tags` is canonical and is what the chips show, so
the chip list is still sent whole to `PUT /api/files/{id}/tags`.

**Bulk tag** (selection bar, SPEC-CORE-205):

1. The user selects files, types tags and confirms. `PUT /api/files/batch/tags` runs as
   today; for an inbox view it runs in batches, as today.
2. If the responses list no errors, the bar closes and the selection clears, as today.
3. If any file is listed in `errors[]`:
   - an error toast says how many files were not tagged;
   - the selection is narrowed to exactly those files, through the bar's existing
     `onSelectOnly`;
   - the tag field closes, and the files that were tagged are refreshed through
     `onComplete`.

### 2. Failure cases

| Where | What | What happens |
|---|---|---|
| Read (standalone) | `GET` content fails | Nothing is written. Existing behaviour: inline "タグの更新に失敗しました", chips back to the last saved list. |
| Parse | The note opens a frontmatter block that cannot be read: an opening `---` line ending in CR, a block with no closing line, YAML that does not parse, or a block that is not a mapping | Refused before anything is built. Standalone: nothing is written, and the failure path above runs. Content mode: the buffer is not changed, the same inline message shows, and the chips go back to the buffer's tags. |
| Parse | `tags:` is present and is not a list (for example `tags: foo`) | Refused, the same as an unreadable block. |
| Write | `PUT` content answers 412 (the note changed since step 3) | Existing behaviour: the error path runs. No retry in the chip path. Auto-tag Approve keeps its single retry on `ConflictError`. |
| Write | Any other failure | Existing error path. |
| Bulk | A file is refused (`errors[]`) | See section 1, bulk step 3. The other files in the batch are tagged. |
| Bulk | The request itself fails | Unchanged: the tag field stays open, and nothing is cleared. |

A note with no frontmatter at all is not a failure. Adding a tag gives it a block with
`tags:`, as today.

### 3. States

A note's tags are in one of these states:

- no frontmatter;
- a readable block without `tags:`;
- a readable block with a list `tags:`;
- an unreadable block, or a non-list `tags:`.

A chip edit moves a note only among the first three:

- adding a tag to a note with no frontmatter → a readable block with a list `tags:`;
- removing the last tag → a block without `tags:`, or no frontmatter;
- any other edit → a readable block with a list `tags:`.

It never moves a note into or out of the fourth state. That state only refuses.

Removing the last tag of a note whose only key is `tags:` and whose body opens with `---`
leaves the empty block described in section 1, step 4. Core and the Knowledge scanner both
read that block as "no metadata".

The debounced saver has two states:

- **idle**: nothing pending;
- **pending**: it holds the tags that were on screen when the burst began.

A burst runs from the first edit after idle until the save fires. The tags held while
pending are the "before" side of the additions and removals.

### 4. Data read and written

- **The note file on disk**: read and written through `GET` / `PUT
  /api/files/{id}/content`. Only the `tags:` key changes, plus the block's own delimiters
  when the key is the last one.
- **`File.tags` / `Tag` rows**: written by core's existing projection inside the `PUT`
  handler. Nothing new.
- **The Knowledge editor buffer** (content mode): written through `onContentChange`.
- **Bulk**: no new reads or writes. The response's existing `errors[]` is now read by the
  selection bar.

### 5. External services

None. No outside call is added.

### 6. Authorization

Unchanged. `GET` and `PUT` content and `PUT /api/files/batch/tags` already check drive
access through `_get_file_or_404`. The frontend adds no check.

### 7. Effect on existing features

- `saveFileTags` gains an optional third argument: the tags on screen when the edit began.
  Its only other caller, intelligence `SuggestedTagsSection`, passes two arguments and gets
  add-only behaviour, which matches what Approve means. No addon code changes.
- `withTags` in `frontend/src/lib/frontmatter.ts` is replaced by a function that takes
  additions and removals. Its only callers are `saveFileTags` and `EditableTagChips`
  content mode.
- `EditableTagChips` content mode stops rebuilding `tags:` from the chip list.
- The backend tag endpoints (`PUT /api/files/{id}/tags`, `PUT /api/files/batch/tags`)
  already refuse unreadable frontmatter and already keep an empty block. They are not
  changed.
- The Knowledge scanner and the core scan read the same frontmatter. A note this change
  writes stays readable by both, because only the `tags:` list and, in one case, an empty
  block change.

### 8. Error behavior

- Chip edit refusal or failure: the existing inline message `tag.updateFailed`
  ("タグの更新に失敗しました"), with the chips reset. Nothing new is logged in the browser.
  The backend logs what it already logs for `PUT` content.
- Bulk refusal: one error toast, through `useToast`, with a new key
  `selection.tagSkipped` in `frontend/src/messages-core/ja.json` and `en.json`:
  "{count} 件にはタグを付けられませんでした" / "{count} files were not tagged".

### 9. User-visible behavior

- Chips look and behave exactly as today.
- Unseen frontmatter tags (spaces, too long, past the tenth) and tags not yet projected
  survive chip edits and Approve.
- A note whose frontmatter cannot be read now shows "タグの更新に失敗しました" on a chip
  edit instead of being written. Today a second block is stacked in front, or the `tags:`
  scalar is replaced.
- Removing the last tag of a tags-only note whose body opens with `---` leaves an empty
  `---` / `---` pair at the top of the raw file. The preview does not show it.
- An added tag goes to the end of the frontmatter list. Today the whole list is re-sorted
  into chip order.
- Bulk tag with a refused note: a toast, and the refused files stay selected.

### 10. Non-functional

- The same single `GET` and `PUT` per debounced save as today. No new requests.
- Bulk: no new requests.
- Frontmatter that is otherwise unchanged may be re-serialised by gray-matter (quoting,
  block vs flow list), as it is today. Semantics are kept: section 9 and I3.

## Touch points

- `frontend/src/lib/tags.ts`: `saveFileTags` (third argument, add/remove), and
  `createDebouncedTagSaver` (holds the "before" tags of a burst)
- `frontend/src/lib/frontmatter.ts`: `withTags` replaced by an add/remove edit, plus a
  readability check that mirrors `has_unreadable_frontmatter`
- `frontend/src/components/EditableTagChips.tsx`: both modes pass additions and removals
- `frontend/src/components/SelectionBar.tsx`: `handleBatchTag` reads `errors[]`
- `frontend/src/lib/api.ts`: `batchTag` response type (read only)
- `frontend/src/messages-core/ja.json`, `frontend/src/messages-core/en.json`:
  `selection.tagSkipped`
- `addons/intelligence/frontend/SuggestedTagsSection.tsx`: reached as a caller, not edited
- `addons/knowledge/frontend/Editor.tsx`: reached through content mode, not edited
- `backend/app/services/frontmatter.py`: read as the reference parser (what "readable"
  means), not edited
- `PUT /api/files/{id}/content`, `GET /api/files/{id}/content`,
  `PUT /api/files/batch/tags`: called, not changed
- `.claude/rules/design-decisions.md`, Tag editing: `saveFileTags` stays the only save
  path, and the 500 ms debounce and the single Approve retry stay
- `docs/developer-guide/known-issues.md`: remove the rows for problems 1, 3 and 4; reword
  the row for problem 2 to its remaining display-only symptom (see Checked, no action)

## Invariants

I1. After a chip edit or an Approve on a `.md` note, every frontmatter `tags:` entry that is not equal, ignoring case and surrounding whitespace, to a tag the user removed is still in the list, with the same spelling and in the same relative order. This includes entries the tag rules reject and entries never shown as chips.
I2. After a chip edit that removes tag T, no `tags:` entry equals T ignoring case and surrounding whitespace. After one that adds T, exactly one entry equals T that way.
I3. A chip edit leaves every frontmatter key other than `tags:` with the same value, and leaves the body (what core's `parse` returns as `body`) byte-identical.
I4. Removing the last tag from a note whose body's first line is `---` leaves a file whose body, as core's `parse` reads it, is the body from before the edit.
I5. A chip edit on a note whose frontmatter block cannot be read, or whose `tags:` is present and not a list, sends no `PUT` (standalone) or leaves the editor buffer unchanged (content mode). The chips return to the tags shown before the edit, and "タグの更新に失敗しました" is shown.
I6. `saveFileTags(file, tags)` called with two arguments on a `.md` note removes no frontmatter tag.
I7. A chip edit on a non-`.md` file sends the full chip list to `PUT /api/files/{id}/tags`, as before.
I8. After a bulk tag in which the responses list N > 0 refused files, one toast reports N and the selection is exactly those N files. With no refused file, no toast is shown and the selection is cleared.

## Checked, no action

- **Server-side add/remove endpoint.** A `PATCH /api/files/{id}/tags` taking `{add,
  remove}` would move the merge under the backend's write lock. Not taken: content mode
  edits an unsaved editor buffer and must do the merge in the browser anyway, and
  `.claude/rules/design-decisions.md` sends `.md` tag saves through `PUT` content. One
  client-side merge serves both modes.
- **Projecting frontmatter tags during the core scan.** This would close the "never
  projected" gap at its source, so chips would show the file's tags. Not needed for the
  data-loss fix: with add/remove, a stale `File.tags` only shows stale chips and never
  deletes anything. The chips still lag on such notes until the Knowledge scanner runs or
  the note is saved; the known-issues row is reworded to that display-only symptom
  instead of being removed.
- **Adding past the tenth tag.** When the frontmatter already holds ten or more valid
  tags, an appended tag lands after the tenth and is not projected, so its chip disappears
  after the save. The chip field already stops at ten chips, so this needs a note with
  more than ten valid tags of which the user removed some first. Rare and not
  destructive; left as is.
- **Showing why a bulk file was refused.** `errors[].error` is the backend detail string
  (unreadable frontmatter, `tags` not a list, not UTF-8, too large). The toast gives only
  the count. The refused files stay selected, and opening one and editing its chips shows
  the inline failure.
- **CRLF notes in content mode.** The Knowledge editor's textarea normalises to LF, so a
  buffer never opens with a CR delimiter. The check is still applied there, at no cost.
- **Keeping the empty block always** (what the backend's `_write_md_tags` does). Not
  copied: it would leave `---` / `---` at the top of every note whose last tag is removed.
  Keeping it only when the body opens with `---` is enough for I4.
- **Second frontmatter parser in knowledge** (`addons/knowledge/app/services/frontmatter.py`):
  not touched. It reads what this writes, and an empty block parses as no metadata there
  too.
