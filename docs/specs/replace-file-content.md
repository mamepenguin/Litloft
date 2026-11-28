# Replace a file's content in place, keeping its id

SPEC-ID: SPEC-CORE-199
SPEC-ID: SPEC-ADDON-195

Approval:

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
  converted file, and the subscription item list shows its title without the extension.

It is for the single owner of a personal Litloft. This spec, its tests, fixtures and docs
name no site beyond YouTube, Vimeo and SoundCloud, and describe the converting addon only
as "an in-process addon that converts a `.loft` into the media file it points at".

## Terms

- **Old file**: the file at the row's `file_path` when the call starts.
- **Final path**: `<folder_path>/<new_filename>`, in the row's drive. **Same-name
  replace**: the final path equals the row's `file_path` (after NFC normalisation).
  **Renaming replace**: it does not.
- **Temporary file**: a file in the final path's directory whose name starts with a dot and
  keeps the final name's extension, as `app/services/atomic_write.py` names its temporary
  files. The scanner skips any name that starts with a dot (`filetype.is_hidden`).
- **Backup**: in a same-name replace, the old file renamed to a hidden name in the same
  directory, so that it still exists while the new content takes its path.
- **Publish window**: from the moment the new content takes the final path until the
  commit of the row and the removal of the old file or the backup.
- **Scan write lock**: one `threading.Lock` for the backend process. A scan of any drive
  (`_scan_and_register`) holds it for its whole run; a replace holds it for its publish
  window. It is process-wide rather than per drive because SQLite has one writer for the
  whole database: a scan holds the write lock from its first write statement (for example
  `_write_modified_at_only`) until its single commit at the end, so a replace on drive A
  committing during drive B's scan would wait out the connection's timeout and fail.
- **Replace errors**: three exception classes defined in and exported from
  `app.services.fileops`, raised instead of `HTTPException`:
  - `ReplaceError(Exception)`: the base, and the class raised for everything not below.
    It carries `code: str` and `detail: str`.
  - `ReplaceTargetChanged(ReplaceError)`: the row is not an active file at the path the
    caller expects (absent, trashed, missing, renamed or moved, or its old file is no
    longer on disk). `code` `"target_changed"`.
  - `ReplaceNameTaken(ReplaceError)`: the final name, or a name a carried sidecar would
    take, is taken (on disk, by an active row, or a sidecar refusal). `code` is
    `"name_taken"` or the sidecar refusal's code, and it carries `names: list[str]` (the
    sidecar refusal's drive-relative names, empty otherwise).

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
on another filesystem (NFS). `sidecar_errors` is optional and has rename's meaning. The
function commits on `db` itself and rolls `db` back on any failure. The caller has already
checked that the viewer may change this file; the function trusts it, as the other
`fileops` functions do. The first caller passes the `.loft`'s stem plus `.mp4` as
`new_filename`: a renaming replace with an unchanged stem, so no sidecar moves.

