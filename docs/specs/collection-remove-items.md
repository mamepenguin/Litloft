# Remove files from a collection where they are shown

SPEC-ID: SPEC-CORE-219
SPEC-ID: SPEC-CORE-220

Approval: sha256:15d2f1ea443be238bab4da68ee4a0c4161429ddfcd24cfb6ee0d28e0cdce1049 Yuichi Senga 2026-12-25

## Summary

A file can be taken out of a collection only with a bin icon in the collection page's left
pane, which is not shown when the pane is closed and looks like deleting the file. This
change adds **Remove from collection** to the file menu of the collection page's cards and
rows, and gives the pane's button an icon and wording that mean the same (SPEC-CORE-219). It
also gives the collection page a selection mode with a selection bar, so that several files
are removed at once (SPEC-CORE-220). It is for anyone who tidies a collection.

"Remove" in this spec always means: the file leaves this collection. The file, its other
collections, tags and history are untouched.

## Required items

### 1. Normal flow

#### One file (SPEC-CORE-219)

1. On `/drive/{drive}/collections/{id}` with no file open, the viewer opens the file menu of
   a card (right-click, long press) or a list row (right-click, the row's `⋮`).
2. The menu has a **Remove from collection** row directly above **Move to Trash**, the slot
   where **Remove from Continue** and **Remove from history** are drawn on other surfaces.
3. Choosing it closes the menu and removes the file at once, without a confirmation, exactly
   as the pane's button does today: the item disappears from the grid or list, the pane and
   the count, and the request is sent. The menu row and the pane's button both send the
   file's id to the new endpoint (§4) instead of its item id. The page does not redraw from
   the answer: it has already dropped the file.
4. The pane's remove button keeps its place, size and behaviour. Its icon becomes the
   menu row's icon (`ListMinus`) in place of the bin, and it no longer turns red on hover.

#### Several files (SPEC-CORE-220)

1. The viewer enters selection mode in one of two ways:
   - **Selection mode** in the page's `…` menu, drawn first in the menu and marked active
     while the mode is on. It is not drawn when the collection has no items.
   - `Cmd/Ctrl`+click on a card or a row, which also selects that file.
2. In selection mode a click toggles a file, `Shift`+click selects the range in the
   collection's order, and the file menu is not offered. This is the folder page's behaviour.
3. With at least one file selected, the selection bar is shown. On this page it holds, in
   this order: **Remove** (accessible name "Remove from collection"), **Tag**,
   **Collection** (add to a collection), **Move**, **Move to Trash**. Below `sm`, Remove, Tag
   and Move stay on the bar and the other two are in its `…` menu.
4. **Remove** opens a confirmation that states how many files leave the collection and that
   the files themselves are not deleted.
5. Confirming sends one request with the selected file ids. On success the dialog closes,
   the page shows the collection the server returned, and selection mode ends.
6. **Tag**, **Move** and **Move to Trash** do what they do in a folder and, when they
   complete, end selection mode; the page then reads the collection again without showing its
   loading spinner. **Collection** opens the picker and, as in a folder, keeps the mode and
   the selection. The move dialog starts at the drive's root. A trashed or moved file stays
   in the collection.
7. These four act only on the selected files that are neither Missing nor trashed. When the
   selection also holds such files, one toast says how many were left out when the run ends,
   however it ends, and they leave the selection then, except for Collection, which keeps the
   selection. The Move to Trash dialog's counts are of the files that will be sent. When the
   selection holds nothing else, the four are disabled. **Remove** acts on all of them.
8. Tag, Move and Collection send at most 100 ids per request and as many requests as the
   selection needs, one after another. Move to Trash already does.
9. While the tag field is open on this page, the bar's row holds only the field with its
   Apply and × buttons; closing it brings the actions back.

### 2. Failure cases

- **A single removal fails.** A toast, and the item is back in its old place, whether or not
  the re-read that follows succeeds. The open file stays mounted and keeps playing.
- **A bulk removal fails or gets no answer within 120 seconds** (`REQUEST_TIMEOUT_MS`). The
  dialog stays open and usable with an error line, and the page reads the collection again.
  Files still in the collection stay selected, and confirming again retries them. When the
  re-read shows that none of them is left (the answer was lost after the write), the dialog
  closes and selection mode ends.
- **The collection was deleted elsewhere.** The removal fails as above and so does the
  re-read, so the dialog keeps its error.
- **Some selected files have already left the collection** (removed on another device). They
  are ignored and the rest are removed. This is a success.
- **Tag ends with refused files, or trash ends partial or stopped.** Exactly the refused,
  failed and unconfirmed files stay selected and the bar's existing message is shown
  (`onSelectOnly` is passed). A left-out toast is separate from it. Trashed rows are not dropped from the page (`onProcessed` is not passed), because they are
  still in the collection.
- **A Tag request fails part way through several.** As in a folder: the field stays open and
  the selection is unchanged. Applying again is safe, because a tag already there is kept.
- **Some files do not move**, refused one by one (a name already taken) or not reached because
  a request failed. The dialog closes, the page is re-read, exactly those files stay selected
  and a toast gives their number. The existing subtitle toast is not shown as well.
- **Adding to a collection fails**, whichever request it is. The picker stays open with an
  error line, and choosing the collection again adds the rest, because files already in it are
  skipped. When the picker had just created the collection, pressing Create again adds to that
  one instead of creating another. This holds on every surface that opens the picker.
- **The bar's re-read fails.** The old items stay (the page's `reload`). Rename, move and
  trash from a file's own menu keep today's full load with its spinner (`load`).
