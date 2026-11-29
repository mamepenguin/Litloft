# Triage: r3

## Warnings

- R-5 ran at 63813bf2d55ac6c0d2195adfb9879a0cfb561921, and these files changed since: backend/app/services/fileops.py, docs/ADDON-DEVELOPMENT.md; run R-5 again if any of them changes what a user sees

## Trajectory

This run:
- claude-deep: Yes, the design is still being patched, and each round repeats the predicate of the round before. In r1 the fix added a `serves_old` condition to the `after.remove(old_stem)` step of `_replace_owner_changes`. r2 (dfb10add) adds the same `serves_old` condition twice more, to the carried-name rewrite and to `stays_with_this_row`. In r1 the fix threaded `require_loft_mime` and an `except _NoLongerALoft` re-raise through the fetch's stores in frame_scan, frame_ocr and clip. r2 threads the same flag into the CLIP task's own `.loft` leg (`index_storyboard`, `_storyboard_definite`) and adds one more `except _NoLongerALoft` at `_index_clip_loft`. In r1 the fix wrapped step 3 in a catch-all. r2 narrows it to `Exception`, adds a new state variable (`described`) with a `finally` cleanup, and adds a new error code, `unexpected`. One branch was removed: the r1 behaviour of turning BaseException (interrupts) into `copy_failed`. The commit under review, 8b51e093, adds no code; it records r2 and the pointer.
- claude-read: Yes, the design is being patched. r1 added a `serves_old` condition to one expression in `_replace_owner_changes` (the `after.remove`). r2 (dfb10add) adds the same predicate to two more expressions in that function (the carried-name rewrite and `stays_with_this_row`). The predicate still does not express the real rule, that a sidecar is carried only when this row alone owns it, so a shared-stem case remains (CR3-1). r1 threaded `require_loft_mime=True` and `except _NoLongerALoft` through frame_scan, frame_ocr and loft_media. r2 repeats the same pattern at two more call sites in clip.py and adds another `except _NoLongerALoft` in `_index_clip_loft`. For step 3, r2 adds a new error code, `unexpected` (a new state). It also removes something: r1's `except BaseException` catch-all becomes `except Exception` plus a `finally` keyed on a `described` flag, so interrupts are no longer swallowed.

Earlier runs:
- r2 / claude-deep: Yes, the design is being patched. r1 added the `_NoLongerALoft` guard to `_write`, `_write_candidates` and the whisper `.loft` stores, each with a matching `except _NoLongerALoft` at the task boundary. Fix 932d5439c adds a second cleanup branch for step 3, in the same shape as the publish window's `except BaseException` (unlink the temporary, map to ReplaceError), and one more condition in `_replace_owner_changes`. Fix ab3417fc5 repeats r1's guard pattern in three more modules: a `require_loft_mime` keyword, an in-transaction mime check, and an `except _NoLongerALoft: raise` ahead of every broad except in clip, frame_scan, frame_ocr and the `_fetch`/`_storyboard_step` callers. It also adds a new job terminal state, `skipped`/NoLongerALoft. One thing was removed: the duplicate `_NoLongerALoft` definition in loft_media.py, now imported from whisper.py.
- r2 / claude-read: Yes, the design is being patched. Round r1's fixes repeat a pattern the original change already added. The original change put a `.loft` mime check plus a `_NoLongerALoft` raise into loft_media `_write`/`_write_candidates` and the whisper stores. Commit ab3417fc threads the same check through three more modules, as a `require_loft_mime` keyword on frame_scan, frame_ocr and clip, with a re-raise at every broad `except` on the way. It also adds a new state, JobRecord `skipped`/`NoLongerALoft`, for the path the first round's raise left open. The CLIP worker's own `.loft` storyboard leg is still unguarded (CR2-2), so the store-by-store predicate looks likely to need yet another round. Commit 932d5439 likewise adds a branch: a try/except around step 3 that maps every describe failure to `copy_failed`, and a `serves_old` condition in `_replace_owner_changes` whose neighbouring carried-name branch still misattributes ownership (CR2-1). One thing was removed: the duplicate `_NoLongerALoft`/`_skip_no_longer_loft` definitions in loft_media.py, now shared from whisper.py.

C findings so far: 0

## Verdict

Verdict: FAIL

Reasons:
- open finding claude-read:CR3-1 is bucket A or BLOCKER

## Read coverage

