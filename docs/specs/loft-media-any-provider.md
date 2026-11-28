# Video references from other sites go through the video pipeline

SPEC-ID: SPEC-ADDON-193
SPEC-ID: SPEC-ADDON-194

Approval: sha256:6a32b912d491ff1d61ca6e4b060b3536dc9f9045c3634d80ce50a9a8e0362864 Yuichi Senga 2026-11-28

## Summary

The intelligence addon analyses a YouTube `.loft` as it analyses a native video: it
downloads the video once (720p at most), builds the scene candidates, runs the change
scan and the frame OCR on it, keeps a small picture per scene frame, deletes the
download, and lets the Visual Index and both Asks use the result; Ask frames and
`/frame` cache misses are read live from the stream. All of it is gated to provider
`youtube`. A `.loft` of any other registered provider (core's provider registry names a
provider for each URL pattern registered with it and `generic` for every other URL) gets none of it, even
when yt-dlp can read its video. With this change, every `.loft` whose provider is not
`generic` and whose lookup yields a usable video format goes through the same pipeline
(SPEC-ADDON-193), and its Ask frames and `/frame` misses are read live from its stream
(SPEC-ADDON-194). Such a `.loft` is classified `web`. A `.loft` whose lookup yields no
usable video format (audio only, only HLS or DASH formats, an unknown video codec, no integer height, or a playlist with no formats) is classified `other` and closed for good, as a `.loft` of
an unsupported provider is today; only a CLIP regenerate of that file reopens it. The intelligence image gains yt-dlp's
impersonation support (`curl_cffi`). Storyboards and the player's time links stay
YouTube-only. It is for the single viewer of a personal Litloft who keeps references
to videos on sites other than YouTube. Production holds about 124 such files; measured
on 2026-11-28 in the production database, every one of them has a stored provider that
is neither `generic` nor `youtube`, a provider registered by a private, in-process addon.
Intelligence reads that provider string from the `.loft` file itself, so a provider
registered only by such an addon is a web provider like any other.

This spec, its tests and the docs it changes name no site that the public repositories
do not already name (YouTube, Vimeo, SoundCloud). The measured providers are described
by what they serve, not by name.

## Terms

Terms of SPEC-ADDON-117 (`docs/specs/youtube-full-pipeline.md`) are used as defined
there, with these changes:

- **Provider** of a `.loft`: the `provider` string `read_loft` returns.
- **Web provider**: a provider that is neither `youtube` nor `generic`
  (`GENERIC_PROVIDER` in core's `provider_registry.py`; a new constant
  `GENERIC_PROVIDER = "generic"` in `youtube_source.py`, since the addon cannot import
  core).
- **Loft source** (`indexed_files.loft_source`) gains a third value. NULL: not read yet.
  `youtube`: provider `youtube`. `web`: a web provider, written when the `.loft` is read
  and kept unless a lookup shows no usable video format. `other`: `read_loft` returned
  `None`, provider `generic`, or a lookup of a web provider succeeded and `pick_format`
  returned `None`.
- **Analysable `.loft`**: a `.loft` of loft source `youtube` or `web`. Every gate this
  spec changes from "YouTube `.loft`" becomes "analysable `.loft`".
- **Pipeline video**: a native video or an analysable `.loft`.
- **Video-only format**: a format with `protocol == "https"`, `acodec == "none"`,
  `vcodec` not `None`/`"none"`, a non-empty `url` and an integer `height` in 1..720.
- **Muxed format**: the same, except `acodec` is anything but `"none"` (an unknown,
  `null`, audio codec counts as muxed).
- **Rendition**: what `pick_format` returns. The tallest video-only format (ties: `avc1`,
  then mp4), as today; when there is none, the tallest muxed format by the same ranking;
  `None` when there is neither.
- **Frame source** of a `.loft` (SPEC-ADDON-194): a `.loft` whose provider is `youtube`
  (whatever its loft source, as today), or whose provider is a web provider, whose loft
  source is `web` and whose `loft_fetch_failures` is below the cap (3). A capped `web`
  `.loft` is not a frame source; a `web` `.loft` that was never looked up and is not
  capped is one, and its first frame request makes the lookup live.
- **Reclassification marker**: a row of `index_meta` with key
  `loft_source_web_reclassified`, written by the one-time migration (section 4).

## Required items

### 1. Normal flow

SPEC-ADDON-193, analysis:

1. **Upgrade.** On the first start of this build, one migration in `init_search_db`,
   after the `begin()` block that runs `_migrate_loft_columns` and before the
   vector-table migrations, in a transaction of its own, runs when the reclassification
   marker is absent: for every `.loft` row
   with loft source `other` it sets loft source NULL, `frame_scan_indexed`,
   `frame_ocr_read`, `frame_ocr_indexed` and `loft_candidates_done` false and
   `loft_fetch_failures` 0, then writes the marker, in one transaction. The classifier
   lives in the fetch, which reads the drive, so the migration cannot tell a web
   provider's `other` row from a `generic` one and reopens them all; the fetch closes the
   `generic` ones again without a network call. With the marker present it does
   nothing. A row with any other loft source is untouched. When it raises, its
   transaction rolls back, it logs one WARNING line `loft source reclassification
   failed (<exception class>)`, and startup continues without reclassifying.
2. **Queuing.** Unchanged in shape: an unclassified or analysable `.loft` with a stage
   wanted gets one `loft_media` task (new file 0, sweep backlog -10, reindex or
   prioritize 100). The sweep (`_resume_incomplete`) and `prioritize` treat a `web`
   `.loft` as they treat a YouTube one: the rebuild-only `frame_ocr` task for a stored
   read with rows missing, and the candidates wanted clause, both include `web`.
