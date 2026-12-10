# Videos posted on X as .loft files: import and playback in Litloft

SPEC-ID: SPEC-ADDON-197
SPEC-ID: SPEC-ADDON-198
SPEC-ID: SPEC-ADDON-199

Approval: sha256:006e6cdfc48e300b8eecd6406bbe5704d547a6712eff1ebca520b7b0b7212608 Yuichi Senga 2026-11-29

## Summary

Media Import turns a URL into a `.loft`, but a URL of a post on X (`x.com`, formerly
`twitter.com`) has no registered provider, so its `.loft` is `generic`: the file page
shows a link card, nothing plays in Litloft, and the addons that act on a non-generic
`.loft` (the intelligence video pipeline of SPEC-ADDON-193/194, a private download addon)
skip it. With this change Media Import registers provider `x` for a post URL
(SPEC-ADDON-197), relays the post's mp4 through its own in-process stream endpoint,
resolving the media URL with yt-dlp at play time (SPEC-ADDON-198), and plays it with an
`x` `.loft` player that renders core's `VideoPlayer` with that endpoint as `src`
(SPEC-ADDON-199), the pattern SPEC-CORE-196/197 set for a site with no controllable
embed. It is for the single viewer of a personal Litloft who keeps references to ordinary
public videos posted on X. A post that X shows only to a signed-in account (sensitive
media, protected accounts) is not supported: its import fails as any import yt-dlp cannot
read fails today, and no credential is stored.

### Measured facts (2026-11-29, production backend image, yt-dlp 2026.11.23)

- A public post with a video (`https://x.com/<user>/status/<id>`) extracts without
  login. The formats are `http-<bitrate>` (`protocol` `https`, `ext` `mp4`, codecs not
  reported, heights 180 / 360 / 720) on `video.twimg.com`, plus HLS variants. `title` is
  `<display name> - <text>`, `uploader` the display name, `upload_date`, `duration`,
  `thumbnail` on `pbs.twimg.com` are present; `channel` is absent.
- The mp4 URL carries no token, expiry or address: the same URL answered from the
  backend over IPv4 and IPv6. `Range: bytes=0-1` answered `206 bytes 0-1/<length>`, a
  mid-file range `206`, no `Range` `200` with `Content-Length`, `Accept-Ranges: bytes`.
