# Triage: r1

## Trajectory

This run:
- none

Earlier runs:
- none

C findings so far: 0

## Verdict

Verdict: PASS

Reasons:
- none

## Read coverage

Product files:
- addons/intelligence/app/database.py — partial: Read lines 130-180 (init_search_db call order), 440-515 (the CLIP-dimension migration), the changed import and _create_vec_tables hunk from the diff, and grep hits for vec_clip.
- addons/intelligence/app/indexer.py — full: Read the whole of handle_files_moved (1781-1913), which contains the changed hunk, plus the import hunk.
- addons/intelligence/app/scene_segments.py — full: Read lines 20-150, which cover the new SQL constants and the whole of _seeds, plus the import hunk.
- addons/intelligence/app/search.py — partial: Read lines 920-1039, which cover the changed hunks and the KNN dispatch of _vector_search_clip. The rest of the function and _scoped_vector_rows were not read.
- addons/intelligence/app/vec_partition.py — full: Read the whole file (1-594).
- addons/intelligence/app/workers/change_frames.py — full: Read the whole of _move_file (129-162) plus the import hunk.
- addons/intelligence/app/workers/clip.py — full: Read the whole of _store_clip_embedding (1570-1613) plus the import hunk.

Test files:
- addons/intelligence/tests/clip_drive_db.py — full: New file; read its full content in the diff.
- addons/intelligence/tests/scene_sections_db.py — partial: Read the diff hunks only.
- addons/intelligence/tests/test_search_by_image.py — partial: Read the diff hunks only.
- addons/intelligence/tests/test_search_images_endpoint.py — partial: Read the diff hunk only.
- addons/intelligence/tests/test_search_passages.py — partial: Read lines 90-113 (the _vector helper) and the diff hunk.
- addons/intelligence/tests/test_search_scene_segments_endpoint.py — partial: Read the diff hunks only.
- addons/intelligence/tests/test_spec_addon_078_youtube_storyboard.py — partial: Read the diff hunks only.
- addons/intelligence/tests/test_spec_addon_204_rebuild.py — full: New file; read its full content in the diff.
- addons/intelligence/tests/test_spec_addon_204_repair.py — full: New file; read its full content in the diff.
- addons/intelligence/tests/test_spec_addon_204_scene_knn.py — full: New file; read its full content in the diff.
- addons/intelligence/tests/test_spec_addon_204_unchanged_readers.py — full: New file; read its full content in the diff.
- addons/intelligence/tests/test_spec_addon_204_writers.py — full: New file; read its full content in the diff.
- addons/intelligence/tests/test_vec_partition_repair.py — partial: Read lines 30-90 and the diff hunk.
- addons/intelligence/tests/vec_partition_db.py — partial: Read the diff hunks only.

## Unspecified behavior, recorded

- claude-read: On a keyed vec_clip, every start's repair runs `SELECT embedding_id FROM vec_clip WHERE embedding_type IS NULL OR (drive IS NULL AND EXISTS(...))`, a full scan of all frame rows with a correlated subquery for each NULL-drive row.
  - F1 × I2 = 2, claude-read: Each addon restart pays a scan of about 2 M vec0 rows before the repair finishes. The user sees only a slightly longer start; the spec states the single scan but not its cost.
  - F3 × I2 = 6, claude-verify: Every addon start runs repair_unkeyed_rows, which scans all vec_clip rows (vec_partition.py:549-560). With about 2M frames this adds some startup time, but the correlated subquery runs only for NULL-drive rows, and the user sees at most a slightly slower start.
- claude-read: The drive rebuild's free-disk estimate counts rows without first checkpointing the WAL, unlike the partition migration, which checkpoints before it estimates.
  - F0 × I2 = 0, claude-read: It matters only when a large WAL is pending at start. Free space could then be slightly overestimated, and the rebuild would fail and roll back rather than lose data.
  - F1 × I1 = 1, claude-verify: _key_clip_drive estimates free disk without first running _checkpoint (vec_partition.py:492-497). This affects only the one-time rebuild start, and COUNT(*) reads through the WAL so the row count does not change. A large WAL changes only the free-disk number slightly, so the user effectively sees nothing.
- claude-read: rekey_vector reads sqlite_master once per row, so a cross-drive move of a 500-frame video issues about 500 extra schema reads inside the write transaction.
  - F1 × I1 = 1, claude-read: Moving a large video folder across drives takes slightly longer. Nothing visible beyond that.
  - F2 × I1 = 2, claude-verify: A cross-drive move calls rekey_vector, which runs is_clip_drive_keyed once per row (vec_partition.py:199) and reads sqlite_master each time. That cost is tiny next to the row's DELETE/INSERT, and the user does not notice it.

## Findings

A: 0
B: 5
C: 0

### claude-read:TP-1 — bucket B, INFO, open

