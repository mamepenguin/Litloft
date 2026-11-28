# Triage: r1

## Trajectory

This run:
- none

Earlier runs:
- none

C findings so far: 0

## Verdict

Verdict: FAIL

Reasons:
- open finding claude-read:CR-1 is bucket A or BLOCKER
- open finding claude-deep:CD-1 is bucket A or BLOCKER

## Read coverage

Product files:
- addons/intelligence/app/indexer.py — partial: Read lines 1770-1897 (handle_files_moved/_apply_moves) in the file; the new `_reopen_empty_loft_stages` and the import hunk read from the diff.; partial: The `_reopen_empty_loft_stages` hunk (236-272) and import hunk through the diff; lines 1800-1897 (`handle_files_moved`/`_apply_moves` and the CLIP re-enqueue) with Read.
- addons/intelligence/app/workers/loft_media.py — full: Read lines 240-858, which contain every changed hunk and their enclosing functions.; full: Read lines 241-850, which hold every changed hunk (`_write`, `_write_candidates`, `_candidates_stage`, `index_loft_media`) with its enclosing function, plus `_fetch` and `_apply_recorded_requests`.
- addons/intelligence/app/workers/whisper.py — full: Read 160-194, 900-1235, 1471-1680, 1940-2049 in the file, plus the 109-115 hunk from the diff; covers every changed hunk and its enclosing function.; partial: Read 160-189, 1112-1231 and 1940-2049. The `index_whisper`, `_persist_transcript` and `_finish_without_segments` hunks only through the diff context.
- addons/media_import/backend/router.py — partial: Read 262-311 (`refresh_loft`, whole changed hunk); the `_title_from_filename` hunk (whole function) through the diff.; partial: Read lines 265-309 (start of refresh_loft including the changed hunk) and 828-845 (_title_from_filename).
- addons/media_import/backend/service.py — partial: Read 52-76 (title cap) and 930-1039 (`_retry_failed_captions` whole, `_fetch_and_update` up to the thumbnail save). The rest of `_fetch_and_update` was not read.; partial: Read lines 925-1124 (_retry_failed_captions in full, _fetch_and_update up to the emit), plus 45-75 and the imports.
- addons/media_import/frontend/ActivityFeed.test.tsx — full: Read the whole file.; partial: Read only the two added test cases from the diff hunk.
- addons/media_import/frontend/ActivityFeed.tsx — full: Read the whole file.
- backend/app/services/atomic_write.py — full: Read the whole file.
- backend/app/services/fileops.py — full: Every changed hunk (imports and the new 1376-1970 block) through the diff. Read 200-600 (reused helpers `resolve_db_path_conflict`, `_rename_thumbnail_owner`, `_serves_subtitles`, `_sidecar_carry_plan`, `_carry_sidecars`), 1560-1620 and 1720-1970 with Read.; full: Read 90-279, 505-579 and 1690-1971 in the file; the new section 1373-1689 read from the diff. Every changed hunk was read.
- backend/app/services/maintenance.py — full: Read the whole file.
- backend/app/services/scanner.py — partial: Read 425-504 (`_serialized_scan` and the start of `_scan_and_register`) and 845-1020 (emits, commit, `scan_drive`); the import hunk through the diff. The middle of `_scan_and_register` was not read.; partial: Read 430-480 (the `_serialized_scan` wrapper and the start of `_scan_and_register`) and 950-1010 (the emit, `scan_drive`); the import hunk from the diff.

