# Triage: r6

## Trajectory

This run:
- none

Earlier runs:
- none

C findings so far: 0

## Verdict

Verdict: FAIL

Reasons:
- open finding claude-read:F1 is bucket A or BLOCKER
- open finding claude-read:F2 is bucket A or BLOCKER

## Read coverage

Product files:
- addons/media_import/backend/provider_registration.py — full: Read whole file.
- addons/media_import/backend/router.py — partial: Lines 1-100 read; the stream route hunk read in the diff.
- addons/media_import/backend/x_stream.py — full: Read whole file.
- addons/media_import/frontend/messages/en.json — full: Changed hunk read in the diff.
- addons/media_import/frontend/messages/ja.json — full: Changed hunk read in the diff.
- addons/media_import/frontend/players/XPlayer.tsx — full: New file, whole content in the diff.
- addons/media_import/frontend/players/registerMediaImportPlayers.ts — full: Read whole file.

Test files:
- addons/media_import/backend/tests/test_spec_addon_142_ytdlp_node_runtime.py — partial: Changed hunks only, from the diff.
- addons/media_import/backend/tests/test_spec_addon_197_x_provider.py — full: New file, whole content in the diff.
- addons/media_import/backend/tests/test_spec_addon_198_x_stream_access.py — full: New file, whole content in the diff.
- addons/media_import/backend/tests/test_spec_addon_198_x_stream_entries.py — full: New file, whole content in the diff.
- addons/media_import/backend/tests/test_spec_addon_198_x_stream_relay.py — full: New file, whole content in the diff.
- addons/media_import/backend/tests/x_stream_support.py — full: New file, whole content in the diff.
- addons/media_import/frontend/players/__tests__/XPlayer.ja.test.tsx — full: New file, whole content in the diff.
- addons/media_import/frontend/players/__tests__/XPlayer.test.tsx — full: New file, whole content in the diff.
- addons/media_import/frontend/players/__tests__/registerMediaImportPlayers.x.test.ts — full: New file, whole content in the diff.

## Needs a human

### unspecified_behavior

Note: httpx logs every upstream media request with its URL at INFO in the backend log.
- claude-read: httpx logs every upstream media request with its URL at INFO in the backend log.
  - F10 × I3 = 30, claude-read: Every X playback writes media URLs to the log; the user sees it only when reading logs.
  - F10 × I2 = 20, claude-verify: Each stream range request, so every play and every seek, writes the signed media URL into the backend log at INFO; this adds log noise and breaks I10, but nothing visible in the player changes.

## Unspecified behavior, recorded

- claude-read: The shared httpx.AsyncClient is created lazily and never closed on shutdown.
  - F0 × I1 = 0, claude-read: Only matters at process exit; the user sees nothing.
  - F1 × I1 = 1, claude-verify: This only matters at backend shutdown, when the process exits with the shared client still open; the user sees nothing.
- claude-read: A failed resolution is not cached, so each range request after a yt-dlp failure runs yt-dlp again.
  - F1 × I2 = 2, claude-read: A post that cannot be resolved triggers a new yt-dlp run on each retry; the player shows the failure view after the first error anyway.
  - F2 × I2 = 4, claude-verify: When a post is deleted or yt-dlp breaks, every following request runs yt-dlp again, but XPlayer switches to its fallback link after the first onError, so the user sees a few seconds of delay and then the link.
- claude-verify: _post_url_for does a synchronous SessionLocal query and reads the .loft file inside the async relay handler, so this work blocks the event loop.
  - F10 × I1 = 10, claude-verify: Every stream request does a short blocking DB query and file read on the loop, which the user does not notice on a home LAN.
  - single-scored

## Findings

A: 2
B: 2
C: 0

### claude-read:F1 — bucket A, MEDIUM, open