1. **Checks, before anything is written** (read-only):
   1. The row exists, is active (`deleted_at` and `missing_since` NULL) and its
      `file_path` equals `expected_file_path` (both NFC). Otherwise
      `ReplaceTargetChanged`.
   2. `new_filename` passes `validate_filename` (otherwise `ReplaceError` `invalid_name`
      with the validator's message). A subtitle name is refused with `ReplaceError`
      `subtitle_extension_reserved`, as rename refuses it. A Markdown file on either side
      (the old row is Markdown by `_is_markdown_file`, or `new_filename` ends in `.md` in
      any case or classifies as `text/markdown`) is refused with `ReplaceError`
      `markdown_not_supported`.
   3. `source` is an existing regular file. Otherwise `ReplaceError` `source_not_file`.
   4. The old file exists on disk. Otherwise `ReplaceTargetChanged`. An ambiguous name on
      disk (`AmbiguousPath`, which `existing_or_409`/`new_or_409` turn into 409 today) is
      `ReplaceError` `ambiguous_path`.
   5. For a renaming replace: the final path resolves inside the drive
      (`validate_within_drive`; outside is `ReplaceError` `outside_drive`), no file holds
      the name on disk in either spelling (`name_taken`), and no **active** row of the
      drive holds the final path; either is `ReplaceNameTaken` `name_taken`. A same-name
      replace skips the `name_taken` check, which its own old file would fail.
   6. Sidecars: when the old row serves subtitles (`_serves_subtitles`) and the stem
      changes, the carry is planned as rename plans it (`_sidecar_carry_plan`); its
      refusal is `ReplaceNameTaken` with the refusal's code and names. A same stem plans
      nothing.
2. **Copy.** The bytes of `source` are streamed into a temporary file in the final path's
   directory, so it is on the destination's filesystem whatever `source`'s is (contents
   only: the new file's modification time is the time of the copy). The temporary file is
   given the old file's permission bits and is `fsync`ed. `os.replace` later moves it onto
   the final path within that one filesystem, which is atomic there. A failure here
   removes the temporary file and raises `ReplaceError` `copy_failed`. Nothing is written
   to the database before this step ends.
3. **Describe the new content**, from the temporary file, before the publish window:
   - `file_type`, `mime_type`: `classify(new_filename)`, then
     `refine_classification_with_probe` on the temporary file.
   - `file_size` (stat) and `file_hash` (`compute_file_hash`).
   - `duration`: when the new type is probeable media (`is_probeable_media`), the probed
     duration if it is a finite positive number, otherwise the row's current value; when
     it is not probeable media, NULL.
   - For an image: `image_width`/`image_height` (`read_image_dimensions`) and the EXIF
     (`extract_exif`). For anything else, both dimensions NULL and no EXIF.
   - Chapters, only when the row has no `file_chapters` row of any source: the chapters
     probed from the new content (`get_media_chapters`, then `normalise_chapters`) when
     the new type is probeable media.
4. **Publish window**, holding the scan write lock (waiting for it while any scan runs):
   1. The row is read again from the database (not from the session's identity map). If
      it is no longer active, or its `file_path` is no longer `expected_file_path`, the
      call raises `ReplaceTargetChanged`.
   2. For a renaming replace, `name_taken` on the final path is checked again
      (`ReplaceNameTaken`). For both, the old file must still exist
      (`ReplaceTargetChanged`).
   3. For a renaming replace, `resolve_db_path_conflict(db, final_rel, drive)` frees the
      path (purges a trashed ghost, retires a missing row's path); an active row there is
      `ReplaceNameTaken`.
   4. A same-name replace renames the old file to a backup. Then the temporary file is
      `os.replace`d onto the final path.
   5. In one transaction, the row gets: `filename`, `file_path`, `title`
      (`_filename_to_title(new_filename)`, only when the filename changed), `file_size`,
      `file_hash`, `file_type`, `mime_type`, `duration`, `image_width`, `image_height`,
      `modified_at` (`read_modified_at` of the final path) and `chapters_probed_at` (the
      current time). The EXIF row is replaced (deleted, and added when there is one). The
      chapters of step 3 are written with source `extracted`, only when the row had none.
      Then it commits.
   6. After the commit: a renaming replace deletes the old file; a same-name replace
      deletes the backup. The lock is released.
5. **After the publish window** (best effort, nothing here undoes the replace):
   1. The ghost's picture from `resolve_db_path_conflict` is removed
      (`remove_thumbnail_quietly`), and, when the old file was a HEIC picture, its
      conversion cache entry (`cleanup_heic_cache` on the old path).
   2. The planned sidecars are carried (`_carry_sidecars`); failures go to
      `sidecar_errors`.
   3. Thumbnail: when the row's `thumbnail_path` names a file that exists under the
      thumbnail directory, it is kept as it is (a `.loft`'s downloaded picture is usually
      better than a generated frame). Otherwise, when the new type has a generator
      (`get_thumbnail_generator`), one is written into the id's slot
      (`thumbnail_slot_rel(file_id)`, `write_thumbnail_atomically`) and the row is pointed
      at it in a commit of its own (`_rename_thumbnail_owner`).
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

**SPEC-CORE-199, the scan side.** `_scan_and_register(db, drive)` takes the drive write
lock before it reads the drive's rows and releases it after its commit (or its failure).
Nothing else in the scan changes.

**SPEC-ADDON-195.**

1. `POST /link/{file_id}/refresh` (`refresh_loft`): after the existing drive and
   active-file check, a file that is not still a `.loft` answers 404 `File not found`, as
   `POST /link/{file_id}/stt` does, and nothing is queued.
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
4. `_title_from_filename` returns the filename without its last extension (what
   `PurePosixPath(filename).stem` gives), so a converted `Title.mp4` is listed as
   `Title`. For every name ending in `.loft` the result is the same as today.
5. Unchanged: the `loft_metadata` row of a converted file stays (provider, item id, URL,
   description, channel). `lookup_dedup` matches an active file in the same folder by
   `(provider, provider_item_id)` whatever its mime, so a subscription that sees the item
   again reuses the converted file and creates no new `.loft`. The watch lanes, the
   activity feed, the channel videos and the subscription item list keep listing it.

### 2. Failure cases

**SPEC-CORE-199**

- **A check of step 1 fails**: the exception of section 1. Nothing on disk or in the
  database changes, and no temporary file exists.
- **The copy fails** (read error, no space, the source vanishes): the temporary file is
  removed; `ReplaceError` `copy_failed`. Old file and row unchanged.
- **A probe fails or times out** (step 3): not an error. Type and mime stay as `classify`
  gives them, the duration keeps the row's value, no chapters are written.
- **The row changed during the copy** (trashed, missing, renamed or moved by someone else)
  or **the old file vanished**: `ReplaceTargetChanged`. **The final name was taken** or
  **an active row took the final path**: `ReplaceNameTaken`. The temporary file is
  removed and nothing else changes.
- **The backup rename or `os.replace` fails**: the backup (if made) is renamed back, the
  temporary file is removed, the session is rolled back; `ReplaceError` `write_failed`.
- **The commit fails** (for example "database is locked" while another writer holds
  SQLite's write lock past the connection's timeout, 5 s by pysqlite's default since the
  engine sets none): the session is rolled back. A renaming replace deletes the new file at
  the final path; the old file was never touched. A same-name replace puts the backup back
  onto the final path with `os.replace`. `ReplaceError` `commit_failed`. If the reversal
  itself fails, one ERROR line names the file id; the old content is still on disk (old
  path or backup).
- **Another file operation or a scan is running**: a scan of any drive is waited for (the
  scan write lock), never refused. Rename, move, copy, upload and trash take no lock
  today, so one of them that changes this row or the final name between the checks and
  the publish window is caught by the re-checks of step 4 (`ReplaceTargetChanged` or
  `ReplaceNameTaken`); one that does so inside the publish window races as rename and move
  race each other today.
- **Deleting the old file or the backup after the commit fails**: one WARNING line names
  the file id; the call succeeds. A leftover old file is registered by the next scan as a
  separate file; a leftover backup is hidden and ignored.
- **Thumbnail generation fails**: the row keeps no thumbnail, and the scanner's backfill
  tries again on its next pass, as for any video without one.
- **A sidecar carry fails**: appended to `sidecar_errors`, the replace stands (rename's
  rule).
- **An event hook fails**: as `emit_sync` today (debug log); the replace stands.
- **The process dies**: during the copy, a hidden temporary file stays in the folder; after
  `os.replace` and before the commit of a renaming replace, both files exist and the next
  scan registers the new one as a separate file; in a same-name replace, the new content
  holds the path, the old content is in the hidden backup, and the next scan updates the
  row's hash and size. No content is lost in any of them.

**SPEC-ADDON-195**

- Refresh of a converted file: 404, as section 1.
- A queued fetch whose file was converted before or during the lookup: skipped, logged,
  the item ends `completed`.

### 3. States

Per row, around a replace:

- active `.loft` (or any active file) → **copying** (temporary file, row unchanged) →
  **publishing** (scan write lock held) → active, new content, same id.
- copying → unchanged (any failure; temporary file removed).
- publishing → unchanged (failure before or at the commit; filesystem reversed).
- Not allowed: the row changed before the commit succeeds; the old content removed from
  disk before the commit succeeds; the row trashed or missing as a result of a replace;
  two rows for the file after a successful replace; a scan's walk of the drive overlapping
  a publish window.

Per file in Media Import: still a `.loft` (refreshed, fetched, retried as today) → not
still a `.loft` (listed, never refreshed, fetched or retried). There is no way back
through Media Import.

### 4. Data read and written

**SPEC-CORE-199**

- Drive: reads `source`; writes a temporary file, the final path, a backup (same-name
  only); deletes the old file or the backup; moves sidecars when the stem changes.
- `files`: the row (columns of step 4.5, then `thumbnail_path` in its own commit when a
  thumbnail is generated). A trashed ghost at the final path is deleted, a missing row at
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
- **Intelligence** (no change in this spec): it subscribes to `files.moved` and not
  `files.updated`. `handle_files_moved` sets the indexed row's drive, path, filename,
  title, `file_type`, `mime_type` and `thumbnail_path` from core and keeps every
  `*_indexed` flag, embedding, transcript, frame-text row, scene row and Visual Index. The
  frame cache is keyed by file id, so frames cut from the `.loft`'s stream stay and are
  served. With the mime now a native video's, the `.loft` gates no longer apply:
  - a stage whose flag is still false gets a native video's treatment on the next sweep;
  - under `video_frame_ocr` `on_index`, a row whose stored frame read has no rule or an
    older one (`_outdated_frame_read`) is read again from the media file.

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
- Logs (backend): the WARNING and ERROR lines of section 2, naming the file id only; one
  INFO line per successful replace, `Replaced content of <id>: <old name> -> <new name>`.
- Media Import: the INFO line `loft fetch skipped, not a .loft (file <id>)`; the refresh
  route's 404 reaches only a client that calls it directly (no menu item offers it).
- Retrying: `ReplaceError` with code `copy_failed`, `write_failed` or `commit_failed` is
  worth retrying later with the same arguments (the function re-checks everything);
  `ReplaceTargetChanged` means the caller must re-read the row before deciding anything;
  `ReplaceNameTaken` and the other `ReplaceError` codes repeat until something else
  changes.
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
  longer appear for the converted file.
- In a subscription's item list, a converted video is titled `Title`, not `Title.mp4`.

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
- Privacy: nothing leaves the host.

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

## Touch points

- `backend/app/services/fileops.py`: new `replace_file_content`; reuses
  `validate_filename`, `_is_markdown_file`, `_filename_to_title`,
  `resolve_db_path_conflict`, `_sidecar_carry_plan`, `_carry_sidecars`,
  `_serves_subtitles`, `_rename_thumbnail_owner`, `validate_within_drive`.
- `backend/app/services/maintenance.py`: the scan write lock (new).
- `backend/app/services/scanner.py`: `_scan_and_register` takes the scan write lock.
- `backend/app/services/atomic_write.py`: temporary-file naming (read, or a helper reused).
- `backend/app/services/diskpath.py`: `existing_or_409`, `new_or_409`, `name_taken`
  (unchanged).
- `backend/app/services/chapters.py`: `normalise_chapters`, `replace_chapters` (unchanged).
- `backend/app/services/filetype.py`: `classify`, `refine_classification_with_probe`,
  `is_probeable_media`, `is_hidden` (unchanged).
- `backend/app/services/thumbnail.py`: `get_thumbnail_generator`, `thumbnail_slot_rel`,
  `write_thumbnail_atomically`, `get_video_duration`, `get_media_chapters` (unchanged).
- `backend/app/services/subtitle.py`: sidecar planning and carrying (unchanged).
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
- `docs/addons/media-import.md`.
- The core's `addons/media_import` submodule pointer and `docs/specs/INDEX.md`.
- Rules: `.claude/rules/design-decisions.md` (file state, missing files, sidecars, drive
  boundary, addons), `.claude/rules/backend-conventions.md` (atomic writes, migrations,
  `import app.config as config`).
- Read, not changed: `addons/intelligence/app/indexer.py` (`handle_files_moved`,
  `_drifted_file_ids`, `_outdated_frame_read`), `addons/intelligence/manifest.json`
  (`event_hooks`), `frontend/src/components/FileDetail/FileDetailContainer.tsx`,
  `frontend/src/components/FileDetail/MediaPlayerBlock.tsx`.
- No protected path.

## Invariants

I1. (SPEC-CORE-199) A call for a row that does not exist, is trashed, is missing, or whose `file_path` is not `expected_file_path` raises `ReplaceTargetChanged`, and afterwards the drive, the `files` row and the thumbnail directory are byte-for-byte as before and the folder holds no new file, hidden or not.
I2. (SPEC-CORE-199) A call refused by a check of step 1 raises `ReplaceTargetChanged` for an old file absent from disk, `ReplaceNameTaken` for a final name taken on disk, an active row at the final path or a sidecar refusal (with the refusal's code and names), and `ReplaceError` with codes `invalid_name`, `subtitle_extension_reserved`, `markdown_not_supported` and `source_not_file` for the rest; never an `HTTPException`; and it leaves the drive, the database and the thumbnail directory unchanged and leaves no temporary file; a refused renaming replace leaves a trashed ghost or a missing row at the final path as it was.
I3. (SPEC-CORE-199) No statement that writes the database runs before the copy into the temporary file has finished.
I4. (SPEC-CORE-199) After a successful call the row has the same `id`, `created_at`, `description`, `liked_at`, `is_favorite`, `trust_tier`, `trust_reviewed_at`, `md_id`, `md_aliases`, `md_origin`, tags, comments, collection items and watch-history rows as before, `deleted_at` and `missing_since` NULL, and `filename`, `file_path`, `file_size`, `file_hash`, `file_type`, `mime_type` and `modified_at` equal to what `classify` with `refine_classification_with_probe`, `stat`, `compute_file_hash` and `read_modified_at` give for the file now at the final path; `title` is `_filename_to_title(new_filename)` when the filename changed and unchanged otherwise.
I5. (SPEC-CORE-199) A scan of the drive run right after a successful call changes no column of the replaced row except a `thumbnail_path` that the call left NULL, adds no row and marks no row missing for it, and leaves its `file_chapters` rows and `chapters_probed_at` as the call left them.
I6. (SPEC-CORE-199) After a successful call, `duration` is the probed duration of the new file when the new type is probeable media and the probe gives a finite positive number, the previous value when the probe gives nothing, and NULL when the new type is not probeable media; `image_width`, `image_height` and the EXIF row describe the new file when it is an image and are NULL and absent otherwise.
I7. (SPEC-CORE-199) A row that had any `file_chapters` row keeps exactly those rows (same titles, times, ordering and source, `curated` and `extracted` alike); a row that had none gets the new media's normalised chapters with source `extracted`, or none when the probe finds none or fails; `chapters_probed_at` is set in both cases.
I8. (SPEC-CORE-199) After a successful call, a `thumbnail_path` that named an existing file under the thumbnail directory is unchanged and that file's bytes are unchanged; otherwise the row names the id's slot when the new type has a thumbnail generator and generation succeeded, and NULL when it did not.
I9. (SPEC-CORE-199) After a successful renaming replace the old path holds no file, the final path holds the bytes of `source`, the drive has exactly one row for the file (at the final path), and the old stem's own sidecars sit under the new stem by rename's carry rules; when the stem is unchanged no sidecar is moved, renamed or deleted and `Title.vtt` beside `Title.loft` is served for `Title.mp4`.
I10. (SPEC-CORE-199) When the copy, a check in the publish window, the backup rename, `os.replace` or the commit fails, the old file is at its path with its old bytes, the row and its chapters and EXIF are as before, no file exists at a renaming replace's final path, and no temporary file or backup is left in the folder unless reversing the publish itself failed (then the old content is in the backup); at no moment before the commit has succeeded is the old content absent from both its path and the backup.
I11. (SPEC-CORE-199) `source` exists with its bytes and modification time unchanged after every call, successful or not.
I12. (SPEC-CORE-199) A scan of the drive that runs while the copy is in progress registers no row for the temporary file and changes nothing on the replaced row.
I13. (SPEC-CORE-199) While `_scan_and_register` runs for any drive, a replace performs no `os.replace`, no backup rename and no commit until the scan has committed or failed, and a scan that starts while a replace is in its publish window reads its drive's rows only after that window has closed.
I14. (SPEC-CORE-199) A row that stops being active, or whose `file_path` stops being `expected_file_path`, between the first check and the publish window makes the call raise `ReplaceTargetChanged` with the effects of I10; a name or active row that takes the final path in that time makes it raise `ReplaceNameTaken` with the same effects.
I14b. (SPEC-CORE-199) A failure of the copy, the backup rename, `os.replace` or the commit raises `ReplaceError` (not a subclass) with code `copy_failed`, `write_failed` or `commit_failed`, and leaves `db` rolled back and usable.
I15. (SPEC-CORE-199) A successful renaming replace emits `files.moved` and then `files.updated`, each once with `{"file_ids": [file_id]}` and the drive hint `[drive]`; a successful same-name replace emits only `files.updated`; both are emitted after the row's commit and after the thumbnail pointer is committed; a failed call emits nothing.
I16. (SPEC-ADDON-195) `POST /link/{file_id}/refresh` for an active file of the scoped drive that is not still a `.loft` answers 404 and queues nothing, while one that is still a `.loft` is queued as before.
I17. (SPEC-ADDON-195) `_fetch_and_update` for a row that is absent or not still a `.loft` makes no metadata lookup, and for a row that stops being a `.loft` during the lookup it writes nothing: `files.duration`, `files.thumbnail_path`, the thumbnail slot's bytes, `file_chapters`, `loft_metadata` and every file in the row's folder stay as they were, no STT audio is downloaded and no event is emitted.
I18. (SPEC-ADDON-195) The startup caption retry queues a fetch only for rows still a `.loft`; a converted row with `has_captions` true and `captions_downloaded` false is not queued.
I19. (SPEC-ADDON-195) `_title_from_filename` returns the name without its last extension (`Title.mp4` → `Title`, `v1.2 talk.mp4` → `v1.2 talk`) and, for every name ending in `.loft`, the same string as before this change.
I20. (SPEC-ADDON-195) A converted file keeps its `loft_metadata` row, and a subscription import of the same `(provider, item id)` into the same folder reuses that file's id and writes no new `.loft`.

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
  holds through I4 and I5.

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
- **A new type that does not serve subtitles** (for example `Title.m4a`, audio): the old
  stem's sidecars stay where they are and no row owns them; the function does not delete
  them.
- **The old `.loft` body**: deleted with the old file. The URL survives in Media Import's
  `loft_metadata` row when one exists; a `.loft` never fetched by Media Import has none.
- **`files.moved` on a same-name replace whose type or mime changed** (an `.mp4` re-probed
  as audio): left to Intelligence's reconcile drift repair; a same-name replace is not
  the converting addon's path.
- **Hidden temporary files left by a crash**: the same as `atomic_write`'s today; no sweep
  is added.
- **Keeping the source's modification time** (`copy2`): the new bytes arrive now, and a
  source's mtime could be a provider's publication date, which would sort a just-converted
  file far back in "modified" order.
- **Directory `fsync`**: not done anywhere in core; the file's own `fsync` is what the
  author asked for.
- **Re-transcribing or re-indexing in Intelligence**: no change; the indexes describe the
  same work.
- **Media Import's `_save_loft_thumbnail`**: it writes the id's slot in place (the slot
  name is the same for every row), so the survey's "deletes the old thumbnail" holds only
  when the previous `thumbnail_path` was not the slot. With I17 it is never reached for a
  converted file.
- **A fetch that is already downloading captions when the file is converted**: the second
  check of I17 runs after the metadata lookup and before every write; a conversion that
  lands between that check and the caption download is a race window of one yt-dlp call,
  out of scope for a personal tool.
- **`_fetch_and_update` on a trashed or missing `.loft`**: unchanged.
- **The STT temp sweep for converted files**: not extended; a temp file exists only while
  a transcription handoff is in flight.
- **Showing the `.loft`'s description and channel for the converted file**: the panel is
  mounted by core for `.loft`s; showing it elsewhere is a separate change.
- **The open file page**: it is not made to re-read a replaced file. A viewer with the
  `.loft`'s page open keeps the embed until they reload; the listings refresh through the
  two browser events.
- **Refusing with a retryable error while a scan runs**: chosen against, because a scan
  of a large drive runs for minutes and the caller would only retry; waiting on the drive
  write lock has the same effect without a retry loop.
- **Locking rename, move, copy, upload and trash too**: out of scope; the re-checks of
  step 4 catch their changes made before the publish window.
- **A design artifact**: no new screen.
- **Site names**: none beyond YouTube, Vimeo and SoundCloud in this spec, its tests,
  fixtures, commit messages, PR text or docs.

### Questions for the human

- **Trust fields are kept.** Upload over an existing row resets `trust_tier` to unverified,
  because new material must not inherit a person's vouch. Here the new content is the
  same work. Media Import sets no tier (only a person in the UI and an addon through the
  Internal API `PUT /files/{id}/trust-tier` set one), so its `.loft`s carry the column's
  default, verified, unless the owner changed it; a reset would silently drop every
  converted file out of Ask's verified ranking. Recommendation: keep (as specified).
- **The scan guard is one process-wide lock that waits.** A replace waits for any running
  scan (a first scan of a large library can take minutes), and a scan waits for a publish
  window (milliseconds). A per-drive lock would wait less but fail with `commit_failed`
  whenever another drive's scan holds SQLite's write lock. Refusing with a retryable
  `ReplaceError` while a scan runs needs no change to `scanner.py` (HIGH zone) but makes
  the converting addon retry. Recommendation: the process-wide lock (as specified).
- **Markdown is refused.** Recommendation: refuse; nothing needs it, and the content PUT is
  the Markdown path.
