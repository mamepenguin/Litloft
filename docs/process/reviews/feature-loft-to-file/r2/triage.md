# Triage: r2

## Warnings

- R-5 ran at 63813bf2d55ac6c0d2195adfb9879a0cfb561921, and these files changed since: backend/app/services/fileops.py; run R-5 again if any of them changes what a user sees

## Trajectory

This run:
- claude-deep: Yes, the design is being patched. r1 added the `_NoLongerALoft` guard to `_write`, `_write_candidates` and the whisper `.loft` stores, each with a matching `except _NoLongerALoft` at the task boundary. Fix 932d5439c adds a second cleanup branch for step 3, in the same shape as the publish window's `except BaseException` (unlink the temporary, map to ReplaceError), and one more condition in `_replace_owner_changes`. Fix ab3417fc5 repeats r1's guard pattern in three more modules: a `require_loft_mime` keyword, an in-transaction mime check, and an `except _NoLongerALoft: raise` ahead of every broad except in clip, frame_scan, frame_ocr and the `_fetch`/`_storyboard_step` callers. It also adds a new job terminal state, `skipped`/NoLongerALoft. One thing was removed: the duplicate `_NoLongerALoft` definition in loft_media.py, now imported from whisper.py.
- claude-read: Yes, the design is being patched. Round r1's fixes repeat a pattern the original change already added. The original change put a `.loft` mime check plus a `_NoLongerALoft` raise into loft_media `_write`/`_write_candidates` and the whisper stores. Commit ab3417fc threads the same check through three more modules, as a `require_loft_mime` keyword on frame_scan, frame_ocr and clip, with a re-raise at every broad `except` on the way. It also adds a new state, JobRecord `skipped`/`NoLongerALoft`, for the path the first round's raise left open. The CLIP worker's own `.loft` storyboard leg is still unguarded (CR2-2), so the store-by-store predicate looks likely to need yet another round. Commit 932d5439 likewise adds a branch: a try/except around step 3 that maps every describe failure to `copy_failed`, and a `serves_old` condition in `_replace_owner_changes` whose neighbouring carried-name branch still misattributes ownership (CR2-1). One thing was removed: the duplicate `_NoLongerALoft`/`_skip_no_longer_loft` definitions in loft_media.py, now shared from whisper.py.

Earlier runs:
- none

C findings so far: 0

## Verdict

Verdict: FAIL

Reasons:
- open finding claude-read:CR2-1 is bucket A or BLOCKER

## Read coverage