- **Overlapping answers.** A file whose removal is pending or has succeeded is not drawn again
  by the answer to another removal or by a re-read that started before its own removal
  answered. An answer that arrives after the viewer went to another
  collection is not applied to that one.

### 3. States

| State | Goes to | By |
|---|---|---|
| Not selecting | none chosen | `…` → Selection mode |
| | some chosen | `Cmd/Ctrl`+click |
| Selecting, none chosen (no bar) | some chosen | choosing a file |
| | not selecting | `…` → Selection mode; any exit below |
| Selecting, some chosen (bar shown) | none chosen | unticking the last file; the last selected file leaving the collection |
| | not selecting | the bar's ×; `…` → Selection mode (drops the selection); a completed Tag, Move or Move to Trash; any exit below |
| | confirming | Remove |
| Confirming (dialog open) | some chosen, unchanged | Cancel, ×, backdrop, Escape |
| | removing | confirm |
| Removing (dialog busy) | not selecting | success |
| | confirming, with the error line | failure or timeout |
| Confirming, with the error line | not selecting | the re-read shows none of the files left |
| | as Confirming | the same controls |

Exits: opening a file on the page, going to another collection, leaving the page, and the
collection becoming empty. Each ends the mode and drops the selection.

Not allowed: dismissing the dialog or sending a second request while removing; the file menu
while selecting; a selected file that is not in the collection.

Opening the dialog again shows no earlier error. A selected file that leaves the collection
by another path is dropped from the selection. Switching between grid and list keeps the
selection.

### 4. Data read and written

- `collection_items`: rows deleted. `position` of the remaining rows is not rewritten; their
  order is unchanged.
- `collections`, `files`: read only.
- New endpoint `POST /api/drives/{drive}/collections/{id}/items/remove`, body
  `{ "file_ids": [...] }`:
  - removes those files' items in one transaction and returns the collection with its items,
    the shape `POST …/items` returns, `on_home` included;
  - ids that are not in the collection are ignored;
  - an empty list or a malformed id is `422`; there is no upper count;
  - Missing and trashed files are removed like any other;
  - broadcasts `drive.collections_changed` once per successful request, after the commit,
    whatever it removed, as SPEC-CORE-189 I6 states for its neighbours. It sends no webhook
    and no other event.
- `DELETE …/items/{item_id}` stays for API clients; the page no longer calls it.
- No browser storage. No schema change.

### 5. External services

None.

### 6. Authorization

The new endpoint uses the same two checks as its neighbours in
`backend/app/routers/collections.py`: `_validate_drive` (404 for an unknown or locked drive)
and `_get_collection_or_404` (404 for a collection of another drive).

### 7. Effect on existing features