3. **The fetch** (`index_loft_media`), in order:
   1. Reads the `.loft`. Not accessible or unreadable: ends, nothing written, not
      counted. `None` or provider `generic`: loft source `other`, the four flags closed,
      ends, no network call. Provider `youtube`: writes `youtube`. A web provider: writes
      `web`.
   2. Stages wanted, the `index` policy, the model and engine checks, the yt-dlp
      presence check: as today.
   3. Looks the video up (`run_lookup`), as today. Fills a NULL duration from it.
   4. Storyboard step: only for loft source `youtube`. A `web` `.loft` makes no
      storyboard call and logs no storyboard line.
   5. Picks the rendition. None, for `youtube`: a counted failure, as today. None, for
      `web`: writes loft source `other`, closes the four flags, leaves the failure
      count as it is, records the result as an answered request for the pacing (`_note_result
      ("success")`), and ends; this is not a counted failure.
   6. Disk guard, download, duration check, candidates stage, scan, OCR read, small
      pictures, deletion, counting and the cap: as today, for both sources.
4. **Download.** `download_rendition` keeps downloading with yt-dlp, which applies the
   chosen format's `http_headers` and, with `curl_cffi` installed, impersonation itself.
   Its selector becomes `bv[height<=720][protocol=https]/bv*[height<=720][protocol=https]`
   (`DOWNLOAD_FORMAT`): a video-only format when one qualifies, otherwise a format that
   also carries audio. A muxed rendition's temporary file holds its audio track too;
   nothing reads it and it is deleted with the file.
5. **Using the result.** An analysable `.loft`'s frame text reaches search, find, the
   one-file Ask and the drive-wide Ask (`rag/context.py`, the frame-text snippets rule)
   as a YouTube `.loft`'s does; its scene frames join every selection that reads them.
6. **Scenes and Visual Index.** `GET /files/{id}/scenes` answers for a `web` `.loft` as
   for a YouTube one; for an unclassified `.loft` it still reads the `.loft` and accepts
   only provider `youtube`. A `web` `.loft` is eligible for the Visual Index on the terms
   of a YouTube `.loft` (`is_visual_index_file`, `enqueue_unprocessed`, the routes). A
   Visual Index scene frame of an analysable `.loft` is the `small` cache entry at its
   time, otherwise a `small` frame read live from its stream through the frame reader
   (`ensure_youtube_frame`, renamed if the implementer wishes), never ffmpeg on the
   `.loft`'s path.
7. **Status and dialog.** `/status` counts analysable `.loft`s as pipeline videos and
   never counts loft source `other`. `index-details` carries `loft_source` with the new
   value `"web"` (`IndexDetailsResponse.loft_source: Literal["youtube", "web",
   "other"] | None`, `api.ts` alike). The Index details dialog offers the `frame_ocr`
   row for a `.loft` exactly when `loft_source` is `"youtube"` or `"web"`, under the mode
   rule of a native video. The `loft_media` queue row's label becomes provider-neutral
   (section 9).
8. **Migrations that reopen work.** The `vec_clip` dimension reset reopens
   `loft_candidates_done` for an analysable `.loft` under the cap, and the text-model
   rebuild sets `frame_ocr_indexed` false for an analysable `.loft`, where both today
   name `youtube` only.
9. **Image.** `addons/intelligence/Dockerfile` and `Dockerfile.test` install
   `"yt-dlp[default,curl-cffi]>=2026.10.26"` in place of `"yt-dlp[default]>=2026.10.26"`.

SPEC-ADDON-194, live frames:

1. `GET /files/{id}/frame?t=&size=` on a cache miss for a `.loft` (`_extract_loft_frame`)
   reads the frame live, as for YouTube today, when the `.loft` is a frame source;
   otherwise it answers 400 `No frame source` as today. The read uses the lookup,
   `pick_format` (so a muxed rendition qualifies), `available_at`, and ffmpeg with the
   format's `http_headers` (`_header_option`), as `ensure_youtube_frame` does.
2. A one-file Ask about a `.loft` that is a frame source (`_has_frame_source`) takes the
   frames path or the single-image path exactly as a YouTube `.loft` does, and its
   `large` frames come from the same live read (`_youtube_frame_to_cache`). A `.loft`
   that is not a frame source keeps SPEC-ADDON-192's behaviour: no image attempted,
   image status `"none"`.
3. The prompt's type label (`_type_label`) is unchanged.

### 2. Failure cases

- **Lookup fails for a `web` `.loft`** (extractor error, HTTP 403 from a site that needs
  impersonation on an image without `curl_cffi`, timeout, private or removed): counted as
  for YouTube under the existing rule (only after an answered request in this process),
  capped at 3; loft source stays `web`. Log `loft_media lookup failed (file <id>)`.
- **No usable video format** (`web`: audio only, only HLS or DASH formats, an unknown video codec, no integer height, or a playlist with no formats): `other`,
  closed for good, not counted; only a CLIP regenerate of that file reopens it. Log
  `loft_media no rendition (file <id>)` as today.