Product files:
- addons/intelligence/app/indexer.py — partial: Only the diff hunks (`_reopen_empty_loft_stages` and the `handle_files_moved` call site); unchanged since r1.; partial: Read only the diff hunks (the import and `_reopen_empty_loft_stages`, and the call site in `_apply_moves`); the rest of `handle_files_moved` was not opened this round.
- addons/intelligence/app/workers/clip.py — full: Read lines 995-1169, which hold every changed hunk (`_close_scene_leg`, `index_storyboard`) with its enclosing function and the CLIP leg callers; the import hunk was read from the diff.; partial: Read lines 1030-1167 (`_close_scene_leg`, `_storyboard_definite`, `candidates_gate_holds`, `_index_youtube_storyboard`, `index_storyboard`), which hold every changed hunk except the import line, which I read in the diff.
- addons/intelligence/app/workers/frame_ocr.py — full: Read lines 555-871 (`_build_rows`, `_reread`, `index_frame_ocr` whole); `_store_read` and the import hunk were read from the diff.; partial: Read lines 655-869 (`_reread`, `index_frame_ocr`); `_store_read` and `_build_rows` hunks through the diff plus grep of the guard lines.
- addons/intelligence/app/workers/frame_scan.py — full: Read lines 150-294 (`_store`, `index_frame_scan` whole); the import hunk was read from the diff.; partial: Read lines 150-294 (`_store`, `index_frame_scan`) in full; the import hunk through the diff.
- addons/intelligence/app/workers/loft_media.py — full: Read lines 248-327 and 540-859, which cover `_write`, `_storyboard_step`, `index_loft_media`, `_fetch` and `_apply_recorded_requests`; the import and `_candidates_stage` hunks were read from the diff.; partial: Read lines 245-863 (`_write` through `_apply_recorded_requests`), which hold every changed hunk except the import hunk, which I read in the diff.
- addons/intelligence/app/workers/whisper.py — partial: Read lines 1110-1229 and 1960-2039; the other hunks (`_NoLongerALoft`, `_mark_loft_stt_temp_consumed`, `index_whisper`, `_persist_transcript`, `_finish_without_segments`, `_finish_job_skipped_no_longer_loft`) were read from the diff only.; partial: Read lines 1130-1239 (`_do_transcribe_and_index`); the other hunks (109-115, 165-189, 930-1046, 1290-1305, 1489-1537, 1662-1676, 1960-2043) through the diff and grep.
- addons/media_import/backend/router.py — partial: Only the diff hunks (`refresh_loft` mime check, `_title_from_filename`); unchanged since r1.; partial: Read the two diff hunks (`refresh_loft` mime check, `_title_from_filename`) only.
- addons/media_import/backend/service.py — partial: Only the diff hunks (`_retry_failed_captions` query, `_fetch_and_update` guards); unchanged since r1.; partial: Read the two diff hunks (`_retry_failed_captions` query, `_fetch_and_update` guards) only.
- addons/media_import/frontend/ActivityFeed.test.tsx — partial: Only the diff hunk with the two added tests.; partial: Read only the two added test cases in the diff.
- addons/media_import/frontend/ActivityFeed.tsx — partial: Only the diff hunks (`trimExtension` and its use).; partial: Read the diff hunks (`trimExtension` and its use) only.
- backend/app/services/atomic_write.py — full: Every changed hunk was read from the diff, including the four new functions whole.; partial: Only the diff hunk (four new functions and the docstring); unchanged by the fix commits.
- backend/app/services/fileops.py — full: Read the whole new block from the diff, plus lines 511-555 and 1446-1619 in the file (`_serves_subtitles`, `_sidecar_carry_plan`, the new helpers, `_replace_owner_changes`).; partial: The full new section through the diff; read lines 505-584 (`_serves_subtitles`, `_sidecar_carry_plan`) and 1560-1608 (`_replace_owner_changes`) in the file.
- backend/app/services/maintenance.py — full: Read the only hunk (the scan write lock) from the diff.; partial: Only the diff hunk (`scan_write_lock`).
- backend/app/services/scanner.py — full: Read the changed hunks from the diff: the import and `_serialized_scan` whole, with the decorator on `_scan_and_register`.; partial: Only the diff hunks (`_serialized_scan` wrapper and import).

Test files:
- addons/intelligence/tests/test_spec_addon_196_converted_file.py — full: New file, read in full from the diff, including the r1 additions.; full: Read in full through the diff, including the r1-fix additions.
- addons/media_import/backend/tests/test_spec_addon_195_converted_file.py — full: New file, read in full from the diff.; full: New file, read in full through the diff.
- backend/tests/test_listing_call_inventory.py — partial: Only the one-line diff hunk.; partial: Read only the one-line diff hunk.
- backend/tests/test_spec_core_199_checks.py — full: New file, read in full from the diff.; full: New file, read in full through the diff.
- backend/tests/test_spec_core_199_disk.py — full: New file, read in full from the diff.; full: New file, read in full through the diff.
- backend/tests/test_spec_core_199_failures.py — full: New file, read in full from the diff.; full: New file, read in full through the diff, including the step-3 tests.
- backend/tests/test_spec_core_199_locks.py — full: New file, read in full from the diff.; full: New file, read in full through the diff.
- backend/tests/test_spec_core_199_result.py — full: New file, read in full from the diff.; full: New file, read in full through the diff.
- backend/tests/test_spec_core_199_support.py — full: New file, read in full from the diff.; full: New file, read in full through the diff.

