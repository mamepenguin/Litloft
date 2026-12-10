# Triage: r4

## Warnings

- R-5 ran at 63813bf2d55ac6c0d2195adfb9879a0cfb561921, and these files changed since: backend/app/services/fileops.py, docs/ADDON-DEVELOPMENT.md; run R-5 again if any of them changes what a user sees

## Trajectory

This run:
- claude-deep: Yes, the design is still being patched. r1 added a `serves_old` condition to `after.remove`, and r2 added the same predicate to the carried-name rewrite and to `stays_with_this_row`. r3 (b86883104) removes those two predicates. In their place it adds new state (`names_after`, `moved_with_row`, `sole_owner`) and a new early-refusal branch for a shared stem. That is a fourth round of special-casing in the same function, again for a sharing or ownership shape found by the previous review. In the replacement, the old `serves_new` requirement for a carried sidecar to count as staying with this row was not reproduced, so the rewrite reopens a refusal r2 had (CD4-1). It also introduces an order dependence in the simulation (CD4-2). The `.loft` mime guards and step 3 were not changed this round.
- claude-read: Yes, the design is still being patched in `_replace_owner_changes`. In r1 the fix added `serves_old` to `after.remove`. In r2 the fix added `serves_old` to the carried-name rewrite and to `stays_with_this_row`. In r3 (b86883104) the fix removed those two branches and replaced them with new state (`names_after`, `moved_with_row`, `sole_owner`) and a new early-refusal branch for a shared stem. The removal also dropped the `serves_new` conjunct the earlier branches had. That loss reopens a case the original code refused, a stem change to a non-serving type (CR4-1), so each round's predicate change breaks a neighbouring case. The commit under review, 6f770a1f7, adds no code; it records r3.

Earlier runs:
- r2 / claude-deep: Yes, the design is being patched. r1 added the `_NoLongerALoft` guard to `_write`, `_write_candidates` and the whisper `.loft` stores, each with a matching `except _NoLongerALoft` at the task boundary. Fix 932d5439c adds a second cleanup branch for step 3, in the same shape as the publish window's `except BaseException` (unlink the temporary, map to ReplaceError), and one more condition in `_replace_owner_changes`. Fix ab3417fc5 repeats r1's guard pattern in three more modules: a `require_loft_mime` keyword, an in-transaction mime check, and an `except _NoLongerALoft: raise` ahead of every broad except in clip, frame_scan, frame_ocr and the `_fetch`/`_storyboard_step` callers. It also adds a new job terminal state, `skipped`/NoLongerALoft. One thing was removed: the duplicate `_NoLongerALoft` definition in loft_media.py, now imported from whisper.py.
- r2 / claude-read: Yes, the design is being patched. Round r1's fixes repeat a pattern the original change already added. The original change put a `.loft` mime check plus a `_NoLongerALoft` raise into loft_media `_write`/`_write_candidates` and the whisper stores. Commit ab3417fc threads the same check through three more modules, as a `require_loft_mime` keyword on frame_scan, frame_ocr and clip, with a re-raise at every broad `except` on the way. It also adds a new state, JobRecord `skipped`/`NoLongerALoft`, for the path the first round's raise left open. The CLIP worker's own `.loft` storyboard leg is still unguarded (CR2-2), so the store-by-store predicate looks likely to need yet another round. Commit 932d5439 likewise adds a branch: a try/except around step 3 that maps every describe failure to `copy_failed`, and a `serves_old` condition in `_replace_owner_changes` whose neighbouring carried-name branch still misattributes ownership (CR2-1). One thing was removed: the duplicate `_NoLongerALoft`/`_skip_no_longer_loft` definitions in loft_media.py, now shared from whisper.py.
- r3 / claude-deep: Yes, the design is still being patched, and each round repeats the predicate of the round before. In r1 the fix added a `serves_old` condition to the `after.remove(old_stem)` step of `_replace_owner_changes`. r2 (dfb10add) adds the same `serves_old` condition twice more, to the carried-name rewrite and to `stays_with_this_row`. In r1 the fix threaded `require_loft_mime` and an `except _NoLongerALoft` re-raise through the fetch's stores in frame_scan, frame_ocr and clip. r2 threads the same flag into the CLIP task's own `.loft` leg (`index_storyboard`, `_storyboard_definite`) and adds one more `except _NoLongerALoft` at `_index_clip_loft`. In r1 the fix wrapped step 3 in a catch-all. r2 narrows it to `Exception`, adds a new state variable (`described`) with a `finally` cleanup, and adds a new error code, `unexpected`. One branch was removed: the r1 behaviour of turning BaseException (interrupts) into `copy_failed`. The commit under review, 8b51e093, adds no code; it records r2 and the pointer.
- r3 / claude-read: Yes, the design is being patched. r1 added a `serves_old` condition to one expression in `_replace_owner_changes` (the `after.remove`). r2 (dfb10add) adds the same predicate to two more expressions in that function (the carried-name rewrite and `stays_with_this_row`). The predicate still does not express the real rule, that a sidecar is carried only when this row alone owns it, so a shared-stem case remains (CR3-1). r1 threaded `require_loft_mime=True` and `except _NoLongerALoft` through frame_scan, frame_ocr and loft_media. r2 repeats the same pattern at two more call sites in clip.py and adds another `except _NoLongerALoft` in `_index_clip_loft`. For step 3, r2 adds a new error code, `unexpected` (a new state). It also removes something: r1's `except BaseException` catch-all becomes `except Exception` plus a `finally` keyed on a `described` flag, so interrupts are no longer swallowed.

