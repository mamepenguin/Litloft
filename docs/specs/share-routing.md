# Share menu: a video URL becomes a `.loft`, text becomes `.txt`

SPEC-ID: SPEC-IOS-005
SPEC-ID: SPEC-IOS-006
SPEC-ID: SPEC-ADDON-201

Approval: sha256:5ec3e393601e3ffed7601e84cd73a423ee075ece84cbdba0ef09f5403d71ba79 Yuichi Senga 2026-12-03

## Summary

The iOS share extension (SPEC-IOS-002) saves every shared URL as a web clip, or as a
link note when knowledge is unavailable. It saves every shared text as a `.md` note.
Two kinds of share land badly:

- A shared YouTube, Vimeo or X video becomes a clip of the watch page. Media Import
  turns the same URL into a `.loft` that plays in Litloft.
- Shared text is usually prose copied from a message, a mail or a notes app. As `.md`
  it is rendered as Markdown. Single line breaks are joined (the preview has no
  `remark-breaks`), and a line starting with `#`, `-` or `*` turns into a heading, a
  list item or emphasis. As `.txt` it shows as written and opens in any app.

This change is for the owner sharing from the iPhone.

- **SPEC-IOS-005**: a shared URL whose shape is a single video on YouTube, Vimeo or X
  is imported through Media Import as a `.loft`, when Media Import is available for the
  drive. When the page turns out to have no video (an X post with only text or photos),
  the item is saved as the drive's other link kind instead. Every other URL keeps
  today's rule: a web clip, or a link note.
- **SPEC-IOS-006**: shared text is saved as `<name>.txt` instead of `<name>.md`. The link
  note keeps `.md`, because the `.txt` preview (`TextPreview`) does not turn a URL into
  a link.
- **SPEC-ADDON-201**: Media Import's `POST /api/addons/media_import/link`:
  - accepts an optional `arrival`, in the same shape as the core create's. With it, the
    `.loft` gets an inbox row in the same transaction, so a shared video arrives in the
    inbox as **共有** / **Shared** like every other share. Without it, the web dialog,
    subscriptions and the API create no row, as today;
  - answers 422 `unsupported_url` when yt-dlp reports that a post has no video. Today
    that answer is 500 `failed`.

Unchanged: photos, movies and other files upload in their original format, named as
before. A share that mixes kinds is still classified by SPEC-IOS-002's rule (URL, then
files, then text). R-5 records what common apps deliver (see 9), and a loss it finds
gets its own spec. The user decided both on 2026-12-03.

## Required items

### 1. Normal flow

#### SPEC-IOS-005: the link kind

1. **Video shape.** A share is classified as today (SPEC-IOS-002 steps 2-3). For a link,
   the URL is tested for video shape, without any request. The host is lowercased, and
   one leading `www.`, `m.` or `mobile.` is removed. The scheme must be `http` or
   `https`. An id `<yt>` is 11 characters from `[A-Za-z0-9_-]`. The URL is video-shaped
   when it is one of these, and the **import URL** is what is sent:

   | Shape | Import URL |
   |---|---|
   | host `youtube.com` or `music.youtube.com`, path `/watch`, a `v` query item equal to `<yt>` (in any position) | `https://www.youtube.com/watch?v=<yt>` |
   | host `youtube.com`, path `/shorts/<yt>` | `https://www.youtube.com/shorts/<yt>` |
   | host `youtu.be`, path `/<yt>` | `https://youtu.be/<yt>` |
   | host `vimeo.com`, first path segment of digits only | the shared URL |
   | host `player.vimeo.com`, path `/video/<digits>` | the shared URL |
   | host `x.com` or `twitter.com`, path `/<name>/status/<digits>`, optionally followed by `/video/<digits>`, with or without a trailing `/` | the shared URL |

   Rebuilding the YouTube URL drops `list`, `index`, `t` and every other item. The
   import is then always one video, and its URL is a form the player reads
   (`extractYouTubeId` reads `watch?v=`, `shorts/` and `youtu.be/`). Anything else is
   not video-shaped: `/live/`, a channel, a playlist, a profile, a search page, another
   site.
