spec: docs/specs/frame-text-new-line-windows.md

## Revisions

I3. (owner, after acceptance tests) A build or a backfill leaves the video's `video_frame_texts` and `video_frame_lines` byte for byte as they were. After a build, `fts_text_content` equals the stored chunks (`chunk_index`, text), with `page` written exactly as the build writes it today (the empty string), not NULL. Find, exact search, keyword search passages and drive Ask return for the video what they returned before this change.

I13. (owner, after acceptance tests) The backfill's `frame text vector backfill: done files=<n> failed=<m>` line counts in `<n>` the files it wrote and in `<m>` the files that failed; candidates it skipped because a build got there first are in neither.