- **Download fails** (CDN refuses, stall, space, time limit, short file): as today.
- **Live frame read fails** (194): the route's existing answers, 502 `Frame source
  unavailable` (no lookup, no rendition), 500 (ffmpeg), 504 (deadline). A CDN that would
  need impersonation for the stream itself fails here with 500 even though the download
  works; Ask then reports the image as unavailable, as for a YouTube frame failure.
- **The upgrade migration fails**: its own transaction rolls back, the WARNING line
  `loft source reclassification failed (<exception class>)` is logged, startup
  continues with every row as it was, the marker is not written, and the next start
  tries again.
- **A `.loft` whose provider changed** after classification (edited file): picked up only
  by a CLIP regenerate, which sets loft source NULL, as today.

### 3. States

Per `.loft`: loft source NULL / `youtube` / `web` / `other`; flags, failure count, OCR
requested and requested during a run as in SPEC-ADDON-117.

- NULL → read → `other` (None, `generic`) | `youtube` | `web` | unchanged (not
  accessible).
- `web` → lookup succeeded, no rendition → `other`. `web` → counted failures → capped
  (stays `web`, wanted stages closed). `web` → stages done → `web`.
- Any → CLIP regenerate → NULL.
- `other` → NULL only by the one-time upgrade migration or a CLIP regenerate.
- `youtube` never becomes `web` or the reverse without passing through NULL.
- Frame source (194): a YouTube-provider `.loft` is one in every state; a `web` `.loft`
  is one while its failure count is below 3 (looked up or not) and stops being one when
  it is capped or becomes `other`; NULL and `other` with a provider other than `youtube`
  are not.
- Not allowed: a network call for provider `generic`, or for loft source `other` with a
  provider other than `youtube`; a
  storyboard call for `web`; a counted failure for "no rendition" of `web`; the upgrade
  migration running a second time once the marker exists.

### 4. Data read and written

- `search.db` `indexed_files`: `loft_source` (new value `web`; the upgrade sets `other`
  rows to NULL), the four flags, `loft_fetch_failures`, `duration` (from NULL only); all
  rows the scan, OCR, candidates and Visual Index write, as for YouTube.
- `index_meta`: the reclassification marker (new row).
- Frame cache: `small` entries from the candidates stage and the Visual Index; `small`
  and `large` entries from live reads (194).
- `loft_media/` fetch directory: one temporary file, as today.
- The migration only adds a value and resets a derived classification; no column or
  table is dropped or renamed. An older build reads `web` as "not `other`" and fetches
  it, closing it as `other` (it classifies by provider `youtube` only), and its
  `IndexDetailsResponse` rejects `web` (500 on that file's Index details) until then.
- Nothing in core, nothing beside the `.loft`.

### 5. External services

- yt-dlp lookups and downloads against the referenced site and its CDN; ffmpeg reads of
  the stream URL for live frames, with the format's `http_headers` (the measured CDNs
  refuse requests without the `Origin`/`Referer` yt-dlp puts there). Some extractors need
  impersonation, which yt-dlp applies only with `curl_cffi`; the image gains it.
- The intelligence container reaches these sites over IPv4 only; nothing is configured
  for it.
- Slow: the existing limits (60 s lookup, 120 s stall, the time limit; 15 s per live
  frame). Down or refusing: counted after an answered request, capped at 3, and the
  shared pacing (30 s between backlog fetches, back-off after three refusals in a row)
  applies to web and YouTube fetches together. Wrong (not a video): as on a corrupt
  native file.
- No cookie, credential or account option is passed.

### 6. Authorization

Unchanged: workers act on indexed files; the drive's `index` policy gates the fetch;
the Visual Index keeps its feature, drive policy and `llm_cloud` checks; `/frame`,
`/scenes`, `scene-tile`, `index-details` and the Ask route keep their drive checks.

### 7. Effect on existing features

- YouTube `.loft`s and native videos: unchanged. A `.loft` whose provider is `youtube`
  stays a frame source whatever its loft source (`other` included) and is read live as
  today; no loft source check is added on the YouTube path. The only difference is that a YouTube video whose only
  qualifying formats are muxed now gets a rendition (not observed; YouTube serves
  video-only formats).
- `generic` `.loft`s: reopened once by the upgrade, then closed again by a local read.
- Media Import: transcription and captions of `.loft`s are unchanged; its player and
  time links are unchanged.
- The Scenes section and Scene candidates of a `web` `.loft` show the candidates built
  from its download (pictures from the small cache through `scene-tile`).
- Network, disk and CPU: about 124 more downloads worked through at backlog priority,
  one at a time and only while native frame work is idle; muxed renditions are larger
  (they carry audio).
- Tests that pin "only YouTube" behaviour change with this contract: families
  `test_spec_addon_076_*`, `test_spec_addon_078_youtube_scenes`,
  `test_spec_addon_108_video_frames`, `test_spec_addon_111_frame_scan_index`,
  `test_spec_addon_114_text_video_frames`, `test_spec_addon_117_*`,
  `test_spec_addon_118_loft_visual_index`, `test_spec_addon_133_*`,
  `test_spec_addon_146_*`, `test_spec_addon_171_file_ask`,
  `test_spec_addon_179_file_block`, `test_rag_context`, `test_reindex_endpoint`,
  `test_video_visual_router`, `test_video_scenes_endpoint`, and the frontend
  `IndexDetailsDialogLoft.test.tsx`, `ScenesSectionLoftVisualIndex.test.tsx`.
- Test families that must still pass unchanged: `test_spec_addon_119_loft_fetch_counting.py`,
  `test_spec_addon_119_loft_fetch_pacing.py`, `test_spec_addon_121_loft_fetch_storyboard.py`,
  `test_spec_addon_078_youtube_storyboard.py`, `test_spec_addon_079_scene_tiles.py`,
  `test_z_clip_thumbnail_dispatch.py`.

### 8. Error behavior

Viewers see nothing new on failure: a `web` `.loft` has no frame text or Visual Index
until a fetch succeeds, and its `/frame` and Ask frame failures look like a YouTube
`.loft`'s. The operator sees the existing `loft_media` log lines (file id only) and
pending counts. No log line, stored error or response carries a URL, a signed URL or a
request header: lookups log only the scrubbed last stderr line, downloads discard
yt-dlp's output, ffmpeg's output is captured and only its return code is logged, and the
only `httpx` fetches (storyboard sheets, covered by `_SIGNED_FETCH`) stay YouTube-only,
so the filter needs no other host.

### 9. User-visible behavior

- A `web` `.loft` gets 「画面内の文字」 passages and find rows, scene candidates and scene
  pictures, a Visual Index in its Scenes section, frame text in both Asks, and Ask frames.
- The Index details dialog offers **Text in video** for it.
- The index widget's `loft_media` row is labelled 「リンク先の映像解析」 / "Linked video
  analysis" (was 「YouTube の映像解析」 / "YouTube video analysis"); place, icon and file
  name are unchanged.
- A `.loft` whose lookup yields no usable video format (audio only, only HLS or DASH formats, an unknown video codec, no integer height, or a playlist with no formats) shows no change: it
  stays without frames for good, until a CLIP regenerate of that file.
- A `web` `.loft` whose lookups failed three times stops offering Ask frames and `/frame`
  (`No frame source`), as it has no frame text or Visual Index either.
- Citations and transcript seeks of a `web` `.loft` behave as today.

### 10. Non-functional

- One fetch at a time; the disk guard and download stop rules; deletion after use.
- Privacy: the referenced video is kept only while processed; a muxed rendition's audio
  is kept on disk for that time too and is not read.
- Docs name no site beyond YouTube, Vimeo and SoundCloud.

### Verification

`agent_cannot_verify` covers real third-party calls. Acceptance tests replace `run_lookup`,
the yt-dlp download and ffmpeg with doubles, as the YouTube tests do, using descriptions
with only muxed formats, only audio formats, and both kinds. `DOWNLOAD_FORMAT` and
`pick_format` are compared on the same descriptions through yt-dlp's own format selector
(installed in the test image). R-5 runs a real fetch of a non-YouTube `.loft` on a
cloned stack; the human checks one in production.

### Project questions (`docs/process/PROJECT.md`)

- Docker: the intelligence `Dockerfile` and `Dockerfile.test` (CRITICAL risk zone of
  their repository; not a protected path of the core).
- Migrations: one additive data migration guarded by an `index_meta` marker; no schema
  change.
- i18n: the label in `addons/intelligence/frontend/messages/{ja,en}.json`.
- Docs:
  - `docs/addons/intelligence.md`: the privacy note, "YouTube references", the frame
    route, "Reading a reference's whole video" and the container requirements extend to
    web references; the image's `yt-dlp[default,curl-cffi]` is stated.
  - `docs/reference/api.md`, Ask about one file: the availability row's "a `.loft` counts
    only when it can be read and names a YouTube source" becomes a `.loft` that is a frame
    source (YouTube, or a web reference that is classified and not given up), and "A
    YouTube `.loft` or other video with indexed text" names a web `.loft` that is a frame
    source too.
  - `docs/user-guide/search.md`, Scene candidates: "A YouTube reference can be found this
    way too…" also covers a reference to a video on another site once its video has been
    read.

## Touch points

- `addons/intelligence/app/youtube_source.py`: `GENERIC_PROVIDER`, `pick_format`
  (muxed fallback), `DOWNLOAD_FORMAT`, `download_rendition`, `ensure_youtube_frame`,
  `_run_ffmpeg` / `_header_option` (headers, unchanged), `_SIGNED_FETCH` (unchanged).
- `addons/intelligence/app/workers/loft_media.py`: classification in `_fetch`, the
  storyboard step gate, the no-rendition path for `web`.
- `addons/intelligence/app/indexer.py`: `get_index_status` (pipeline frame filter),
  `_resume_incomplete` (sweep filter, rebuild-only `frame_ocr`, candidates clause),
  `prioritize` (`rebuild_only`, `wants_candidates`), `_reopen_unclassified_lofts`.
- `addons/intelligence/app/database.py`: the one-time reclassification migration,
  `_migrate_vec_clip_if_needed` (candidates reopen), the text-model rebuild in
  `_migrate_vec_text_if_needed`, `index_meta`.
- `addons/intelligence/app/models.py`: `IndexedFile.loft_source` values.
- `addons/intelligence/app/workers/video_visual.py`: `is_visual_index_file`,
  `_read_or_extract_frame`, `enqueue_unprocessed`.
- `addons/intelligence/app/workers/clip.py`: storyboard leg (unchanged, YouTube only).
- `addons/intelligence/app/routers/scenes.py`: `_require_youtube_loft`.
- `addons/intelligence/app/routers/files.py`: `_extract_loft_frame` and `GET
  /files/{id}/frame`, the `frame_ocr` reindex gate, `GET /files/{id}/index-details`,
  `GET /files/{id}/scene-tile` (unchanged).
- `addons/intelligence/app/routers/video_visual.py`: `GET /files/{id}/visual-index`,
  `POST /files/{id}/visual-index/generate`.
- `addons/intelligence/app/rag/file_question.py`: `_has_frame_source` (now reads
  `indexed_files.loft_source`), `_youtube_frame_to_cache`, `is_text_video`, availability.
- `addons/intelligence/app/routers/rag.py`: the file question's `image_applies`, which
  calls `_has_frame_source`.
- `addons/intelligence/app/rag/context.py`: `_is_youtube_loft`.
- `addons/intelligence/app/schemas.py`: `IndexDetailsResponse.loft_source`.
- `addons/intelligence/frontend/IndexDetailsDialog.tsx`, `addons/intelligence/frontend/api.ts`,
  `addons/intelligence/frontend/messages/en.json`, `addons/intelligence/frontend/messages/ja.json`.
- `addons/intelligence/Dockerfile`, `addons/intelligence/Dockerfile.test`.
- Tests: the families named in section 7, plus `tests/test_spec_addon_141_ytdlp_node_runtime.py`
  (the image's yt-dlp), `tests/test_spec_addon_114_text_video_frames.py` (it holds the
  SPEC-ADDON-192 cases), and `tests/loft_media_world.py`, `tests/youtube_frame_doubles.py`.
- Tables: `indexed_files`, `index_meta`, `video_frame_scans`, `video_frame_texts`,
  `embeddings`/`vec_clip`/`vec_text`, FTS, Visual Index tables; the frame cache; the
  `loft_media/` directory.
- Worker: `loft_media`; endpoints `/frame`, `/scenes`, `/visual-index`,
  `/visual-index/generate`, `/index-details`, `/status`, `/reindex`.
- Docs: `docs/addons/intelligence.md`, `docs/reference/api.md` (Ask about one file:
  availability and the text-video sentence), `docs/user-guide/search.md` (Scene
  candidates, the YouTube reference paragraph).
- Rules: `.claude/rules/design-decisions.md` (Intelligence, drive policy),
  `.claude/rules/backend-conventions.md` (additive migrations, no language rules),
  `.claude/rules/frontend-conventions.md` (i18n).
- The core's `addons/intelligence` submodule pointer and `docs/specs/INDEX.md`.
- No protected path.

## Invariants

I1. (SPEC-ADDON-193) A fetch classifies a `.loft` before any network call: `read_loft` returning `None` or provider `generic` writes loft source `other` and closes `frame_scan_indexed`, `frame_ocr_read`, `frame_ocr_indexed` and `loft_candidates_done`; provider `youtube` writes `youtube`; any other provider writes `web`; raising writes nothing.
I2. (SPEC-ADDON-193) A `web` `.loft` whose lookup succeeds and whose `pick_format` returns `None` ends with loft source `other`, those four flags closed, its failure count not increased, no download, and no counted failure; a `youtube` `.loft` in the same case is a counted failure as before.
I3. (SPEC-ADDON-193) A `.loft` of provider `generic`, and a `.loft` of loft source `other` whose provider is not `youtube`, is never looked up, downloaded or read live by any path, while a `.loft` of provider `youtube` is read live as before whatever its loft source; a `web` `.loft` gets no storyboard lookup, no storyboard rows and no `frames/{id}/tiles/` from either the fetch or the storyboard leg.
I4. (SPEC-ADDON-193) `pick_format` returns the tallest video-only format (ties: `avc1`, then mp4) when one exists; otherwise the tallest muxed format by the same ranking; otherwise `None`; it never returns a format that is not `https`, has no video codec, no URL, or a height that is not an integer in 1..720.
I5. (SPEC-ADDON-193) For every lookup description for which `pick_format` returns a format, yt-dlp's selector `DOWNLOAD_FORMAT` selects a format, and it selects a video-only one whenever the description has a video-only format.
I6. (SPEC-ADDON-193) For the same downloaded pictures, the candidates stage, the scan and the frame OCR of a `web` `.loft` write the same rows, cache entries and flags as for a YouTube `.loft` of that file id, and its frame text reaches search, find, the one-file Ask and the drive-wide Ask (the frame-text snippets of `rag/context.py`) through the same paths.
I7. (SPEC-ADDON-193) With the reclassification marker absent, the start sets every `.loft` row of loft source `other` to loft source NULL with `frame_scan_indexed`, `frame_ocr_read`, `frame_ocr_indexed` and `loft_candidates_done` false and `loft_fetch_failures` 0, changes no other row, and writes the marker in the same transaction, a transaction of its own; with the marker present it changes nothing; a failure writes neither, logs one WARNING line `loft source reclassification failed (<exception class>)`, lets startup continue, and the next start runs it again.
I8. (SPEC-ADDON-193) A `web` `.loft` is eligible for the Visual Index exactly as a YouTube `.loft` is (not when capped); its scene frame is the `small` cache entry at its time or else a `small` frame read live from its stream, never ffmpeg on the `.loft`'s path; a `.loft` of loft source `other` or NULL is never eligible (`visual-index` answers `eligible: false`, generate answers 404).
I9. (SPEC-ADDON-193) `/status`, `_resume_incomplete` and `prioritize` treat a `web` `.loft` as a YouTube `.loft` (pending counts, the rebuild-only `frame_ocr` task when its read is stored and its rows are not, the candidates clause, the fetch at -10 or 100), and never count or queue a `.loft` of loft source `other`; the `vec_clip` dimension reset reopens `loft_candidates_done` and the text-model rebuild sets `frame_ocr_indexed` false for a `web` `.loft` as for a YouTube one.
I10. (SPEC-ADDON-193) `GET /files/{id}/scenes` answers for a `web` `.loft` as for a YouTube one, and 400 `Not a video file` for a `.loft` of loft source `other` and for an unclassified `.loft` whose provider is not `youtube`.
I11. (SPEC-ADDON-193) `index-details` carries `loft_source` `"web"` for a `web` `.loft`, and the Index details dialog offers the `frame_ocr` row for a `.loft` exactly when `loft_source` is `"youtube"` or `"web"`, under the mode rule of a native video.
I12. (SPEC-ADDON-193) YouTube and `web` fetches share one pacing state: the 30 s pause, the refusal run, the back-off and "counted only after an answered request" apply to their results together, and a `web` lookup that yields no rendition is an answered request.
I13. (SPEC-ADDON-193) No log line, stored error or HTTP response written by a lookup, download, fetch or live frame read of any `.loft` contains a URL, a signed URL, a request header, or a path segment or query value of 6 or more characters from the stored URL (what `_scrub` removes from the one stderr line a failed lookup logs).
I14. (SPEC-ADDON-193) `addons/intelligence/Dockerfile` and `Dockerfile.test` install `yt-dlp[default,curl-cffi]` at version 2026.10.26 or later, and in the test image `curl_cffi` imports and yt-dlp lists at least one impersonation target.
I15. (SPEC-ADDON-193) The `semanticSearch.tasks.loft_media.label` message is 「リンク先の映像解析」 in ja and "Linked video analysis" in en.
I16. (SPEC-ADDON-194) On a cache miss, `GET /files/{id}/frame` for a `.loft` that is a frame source reads the frame from the rendition `pick_format` returns, passing that format's `http_headers` to ffmpeg, under the deadline, slot and description-cache rules of YouTube frames; for a `.loft` that is not a frame source (a capped `web` `.loft` included) it answers 400 `No frame source`, makes no lookup and writes no file; a `web` `.loft` below the cap that was never looked up is a frame source and gets the live lookup.
I17. (SPEC-ADDON-194) A one-file Ask about a `.loft` that is a frame source (availability, the frames path for a text video, the frames of a text-less video, the single-image attempt) behaves as for a YouTube `.loft`, its `large` frames read live as I16 states; a `.loft` that is not a frame source (a capped `web` `.loft` included) is answered as a non-frame-source `.loft`: availability as SPEC-ADDON-108 I1 as revised states, image status `"none"`, and no image attempted.

## Revises

SPEC-ADDON-117 I1. A `.loft` of source `other` is never looked up or downloaded and keeps its flags closed; an unclassified `.loft` is read and classified before any network call; `read_loft` returning `None` or provider `generic` gives `other`, provider `youtube` gives `youtube`, any other provider gives `web` (which becomes `other` when its lookup succeeds and yields no rendition), and raising gives no change.
SPEC-ADDON-117 I2. A fetch downloads at most one rendition, of height at most 720, over `https`, video only when such a format exists and otherwise one that also carries audio, with yt-dlp (`-f "bv[height<=720][protocol=https]/bv*[height<=720][protocol=https]"`, `--http-chunk-size 10M`, `--no-playlist`, `--ignore-config`, the stored URL, and no cookie, credential or account option) to the fetch directory only; it stops the download after 120 s without growth, when free space falls below 1 GiB, or at the time limit; the downloaded file is deleted when the fetch ends, whatever happened; at start the fetch directory is emptied before any fetch is queued; nothing is written next to the `.loft`; log lines and stored errors name only the file id.
SPEC-ADDON-117 I4. For the same pictures, the scan and the frame OCR of a YouTube or web `.loft` write the same rows and flags as for a native video of that file id, and its on-screen text reaches search, find, the one-file Ask and the drive-wide Ask through the same paths.
SPEC-ADDON-117 I6. The failure count changes only by a counted failure (+1), a fetch whose stages all set their flags (to 0), or a reindex or CLIP regenerate (to 0), and never by a candidates-only fetch (SPEC-ADDON-146); at 3 the wanted stages are closed with no scan row and no text; a not-accessible `.loft`, an unavailable model or engine, the disk guard, a missing yt-dlp, a lookup or download failure not directly preceded by a YouTube or web success, and a web `.loft`'s lookup that yields no rendition are never counted; a download whose probed duration is below 95% of a known lookup duration is counted.
SPEC-ADDON-117 I7. Under `features.video_frame_ocr` `manual`, a fetch runs the OCR read only for a file in OCR requested, and a file stays in OCR requested until an OCR read of it has run (a request recorded during a run survives that run's end); under `false` a fetch never runs it; a `frame_ocr` reindex of a `.loft` of source `other` answers 422; a YouTube or web `.loft` with the read stored and the rows not built gets the rebuild-only task and no download; neither worker reads a `.loft`'s own path, and given a `.loft` without a downloaded source each writes nothing and changes no flag.
SPEC-ADDON-117 I8. A Visual Index scene of a YouTube or web `.loft` uses the `small` cache entry at its time when one exists and otherwise `ensure_youtube_frame` at `small` (a live read of its stream), and never runs ffmpeg on the `.loft`'s path; eligibility, policy and `llm_cloud` decide its runs exactly as a native video's, except that a capped `.loft` is not eligible; any other `.loft` is never eligible, its `visual-index` answers `eligible: false` and its generate answers 404.
SPEC-ADDON-117 I10. On every start, the fetch directory is emptied and every unclassified `.loft` with no scan row and no frame-text row has its three flags opened, both before any `loft_media` task is queued, and no native video's or classified `.loft`'s flags are changed by that step; `/status` counts pipeline videos (native videos, YouTube and web `.loft`s) and unclassified `.loft`s as native videos with the same flags (`pending.frame_ocr` under `on_index` only), except that a native video's outdated read (SPEC-ADDON-133) counts as pending frame OCR and a `.loft` is never outdated, and never counts a `.loft` of source `other`.
SPEC-ADDON-117 I12. `index-details` carries `loft_source` (`"youtube"`, `"web"`, `"other"` or `null`), and the Index details dialog offers the `frame_ocr` row for a `.loft` exactly when it is `"youtube"` or `"web"`, under the mode rule of a native video.
SPEC-ADDON-119 I2. A failure result (lookup or download) changes the failure count only when the previous YouTube or web result was a success; an uncounted failure changes no flag and queues the file again at -10 behind the backlog.
SPEC-ADDON-144 I5. A YouTube or web `.loft` whose candidates stage succeeded has scene candidates equal to what SPEC-ADDON-144 gives for its downloaded file and the duration of step 5.1, no change frame, `loft_candidates_done` and `clip_indexed` true, and no `frames/{id}/tiles/` directory unless the removal failed; its cache entries follow SPEC-ADDON-117 I11 as revised.
SPEC-ADDON-144 I8. A YouTube, web or unclassified `.loft` with `loft_candidates_done` false and fewer than 3 counted failures is wanted by a fetch, and `prioritize` on it queues a fetch at priority 100 even when its frame text is read but not indexed; one with its scan and OCR done downloads once and runs only the candidates stage; a native video or a `.loft` of source `other` is never selected by the sweep for this flag, and classification as `other` sets the flag true.
SPEC-ADDON-144 I11. The `vec_clip` dimension migration leaves every YouTube or web `.loft` under the cap with `loft_candidates_done` false and every capped `.loft` with it true.
SPEC-ADDON-111 I8. Only native videos and YouTube or web `.loft`s are ever scanned, and every active one with the flag false is queued (a YouTube, web or unclassified `.loft` as its SPEC-ADDON-117 fetch), new videos and regenerates ahead of the backfill; purging a file and the orphan cleanup remove its scan row, its change frames and their vectors; a `vec_clip_change` dimension mismatch recreates the table and changes no file's flag; a CLIP regenerate of either queues one scan (a fetch for a `.loft`) and sets its flag false, unless one is running, when it is recorded and applied as SPEC-ADDON-117 step 8 says.
SPEC-ADDON-111 I10. Every item of the scenes route and of `list_video_scenes` carries `frame_time`, `list_video_scenes` fetches each scene's frame at its `frame_time`, and `/status` counts native videos and YouTube or web `.loft`s whose scan is pending, and unclassified `.loft`s with an open flag, in `pending.frame_scan` and `pending.total`, shown as the Scene change scan bar and queue row.
SPEC-ADDON-066 I4. An unreachable file (checked before reading and again after an ffmpeg error or stall, or a render error), or an engine that cannot be created at the start or partway, writes nothing and leaves every flag as it was; a file that is no longer an active row at write time gets nothing written; neither reader sends anything over the network (a YouTube or web `.loft` is read from the file its SPEC-ADDON-117 fetch downloaded) or writes or removes another file's rows; purging a file deletes its `video_frame_texts` and `pdf_page_ocr_texts` rows.
SPEC-ADDON-066 I7. With `on_index`, a new file's frame or page task is queued at priority 0, backlog tasks at -10 and a reindex at 100 (for a `.loft`, as its SPEC-ADDON-117 fetch); with `manual` only reindex or prioritize queue it; with `false` never, and reindex answers 422 for `frame_ocr` or `page_ocr`, as it does for a task on a file of the wrong type (a `.loft` of source `other` is one); a mode change takes effect only after a restart and removes no stored text. A file that is neither a video nor a YouTube, web or unclassified `.loft` never gets a frame task and one that is not a PDF never gets a page task, and neither counts as pending. `pending.frame_ocr` and `pending.page_ocr` count only under `on_index`, and only then join `pending.total`. The rebuild-only frame task, which calls no engine, is the exception: `_resume_incomplete` queues it under every mode.
SPEC-ADDON-076 I1. For a `.loft` whose JSON `provider` is `youtube`, or is neither `youtube` nor `generic` with loft source `web` and fewer than 3 counted fetch failures (SPEC-ADDON-194), `GET /files/{id}/frame` returns the video stream's frame at `t`, `small` 320 px wide q70 or `large` with its long edge at most 1280 px and never enlarged, and stores it under the same cache path a native frame uses; for any other `.loft`, an unreadable `.loft`, or one without a `url`, it answers 400 and writes nothing.
SPEC-ADDON-076 I3. One request spends at most 15 s in all, lookup and ffmpeg together; at most 4 ffmpeg runs for `.loft` frames, YouTube and web together, go at once in a process, and a request that cannot take a slot in time answers 504; concurrent requests for one file id share one lookup, and a waiting request whose deadline passes neither fails the others nor ends the lookup.
SPEC-ADDON-076 I6. Ask on a `.loft` that is a frame source (SPEC-ADDON-194: provider `youtube`, or another non-`generic` provider with loft source `web` below the failure cap) and has a text chunk, with a profile that can see, sends the frame set of SPEC-ADDON-114 read through the `large` frame route, under every invariant of SPEC-ADDON-071 (profile, `llm_cloud`, one slot, nothing stored or logged but the `large` cache entries); any frame failure leaves that frame out, and when none is sent the answer is from the text with `"unavailable"`; such a `.loft` with no text chunk is answered from frames by SPEC-ADDON-108; Ask on any other `.loft` is unchanged apart from the file block and rules of SPEC-ADDON-179, SPEC-ADDON-180 and SPEC-ADDON-181.
SPEC-ADDON-076 I9. `GET /files/{id}/scenes` for a YouTube or web `.loft` returns the selection a native video gets from the same rows (with no change frames and no scan), makes no network call and no LLM call, and writes nothing; for any other `.loft` it answers 400 `Not a video file`; for a native video it answers as SPEC-ADDON-113 states.
SPEC-ADDON-076 I10. No passage of a `.loft` carries a `frame_url`, and on a drive that holds no YouTube or web `.loft` every result of `/search` and `/search/scene-segments`, with its score and order, is the same as before this change.
SPEC-ADDON-108 I1. A video with at least one `transcript_chunks` or `fts_text_content` row gets the availability it had before SPEC-ADDON-108, the passages it had then with its repeated frame-text lines removed as SPEC-ADDON-171 states, and its frames by SPEC-ADDON-114; availability answers `true` for a text-less video only when some profile can see, and `false` for audio with no text chunk and for a `.loft` that is unreadable or is not a frame source (SPEC-ADDON-194: provider `youtube`, or another non-`generic` provider with loft source `web` below the failure cap).
SPEC-ADDON-188 I8. A file question about a `.loft` that is not a frame source (SPEC-ADDON-194) reports image status `"none"` and prepares no image, while a frame-source `.loft` with text still takes the frames path.

## Checked, no action

- **Time links in Intelligence's frontend** (citation seeks, transcript seeks, the
  inline citation panel): they go through the YouTube IFrame player; for a `web` `.loft`
  they stay as today. Out of scope by the human's choice (2026-11-28).
- **Storyboard (`sb0`)**: YouTube publishes it; other sites do not. The storyboard leg
  keeps answering "not YouTube" for a `web` `.loft` (SPEC-ADDON-076 I8 as revised stays
  true), and the fetch's storyboard step is skipped for `web`.
- **Transcription**: Media Import's speech-to-text already covers non-YouTube `.loft`s;
  the download is not transcribed.
- **Quality above 720p**: the 720p cap is kept for every provider.
- **Caching downloads**: the download is deleted after use, as for YouTube.
- **Stripping the audio of a muxed rendition** (a remux or `-an` post-processing step):
  the file is temporary and its audio is never read; the extra step would add a second
  write of the whole file for no observable gain.
- **Per-provider pacing**: a held backlog task is put back at the head of the backlog, so
  a separate pacer per provider would let a held YouTube task block web tasks behind it
  anyway; one shared pacer is kept. A site that refuses many references in a row slows
  the YouTube backlog too; new files and requests are never held.
- **Classifying `web` only after a successful lookup** (the direction first proposed):
  an unclassified `.loft` that fails its lookup three times would stay NULL, so the
  start-time reopen of unclassified `.loft`s would open its flags on every start and
  `/status` would count it as pending for ever. Writing `web` at the read, as `youtube`
  is, and downgrading to `other` when the lookup shows no usable format avoids both.
- **Running the upgrade on every start without a marker**: it would reopen every `other`
  row, audio-only ones included, and look them up again on every start.
- **A `.loft` whose provider is a web provider but whose loft source is still NULL** has
  no frame source for `/frame` and Ask until its fetch classifies it; a lookup per frame
  request to find out was not worth it, and YouTube needs no classification because its
  provider alone says it has video.
- **A CDN that requires impersonation for the stream itself**: the download goes through
  yt-dlp, which applies it; a live frame read through ffmpeg cannot, and would fail with
  500. Not observed on the measured providers.
- **`_SIGNED_FETCH`**: it filters the `httpx` logger, which only the YouTube storyboard
  sheet fetches use. Web fetches go through yt-dlp and ffmpeg subprocesses whose output
  is discarded or scrubbed (section 8), so no other host is added. `_scrub` keeps an
  identifier shorter than 6 characters from the stored URL; I13 promises only what it
  removes, and it is unchanged.
- **The `available_at` wait** (`_wait_until_available`): harmless for formats that do not
  carry it; unchanged.
- **The prompt's type label** (`_type_label`, "web link (<provider>)"): already
  provider-neutral; unchanged.
- **Renaming `ensure_youtube_frame`, `_youtube_frame_to_cache`, `_is_youtube_loft`,
  `_require_youtube_loft`, the `youtube frame failed` / `youtube storyboard` log lines**:
  left to the implementer; operators may grep the log lines, so their text is kept.
- **SPEC-ADDON-144 I10** (the column-adding migration sets `loft_candidates_done` true for
  `other` rows) stays true of that migration; the new upgrade is a separate migration and
  is stated in I7.
- **SPEC-ADDON-114 I8** ("a `.loft` that is not a text video ... answer as before"): a
  `web` `.loft` with text and a frame source becomes a text video, and one without text
  becomes a text-less video answered by SPEC-ADDON-108, which the revised SPEC-ADDON-108
  I1 covers; I8's own sentence is not revised.
- **SPEC-ADDON-136 I7** (find outlines on the player): it draws for a native video and a
  YouTube `.loft` only. A `web` `.loft` now has frame-text rows with `boxes`; whether its
  player (a Media Import embed, or core's `VideoPlayer` with `src`) draws them is not
  changed by this spec and is checked in R-5.
- **SPEC-ADDON-117 I3, I5, I9, I11, I13; SPEC-ADDON-121; SPEC-ADDON-133; SPEC-ADDON-079 I1;
  SPEC-ADDON-089 I7; SPEC-ADDON-090 I9; SPEC-ADDON-178 I1**: still true as written or as
  last revised (they speak of `.loft`s generally, of source `other`, or of the row's
  place, not of its label).
- **Rollback**: an older build fetches a `web` row, finds the provider is not YouTube and
  closes it as `other`; after re-upgrading, the marker is already set, so such a row stays
  closed until a CLIP regenerate. An older build's `IndexDetailsResponse` rejects `web`
  until then. Accepted for a personal tool where a rollback is rare.
- **A design artifact**: no new screen; one label changes.
- **Docs**: the three pages in the Project questions name only YouTube, Vimeo and
  SoundCloud, as today.
- **Site names**: no site beyond YouTube, Vimeo and SoundCloud is named in this spec, its
  tests, fixtures, commit messages, PR text or docs; fixtures use made-up hosts.
- **The MCP tools** `get_video_frame` and `list_video_scenes` (`mcp-server/src/tools/video.ts`)
  answer a `.loft` whose provider is not `youtube` with an error carrying its URL, without
  calling the addon (SPEC-CORE-021 I1, I3, I5, I6 as revised in `youtube-frames.md`). The
  human's scope names Ask frames and `/frame` misses, not the MCP tools, so they are left
  as they are and those invariants stay true; opening them is a separate core change.
- **Revises ids**: each line uses the first `SPEC-ID:` line of the spec that holds the
  invariant (SPEC-ADDON-076 for `youtube-frames.md`, SPEC-ADDON-117 for
  `youtube-full-pipeline.md`, SPEC-ADDON-111 for `representative-frames-v3.md`,
  SPEC-ADDON-144 for `scene-frames-ten-second-fill.md`, SPEC-ADDON-188 for
  `loft-non-youtube-errors.md`); the base text is the latest approved revision.

### Questions for the human

- **A `web` `.loft` with no usable video format becomes `other` for good.** Audio only,
  only HLS or DASH formats, an unknown video codec, no integer height, or a playlist with
  no formats all close the file, and only a CLIP regenerate of that file reopens it; a
  site that later starts serving plain https video is not picked up by itself.
  Recommendation: accept. Re-trying closed files on a schedule would look up every
  audio-only reference again for ever, and the regenerate is there for the rare file
  that changes.
