# AI tag rejections

SPEC-ID: SPEC-ADDON-226
SPEC-ID: SPEC-ADDON-227

Approval: sha256:d72089814d5f8846c6b57250b9cac4d820ce667e24da72eaade0690ef290ccf0 Yuichi Senga 2026-12-21

## Summary

When someone dismisses an AI tag candidate, the addon forgets it: the page's per-tag
Dismiss only removes the tag from the file's candidate list, the file detail's Dismiss
only flips the row's status, and Regenerate deletes the row, so the same tag comes back.
Nothing a viewer rejected shapes any later suggestion, for that file or for similar ones.

This change records each rejection and uses it in two ways. For the file it was rejected
on, the tag is never suggested again. For other files, the k-NN channel (tags that
visually similar files carry) counts a similar file's rejection as a vote against the tag:
a tag that more neighbors rejected than carry is not recommended, and otherwise its score
is lowered. A rejection means "not for this kind of file", not "never", so there is no
drive-wide ban. The audience is the single owner of the library.

- SPEC-ADDON-226: a rejection is recorded, and the tag is never suggested again for that file.
- SPEC-ADDON-227: the k-NN channel treats a similar file's rejection as a vote against the tag.

## Required items

### 1. Normal flow

1. On the AI tags page the viewer presses Dismiss on a card. The addon removes the tag
   from the file's candidates (as today) and records the tag as rejected for that file,
   in one transaction.
2. On a file's page the viewer presses Dismiss on the AI tag candidates section. The
   addon reads the file's tags from core, sets the row's status to `dismissed` (as today)
   and records as rejected every candidate of the row that the file does not already have,
   in one transaction. The candidates are the row's `tags` entries: an unparsable or
   non-list value has none, entries that are not strings or are blank are skipped, the
   rest are recorded trimmed and lower-case (so spellings that differ only in case are one
   record) whether or not they could become a tag. The file's tags are every `file_tags`
   row of the file's id, read so that a failure raises (not through `_get_existing_tags`,
   which returns an empty list on failure).
3. Later the auto-tag worker runs for the file. It runs when someone presses Regenerate or
   uses the folder's "generate tags" (`/batch/suggested-tags`, which queues files that have
   no row), and, only when `auto_tags` is `"on_index"`, at addon start, after a metadata
   batch and after a transcription for a file that has no row. It reads the file's
   rejections and drops those tags inside each channel (k-NN, CLIP, TF-IDF) before the
   channel's cut to ten, so the next candidate takes its place, and again from the final
   list whichever channel or the LLM produced it.
4. When the worker runs for another file, the k-NN channel finds the visually similar
   files in the same drive, reads the rejections of those files, and for each tag it
   would recommend compares the neighbors that carry the tag with the neighbors that
   rejected it (see I6). Tags that lose are not recommended; the rest are scored lower.
5. Nothing else changes. A viewer who wants a rejected tag on a file adds it by hand
   (file page, bulk tagging); that always works, and while the file carries the tag its
   rejection is ignored.

### 2. Failure cases

- Per-tag Dismiss: the tag is not among the file's candidates → 200, nothing changed,
  nothing recorded. Either write fails (the removal, or the insert of the record, for
  example because the table is missing) → neither persists and the caller sees the
  existing error (the addon re-raises, so a 500), and the card shows its inline error. File
  not an active indexed file of the drive, or no row → 404 as today.
- Whole-row Dismiss: the file's tags cannot be read from core → 503; the status and the
  rejections are unchanged and the section keeps showing the candidates (the file page
  swallows the error as today). The status update or the insert of the records fails →
  neither persists, the addon re-raises (a 500) and the file page swallows it as today. No row, or a file that is not an active indexed file of the
  request drive → 404 and nothing recorded. A row already `dismissed` that still holds
  candidates the file does not carry → 200 and those are recorded: the viewer pressed
  Dismiss again, and a row dismissed before this change is not backfilled by anything
  else.
- Worker, rejections of the file cannot be read: the run writes nothing for that file and
  logs a warning. The file has no row, so the triggers of Normal flow 3 find it again; in
  `"manual"` mode nothing runs until someone presses Regenerate or "generate tags".
- Worker, every candidate of a run is rejected: no row is written, as for a run with no
  candidates today (`_process_file` returns without writing). The file is then tried again
  at each trigger of Normal flow 3, and each try can call the LLM; in `"manual"` mode the
  Regenerate on the file page polls and then shows nothing. This is today's behavior for
  an empty result; rejections make it more likely and do not change it (see the question
  about a marker row).
