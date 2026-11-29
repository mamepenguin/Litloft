# Triage: r7

## Trajectory

This run:
- claude-read: There is one fix round since r6, so I cannot compare one round against an earlier one. This round adds two branches and one new piece of process-wide state. The branches are the 206/416-without-Range guard in relay(), which answers r6 F3, and the shield around the resolution wait, which answers r6 F2. The state is a global filter on the httpx logger, which answers r6 F1. Each change answers a distinct r6 finding, and no change repeats or patches an earlier fix. Nothing was removed. The 416 half of the new guard goes beyond what I4 asks.

Earlier runs:
- none

C findings so far: 0

## Verdict

Verdict: PASS

Reasons:
- none

## Read coverage

Product files:
- addons/media_import/backend/provider_registration.py — full: The whole changed hunk and function, read in the diff. Unchanged since r6.
- addons/media_import/backend/router.py — full: Every changed hunk, read in the diff: the docstring, the imports and the stream route. The route was re-read at lines 337-343.
- addons/media_import/backend/x_stream.py — full: The whole new file, read in the diff, plus the r7 fix hunks. Lines 30-59 were re-read in the worktree.
- addons/media_import/frontend/messages/en.json — full: The changed hunk, read in the diff.
- addons/media_import/frontend/messages/ja.json — full: The changed hunk, read in the diff.
- addons/media_import/frontend/players/XPlayer.tsx — full: The whole new file, read in the diff.
- addons/media_import/frontend/players/registerMediaImportPlayers.ts — full: The changed hunk, read in the diff.

Test files:
- addons/media_import/backend/tests/test_spec_addon_142_ytdlp_node_runtime.py — partial: Only the changed hunks (the _stream_resolution and _stream_row functions and the PLACES row), read in the diff.
- addons/media_import/backend/tests/test_spec_addon_197_x_provider.py — full: The whole new file, read in the diff.
- addons/media_import/backend/tests/test_spec_addon_198_x_stream_access.py — full: The whole new file, read in the diff.
- addons/media_import/backend/tests/test_spec_addon_198_x_stream_entries.py — full: The whole new file, read in the diff, including the new queued-resolution test.
- addons/media_import/backend/tests/test_spec_addon_198_x_stream_relay.py — full: The whole new file, read in the diff, including the new _BAD_GATEWAY cases and the I10 test.
- addons/media_import/backend/tests/x_stream_support.py — full: The whole new file, read in the diff.
- addons/media_import/frontend/players/__tests__/XPlayer.ja.test.tsx — full: The whole new file, read in the diff.
- addons/media_import/frontend/players/__tests__/XPlayer.test.tsx — full: The whole new file, read in the diff.
- addons/media_import/frontend/players/__tests__/registerMediaImportPlayers.x.test.ts — full: The whole new file, read in the diff.

## Unspecified behavior, recorded

- claude-read: Any httpx log record in the backend process whose message mentions video.twimg.com is suppressed, not only the X relay's own records.
  - F0 × I1 = 0, claude-read: No other in-process component fetches from video.twimg.com today, so the user sees nothing.
  - F0 × I1 = 0, claude-verify: Only httpx request lines that mention video.twimg.com are hidden, and nothing other than the X relay in this first-party backend requests that host, so the user never loses a log line they would want.
- claude-read: An upstream 416 to a request without Range is answered 502 instead of being relayed as 416.
  - F0 × I1 = 0, claude-read: video.twimg.com never sends 416 without a Range, so ordinary playback never reaches this path.
  - F0 × I3 = 0, claude-verify: The relay forwards no Range when the browser sends none, so video.twimg.com answering 416 without a Range is not an ordinary condition; if it did happen, the player would get a 502 instead of a 416 and show the playback-failed message either way.

## Findings

A: 0
B: 2
C: 0

### claude-read:F1 — bucket B, INFO, open

Claim: The r6 fix for F3 also answers 502 to an upstream 416 when the browser sent no Range, but I4 says an upstream 416 returns 416 with its Content-Range and sets no Range condition. The new test case 416-to-a-request-without-range asserts the 502.
Impact: Not reachable with video.twimg.com in normal use, because a server does not answer 416 to a request without Range. The code and its test now disagree with the letter of I4 and §1.6. A later reader who aligns either one with the other could change the code in the wrong direction.
Evidence: addons/media_import/backend/x_stream.py relay(): `if status in (206, 416) and not range_header: ... _refuse(502, ...)`. tests/test_spec_addon_198_x_stream_relay.py _BAD_GATEWAY has param id="416-to-a-request-without-range", which expects 502. I4 says: "an upstream 416 returns 416 with its Content-Range". The r6 claude-verify note on F3 already said this part of the claim was wrong, because the 416 rule is unconditional.
Repro: not_reproduced; by reading: with no Range header and an upstream 416, relay() reaches the new guard before the `status == 416` branch and refuses with 502.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Limit the guard to 206 (`if status == 206 and not range_header`) and delete the 416-to-a-request-without-range test case, or record that 416 is deliberately left out of I4.

</details>

### claude-read:F2 — bucket B, INFO, open

Claim: The F1 fix is a filter on the global 'httpx' logger, installed when x_stream is imported. It drops every httpx record whose message contains 'video.twimg.com', whatever code in the backend process logged it.
Impact: Harmless today. Another in-process component that fetches from video.twimg.com through httpx would lose its request and error lines from the backend log without any sign. I10 holds.
Evidence: addons/media_import/backend/x_stream.py:37-47 `_DropMediaHostRequests` is attached to `logging.getLogger("httpx")` at module import. The filter checks only `MEDIA_HOST not in record.getMessage()`. It does not look at the client, the level or the logger name below 'httpx'. httpx 0.28 logs its request line directly on 'httpx', so the filter does take effect for that line.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Accept it as is, or limit the effect to the relay's own client, for example with a per-client logger or by raising the level only around the relay's requests.

</details>

## Not verified

- claude-read: I ran no tests. Both fixes and their tests were checked by reading the code and by what I know of asyncio.shield and httpx 0.28 logging behaviour.
- claude-read: I did not check whether httpcore's DEBUG traces include the media URL. They would be emitted only if the log level were lowered to DEBUG.
- claude-read: I did not re-check core VideoPlayer.tsx, server-routes.js or the frontend test runtime. This round did not change them.
- claude-verify: Did not run the test suite; the code paths were checked only by reading.
- claude-verify: Did not inspect httpx 0.28.1's installed source to confirm the exact logger name and message format of its request line.
- claude-verify: Did not review the other invariants (I1-I3, I5-I9, I11) beyond what these two findings touch.

TOTAL: 2 findings