Product files:
- addons/intelligence/app/indexer.py — partial: Diff hunks only (`_reopen_empty_loft_stages`, the `_apply_moves` call site), plus a grep of the CLIP task result handling at 2381-2395. Unchanged by the fix commits.; partial: Only the diff hunks (imports, `_reopen_empty_loft_stages`, the call site in `handle_files_moved`); unchanged by the r2 fixes.
- addons/intelligence/app/workers/clip.py — full: Read lines 700-749 (the `.loft` dispatch in `index_clip`) and 990-1239 (`_index_clip_loft`, `_close_scene_leg`, `_storyboard_definite`, `_index_youtube_storyboard`, `index_storyboard`, `_storyboard_failure`), which hold every changed hunk with its enclosing function. The import hunk was read in the diff.; full: Read lines 715-754 and 1000-1169 in the file, which cover every changed hunk (`_index_clip_loft`, `_close_scene_leg`, `_storyboard_definite`, `_index_youtube_storyboard`, `index_storyboard`) with its enclosing function; the import hunk was read in the diff.
- addons/intelligence/app/workers/frame_ocr.py — partial: Diff hunks only; unchanged by the fix commits.; partial: Only the diff hunks (`_store_read`, `_build_rows`, `_reread`, `index_frame_ocr` guards); unchanged by the r2 fixes.
- addons/intelligence/app/workers/frame_scan.py — partial: Diff hunks only; unchanged by the fix commits.; partial: Only the diff hunks (`_store`, `index_frame_scan`); unchanged by the r2 fixes.
- addons/intelligence/app/workers/loft_media.py — partial: Diff hunks only; unchanged by the fix commits.; partial: Only the diff hunks (`_write`, `_storyboard_step`, `_write_candidates`, `_candidates_stage`, `index_loft_media`, `_fetch`); unchanged by the r2 fixes.
- addons/intelligence/app/workers/whisper.py — partial: Diff hunks only; unchanged by the fix commits.; partial: Only the diff hunks (`_NoLongerALoft`, `_mark_loft_stt_temp_consumed`, `index_whisper`, `_do_transcribe_and_index`, `_persist_transcript`, `_finish_without_segments`, `_flag_loft_indexed`, `_index_loft_vtt`); unchanged by the r2 fixes.
- addons/media_import/backend/router.py — partial: Diff hunks only (`refresh_loft` mime check, `_title_from_filename`); unchanged since r1.; partial: Only the diff hunks (`refresh_loft` mime check, `_title_from_filename`).
- addons/media_import/backend/service.py — partial: Diff hunks only (`_retry_failed_captions` query, `_fetch_and_update` guards); unchanged since r1.; partial: Only the diff hunks (`_retry_failed_captions` query, `_fetch_and_update` guards).
- addons/media_import/frontend/ActivityFeed.test.tsx — partial: Diff hunk only (the two added tests).; partial: Only the two added test cases in the diff.
- addons/media_import/frontend/ActivityFeed.tsx — partial: Diff hunks only (`trimExtension` and its use).; partial: Only the diff hunks (`trimExtension` and its use).
- backend/app/services/atomic_write.py — full: Every changed hunk was read in the diff, including the four new functions whole.; full: The diff shows every changed hunk, including the four new functions whole; unchanged by the fix commits.
- backend/app/services/fileops.py — full: The whole new block in the diff, plus lines 505-564 (`_serves_subtitles`, `_sidecar_carry_plan`) and 1555-1834 (`_replace_owner_changes`, `_replace_sidecar_plan`, `_stage_new_content`, `_write_replaced_row`, `replace_file_content`, step 3) in the file.; full: The whole new block was read in the diff. Lines 505-564 (`_serves_subtitles`, `_sidecar_carry_plan`, `_carry_sidecars`) and 1555-1634 (`_replace_owner_changes`, the start of `_replace_sidecar_plan`) were read in the file. The step-3 hunk with its enclosing function was read in the diff, and subtitle.py 45-244 and 319-398 were read for the ownership rules.
- backend/app/services/maintenance.py — full: The only hunk (`scan_write_lock`) was read in the diff.
- backend/app/services/scanner.py — full: Changed hunks (the import, `_serialized_scan` whole, the decorator) were read in the diff.; partial: Diff hunks only (the import, `_serialized_scan` whole, the decorator); the body of `_scan_and_register` was not read.