C findings so far: 0

## Verdict

Verdict: FAIL

Reasons:
- open finding claude-read:CR4-1 is bucket A or BLOCKER
- open finding claude-deep:CD4-1 is bucket A or BLOCKER

## Read coverage

Product files:
- addons/intelligence/app/indexer.py — partial: Diff hunks only (`_reopen_empty_loft_stages` and its call site in `_apply_moves`); not changed since r3.; partial: Diff hunks only (imports, `_reopen_empty_loft_stages`, the `_apply_moves` call site); unchanged since r3.
- addons/intelligence/app/workers/clip.py — partial: Diff hunks only; not changed since r3.; partial: Diff hunks only; unchanged by the fix commits since r3.
- addons/intelligence/app/workers/frame_ocr.py — partial: Diff hunks only; not changed since r3.; partial: Diff hunks only; unchanged since r3.
- addons/intelligence/app/workers/frame_scan.py — partial: Diff hunks only; not changed since r3.; partial: Diff hunks only; unchanged since r3.
- addons/intelligence/app/workers/loft_media.py — partial: Diff hunks only; not changed since r3.; partial: Diff hunks only; unchanged since r3.
- addons/intelligence/app/workers/whisper.py — partial: Diff hunks only; not changed since r3.; partial: Diff hunks only; unchanged since r3.
- addons/media_import/backend/router.py — partial: Diff hunks only (`refresh_loft` mime check, `_title_from_filename`).
- addons/media_import/backend/service.py — partial: Diff hunks only (`_retry_failed_captions` query, `_fetch_and_update` guards).
- addons/media_import/frontend/ActivityFeed.test.tsx — partial: Diff hunk only (two added tests).
- addons/media_import/frontend/ActivityFeed.tsx — partial: Diff hunks only (`trimExtension` and its use).
- backend/app/services/atomic_write.py — full: Every changed hunk (the four new functions whole) read in the diff.; full: Every changed hunk, the four new functions whole, read in the diff.
- backend/app/services/fileops.py — full: The whole new block in the diff. In the file I read lines 505-564 (`_serves_subtitles`, `_sidecar_carry_plan`, `_carry_sidecars`) and 1540-1675 (`_require_free_final_path`, `_replace_owner_changes`, `_replace_sidecar_plan`). For the ownership rules I also read subtitle.py 40-399.; full: The whole new block read in the diff. In the file, I read lines 505-564 (`_serves_subtitles`, `_sidecar_carry_plan`, `_carry_sidecars`) and 1555-1672 (`_replace_owner_changes` whole, `_replace_sidecar_plan`). I also read subtitle.py 40-398 for `owner_stem`, `FolderSidecars` and `plan_sidecar_carry`.
- backend/app/services/maintenance.py — full: The only hunk (`scan_write_lock`) read in the diff.
- backend/app/services/scanner.py — partial: Diff hunks only (the import, `_serialized_scan` whole, the decorator); I did not read the body of `_scan_and_register`.; partial: Diff hunks only (the import, `_serialized_scan` whole, the decorator); the body of `_scan_and_register` was not read.

Test files:
- addons/intelligence/tests/test_spec_addon_196_converted_file.py — full: Read in full in the diff.
- addons/media_import/backend/tests/test_spec_addon_195_converted_file.py — full: Read in full in the diff.
- backend/tests/test_listing_call_inventory.py — partial: Only the one-line diff hunk.
- backend/tests/test_spec_core_199_checks.py — full: Read in full in the diff, including the new shared-stem test and OWNERSHIP_CASES.; full: Read in full in the diff, including the new shared-stem test and `OWNERSHIP_CASES`.
- backend/tests/test_spec_core_199_disk.py — full: Read in full in the diff.
- backend/tests/test_spec_core_199_failures.py — full: Read in full in the diff.
- backend/tests/test_spec_core_199_locks.py — full: Read in full in the diff.
- backend/tests/test_spec_core_199_result.py — full: Read in full in the diff.
- backend/tests/test_spec_core_199_support.py — full: Read in full in the diff.