Test files:
- addons/intelligence/tests/test_spec_addon_196_converted_file.py — full: New file, read in full from the diff.; full: New file, read in full through the diff.
- addons/media_import/backend/tests/test_spec_addon_195_converted_file.py — full: New file, read in full from the diff.; full: New file, read in full through the diff.
- backend/tests/test_listing_call_inventory.py — full: Read the whole file.; partial: Read only the one-line diff hunk.
- backend/tests/test_spec_core_199_checks.py — full: New file, read in full from the diff.; full: New file, read in full through the diff.
- backend/tests/test_spec_core_199_disk.py — full: New file, read in full from the diff.; full: New file, read in full through the diff.
- backend/tests/test_spec_core_199_failures.py — full: New file, read in full from the diff.; full: New file, read in full through the diff.
- backend/tests/test_spec_core_199_locks.py — full: New file, read in full from the diff.; full: New file, read in full through the diff.
- backend/tests/test_spec_core_199_result.py — full: New file, read in full from the diff.; full: New file, read in full through the diff.
- backend/tests/test_spec_core_199_support.py — full: New file, read in full from the diff.; full: New file, read in full through the diff.

## Unspecified behavior, recorded

- claude-read: A `.loft` fetch that is mid-download when its file is converted still writes scan, frame-read and storyboard rows and closes those stages on the converted file.
  - F1 × I5 = 5, claude-read: Triggered when the converter finishes while Intelligence is fetching the same video. The user sees scene and frame data from the low-res rendition, and the media file is never scanned itself.
  - F2 × I5 = 10, claude-verify: Converting a .loft while Intelligence is fetching its video leaves the converted file with scan, frame-read and storyboard rows taken from the downloaded rendition, and closes those stages, so the native-video reindex the user expects for those stages does not run.
- claude-read: A failure in step 3 (hash or stat of the staged copy) leaves the hidden temporary file and raises a raw exception rather than a ReplaceError.
  - F0 × I3 = 0, claude-read: Needs an I/O error on the drive right after a successful copy. The user sees a hidden leftover file and an unmapped error in the converting addon.
  - F1 × I2 = 2, claude-verify: An I/O error while hashing or stat-ing the staged copy leaves a hidden temporary file and raises a raw exception; the next replace of the same file removes it.
- claude-read: A user regenerate request recorded during a `.loft` fetch is silently dropped when the file is converted before the fetch ends.
  - F0 × I3 = 0, claude-read: Needs a Regenerate click during a fetch that races a conversion. The request vanishes, and the user must click again.
  - F1 × I2 = 2, claude-verify: A regenerate request made during a .loft fetch is dropped when the file is converted, but the conversion reopens the empty stages anyway, so the user rarely notices.
- claude-read: The transcription JobRecord stays `running` when a STT-temp transcription is discarded because the file was converted.
  - F1 × I3 = 3, claude-read: Triggered by a conversion during a cloud or local transcription of a `.loft`. Job history shows a job that never ends.
  - F2 × I3 = 6, claude-verify: A .loft STT-temp transcription discarded because of conversion leaves the job shown as running until a newer job or a restart reaps it.
- claude-read: `sidecar_owner_change` is raised spuriously when a non-subtitle-serving row shares its stem with a serving row that owns a sidecar.
  - F0 × I3 = 0, claude-read: Needs an audio and a video file with the same stem plus a `.vtt`, and a replace of the audio. The replace is refused for no real ownership change.
  - F0 × I4 = 0, claude-verify: This needs a replace of a non-serving row that shares a stem with a serving row that owns a sidecar; the only intended caller converts a .loft, which always serves, so ordinary use does not reach it.
- claude-read: The scan emits `scan.complete` to synchronous addon listeners while still holding the scan write lock, so a replace waiting for the publish window also waits for those listeners.
  - F3 × I1 = 3, claude-read: Every scan that overlaps a replace. The replace takes slightly longer, with no visible error.
  - F3 × I1 = 3, claude-verify: A replace that coincides with a scan waits a little longer while the scan's synchronous hook deliveries finish; the user sees nothing beyond a short delay.