## Unspecified behavior, recorded

- claude-read: A failure while describing the staged copy (probe, hash, stat, or an unexpected exception from a probe helper) is reported as `copy_failed`, which the docs call retryable, although the copy itself succeeded.
  - F0 × I2 = 0, claude-read: Needs a hash or probe helper to raise on a just-copied file; the converting addon would retry with the same arguments, which is harmless.
  - F1 × I2 = 2, claude-verify: A probe, hash or stat failure on the staged copy, which is rare because the probes mostly return None, is reported as retryable copy_failed, so a retry fails the same way and the user sees a repeated error.
- claude-read: Step 3's `except BaseException` turns a KeyboardInterrupt or SystemExit raised during the probes into `ReplaceError` `copy_failed`, so the interrupt does not propagate.
  - F0 × I2 = 0, claude-read: Only on process shutdown during a probe; the worker thread swallows the shutdown signal for that call.
  - F0 × I2 = 0, claude-verify: Needs an interrupt or SystemExit at the exact moment of the step-3 probes. The server then sees a ReplaceError instead of the interrupt propagating.
- claude-read: A CLIP task's own `.loft` storyboard leg that overlaps the conversion closes the reopened `clip_indexed` with storyboard tiles (CR2-2).
  - F1 × I5 = 5, claude-read: A conversion lands while Intelligence's CLIP leg is looking up the same YouTube video; the converted file keeps low-resolution storyboard scenes and is never scanned for its own scene frames.
  - F1 × I5 = 5, claude-verify: A CLIP .loft storyboard lookup that is in flight when the user converts the file closes clip_indexed with storyboard tiles, so the converted video's own frames are never CLIP-indexed and visual search silently uses the low-resolution tiles.
- claude-read: A `.loft` fetch overtaken by a conversion during its scan or frame read returns without calling `_note_result` or discarding `_OCR_REQUESTED`, so the run-of-refusals tracking and the OCR request set keep their state from before the fetch.
  - F1 × I1 = 1, claude-read: Only after a conversion during an in-flight fetch; the user sees nothing beyond possible backlog bookkeeping drift.
  - F1 × I2 = 2, claude-verify: A .loft fetch overtaken by conversion leaves the refusal-run counter and OCR request set stale. This only affects in-memory scheduling heuristics until restart.
- claude-read: A transcription discarded by a conversion is recorded as JobRecord status `skipped` with error_class `NoLongerALoft`; the spec names no job state for it.
  - F1 × I1 = 1, claude-read: After a conversion during a `.loft` STT-temp transcription, job history shows a skipped job instead of a running one.
  - F1 × I1 = 1, claude-verify: A transcription discarded by a conversion appears in the job list as skipped/NoLongerALoft, a harmless and accurate label.
- claude-deep: A step-3 failure that is not an OSError (a probe or classification bug) is reported as the retryable `copy_failed`.
  - F0 × I3 = 0, claude-deep: It needs a deterministic exception from a probe helper on a particular file; the converting addon would retry the copy repeatedly instead of surfacing the bug.
  - F1 × I2 = 2, claude-verify: A non-I/O bug in classification or probing during step 3 is labelled retryable copy_failed, which misleads a retrying caller but changes no data.
- claude-deep: A `.loft` transcription overtaken by a conversion now ends its JobRecord with status `skipped` and error_class `NoLongerALoft`, a terminal state the spec does not name.
  - F1 × I1 = 1, claude-deep: A conversion during an in-flight `.loft` STT transcription; the job history shows a skipped job rather than a stuck running one.
  - F1 × I1 = 1, claude-verify: A .loft transcription overtaken by conversion ends as skipped/NoLongerALoft in the job history, an unlisted but harmless terminal state.