## Unspecified behavior, recorded

- claude-read: A stem-changing replace to a type that serves no subtitles, by a row that alone owns its sidecars, moves those sidecars to the new stem where no row owns them, instead of refusing (CR4-1).
  - F1 × I6 = 6, claude-read: Triggered by a conversion to a new name whose content is, or probes as, audio-only beside the `.loft`'s `.vtt`. The subtitle silently disappears from the file's page.
  - F1 × I6 = 6, claude-verify: A .loft (or video) that owns its captions, converted into an audio file under a different name, succeeds and silently moves the captions to the new name, where no file serves them.
- claude-read: Any stem-changing replace of a row that shares its stem with another serving row is refused when that stem owns a sidecar, even when the new stem could not claim any of them (CR4-2).
  - F0 × I3 = 0, claude-read: Needs a `.loft` and a video with the same stem plus a `.vtt`, converted under a different stem. The user gets a permanent `sidecar_owner_change` and must rename by hand.
  - F1 × I3 = 3, claude-verify: Replacing a .loft that shares its stem with a video beside it, under a new name, is refused with sidecar_owner_change when the folder has a caption for that stem, even though no ownership would change; the user sees an error and can rename first.
- claude-read: When this row's carried sidecar lands on a name that already exists, ownership is judged on that existing name, so an unowned file there is refused as `sidecar_owner_change` rather than `ReplaceNameTaken` `subtitle_name_taken`.
  - F0 × I2 = 0, claude-read: Needs an unowned subtitle file already named after the new stem. The caller sees a non-name-taken code for what is a name collision.
  - F1 × I2 = 2, claude-verify: When a carried caption would land on an existing unowned file, the user sees sidecar_owner_change instead of a name-taken error; the call is refused either way, and the spec intends this code.
- claude-deep: Any stem-changing replace of a serving row whose stem another serving row shares is refused with `sidecar_owner_change` whenever a sidecar is named after that stem, even when no owner would change (for example `Title.loft` beside `Title.mp4` and `Title.vtt`, replaced to `Other.mp4`, where rename would copy the track).
  - F0 × I3 = 0, claude-deep: It needs two serving rows with one stem plus a sidecar and a replace to a different stem, which the converting addon does not do. The user sees a refused conversion that rename would have allowed.
  - F1 × I3 = 3, claude-verify: Title.loft beside Title.mp4 and Title.vtt, replaced to Other.mp4, is refused even though rename would just copy the track; the user gets an avoidable error.
- claude-deep: A sole-owner serving row replaced under a new stem to a non-subtitle-serving type moves its sidecars to the new stem and leaves them ownerless instead of being refused (CD4-1).
  - F1 × I5 = 5, claude-deep: It is triggered when a `.loft` is converted under a new name to an audio file, or to an `.mp4` that probes audio-only. The subtitle file is renamed and no longer shown for any file.
  - F1 × I6 = 6, claude-verify: A sole-owner serving row replaced to a non-serving type under a new stem succeeds and leaves its captions under the new stem with no owner, silently hiding them.
- claude-deep: The accept/refuse decision for a chain carry among the row's own sidecars depends on the filesystem listing order (CD4-2).
  - F0 × I2 = 0, claude-deep: It needs a new stem that extends the old stem by a language-like segment. The user may see the same replace refused on one run and accepted on another.
  - F1 × I3 = 3, claude-verify: Replacing Title.loft with captions Title.vtt and Title.ja.vtt by Title.ja.mp4 is accepted or refused depending on directory listing order; the user sees an inconsistent refusal but no data changes.

## Findings

A: 2
B: 2
C: 0

### claude-deep:CD4-1 — bucket A, MEDIUM, open