- claude-read: An exception after the commit (`cleanup_heic_cache`, `_carry_sidecars`, `db.refresh`) escapes after the replace has succeeded, and no `files.moved`/`files.updated` event is emitted.
  - F0 × I4 = 0, claude-read: Needs an unexpected error in best-effort post-commit work. Listings and Intelligence miss the change until the next drift repair or scan.
  - F0 × I4 = 0, claude-verify: _rename_thumbnail_owner and thumbnail generation swallow their errors (fileops.py:248-253, 1948-1954); only a rare raise from heic cache cleanup, the sidecar move or db.refresh would skip the events, which ordinary use does not trigger.
- claude-read: The temporary and backup names add about 35-40 bytes to the filename, so a final name that fits in 255 bytes can still fail with `copy_refused` (ENAMETOOLONG) or `write_failed`.
  - F0 × I3 = 0, claude-read: Only for user-named files near the byte limit. Media Import's own names are capped at 200 bytes. The user sees a permanent refusal for a name that is valid.
  - F1 × I3 = 3, claude-verify: The temporary name adds '.' plus 21 bytes of infix plus the 36-byte id (about 58 bytes), so a long multi-byte title near the 255-byte limit fails with copy_refused although a plain rename would succeed.
- claude-deep: A scan holds the process-wide scan write lock after its commit as well, while it delivers `files.purged` and `scan.complete` through synchronous `emit_sync` HTTP posts (5 s timeout per listener) and counts rows, so a replace's publish window waits for those hook deliveries too.
  - F3 × I1 = 3, claude-deep: Any replace that starts near the end of a scan is delayed by up to a few seconds per unreachable addon listener; the user sees only a slower conversion.
  - F3 × I1 = 3, claude-verify: A replace waits for a concurrent scan's post-commit hook deliveries before publishing, which is only a short delay.
- claude-deep: A `.loft` STT-temp transcription skipped by the new mime guard leaves its JobRecord in status `running`, so the per-file processing view shows the transcript as running until a newer job or a restart replaces it.
  - F1 × I2 = 2, claude-deep: It needs a conversion while the `.loft`'s provider transcription is in flight; the user sees a stale 'running' transcript state for that file.
  - F2 × I3 = 6, claude-verify: After a conversion during STT-temp transcription, the per-file processing view shows the transcript as running until a newer job or the startup reaper replaces the row.
- claude-deep: After a successful commit, the rest of the call is post-commit work: sidecar carry, thumbnail generation, `emit_sync` and `db.refresh(current)`. If any of it raises, the exception reaches the caller as a non-`ReplaceError`, although the replace already stood.
  - F0 × I3 = 0, claude-deep: It needs a database or filesystem failure right after the commit; the calling addon would record a failed job for a file that was actually converted.
  - F0 × I4 = 0, claude-verify: The thumbnail and pointer steps already swallow errors; the other post-commit steps raise only on unusual I/O or database errors outside ordinary use.
- claude-deep: The per-file-id lock dictionary `_file_locks` gains one `threading.Lock` per file id ever replaced and never removes it.
  - F1 × I1 = 1, claude-deep: Memory grows by one small object per converted file for the life of the process; nothing is visible to the user.
  - F10 × I1 = 10, claude-verify: Every replaced file id adds one small Lock that is never freed, which is harmless memory growth for a personal library.

## Findings

A: 2
B: 12
C: 0

### claude-deep:CD-1 — bucket A, MEDIUM, open