- A post whose video X hides behind a sign-in (the yt-dlp test URL marked "Requires
  authentication") fails with `No video could be found in this tweet`. An old post
  whose video is an embedded card (`twitter:amplify`) failed with an HTTP 500 from
  the card host.
- A post with several videos extracts as a playlist (`_type` `playlist`, no `duration`,
  no `thumbnail`), with or without `noplaylist`. A URL ending in `/video/<n>` extracts as
  that single video (with `duration` and `thumbnail`) only with `noplaylist=True`;
  without it, the whole playlist. No measured post reported `subtitles`.
- `create_loft_sync` calls `_extract_title_sync` before it writes anything; when yt-dlp
  raises, `POST /link` writes no file and answers 422 `unsupported_url` or `unavailable`
  when `_title_fetch_failure_code` classifies the error (SPEC-ADDON-188..192), and 500
  `failed` otherwise. `No video could be found in this tweet` is not classified, so the
  dialog shows its own fallback message and keeps the URL.

## Terms

- **Post URL**: an `http` or `https` URL whose host is `x.com` or `twitter.com`,
  optionally with the `www.`, `mobile.` or `m.` prefix, and whose path is
  `/<name>/status/<digits>`, optionally followed by `/video/<digits>` or `/photo/<digits>`,
  then optionally `/`, with any query and fragment. `<name>` is one or more of
  `[A-Za-z0-9_]` (this includes the `i` of `x.com/i/status/<id>`); `/i/web/status/<digits>`
  is also a post path. The host is matched without regard to case. `PATTERN` is the
  regular expression of this definition, anchored at the start of the URL and ending at
  the end of the path (only `?`, `#` or the end of the string may follow), so
  `/status/<digits>/analytics` or `/status/<digits>abc` is not a post URL.
- **Media host**: `video.twimg.com`.
- **Entry**: the stream endpoint's in-memory record for one file id: the chosen format's
  URL, its `http_headers`, and `expires_at`.

## Required items

### 1. Normal flow

**SPEC-ADDON-197: provider and import.**

1. `register_media_import_providers` also calls `register_provider("x", PATTERN)`.
2. Import from URL, the **Add a source** form for a single video, and every other caller
   of `create_loft_sync` behave as for any registered provider: `detect_provider`
   answers `x` for a post URL, the `.loft` is `{"provider": "x", "url": <the URL as
   given>}`, and the queued metadata fetch writes `loft_metadata` with `provider = "x"`,
   the title as the file name (sanitized as today), `channel` from `uploader`,
   `published_at` from `upload_date`, the duration on the core `File` row, and the
   thumbnail through `_save_loft_thumbnail` with no fallback URLs.
3. The metadata fetch, the caption download and the speech-to-text download are Media
   Import's existing ones, unchanged (their options dicts stay those of SPEC-ADDON-142).
   No measured post reports captions, so `has_captions` is false and the speech-to-text
   modes behave as for any `.loft` without captions; a post that reports a caption track
   is handled as any provider's caption track is today.
4. A post with several videos imported by its post URL is a playlist to the metadata
   fetch: the `.loft` gets its title but no duration and no thumbnail, and the player
   plays the first video (SPEC-ADDON-198 step 3). Importing `…/status/<id>/video/<n>`
   instead plays and describes video `n` in the stream; the metadata fetch still reads
   the playlist. Speech-to-text on such a post is not supported (it would download every
   video); nothing stops a person from asking for it.
5. No subscription provider is added: a profile or list URL on X is not a post URL, so
   it is imported as `generic`, as today.

**SPEC-ADDON-198: stream relay.**

1. `GET /api/addons/media_import/files/{file_id}/stream`, an `async def` on the
   Media Import router. Core's `server-routes.js` already sends this path straight to the
   backend (SPEC-CORE-196/197).
2. It looks up the core `File` row, checks the caller's drive access, rejects a trashed
   or missing file, a file whose `mime_type` is not Media Import's `.loft` type, and a `.loft` whose provider is not `x`
   or whose URL `PATTERN` does not match (§2). It reads the `.loft` from disk through
   `resolve_on_disk` and checks that the real path lies under the drive's real path.
3. It takes the file's entry if valid. Otherwise it joins the resolution already running
   for that file id, or starts one on a 4-thread pool: yt-dlp `extract_info(url,
   download=False)` with `quiet`, `no_warnings`, `cachedir=False`, `noplaylist=True`,
   `socket_timeout=10`, and Media Import's `JS_RUNTIME_OPTIONS` (an eighth options dict
   of media_import; see Revises). When the result is a
   playlist (a post with several videos), the first entry that has `formats` is used.
4. Of that result's formats it keeps those with `protocol == "https"`, `ext == "mp4"`,
   an `https` URL and the media host, and picks the greatest `height`, then the greater
   `tbr` (missing counts as 0), then the later in the list. The entry's `expires_at` is
   the resolution time plus 3600 s (the URL carries no expiry).
5. It sends `GET` to that URL with the format's `http_headers`, the request's `Range` if
   any, `Accept-Encoding: identity`, no `Referer`, no `Origin`, no cookie, and
   `follow_redirects=False`, from one shared `httpx.AsyncClient`. The wait for headers is
   bounded by what remains of the 30 s deadline; a read of the body waits at most 30 s
   for data. The bytes are relayed raw (`aiter_raw`).
6. It answers by the rules of I4 below: the upstream 206
   with its bytes, `Content-Type`, `Content-Length`, `Content-Range` and
   `Accept-Ranges`; a 200 to a request without `Range`; a 200 with a `Content-Length`
   to a single range starting at byte 0 cut to the requested bytes as a 206; a 416 with
   the upstream `Content-Range`. Every response it relays has `Cache-Control: no-store`.