2. **Requests.** For a link, the extension sends `GET /api/addons/status?drive=<drive>`,
   whether or not a viewer is mirrored. For a video-shaped URL it also sends
   `GET /api/drives/{drive}/addon-policies`, in parallel. Both are sent again whenever the
   drive changes. An answer for a drive other than the current one is discarded.
   - A status answer is usable when it is 2xx and its body is a JSON object.
   - A policy answer is usable when it is 2xx and its body is a JSON object with an
     `addons` object. Any other answer, a timeout or a transport error counts as failed.
3. **Kind**, the first that holds:
   1. **video**: the URL is video-shaped, the status answer is usable with `media_import`
      in its `addons`, and the policy answer is usable and allows `url_import`. It allows
      it when `addons` has no `media_import` key, or when that entry's
      `features.url_import` is true, or when that feature is absent and the entry's
      `default` is true.
   2. **web clip**: the status answer is usable with `knowledge` in its `addons`, and a
      viewer is mirrored (SPEC-IOS-002 step 6).
   3. **link note**: otherwise, including when the status request failed.

   The **fallback kind** of a video item is what rule 2 or 3 gives for the same answers.
4. **Pending.** While a request of step 2 for the current drive is outstanding, the kind
   label shows a spinner and **保存** is disabled, as today.
5. **Sending a video.** On **保存**, a video item sends
   `POST /api/addons/media_import/link` with:
   - header `X-Lit-Drive: <percent-encoded drive>`, plus the usual `Authorization` and
     `X-Lit-Viewer` headers (SPEC-IOS-002 step 4);
   - body `{ "url": <import URL>, "drive", "folder_path", "arrival": { "source":
     "share", "i18n_key": "inbox.sourceShare" } }`, where `folder_path` is the folder,
     or `""` at the drive root. `stt_mode` is left out (Media Import's default,
     `manual`).
6. **Answers.**
   - **200**: the item is saved. Its row shows the response's `filename` (the video
     title, with ` (N)` added by Media Import when the name is taken). Metadata,
     thumbnail and captions arrive later, as for any import.
   - **422 with `detail` `unsupported_url`**: the page has no video, and nothing was
     created. The item becomes its fallback kind and is sent at once as that kind (a
     clip, or a `.md` link note). Its row shows that kind's result. This happens once per
     item; the fallback item is never sent to `/link`.
   - The other answers are in 2.
7. **Drive re-picked after a stop.** The queue can stop on 403 / 404, and the viewer
   can then pick another drive (SPEC-IOS-002 I4). After that, every unsaved link item
   whose kind the sheet decided takes the kind decided for the new drive by steps 2-3.
   While those requests are pending, **再試行** is disabled and the kind label shows the
   spinner. An item that fell back (step 6) or that the viewer saved as another kind
   (see 2) keeps its kind.

#### SPEC-IOS-006: the text note

A text item's create (SPEC-IOS-002 step 8, **text**) uses
`path` `<folder>/<name>.txt`, or `<name>.txt` at the drive root. `<name>` is still
`deriveQuickNoteStem` of the text, run with the local time. Content, `conflict_mode` and
`arrival` are unchanged. The preview's file name and the item row's name end in `.txt`.
The link note (content `<title>\n\n<url>\n` or `<url>\n`) keeps `.md` and its naming
rule.

#### SPEC-ADDON-201: `POST /link`

1. `LoftCreateRequest` gains `arrival: ArrivalRequest | None = None`. It reuses the
   core's `app.schemas.ArrivalRequest` (extra keys forbidden; `source` and `i18n_key`
   patterns as in the core).
2. `create_loft_sync` takes the arrival as an optional keyword argument (default
   `None`), so existing callers are unchanged. When it is present, it calls
   `app.services.inbox.record_arrival(db, drive, file_id, source, i18n_key)` before the
   commit that registers the `.loft`. This applies on both branches: a new file row, and
   a revived existing row (trashed or missing, at the same path).
3. After that commit, and only when `arrival` was present, the handler awaits
   `app.services.inbox.notify(drive)` once, before it enqueues the metadata fetch, the
   same way the core create does (no wrapper of its own; `broadcast` logs its own
   errors).
