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
- addons/intelligence/Dockerfile — full: The single changed line of the hunk; there is no enclosing function.
- addons/intelligence/Dockerfile.test — full: The single changed line of the hunk; there is no enclosing function.
- addons/intelligence/app/database.py — partial: Diff hunks only: the init_search_db call site, the vec_clip reopen, the vec_text loft clause and the new `_reclassify_other_lofts` in full.
- addons/intelligence/app/indexer.py — partial: Diff hunks only: get_index_status pipeline_frame, the `_resume_incomplete` filters, and prioritize rebuild_only/wants_candidates.
- addons/intelligence/app/models.py — full: A comment-only hunk.
- addons/intelligence/app/rag/context.py — partial: Diff hunks only: `_is_analysable_loft` and its call in build_file_context.
- addons/intelligence/app/rag/file_question.py — full: Lines 280-530 (`_type_label`, `_loft_frame_url`, `_has_frame_source`, `is_text_video`, `available`, `load_material`) plus the `_youtube_frame_to_cache` hunk.
- addons/intelligence/app/routers/files.py — full: `_get_indexed_file_or_404` at lines 56-96, and lines 1715-1784 (`_image_route_indexed_file`, `_extract_loft_frame`).
- addons/intelligence/app/routers/rag.py — full: Lines 480-589: `_file_question_stream` and the start of `_text_question_stream`, including `image_applies`.
- addons/intelligence/app/routers/scenes.py — partial: Diff hunks only: `_require_analysable_loft` and the get_scenes call.
- addons/intelligence/app/schemas.py — partial: The one-line hunk in IndexDetailsResponse only.
- addons/intelligence/app/workers/loft_media.py — full: Lines 560-690 (`_failed_result` tail and `_fetch` through the download), plus the diff hunks for `_State` and `_load_state`.
- addons/intelligence/app/workers/video_visual.py — partial: Diff hunks only: is_visual_index_file, `_frame_source_row`, `_read_or_extract_frame`, and the enqueue_unprocessed filter.
- addons/intelligence/app/youtube_source.py — partial: Diff hunks: is_frame_source, pick_format (whole function shown), DOWNLOAD_FORMAT and `__all__`.
- addons/intelligence/frontend/IndexDetailsDialog.tsx — partial: The frame_ocr hunk of isTaskApplicable only.
- addons/intelligence/frontend/IndexDetailsDialogLoftWeb.test.tsx — full: A new file, shown whole in the diff.
- addons/intelligence/frontend/LoftMediaLabel.test.ts — full: A new file, shown whole in the diff.
- addons/intelligence/frontend/api.ts — full: The one-line type hunk.
- addons/intelligence/frontend/messages/en.json — full: The one-line label hunk.
- addons/intelligence/frontend/messages/ja.json — full: The one-line label hunk.

Test files:
- addons/intelligence/tests/test_spec_addon_117_loft_ask_context.py — partial: Diff hunks only.
- addons/intelligence/tests/test_spec_addon_117_loft_media_fetch.py — partial: Diff hunks only.
- addons/intelligence/tests/test_spec_addon_117_loft_media_queue.py — partial: Diff hunks only.
- addons/intelligence/tests/test_spec_addon_117_loft_media_schema.py — partial: Diff hunks only.
- addons/intelligence/tests/test_spec_addon_117_loft_media_start.py — partial: Diff hunks only.
- addons/intelligence/tests/test_spec_addon_118_loft_visual_index.py — partial: Diff hunks only.
- addons/intelligence/tests/test_spec_addon_146_candidates_stage.py — partial: The one-line diff hunk only.
- addons/intelligence/tests/test_spec_addon_146_loft_candidates_queue.py — partial: Diff hunks only.
- addons/intelligence/tests/test_spec_addon_193_image.py — full: A new file, shown whole in the diff.
- addons/intelligence/tests/test_spec_addon_193_loft_media_web.py — full: A new file, shown whole in the diff.
- addons/intelligence/tests/test_spec_addon_193_pick_format.py — full: A new file, shown whole in the diff.
- addons/intelligence/tests/test_spec_addon_193_reclassification.py — full: A new file, shown whole in the diff.
- addons/intelligence/tests/test_spec_addon_193_scenes.py — full: A new file, shown whole in the diff.
- addons/intelligence/tests/test_spec_addon_194_file_ask.py — full: A new file, shown whole in the diff.
- addons/intelligence/tests/test_spec_addon_194_live_frames.py — full: A new file, shown whole in the diff.
- addons/intelligence/tests/youtube_frame_doubles.py — partial: The fake yt-dlp download selection hunk only.

## Unspecified behavior, recorded

- claude-read: `pick_format` and yt-dlp's `DOWNLOAD_FORMAT` can choose different renditions. One case is a known-codec muxed 360p beside an unknown-codec 720p. Another is a format with `vcodec` null and `acodec` 'none': `pick_format` ranks it below muxed formats, while yt-dlp's `bv` treats it as video-only. In these cases the disk guard (`_space_allows(fmt)`) and the frame reads use one format while the download fetches another.
  - F2 × I3 = 6, claude-read: It needs a provider whose lookup mixes unknown-codec and known-codec formats. The user sees scene frames and OCR from a different (often taller) rendition than the one the disk-space check sized, and the guard may be off by the size difference.
  - F2 × I2 = 4, claude-verify: A web provider that lists a known-codec muxed format beside a taller unknown-codec one (or a vcodec-null, acodec-none one) gets a downloaded rendition other than the one pick_format chose for the disk guard and live frames, so the user sees at most a different resolution between scene pictures and live frames.