Claim: The diff modifies addons/intelligence/tests/test_search_passages.py, a fixture that inserts into vec_clip directly, and this file is not in the touch-point list of addon test fixtures.
Impact: No user impact. The touch-point list of fixtures that bind a real drive is incomplete, so a reader who checks the list for vec_clip seeding would miss this file.
Evidence: addons/intelligence/tests/test_search_passages.py:107-112 now passes drive=DRIVE to put_vector for vec_clip rows. The touch-point list names vec_partition_db.py, scene_sections_db.py, test_search_scene_segments_endpoint.py, test_search_by_image.py, test_search_images_endpoint.py, test_spec_addon_078_youtube_storyboard.py and three test_z files, but not this file.
Repro: Compare the diff's file list with the touch-point list.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Add tests/test_search_passages.py to the fixture list in the touch points.

</details>

### claude-read:TP-2 — bucket B, INFO, open

Claim: The diff modifies addons/intelligence/tests/test_vec_partition_repair.py, a SPEC-ADDON-022 repair test, by seeding its keyed vec_clip row with an explicit drive. This file is not in the touch-point list.
Impact: No user impact. Without the change, the keyed repair would re-insert c_keyed as a NULL-drive row and count it in `rekeyed`, so the older spec's log-count assertion would change. The touch-point list does not name this file.
Evidence: addons/intelligence/tests/test_vec_partition_repair.py:57-63 replaces put_vector(..., partition='clip_thumbnail') with a raw INSERT that binds d='home'. The test still asserts one INFO line naming 5 and 2 (line 76).
Repro: Compare the diff's file list with the touch-point list.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Add tests/test_vec_partition_repair.py to the touch points.

</details>

### claude-read:TP-3 — bucket B, INFO, open

Claim: The diff adds a new shared fixture, addons/intelligence/tests/clip_drive_db.py, that creates vec_clip, drops it and inserts into it directly (hand_key/unkey/Frames.commit). It is not among the touch points.
Impact: No user impact. The fixture that holds the keyed/unkeyed equivalence tests (I9, I10, item 3) is not planned in the touch points.
Evidence: addons/intelligence/tests/clip_drive_db.py:76-122 (_recreate drops vec_clip and recreates it keyed or unkeyed) and :232-246 (direct INSERT INTO vec_clip). The new test_spec_addon_204_*.py files depend on it.
Repro: Compare the diff's file list with the touch-point list.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Name tests/clip_drive_db.py and the test_spec_addon_204_* files in the touch points.

</details>

### claude-read:TP-4 — bucket B, INFO, open

Claim: The docs/addons/intelligence.md change also rewrites the SPEC-ADDON-203 frame-text-split paragraph, changing its duration figure. That paragraph is outside what this spec says the doc covers (§9: the one-time drive rebuild and the new meanings of partial and scenes_partial).
Impact: None for a user beyond a changed duration estimate for a different, already shipped rebuild. A reviewer of SPEC-ADDON-204 would not expect a SPEC-ADDON-203 paragraph to change.
Evidence: In the diff for docs/addons/intelligence.md (hunk @@ -132,7 +132,9 @@), the 'frame text split' paragraph changes from 'about three minutes per four million rows on an SSD' to 'about ten minutes for 3.9 million rows on a Mac mini'.
Repro: Read the docs hunk.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:TP-5 — bucket B, INFO, open

Claim: Two listed fixture files change more than the binding of a real drive, as the touch points describe: test_search_by_image.py rewrites three SPEC-ADDON-049 I4 scenarios, and test_search_scene_segments_endpoint.py rewrites a SPEC-ADDON-041 partial scenario. Each moves the crowd from another drive to the request drive.
Impact: No user impact. The older specs' tests now exercise a different cause of partial, while the touch points describe the change to these files only as binding a drive. The cross-drive crowd case is now covered only by the new test_spec_addon_204_scene_knn.py tests.
Evidence: test_search_by_image.py hunk @@ -573,7 @@ etc.: world.frame(f"crowd{i}", 10.0, 0.99, drive=OTHER) -> world.frame(f"crowd{i}", 10.0, 0.99). test_search_scene_segments_endpoint.py TestPartial._crowd: drive=OTHER frames -> frames of the request drive with t=None, and the test is renamed.
Repro: Read the test hunks.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

## Not verified

- claude-read: Whether sqlite-vec 0.1.6 pushes `embedding_type IN (...)` on a partition key into the KNN, or filters it after the KNN.
- claude-read: The parts of _vector_search_clip after line 1039 (the discard stages) and _scoped_vector_rows were not read.
- claude-read: database.py was read only around init_search_db (130-180), the CLIP-dimension migration (440-515) and the changed _create_vec_tables hunk; _migrate_vec_partition_if_needed and _migrate_image_clip_to_clip_thumbnail were not opened.
- claude-read: The tests were not run. Whether they pass is not known.
- claude-read: Whether the three listed test_z files would need a drive column under a keyed fixture.
- claude-verify: I could not see the old wording in the diff of docs/addons/intelligence.md, because I cannot run git.
- claude-verify: I did not check that every test passes, because I cannot run commands.
- claude-verify: I did not check whether the three test_z_* fixtures changed.

TOTAL: 5 findings