Claim: The `.loft` mime guard of SPEC-ADDON-196 covers `_write`, `_write_candidates` and the whisper `.loft` stores, but not three stores that `index_loft_media` reaches. Those are the frame scan store, the frame read store and the storyboard store. So a `.loft` task whose write runs after the `.loft` → media sync still adds rows and closes reopened stages.
Impact: Suppose the conversion's `files.moved` sync lands while a `.loft` fetch is in its yt-dlp lookup or its rendition download/decode. The fetch then writes the YouTube storyboard's CLIP rows and sets `clip_indexed` true. It also writes a `video_frame_scans` row with `frame_scan_indexed` true, and frame-text rows with `frame_ocr_read`/`frame_ocr_indexed` true. These go onto a file whose stages the sync had just reopened. The converted file then keeps scene CLIP from low-resolution storyboard tiles, and a scan/frame read from the remote rendition. Its own media file is never read for those stages, because they now have content and stay closed. Only the next `_write` raises `_NoLongerALoft`, after these stores have committed.
Evidence: addons/intelligence/app/workers/loft_media.py:672 calls `_storyboard_step` after the lookup; clip.py:1128-1142 (`index_storyboard`) stores clip embeddings and sets `clip_indexed = True` with no mime check. loft_media.py:756 and 768 call `index_frame_scan`/`index_frame_ocr` with `source_path`. frame_scan.py:208-209 skips the mime branch when `source_path` is given, and frame_scan.py:159-180 (`_store`) checks only `active` before adding `VideoFrameScan` and setting `frame_scan_indexed = True`. frame_ocr.py:528-547 (`_store_read`) does the same for `VideoFrameText` and `frame_ocr_read`. None of frame_scan.py, frame_ocr.py or clip.py is in the diff, although the spec's step 4 of SPEC-ADDON-196 names 'the stores of the scan, the frame read and the small pictures' rows'.
Repro: not_reproduced. Mutation-style reasoning: in test_spec_addon_196_i37_a_loft_fetch_after_the_sync_writes_nothing, move the `world.set(... mime_type=VIDEO_MIME ...)` from the `read_loft` stub into a stub of `youtube_source.run_lookup` or `index_frame_scan`. The storyboard or scan rows and flags would then be written, and `world.flags(FILE_ID)` / `world.scan_rows(FILE_ID)` would no longer match. The existing test only lands the sync before the first `_write`, so it cannot see this path.
Introduced: introduced
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> Pass a 'require `.loft` mime' flag (or the expected mime) into `index_frame_scan`/`index_frame_ocr` when `source_path` is given, and into `index_storyboard` from `_storyboard_step`. Check it inside each store's transaction, as `_write_candidates` does. Add an I37 test that lands the sync during the lookup and during the scan.

</details>

### claude-read:CR-1 — bucket A, MEDIUM, open

Claim: A running `.loft` fetch whose file is converted after its first guarded `_write` still writes the scan, the frame read and the storyboard scene rows, and closes `frame_scan_indexed`, `frame_ocr_read` and `clip_indexed` on the converted file, because those stores live in frame_scan.py, frame_ocr.py and clip.py, which the change does not guard.
Impact: A conversion that lands while Intelligence is looking up or downloading the `.loft`'s rendition leaves the media file's empty stages closed. They hold content from the low-resolution rendition, or from the storyboard tiles, and are not read from the media file. Nothing reports this; the reopen of I29 is undone.
Evidence: loft_media.py:625 `_write(file_id, {"loft_source": ...})` is the last guarded write before the slow steps. After it, `_storyboard_step` (loft_media.py:672) calls clip.py `index_storyboard`, which at clip.py:1128-1142 deletes and rewrites clip embeddings and sets `f.clip_indexed = True` with no mime check. `index_frame_scan(..., source_path=...)` at loft_media.py:756 takes the `source_path` branch at frame_scan.py:208, which skips the LOFT_MIME branch, and `_store` (frame_scan.py:152-181) replaces `video_frame_scans` and sets `frame_scan_indexed = True` with no mime check. `index_frame_ocr` reaches `_store_read` (frame_ocr.py:527-550), which sets `frame_ocr_read = True` with no mime check. Only the trailing `_write`/`_count_failure` at loft_media.py:792/794 raises `_NoLongerALoft`, after these stores have committed.
Repro: not_reproduced. Mutation reasoning: in test_spec_addon_196_i37_a_loft_fetch_after_the_sync_writes_nothing, move the `world.set(mime_type=VIDEO_MIME)` from the patched `read_loft` into a patched `youtube_source.run_lookup` or `download_rendition`. The `_write` at loft_media.py:625 then passes, the scan stage runs, and `world.flags`/`world.scan_rows` would show a closed scan with rows. The only I37 fetch test places the sync inside `read_loft`, so the current suite cannot catch this.
Introduced: introduced
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> Pass a `require_loft_mime` flag (or check `row.mime_type == LOFT_MIME` when `source_path` is given) into frame_scan `_store`, frame_ocr `_store_read` and clip `index_storyboard`/`_close_scene_leg`, raising or returning without a write when the row is no longer a `.loft`. Add I37 tests with the sync placed during lookup and during download.