- **`FileContextMenu` / `useFileMenuItems`** are shared with folders, Home, Trash-adjacent
  views, the Inbox, app cards and addons. The new row is drawn only when the caller passes
  the new optional handler; only the collection page does.
- **`FileGrid` / `FileList`** gain an optional prop that carries that handler.
- **`SelectionBar`** is shared with folders, search, Trash and the Inbox. The collection set
  of actions, the left-out files, the 100-id batches and the tag field that takes the row
  apply only when its new optional props are passed.
- **`CollectionPicker`** is shared too. Its batches of 100 and its error line apply
  everywhere; up to 100 files it sends the one request it sends today.
- **The queue.** The pane is the queue, so a removal changes it as SPEC-CORE-190 I4 states.
- **Sidebar.** It re-reads collections on `drive.collections_changed`, so its count follows.
- **Addons, iOS, MCP.** No slot, prop or name is removed. Nothing there calls the endpoint.

### 8. Error behavior

Single: toast with `collection.errorRemoveItem`. Bulk: the same text as the dialog's error
line. No logging is added.

### 9. User-visible behavior

| Where | en | ja |
|---|---|---|
| Menu row, pane button, bar button's accessible name, dialog title (`collection.removeItem`) | "Remove from collection" (unchanged) | 「コレクションから外す」 (was 「コレクションから削除」) |
| Bar button and dialog confirm | "Remove" | 「外す」 |
| Dialog message | "Remove {count} files from this collection? The files themselves are not deleted." | 「{count}件をこのコレクションから外しますか？ファイル自体は削除されません。」 |
| Left-out toast | "{count} missing or trashed files were left out" | 「見つからないファイルとゴミ箱のファイル {count}件は対象外にしました」 |
| Not-moved toast | "{count} files could not be moved" | 「{count}件を移動できませんでした」 |
| Picker error line | "Could not add to the collection" | 「コレクションに追加できませんでした」 |
| Error (`collection.errorRemoveItem`) | "Could not remove from the collection" | 「コレクションから外せませんでした」 |

The English texts use the singular for one file. The dialog's confirm button is not the
danger tone.

Docs in the same PR: `docs/user-guide/playlists-favorites.md` (how to remove one and
several), `docs/reference/api.md` (the endpoint).

### 10. Non-functional

- One bulk removal is one request and one event, whatever the count.
- The selection bar's buttons are not clipped by its card, measured in a real browser on the
  collection page in ja and en at 375px and 640px, with the tag field closed and open.
- The menu's fixed width may wrap the new label; it stays fully readable.

### Stack-specific questions

`docs/process/PROJECT.md` lists none beyond the above. No agreed design artifact: no new
screen or component is drawn; existing menus, bar and dialog are reused.

## Touch points

- `backend/app/routers/collections.py`
- `backend/app/schemas.py`
- `backend/tests/test_api_collections.py`, `backend/tests/test_sidebar_change_events.py`
- `frontend/src/lib/api.ts`
- `frontend/src/components/CollectionDetail.tsx`
- `frontend/src/components/CollectionItemsPane.tsx`
- `frontend/src/components/FileGrid.tsx`
- `frontend/src/components/FileList.tsx`
- `frontend/src/components/FileContextMenu.tsx`
- `frontend/src/hooks/useFileMenuItems.ts`
- `frontend/src/hooks/useSelection.ts` (used, not changed)
- `frontend/src/components/SelectionBar.tsx`
- `frontend/src/components/CollectionPicker.tsx`
- `frontend/src/messages-core/en.json`, `frontend/src/messages-core/ja.json`
- `frontend/src/components/__tests__/`, `frontend/e2e-components/`
- `docs/user-guide/playlists-favorites.md`, `docs/reference/api.md`
- Table `collection_items` (deletes); event `drive.collections_changed` (existing)
- Rules: `.claude/rules/design-decisions.md` (drive boundary, WebSocket, playlists),
  `.claude/rules/frontend-conventions.md` (i18n)

No protected path is edited.

## Invariants

I1. Removing files from a collection, one or many, deletes only `collection_items` rows of
that collection: the `files` rows, the bytes on disk and the files' items in other
collections are the same before and after.

I2. After a removal, exactly the chosen files are gone from the grid or list, the pane, the
count and a fresh `GET`, and the remaining items are in the same relative order as before. Two
overlapping removals never draw either file again.

