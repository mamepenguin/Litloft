# Triage: r5

## Warnings

- R-5 ran at 63813bf2d55ac6c0d2195adfb9879a0cfb561921, and these files changed since: backend/app/services/fileops.py, docs/ADDON-DEVELOPMENT.md; run R-5 again if any of them changes what a user sees

## Trajectory

This run:
- claude-deep: This round removed branches and state instead of adding another one. r1 to r3 each added a predicate or simulation to `_replace_owner_changes`: `serves_old` on `after.remove`, then on the carried name and `stays_with_this_row`, then `names_after`, `moved_with_row`, `sole_owner` and a shared-stem branch. 71cb8e4fb deletes all of that, deletes the carry plan (`_replace_sidecar_plan`) and the post-commit `_carry_sidecars`, and replaces it with two early refusals and one plain loop that checks whether this row gains ownership of a sidecar. The owner approved the narrower spec (r4 revisions of I9/I24/I25/I36), so the design was changed rather than patched again. The Intelligence `.loft` mime guards and step 3 were not touched this round.
- claude-read: The design was being patched up to r3; r4 removes the patched mechanism rather than adding to it. r1 added `serves_old` to `after.remove`, r2 added the same predicate to the carried-name rewrite and `stays_with_this_row`, and r3 replaced those with new simulation state (`names_after`, `moved_with_row`, `sole_owner`) and a shared-stem early refusal. Each of those rounds added a branch or state for an ownership shape the previous review found. r4 (71cb8e4fb, approved by the owner) deletes the whole carry: `_replace_sidecar_plan`, the simulation state, the shared-stem branch and the post-commit `_carry_sidecars`. It replaces them with three order-independent rules: refuse any stem change when the old stem owns a sidecar, refuse a non-serving result for a sidecar-owning row, and refuse a new claim. One branch was kept from r1 (`serves_old` guarding `after.remove`). Nothing was added that an earlier round also added. The `.loft` mime guards and step 3 did not change this round.

