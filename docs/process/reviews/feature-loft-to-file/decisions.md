# Decisions

decision:
ran_in_app: yes
at: 63813bf2d55ac6c0d2195adfb9879a0cfb561921
by: agent
evidence: |
  Stack: `scripts/dev/r5_stack.py clone --with-drives` + `up` (core 63813bf2d, media_import 95d1a6a,
  intelligence 218ebcb), opened at http://video-share-loft-to-file.localhost:3101 in Chrome. The
  function has no in-repo caller, so a throwaway probe addon (`router.py` exposing
  `POST /api/r5probe/replace`, a sync `def` route, so it runs on an AnyIO worker thread with its own
  `SessionLocal`) was `docker cp`ed into the clone backend's `/app/addons/` and the container was
  restarted. That puts the call in the backend process, so the scan write lock, event hooks and
  WebSocket broadcasts are the real ones. Nothing in the repository was changed. Sources were real
  YouTube downloads made with yt-dlp inside the backend container (`/tmp/r5src/gpt.mp4` 10.8 MB 28 s,
  `community.mp4` 1.5 MB 18.8 s), plus a 2.7 GB `big.mp4` (gpt.mp4 looped with `-c copy`).
  Files used, drive テスト画像, both in subscription 7: A = 6Y6jbXC8-GSc
  `Game Porting Toolkit now includes AI coding skills.loft`, which has a `.vtt` sidecar, a
  downloaded thumbnail, loft_metadata, and content in every Intelligence stage; B = cFDht0M6t9lH
  `test_videos/To those who build community _ Apple Developer.loft`, whose whisper stage was
  closed with 0 transcript chunks. Setup went through the app's own APIs: a profile set in Settings
  (lit_viewer cookie), tag `r5-keep`, a comment, a new collection holding both files, and progress
  of 12.5/28 on each.
  1. Renaming replace of A to `<stem>.mp4`: returned ok in 0.27 s, and the log has
     `Replaced content of 6Y6jbXC8-GSc: ….loft -> ….mp4`. Afterwards the id is unchanged; mime is
     video/mp4; size, hash and modified_at are new; duration is 28.05; title is unchanged;
     created_at and trust_tier are kept. The thumbnail path and sha256 are unchanged
     (cb349ca0442f9f73). Tags, comment, collection, watch rows and loft_metadata are kept, and the
     subscription row is unchanged. On disk the `.loft` is gone, `.mp4` and `.vtt` remain, and no
     hidden file is left. The new file's sha256 equals the source's, and the source's sha256 and
     mtime are unchanged. The listing tab received `drive.structure_changed` and then
     `drive.file_updated` over the WebSocket, and refetched `/files?path=` pages 1-5 right after the
     replace (backend log). A fresh load of the file page shows the native `<video>` playing
     `/api/files/6Y6jbXC8-GSc/stream`, duration 28.05, with the `.vtt` as a showing subtitle track
     (17 cues), the tag and 1 comment. B was converted the same way: its resume position 12.5 was
     kept, and the player opened at 0:12 / 0:18. A's watch row was overwritten before the replace by
     the still-open `.loft` page, whose YouTube embed autoplayed to the end (27.78/28.02). The
     replace kept that row unchanged, so A opens at 0:00 because it is past the 90% gate. Chapters:
     none before and none embedded in the mp4, so both are empty; `chapters_probed_at` was set.
     Screenshots:
     /var/folders/2y/kl95qc715xbfm9ntqmm88qt40000gp/T/claude-chrome-screenshots-gWP7zj/screenshot-1795879475562-10.jpg
     (A, native player with subtitle) and
     /var/folders/2y/kl95qc715xbfm9ntqmm88qt40000gp/T/claude-chrome-screenshots-gWP7zj/screenshot-1795879541695-13.jpg
     (B, resumed at 0:12).
  2. `POST /api/drives/テスト画像/scan` after the replace: A's snapshot diff is empty (updated_at
     included), the drive's row count stayed 1364, and the scan reported added=0, missing=0. Its
     updated=1 is `epub/壊れた本.epub`, an unrelated broken book.
  3. On the page left open from before the conversion, File actions → Refresh metadata got 404 from
     `POST /api/addons/media_import/link/6Y6jbXC8-GSc/refresh` and showed the toast "Failed to
     refresh metadata"
     (/var/folders/2y/kl95qc715xbfm9ntqmm88qt40000gp/T/claude-chrome-screenshots-gWP7zj/screenshot-1795879487408-11.jpg).
     After a reload the menu has no Refresh item, Create note and Index details are still offered,
     and the Media Import panel is gone
     (/var/folders/2y/kl95qc715xbfm9ntqmm88qt40000gp/T/claude-chrome-screenshots-gWP7zj/screenshot-1795879497853-12.jpg
     was taken before the addon items loaded). The subscription item list shows "Game Porting
     Toolkit now includes AI co…", with no extension in the text
     (/var/folders/2y/kl95qc715xbfm9ntqmm88qt40000gp/T/claude-chrome-screenshots-gWP7zj/screenshot-1795879563272-14.jpg).
     The activity API returns both converted entries with `filename` `….mp4`, but they are entries 54+
     and the feed shows 50, so the feed's trim could not be seen in the UI. Caption retry: no clone
     row was naturally eligible, so in the clone DB has_captions=1, captions_downloaded=0 and
     caption_error_kind=NULL were set on converted B and on a still-`.loft` control
     (4JlurlUQ3OV1). After a backend restart the log has "Retrying caption download for 1 loft
     ref(s)". The control's captions_downloaded went back to 1. B's row stayed as set, `updated_at`
     was unchanged and no `.vtt` was written beside it.
  4. Intelligence after A's conversion: filename and mime are synced, every stage flag stays 1,
     transcript 3, scans 1, frame texts 5, embeddings unchanged, and idf_terms_gen went 0→1. After B:
     whisper_indexed went 1→0 at the sync and the other flags stayed 1. Reconcile logged resumed=1,
     then `Whisper indexed: cFDht0M6t9lH` (2 segments, 1 chunk) about 70 s later, giving
     whisper_indexed=1. `loft_source` stays 'youtube' on both. No `loft task skipped` line was
     logged, because no `.loft` task was running. The §7 readers of loft_source (scenes route,
     frame route, Visual Index gate, one-file Ask frame source) each check the `.loft` mime first in
     the code. At run time, `/frame?t=7.3` gave 200 webp for both files, a new cache file
     `frames/cFDht0M6t9lH/7300.webp` was written, and no YouTube lookup was logged.
     `/scenes` gave 200 for both.
  5. Same-name replace of A (`….mp4` → `….mp4` with community.mp4): ok. Size, hash, duration (18.78),
     modified_at, updated_at and chapters_probed_at changed and nothing else; the file's sha equals
     the source's; `find -name '*litloft-replace*'` returns 0. Stale `expected_file_path`
     (`….loft`), with the same and with a different name: `ReplaceTargetChanged target_changed`
     both times. The row snapshot, the folder `ls -la` and the thumbnail sha are unchanged, and
     there is no hidden file. Also refused with nothing changed: a sibling's name
     (`ReplaceNameTaken name_taken`), a missing source (`source_not_file`), `a/b.mp4`
     (`invalid_name`), `.vtt` (`subtitle_extension_reserved`), `.md` (`markdown_not_supported`),
     and A to `.m4a`, or to `.mp4` with audio-only content, beside its `.vtt`
     (`sidecar_owner_change`). The sources are unchanged after every call.
  6. Same-name replace of B with the 2.7 GB file, with a scan of テスト画像 started at the moment
     the temporary file `.To those who build community _ Apple Developer.mp4.litloft-replace-tmp-cFDht0M6t9lH`
     appeared. The scan ran during the copy (0.11 s → 1.82 s, added=0, total unchanged) while the
     temporary file grew from 60 MB to 2.46 GB. The replace published after it (3.67 s,
     duration 7012 s), and no leftover file remained. In the reverse order, a scan of 動画
     started and a small replace of B began 0.3 s later. The scan completed at 15:29:52.934 and the
     replace logged at 52.974, ending 0.04 s after the scan, which is consistent with waiting on the
     process-wide lock. The publish window itself is milliseconds and was not hit by hand.
  Other: the backend log has 9 `Failed to purge file` errors at startup (`Drive not found`). These
  are trashed rows of drives not in drives.json, which is a state of the cloned data and not part of
  this path.