- claude-deep: A user's regenerate request recorded during a `.loft` fetch is still dropped when the file is converted before the fetch ends (`_apply_recorded_requests` pops the request, then `_write` raises).
  - F1 × I2 = 2, claude-deep: A Regenerate click during a fetch that races a conversion; the reopen of empty stages usually covers it, otherwise the user clicks again.
  - F1 × I2 = 2, claude-verify: A regenerate request the user made during a .loft fetch is dropped when the file is converted before the fetch ends, so the user has to request again if the request still applies.

## Findings

A: 1
B: 2
C: 0

### claude-read:CR2-1 — bucket A, LOW, open

Claim: `_replace_owner_changes` rewrites a sidecar's name as "carried" whenever its owner stem equals the old stem. It does this even when the old row serves no subtitles, which means the sidecar belongs to another row with the same stem. A new, longer stem can therefore take that other row's sidecar without a refusal.
Impact: Take a folder with `Title.m4a` (audio), `Title.mp4` (video) and `Title.ja.vtt` (the video's Japanese subtitle). Replacing the audio row with `Title.ja.mp4` succeeds. Afterwards `Title.ja.vtt` is served as the replaced row's default subtitle and no longer as `Title.mp4`'s Japanese track, and nothing reports it.
Evidence: backend/app/services/fileops.py:1574-1604. With serves_old False, `after` keeps `Title` (line 1581) and gains `Title.ja`. For `Title.ja.vtt`, `owner_before` is `Title`, which equals old_stem, so line 1592-1598 rewrites the name as `Title.ja.ja.vtt`. `owner_stem` then gives `Title.ja` (subtitle.py:97-116, language candidate). `stays_with_this_row` is True (line 1600-1602), so the sidecar is not listed. `_sidecar_carry_plan` returns [] for a non-serving row (fileops.py:524-525), so nothing is carried. After the commit, `owner_stem('Title.ja.vtt', ['Title','Title.ja'])` is `Title.ja`, the full base, which is the replaced row.
Repro: not_reproduced. Seed `Title.mp4` (video), `Title.m4a` (audio) and `a/Title.ja.vtt`, then call `replace_file_content(audio.id, ..., 'Title.ja.mp4')`. Reading the code, the call succeeds and `owner_stem('Title.ja.vtt', serving_stems(...))` becomes `Title.ja`. No test covers a non-serving old row whose new stem is a prefix-extension of another row's stem.
Introduced: introduced
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> Apply the carried-name rewrite and `stays_with_this_row` only when `serves_old` is true. Then a non-serving row's new stem is judged on the real sidecar names. Add the `Title.ja.mp4` case to the I25 tests.

</details>

### claude-deep:CD2-1 — bucket B, LOW, open

Claim: The new step-3 handler in `_replace_file_content` catches `BaseException` and turns every non-OSError, including a deterministic programming error and `KeyboardInterrupt`/`SystemExit`, into `ReplaceError('copy_failed')`, the code the documented contract tells callers to retry.
Impact: Suppose a probe helper or `refine_classification_with_probe` raises deterministically for a given file, for example a `ValueError` on a malformed container header. The converting addon then sees `copy_failed`, which `docs/ADDON-DEVELOPMENT.md` lists as worth retrying, and retries the same arguments forever. Each attempt copies the whole file again before it fails. The original exception survives only as `__cause__`.
Evidence: backend/app/services/fileops.py, `_replace_file_content` step 3 (commit 932d5439c): `except BaseException as exc: ... if isinstance(exc, OSError): raise ReplaceError('copy_failed', ...)` followed by an unconditional `raise ReplaceError('copy_failed', 'The staged copy could not be described: ...')`. test_spec_core_199_failures.py `test_i10_i33_a_step_3_failure_...[unexpected]` asserts only `type is ReplaceError` and `__cause__` is RuntimeError, so the retryable code is never asserted against a non-I/O failure.
Repro: not_reproduced. Reasoned from the code: inject `RuntimeError` into `refine_classification_with_probe`, as the existing `unexpected` parametrisation does. The call raises `ReplaceError` with code `copy_failed`.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Catch `Exception` rather than `BaseException`, so interrupts propagate after the temporary is removed. Map OSError to `copy_failed` and anything else to a distinct non-retryable code, or let it propagate after cleanup.

</details>

### claude-read:CR2-2 — bucket B, LOW, open

Claim: The r1 fix adds the `.loft` mime guard to the storyboard store only when `index_loft_media` calls it. The CLIP worker's own `.loft` storyboard leg (`_index_clip_loft` → `_index_youtube_storyboard`) still calls `index_storyboard` and `_storyboard_definite`/`_close_scene_leg` with `require_loft_mime` False. A CLIP task in flight during the conversion's sync therefore still writes storyboard rows and closes the reopened `clip_indexed`.
Impact: A CLIP task for a `.loft` may be in its yt-dlp lookup when the conversion's `files.moved` sync reopens `clip_indexed`. It then stores storyboard-tile scene embeddings and sets `clip_indexed` true on the converted file. The media file's own scene frames are never computed, which is the same symptom r1's CR-1 fixed for the fetch.
Evidence: addons/intelligence/app/workers/clip.py:1019-1033 (`_index_clip_loft`). Line 1098 calls `index_storyboard(file_id, description, indexed_duration)` without `require_loft_mime`. Line 1049 `_storyboard_definite` → `_close_scene_leg(file_id)` is unguarded. Line 1132-1149 writes rows and sets `clip_indexed = True`; the guard at 1134 runs only when `require_loft_mime` is passed.
Repro: not_reproduced. Mutation reasoning: run `clip._index_youtube_storyboard` for a `.loft` whose `run_lookup` stub flips the indexed row's mime to `video/mp4` before returning, with clip_indexed False. Reading the code, clip_indexed ends True with storyboard rows. No test covers the CLIP leg path.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Pass `require_loft_mime=True` from `_index_youtube_storyboard` to `index_storyboard`, and from `_storyboard_definite` to `_close_scene_leg`. Catch `_NoLongerALoft` in the CLIP task so it ends quietly.

</details>

## Not verified

- claude-deep: No test was run; all conclusions come from reading the code.
- claude-deep: That the checked-out addon trees are at the pointer SHAs (intelligence 3b115a7, media_import 95d1a6a) and that those SHAs are reachable on the addon remotes.
- claude-deep: `frame_read_is_outdated` for the `.loft` mime, which decides whether the unguarded `_keep_earlier_read` in `_reread` can run for a `.loft`.
- claude-deep: Whether `tests.loft_media_world`, `youtube_frame_doubles` and the `_encode` helper used by the new I37 tests exist with the signatures the tests call.
- claude-deep: backend scanner.py, maintenance.py and atomic_write.py: I did not reread them beyond the diff in this round, because the fix commits did not change them.
- claude-deep: Media Import router/service/ActivityFeed: I did not reread them beyond the diff, because they did not change since r1.
- claude-read: Did not run any test; every claim comes from reading.
- claude-read: Did not confirm that the checked-out addon trees are at the submodule pointers 3b115a7 and 95d1a6a.
- claude-read: Did not trace how the CLIP task caller (indexer task dispatch) handles an exception from `_index_clip_loft` if a guard were added there.
- claude-read: Did not check whether `_end_confirmed_run_failed`, or an equivalent confirmed-regenerate cleanup, should also run when a transcription is skipped as no longer a `.loft`.
- claude-read: Did not read the middle of `_scan_and_register`, the Media Import `_fetch_and_update` beyond the diff hunks, or `indexer.py` beyond the diff.
- claude-verify: Did not run any test; all traces are by reading the code.
- claude-verify: Did not read FolderSidecars.load to confirm that stem_counts holds only serving rows (relied on the comment at fileops.py:1579-1580).
- claude-verify: Did not open test_spec_core_199_failures.py to check the assertions CD2-1 cites.
- claude-verify: Did not check whether the CLIP task is serialized with the conversion sync by a lock outside clip.py.

TOTAL: 3 findings