</details>

### claude-deep:CD-4 — bucket B, LOW, open

Claim: whisper.py's change reaches functions that the native transcription path shares and that the touch points do not name: `_do_transcribe_and_index`, `_persist_transcript`, `_finish_without_segments` and `_flag_loft_indexed`. When `_persist_transcript` raises `_NoLongerALoft`, the JobRecord that `_do_transcribe_and_index` inserted as `running` is never finished.
Impact: Suppose a converted file's `.loft` STT-temp transcription finishes after the sync. Intelligence's per-file processing view (`_transcript_stage`) then shows the transcript as 'running'. This lasts until a newer transcription job for that file is inserted (the reopened whisper stage's native run on the next sweep) or until a restart marks orphaned running jobs failed. The native path is unaffected: `require_loft_mime` defaults to False.
Evidence: addons/intelligence/app/workers/whisper.py:1137 inserts a `running` JobRecord. 1209-1216 calls `_persist_transcript(..., require_loft_mime=...)`, which at ~1520 calls `_skip_no_longer_loft` inside its transaction. The exception propagates to `index_whisper`'s `except _NoLongerALoft: return False` with no `_finish_job_*` call. routers/files.py:137-138 reports state 'running' when the latest job is running.
Repro: not_reproduced. The sync must land while a provider transcription of the `.loft`'s STT temp audio is in flight.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> In `index_whisper`'s `except _NoLongerALoft`, mark the job skipped (as `_mark_job_skipped_corrected` does). Alternatively, raise before `_insert_running_job` when the mime has already changed.

</details>

### claude-deep:CD-6 — bucket B, LOW, open

Claim: `_replace_owner_changes` removes the old stem from the 'after' stems even when the replaced row does not itself serve subtitles. A same-stem serving row's ownership then disappears from the computation, and the call is wrongly refused with `sidecar_owner_change`.
Impact: Example folder: an audio row `Talk.m4a` beside a video `Talk.mp4` that owns `Talk.vtt`. A replace of `Talk.m4a` that keeps it audio is refused as if `Talk.vtt` would lose its owner, although `Talk.mp4` keeps it. Nothing changes on disk or in the database. The only planned caller starts from a `.loft`, which serves subtitles, so the converting addon does not reach this.
Evidence: backend/app/services/fileops.py:1576-1581. `before` comes from `index.stem_counts`, which holds only serving rows (subtitle.py:226-236 `serving_stems`). `after.remove(old_stem)` runs unconditionally, so it removes another row's instance of the stem when the replaced row does not serve.
Repro: not_reproduced; reasoned from the code path above.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Remove `old_stem` from `after` only when the current row serves subtitles (`_serves_subtitles(file)`).

</details>

### claude-read:CR-2 — bucket B, LOW, open

Claim: The diff changes `backend/tests/test_listing_call_inventory.py` (a new INVENTORY entry for `_require_drive_available`'s `os.scandir`), and that file is not in the touch-point list.
Impact: The listing-call inventory is a guard test. A reviewer who checks only the declared touch points would not see that the change widened what the inventory allows.
Evidence: diff: backend/tests/test_listing_call_inventory.py:27 adds `("app/services/fileops.py", "_require_drive_available", "os.scandir"): (1, LISTING_ONLY)`. The touch points name no listing-inventory test.
Repro: Compare the touch-point list with the diff's file list. This test file is modified and not named.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:CR-6 — bucket B, LOW, open

Claim: Step 3 runs between the copy and the publish window, outside any cleanup. If one of its calls raises (`temporary.stat`, `compute_file_hash`, or another probe that raises instead of returning None), the hidden temporary file stays in the folder and a non-`ReplaceError` exception escapes.
Impact: A read error on the drive (for example NFS) while hashing the staged copy leaves a hidden `.Title.mp4.litloft-replace-tmp-<id>` occupying space until the next call for the same id. The caller gets a raw OSError, which the spec calls a bug, and cannot map it to retry codes.
Evidence: fileops.py:1763-1791: `_stage_new_content` returns, then `refine_classification_with_probe`, `temporary.stat()`, `compute_file_hash(temporary)` and the probes run before `scan_write_lock.acquire()` at 1793. The try/except that unlinks `temporary` starts at 1799.
Repro: not_reproduced. Mutation: patch `app.services.fileops.compute_file_hash` to raise OSError(EIO). The call raises OSError, and `hidden_replace_leftovers(env.drive_dir)` returns the temp name. No test covers this.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Wrap step 3 in try/except BaseException that unlinks `temporary` and maps OSError to `ReplaceError('copy_failed')`.

</details>

### claude-read:CR-7 — bucket B, LOW, open

Claim: `_replace_owner_changes` always removes `old_stem` from the serving stems, even when the old row does not serve subtitles. When another serving row shares that stem, the after-state is wrong and the call is refused with `sidecar_owner_change` although no ownership changes.
Impact: Example: an audio `Title.m4a` beside `Title.mp4` and its `Title.vtt`. Replacing the audio with another audio file is refused permanently, even though the video keeps its subtitle.
Evidence: fileops.py `_replace_owner_changes`: `after = list(before); if old_stem in after: after.remove(old_stem)` with no check of whether the old row is itself in `stem_counts`. For `Title.vtt`, `owner_before='Title'` and `owner_after=None` (new type not serving), so it is listed as changed.
Repro: not_reproduced. Seed `Title.mp4` (video), `Title.m4a` (audio) and `Title.vtt`, then replace the `Title.m4a` row with `Other.m4a`. Expected by the code: ReplaceError `sidecar_owner_change`.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Remove `old_stem` from `after` only when `_serves_subtitles(file)` is true for the old row.

</details>

### claude-read:CR-8 — bucket B, LOW, open

Claim: When `_persist_transcript` or `_finish_without_segments` raises `_NoLongerALoft` in the STT-temp branch, the `JobRecord` inserted as `running` by `_do_transcribe_and_index` is never finished.
Impact: A converted file can keep a transcription job in the `running` state in the job history and in processing status, with no terminal state.
Evidence: whisper.py:1137 `_insert_running_job`. whisper.py:1520-1521 raises before the record update at 1623-1626. whisper.py:1044-1045 `except _NoLongerALoft: return False` does not close the job.
Repro: not_reproduced. In the I37 STT-temp scenario, query `job_records` after `index_whisper`: the expected status is `running`.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-deep:CD-2 — bucket B, INFO, open

Claim: The diff edits `backend/tests/test_listing_call_inventory.py`, which is not in the touch-point list. It adds a classification entry for a new `os.scandir` call in `fileops._require_drive_available`.
Impact: No user impact. The inventory is a guard test, and editing it is how a new listing call is admitted. The entry is classified `listing-only`, which matches the call: it only tests that the drive root can be listed and compares no stored name. A reader of the touch-point list would not expect a guard inventory to change.
Evidence: backend/tests/test_listing_call_inventory.py:27 adds `("app/services/fileops.py", "_require_drive_available", "os.scandir"): (1, LISTING_ONLY)`. backend/app/services/fileops.py `_require_drive_available` runs `with os.scandir(drive_path): pass` only to detect an unlistable root.
Repro: Read the diff hunk against the touch-point list; no list entry names this file.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-deep:CD-3 — bucket B, INFO, open

Claim: The touch-point list names one test module, `backend/tests/test_spec_core_199_replace_file_content.py`. The diff instead adds six differently named modules (`test_spec_core_199_checks/disk/failures/locks/result/support.py`), and the named file does not exist.
Impact: No user impact. A reader following the touch-point list to find the SPEC-CORE-199 tests finds no file. `test_spec_core_199_support.py` is a fixture/harness module whose name starts with `test_`, so pytest collects it, but it holds no tests.
Evidence: The touch points in docs/specs/replace-file-content.md list `Tests: backend/tests/test_spec_core_199_replace_file_content.py (new)`. The diff adds backend/tests/test_spec_core_199_{checks,disk,failures,locks,result,support}.py.
Repro: Compare the touch-point list with the diff's new files.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-deep:CD-5 — bucket B, INFO, open

Claim: `replace_file_content` uses diskpath functions and a subtitle rule other than those its touch points name. It calls `resolve_on_disk`, `resolve_parent` and `AmbiguousPath`, not the listed `existing_or_409`/`new_or_409`. It also adds `_serves_subtitles_types`, a third copy of the 'video or `.loft` mime serves subtitles' rule, where the touch points say it reuses `_serves_subtitles`.
Impact: No current user impact; the copies agree today. If someone changes the rule in `subtitle.serves_subtitles` or `fileops._serves_subtitles` (for example, to let audio serve subtitles), `_replace_owner_changes` keeps the old rule. A replace would then refuse or allow sidecar ownership changes differently from rename.
Evidence: backend/app/services/fileops.py:1446 `_serves_subtitles_types` duplicates fileops.py:511-512 `_serves_subtitles` and subtitle.py:84 `serves_subtitles`. `_existing_file_on_disk` and `_final_path` call `resolve_on_disk(..., strict=True)` and `resolve_parent(..., strict=True)`.
Repro: Read the new helpers against the touch-point list.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:CR-3 — bucket B, INFO, open

Claim: The touch points name a single test module, `backend/tests/test_spec_core_199_replace_file_content.py`. The diff does not add it and instead adds six differently named modules (`test_spec_core_199_checks.py`, `_disk.py`, `_failures.py`, `_locks.py`, `_result.py`, `_support.py`).
Impact: A traceability check that looks for the declared test path finds nothing, and the support module (`test_spec_core_199_support.py`) holds fixtures under a `test_` name that pytest also collects.
Evidence: Touch points: 'Tests: backend/tests/test_spec_core_199_replace_file_content.py (new)'. The diff adds the six files listed and not that one.
Repro: Glob backend/tests/test_spec_core_199_*.py and compare with the touch-point line.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:CR-4 — bucket B, INFO, open

Claim: `replace_file_content` reaches core helpers the touch points do not list: `diskpath.resolve_on_disk`, `diskpath.resolve_parent` and `AmbiguousPath`, `filetype.LOFT_MIME_TYPE`, `thumbnail.remove_thumbnail_quietly`, `heic.is_heic_mime`/`is_heic_file`, and `tagops.cleanup_orphan_tags` through `resolve_db_path_conflict`. The listed `existing_or_409`, `new_or_409` and `_serves_subtitles` are not called by the new code, which uses a new `_serves_subtitles_types` instead.
Impact: A reader who checks the declared helpers for regressions would check the wrong set. `resolve_parent(strict=True)` decides `ambiguous_path` and `outside_drive` for the final path and is not on the list.
Evidence: fileops.py imports at the diff head (`AmbiguousPath`, `resolve_on_disk`, `resolve_parent`, `LOFT_MIME_TYPE`, `is_heic_file`, `is_heic_mime`). `_existing_file_on_disk` and `_final_path` call them. `_serves_subtitles_types` is defined at fileops.py:1446.
Repro: Grep the new section of fileops.py for imported names and compare with the touch-point list.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:CR-5 — bucket B, INFO, open

Claim: In Intelligence, the diff changes functions shared with the native transcription path (`_do_transcribe_and_index`, `_persist_transcript`, `_finish_without_segments`, each with a new `require_loft_mime` keyword) and loft_media's `_candidates_stage`, `index_loft_media` and `_apply_recorded_requests` handling. The touch points scope whisper.py to 'the `.loft` branch of `index_whisper`'.
Impact: Native-video transcription now runs through the edited `_persist_transcript`/`_finish_without_segments`, which the touch points present as `.loft`-only. A regression there would affect every transcription. When `_apply_recorded_requests` catches `_NoLongerALoft`, it drops a user's regenerate request recorded during the fetch.
Evidence: whisper.py:1113-1120 and 1471-1478: shared signatures changed. whisper.py:1645-1660. loft_media.py:496-498, 561-570: `_apply_recorded_requests` -> `_write` raises -> `requeue = False`, so the recorded 'clip'/'frame_ocr' request is popped from `_REQUESTED_DURING_RUN` and never applied.
Repro: Read loft_media.py:828-843 together with 561-570: `_REQUESTED_DURING_RUN.pop` happens before `_write` raises.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

## Not verified

- claude-deep: That the checked-out addon trees under addons/intelligence and addons/media_import are at the pointer SHAs 218ebcb and 95d1a6a, and that those SHAs are reachable from the addon repositories' tracked branches (no git access; .gitmodules sets no branch).
- claude-deep: `extract_exif`'s return shape against `FileExif(file_id=row.id, **exif)` in `_write_replaced_row`, and SQLAlchemy's handling of deleting and re-adding the same `file_exif` primary key in one flush.
- claude-deep: `plan_sidecar_carry` internals for a stem-changing replace to a non-serving type when no sidecar is owned (whether it can raise `subtitle_owner_change` where `_replace_owner_changes` returned nothing).
- claude-deep: `refine_classification_with_probe`, `read_image_dimensions` and `extract_exif` on a temporary file whose suffix is `.litloft-replace-tmp-<id>`: I did not confirm that none of them branch on the path suffix.
- claude-deep: Lines 1-240 of loft_media.py, whisper.py outside the ranges listed in coverage, and the rest of `_fetch_and_update` after service.py:1039.
- claude-deep: That a reconcile drift repair for a same-name replace runs the reopen with the indexed row's stored mime still the `.loft` mime (I only read the code path, not the drift detector).
- claude-read: Did not run any tests. All observations are from reading.
- claude-read: Did not read clip.py `_close_scene_leg` or frame_ocr.py 737-790 in full. The claim that they lack a mime guard is inferred from the store bodies read.
- claude-read: Did not check whether the app's own SQLAlchemy engine (backend/app/database.py) settings change what the publish-window `populate_existing` re-read sees, compared with the WAL test harness.
- claude-read: Did not read the full body of `_scan_and_register` to confirm where its commit sits relative to the `scan.complete` emit.
- claude-read: Did not verify that `extract_exif`'s returned keys all match `FileExif` columns.
- claude-read: Did not read docs/process/spec-and-design.md or the full rules files; only grepped them.
- claude-verify: No git access: all claims about what the diff changed rest on the state at HEAD of the worktree, not on a diff against origin/develop.
- claude-verify: Whether the addon submodule checkouts match the commit's submodule pointers.
- claude-verify: Whether compute_file_hash, refine_classification_with_probe, read_image_dimensions, extract_exif and the probe helpers raise or swallow errors.
- claude-verify: _flag_loft_indexed in whisper.py was not read.
- claude-verify: No test was run or read.

TOTAL: 14 findings