pending: |
  The activity feed's title trim seen in the UI (the converted entries sit beyond the feed's 50
  rows). Playback as seen and heard, iOS device, production NAS / NFS drive (agent_cannot_verify).
  Ask over a cloud LLM on a converted file.
author_resolutions:
- claude-read:CR-1 / claude-deep:CD-1 fix: the `.loft` mime guard now covers the scan, frame-read and storyboard stores reached by a `.loft` fetch (intelligence 3b115a7, tests reproduce the late write).
- claude-read:CR-8 / claude-deep:CD-4 fix: a `.loft` transcription stopped by the conversion ends its job as `skipped` (3b115a7).
- claude-read:CR-6 fix: step 3 failures remove the temporary file and raise `ReplaceError` (core 932d5439c).
- claude-read:CR-7 / claude-deep:CD-6 fix: the owner-change check keeps a same-stem serving row's ownership (932d5439c).
- claude-read:CR-2 / claude-deep:CD-2 accept: the listing inventory entry is the inventory's own admission procedure for a new listing call, classified listing-only; touch-point omission only.
- claude-read:CR-3 / claude-deep:CD-3 accept: the acceptance tests were split into six modules; touch-point naming only.
- claude-read:CR-4 / claude-deep:CD-5 accept: touch-point omission of the diskpath/thumbnail/heic helpers used; the duplicated "serves subtitles" rule agrees with the other two today.
- claude-read:CR-5 accept: the shared whisper functions gained a keyword that defaults to the native behaviour; a regenerate request recorded during a fetch overtaken by the conversion is dropped, and the reopened stage covers it.
- claude-read:CR2-1 fix: a sidecar is carried only when the replaced row owned it; handing another row's sidecar to the replaced row is refused (core dfb10add3).
- claude-deep:CD2-1 fix: step 3 catches Exception only; OSError → copy_failed, anything else → unexpected (not retryable); interrupts propagate after the temporary file is removed (dfb10add3).
- claude-read:CR2-2 fix: the CLIP worker's own `.loft` storyboard leg is guarded too (intelligence e177aa5).
- R-5 warning (fileops.py changed since R-5) accept: the changes after R-5 touch only failure and edge paths (step 3 errors, sidecar ownership refusals) that ordinary use does not show; each is covered by a test that failed before its fix.
- claude-read:CR3-1 fix: a stem-changing replace is refused whenever the old stem's sidecars are shared with another serving row, and the after-state is computed from the names left after the carry (core b86883104).
- claude-deep:CD4-1 / claude-read:CR4-1 / CD4-2 / CR4-2 fix: per the owner's r4 revision (invariants.md I9, I24, I25, I36), the replace carries no sidecar and refuses every sidecar owner change deterministically (core 2d7dc5854 tests, 71cb8e4fb implementation).
- claude-deep:CD5-1 / claude-read:CR5-1 accept: the approved spec body still describes the sidecar carry; the approved spec is not edited after approval, and docs/process/reviews/feature-loft-to-file/invariants.md (r4) is the binding record of the owner's revision. Stated in the PR description.
- claude-read:unspecified (trashed ghost stem counted) accept: needs a renaming replace onto a trashed ghost's path whose stem owns a sidecar; refused with nothing changed.
- claude-read:unspecified (unused `sidecar_errors`, test double) accept: kept for the documented signature; harmless.
- claude-deep:unspecified (probe-refined refusal after the copy) accept: a refusal after a full copy only for content that probes audio-only beside a caption; nothing changes.
- R-5 warning (fileops.py, ADDON-DEVELOPMENT.md changed since R-5) accept: after R-5 only the refusal rules for sidecar owner changes and failure paths changed; the ordinary same-stem `.loft` → `.mp4` path R-5 exercised is unchanged and its tests pass.
