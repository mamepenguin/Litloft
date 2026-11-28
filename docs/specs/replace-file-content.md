# Replace a file's content in place, keeping its id

SPEC-ID: SPEC-CORE-199
SPEC-ID: SPEC-ADDON-195
SPEC-ID: SPEC-ADDON-196

Approval: sha256:9521866442ba22316f8aba5b86ede4935c61f5f959af3142b6811a9d8d4461a9 Yuichi Senga 2026-11-28

## Summary

An in-process addon that converts a `.loft` into the media file it points at needs to swap
the `.loft` on disk for that media file without losing what Litloft keeps against the
file's id: watch history, tags, comments, collections, favourites and likes, the chapters,
the thumbnail, and every index other addons built for it. Core has no function for this.
Rename changes only the name, upload makes a new row unless the path is the same, and the
rules forbid an addon to write `files` itself (`docs/ADDON-DEVELOPMENT.md`, Rules). And
Media Import would keep treating the converted file as a `.loft`: a refresh or the
startup caption retry would overwrite its duration and chapters, replace its thumbnail
and write a `.vtt` beside it.

- **SPEC-CORE-199**: a core service function for in-process addons,
  `app.services.fileops.replace_file_content(db, file_id, expected_file_path, source,
  new_filename)`. It puts
  the bytes of `source` at `new_filename` in the file's folder, keeps the row and its id,
  updates the row to describe the new content, removes the old file, and tells listeners.
  It serializes with every scan. There is no HTTP endpoint.
- **SPEC-ADDON-195**: Media Import refreshes, fetches and retries captions only for a file
  that is still a `.loft`. Its subscription rows and `loft_metadata` keep pointing at the
  converted file, and the subscription item list and the activity feed show its title
  without the extension.
- **SPEC-ADDON-196**: when Intelligence sees a file's mime change from the `.loft` mime to
  another, it reopens each stage the `.loft` closed without storing anything, so the media
  file gets what a native video gets there, and keeps every stage that has content.

It is for the single owner of a personal Litloft. This spec, its tests, fixtures and docs
name no site beyond YouTube, Vimeo and SoundCloud, and describe the converting addon only
as "an in-process addon that converts a `.loft` into the media file it points at".

## Terms

- **Old file**: the file at the row's `file_path` when the call starts.
- **Final path**: `<folder_path>/<new_filename>`, in the row's drive. **Same-name
  replace**: the final path equals the row's `file_path` (after NFC normalisation).
  **Renaming replace**: it does not.
- **Temporary file**: `.<new_filename>.litloft-replace-tmp-<file_id>` in the final path's
  directory.
- **Backup**: in a same-name replace, the old file renamed to
  `.<old filename>.litloft-replace-backup-<file_id>` in the same directory, so that it
  still exists while the new content takes its path.

  The scanner skips both: `filetype.is_hidden(path, drive_root)` is true when any part of
  the drive-relative path starts with `.`, and both `_scan_and_register` (the walk) and
  `register_single_file` skip such a path. Neither name keeps the final extension; ffprobe
  identifies the container from its bytes, and the type comes from `classify(new_filename)`.
- **Publish window**: from the moment the new content takes the final path until the
  commit of the row and the removal of the old file or the backup.
- **Scan write lock**: one `threading.Lock` for the backend process (not one per drive). A
  scan of any drive (`_scan_and_register`) holds it from before it reads the drive's rows
  until its commit or its rollback; a replace holds it for its publish window. It is process-wide rather than per drive because SQLite has one writer for the
  whole database: a scan holds the write lock from its first write statement (for example
  `_write_modified_at_only`) until its single commit at the end, so a replace on drive A
  committing during drive B's scan would wait out the connection's timeout and fail.
- **Replace errors**: three exception classes defined in and exported from
  `app.services.fileops`, raised instead of `HTTPException`:
  - `ReplaceError(Exception)`: the base, and the class raised for everything not below.
    It carries `code: str` and `detail: str`. Its codes: `invalid_name`,
    `subtitle_extension_reserved`, `markdown_not_supported`, `source_not_file`,
    `ambiguous_path`, `outside_drive`, `drive_unknown`, `drive_unavailable`,
    `sidecar_owner_change`, `backup_exists`, `copy_failed`, `copy_refused`,
    `write_failed`, `commit_failed`, `reversal_failed`.
  - `ReplaceTargetChanged(ReplaceError)`: the row is not an active file at the path the
    caller expects (absent, trashed, missing, renamed or moved, or its old file is no
    longer on disk). `code` `"target_changed"`.
  - `ReplaceNameTaken(ReplaceError)`: a name collision only: the final name, or a name a
    carried sidecar would take, is held (on disk or by an active row). `code` is
    `"name_taken"` or the carry plan's `subtitle_name_taken`, and it carries
    `names: list[str]` (the plan's drive-relative names, empty otherwise). An ownership
    change is never `ReplaceNameTaken` (it is `sidecar_owner_change`).

  A caller that treats them differently catches the two subclasses before the base.
- **Still a `.loft`**: the row's `mime_type` is `application/vnd.litloft.loft+json`
  (`LOFT_MIME_TYPE`, `_LOFT_MIME` in Media Import).

## Required items

### 1. Normal flow

**SPEC-CORE-199.** An in-process addon calls, from a worker thread that is not the event
loop, with that thread's own SQLAlchemy session (the call blocks on the copy, the probes,
the scan write lock and the event hooks):

```python
from app.services.fileops import (
    ReplaceError, ReplaceNameTaken, ReplaceTargetChanged, replace_file_content,
)

file = replace_file_content(
    db, file_id, expected_file_path, source, new_filename, sidecar_errors=errors
)
```

`expected_file_path` is the row's drive-relative `file_path` as the caller last saw it.
`source` is a finished regular file the backend can read, anywhere on the host: normally a
file in the addon's working directory under `data/` on local disk, while the drive may be
on another filesystem (NFS). `sidecar_errors` is optional and has rename's meaning.

`db` must carry no work of the caller's: the function's first statement is
`db.rollback()`, so any pending, flushed or uncommitted change in the caller's session is
discarded (pending and flushed writes cannot be told apart reliably from outside, so the
function does not try to detect them). It then commits on `db` itself and rolls `db` back
on any failure, leaving it usable.

One call per file id at a time: right after the rollback, and before step 2's copy, the
call takes a per-file-id lock (a process-wide `dict` of `threading.Lock`s keyed by
`file_id`, guarded by its own lock) and holds it until it returns or raises. A second call
for the same id waits for the first to end. Because of this the temporary name, fixed per
id, is never in use by a live call, and the leftover removal of step 2 only ever removes a
crashed call's file. Calls for different ids do not wait on each other except for the
scan write lock. The caller has already
checked that the viewer may change this file; the function trusts it, as the other
`fileops` functions do. The first caller passes the `.loft`'s stem plus `.mp4` as
`new_filename`: a renaming replace with an unchanged stem from a `.loft` to a video, both
of which serve subtitles, so no sidecar moves or changes owner. That is the normal path.