Test files:
- addons/intelligence/tests/test_spec_addon_196_converted_file.py — full: Read in full in the diff, including the new CLIP-leg tests.; full: Read in full in the diff, including the three CLIP-leg tests added by dfb10add.
- addons/media_import/backend/tests/test_spec_addon_195_converted_file.py — full: New file, read in full in the diff.
- backend/tests/test_listing_call_inventory.py — partial: Only the one-line diff hunk.
- backend/tests/test_spec_core_199_checks.py — full: Read in full in the diff, including the `sidecar-of-another-row` case and the new I25 test.; full: Read in full in the diff, including the new refusal row and I25 test.
- backend/tests/test_spec_core_199_disk.py — full: New file, read in full in the diff.; full: Read in full in the diff.
- backend/tests/test_spec_core_199_failures.py — full: Read in full in the diff, including the new interrupt and exit tests and the `unexpected` assertion.; full: Read in full in the diff, including the step-3 and interrupt tests.
- backend/tests/test_spec_core_199_locks.py — full: New file, read in full in the diff.; full: Read in full in the diff.
- backend/tests/test_spec_core_199_result.py — full: New file, read in full in the diff.; full: Read in full in the diff.
- backend/tests/test_spec_core_199_support.py — full: New file, read in full in the diff.; full: Read in full in the diff.

## Unspecified behavior, recorded

- claude-read: When a conversion overtakes the CLIP worker's own `.loft` storyboard leg, the CLIP task returns False, which the task runner treats as a failed task rather than as a skip.
  - F1 × I2 = 2, claude-read: Triggered when a conversion lands during a `.loft` CLIP lookup. The user may see one failed CLIP attempt for the file before the reopened native CLIP stage runs.
  - F1 × I2 = 2, claude-verify: It happens only when a conversion lands while a CLIP task's .loft leg is in flight, and the user sees at most a spurious failed-task record that the next reconciliation clears.
- claude-read: Step 3 reports a non-I/O failure while describing the staged copy with a new code, `unexpected`, which the spec's list of ReplaceError codes does not contain.
  - F0 × I2 = 0, claude-read: Needs a probe helper to raise something other than OSError. The converting addon gets a code that the spec does not name, although the addon docs now do.
  - F1 × I2 = 2, claude-verify: It takes a probe helper raising a non-OSError on the staged copy, and the user sees a refused replace with an undocumented code 'unexpected' while nothing on disk or in the database changes.
- claude-read: A replace of a serving row whose stem another serving row shares, to a new stem that adds a language-like segment, silently reassigns the shared sidecar (CR3-1).
  - F0 × I5 = 0, claude-read: Needs two serving rows with the same stem and a new name such as `Title.ja.mp4`. The other video silently loses its Japanese subtitle track.
  - F1 × I6 = 6, claude-verify: Replacing one of two same-stem serving rows to a name like 'Title.ja.mp4' silently moves the other video's 'Title.ja.vtt' track to the replaced row; the file is kept but the other video no longer lists that subtitle.
- claude-deep: Step 3 reports a non-OSError failure as `ReplaceError` code `unexpected`, a code absent from the spec's list of ReplaceError codes, while an unexpected exception inside the publish window still propagates as the raw exception rather than as `ReplaceError('unexpected')`.
  - F0 × I3 = 0, claude-deep: It needs a probe or classification helper to raise a non-I/O exception. A caller that catches only ReplaceError handles the step-3 case but not the same kind of error one step later.
  - F1 × I2 = 2, claude-verify: A non-OSError raised by the step 3 probes reports code 'unexpected' (outside the spec list), while one raised in the publish window propagates raw; the user sees only an inconsistently coded refused replace with nothing changed.
- claude-deep: A probe helper that raises an OSError during step 3 makes the call fail with `copy_failed`, while the spec says a failing probe is not an error (classify's type, the row's duration, no chapters).
  - F0 × I2 = 0, claude-deep: The real probe helpers mostly return None on failure. Only a raising helper makes the converting addon retry instead of converting with the row's previous duration.
  - F1 × I4 = 4, claude-verify: A probe or image helper raising an OSError on an odd file makes the replace fail with copy_failed instead of proceeding without probe data, so the user cannot convert that file although nothing is lost.
- claude-deep: A CLIP task's `.loft` leg overtaken by a conversion returns False, which the indexer logs as a WARNING 'CLIP indexing failed ... will retry on next reconciliation' for a file that is in fact fine.
  - F1 × I1 = 1, claude-deep: A conversion during an in-flight CLIP storyboard lookup. The log shows one misleading warning, and the reopened stage is then indexed natively.
  - F1 × I2 = 2, claude-verify: A conversion that overtakes the CLIP worker's .loft leg logs a misleading WARNING 'CLIP indexing failed ... will retry' for a file that is fine; nothing else is affected.