Earlier runs:
- r2 / claude-deep: Yes, the design is being patched. r1 added the `_NoLongerALoft` guard to `_write`, `_write_candidates` and the whisper `.loft` stores, each with a matching `except _NoLongerALoft` at the task boundary. Fix 932d5439c adds a second cleanup branch for step 3, in the same shape as the publish window's `except BaseException` (unlink the temporary, map to ReplaceError), and one more condition in `_replace_owner_changes`. Fix ab3417fc5 repeats r1's guard pattern in three more modules: a `require_loft_mime` keyword, an in-transaction mime check, and an `except _NoLongerALoft: raise` ahead of every broad except in clip, frame_scan, frame_ocr and the `_fetch`/`_storyboard_step` callers. It also adds a new job terminal state, `skipped`/NoLongerALoft. One thing was removed: the duplicate `_NoLongerALoft` definition in loft_media.py, now imported from whisper.py.
- r2 / claude-read: Yes, the design is being patched. Round r1's fixes repeat a pattern the original change already added. The original change put a `.loft` mime check plus a `_NoLongerALoft` raise into loft_media `_write`/`_write_candidates` and the whisper stores. Commit ab3417fc threads the same check through three more modules, as a `require_loft_mime` keyword on frame_scan, frame_ocr and clip, with a re-raise at every broad `except` on the way. It also adds a new state, JobRecord `skipped`/`NoLongerALoft`, for the path the first round's raise left open. The CLIP worker's own `.loft` storyboard leg is still unguarded (CR2-2), so the store-by-store predicate looks likely to need yet another round. Commit 932d5439 likewise adds a branch: a try/except around step 3 that maps every describe failure to `copy_failed`, and a `serves_old` condition in `_replace_owner_changes` whose neighbouring carried-name branch still misattributes ownership (CR2-1). One thing was removed: the duplicate `_NoLongerALoft`/`_skip_no_longer_loft` definitions in loft_media.py, now shared from whisper.py.
- r3 / claude-deep: Yes, the design is still being patched, and each round repeats the predicate of the round before. In r1 the fix added a `serves_old` condition to the `after.remove(old_stem)` step of `_replace_owner_changes`. r2 (dfb10add) adds the same `serves_old` condition twice more, to the carried-name rewrite and to `stays_with_this_row`. In r1 the fix threaded `require_loft_mime` and an `except _NoLongerALoft` re-raise through the fetch's stores in frame_scan, frame_ocr and clip. r2 threads the same flag into the CLIP task's own `.loft` leg (`index_storyboard`, `_storyboard_definite`) and adds one more `except _NoLongerALoft` at `_index_clip_loft`. In r1 the fix wrapped step 3 in a catch-all. r2 narrows it to `Exception`, adds a new state variable (`described`) with a `finally` cleanup, and adds a new error code, `unexpected`. One branch was removed: the r1 behaviour of turning BaseException (interrupts) into `copy_failed`. The commit under review, 8b51e093, adds no code; it records r2 and the pointer.
- r3 / claude-read: Yes, the design is being patched. r1 added a `serves_old` condition to one expression in `_replace_owner_changes` (the `after.remove`). r2 (dfb10add) adds the same predicate to two more expressions in that function (the carried-name rewrite and `stays_with_this_row`). The predicate still does not express the real rule, that a sidecar is carried only when this row alone owns it, so a shared-stem case remains (CR3-1). r1 threaded `require_loft_mime=True` and `except _NoLongerALoft` through frame_scan, frame_ocr and loft_media. r2 repeats the same pattern at two more call sites in clip.py and adds another `except _NoLongerALoft` in `_index_clip_loft`. For step 3, r2 adds a new error code, `unexpected` (a new state). It also removes something: r1's `except BaseException` catch-all becomes `except Exception` plus a `finally` keyed on a `described` flag, so interrupts are no longer swallowed.
- r4 / claude-deep: Yes, the design is still being patched. r1 added a `serves_old` condition to `after.remove`, and r2 added the same predicate to the carried-name rewrite and to `stays_with_this_row`. r3 (b86883104) removes those two predicates. In their place it adds new state (`names_after`, `moved_with_row`, `sole_owner`) and a new early-refusal branch for a shared stem. That is a fourth round of special-casing in the same function, again for a sharing or ownership shape found by the previous review. In the replacement, the old `serves_new` requirement for a carried sidecar to count as staying with this row was not reproduced, so the rewrite reopens a refusal r2 had (CD4-1). It also introduces an order dependence in the simulation (CD4-2). The `.loft` mime guards and step 3 were not changed this round.
- r4 / claude-read: Yes, the design is still being patched in `_replace_owner_changes`. In r1 the fix added `serves_old` to `after.remove`. In r2 the fix added `serves_old` to the carried-name rewrite and to `stays_with_this_row`. In r3 (b86883104) the fix removed those two branches and replaced them with new state (`names_after`, `moved_with_row`, `sole_owner`) and a new early-refusal branch for a shared stem. The removal also dropped the `serves_new` conjunct the earlier branches had. That loss reopens a case the original code refused, a stem change to a non-serving type (CR4-1), so each round's predicate change breaks a neighbouring case. The commit under review, 6f770a1f7, adds no code; it records r3.

C findings so far: 0

## Verdict

Verdict: PASS

Reasons:
- none

## Read coverage

Product files:
- addons/intelligence/app/indexer.py — partial: Diff hunks only (`_reopen_empty_loft_stages` and its call site); unchanged since r3.; partial: Diff hunks only (`_reopen_empty_loft_stages`, the `_apply_moves` call site); not changed since r4.
- addons/intelligence/app/workers/clip.py — partial: Diff hunks only; not changed since r4.; partial: Diff hunks only; unchanged since r3.
- addons/intelligence/app/workers/frame_ocr.py — partial: Diff hunks only; not changed since r4.; partial: Diff hunks only; unchanged since r3.
- addons/intelligence/app/workers/frame_scan.py — partial: Diff hunks only; not changed since r4.; partial: Diff hunks only; unchanged since r3.
- addons/intelligence/app/workers/loft_media.py — partial: Diff hunks only; not changed since r4.; partial: Diff hunks only; unchanged since r3.
- addons/intelligence/app/workers/whisper.py — partial: Diff hunks only; not changed since r4.; partial: Diff hunks only; unchanged since r3.
- addons/media_import/backend/router.py — partial: Diff hunks only (`refresh_loft` mime check, `_title_from_filename`).
- addons/media_import/backend/service.py — partial: Diff hunks only (`_retry_failed_captions` query, `_fetch_and_update` guards).
- addons/media_import/frontend/ActivityFeed.test.tsx — partial: Diff hunk only (two added tests).
- addons/media_import/frontend/ActivityFeed.tsx — partial: Diff hunks only (`trimExtension` and its use).
- backend/app/services/atomic_write.py — full: Every changed hunk, including the four new functions whole, read in the diff.; full: Every changed hunk, with the four new functions whole, read in the diff.
- backend/app/services/fileops.py — full: The whole new block read in the diff. Lines 1555-1624 (`_replace_owner_changes`, `_require_sidecar_owners_unchanged`) read in the file. Grep of every carry and `sidecar_errors` use.; full: The whole new block read in the diff. Lines 1555-1624 (`_replace_owner_changes`, `_require_sidecar_owners_unchanged`) read in the file. Grepped the call sites at 1747 and 1829 and the remaining `_carry_sidecars` users. Read subtitle.py 40-239 for `owner_stem`, `_candidate_stems`, `FolderSidecars` and `serving_stems`.
- backend/app/services/maintenance.py — full: The only hunk (`scan_write_lock`) read in the diff.
- backend/app/services/scanner.py — partial: Diff hunks only (import, `_serialized_scan` whole, decorator); the body of `_scan_and_register` was not read.; partial: Diff hunks only (the import, `_serialized_scan` whole, the decorator); the body of `_scan_and_register` was not read.

