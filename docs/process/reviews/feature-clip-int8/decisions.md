# Decisions

decision:
ran_in_app: yes
at: f849fffd52f0b1a699285b30d37e6803d426f02f
by: agent
evidence: Core f849fffd5 with intelligence f7ede18. Ran on an r5_stack.py clone of the local data (port 3101), whose search.db before the start held 62,376 `clip` and 1,787 `clip_thumbnail` rows in vec_clip, vec_clip not drive-keyed, no vec_clip_frame and no clip_frames_moved. (1) First start of this build logged the frame text split, then `clip drive rebuild: done rows_copied=64163`, then `clip frame move: start frame_rows=62376 estimated_bytes=191619072` and `clip frame move: done frames_moved=62376 orphans_dropped=0 thumbnails_kept=1787 elapsed=22.0s`. Intelligence became healthy. A read inside the container showed index_meta clip_frames_moved=1, embeddings `clip` 62,376 homed in vec_clip_frame and `clip_thumbnail` 1,787 in vec_clip, vec_clip keyed and holding only clip_thumbnail (テスト画像 1153, 動画 634), and vec_clip_frame declared `int8[768] distance_metric=l2, +vector16 BLOB` holding 動画 46,721, テスト画像 15,155 and NULL 500. The 500 NULL rows belong to one file with no indexed_files row. vector16 is 1,536 bytes. There were 0 frame rows without a frame-table row and 0 frame-table rows without an embeddings row. (2) In headless Chromium, /drive/動画/search for "car" and "person walking", turning on Scene search: the scene-segments request returned 200 with 20 segments, and the Scene candidates grid showed frames, file names and time ranges (screenshots: docs/process/reviews/feature-clip-int8/r5/moved-search-scene-car.png, moved-search-scene-person_walking.png). The /search request with include_scene_clip=true returned 200 with results. Against the unmoved main stack on the same data (an older build), the top 10 scene-segments for 動画 were checked on 3 queries. "car" and "person walking" were identical in file and start in all 10 positions, with scores within 1e-4. "text on screen" matched in 9 of 10. Position 10 was a different file: base JVHvxyXgS9KR 738.6s 0.1597, moved _2_T4Age59IA 392.6s 0.1599. Restarting intelligence logged no `clip frame move` line. (3) I7: the previous addon build (a1e4083, built from git archive; its vec_partition.py has no vec_clip_frame) was started on the moved clone with the same compose service. It was healthy, startup showed no errors, and reconciliation reported purged=0. The embeddings `clip` and clip_thumbnail rows by home, the vec_clip_frame count of 62,376 (plus an id-length sum), vec_clip and index_meta were identical before and after its start. Its scene-segments search for "car" returned `segments: []`, as spec section 7 states. This build was then started again: healthy, no move line (the old build wrote no stragglers), the same counts, and the scene-segments response byte-identical to the first moved run.
pending: production-only figures (rchar per query, drive-switch latency, move duration at production scale) per spec section 10
author_resolutions:
- claude-read:F5 fix: the frame move now checkpoints the WAL on every exit, with a test for the flag-only start.
- claude-read:F4 fix: similar files by clip normalizes the averaged query and keeps the five quality filters in the moved state, as spec item 10 states; the item 10 tests now pin both.
- claude-read:F6 fix: a moved-state test runs `_remove_clip_embeddings` and asserts the frames leave both homes; it fails when the delete always targets vec_clip.
- claude-read:F1 accept: the NULL-drive frame repair is spec item 12's third bullet; the touch-point list names the function it extends, and the repair count is diagnostics only.
- claude-read:F2 accept: `_frames` is the body of `load_selection_inputs`'s read by home; its vec_clip_change result is unchanged (I9).
- claude-read:F3 accept: `_plan` reads `_scene_times`, which the touch points name; counting both homes is the intended effect, and the float32 byte estimate overstates, which is conservative.
- unspecified 1 fix: same as F4.
- unspecified 2 accept: diagnostics only, from rollback data.
- unspecified 3 accept: needs a clip row homed in a non-CLIP table, which no writer produces.
- unspecified 4 accept: filtering to the scope before the cut can only add in-scope rows the cut-then-filter order would drop.
- unspecified 5 accept: needs an inconsistent database, and orphan cleanup removes the dangling row at the next start.
- r7 claude-read:F1 accept: the free-disk refusal and the unkeyed skip write nothing, so no WAL is left on them; a WAL assertion there stayed green with the checkpoint removed from those paths, so it would detect nothing.
- r7 claude-read:F2 fix: the item 10 test asks for 4 files, so only the margin cut drops the 0.80 candidate; it fails when the margin is skipped in the moved state.
- r7 claude-read:F3 accept: the eval path returns before opening a connection and writes nothing; the WAL sentence describes a move that ran.
- r7 unspecified 1 accept: a TRUNCATE checkpoint at every start only makes the WAL smaller.
- r7 unspecified 2 accept: only a disk I/O error raises from the checkpoint, and then the addon cannot run anyway.
- r7 unspecified 3 accept: as r6 unspecified 4.
- r7 unspecified 4 accept: spec section 7 accepts threshold-edge changes from float16 scores.
- r8 claude-read:F1 accept: the five similar-by-clip filters now run on one path with no state branch, and the endpoint is debug-only; the normalization, floor and margin are pinned.
- r8 unspecified 1 accept: as r6 unspecified 4.
- r8 unspecified 2 accept: as r7 unspecified 2.