1. **Checks, before anything is written** (read-only):
   1. The row exists, is active (`deleted_at` and `missing_since` NULL) and its
      `file_path` equals `expected_file_path` (both NFC). Otherwise
      `ReplaceTargetChanged`.
   2. The row's drive is configured (`config.get_drive_names()`), otherwise `ReplaceError`
      `drive_unknown`; its root exists and can be listed, otherwise `ReplaceError`
      `drive_unavailable` (an unmounted network drive). This comes before every check
      that looks at a file, so an absent drive is never reported as `ReplaceTargetChanged`.
   3. `new_filename` passes `validate_filename` (otherwise `ReplaceError` `invalid_name`
      with the validator's message). A subtitle name is refused with `ReplaceError`
      `subtitle_extension_reserved`, as rename refuses it. A Markdown file on either side
      (the old row is Markdown by `_is_markdown_file`, or `new_filename` ends in `.md` in
      any case or classifies as `text/markdown`) is refused with `ReplaceError`
      `markdown_not_supported`.
   4. `source` is an existing regular file. Otherwise `ReplaceError` `source_not_file`.
   5. The old file exists on disk. Otherwise `ReplaceTargetChanged`. An ambiguous name on
      disk (`AmbiguousPath`, which `existing_or_409`/`new_or_409` turn into 409 today) is
      `ReplaceError` `ambiguous_path`.
   6. For a renaming replace: the final path resolves inside the drive
      (`validate_within_drive`; outside is `ReplaceError` `outside_drive`), no file holds
      the name on disk in either spelling (`name_taken`), and no **active** row of the
      drive holds the final path; either is `ReplaceNameTaken` `name_taken`. A same-name
      replace skips the `name_taken` check, which its own old file would fail.
   7. Sidecars. A new helper in `fileops.py`, `_replace_owner_changes(db, file,
      new_filename, new_file_type, new_mime_type) -> list[str]`, evaluates the folder's
      sidecar ownership before and after the replace, reading only, with `subtitle.py`'s
      `FolderSidecars.load` (the folder's sidecar files and serving stems, through
      `serving_stems`), `owner_stem`, `stem_of` and the rule of `serves_subtitles` (video
      or the `.loft` mime) applied to the new type:
      - before: the stems of the folder's serving rows as they are, the old row under its
        old name and type;
      - after: the same rows with this row under `new_filename` and the new type (dropped
        from the stems when the new type does not serve subtitles); a sidecar of this row
        that the stem change carries is judged under its carried name.

      It returns the drive-relative name of every sidecar whose owner stem differs between
      the two (this row's own carried sidecars count as unchanged when they stay with this
      row). Any name returned refuses the call with `ReplaceError` `sidecar_owner_change`
      (not retryable), for example an audio result beside the row's `Title.vtt`, or a new
      stem that would take a sidecar from another row or from no owner. This rule is
      checked before the carry plan. Then, when the stem changes, the row's own sidecars
      are planned as rename plans them (`_sidecar_carry_plan`); a `subtitle_name_taken`
      refusal of the plan is `ReplaceNameTaken`, and a `subtitle_owner_change` refusal,
      which the rule above makes unreachable, is mapped to `sidecar_owner_change` too. A
      same stem with a subtitle-serving new type plans nothing. `subtitle.py` is not
      changed.
2. **Copy.** The bytes of `source` are streamed into a temporary file in the final path's
   directory, so it is on the destination's filesystem whatever `source`'s is (contents
   only: the new file's modification time is the time of the copy). The temporary file is
   given the old file's permission bits and is `fsync`ed. Before the copy, a leftover file
   at the temporary name (from a crashed earlier call for the same id) is removed.
   `os.replace` later moves the temporary file onto the final path within that one
   filesystem, which is atomic there.

   Every file operation of the publish goes through `app/services/atomic_write.py`, which
   gains the public functions the replace needs (no other module of `backend/app` gains an
   `os.replace` call, so the publish inventory of `backend/tests/test_atomic_write.py`
   passes unchanged, with no new exception entry):
   - `stage_copy(source, temporary, mode_from)`: copies `source` into the caller-named
     `temporary` (here `.<new_filename>.litloft-replace-tmp-<file_id>`, beside the
     destination), gives it `mode_from`'s permission bits (the old file's), `fsync`s it,
     and removes it when anything fails;
   - `publish_staged(temporary, destination)`: `os.replace(temporary, destination)`;
   - `set_aside(path, backup)` and `put_back(backup, path)`: the same-name replace's
     backup rename (refusing when `backup` exists) and its reversal (`os.replace`).

   The four existing functions (`replacing_file`, `generating_file`,
   `replace_file_contents`, `write_generated_file`) and `_atomic` keep their signatures
   and behaviour. A failure here removes the temporary file and raises
   `ReplaceError` `copy_refused` (not retryable) for an `OSError` whose errno is
   `ENAMETOOLONG`, `EACCES`, `EPERM`, `EROFS`, `ENOSPC` or `EDQUOT`, `source_not_file`
   when `source` vanished, and `copy_failed` (retryable) for any other I/O error. Nothing
   is written to the database before this step ends.
3. **Describe the new content**, from the temporary file, before the publish window:
   - `file_type`, `mime_type`: `classify(new_filename)`, then
     `refine_classification_with_probe` on the temporary file.
   - `file_size` (stat) and `file_hash` (`compute_file_hash`).
   - `duration`: when the new type is probeable media (`is_probeable_media`), the probed
     duration if it is a finite positive number, otherwise the row's current value; when
     it is not probeable media, NULL.
   - For an image: `image_width`/`image_height` (`read_image_dimensions`) and the EXIF
     (`extract_exif`). For anything else, both dimensions NULL and no EXIF.
   - Chapters: for probeable media, always the chapters probed from the new content
     (`get_media_chapters`, then `normalise_chapters`). Whether they are written is
     decided in step 4.5 only.
4. **Publish window**, holding the scan write lock (waiting for it while any scan runs):
   1. The row is read again from the database (not from the session's identity map). If
      it is no longer active, or its `file_path` is no longer `expected_file_path`, the
      call raises `ReplaceTargetChanged`.
   2. The drive root is checked again (`drive_unavailable`). For a renaming replace,
      `name_taken` on the final path is checked again (`ReplaceNameTaken`). For both, the
      old file must still exist (`ReplaceTargetChanged`). `_replace_owner_changes` and the
      carry plan run again with the type step 3 refined (an `.mp4` that probes as
      audio-only serves no subtitles) and the folder's sidecars as they are now
      (`sidecar_owner_change`, `ReplaceNameTaken`).
   3. For a renaming replace, `resolve_db_path_conflict(db, final_rel, drive)` frees the
      path (purges a trashed ghost, retires a missing row's path); an active row there is
      `ReplaceNameTaken`.
      A database error in 4.1 or 4.3 (before any rename) rolls the session back, removes
      the temporary file, releases the lock and raises `ReplaceError` `commit_failed`
      (retryable); the old file and the row are untouched.
   4. A same-name replace first checks the backup name: when a file already holds it (a
      crashed earlier call's backup), the call logs one WARNING line naming the file id and
      the backup's drive-relative path and raises `ReplaceError` `backup_exists` (not
      retryable) before any rename; the owner resolves the leftover by hand. Otherwise it
      renames the old file to the backup. Then the temporary file is `os.replace`d onto
      the final path.
   5. In one transaction, the row gets: `filename`, `file_path`, `title`
      (`_filename_to_title(new_filename)`, only when the filename changed), `file_size`,
      `file_hash`, `file_type`, `mime_type`, `duration`, `image_width`, `image_height`,
      `modified_at` (`read_modified_at` of the final path) and `chapters_probed_at` (the
      current time); `updated_at` moves with it (its ORM `onupdate`), as intended for a
      content change. A `thumbnail_path` whose file does not exist under the thumbnail
      directory is set to NULL. The EXIF row is replaced (deleted, and added when there is
      one). Whether the row has any `file_chapters` row is read again here: the chapters
      of step 3 are written with source `extracted` only when it has none at this moment.
      Then it commits.
   6. After the commit: a renaming replace deletes the old file; a same-name replace
      deletes the backup. The lock is released.

   Every exit from the publish window, whatever is raised (`ReplaceTargetChanged`,
   `ReplaceNameTaken`, any `ReplaceError` or an unexpected exception), rolls `db` back,
   removes the temporary file if it still exists, reverses the renames as section 2
   states, and releases the scan write lock, in a `finally`.
5. **After the publish window** (best effort, nothing here undoes the replace):
   1. The ghost's picture from `resolve_db_path_conflict` is removed
      (`remove_thumbnail_quietly`), and, when the old file was a HEIC picture, its
      conversion cache entry (`cleanup_heic_cache` on the old path).
   2. The planned sidecars are carried (`_carry_sidecars`); failures go to
      `sidecar_errors`.
   3. Thumbnail: a `thumbnail_path` whose file exists is kept as it is, whatever the new
      type (a `.loft`'s downloaded picture is usually better than a generated frame). When
      step 4.5 left it NULL (it was NULL or dangling) and the new type has a generator
      (`get_thumbnail_generator`), one is written into the id's slot
      (`thumbnail_slot_rel(file_id)`, `write_thumbnail_atomically`) and the row is pointed
      at it in a commit of its own (`_rename_thumbnail_owner`); when generation fails or
      there is no generator, it stays NULL. No dangling pointer is left.
   4. Events, from the calling thread, through `event_hooks.emit_sync` with
      `drives=[file.drive]`: `files.moved` `{"file_ids": [file_id]}` for a renaming
      replace, then `files.updated` `{"file_ids": [file_id]}` in every case. `emit_sync`
      is the thread variant the scanner and Media Import use: it posts to addon listeners
      synchronously from this thread and reaches browsers through
      `ws.broadcast_from_thread`, which schedules the broadcast on the event loop with
      `call_soon_threadsafe` (the WebSocket bridge rule of `design-decisions.md`).
      `emit_from_thread` is not used, because two calls would schedule two independent
      tasks whose order is not guaranteed. Core turns the events into the browser events
      `drive.structure_changed` and `drive.file_updated` (`_WS_EVENT_FOR`).
   5. The refreshed row is returned.

`source` belongs to the caller: the function reads it and never moves, changes or deletes
it, on success or failure.

**SPEC-CORE-199, the scan side.** `_scan_and_register(db, drive)` checks that the drive
root exists first; when it does not, it returns its zero result as today without taking
the scan write lock. Otherwise it takes the lock before it reads the drive's rows and
releases it only after its own `db.commit()` has returned, or, when anything raises,
after it has called `db.rollback()` (before re-raising, so `scan_drive`'s own rollback
finds nothing to undo). The lock is therefore never released while the scan's session
still holds SQLite's write lock. Nothing else in the scan changes.

**SPEC-ADDON-195.**

1. `POST /link/{file_id}/refresh` (`refresh_loft`): after the existing drive and
   active-file check, a file that is not still a `.loft` answers 404 `File not found`, as
   `POST /link/{file_id}/stt` does, and nothing is queued. A page opened while the file
   was still a `.loft` keeps offering Refresh until it is reloaded; its click gets this
   404 and shows the existing `refreshFailed` toast (both `LoftRefreshMenuItem` and
   `LoftMetadataPanel` already do so on any failure).
2. `LoftManager._fetch_and_update(item)`:
   1. Before the metadata lookup (`_fetch_metadata_sync`), it reads the row; when the row
      is absent or not still a `.loft`, it logs one INFO line `loft fetch skipped, not a
      .loft (file <id>)` and returns: no network call and no write.
   2. After the lookup, on the row it loads to write, it checks again; when the row is
      not still a `.loft`, it logs the same line and returns before writing the duration,
      the chapters, the thumbnail, `loft_metadata`, the captions or the STT audio, and
      emits nothing.
3. The startup caption retry (`_retry_failed_captions`) selects only rows still a `.loft`
   (`f.mime_type = :mime` added to its query).
4. `_title_from_filename` returns the filename without its last extension: everything
   before the last `.`, so a converted `Title.mp4` is listed as `Title`. A name with no
   `.` is returned whole. A name that is only an extension (a leading `.` and no other,
   such as `.loft`) gives the empty string, as `.loft` does today (it is not
   `PurePosixPath(".loft").stem`, which is `.loft`). For every name ending in `.loft` the
   result is the same as today.
5. The activity feed (`ActivityFeed.tsx`) shows an entry's filename with the same rule
   (`trimLoftExt` becomes a last-extension trim), so a converted `Title.mp4` reads
   `Title`; a `.loft` entry reads as today.
6. Unchanged: the `loft_metadata` row of a converted file stays (provider, item id, URL,
   description, channel). `lookup_dedup` matches an active file in the same folder by
   `(provider, provider_item_id)` whatever its mime, so a subscription that sees the item
   again reuses the converted file and creates no new `.loft`. The watch lanes, the
   activity feed, the channel videos and the subscription item list keep listing it.

**SPEC-ADDON-196.** Intelligence, in `IndexManager.handle_files_moved` (which the
`files-moved` webhook and the reconcile drift repair both call):

1. For each file it syncs, it compares the indexed row's stored `mime_type` (before it
   overwrites it) with core's. Only when the stored mime is the `.loft` mime and core's is
   not does it go on; any other change (`video/mp4` to `audio/mp4`, or none) reopens
   nothing.
2. In the same transaction as the sync, it sets to false each stage closed without stored
   content, judged per stage on the file's own rows:
   - `whisper_indexed`, when the file has no `transcript_chunks` row and
     `transcript_corrected` is false;
   - `frame_scan_indexed`, when it has no `video_frame_scans` row;
   - `frame_ocr_read` and `frame_ocr_indexed` together, when it has no
     `video_frame_texts` row and `picture_text_corrected` is false;
   - `clip_indexed`, when it has no `embeddings` row with `embedding_type` `clip` (its
     only CLIP rows, if any, are `clip_thumbnail`).

   A stage already false stays false. A stage that has content keeps its flag, its rows
   and its vectors. The reopen changes no other flag or column (`loft_source`,
   `loft_fetch_failures`, `loft_candidates_done`, the other flags). What the sync already
   does is unchanged: a filename change marks the idf terms stale
   (`mark_idf_terms_stale`: `idf_terms_indexed` false, `idf_terms_gen` + 1, SPEC-ADDON-021
   I2), and after the transaction `reset_falsely_completed_clip_thumbnail` runs and
   enqueues a CLIP task for each file it reopens.
3. It reopens nothing for a file whose drive's `index` policy is off (the sync itself
   skips that drive today); the drift repair reopens it once the policy is on.
4. A `.loft` task that was running at the sync cannot close a reopened stage. Every
   transaction in which `index_loft_media` (`workers/loft_media.py`: `_write`, and so
   `_count_failure` and the `loft_source` writes; `_write_candidates`; the stores of the
   scan, the frame read and the small pictures' rows) or the whisper task's `.loft` branch
   (`workers/whisper.py`: the adjacent-VTT index `_index_loft_vtt`, the STT temp
   transcription's store and `_mark_whisper_indexed` for it,
   `_mark_loft_stt_temp_consumed`) writes `indexed_files` flags or loft columns first
   checks, in that transaction, that the row's stored `mime_type` is still the `.loft`
   mime (for example `UPDATE … WHERE file_id = :id AND mime_type = :loft`). When it is
   not, the transaction writes nothing (rows of that store included), the task logs one
   INFO line `loft task skipped, no longer a .loft (file <id>)` and ends; no counted
   failure, no flag, no loft column.
5. The reopened stages are queued by the existing resume path for a native video
   (`_resume_incomplete` on its next sweep, under each stage's mode). The reopen queues
   nothing itself; the sync's existing direct CLIP enqueue (step 2) is unchanged.

### 2. Failure cases

**SPEC-CORE-199**

- **A check of step 1 fails**: the exception of section 1. Nothing on disk or in the
  database changes, and no temporary file exists.
- **The copy fails**: the temporary file is removed; `ReplaceError` `copy_refused` (not
  retryable: name too long, permission, read-only filesystem, no space or quota),
  `source_not_file` (the source vanished) or `copy_failed` (retryable: any other I/O
  error). Old file and row unchanged.
- **Another call for the same file id is running**: this call waits for it (the
  per-file-id lock) and then runs its own checks, which normally end in
  `ReplaceTargetChanged` because the first call changed the path.
- **The backup name is already taken** (same-name replace, step 4.4): WARNING with the
  file id and the backup's drive-relative path; `ReplaceError` `backup_exists`, not
  retryable; nothing renamed, the temporary file removed.
- **Anything unexpected is raised inside the publish window**: the `finally` of step 4
  rolls `db` back, removes the temporary file, reverses any rename (section 2's rules,
  `reversal_failed` when that fails) and releases the scan write lock; the exception
  propagates.
- **A probe fails or times out** (step 3): not an error. Type and mime stay as `classify`
  gives them, the duration keeps the row's value, no chapters are written.
- **The row changed during the copy** (trashed, missing, renamed or moved by someone else)
  or **the old file vanished**: `ReplaceTargetChanged`. **The final name was taken** or
  **an active row took the final path**: `ReplaceNameTaken`. The temporary file is
  removed and nothing else changes.
- **The drive is not configured or its root is absent or unreadable** (step 1.2 or 4.2):
  `ReplaceError` `drive_unknown` (not retryable) or `drive_unavailable` (retryable);
  nothing changes, the temporary file (if made) is removed.
- **A database error in the publish window before any rename** (the re-read of 4.1,
  `resolve_db_path_conflict` in 4.3): the session is rolled back, the temporary file
  removed, the lock released; `ReplaceError` `commit_failed`, retryable. Old file and row
  untouched; a ghost purged or a missing row retired in the session is restored by the
  rollback.
- **The backup rename or `os.replace` fails**: the backup (if made) is renamed back, the
  temporary file is removed, the session is rolled back; `ReplaceError` `write_failed`.
- **The commit fails** (for example "database is locked" while another writer holds
  SQLite's write lock past the connection's timeout, 5 s by pysqlite's default since the
  engine sets none): the session is rolled back, which also restores a ghost row the call
  purged or a missing row it retired; the ghost's picture has not been touched. A renaming
  replace deletes the new file at the final path; the old file was never touched. A
  same-name replace puts the backup back onto the final path with `os.replace`.
  `ReplaceError` `commit_failed`.
- **A reversal fails** (renaming the backup back after `write_failed`, putting it back or
  deleting the new file after a failed commit): one ERROR line names the file id and the
  drive-relative path of the file left behind (the backup in a same-name replace, the new
  file in a renaming replace), and the call raises `ReplaceError` `reversal_failed`, not
  retryable. The old content is still on disk, at its path or in the backup.
- **Another file operation or a scan is running**: a scan of any drive is waited for (the
  scan write lock), never refused. Rename, move, copy, upload and trash take no lock
  today, so one of them that changes this row or the final name between the checks and
  the publish window is caught by the re-checks of step 4 (`ReplaceTargetChanged` or
  `ReplaceNameTaken`); one that does so inside the publish window races as rename and move
  race each other today.
- **Deleting the old file after the commit fails** (renaming replace): the call
  succeeds, and one ERROR line names the file id and the leftover old file's
  drive-relative path; the next scan may register it as a separate row (a `.loft` again,
  for the converting addon's case). **Deleting the backup after the commit fails**
  (same-name replace): one WARNING line names the file id; the backup is hidden and the
  scanner ignores it.
- **Thumbnail generation fails**: the row keeps no thumbnail, and the scanner's backfill
  tries again on its next pass, as for any video without one.
- **A sidecar carry fails**: appended to `sidecar_errors`, the replace stands (rename's
  rule).
- **An event hook fails**: as `emit_sync` today (debug log); the replace stands.
- **The process dies**:
  - during the copy: a hidden temporary file stays in the folder (removed by the next call
    for the same id);
  - after `os.replace` and before the commit of a renaming replace: both files exist and
    the next scan registers the new one as a second row;
  - between the backup rename and `os.replace` of a same-name replace: the row's path is
    empty, so the next scan marks the row Missing, and the old content is in the backup
    file. This is accepted and named as a state, "missing, content in the replace
    backup"; the owner recovers by renaming the backup back, after which a scan recovers
    the row;
  - after `os.replace` and before the commit of a same-name replace: the new content holds
    the path and the old content is in the hidden backup, which is left. For probeable
    media the next scan rewrites the row's hash and size (and clears its chapter stamp);
    for any other type `_refresh_file_identity` runs with `detect_content_change=False`
    and leaves the row's stored hash and size as they are.

  No content is lost in any of them.

**SPEC-ADDON-196**

- The sync or the reopen raises: the whole `_apply_moves` transaction rolls back as
  today (no flag reopened, the snapshot not synced); the next reconcile's drift repair
  finds the mime still different and tries again.
- The file has no indexed row yet: nothing to reopen; reconcile adds it as a new native
  file.

**SPEC-ADDON-195**

- Refresh of a converted file: 404, as section 1; a page still open on the `.loft` shows
  the `refreshFailed` toast.
- A queued fetch whose file was converted before or during the lookup: skipped, logged,
  the item ends `completed`.

### 3. States

Per row, around a replace:

- active `.loft` (or any active file) → **copying** (temporary file, row unchanged) →
  **publishing** (scan write lock held) → active, new content, same id.
- copying → unchanged (any failure; temporary file removed).
- publishing → unchanged (failure before or at the commit; filesystem reversed).
- publishing → unchanged on the row, with a file left behind (a failed reversal,
  `reversal_failed`).
- publishing → **missing, content in the replace backup** (the process died between the
  backup rename and `os.replace`; the next scan marks the row Missing).
- publishing → **two rows** (renaming replace, the process died after `os.replace` and
  before the commit: the next scan adds a second row for the new file).
- publishing → **row rewritten by the scan, backup left** (same-name replace, the process
  died after `os.replace` and before the commit; the scan rewrites hash and size for
  probeable media only).
- active, new content, plus **a leftover old file** (deleting the old file after the
  commit failed, ERROR logged): the next scan may add a second row for it.
- Not allowed: the row changed before the commit succeeds; the old content removed from
  disk before the commit succeeds; the row trashed, or missing other than by the crash
  state above, as a result of a replace; a sidecar changing owner; two rows for the file
  after a successful replace except when deleting the old file failed; a scan's walk of
  the drive overlapping a publish window; two calls for one file id running at once.

Per indexed file in Intelligence (SPEC-ADDON-196): `.loft` mime → media mime, with each
empty stage reopened (false) and each stage with content unchanged → the native video's
stage states. No transition back is added; a media file renamed to a `.loft` is not
handled.

Per file in Media Import: still a `.loft` (refreshed, fetched, retried as today) → not
still a `.loft` (listed, never refreshed, fetched or retried). There is no way back
through Media Import.

### 4. Data read and written

**SPEC-CORE-199**

- Drive: reads `source`; writes a temporary file, the final path, a backup (same-name
  only); deletes the old file or the backup; moves sidecars when the stem changes (owner
  unchanged).
- `files`: the row (columns of step 4.5 including `updated_at` and a dangling
  `thumbnail_path` set to NULL, then `thumbnail_path` in its own commit when a thumbnail is
  generated). A trashed ghost at the final path is deleted, a missing row at
  it is retired (`resolve_db_path_conflict`).
- `file_exif`: replaced. `file_chapters`: inserted only when the row had none.
- Thumbnail directory: a new slot file when none exists; the ghost's picture removed.
- `data/converted/`: the old HEIC path's entry removed.
- Event hooks and WebSocket broadcasts.
- No schema change and no migration.
- Read only: `tags`, `file_tags`, comments, collections, watch history, inbox: untouched
  and still keyed by the same id.

**SPEC-ADDON-195**: reads `files.mime_type` in the refresh route, the fetch and the retry
query. Writes nothing new; writes less (nothing for a converted file).

**SPEC-ADDON-196**: reads `transcript_chunks`, `video_frame_scans`, `video_frame_texts` and
`embeddings` (by `file_id`, existence only) in `search.db`; writes up to five flags of
`indexed_files` in the sync's transaction. No schema change.

### 5. External services

**SPEC-CORE-199**: none. ffprobe and ffmpeg run locally on the temporary file; a slow
probe delays only this call. `source` on a network filesystem makes the copy as slow as
that filesystem; the scan write lock is not held during it.

**SPEC-ADDON-195**: removes calls. A converted file gets no yt-dlp metadata lookup, no
thumbnail download and no caption download.

### 6. Authorization

- **SPEC-CORE-199**: none inside the function. It is a Python function, not an endpoint;
  only in-process code can call it. The calling addon checks the viewer's drive access
  (`check_drive_access` or its route's `pre_check`) before calling, as for every `fileops`
  function. The drive boundary holds by construction: the final path is in the row's own
  folder and checked with `validate_within_drive`. Not an Internal API endpoint, so
  `.claude/rules/internal-api-policy.md` does not apply.
- **SPEC-ADDON-195**: unchanged; the refresh route keeps its `X-Lit-Drive` and active-file
  checks, and the new 404 comes after them.
- **SPEC-ADDON-196**: unchanged; the webhook keeps its secret, and the drive's `index`
  policy gate in `handle_files_moved` applies to the reopen as to the sync.

### 7. Effect on existing features

- **Scanner**: a scan now waits while a replace is in its publish window (milliseconds
  plus one commit), and a replace waits while any scan runs.
  A scan after a successful replace sees a row whose path, hash, size, type and mime match
  the disk, so it changes nothing on it and keeps its chapters' probe stamp
  (`_refresh_file_identity` clears the stamp only when size or hash differ).
- **Rename, move, copy, upload, trash**: unchanged; they do not take the scan write lock.
- **Watch history, tags, comments, collections, favourites, likes, inbox**: keyed by id,
  kept. A position saved while watching the `.loft`'s embed resumes in the local player.
- **Chapters**: chapters stored for the `.loft` (Media Import writes them as `extracted`;
  a person's are `curated`) are kept as they are. A file with none gets the new media's
  embedded chapters.
- **Thumbnail**: a `.loft`'s downloaded picture is kept. Intelligence's CLIP thumbnail
  leg reads it as before.
- **Intelligence** (SPEC-ADDON-196): it subscribes to `files.moved` and not
  `files.updated`. `handle_files_moved` sets the indexed row's drive, path, filename,
  title, `file_type`, `mime_type` and `thumbnail_path` from core. For a `.loft` that
  became a media file it also reopens the stages that stored nothing, so, for example, a
  `.loft` without captions or speech-to-text is transcribed from the media file, and one
  whose reference had no usable video (`loft_source` `other`) gets its scene scan, frame
  text and scene frames from the media file, each under its stage's mode on the next
  sweep. Every stage with content keeps its flag, its embeddings, transcript, frame-text
  rows, scan row, scene rows and Visual Index; a corrected transcript or picture text is
  never reopened, and a `.loft` fetch or `.loft` transcription still running at the
  conversion ends without writing. The frame cache is keyed by file id, so frames cut from the `.loft`'s
  stream stay and are served. With the mime now a native video's, the `.loft` gates no
  longer apply: under `video_frame_ocr` `on_index`, a row whose stored frame read has no
  rule or an older one (`_outdated_frame_read`) is read again from the media file.

  Whether every reader of `indexed_files.loft_source` outside `indexer.py` (the frame
  route, the one-file Ask, the Visual Index) also gates on the `.loft` mime, so that a
  converted file's leftover `loft_source` changes nothing, is checked in R-5 rather than
  promised here.

  A same-name replace emits no `files.moved`, so Intelligence learns a type or mime
  change only through its reconcile's drift repair (`_drifted_file_ids` compares both).
- **Media Import** (SPEC-ADDON-195): its file-detail panel and its refresh menu item are
  mounted only for a `.loft` (`playerKind(file) === "loft"`, `LoftRefreshMenuItem`), so a
  converted file shows neither. Its description and channel stay in `loft_metadata` and
  are no longer shown on the file's page. The 6-hourly STT temp sweep selects `.loft` rows
  only, so an STT temp file left beside a file that was converted is no longer swept.
  Subscription dedup, watch lanes, activity and channel videos list the converted file.
- **Addon developers**: a new function in the in-process API surface; nothing removed or
  changed incompatibly.
- **Tests**: existing scanner tests call `_scan_and_register` directly and keep passing
  (the lock is uncontended there). Media Import tests that drive `_fetch_and_update` on
  a row create it with the `.loft` mime already.

### 8. Error behavior

- The caller receives a replace error (`ReplaceTargetChanged`, `ReplaceNameTaken` or
  `ReplaceError`, with `code` and `detail`), never an `HTTPException`; the calling addon
  maps it to its own job state. Any other exception escaping the function is a bug.
- Logs (backend): the WARNING line of section 2 names the file id; the ERROR lines of a
  failed reversal and of a failed deletion of the old file name the file id and the
  drive-relative path of the file left behind (decided by the owner);
  one INFO line per successful replace, `Replaced content of <id>: <old name> -> <new
  name>`.
- Media Import: the INFO line `loft fetch skipped, not a .loft (file <id>)`. A refresh of
  a converted file answers 404; a page still open from before the conversion shows the
  existing `refreshFailed` toast; a reloaded page offers no Refresh.
- Retrying: only `ReplaceError` with code `copy_failed`, `write_failed`, `commit_failed`
  or `drive_unavailable` is worth retrying later with the same arguments (the function
  re-checks everything), and only when no reversal failed (a failed reversal is always
  `reversal_failed`). `reversal_failed` and `backup_exists` are never retried: a file is
  left behind that the owner must look at. `copy_refused` is not retried (the name,
  permission, filesystem or space needs a person). `ReplaceTargetChanged` means the caller
  must re-read the row before deciding anything; `ReplaceNameTaken` and the other
  `ReplaceError` codes (`sidecar_owner_change`, `drive_unknown` and the validation codes)
  repeat until something else changes.
- Viewers see nothing on failure: the file stays as it was.

### 9. User-visible behavior

- After a replace, the file has the new name (typically `Title.mp4` for `Title.loft`) in
  the same folder, the same page URL (`/drive/<d>/file/<id>`), the native player instead
  of the embed, its new size, type, duration and modification time, the same thumbnail,
  chapters, tags, comments, collections and watch position. Open listings refresh
  through `drive.structure_changed` and `drive.file_updated`.
- A `Title.vtt` beside `Title.loft` is the media file's subtitle afterwards (same stem;
  a `.loft` already serves subtitles).
- Media Import's panel (description, channel, caption status) and its refresh item no
  longer appear for the converted file once its page is (re)loaded. A page left open from
  before the conversion still offers Refresh; clicking it shows the `refreshFailed`
  toast.
- In a subscription's item list and in the activity feed, a converted video is titled
  `Title`, not `Title.mp4`.
- Intelligence: a converted file that had no transcript, scene scan, frame text or scene
  frames gains them from the media file over the following sweeps (under each stage's
  mode), and its pending counts in the index widget rise until then.

### 10. Non-functional

- Size: no limit beyond free space; the copy streams and needs space for the new file
  beside the old one (and, in a same-name replace, never needs more than that).
- Time: the copy and probes run outside the scan write lock; the publish window is two
  renames, one commit and one delete. For a multi-GB file the copy dominates: its size
  divided by the slower of the source disk's read and the drive's write throughput (about
  40 s for 4 GB at 100 MB/s over NFS on a gigabit LAN), plus one `fsync`. The rest is
  inline and small: `compute_file_hash` reads 512 KB (the first and last 256 KB), the
  duration and type probes and the chapter probe are ffprobe runs that read the container
  header (normally under a second each, each bounded by its existing 30 s timeout), and a video
  thumbnail is one ffmpeg run (seconds). A replace waits for a running scan without a time
  limit; a first scan of a large drive can take minutes.
- Concurrency: one publish window at a time in the process, mutually exclusive with every
  scan; no database write before the copy ends, so a long copy holds no SQLite
  write lock.
- Durability: the temporary file is `fsync`ed before it takes the path.
- Privacy: nothing leaves the host. A reopened stage runs under the drive's existing
  policies (`index`, `llm_cloud`) like any native video.
- Cost (SPEC-ADDON-196): a converted file with empty stages costs one native video's
  transcription, scan, frame read and scene CLIP, at backlog priority.

### Verification

Backend tests run in Docker (`backend/Dockerfile.test`). Failures after the copy are made
by doubles: a commit that raises, an `os.replace` that raises, a scan held inside
`_scan_and_register` by a test barrier. Media Import tests replace `_fetch_metadata_sync`
and assert it is not called. R-5 converts a real `.loft` on a cloned stack with
`--with-drives` (a test helper calls the function with a local video as `source`) and
checks the file page, the watch position, the chapters, the thumbnail, Intelligence's
index details, and a scan afterwards.

### Project questions (`docs/process/PROJECT.md`)

- Risk zones: `backend/app/services/fileops.py` and `backend/app/services/scanner.py`
  (HIGH: data the filesystem cannot regenerate), with the deletion and concurrency
  modifiers.
- Protected paths: none.
- Docker, migrations, i18n: none.
- Docs:
  - `docs/ADDON-DEVELOPMENT.md`, *Core API surface for in-process addons*: a row
    `app.services.fileops` | `replace_file_content()` | Replace a file's content, keeping
    its id; and a short section stating the signature, that it blocks (call it off the
    event loop), what it keeps, what it updates, that `source` stays the caller's, the
    errors, and the events.
  - `docs/addons/media-import.md`: one sentence under "A channel's videos" or
    "Subscriptions": a video that an in-process addon converted from a `.loft` into the
    media file stays listed under its title, keeps its subscription entry, and is no
    longer refreshed.
  - `docs/addons/intelligence.md`: a `.loft` converted into its media file keeps what was
    indexed and gets, as a native video, the stages that had nothing.

## Touch points

- `backend/app/services/fileops.py`: new `replace_file_content`; reuses
  `validate_filename`, `_is_markdown_file`, `_filename_to_title`,
  `resolve_db_path_conflict`, `_sidecar_carry_plan`, `_carry_sidecars`,
  `_serves_subtitles`, `_rename_thumbnail_owner`, `validate_within_drive`; new
  `_replace_owner_changes`, the replace error classes, and the per-file-id lock.
- `backend/app/services/maintenance.py`: the scan write lock (new).
- `backend/app/services/scanner.py`: `_scan_and_register` takes the scan write lock.
- `backend/app/services/atomic_write.py` (changed): `stage_copy`, `publish_staged`,
  `set_aside`, `put_back`; the existing four functions and `_atomic` unchanged.
- `backend/tests/test_atomic_write.py`: must pass unchanged (its `ROLES` inventory and
  signature test are not edited).
- `backend/app/services/diskpath.py`: `existing_or_409`, `new_or_409`, `name_taken`
  (unchanged).
- `backend/app/services/chapters.py`: `normalise_chapters`, `replace_chapters` (unchanged).
- `backend/app/services/filetype.py`: `classify`, `refine_classification_with_probe`,
  `is_probeable_media`, `is_hidden` (unchanged).
- `backend/app/services/thumbnail.py`: `get_thumbnail_generator`, `thumbnail_slot_rel`,
  `write_thumbnail_atomically`, `get_video_duration`, `get_media_chapters` (unchanged).
- `backend/app/services/subtitle.py`: `FolderSidecars.load`, `serving_stems`, `owner_stem`, `stem_of`, `serves_subtitles` (its rule), `plan_sidecar_carry`, `move_sidecar_subtitles` (read, unchanged).
- `backend/app/services/hash.py`, `backend/app/services/image_dimensions.py`,
  `backend/app/services/exif.py`, `backend/app/services/mtime.py`,
  `backend/app/services/heic.py` (unchanged).
- `backend/app/services/event_hooks.py`: `emit_sync`, `files.moved`, `files.updated`
  (unchanged).
- Tables: `files`, `file_exif`, `file_chapters`; the thumbnail directory; `data/converted/`.
- Tests: `backend/tests/test_spec_core_199_replace_file_content.py` (new).
- `docs/ADDON-DEVELOPMENT.md`: core API surface table and a new section.
- `addons/media_import/backend/router.py`: `refresh_loft`, `_title_from_filename`.
- `addons/media_import/backend/service.py`: `LoftManager._fetch_and_update`,
  `LoftManager._retry_failed_captions`.
- `addons/media_import/backend/tests/` (new tests citing SPEC-ADDON-195).
- `addons/media_import/frontend/ActivityFeed.tsx`: `trimLoftExt`; test in
  `addons/media_import/frontend/ActivityFeed.test.tsx`.
- `docs/addons/media-import.md`.
- `addons/intelligence/app/indexer.py`: `IndexManager.handle_files_moved` (`_apply_moves`),
  which the reconcile drift repair (`reconcile`, `_drifted_file_ids`) also calls;
  `_resume_incomplete` (read, unchanged).
- `addons/intelligence/app/models.py`: `IndexedFile` flags `whisper_indexed`,
  `frame_scan_indexed`, `frame_ocr_read`, `frame_ocr_indexed`, `clip_indexed`,
  `transcript_corrected`, `picture_text_corrected`; tables `transcript_chunks`,
  `video_frame_scans`, `video_frame_texts`, `embeddings` (read, unchanged).
- `addons/intelligence/app/workers/loft_media.py`: `_write`, `_count_failure`,
  `_write_candidates`, the `loft_source` writes and the stores of `index_loft_media` (the
  `.loft` mime guard).
- `addons/intelligence/app/workers/whisper.py`: the `.loft` branch of `index_whisper`
  (`_index_loft_vtt`, the STT temp store, `_mark_whisper_indexed` on that path,
  `_mark_loft_stt_temp_consumed`).
- `addons/intelligence/tests/` (new tests citing SPEC-ADDON-196).
- `docs/addons/intelligence.md`: one sentence that a `.loft` converted into its media
  file is indexed as a native video for the stages it had no content for.
- The core's `addons/media_import` and `addons/intelligence` submodule pointers and
  `docs/specs/INDEX.md`.
- Rules: `.claude/rules/design-decisions.md` (file state, missing files, sidecars, drive
  boundary, addons), `.claude/rules/backend-conventions.md` (atomic writes, migrations,
  `import app.config as config`).
- Read, not changed: `addons/intelligence/app/indexer.py` (`_outdated_frame_read`),
  `addons/intelligence/manifest.json` (`event_hooks`), `frontend/src/components/FileDetail/FileDetailContainer.tsx`,
  `frontend/src/components/FileDetail/MediaPlayerBlock.tsx`.
- No protected path.

## Invariants

I1. (SPEC-CORE-199) A call for a row that does not exist, is trashed, is missing, or whose `file_path` is not `expected_file_path` raises `ReplaceTargetChanged`, and afterwards the drive, the `files` row and the thumbnail directory are byte-for-byte as before and the folder holds no new file, hidden or not.
I2. (SPEC-CORE-199) A call refused by a check of step 1 raises `ReplaceTargetChanged` for an old file absent from disk; `ReplaceNameTaken` for a final name taken on disk, an active row at the final path, or a held name a sidecar carry would take (with the plan's code and names); and `ReplaceError` with code `drive_unknown`, `drive_unavailable`, `invalid_name`, `subtitle_extension_reserved`, `markdown_not_supported`, `source_not_file`, `ambiguous_path`, `outside_drive` or `sidecar_owner_change` for the rest; never an `HTTPException`; and it leaves the drive, the database and the thumbnail directory unchanged and leaves no temporary file; a refused renaming replace leaves a trashed ghost or a missing row at the final path as it was.
I3. (SPEC-CORE-199) No statement that writes the database runs before the copy into the temporary file has finished.
I4. (SPEC-CORE-199) After a successful call the row has the same `id`, `created_at`, `description`, `liked_at`, `is_favorite`, `trust_tier`, `trust_reviewed_at`, `md_id`, `md_aliases`, `md_origin`, tags, comments, collection items and watch-history rows as before, `deleted_at` and `missing_since` NULL, and `filename`, `file_path`, `file_size`, `file_hash`, `file_type`, `mime_type` and `modified_at` equal to what `classify` with `refine_classification_with_probe`, `stat`, `compute_file_hash` and `read_modified_at` give for the file now at the final path; `title` is `_filename_to_title(new_filename)` when the filename changed and unchanged otherwise.
I5. (SPEC-CORE-199) A scan of the drive run right after a successful call changes no column of the replaced row except a `thumbnail_path` that the call left NULL, adds no row and marks no row missing for it, and leaves its `file_chapters` rows and `chapters_probed_at` as the call left them.
I6. (SPEC-CORE-199) After a successful call, `duration` is the probed duration of the new file when the new type is probeable media and the probe gives a finite positive number, the previous value when the probe gives nothing, and NULL when the new type is not probeable media; `image_width`, `image_height` and the EXIF row describe the new file when it is an image and are NULL and absent otherwise.
I7. (SPEC-CORE-199) A row that has any `file_chapters` row at the moment of the commit of step 4.5 keeps exactly those rows (same titles, times, ordering and source, `curated` and `extracted` alike), including rows another writer added during the copy; a row that has none at that moment gets the new media's normalised chapters with source `extracted`, or none when the probe finds none or fails; `chapters_probed_at` is set in both cases.
I8. (SPEC-CORE-199) After a successful call, a `thumbnail_path` that named an existing file under the thumbnail directory is unchanged and that file's bytes are unchanged, whatever the new type; a pointer that was NULL or named a missing file ends naming the id's slot, holding a picture of the new file, when the new type has a generator and generation succeeded, and NULL otherwise; no successful call leaves a `thumbnail_path` naming a file that does not exist.
I9. (SPEC-CORE-199) After a successful renaming replace the old path holds no file unless deleting the old file failed (then one ERROR line names the file id and that leftover's drive-relative path, and the call still returns the replaced row), the final path holds the bytes of `source`, and the drive has exactly one row for the file (at the final path). When the new file is classified video and the stem changes, the row's own sidecars sit under the new stem by rename's carry rules; when the stem is unchanged no sidecar is moved, renamed or deleted, and `Title.vtt` beside `Title.loft` is served for `Title.mp4`.
I10. (SPEC-CORE-199) When the copy, a database statement or a check in the publish window, the backup rename, `os.replace` or the commit fails, and the reversal succeeds, the old file is at its path with its old bytes, the row and its chapters and EXIF are as before, no file exists at a renaming replace's final path, and no temporary file or backup is left in the folder; when a reversal fails the call raises `ReplaceError` `reversal_failed`, logs one ERROR line naming the file id and the drive-relative path of the file left behind, and the old content is at its path or in the backup. At no moment before the commit has succeeded is the old content absent from both its path and the backup.
I11. (SPEC-CORE-199) `source` exists with its bytes and modification time unchanged after every call, successful or not.
I12. (SPEC-CORE-199) A scan of the drive that runs while the copy is in progress registers no row for the temporary file and changes nothing on the replaced row.
I13. (SPEC-CORE-199) While `_scan_and_register` runs for any drive, a replace performs no `os.replace`, no backup rename and no commit until the scan has committed or failed, and a scan that starts while a replace is in its publish window reads its drive's rows only after that window has closed.
I14. (SPEC-CORE-199) A row that stops being active, or whose `file_path` stops being `expected_file_path`, between the first check and the publish window makes the call raise `ReplaceTargetChanged` with the effects of I10; a name or active row that takes the final path in that time makes it raise `ReplaceNameTaken` with the same effects.
I14b. (SPEC-CORE-199) A failure whose reversal succeeds raises `ReplaceError` (not a subclass) with code `copy_refused` for a copy that failed with errno `ENAMETOOLONG`, `EACCES`, `EPERM`, `EROFS`, `ENOSPC` or `EDQUOT`, `copy_failed` for a copy that failed otherwise, `commit_failed` for a database statement in the publish window or the commit, and `write_failed` for the backup rename or `os.replace`; it releases the scan write lock and leaves `db` rolled back and usable.
I15. (SPEC-CORE-199) A successful renaming replace emits `files.moved` and then `files.updated`, each once with `{"file_ids": [file_id]}` and the drive hint `[drive]`; a successful same-name replace emits only `files.updated`; both are emitted after the row's commit and after the thumbnail pointer is committed; a failed call emits nothing.
I21. (SPEC-CORE-199) The call's first database action is `db.rollback()`: an object the caller added, changed or deleted in `db` before the call, flushed or not, is not in the database after the call, whatever the call's outcome.
I22. (SPEC-CORE-199) A renaming replace that purges a trashed ghost or retires a missing row at the final path and then fails before or at its commit leaves that row as it was (same id, path and columns) and its thumbnail file in place; the ghost's thumbnail file is removed only after the replace's commit has succeeded.
I23. (SPEC-CORE-199) After a successful replace of a HEIC picture, the conversion cache holds no entry for the old path.
I24. (SPEC-CORE-199) A sidecar carry that fails after the commit adds that sidecar's name to `sidecar_errors`, and the call still returns the replaced row with the commit's columns; a call whose carries all succeed leaves `sidecar_errors` empty.
I25. (SPEC-CORE-199) A call refused with `sidecar_owner_change` (the row owns a sidecar and the new type does not serve subtitles, or the new name or type would hand a sidecar to or from this row) changes nothing; after any successful call every sidecar file of the folder is owned by exactly the rows that owned it before, this row counted under its new name.
I26. (SPEC-CORE-199) A drive whose root is absent or cannot be listed makes the call raise `ReplaceError` `drive_unavailable`, and a drive not in `drives.json` `ReplaceError` `drive_unknown`, never `ReplaceTargetChanged`, with the effects of I1.
I27. (SPEC-CORE-199) `_scan_and_register` for a drive whose root does not exist returns without taking the scan write lock; otherwise it holds the lock from before its first read of the drive's rows until after its commit has returned or, when it raises, until after `db.rollback()` has returned.
I33. (SPEC-CORE-199) Every exit from the publish window other than success, whatever is raised (`ReplaceTargetChanged`, `ReplaceNameTaken`, any `ReplaceError`, or an unexpected exception), leaves the scan write lock released, `db` rolled back, and no temporary file in the folder; the old file and the backup are as I10 states.
I34. (SPEC-CORE-199) Two calls for the same file id never overlap: a second call does nothing on disk or in the database until the first has returned or raised; calls for different file ids do not wait on that lock.
I35. (SPEC-CORE-199) A same-name replace whose backup name is already held raises `ReplaceError` `backup_exists` and logs one WARNING line naming the file id and the backup's drive-relative path, before any rename; the held file, the old file and the row are unchanged and no temporary file is left.
I36. (SPEC-CORE-199) `sidecar_owner_change` is raised exactly when `_replace_owner_changes` returns a name, before any carry is planned; the carry plan's `subtitle_owner_change`, if it occurs, is also `sidecar_owner_change`; `ReplaceNameTaken` is raised only for a held final name, an active row at the final path, or a held name a carry would take.
I38. (SPEC-CORE-199) `replace_file_content` performs every `os.replace` of the publish (the temporary file onto the final path, the backup back onto the path) through `app/services/atomic_write.py`; `backend/tests/test_atomic_write.py` passes with its `ROLES` table and signature test unchanged; and `replacing_file`, `generating_file`, `replace_file_contents` and `write_generated_file` behave for their existing callers as before (same temporary naming, mode policy, cleanup and atomicity).
I16. (SPEC-ADDON-195) `POST /link/{file_id}/refresh` for an active file of the scoped drive that is not still a `.loft` answers 404 and queues nothing, while one that is still a `.loft` is queued as before.
I17. (SPEC-ADDON-195) `_fetch_and_update` for a row that is absent or not still a `.loft` makes no metadata lookup; and for a row that stops being a `.loft` while a lookup that succeeds is in flight it writes nothing: `files.duration`, `files.thumbnail_path`, the thumbnail slot's bytes, `file_chapters`, `loft_metadata` and every file in the row's folder stay as they were, no STT audio is downloaded and no event is emitted. (A lookup that raises keeps SPEC-ADDON-165 I6's write.)
I18. (SPEC-ADDON-195) The startup caption retry queues a fetch only for rows still a `.loft`; a converted row with `has_captions` true and `captions_downloaded` false is not queued.
I19. (SPEC-ADDON-195) `_title_from_filename` returns the name without its last extension (`Title.mp4` → `Title`, `v1.2 talk.mp4` → `v1.2 talk`), a name with no `.` whole, the empty string for `.loft`, and, for every name ending in `.loft`, the same string as before this change.
I20. (SPEC-ADDON-195) A converted file keeps its `loft_metadata` row, and a subscription import of the same `(provider, item id)` into the same folder reuses that file's id and writes no new `.loft`.
I28. (SPEC-ADDON-195) The activity feed shows an entry's filename by the rule of I19 (`Title.mp4` → `Title`) and shows every name ending in `.loft` as before this change.
I29. (SPEC-ADDON-196) When `handle_files_moved` syncs a file whose stored `mime_type` is the `.loft` mime and whose core mime is not, the reopen sets false exactly the empty stages: `whisper_indexed` if the file has no `transcript_chunks` row and `transcript_corrected` is false; `frame_scan_indexed` if it has no `video_frame_scans` row; `frame_ocr_read` and `frame_ocr_indexed` if it has no `video_frame_texts` row and `picture_text_corrected` is false; `clip_indexed` if it has no `embeddings` row of `embedding_type` `clip`. A stage already false stays false, and the reopen changes no other flag or column.
I30. (SPEC-ADDON-196) In that sync, a stage with content keeps its flag and every row and vector it stored (`transcript_chunks` and their embeddings, `video_frame_scans`, `video_frame_texts` and their lines, `clip` embeddings, `clip_thumbnail` embeddings, Visual Index rows), and no stage of a file whose `transcript_corrected` or `picture_text_corrected` is true is reopened for that kind.
I31. (SPEC-ADDON-196) A sync in which the stored mime is not the `.loft` mime, or the core mime is the `.loft` mime (a rename of a `.loft`, `video/mp4` to `audio/mp4`, no change), performs no reopen, and the sync's other existing effects (the snapshot, the idf-stale mark on a filename change, `reset_falsely_completed_clip_thumbnail`) are as before this change; a sync that raises reopens nothing and the next drift repair applies I29.
I32. (SPEC-ADDON-196) A stage I29 reopened is queued by `_resume_incomplete` as for a native video of the same mime under the same modes; the reopen queues no task itself, and `handle_files_moved`'s existing direct CLIP enqueue after `reset_falsely_completed_clip_thumbnail` is unchanged.
I37. (SPEC-ADDON-196) A `.loft` task (`index_loft_media`, or the whisper task's `.loft` branch) whose write transaction runs after the `.loft` → media sync of its file writes nothing in that transaction: no reopened stage is closed, no `loft_source`, `loft_fetch_failures` or `loft_candidates_done` is written, no transcript chunk, scan, frame-text or candidate row of that store is added, and the task ends without a counted failure.

## Revises

SPEC-ADDON-165 I7. The startup caption retry selects the rows it selected before SPEC-ADDON-195 that are still a `.loft`: `has_captions` true, `captions_downloaded` false, `caption_error_kind` not `permanent`, active file, and `files.mime_type` the `.loft` mime.

## Checked, no action

- **Earlier invariants that stay true** (from `related-specs.sh`): SPEC-ADDON-188 I4 and I4b
  (refresh of an active `.loft`; with no row, a non-`.loft` answers 404) hold, and I16 adds
  the case with a row. SPEC-CORE-022 I3, I14 and I16 (thumbnail slots) speak of rename,
  move, upload and scan, not of this function; I8 here keeps the slot as I16 there
  requires for a `.loft`. SPEC-CORE-184 I2 and I9 (sidecar refusals, no subtitle-named
  row) are matched by I2 and I9 here. SPEC-ADDON-001 I4–I6 and I11 (`.vtt` beside a
  `.loft`) concern rows still a `.loft`. SPEC-CORE-137 I1 (`modified_at` after a scan)
  holds through I4 and I5. For SPEC-ADDON-196: SPEC-ADDON-070 I6 (`extraction-edits.md`:
  no automatic path touches a corrected file) is kept by I30; SPEC-ADDON-117 I10 as last
  revised (the start-time reopen changes no native video's or classified `.loft`'s flags)
  speaks of that start step only; SPEC-ADDON-193 I1/I2 (classification closes four flags)
  and SPEC-ADDON-111 I8 (every active video with the scan flag false is queued) stay true
  and are what makes I32 work.

- **An HTTP or Internal API endpoint**: in-process addons call the function; nothing
  outside the backend process needs it. `internal-api-policy.md` R1–R5 are not engaged.
- **Using `maintenance._lock`** (the asyncio lock a scan holds): it is taken only by scans
  and the Markdown image import, it lives on the event loop while this function runs in a
  thread, and acquiring it means refusing (`MaintenanceBusyError`) rather than waiting. A
  replace refused whenever any drive is being scanned would fail the converting addon's
  job for minutes at a time. The threading lock waits instead.
- **A lock per drive**: it would let a replace on one drive commit while another drive's
  scan holds SQLite's write lock, which fails after the connection's timeout.
- **Rename, move, copy and upload racing a scan**: they do not take the new lock; their
  races are as today and out of scope.
- **A general "overwrite with different content"**: upload already does that and resets
  trust, the thumbnail and the chapters' stamp. This function is for the same work in
  another form, so it keeps the thumbnail, the chapters and the trust fields.
- **Markdown**: refused. Its tags and origin are projections of the frontmatter
  (`saveFileTags`, the content PUT), and a byte swap here would bypass them.
- **Converting to a type that does not serve subtitles while sidecars exist** (for example
  `Title.m4a`, audio, beside `Title.vtt`): refused (`sidecar_owner_change`) rather than
  leaving the sidecars with no owner.
- **The old `.loft` body**: deleted with the old file. The URL survives in Media Import's
  `loft_metadata` row when one exists; a `.loft` never fetched by Media Import has none.
- **`files.moved` on a same-name replace whose type or mime changed** (an `.mp4` re-probed
  as audio): left to Intelligence's reconcile drift repair; a same-name replace is not
  the converting addon's path.
- **Hidden temporary files and backups left by a crash**: the next call for the same id
  removes its own leftover temporary file; no sweep is added, and a backup is left for the
  owner (it is the old content).
- **Keeping the source's modification time** (`copy2`): the new bytes arrive now, and a
  source's mtime could be a provider's publication date, which would sort a just-converted
  file far back in "modified" order.
- **Directory `fsync`**: not done anywhere in core; the file's own `fsync` is what the
  author asked for.
- **Re-indexing stages that have content in Intelligence**: not done; the indexes
  describe the same work (owner, 2026-11-28: "reopen only the empty ones").
- **Clearing `loft_source`, `loft_fetch_failures` or `loft_candidates_done` on
  conversion**: left as they are; every gate that reads them also requires the `.loft`
  mime in `indexer.py` (the other readers are an R-5 check, §7).
- **Reopening on any other mime change**: not done; only the `.loft` → media change
  closes stages for lack of a source.
- **Earlier specs about `handle_files_moved`**: SPEC-ADDON-021 I2 (`idf-term-table.md`)
  requires the sync to mark a renamed file's idf terms stale (`idf_terms_indexed` false,
  `idf_terms_gen` + 1); SPEC-ADDON-196 keeps that and scopes its own promises (I29, I31)
  to the reopen, so I2 still holds and needs no revision. The other hits of a search for
  `handle_files_moved`, `files-moved`, `files.moved` and drift (SPEC-CORE-042,
  SPEC-CORE-034, SPEC-ADDON-022) say nothing about flags.
- **Media Import's `_save_loft_thumbnail`**: it writes the id's slot in place (the slot
  name is the same for every row), so the survey's "deletes the old thumbnail" holds only
  when the previous `thumbnail_path` was not the slot. With I17 it is never reached for a
  converted file.
- **A fetch that is already downloading captions when the file is converted**: the second
  check of I17 runs after the metadata lookup and before every write; a conversion that
  lands between that check and the caption download is a race window of one yt-dlp call,
  out of scope for a personal tool.
- **`_fetch_and_update` on a trashed or missing `.loft`**: unchanged.
- **The lookup's exception path**: when the metadata lookup raises and
  `_metadata_error_is_unavailable` holds, `_mark_caption_error_permanent` still writes
  `caption_error_kind` on the `loft_metadata` row, also for a file converted during the
  lookup. I17 covers the path after a successful lookup only, so SPEC-ADDON-165 I6 stays
  true as written and needs no revision.
- **The STT temp sweep for converted files**: not extended; a temp file exists only while
  a transcription handoff is in flight.
- **Showing the `.loft`'s description and channel for the converted file**: the panel is
  mounted by core for `.loft`s; showing it elsewhere is a separate change.
- **The open file page**: it is not made to re-read a replaced file. A viewer with the
  `.loft`'s page open keeps the embed until they reload; the listings refresh through the
  two browser events.
- **Refusing with a retryable error while a scan runs**: chosen against, because a scan
  of a large drive runs for minutes and the caller would only retry; waiting on the scan
  write lock has the same effect without a retry loop.
- **Locking rename, move, copy, upload and trash too**: out of scope; the re-checks of
  step 4 catch their changes made before the publish window.
- **A design artifact**: no new screen.
- **Site names**: none beyond YouTube, Vimeo and SoundCloud in this spec, its tests,
  fixtures, commit messages, PR text or docs.

### Decided by the owner (2026-11-28)

- **Trust fields are kept** (`trust_tier`, `trust_reviewed_at`), unlike upload over an
  existing row, because the new content is the same work.
- **The scan guard is one process-wide scan write lock that waits**, not a per-drive lock
  and not a refusal.
- **Markdown is refused** (`markdown_not_supported`).
- **Intelligence reopens only the empty stages** of a `.loft` that became a media file
  (SPEC-ADDON-196).
- **The activity feed** shows the title without any extension, like the item list.
- **The ERROR lines name the drive-relative path left behind** (a failed reversal, a failed
  deletion of the old file).
- **A failed deletion of the old file after the commit** still succeeds; the next scan may
  register the leftover as a separate row.