Test files:
- addons/intelligence/tests/test_spec_addon_196_converted_file.py — full: Read in full in the diff.
- addons/media_import/backend/tests/test_spec_addon_195_converted_file.py — full: Read in full in the diff.
- backend/tests/test_listing_call_inventory.py — partial: Only the one-line diff hunk.
- backend/tests/test_spec_core_199_checks.py — full: Read in full in the diff, including REVISION_CASES and `_reverse_listing`.
- backend/tests/test_spec_core_199_disk.py — full: Read in full in the diff, including the r4 I9/I24/I25 rewrites.; full: Read in full in the diff, including the revised I9/I24/I25 tests.
- backend/tests/test_spec_core_199_failures.py — full: Read in full in the diff.
- backend/tests/test_spec_core_199_locks.py — full: Read in full in the diff.
- backend/tests/test_spec_core_199_result.py — full: Read in full in the diff.
- backend/tests/test_spec_core_199_support.py — full: Read in full in the diff, including `audio_only_mp4`.; full: Read in full in the diff, including the new `audio_only_mp4`.

## Unspecified behavior, recorded

- claude-read: `serving_stems` counts a trashed or missing (not yet retired) serving row at the folder, so a renaming replace onto the path of a trashed ghost whose stem has a sidecar is refused with `sidecar_owner_change` as if an active row owned it, although the replace would purge that ghost.
  - F0 × I2 = 0, claude-read: Needs a trashed video at the conversion's final name with a `.vtt` still beside it; the conversion is refused until the trash is emptied.
  - F0 × I3 = 0, claude-verify: `serving_stems` (subtitle.py:226-236) does count trashed rows that are not retired. A refusal needs a stem-changing replace onto a ghost's path whose stem has a sidecar. The only caller keeps the stem, and when the stem stays the same the ghost's stem equals the old stem, so nothing is refused; in ordinary use the user never sees this.
- claude-read: `replace_file_content` still accepts a `sidecar_errors` list it never writes, and the harness keeps an unused `fake_move_sidecars` double that patches `fileops.move_sidecar_subtitles`.
  - F0 × I1 = 0, claude-read: Only a caller that reads `sidecar_errors` sees it always empty; nothing a user sees.
  - F0 × I1 = 0, claude-verify: This is code hygiene only: an accepted `sidecar_errors` list that is always empty (fileops.py:1702) and an unused test double (test_spec_core_199_support.py:225-226). A user sees no difference.
- claude-deep: A same-stem replace whose new content the probe refines to a type that serves no subtitles is refused only in the publish window, after the whole source has been copied and probed, and every manual retry repeats the full copy before it is refused again.
  - F1 × I2 = 2, claude-deep: Converting a `.loft` with captions into an `.mp4` that turns out to be audio-only. The user sees a `sidecar_owner_change` failure after a long copy, and nothing changes.
  - F1 × I4 = 4, claude-verify: A `.loft` with a downloaded `Title.vtt` whose media turns out to be audio-only `.mp4` passes the step-1 check, which uses the extension type (fileops.py:1746). It is refused with `sidecar_owner_change` only at the publish-window re-check (fileops.py:1829), after the full copy and probe. The user sees a failed conversion, and every retry repeats the full copy.