Claim: Each upstream request the stream endpoint sends produces an httpx INFO log line containing the full video.twimg.com media URL, and the backend root logger is configured at INFO, so stream-endpoint log lines contain the media URL.
Impact: Every played X video (every range request of a viewing) writes the media URL to the backend log, contrary to I10 and §10's privacy statement; the test suite cannot detect it because it filters httpx loggers out.
Evidence: addons/media_import/backend/x_stream.py:285-289 sends through a shared httpx.AsyncClient; httpx logs 'HTTP Request: GET <url> "HTTP/1.1 206 ..."' at INFO on its 'httpx' logger; backend/app/main.py:37-40 logging.basicConfig(level=logging.INFO) with no httpx level override (no match for getLogger('httpx') under backend/app). Test helper addons/media_import/backend/tests/x_stream_support.py own_records() excludes records whose name starts with 'httpx'/'httpcore', so assert_no_url_logged never sees them.
Repro: not_reproduced; reasoning: play any x .loft on the running backend and read the backend log for 'HTTP Request: GET https://video.twimg.com/'. Mutation view: the existing tests pass whether or not httpx logs the URL, because of the own_records filter.
Introduced: introduced
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> Set the 'httpx' (and 'httpcore') logger to WARNING for this client or globally, or pass a client with event hooks that do not log URLs; drop the httpx/httpcore exclusion from own_records so the test checks it.

</details>

### claude-read:F2 — bucket A, LOW, open

Claim: When a request's deadline passes while its resolution is still queued behind four running ones, asyncio.wait_for cancels the wrap_future wrapper, which cancels the pending concurrent future, so the resolution never runs and other requests joined to it receive CancelledError instead of a result.
Impact: In the rare case of five or more different X files resolving at once with slow yt-dlp, a 504 cancels the queued resolution instead of leaving it running and storing its entry; joined requests fail without a clean status.
Evidence: addons/media_import/backend/x_stream.py:259 `asyncio.wait_for(asyncio.wrap_future(future), remaining)`; asyncio's _chain_future cancels the source concurrent future when the destination is cancelled, which succeeds while the future is still pending in _executor (max_workers=4, x_stream.py:76). `except Exception` at :262 does not catch CancelledError. The 504 test (test_spec_addon_198_x_stream_entries.py, resolution past the deadline) only covers a running resolution, where cancel() returns False.
Repro: not_reproduced; reasoning: hold four resolutions on the gate, start a fifth with a short REQUEST_DEADLINE_SECONDS, release the gate after the 504, observe ydl.extracts for the fifth file stays 0 and no entry is stored.
Introduced: introduced
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> Wrap with asyncio.shield(asyncio.wrap_future(future)) so the timeout does not cancel the shared future.

</details>

### claude-read:F3 — bucket B, INFO, open

Claim: An upstream 206 (or 416) answered to a request that carried no Range is relayed as-is rather than answered 502.
Impact: Not reachable with video.twimg.com in normal use; only a deviation from the answer table.
Evidence: addons/media_import/backend/x_stream.py:370-381 relays 206 and 416 without checking that the browser sent Range; I4 lists 206 only for a request with Range and says every other upstream answer returns 502.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:F4 — bucket B, INFO, open

Claim: The diff reaches places not in the touch-point list: backend/app/auth.py (check_drive_access, get_unlocked_groups), backend/app/database.py (SessionLocal), backend/app/models (File), backend/app/services/diskpath.py (resolve_on_disk via service._resolve_drive_file_path), backend/app/main.py (root logging level, which decides F1), frontend/src/components/loft/types.ts (LoftEmbedProps), and addons/media_import/frontend/slots.ts (the import path I9 is stated against).
Impact: A reviewer following the touch-point list would not check the logging configuration that breaks I10, nor the auth helpers that I3's 404/410 order relies on.
Evidence: x_stream.py:22-26 imports app.auth, app.database, app.models and service helpers; router.py:37 get_unlocked_groups; service.py:367-373 resolve_on_disk; XPlayer.tsx imports @/components/loft/types; slots.ts:12 imports registerMediaImportPlayers.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

## Not verified

- claude-read: Did not run any test or the backend; the httpx INFO log line is from knowledge of httpx behaviour, not observed here.
- claude-read: Did not read core VideoPlayer.tsx to confirm onError/pictureOverlay semantics.
- claude-read: Did not check frontend/server-routes.js routing of the stream path.
- claude-verify: I ran nothing (no tests, no repro script); F1 and F2 are confirmed by reading the code and the asyncio/httpx library behaviour.
- claude-verify: I did not check whether a production uvicorn launch config elsewhere (Dockerfile, compose) raises the httpx logger level.
- claude-verify: I did not verify the frontend tests or the registration behaviour of registerMediaImportPlayers (I9).
- claude-verify: I did not verify detect_provider for the URL forms in I1 or the metadata fetch in I2.

TOTAL: 4 findings