- k-NN, rejections of the neighbors cannot be read: the channel returns no tags for that
  run and logs a warning. It never returns tags as if there were no rejections. The run
  continues with the other channels, and the row it writes then holds no k-NN tags; it
  stays until someone presses Regenerate, as after any k-NN failure today.
- A viewer rejects a tag on file A while file B, a neighbor of A, already holds the same
  tag in its pending candidates: B's candidates are not touched (see I9).

### 3. States

A (file, tag) pair is in one of: **no rejection**, **rejected** (a row in
`rejected_tags`). The suggestion row's own status (`pending`, `dismissed`) is unchanged and
independent of this: a row can be `dismissed` and still list its candidates, as today. The only transitions: no rejection → rejected, by a per-tag Dismiss of
a candidate or a whole-row Dismiss of a row that holds it; rejected → no rejection only
when the file's intelligence data is purged. A rejection is never cleared by Approve,
Regenerate or by the file carrying the tag; while the file carries the tag in core, the
rejection is ignored in both uses, and it applies again if the tag is later removed.

### 4. Data read and written

| Store | Read | Written |
|---|---|---|
| addon `rejected_tags` (new: `file_id`, `tag`, `rejected_at`; primary key `(file_id, tag)`; `tag` is the trimmed lower-case spelling) | worker: the file's rows; k-NN: the rows of the in-drive neighbor files | per-tag Dismiss and whole-row Dismiss insert (ignoring an existing pair); `_purge_file` deletes a file's rows |
| addon `suggested_tags` | unchanged readers | per-tag Dismiss and whole-row Dismiss write as today, in the same transaction as the insert |
| addon `indexed_files` | neighbors restricted to the request drive's active files, as today | none |
| core `file_tags`, `tags` through `get_litloft_db` | whole-row Dismiss reads the file's tags; k-NN reads the neighbors' tags (as today) and uses them to decide who carries a tag | none |

Schema: one new table, created with `CREATE TABLE IF NOT EXISTS` at startup like
`suggested_tags`. No column of an existing table changes, so an earlier build still opens
the database. Rows are user decisions and cannot be regenerated.

### 5. External services

None added. The LLM is called as before; rejections are applied to its output, not sent
to it (see Checked, no action).

### 6. Authorization

No new route and no manifest change. Per-tag Dismiss and whole-row Dismiss keep the
proxy's drive check and `addon_feature auto_tags` gate and the addon's
`_get_indexed_file_or_404(file_id, drive)`. The worker and k-NN read only the file's own
rejections and the rejections of neighbors already restricted to the request drive, so the
drive boundary (`.claude/rules/design-decisions.md`) holds. Not an Internal API change.

### 7. Effect on existing features

- `routers/suggested_tag_index.py` Dismiss and `routers/files.py` whole-row Dismiss gain
  the insert; their responses are unchanged except the new 503 of whole-row Dismiss.
- `workers/auto_tags.py` reads the file's rejections and excludes them; `workers/tag_knn.py`
  reads the neighbors' rejections. CLIP and TF-IDF candidates drop the file's rejections;
  they do not use other files' rejections.
- Regenerate keeps its behavior (delete the row, re-queue) and keeps rejections. The other
  callers of the worker (`/batch/suggested-tags`, the startup sweep, the metadata batch and
  `requeue_after_whisper`) are unchanged and all go through the same filters.
- Whole-row Dismiss has no `auto_tags` mode gate today and keeps none: it records in every
  mode. Per-tag Dismiss keeps its 400 when `auto_tags` is `"false"`.
- The AI tags page index, Approve and Approve all are unchanged. Pending candidates on
  other files stay as they are.
- `_purge_file` and `purge_drive` also delete the file's rejections.

### 8. Error behavior

No new UI. The page's inline error on a failed Dismiss is unchanged; the file page still
swallows a failed Dismiss. The addon logs, at warning level with the file id or drive:
a failed rejection write, an unreadable core database on whole-row Dismiss, and an
unreadable `rejected_tags` in the worker or k-NN.

### 9. User-visible behavior

- After Dismiss, Regenerate on the same file no longer offers the dismissed tags.
- Files visually similar to ones where a tag was dismissed are less likely to be offered
  that tag, and are not offered it when more similar files rejected it than carry it.