Claim: The r3 rewrite of `_replace_owner_changes` no longer refuses a stem-changing replace from a sole-owner serving row to a type that serves no subtitles. The call succeeds, carries the row's sidecars to the new stem, and leaves them with no owner.
Impact: Take `Old.loft` with its own `Old.vtt`, replaced to `New.m4a`. The same thing happens when the new name is `New.mp4` but the publish-window re-check refines it to audio-only. The replace succeeds and `Old.vtt` is moved to `New.vtt`, but the replaced row is audio and serves no subtitles. Nothing owns `New.vtt` afterwards and nothing reports it. Before r3, the same call was refused with `sidecar_owner_change`.
Evidence: backend/app/services/fileops.py:1600-1635. Here serves_old is True and sole_owner is True, and `after` is [] because `Old` is removed and `New` is not appended since serves_new is False. The loop at 1605-1620 discards `Old.vtt` from `names_after` and adds `New.vtt`, which goes into `moved_with_row`. In the judging loop, `New.vtt` has owner_before=None (before=['Old']) and owner_after=None (after=[]), so 1628 skips it. `Old.vtt` is no longer in `names_after`, so it is never judged. `changed` is empty. `_replace_sidecar_plan` (1653-1658) then calls `_sidecar_carry_plan`, which plans for the old (serving) row and always adds `new_stem` to `dest_stems` (fileops.py:534-537). As a result `target_owned` is True and the plan returns a `move` with no conflict (subtitle.py:347-387). Compare the r2 code removed by b86883104: for the same input it judged `Old.vtt` with owner_after=None, and because `stays_with_this_row` required serves_new, the name was listed and the call refused.
Repro: not_reproduced. Seed `Old.loft` and `a/Old.vtt`, then call replace_file_content(row.id, 'a/Old.loft', audio source, 'New.m4a'). Reading the code, the call returns the row as audio `New.m4a`, `a/New.vtt` holds the old track, and `owner_stem('New.vtt', serving_stems(...))` is None. The existing refusal case `_sidecar_owner_change_audio` keeps the stem (`Title.m4a`), so the moving loop never runs and that test still passes. No OWNERSHIP_CASES row combines a stem change with a non-serving new type.
Introduced: introduced
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> For a name in `moved_with_row`, require `owner_after == new_stem` and list it otherwise, rather than letting the `owner_before == owner_after` short-circuit accept it. Alternatively, run the moving loop only when `serves_new` is true and otherwise judge the original names. Add a stem-change-to-audio row to OWNERSHIP_CASES with `refused=True`.

</details>

### claude-read:CR4-1 — bucket A, MEDIUM, open

Claim: The r3 rewrite of `_replace_owner_changes` no longer refuses a stem-changing replace whose new type serves no subtitles. When this row is the only owner of its sidecars, it drops each sidecar's original name from `names_after` and judges only the carried name. That name has no owner before and no owner after, so it is not listed. The carry plan then moves the sidecar to a name that no serving row owns.
Impact: Example: `Old.loft` beside `Old.vtt` is replaced by `New.m4a`, or by `New.mp4` that the probe in step 3 refines to audio. Before r3 this was refused with `sidecar_owner_change`. Now the call succeeds and `Old.vtt` is renamed to `New.vtt`. The converted file is audio and serves no subtitles, so no row owns `New.vtt`. The subtitle disappears from the file's page and nothing reports it.
Evidence: backend/app/services/fileops.py:1584-1585: with `serves_new` False, `after` does not gain `New`. At 1605-1620, `serves_old` is True and `sole_owner` is True, so line 1615 discards `Old.vtt` from `names_after` and line 1619 adds `New.vtt` to `moved_with_row`. At 1626-1629, `owner_stem('New.vtt', ['Old'])` is None and `owner_stem('New.vtt', [])` is None, so the loop takes `continue`, and `Old.vtt` itself is never judged. In `_replace_sidecar_plan` (1647-1658) the stems differ, so `_sidecar_carry_plan` runs. That function checks only that the OLD row serves (fileops.py:524) and always adds `new_stem` to `dest_stems` (535-537), so `target_owned` is True (subtitle.py:347). The plan gives mode `move` (subtitle.py:369), and the post-check skips carried names (subtitle.py:390). The r2 code had a `serves_new` conjunct in the carried-name predicate and judged the original name, which gave owner `Old` → None and a refusal. r3 removed that conjunct.
Repro: not_reproduced. Seed `a/Old.loft` (LOFT mime) and `a/Old.vtt`, then call `replace_file_content(row.id, 'a/Old.loft', <audio.m4a>, 'New.m4a')`. Reading the code, the call returns the row. `a/New.vtt` exists with the old bytes, `a/Old.vtt` is gone, and `owner_stem('New.vtt', serving_stems(db,'test-drive','a'))` is None. The existing refusal cases `sidecar-owner-change-audio` and the ghost/missing tests all keep the stem (`Title.loft` → `Title.m4a`), so none of them reaches this path. `OWNERSHIP_CASES` has no stem change to a non-serving type.
Introduced: introduced
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> Treat a sidecar as moved with the row only when `serves_new` is also true. When `serves_old and not serves_new` and the row owns any sidecar, list it. Add a stem-changing non-serving case (`Old.loft` + `Old.vtt` → `New.m4a`) to `OWNERSHIP_CASES` as refused.