4. `_title_fetch_failure_code` answers `unsupported_url` for a `DownloadError` whose
   message contains `No video could be found`. That is yt-dlp's message for an X post
   without a video. Its other answers are unchanged.
5. A request without `arrival` writes exactly what it wrote before: no inbox row is
   created or renewed, and no `inbox.updated` is sent.

### 2. Failure cases

#### SPEC-IOS-005

The messages are in 8.

| `/link` answer | Created on the server | Item shows | Offers |
|---|---|---|---|
| 422 `unsupported_url` | nothing | its fallback kind's result (see 1.6) | that kind's offers |
| 422 with any other `detail` (`unavailable`, a refused body) | nothing | **video unavailable** | **save as other kind**, **再試行** |
| 400 | nothing | **generic failure** | **再試行** |
| 403, 404 | nothing | **drive not available**, and the queue stops | as SPEC-IOS-002 |
| 500 with JSON `detail` `failed` | nothing (Media Import refuses before writing on a title fetch failure, and removes the file it wrote when its commit fails) | **video unavailable** | **save as other kind**, **再試行** |
| any other 5xx, or a 5xx whose body is not that JSON | possibly a `.loft` | **unknown** | **もう一度保存** |
| no answer within 60 s, or the connection is lost | possibly a `.loft` | **unknown** | **もう一度保存** |
| any other status | nothing known | **generic failure** | **再試行** |

- The "possibly" rows exist because the title fetch runs before the answer. A proxy in
  between (the Next.js rewrite to the backend, whose default proxy timeout is 30 s) can
  answer 5xx while Media Import goes on and creates the file. As for an unanswered
  create or clip today, **もう一度保存** sends again, and a second copy can result, named
  ` (1)`.
- **save as other kind** sends the item once as its fallback kind. Its label is **Web
  クリップとして保存** when the fallback is a web clip, and **リンクとして保存** (a `.md`
  link note) when it is a link note. It is offered only on **video unavailable**. A 500
  `failed` is offered it too, because an unclassified title failure (YouTube asking
  the server to sign in, a rate limit, a premiere that has not started, an X post behind
  a login) can last for hours, and the link should still be savable.
- **キャンセル while `/link` is in flight**: its answer is awaited, as for a create.
- **A status or policy request fails**: see 1.2-1.3. The kind is never video.

#### SPEC-IOS-006

None new. A `.txt` create fails exactly as a `.md` create does.

#### SPEC-ADDON-201

- **`arrival` with an unknown key or a value outside the patterns**: 422 from request
  validation, and nothing is written.
- **The commit fails**: the `.loft` file is removed as today, and no inbox row exists,
  because the row was in the failed transaction.

### 3. States

- **Link kind of a share.** It starts as **pending**, then becomes **video**, **web
  clip** or **link note**. A change of drive, or a drive re-pick after a stop, sends it
  back to **pending**. **保存** and **再試行** cannot leave **pending**.
- **A video item.**
  - It goes **waiting** → **sending**, then ends **saved**, **failed** (**video
    unavailable**, **drive not available**, **generic failure**) or **unknown**.
  - On 422 `unsupported_url` it goes **sending** → its fallback kind in **sending**.
  - **save as other kind** moves it from **video unavailable** to its fallback kind in
    **waiting**.
  - **再試行** and **もう一度保存** move it back to **waiting**.
- **Not allowed.**
  - A fallback or link-note item never becomes a video item again.
  - **save as other kind** is not offered on **generic failure**, **unknown** or **drive
    not available**.
  - An answer for an earlier drive never changes the kind.