- claude-read: A `.loft` whose provider is a web provider and whose stored loft source is `other` returns from the fetch without writing anything, even when its flags are open. Only a CLIP regenerate (which sets NULL) reopens it.
  - F0 × I2 = 0, claude-read: Open flags on an `other` row come only from hand-edited data or a partial old state, and the sweep never selects `other` rows, so in ordinary use nothing is seen.
  - F1 × I2 = 2, claude-verify: Only a `.loft` that is web-provider, `other`, and has open flags reaches it, and the classification, the vec_clip and text rebuilds, and the sweep never open the flags of an `other` row (loft_media.py:599-600), so it hardly happens; when it does, the reference quietly stays without frames until a CLIP regenerate.
- claude-read: The `/frame` rejection of a capped or `other` web `.loft` still logs `youtube frame failed: file=<id> class=not_youtube`, although the reference may be a classified web reference that was given up.
  - F3 × I1 = 3, claude-read: An operator grepping the log sees `not_youtube` for web references that have reached the cap, which mislabels the cause.
  - F1 × I1 = 1, claude-verify: A /frame request for a capped or `other` web `.loft` logs `class=not_youtube` (files.py:1773), which reads a little wrong to the operator; the user's answer is the correct 400 `No frame source`.

## Findings

A: 0
B: 3
C: 0

### claude-read:TP-1 — bucket B, INFO, open

Claim: The diff changes `_file_question_stream` in `routers/rag.py`, so `file_question.is_text_video` now runs through `asyncio.to_thread`. The touch-point list names only the file question's `image_applies` in `_text_question_stream`.
Impact: The frames-path decision for every video file question now does a synchronous DB read in a worker thread before the stream starts. No user-visible difference is expected, but reviewers who scope the change from the touch points would not check this call site.
Evidence: addons/intelligence/app/routers/rag.py:504-509: `await asyncio.to_thread(file_question.is_text_video, material)`. This is needed because `is_text_video` now calls `_has_frame_source(file_id, drive)` (file_question.py:361-372), which queries `indexed_files` (file_question.py:337-349) and, for a `.loft`, queries again in `_loft_frame_url` (file_question.py:310-327). The touch point reads "`addons/intelligence/app/routers/rag.py`: the file question's `image_applies`, which calls `_has_frame_source`".
Repro: not_reproduced; found by comparing the diff with the touch-point list.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Name `_file_question_stream`'s `is_text_video` call beside `image_applies` in the touch points.

</details>

### claude-read:TP-2 — bucket B, INFO, open

Claim: The diff adds test files that are not in the touch-point test list: the backend `test_spec_addon_193_*` and `test_spec_addon_194_*` files, and the frontend `IndexDetailsDialogLoftWeb.test.tsx` and `LoftMediaLabel.test.ts`.
Impact: No product impact. The touch points name only the section 7 families (for the frontend, `IndexDetailsDialogLoft.test.tsx` and `ScenesSectionLoftVisualIndex.test.tsx`) and the listed doubles, so these new files are outside the declared list.
Evidence: New files: tests/test_spec_addon_193_image.py, test_spec_addon_193_loft_media_web.py, test_spec_addon_193_pick_format.py, test_spec_addon_193_reclassification.py, test_spec_addon_193_scenes.py, test_spec_addon_194_file_ask.py, test_spec_addon_194_live_frames.py, frontend/IndexDetailsDialogLoftWeb.test.tsx and frontend/LoftMediaLabel.test.ts. Section 7 and the Tests touch point list neither the 193/194 families nor these two frontend files.
Repro: not_reproduced; found by comparing the file list with the touch points.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Add the 193/194 test families and the two new frontend test files to the Tests touch point.

</details>

### claude-read:TP-3 — bucket B, INFO, open

Claim: The diff adds `is_frame_source` and `FRAME_SOURCE_FAILURE_CAP` to `youtube_source.py` and exports them. Four call sites use them: `files.py` `_extract_loft_frame`, `video_visual.py` `_read_or_extract_frame`, and `file_question.py` through the new `_loft_frame_url`. The `youtube_source.py` touch points name none of these.
Impact: The frame-source rule of SPEC-ADDON-194 has one implementation shared by `/frame`, the Visual Index live read and both Ask paths. A reviewer working from the touch points would not know this shared predicate is the place to check.
Evidence: youtube_source.py:192-208 (`is_frame_source`: `youtube` always; otherwise not `generic`, `loft_source == 'web'` and failures < 3); youtube_source.py:645-657 (`__all__`); files.py:1768-1772; video_visual.py:205-210; file_question.py:310-327. Also, `_image_route_indexed_file` (files.py:1740-1749) now returns `loft_source` and `loft_fetch_failures`. It is the `/frame` helper, which is covered by the `/frame` touch point.
Repro: not_reproduced; found by comparing the diff with the touch-point list.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Name `is_frame_source` and `_loft_frame_url` in the touch points.

</details>

## Not verified

- claude-read: I did not run any test, so I cannot say whether the suite is green.
- claude-read: I did not check how yt-dlp's real format sorting resolves `bv*` among unknown-codec and known-codec formats.
- claude-read: I did not check whether tests outside the diff call `_has_frame_source` with the old four-argument signature (my grep found no app callers outside the diff; I did not grep the tests).
- claude-read: I did not read `indexer.py`, `database.py`, `video_visual.py`, `scenes.py` or `context.py` beyond the diff hunks.
- claude-read: I did not read the repository's rules documents (.claude/rules/*) or docs/process/PROJECT.md.
- claude-verify: I did not run any test or git diff; I inferred the prior state of rag.py and file_question.py from the main checkout at /Users/libre/Sources/video_share, which may not be exactly origin/develop.
- claude-verify: I did not check yt-dlp's real selection of DOWNLOAD_FORMAT for vcodec-null formats.
- claude-verify: I did not read the test files' contents.

TOTAL: 3 findings