</details>

### claude-deep:CD4-2 — bucket B, LOW, open

Claim: Whether `_replace_owner_changes` refuses a sole-owner replace depends on the directory listing order when one of the row's own sidecars is carried onto the name of another of its own sidecars.
Impact: Take `Title.loft` with `Title.vtt` and `Title.ja.vtt`, replaced to `Title.ja.mp4`. The carry plan handles this as a valid chain move. Depending on the order `iterdir` returns the two files, the call is either accepted or refused with `sidecar_owner_change`, so the same folder can give different answers on different filesystems or runs. A refusal changes nothing on disk or in the database.
Evidence: backend/app/services/fileops.py:1606-1620 iterates `index.files`, a dict in `iterdir` order (subtitle.py:138-157). If `Title.vtt` is seen first, the loop adds its target `Title.ja.vtt`, and processing `Title.ja.vtt` as a source then discards it again. Only `Title.ja.ja.vtt` (in `moved_with_row`) is judged, and the call is accepted. If `Title.ja.vtt` is seen first, it is discarded and then re-added as `Title.vtt`'s target, but it is not in `moved_with_row` because it is in `index.files` (1618). It is then judged with owner_before='Title' and owner_after='Title.ja' and listed, so the call is refused. The comment at 1616-1617 assumes that an existing target belongs to someone else, which is wrong when the holder is this row's own sidecar being moved away. `plan_sidecar_carry` accepts this chain (subtitle.py:353-362).
Repro: not_reproduced; traced by reading both iteration orders.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Compute the discarded sources and the added targets in two passes: first discard every moved source, then add every target. Treat a target as `moved_with_row` when it was free or was one of this row's own moved sources.

</details>

### claude-read:CR4-2 — bucket B, LOW, open

Claim: The new shared-stem branch refuses every stem-changing replace of a serving row whose stem another serving row shares, whenever any sidecar is owned under that stem. It does so even when the new stem has no language-like segment and no ownership could change.
Impact: Example: `Title.loft`, `Title.mp4` and `Title.vtt`. Converting the `.loft` to `Other.mp4` is now refused permanently with `sidecar_owner_change`, although the carry plan would copy the shared track to `Other.vtt` and leave `Title.vtt` with `Title.mp4`. The converting addon keeps the stem, so it rarely hits this.
Evidence: backend/app/services/fileops.py:1591-1598: the condition is `serves_old and new_stem != old_stem and index.stem_counts[old_stem] > 1`. It returns every subtitle owned by `old_stem` and does not check whether the new stem could claim any original name. The comment gives the reason as a language-spelling ambiguity, which arises only for some new stems.
Repro: not_reproduced. Seed `Title.loft`, `Title.mp4` (video) and `a/Title.vtt`, then replace the `.loft` with `Other.mp4`. Reading the code, the call raises `ReplaceError` `sidecar_owner_change` naming `a/Title.vtt`.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Refuse only the shared names that `owner_stem(name, after)` would assign to a different stem, and judge them on their original names. Let the carry plan copy the rest.

</details>

## Not verified

- claude-deep: No test was run; both findings come from tracing the code by hand.
- claude-deep: That `refine_classification_with_probe` returns a non-video type for an audio-only `.mp4`, which is the publish-window path of CD4-1. I did not open filetype.py.
- claude-deep: Whether the scanner or any later step re-associates an ownerless `New.vtt`. I assumed `serving_stems` alone decides ownership.
- claude-deep: That the checked-out addon trees match the submodule pointers.
- claude-deep: I did not reread the addon workers, Media Import or scanner this round, because the fix commits since r3 do not touch them.
- claude-read: No test was run; CR4-1 was traced by reading fileops.py and subtitle.py only.
- claude-read: I did not check whether `refine_classification_with_probe` actually turns an audio-only `.mp4` into `audio/mp4` with file_type `audio`, which decides how often CR4-1 is reached through the converting addon.
- claude-read: I did not re-read the intelligence and media_import product files beyond the diff, because the fix commits since r3 do not change them.
- claude-read: I did not confirm that the checked-out submodule trees are at the pointers in the diff.
- claude-verify: I did not run any test or execute the code; all traces are by reading.
- claude-verify: I did not check the rest of replace_file_content (publish window, locks, events) or the addon changes.
- claude-verify: I did not confirm the actual iterdir ordering on the user's filesystem (APFS) for CD4-2.

TOTAL: 4 findings