7. When the browser drops the connection (a seek, the end of Safari's probe), the
   relayed body's generator is closed and closes the upstream response in a `finally`,
   so no upstream connection outlives its request.

**SPEC-ADDON-199: player.**

1. `registerMediaImportPlayers.ts` also registers `XPlayer` for provider `x`.
2. `XPlayer` renders core's `VideoPlayer` with `videoId` = the file id, `src` =
   `/api/addons/media_import/files/<id>/stream`, `title` = `mediaSessionMetadata.title`,
   `subtitleText` = `mediaSessionMetadata.artist`, and `initialTime`, `duration` (from
   `durationHint`), `onEnded`, `onMediaController`, `posterUrl` from its props. It does
   not render the `pictureOverlay` it receives, because `VideoPlayer` draws core's find
   overlay itself (SPEC-CORE-196). Progress,
   Continue, shortcuts, full screen and the media session are core's.
3. On `onError` it shows the failure view the private players addon's player shows: a
   card with a link icon, the localized message (`mediaImport.player.xPlaybackFailed`:
   en "This video could not be played.", ja 「この動画を再生できませんでした。」) and
   the post URL as a link that opens in a new tab. There is no retry button; reopening
   the file tries again. It is keyed by file id, so a new file starts at the player
   again; the same file stays on the failure view until it is opened again.

### 2. Failure cases

| Step | Failure | Result |
|---|---|---|
| Import | yt-dlp cannot read the post (sign-in required, deleted, no video, card host error) | As today for any URL: no `.loft` is written, `POST /link` answers the classified 422 or 500 `failed`, the dialog shows the matching message and keeps the URL |
| Import | Title read, metadata fetch fails later | As today for any provider: the `.loft` stays with its title, `loft_metadata.fetch_error` is set by the existing worker |
| Stream | No `File` row, trashed, drive unknown or not accessible (missing files included) | 404, no yt-dlp run and no HTTP request |
| Stream | Missing file on an accessible drive | 410, no yt-dlp run and no HTTP request |
| Stream | Not a `.loft`, unreadable, not JSON, not an object, provider not `x`, URL not a string or not matching `PATTERN`, path escaping the drive | 404, no yt-dlp run and no HTTP request |
| Stream | yt-dlp raises, or no format qualifies | 502; no entry is stored |
| Stream | Resolution not done within the request's 30 s deadline | 504; the resolution keeps running and stores its entry if it succeeds |
| Stream | Upstream 403, 404 or 410 | The entry is dropped (only while it still holds the refused URL), the file is resolved once more, and the request is retried once against the new URL if at least 5 s of its deadline remain; a second refusal, or less than 5 s left, is 502; a re-resolution that overruns the deadline is 504 |
| Stream | Upstream timeout before headers (the remaining deadline) | 504 |
| Stream | Upstream connection error before headers, a redirect, or any other status | 502 |
| Stream | Upstream fails after headers | The body ends early; the browser sees a truncated response and asks again |
| Player | The endpoint answers an error, or the browser cannot decode the media | `VideoPlayer`'s `onError`; the failure view of §1 |

### 3. States

- Per file id: **absent** → **resolving** (a request starts the one resolution; later
  requests join it) → **valid** on success, or back to **absent** on failure (nothing
  stored). A request whose deadline passes while resolving answers 504 and detaches; the
  resolution goes on and still ends in valid or absent. **valid** → **absent** when
  `now >= expires_at` (removed on the next lookup, which then resolves) or when a refusal
  drops it while it still holds the refused URL. Not allowed: a second resolution while
  one is resolving; storing an entry from a failed resolution; serving an expired entry.
- `XPlayer`: **playing** (core's player) → **failed** on `onError`; **failed** stays
  until a different `fileId` or a remount, which starts at **playing**.
- The entries are in-process memory only and are empty after a restart.
- `.loft` files and `loft_metadata` rows have no new states.

### 4. Data read and written

- Read: the core `File` row; the `.loft` file on disk; the drive configuration.
- Written by import: the `.loft`, the core `File` row, `loft_metadata`, the thumbnail,
  as for every provider today. No new table or column.
- The stream endpoint writes nothing: no file, no database row, no `.loft`. Its
  entries live in process memory.

### 5. External services

- yt-dlp's X extractor (X's public API endpoints). Slow: the 30 s request deadline
  bounds the wait. Down or changed: 502 and the failure view. yt-dlp updates come with
  the existing requirement pin; this change adds no package.
- `video.twimg.com` for the bytes. A refusal triggers one re-resolution.
- No request carries a cookie, a credential, `Referer` or `Origin`.

### 6. Authorization

The stream endpoint uses core's `check_drive_access` with the caller's unlocked groups;
a locked drive answers 404, as core's own stream does. It does not read the drive's
`drives.json.addons.media_import` policy: in-process routes are not gated by policy
(`design-decisions.md`), and the private players addon's stream does the same; on a
policy-off drive the Media Import UI is hidden but an `x` `.loft` opened there still
plays. `docs/addons/media-import.md` says so. Import endpoints keep their existing
`X-Lit-Drive` scope checks.

### 7. Effect on existing features

- `detect_provider` for a URL that is not a post URL answers what it answers today. A
  YouTube, Vimeo or SoundCloud URL still resolves to its provider.
- An `x` `.loft` is no longer `generic`, so the intelligence video pipeline
  (SPEC-ADDON-193/194) analyses it: its mp4 formats are a usable video format. Existing
  `.loft` files keep the provider written in them; an X post imported before this change
  stays `generic` until re-imported.
- A private download addon that saves non-generic `.loft` files as mp4 can save an `x`
  `.loft`; nothing in this change depends on it.
- The channel list (`?provider=x&channel=<uploader>`) works for `x` as for any provider.
  A Refresh of an X `.loft` imported before this change that has no `loft_metadata` row
  writes `provider = "x"` in the new row while the file still says `generic`; it then
  appears in the `x` channel list but shows a link card. Re-importing fixes it.
- An `x` `.loft` has a media controller through `VideoPlayer`, so it is boxable in the
  mini player and the phone box (SPEC-CORE-198/200) as a YouTube `.loft` is; the failure
  view inside a box is the same card, scaled by the box.
- The `/watch` lanes, subscriptions and YouTube-only features (storyboards, the
  YouTube player toggle, canonical thumbnails) are unchanged.

### 8. Error behavior

- Import failure: the existing dialog error. Logged by the existing `logger.exception`.
- Stream: one WARNING line per failure with the file id and the status or exception
  class, never the post URL or the media URL. A relayed answer logs nothing above DEBUG.
- Player: the failure view of §1.

### 9. User-visible behavior

- Import from URL with a post URL gives a `.loft` named after the post's title, whose
  file page plays the video in Litloft's player with a poster, resumes from the saved
  position and appears under **Continue**.
- The **Info** tab shows the display name as the channel and the post date.
- A post X shows only when signed in cannot be imported: the dialog shows its existing
  fallback error message.
- Strings: `mediaImport.players.xPlaybackFailed` in `ja` and `en`.
- `docs/addons/media-import.md` lists X among the providers that play in Litloft and
  states the sign-in limit, the multi-video rule and the policy note of §6.
  `docs/user-guide/viewers-and-players.md`, `docs/addons/overview.md`, `docs/README.md`
  and `docs/user-guide/overview.md` name X with YouTube and Vimeo.

### 10. Non-functional

- One resolution per file id at a time, at most 4 in parallel; a valid entry serves
  every range request of a viewing without yt-dlp.
- Response headers within 30 s of a request's arrival; reads of the body time out after
  30 s without data.
- The relay streams in 256 KiB chunks and never buffers a whole video.
- Privacy: the post URL is the viewer's own; it is not logged by the stream endpoint.

### Project questions (`docs/process/PROJECT.md`)

- Migration: none.
- Internal API: none added or changed.
- WebSocket events: none.
- Drive boundary: the stream endpoint serves only a file of a drive the caller can open.
- Docs: `docs/addons/media-import.md` (supported providers, the stream endpoint, the
  sign-in limit).
- R-5: import a public X post on the local stack, play it in a desktop browser, in iPhone
  Safari and in the iOS app, seek, reload to resume, play a video over a minute to its
  end over the LAN without a stall (the two device checks SPEC-CORE-196 handed to the
  first `src` addon; the private players addon ran them on its own stream, and this
  endpoint is a different route), and open it in the mini player.

## Touch points

- `addons/media_import/backend/provider_registration.py` (register `x`)
- `addons/media_import/backend/x_stream.py` (new: `PATTERN`, resolution, relay)
- `addons/media_import/backend/router.py` (the stream route)
- `addons/media_import/backend/tests/` (new tests)
- `addons/media_import/frontend/players/XPlayer.tsx` (new)
- `addons/media_import/frontend/players/registerMediaImportPlayers.ts`
- `addons/media_import/frontend/messages/ja.json`, `addons/media_import/frontend/messages/en.json`
- `addons/media_import/frontend/players/__tests__/` (new tests)
- `addons/media_import/backend/tests/test_spec_addon_142_ytdlp_node_runtime.py` (`PLACES`
  gains the stream resolution's row)
- `docs/addons/media-import.md`, `docs/user-guide/viewers-and-players.md`,
  `docs/addons/overview.md`, `docs/README.md`, `docs/user-guide/overview.md`
- `docs/specs/INDEX.md`
- Reached, not edited: `backend/app/services/provider_registry.py`,
  `frontend/server-routes.js`, `frontend/src/components/VideoPlayer.tsx`,
  `frontend/src/components/loft/playerRegistry.ts`, `addons/media_import/backend/service.py`
- Rules passed through: `.claude/rules/design-decisions.md` (access control 404,
  drive boundary, addons implementation discipline), `.claude/rules/backend-conventions.md`
  (path traversal pattern, `import app.config as config`)

## Invariants

I1. `detect_provider` answers `x` for each post URL form of §Terms (both hosts in any letter case, each prefix, `/i/status/`, `/i/web/status/`, `/video/<n>`, `/photo/<n>`, a trailing `/`, a query, a fragment) and, for a URL that is not a post URL (an X profile, a list, `t.co`, a host merely ending in `x.com`, `/status/<digits>/analytics`, `/status/<digits>abc`), answers what it answers without the registration; a YouTube, Vimeo or SoundCloud URL keeps its provider.
I2. A `.loft` written by `create_loft_sync` for a post URL contains `"provider": "x"` and that URL, and the metadata fetch writes `loft_metadata.provider = "x"`, `channel` = yt-dlp's `uploader`, `published_at` = `upload_date`, the duration on the `File` row and the thumbnail.
I3. The stream endpoint answers 404 without running yt-dlp or sending any HTTP request when there is no row, the file is trashed, its drive is unknown or not accessible to the caller (missing files included), or it is not a `.loft` under its drive whose provider is `x` and whose URL `PATTERN` matches; it answers 410 the same way for a missing file on an accessible drive.
I4. A request with `Range` that the upstream answers 206 returns 206 with the upstream bytes, `Content-Range` and `Content-Length`; one without `Range` that it answers 200 returns that 200; a 200 with `Content-Length` to a single `bytes=0-N` or `bytes=0-` range returns 206 with exactly the requested bytes (clamped to the length) and `Content-Range: bytes 0-<end>/<length>`; an upstream 416 returns 416 with its `Content-Range`. Every other upstream answer, and every error before headers, returns 502, except the refusals of I6 and the timeouts of I7. A resolution that raises or yields no qualifying format returns 502. Every relayed answer carries `Cache-Control: no-store` and the upstream `Content-Type` and `Accept-Ranges`. Redirects are never followed.
I5. The endpoint sends HTTP requests only to `https` URLs on `video.twimg.com` taken from resolving that file's own `.loft` URL, with that format's `http_headers` and without `Cookie`, `Referer` or `Origin`. Resolution keeps only `https` / `mp4` formats on that host and picks the greatest `height`, then `tbr` (missing as 0), then the later one; for a playlist it uses the first entry with formats; resolution passes `noplaylist=True`, so a `/video/<n>` URL plays video `n`.
I6. While a file's entry is valid (before `expires_at`, the resolution time plus 3600 s), its stream requests run no yt-dlp, and the first request after `expires_at` resolves again, and one file id never has two resolutions running at once; a failed resolution leaves no entry. On a 403, 404 or 410 a request resolves again at most once and retries once only with at least 5 s of its deadline left, and drops the entry only while it still holds the refused URL.
I7. A stream request sends its response headers, or a 504, within 30 s of arriving, and writes no file, `.loft` or database row; a 504 during a resolution leaves the resolution running, and its result is stored. When the client disconnects, the upstream response is closed.
I8. `XPlayer` renders core's `VideoPlayer` with `videoId` = the file id, `src` = `/api/addons/media_import/files/<id>/stream`, and `initialTime`, `duration`, `onEnded`, `onMediaController`, `posterUrl`, `title`, `subtitleText` from its props, and renders no `pictureOverlay`; after `onError` it shows `mediaImport.player.xPlaybackFailed` (present in `ja` and `en`) and a link to the post URL with `target="_blank"`, never an empty frame, and a new `fileId` shows `VideoPlayer` again.
I9. Importing `frontend/slots.ts` makes `getLoftPlayer("x")` return `XPlayer`, and the YouTube and Vimeo players stay registered.
I10. Each stream failure logs one WARNING line with the file id, and no stream-endpoint log line contains the post URL or the media URL.
I11. Every `yt_dlp.YoutubeDL` media_import constructs, the stream resolution's included, satisfies SPEC-ADDON-142 I3, and the stream resolution's options are exactly its row (see Revises).

## Revises

SPEC-ADDON-142 I4. Each of media_import's eight options dicts, with `js_runtimes` removed, has exactly the keys in the row for its place in the table in item 4 of that spec, with the values given there, and the X stream resolution's has exactly `quiet: True`, `no_warnings: True`, `cachedir: False`, `noplaylist: True`, `socket_timeout: 10`.
SPEC-ADDON-142 I6. With no `node` on `PATH`, constructing `yt_dlp.YoutubeDL` with any of media_import's eight options dicts raises nothing. (The test removes `node` from `PATH`, because the test image has it.)

## Checked, no action

- **SPEC-ADDON-188 I3 and SPEC-ADDON-027 I10 ("writes what it does before this
  change").** They compare an import to the code before their own change; they fix the
  import path's shape, which this change leaves alone. A post URL now writes `x` because
  a provider is registered, as any registration changes `detect_provider`'s answer.
- **Gating the stream by the drive's addon policy.** See §6.
- **Which video of a multi-video post plays.** The first; a person who wants another
  imports its `/video/<n>` URL. Making the metadata fetch read one entry would change
  Media Import's shared metadata options for every provider.

- **Signing in to X (cookies).** The owner decided that a post needing sign-in fails.
  No credential is stored or accepted.
- **X's own post embed (`platform.twitter.com`).** The owner chose the relay: the embed
  shows the post chrome and reports no position, so Continue would not work.
- **HLS formats.** The mp4 formats reach 720p, the same height as the HLS variants
  measured, and core's player has no HLS support outside Safari.
- **Subscriptions to X profiles.** Listing a profile's posts needs a signed-in account.
- **Sharing the relay with the private addon's.** A public repository cannot import a
  private one, and the private relay is not part of core. The two implementations follow
  the same answer rules; drift is caught in review.
- **Re-tagging existing `generic` X `.loft` files.** The provider is written in each
  file; re-importing gives the new provider. Production holds no X `.loft` the owner
  asked to convert.
- **The `/i/broadcasts/` (live) and Spaces URLs.** Not post URLs; they stay `generic`.
- **`t.co` short links.** Not resolved before detection, as for every other provider.