I3. The bulk endpoint removes exactly the requested files that are in the collection, Missing
and trashed ones included, and ignores ids that are not in it. An empty list or a malformed
id answers 422 and removes nothing.

I4. The bulk endpoint answers 404 and removes nothing for a locked or unknown drive and for a
collection id of another drive.

I5. A bulk removal of any number of files is one request. Each request that answers 200
broadcasts `drive.collections_changed` exactly once, after the commit, and no other event or
webhook; one that answers 4xx broadcasts nothing.

I6. After a failed removal the page shows every file that is still in the collection. After a
failed bulk removal those files are also still selected, and the dialog is open with the error
and can be cancelled or confirmed again, unless the re-read shows none of them left, which ends
the mode. While a removal is running, a second confirm sends
nothing and the dialog stays open.

I7. A file menu or selection bar outside the collection page offers no **Remove from
collection**, and its rows and actions are the same and in the same order as before. On the
collection page the menu row is directly above **Move to Trash**.

I8. No file that is not in the collection is ever in the selection: a file that leaves the
collection leaves the selection, and opening a file, changing collection or a successful bulk
removal ends the mode with nothing selected.

I9. On the collection page the menu row, the pane's button and the bar's button draw the same
icon and have the same accessible name, and none of them is the bin.

I10. The collection page's bar offers exactly Remove, Tag, Collection, Move, Move to Trash, in
that order. At 375px and 640px, in ja and en, with the tag field closed or open, every control
it draws is fully inside its card, and an action not on the row is in its `…` menu.

I11. Tag, Collection, Move and Move to Trash from this page's bar never send the id of a
Missing or trashed file, never send more than 100 ids in one request, and reach every other
selected file unless a request fails. When files were left out, their number is shown once.

I12. After a Move from this page's bar, exactly the files that did not move are selected, and
their number is shown when it is not zero.

## Revises

SPEC-CORE-120 I1. [120] A run over N files is sent as ceil(N / 100) requests in insertion order, each with at most 100 ids, and each id is sent at most once per run; N is the selection, less the Missing and trashed files on the collection page (SPEC-CORE-220).
SPEC-CORE-205 I8. After a bulk tag whose responses list N > 0 refused files in total, and given `onSelectOnly`, exactly one toast reports N, the selection is exactly those N files, and the tag field is closed. With no refused file, or with no `onSelectOnly`, no toast about refused files is shown and the selection is cleared. When a request throws, the field stays open and the selection is unchanged. On the collection page a separate toast gives the number of Missing and trashed files left out (SPEC-CORE-220).

## Checked, no action

- **Undo after a removal.** Adding the file again puts it at the end, so the position is
  lost. The bulk path has a confirmation for that reason; the single path keeps today's
  immediate removal.
- **Rename, copy and cut in this page's bar.** They act on a folder's files, stay in each
  file's menu, and the full folder set plus Remove does not fit the bar's card.
- **`Cmd/Ctrl+C` / `X` with a selection on this page.** Not bound, as copy and cut are not in
  its bar.
- **The open file's own `…` menu on a collection page.** The pane beside it has the button.
- **`DELETE …/items/{item_id}` reused for bulk.** It would be one request and one event per
  file and could stop half way.
- **Removing by item id on this page.** SQLite can reuse an item id after a delete, so a page
  left open while another device edits the collection could remove another file. That is why
  the page sends file ids for single removals too.
- **Following `drive.collections_changed` on the open page.** It follows this tab's own
  writes only, as today.
- **Moving to the drive's root from this bar.** The move dialog treats the root as the
  current folder when no folder is given, so its button is disabled there, as in the Inbox and
  search. A file's own menu can move it to the root.
- **The folder bar's limit of 100 for Tag and Move, its tag field on a phone, and its silence
  about failed moves.** They exist today and are not changed here.
- **A greyed look for Missing and trashed cards.** Not drawn today; not part of this change.
- **Drag and drop out of a collection, and dragging cards on this page.** Not requested.
- **Smart Collections.** Their members come from a search, so there is nothing to remove.
- **Unused `playback.removeFromCollection` string.** Left as it is.