- claude-deep: Sidecar ownership is compared by stem string, so a renaming replace whose new stem equals another serving row's stem joins that row's sidecars as a shared owner without a refusal.
  - F0 × I2 = 0, claude-deep: The converting addon keeps the `.loft`'s stem, so this needs another caller renaming onto a stem that a different video in the same folder already uses. Rename behaves the same way.
  - F1 × I3 = 3, claude-verify: Replacing a .loft to a name whose stem equals another video's stem makes that video's sidecars appear as shared tracks of the converted file without refusal, an extra subtitle listing the user can remove by renaming.

## Findings

A: 1
B: 0
C: 0

### claude-read:CR3-1 — bucket A, LOW, open

Claim: `_replace_owner_changes` counts a sidecar as carried and still owned by the replaced row even when the sidecar's stem is shared with another serving row. The carry plan only copies such a sidecar and leaves the original name in place. Under the new stem, that original name then resolves to the replaced row, so another row's sidecar changes owner and nothing refuses the call.
Impact: Take a folder with `Title.loft` and `Title.mp4`, both serving the stem `Title`, and `Title.ja.vtt`, the shared Japanese track. Replacing the `.loft` with `Title.ja.mp4` succeeds. Afterwards `Title.ja.vtt` is served as the replaced row's default track and is no longer `Title.mp4`'s Japanese track, and nothing reports it.
Evidence: backend/app/services/fileops.py:1577-1611. before=['Title','Title'] and after=['Title','Title.ja']. For `Title.ja.vtt`, owner_before is 'Title' (subtitle.py:97-116, language candidate), which equals old_stem, so line 1602 sets carried_name to 'Title.ja.ja.vtt'. owner_after is then 'Title.ja', which equals new_stem, so stays_with_this_row is True and the sidecar is not listed. In `_sidecar_carry_plan` (fileops.py:515-559 into subtitle.py:342-376) the sidecar has owners=2, so its mode is 'copy': the original `Title.ja.vtt` stays on disk. The post-check loop at subtitle.py:389-396 skips names in `carried_names`, so the original is never re-judged. After the commit, owner_stem('Title.ja.vtt', ['Title','Title.ja']) returns the full base 'Title.ja', which is this row.
Repro: not_reproduced. Seed `Title.loft` (LOFT mime), `Title.mp4` (video) and `a/Title.ja.vtt`, then call replace_file_content(loft.id, ..., 'Title.ja.mp4'). Reading the code, the call succeeds, and owner_stem('Title.ja.vtt', serving_stems(...)) becomes 'Title.ja' instead of 'Title'. The r2 fix only added `serves_old` to the predicate, which does not cover a serving old row whose stem is shared. No test seeds two serving rows with the same stem.
Introduced: introduced
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> Treat a sidecar as carried only when this row is its sole owner (stem_counts[old_stem] == 1). Otherwise judge the original name, which stays on disk, under the after-stems. Add the shared-stem `Title.ja.mp4` case to the I25 refusal table.

</details>

## Not verified

- claude-deep: No test was run; all conclusions come from reading the code.
- claude-deep: Did not confirm that the checked-out addon trees are at the submodule pointers (intelligence e177aa5, media_import 95d1a6a), or that those SHAs are reachable on the addon remotes.
- claude-deep: Did not read commit 8b51e093's own document changes (review records), which the diff here does not show.
- claude-deep: Did not check that the `world`, `add_loft`, `run`, `flags_of` and `rows_of` fixtures imported from test_spec_addon_078_youtube_storyboard have the signatures the new CLIP-leg tests use.
- claude-deep: Did not reread loft_media.py, frame_scan.py, frame_ocr.py or whisper.py this round, because the fix commits do not change them.
- claude-read: No test was run; every conclusion comes from reading the code.
- claude-read: Did not check the exact `_LANGUAGE_SUFFIX` regex. I relied on r2's verified trace that `Title.ja` splits into stem `Title` and language `ja`.
- claude-read: Did not check how the indexer's task dispatch handles a CLIP task that returns False (whether it is counted as a failure or retried).
- claude-read: Did not confirm that the checked-out addon trees are at the submodule pointers e177aa5 and 95d1a6a.
- claude-read: Did not re-read whisper.py, loft_media.py, frame_scan.py, frame_ocr.py, indexer.py or the Media Import files beyond the diff, because the r2 fix commits did not change them.
- claude-verify: I did not run any test; CR3-1 was reproduced by reading the code only.
- claude-verify: I did not check whether the rename path (rename_file) shows the same shared-copy owner change, which would make the underlying plan_sidecar_carry behavior pre-existing.
- claude-verify: I did not inspect the addon code (media_import, intelligence) behind the CLIP-related unspecified behaviors.

TOTAL: 1 findings