- **Inbox row.** A shared `.loft`'s row is an ordinary inbox row (SPEC-CORE-032): open
  until done, moved, trashed or tagged. Its only required processing stage is search
  (intelligence's `processing` answer). It turns **Ready** once the `.loft` is indexed,
  as for any file.

### 4. Data read and written

- Drive: a `.loft` file (JSON `{provider, url}`) written by Media Import; a `.txt` file
  in place of a `.md` for text.
- Core DB: `files` (the `.loft` row, as today), and `inbox_items` (one row, written only
  when `arrival` is present).
- Media Import's own state: the metadata fetch queue and `loft_metadata`, as today.
- App Group: unchanged (remembered drive and folder).
- Read: `GET /api/addons/status`, `GET /api/drives/{drive}/addon-policies`.

### 5. External services

`POST /link` makes Media Import run yt-dlp against the video site to read the title
before it answers. A slow site delays the answer; see 2 for the proxy and the 60 s
limit. A site that refuses gives 422. The metadata, thumbnail and caption fetch runs
afterwards in Media Import's queue, and its failures show on the `.loft`, as for any
import. The share does not wait for it.

### 6. Authorization

- `POST /link` checks the drive from `X-Lit-Drive` against the caller's unlocked groups
  (`_scoped_drive`, `check_drive_access`): 404 for a locked or unknown drive. The body's
  `drive` must equal it (400). The Bearer token the extension sends is read by
  `get_unlocked_groups`, as for every other share request. No viewer is required.
- `addon-policies` answers 404 for a drive the caller cannot open.
- `arrival` adds no permission. The row goes to the drive the request is already
  authorised for.
- The policy is checked by the extension (1.3) because an in-process addon's routes keep
  answering under a policy-off drive (`.claude/rules/design-decisions.md`, Addons).

### 7. Effect on existing features

- **Web "Import from URL" dialog, Media Import page, subscriptions**: they do not send
  `arrival`, so they create no inbox row (SPEC-CORE-032's decision stands for them). An
  X post without a video now shows the dialog's `unsupported_url` message instead of the
  generic one.
- **Subscription imports**: they write `.loft` files through their own path
  (`_allocate_loft_path` in the subscription manager), not `create_loft_sync`, so they
  create no inbox row. `create_loft_sync`'s only caller is `POST /link`.
- **Inbox**: a shared `.loft` appears as **共有** and closes by the usual rules. A `.loft`
  in the inbox is new; see 3 for its stage, and R-5 in 9.
- **Web Quick Note and the link note**: still `.md`. Quick Note is where the owner writes
  Markdown.
- **Text shared earlier**: existing `.md` notes are not renamed.
- **Tags on a shared text**: they are stored in `File.tags` (non-`.md`), not in
  frontmatter (`saveFileTags` branches on the extension).
- **Knowledge**: a `.txt` has no frontmatter, so it gets no `origin` and no wikilink
  parsing. A shared text has neither today anyway. Notes treats `.txt` like the file
  page does (SPEC-ADDON-130).
- **Kind filters and lists**: `.txt` and `.md` are both of kind `text`.
- **Link items without a viewer**: the status request is now sent for them too. Without
  a viewer the kind is video or link note, never web clip, as before.

### 8. Error behavior

New sheet strings, in the extension's String Catalog:

| Key | ja | en |
|---|---|---|
| kind label, video | 動画 | Video |
| **video unavailable** | この動画は取り込めませんでした | This video could not be imported |
| **save as other kind**, fallback web clip | Web クリップとして保存 | Save as web clip |

When the fallback is a link note, the offer reuses SPEC-IOS-002's **リンクとして保存**.

Every other message is SPEC-IOS-002's, and no server `detail` is shown. The extension
logs requests through `ShareLog.pathTemplate`, which gains
`^/api/drives/[^/]+/addon-policies$` → `/api/drives/{drive}/addon-policies`, so no drive
name reaches the log. `/api/addons/media_import/link` carries no drive in its path, and
its body is not logged. Media Import logs refusals and failures as it does today
(`Refused to create loft ref`, `Failed to create loft ref`).

### 9. User-visible behavior

- **Preview of a video link**: the host and the shared URL in two lines, labelled
  **動画** / **Video**, in the place where **Web クリップ** / **リンクのメモ** appear today.
- **Preview of text**: the file name it will get ends in `.txt`.
- **Item row of a video**: the URL's host while waiting and sending; the response's
  `filename` once saved; the host on failure or unknown. There is no progress bar. A
  video item that fell back shows the fallback kind's row.
- **In Litloft**: the `.loft` is in the chosen folder, named after the video title, and
  in the inbox as **共有** / **Shared**. The shared text is a `.txt` shown as plain text.
- **Docs**:
  - `docs/user-guide/ios-app.md`, "Sharing to Litloft": a YouTube, Vimeo or X video
    becomes a `.loft` when Media Import is on for the drive, and a post without a video
    is clipped instead; text becomes a plain-text `.txt` note; the link note is still
    Markdown.
  - `docs/addons/media-import.md`: `POST /link` accepts `arrival`; an import shared from
    the iOS app arrives in the inbox; an X post without a video is refused with
    `unsupported_url`.
  - `docs/user-guide/inbox.md`, "What arrives": videos shared from the iOS app.
  - `docs/reference/api.md` lists core endpoints only, so it is unchanged.
- **R-5 on an iPhone** (the owner):
  - Share a YouTube watch page (from a playlist too), a Shorts URL and an X video post.
    Each is labelled **動画**, lands as a `.loft` in `Inbox/`, plays, and is in the inbox
    as **共有**, reaching **Ready**.
  - Share an X post with only text: it ends as a **Web クリップ**.
  - Share an X post whose only media is a link card to a YouTube video, and one that
    quotes a video post. Record whether each becomes a `.loft` that plays, a `.loft` that
    shows a link card, or a clip. An unplayable `.loft` here gets its own spec.
  - Share a YouTube channel page and a news article: **Web クリップ**.
  - Share a passage from Notes and from Messages, with line breaks and a line starting
    with `#`: it is a `.txt` and shows exactly as written.
  - On a drive with `media_import: { "url_import": false }`: the YouTube page is a
    **Web クリップ**.
  - Record, without changing anything, what is saved when sharing from X (a post with a
    photo), Photos (a photo with a caption), Safari (a page and a long-pressed image) and
    Files (several files). This is the measurement for the mixed-share decision.

### 10. Non-functional

- No new request when the URL is not video-shaped, except the status request for a link
  without a viewer. A video-shaped URL adds one parallel JSON request (30 s timeout)
  before **保存** is enabled.
- `POST /link` uses the create timeout, 60 s. The Next.js proxy may cut it at 30 s;
  either ends in **unknown**.
- The extension still logs no URL, name or content.
- Media Import's change adds one row write and one broadcast per shared video, and none
  for any other caller.

## Touch points

- `ios/LitloftShare/ShareSheetModel.swift` (link kind: video / web clip / link note; stale answers; kind after a re-pick)
- `ios/LitloftShare/ShareSendQueue.swift` (`ShareItem` video case, sending, the 422 fallback, failure offers, row names, `.txt` display name)
- `ios/LitloftShare/ShareAPIClient.swift` (`addon-policies`, `POST /link`, `ShareLog.pathTemplate`)
- `ios/LitloftShare/ShareNote.swift` (`.txt` for text, `.md` for the link note)
- `ios/LitloftShare/ShareSheetView.swift` (the **動画** label)
- `ios/LitloftShare/Localizable.xcstrings`
- `ios/LitloftShare/ShareStrings.swift`
- `ios/LitloftTests/` (tests for the URL shape, the kind, the answers and the names)
- `ios/Litloft.xcodeproj/project.pbxproj` (a new Swift file, such as the URL-shape rule, joins both the extension and the test target)
- `addons/media_import/backend/schemas.py` (`LoftCreateRequest.arrival`)
- `addons/media_import/backend/router.py` (`POST /link`)
- `addons/media_import/backend/service.py` (`create_loft_sync`, `_title_fetch_failure_code`)
- `addons/media_import/backend/tests/` (arrival and no-video tests)
- `backend/app/services/inbox.py` (read only: `record_arrival`, `notify`)
- `backend/app/schemas.py` (read only: `ArrivalRequest`)
- `backend/app/routers/drive_policies.py` (read only: `GET /api/drives/{drive}/addon-policies`)
- `inbox_items` table (written by Media Import)
- `docs/user-guide/ios-app.md`
- `docs/user-guide/inbox.md`
- `docs/addons/media-import.md`
- `.claude/rules/design-decisions.md` (drive boundary; addon policy is not an unload; addon-to-core is allowed)
- The `addons/media_import` gitlink in the core repository (bumped after the addon PR merges)

No protected path is edited.

## Invariants

I1. A link is sent to `POST /api/addons/media_import/link` only when its URL is video-shaped by the table of SPEC-IOS-005 step 1, and the current drive's usable status answer lists `media_import`, and its usable `addon-policies` answer allows `url_import`; a failed, non-2xx or malformed answer, or an answer for an earlier drive, never yields the video kind; every other link goes to knowledge or becomes a link note as SPEC-IOS-002 decides, and the preview shows the kind before **保存** is enabled.
I2. The `url` sent to `/link` is the import URL of the table: a YouTube import is exactly `watch?v=<id>`, `shorts/<id>` or `youtu.be/<id>` with no other query item, and `/live/`, channel, playlist, profile, non-numeric Vimeo and non-status X URLs are never sent.
I3. A shared text is created at `<folder>/<deriveQuickNoteStem(text)>.txt` with its content byte-for-byte; a link note is still created as `.md` with SPEC-IOS-002's name and content.
I4. A `POST /link` carrying `arrival` leaves exactly one open inbox row for the `.loft` with that source and key, on the new-row and the revived-row branch alike, committed in the same transaction as the file row, and one `inbox.updated` for the drive after the commit; one without `arrival` creates or renews no inbox row and sends no `inbox.updated`.
I5. A `POST /link` that answers 422, 400 or 500 `failed` leaves no `.loft` file and no inbox row; `_title_fetch_failure_code` answers `unsupported_url` for a `No video could be found` error and its earlier answers for every other error.
I6. A video item sends `/link` at most once per attempt; each `/link` answer gives the message and offers of the table in 2; after a 422 `unsupported_url` the item is sent once as its fallback kind and never to `/link` again; **save as other kind** is offered only on **video unavailable** and sends one request of the fallback kind; a 5xx that is not JSON `failed`, or no answer, shows **unknown** and never **saved**; a saved video's row shows the response's `filename`.
I7. After a drive re-pick that follows a 403 / 404 stop, no unsaved link item whose kind the sheet decided is sent before its kind is decided for the new drive, and an item that fell back or was saved as another kind keeps its kind.
I8. The extension logs no drive name, URL, file name or content, the `addon-policies` path included, and every new sheet string of 8 exists in ja and en.
I9. Photos, movies and other files are uploaded in the format and under the name SPEC-IOS-002 gives, and a mixed share is classified by SPEC-IOS-002's rule, unchanged.

## Revises

SPEC-IOS-002 I1. Every item a share saves has an open inbox row in the drive it was saved to, labelled **共有** / **Shared** for a file (upload init with `inbox_source: "share"`), text or link note (create with `arrival` `{ "share", "inbox.sourceShare" }`) and a video (`POST /link` with the same `arrival`), and **Web クリップ** for a web clip (`web_clip`); a subtitle sidecar, which has no file row, has no row.
SPEC-IOS-002 I8. A link is a video when SPEC-IOS-005 says so; otherwise it is sent to knowledge only when `/api/addons/status?drive=` answered with `knowledge` for the chosen drive and a viewer is mirrored; otherwise, including while a kind request is pending (**保存** disabled) or after the status request failed, it is a link note, and the preview shows the kind before **保存**.
SPEC-IOS-002 I9. A text note's name, and a titled link note's, equals web Quick Note's `deriveQuickNoteStem` for the same input and local time (the shared fixture), plus `.txt` for a text note and `.md` for a link note; a link note with no usable title is named `<host> <YYYYMMDD-HHmmss>.md`, and its content is `<title>\n\n<url>\n` or `<url>\n`.
SPEC-IOS-002 I6. A failed item does not stop the queue unless the server is unreachable, local network access is denied or the drive answers 404 / 403; an upload that fails or is cancelled before `/complete` leaves no file and no inbox row; no file-creating request is sent twice without the viewer pressing a retry, except the one send of a video item's fallback kind after `/link` answered 422 `unsupported_url` (SPEC-IOS-005); after an unanswered `/complete` the item is saved exactly when by-path finds its target within the window, or when its retry's init with the original name answers 409.
SPEC-IOS-002 I10. The extension uploads in 5 MiB chunks, never holds more than one chunk of a file in memory and never more than one temporary copy, shows only the messages of SPEC-IOS-002's table in 8 and of SPEC-IOS-005's table in 8, never a server `detail`, and logs no shared content, file name, folder name, drive name or URL.
SPEC-CORE-032 I1. An inbox row is created or renewed only by an upload whose init carried `inbox_source`, a text-file create carrying `arrival`, or a Media Import `POST /link` carrying `arrival`; a scan, a copy, a quick note, a new note, an upload without `inbox_source`, MCP `upload_file`, and every other Media Import path (the web dialog, subscriptions, a `/link` without `arrival`) never create or renew one.
SPEC-ADDON-188 I3. A successful `POST /link` without `arrival` answers and writes exactly what it did before SPEC-ADDON-188; with `arrival` it also writes the one inbox row of SPEC-ADDON-201 and sends one `inbox.updated` for the drive.

## Checked, no action

- **SoundCloud.** Media Import registers the provider, but a SoundCloud `.loft` shows only
  a link card (no player). A web clip keeps the page's text, so SoundCloud stays a link.
- **YouTube `/live/<id>`.** The player's `extractYouTubeId` does not read it, so the
  `.loft` would show a link card. Rebuilding it as `watch?v=` would also work, but a live
  URL is shared rarely. It stays a link.
- **Keeping the YouTube timestamp (`t`).** A `.loft` resumes from the viewer's own
  position, and the player has no start-time field. It is dropped with the rest.
- **Asking Media Import to classify the URL.** `POST /subscriptions/resolve` is pure
  parsing, but it knows only YouTube shapes, and it answers `unknown` for X and Vimeo. A
  new classify endpoint would be a second request for one client. The table in step 1
  mirrors the provider patterns Media Import registers (`provider_registration.py`,
  `x_stream.PATTERN`), restricted to single videos the players read. A pattern added
  there later is not picked up by the extension until the table is extended.
- **Trying `/link` for every URL and clipping on 422.** yt-dlp's generic extractor accepts
  many pages that embed a video. Such a page would become a `.loft` that shows a link
  card, and its text would be lost without a word. The answer is also slow.
- **A per-share switch between video and clip.** One share is one kind with one preview
  (SPEC-IOS-002). A video wanted as a clip can be clipped from the web.
- **`stt_mode` from the sheet.** The web dialog remembers it in the web view's
  `localStorage`, which the extension cannot read. The default, `manual`, transcribes
  nothing on its own, and the file page can start it.
- **The preview label of an X post that falls back.** The preview says **動画** before
  **保存**; whether a post has a video is known only from `/link`. The row then shows the
  fallback kind.
- **Stripping a trailing `.txt` from the first line.** `deriveQuickNoteStem` strips `.md`
  only, and it stays identical to the web's for the shared fixture. A first line ending
  in `.txt` gives `name.txt.txt`, which is harmless.
- **Renaming text shared before this change.** Earlier `.md` notes stay as they are.
- **Mixed shares.** Unchanged by decision (2026-12-03). R-5 measures what apps deliver.
- **An Internal API arrival endpoint for Media Import.** Media Import is in-process and
  already imports core modules (`app.models`, `app.database`), so it calls `record_arrival`
  directly in its own transaction, which keeps the file and the row atomic.
- **A try/except around `notify`.** The core create awaits it bare, and `broadcast` logs
  its own send errors. Media Import does the same.
- **An updated app against an older server.** Media Import before this change ignores
  `arrival` (the model does not forbid extra keys), so the `.loft` lands with no inbox
  row, and an X post without a video answers 500. Both end once the server is updated
  with the same core and addon pin. The app does not probe the server's version.
- **The X stream and the metadata fetch.** Untouched; they run as for any `.loft`.