- No new text, control, screen or setting. The existing Dismiss controls do the recording.
- The user guide and the addon page say one sentence about it (see Touch points).

### 10. Non-functional

- The worker adds one read of the file's rows (at most the ten candidates a row holds,
  accumulated over dismissals); k-NN adds one read for at most 20 neighbor ids. Both use
  the primary key.
- Rows grow only by dismissals, at most one per (file, tag).
- Privacy: nothing leaves the host.
- Threat model: the single owner, no adversary (`docs/process/PROJECT.md`). What matters is
  that a rejection silently fails to apply, or silently applies to the wrong file.

## Touch points

- `addons/intelligence/app/database.py` (new table `rejected_tags`, created at startup)
- `addons/intelligence/app/routers/suggested_tag_index.py` (per-tag Dismiss records the rejection)
- `addons/intelligence/app/routers/files.py` (whole-row Dismiss `dismiss_suggested_tags`; Regenerate is read, unchanged)
- `addons/intelligence/app/workers/auto_tags.py` (reads the file's rejections; candidate and final filters)
- `addons/intelligence/app/workers/tag_knn.py` (neighbors' rejections as votes against)
- `addons/intelligence/app/indexer.py` (`_purge_file` deletes the file's rejections) and `addons/intelligence/app/purge.py` (docstring list of purged tables)
- addon tables `rejected_tags` (new), `suggested_tags`, `indexed_files`; core tables `tags` and `file_tags` (read only)
- `addons/intelligence/frontend/SuggestedTagsSection.tsx` and the AI tags page: read only, unchanged
- `.claude/rules/design-decisions.md` (edited: one line under "LLM features" saying a rejection is a per-file user decision that only a purge of the file deletes and that k-NN counts as a vote against; the drive boundary and "never auto-applied" rules are passed through)
- `docs/addons/intelligence.md` (the auto-tags section) and `docs/user-guide/tags-and-relations.md` (one sentence on what Dismiss now does)
- the `addons/intelligence` submodule pointer in this repository

## Invariants

I1. A per-tag Dismiss either removes the candidate from the file's row and records it as rejected for that file (trimmed, lower-case), or does neither: a failure of either write leaves the candidate list and `rejected_tags` as they were; dismissing a tag that is not among the file's candidates succeeds and records nothing; and a file that is not an active indexed file of the request drive, or has no row, gets 404 and nothing recorded.
I2. A whole-row Dismiss records as rejected, for that file, exactly the row's string candidates, trimmed and lower-cased, that the file does not carry in core (case-insensitive), in the same transaction as the status change, also when the row was already `dismissed`, and in every `auto_tags` mode; a failure of either write leaves the status and `rejected_tags` as they were; it answers 503 and changes neither when the file's core tags cannot be read, and 404 and records nothing for a file that is not an active indexed file of the request drive or has no row.
I3. A tag rejected for a file (compared trimmed and case-insensitively) is never written into that file's suggestions by the worker, whichever of k-NN, CLIP, TF-IDF or the LLM produced it, including after Regenerate; it is dropped inside each channel before that channel's cut, so a rejection leaves room for the next candidate; and apart from the k-NN votes of I6, only the file's own rejections shape its suggestions.
I4. When a file's rejections cannot be read, the worker writes no suggestions for the file.
I5. Approve, Regenerate and a file carrying the tag delete no rejection; a file's rejections are deleted when its intelligence data is purged (`_purge_file`, `purge_drive`), and a purge completes whether or not `rejected_tags` exists.
I6. Let a tag entry be a spelling in the neighbors' tag lists as `_load_tags_for_files` returns them (as today, tag rows labelled for another drive are not in them), its carriers the neighbors whose list holds that exact spelling, and its rejecters the neighbors with a rejection for its trimmed lower-case form whose list holds no spelling of that form. An entry with at least `min_support` carriers is not recommended when its rejecters outnumber its carriers (a tie keeps it); otherwise, when it has at least one rejecter, its score is the sum of its carriers' similarities minus the sum of its rejecters' similarities and it is not recommended unless that is above zero; the remaining entries are ranked by score before the cut to `top_tags`; and when the neighbors' rejections cannot be read the k-NN channel contributes no tags to that run, while the run's other channels still do.
I7. Only rejections of the k nearest active files of the request drive count as rejecters in I6 (not those of another drive, of an inactive file, of the file itself, or of a file that is not a neighbor), and a neighbor whose list holds any spelling of the tag never counts as a rejecter of it, even when it has a rejection for it.
I8. When no neighbor has a rejection (and the file has none), k-NN returns the same tags, scores and order as it does without this change, and when no neighbor carries a tag it returns early without reading `rejected_tags`.
I9. A rejection changes no `suggested_tags` row other than its own file's, no file tag, and no frontmatter; it affects only suggestions generated after it for other files.
I10. Startup creates `rejected_tags` when it is absent and leaves every other table's columns and rows unchanged; running it twice changes nothing.

I1 to I5 and I10 belong to SPEC-ADDON-226, I6 to I8 to SPEC-ADDON-227, and I9 to both.

## Revises

SPEC-ADDON-219 I12. Dismiss removes only the given tag (case-insensitive) from the file's candidates and records that tag as rejected for the file, inside one write transaction, keeps its other candidates and the row's status unless none remain, answers success without change or record when the tag is already absent, answers 404 and records nothing for a file that is not an active indexed file of the request drive or has no row, and changes nothing in core.

SPEC-ADDON-218 I14. After the merge helper moves to a shared module, the file detail's Approve and Accept all save the same tags, with the same single retry on `ConflictError`, as before, and its Dismiss sets the row's status as before and also records the row's rejections as this spec's I2 states.

## Checked, no action

- A drive-wide ban on a rejected tag: rejected by the human. A tag wrong for one photo is right for another, so rejections act on the file and on its visual neighbors only.
- Existing dismissals are not backfilled. A whole-row Dismiss before this change left the row's candidates in `suggested_tags` with status `dismissed`, and per-tag dismissals before it left no trace. A dismissal could mean "wrong" or "not now", and turning old ones into votes would add a startup write that reads core. The question went to the human; the recommendation is no backfill.
- Rejections in the LLM prompt: the prompt is not changed. The final filter drops a rejected tag the LLM returns; the list may then be shorter than ten. Adding a "do not use" line would need a prompt change and its eval, for little gain over the filter.
- Other files' rejections applied to CLIP zero-shot or TF-IDF: not done. Those channels do not read other files' tags, and the k-NN channel is where "files like this" is defined.
- Rejections applied to the LLM's own output for neighbors: not done; the LLM output is an independent signal, and the rejections shape what it is offered through k-NN only.
- What the file page shows for a row that is `dismissed` but still lists its candidates (after a reload, or when Accept still works): not changed here. The rejections are recorded either way.
- A file moved to another drive keeps its rejections: they are the file's own data, only that file's own suggestions use them there, and votes come only from in-drive neighbors (I7), so nothing crosses the boundary that was not the owner's.
- Writing an empty row when every candidate was rejected, so that the sweeps skip the file: not done; an empty result writes no row today, and a row written to stop retries would be a new state for the page's readers.
- A marker row when every candidate of a run is rejected, so that the triggers skip the file: not done (it is a question for the human). An empty result writes no row today and the same retries happen for it.
- Per-tag Dismiss skipping a tag the file already carries: not done; it needs a core read and a 503 case. A stale page can therefore record a rejection for a tag approved a moment earlier; it is ignored while the file carries the tag and applies if the tag is later removed.
- A screen to list or undo rejections: not built. A hand-added tag overrides a rejection, and Regenerate cannot bring a rejected tag back, which is what the owner asked for.
- A per-tag Dismiss on the file page: the file page keeps its whole-row Dismiss only; this change adds no control.
- Approving a rejected tag from the AI tags page: unreachable, because Dismiss removes it from the candidates and I3 keeps it from coming back. An Approve through other paths (the file page, bulk tagging) is not blocked by a rejection.
- A tag rejected on a file and later hand-added, then removed: the rejection applies again. Accepted; no write happens when a file's tags change.
- Mixed-case spellings in the k-NN vote ("Foo" on some neighbors, "foo" on others) stay separate entries as today; only the rejection side is case-insensitive. Measuring or merging them is a different change.
- Scores that `clip-frame-int8` I3 and I10 fix (a neighbor's similarity from `vector16`, the rows and distances the KNN returns): unchanged. I6 changes only the tag-level aggregate that `recommend_tags_by_similarity` computes from those similarities, and does it the same way in either frame-move state.
- The `suggested_tags` row's own status or format: unchanged.
- Internal API: none; no new route, so `.claude/rules/internal-api-policy.md` is not engaged.
- ja and en messages: no new text.