## Findings

A: 0
B: 2
C: 0

### claude-deep:CD5-1 — bucket B, INFO, open

Claim: The body of docs/specs/replace-file-content.md still says the replace carries sidecars on a stem change. Step 1.7 plans a carry with `_sidecar_carry_plan` and maps `subtitle_name_taken` to `ReplaceNameTaken`, step 5.2 carries with `_carry_sidecars` into `sidecar_errors`, Failure cases has 'A sidecar carry fails', and §4 says 'moves sidecars when the stem changes'. The code no longer does any of this, and the r4 revision of I9/I24/I25/I36 forbids it.
Impact: Users are not affected. A maintainer who reads the spec body instead of invariants.md could put the carry back into `replace_file_content`, which reopens the r1-r4 sidecar ownership defects.
Evidence: docs/specs/replace-file-content.md step 1.7 ('when the stem changes, the row's own sidecars are planned as rename plans them'), step 5.2, §2 'A sidecar carry fails', §4 'moves sidecars when the stem changes', and the Terms entry for ReplaceNameTaken ('a name a carried sidecar would take'). The code is backend/app/services/fileops.py:1559-1620; no carry is planned or performed in `_replace_file_content`.
Repro: Read the spec body next to the r4 revisions in docs/process/reviews/feature-loft-to-file/invariants.md.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Delete the carry sentences in step 1.7, step 5.2, the 'A sidecar carry fails' failure case, the §4 'moves sidecars' clause and the carried-sidecar part of the ReplaceNameTaken term, or point them at the r4 revision.

</details>

### claude-read:CR5-1 — bucket B, INFO, open

Claim: docs/specs/replace-file-content.md still says the replace plans and carries sidecars across a stem change and fills `sidecar_errors`, which r4 removed from the code. Places: step 1.7 at lines 165-166, step 4.2 at line 217, step 5.2 at lines 253-254, the failure case at line 422, the touch points at line 688, and the original I24/I36 at lines 767 and 774.
Impact: A maintainer who reads the spec file rather than invariants.md would put `_sidecar_carry_plan`/`_carry_sidecars` back into `replace_file_content`. That would reopen the stem-change ownership defects found in r1-r4 (CR2-1, CR3-1, CR4-1). Users are not affected today.
Evidence: backend/app/services/fileops.py:1559-1620 no longer plans or carries, and `_replace_file_content` never calls `_carry_sidecars`. The spec text at the lines listed still describes carrying, and only docs/process/reviews/feature-loft-to-file/invariants.md records the r4 revision.
Repro: Grep docs/specs/replace-file-content.md for `_carry_sidecars|_sidecar_carry_plan|carry plan|sidecar_errors`: 9 hits describe behavior the code no longer has.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Delete the carry steps (1.7's second half, 4.2's carry plan mention, 5.2, the 'A sidecar carry fails' bullet), or replace them with a pointer to the r4 revisions of I9/I24/I25/I36.

</details>

## Not verified

- claude-deep: No test was run; every conclusion comes from reading the code.
- claude-deep: That `refine_classification_with_probe` classifies the ffmpeg sine-AAC `.mp4` as audio, which is needed by the probed-audio cases.
- claude-deep: That `owner_stem` never moves a name to a stem other than the one added or removed. I relied on the r1-r4 traces of subtitle.py and did not re-read it this round.
- claude-deep: That the checked-out addon trees match the submodule pointers.
- claude-deep: Whether docs/process/reviews/feature-loft-to-file/invariants.md and the r4 record in 422a490c0 also amend the spec body. I only saw the spec diff against the base.
- claude-read: No test was run; every conclusion comes from tracing the code by hand.
- claude-read: I did not open filetype.py to confirm that `refine_classification_with_probe` turns an audio-only `.mp4` into a non-video type.
- claude-read: I did not re-read the intelligence and media_import product files beyond the diff, because the fix commits since r4 do not touch them.
- claude-read: I did not confirm that the checked-out submodule trees match the pointers in the diff.
- claude-read: I did not read docs/process/reviews/feature-loft-to-file/invariants.md itself; I relied on the r4 revisions quoted in the task.
- claude-verify: I did not run any test, because I cannot execute commands.
- claude-verify: I did not read the whole of `_replace_file_content` beyond the sidecar checks and their call sites.
- claude-verify: I did not check the addon submodules.

TOTAL: 2 findings
