# Share menu: a video URL becomes a `.loft`, text becomes `.txt`

SPEC-ID: SPEC-IOS-005
SPEC-ID: SPEC-IOS-006
SPEC-ID: SPEC-ADDON-201

Approval:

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
  drive. Every other URL keeps today's rule: a web clip, or a link note.
- **SPEC-IOS-006**: shared text is saved as `<name>.txt` instead of `<name>.md`. The link
  note keeps `.md`, because the `.txt` preview (`TextPreview`) does not turn a URL into
  a link.
- **SPEC-ADDON-201**: Media Import's `POST /api/addons/media_import/link` accepts an
  optional `arrival`, the same shape as the core create's. With it, the `.loft` gets an
  inbox row in the same transaction, so a shared video arrives in the inbox as **共有** /
  **Shared** like every other share. Without it, nothing changes: the web dialog,
  subscriptions and the API create no row.

Unchanged: photos, movies and other files upload in their original format, named as
before. A share that mixes kinds is still classified by SPEC-IOS-002's rule (URL, then
files, then text). R-5 records what common apps deliver (see 9), and a loss it finds
gets its own spec. The user decided both on 2026-12-03.

## Required items

### 1. Normal flow

#### SPEC-IOS-005: the link kind

1. A share is classified as today (SPEC-IOS-002 steps 2-3). For a link, the URL is
   tested for **video shape**, without any request. A URL is video-shaped when its scheme
   is `http` or `https` and its host, lowercased, with one leading `www.`, `m.` or
   `mobile.` removed, is one of the following:
   - `youtu.be`, with a non-empty first path segment;
   - `youtube.com` or `music.youtube.com`, with path `/watch` and a non-empty `v` query
     item, or path `/shorts/<id>` or `/live/<id>` with a non-empty `<id>`;
   - `vimeo.com`, with a first path segment of digits only;
   - `player.vimeo.com`, with path `/video/<digits>`;
   - `x.com` or `twitter.com`, with path `/<name>/status/<digits>`, optionally followed by
     `/video/<digits>` (and by `/` at the end).

   Anything else is not video-shaped: a channel, a playlist, a profile, a search page, or
   another site.
2. The link kind is decided per drive, and decided again whenever the drive changes. The
   extension already sends `GET /api/addons/status?drive=<drive>`. For a video-shaped URL
   it also sends `GET /api/drives/{drive}/addon-policies`, in parallel. The kind is:
   1. **video**: the URL is video-shaped, `media_import` is in the status answer's
      `addons`, and the policy answer allows `url_import` for `media_import`. It is
      allowed when the drive has no `media_import` entry, or when that entry's
      `features.url_import`, or its `default` if that feature is absent, is true.
   2. **web clip**: otherwise, with SPEC-IOS-002 step 6's condition: `knowledge` is in
      `addons` and a viewer is mirrored.
   3. **link note**: otherwise.

   A failed or timed-out status request gives **link note**, as today. A failed
   policy request leaves video out: the kind is web clip or link note by the status
   answer.
3. While either request is pending, the kind label shows a spinner and **保存** is
   disabled, as today.
4. On **保存**, a video item sends `POST /api/addons/media_import/link` with:
   - header `X-Lit-Drive: <percent-encoded drive>`, plus the usual `Authorization` and
     `X-Lit-Viewer` headers (SPEC-IOS-002 step 4);
   - body `{ "url", "drive", "folder_path", "arrival": { "source": "share",
     "i18n_key": "inbox.sourceShare" } }`, where `folder_path` is the folder, or `""` at
     the drive root. `stt_mode` is left out (Media Import's default, `manual`).
5. A 200 saves the item. The `.loft` name is Media Import's (the video title, with
   ` (N)` added when the name is taken). Its metadata, thumbnail and captions arrive
   later, as for any import.

#### SPEC-IOS-006: the text note

A text item's create (SPEC-IOS-002 step 8, **text**) uses
`path` `<folder>/<name>.txt`, or `<name>.txt` at the drive root. `<name>` is still
`deriveQuickNoteStem` of the text, run with the local time. Content, `conflict_mode` and
`arrival` are unchanged. The link note (content `<title>\n\n<url>\n` or `<url>\n`) keeps
`.md` and its naming rule.

#### SPEC-ADDON-201: `arrival` on `POST /link`

1. `LoftCreateRequest` gains `arrival: ArrivalRequest | None = None`. It reuses the
   core's `app.schemas.ArrivalRequest` (extra keys forbidden; `source` and `i18n_key`
   patterns as in the core).
2. `create_loft_sync` takes the arrival. When it is present, it calls
   `app.services.inbox.record_arrival(db, drive, file_id, source, i18n_key)` before the
   commit that registers the `.loft`. This applies on both branches: a new file row, and
   a revived existing row.
3. After that commit, and only when `arrival` was present, the handler awaits
   `app.services.inbox.notify(drive)` once, before it enqueues the metadata fetch.
4. A request without `arrival` behaves exactly as before: no inbox row is created or
   renewed, and no `inbox.updated` is sent.

### 2. Failure cases

#### SPEC-IOS-005

The messages are in 8.

- **`POST /link` answers 422** (`unsupported_url`, `unavailable`, or a refused body):
  Media Import created nothing. The item shows **video unavailable** with
  **リンクとして保存** and **再試行**. **リンクとして保存** turns the item into a link note
  (`.md`), as for a clip.
- **400**: the drive header or body was refused, and nothing was created. **generic
  failure** with **再試行**.
- **403 or 404**: **drive not available**, and the queue stops (SPEC-IOS-002 step 9).
- **500** (`failed`): `create_loft_sync` removes the file it wrote when its commit
  fails, and refuses before writing on a title fetch failure. **generic failure** with
  **再試行**.
- **Any other status**: **generic failure** with **再試行**.
- **No answer within 60 s, or the connection is lost**: the server may still create the
  `.loft`, because the title fetch runs before the answer. The item shows **unknown**
  with **もう一度保存**, as an unanswered create or clip does today. A second copy can
  result, named ` (1)`.
- **キャンセル while `/link` is in flight**: its answer is awaited, as for a create.

#### SPEC-IOS-006

None new. A `.txt` create fails exactly as a `.md` create does.

#### SPEC-ADDON-201

- **`arrival` with an unknown key or a value outside the patterns**: 422, and no file is
  written.
- **The commit fails**: the `.loft` file is removed as today, and no inbox row exists,
  because the row was in the failed transaction.
- **`notify` fails**: the row is already committed. The failure is logged and the
  request still answers 200, because the `.loft` and its row exist. This matches the
  core create, which also notifies after its commit.

### 3. States

The link kind of a share: **pending** → **video** | **web clip** | **link note**. A
change of drive goes back to **pending**. A video item goes **waiting** → **sending** →
**saved** | **failed** (**video unavailable**, **drive not available**, **generic
failure**) | **unknown**. **リンクとして保存** moves a failed video item to a link note
item in **waiting**. **再試行** and **もう一度保存** move an item back to **waiting**.

The inbox row of a shared `.loft` is an ordinary inbox row (SPEC-CORE-032): open until
done, moved, trashed or tagged.

### 4. Data read and written

- Drive: a `.loft` file (JSON `{provider, url}`) written by Media Import; a `.txt` file
  in place of a `.md` for text.
- Core DB: `files` (the `.loft` row, as today), and `inbox_items` (one row, written only
  when `arrival` is present).
- Media Import's own tables: the metadata fetch queue and `loft_metadata`, as today.
- App Group: unchanged (remembered drive and folder).
- Read: `GET /api/addons/status`, `GET /api/drives/{drive}/addon-policies`.

### 5. External services

`POST /link` makes Media Import run yt-dlp against the video site to read the title
before it answers. A slow site delays the answer up to the extension's 60 s create
timeout (see 2). A site that refuses gives 422. The metadata, thumbnail and caption fetch
runs afterwards in Media Import's queue, and its failures show on the `.loft`, as for any
import. The share does not wait for it.

### 6. Authorization

- `POST /link` checks the drive from `X-Lit-Drive` against the caller's unlocked groups
  (`_scoped_drive`, `check_drive_access`): 404 for a locked or unknown drive. The body's
  `drive` must equal it (400). The Bearer token the extension sends is read by
  `get_unlocked_groups`, as for every other share request.
- `addon-policies` answers 404 for a drive the caller cannot open.
- `arrival` adds no permission. The row goes to the drive the request is already
  authorised for.

### 7. Effect on existing features

- **Web "Import from URL" dialog, Media Import page, subscriptions**: they do not send
  `arrival`, so they create no inbox row (SPEC-CORE-032's decision stands for them).
- **Inbox**: a shared `.loft` appears as **共有** and closes by the usual rules.
- **Web Quick Note and the link note**: still `.md`. Quick Note is where the owner writes
  Markdown.
- **Text shared earlier**: existing `.md` notes are not renamed.
- **Tags on a shared text**: they are stored in `File.tags` (non-`.md`), not in
  frontmatter (`saveFileTags` branches on the extension).
- **Knowledge**: a `.txt` has no frontmatter, so it gets no `origin` and no wikilink
  parsing. A shared text has neither today anyway. Notes treats `.txt` like the file
  page does (SPEC-ADDON-130).
- **Kind filters and lists**: `.txt` and `.md` are both of kind `text`.

### 8. Error behavior

New sheet strings, in the extension's String Catalog:

| Key | ja | en |
|---|---|---|
| kind label, video | 動画 | Video |
| **video unavailable** | この動画は取り込めませんでした | This video could not be imported |

Every other message, and the rule that no server `detail` is shown and no URL, name or
content is logged, is SPEC-IOS-002's. Media Import logs refusals and failures as it does
today (`Refused to create loft ref`, `Failed to create loft ref`).

### 9. User-visible behavior

- **Preview of a video link**: the host and the URL in two lines, labelled **動画** /
  **Video**, in the place where **Web クリップ** / **リンクのメモ** appear today.
- **Preview of text**: the file name it will get ends in `.txt`.
- **Item row while sending a video**: the URL's host, until the server answers. There
  is no progress bar.
- **In Litloft**: the `.loft` is in the chosen folder, named after the video title, and
  in the inbox as **共有** / **Shared**. The shared text is a `.txt` shown as plain text.
- **Docs**:
  - `docs/user-guide/ios-app.md`, "Sharing to Litloft": a video page becomes a `.loft`
    when Media Import is on for the drive (YouTube, Vimeo, X); text becomes a plain-text
    `.txt` note; the link note is still Markdown.
  - `docs/addons/media-import.md`: `POST /link` accepts `arrival`, and an import shared
    from the iOS app arrives in the inbox.
  - `docs/user-guide/inbox.md`, "What arrives": videos shared from the iOS app.
  - `docs/reference/api.md` lists core endpoints only, so it is unchanged.
- **R-5 on an iPhone** (the owner):
  - Share a YouTube watch page, a Shorts URL and an X video post: each is labelled
    **動画** and lands as a `.loft` in `Inbox/`, playable, and in the inbox as **共有**.
  - Share a YouTube channel page and a news article: **Web クリップ**.
  - Share a passage from Notes and from Messages, with line breaks and a line starting
    with `#`: it is a `.txt` and shows exactly as written.
  - On a drive with `media_import: { "url_import": false }`: the YouTube page is a
    **Web クリップ**.
  - Record, without changing anything, what is saved when sharing from X (a post with a
    photo), Photos (a photo with a caption), Safari (a page and a long-pressed image) and
    Files (several files). This is the measurement for the mixed-share decision.

### 10. Non-functional

- No new request when the URL is not video-shaped. A video-shaped URL adds one parallel
  JSON request (30 s timeout) before **保存** is enabled.
- `POST /link` uses the create timeout, 60 s.
- The extension still logs no URL, name or content.
- Media Import's change adds one row write and one broadcast per shared video, and none
  for any other caller.

## Touch points

- `ios/LitloftShare/ShareSheetModel.swift` (link kind: video / web clip / link note)
- `ios/LitloftShare/ShareSendQueue.swift` (`ShareItem` video case, sending, failure offers, display name)
- `ios/LitloftShare/ShareAPIClient.swift` (`addon-policies`, `POST /link`)
- `ios/LitloftShare/ShareNote.swift` (`.txt` for text, `.md` for the link note)
- `ios/LitloftShare/ShareSheetView.swift` (the **動画** label)
- `ios/LitloftShare/Localizable.xcstrings`
- `ios/LitloftShare/ShareStrings.swift`
- `ios/LitloftTests/` (tests for the URL shape, the kind and the names)
- `addons/media_import/backend/schemas.py` (`LoftCreateRequest.arrival`)
- `addons/media_import/backend/router.py` (`POST /link`)
- `addons/media_import/backend/service.py` (`create_loft_sync`)
- `addons/media_import/backend/tests/` (the arrival tests)
- `backend/app/services/inbox.py` (read only: `record_arrival`, `notify`)
- `backend/app/schemas.py` (read only: `ArrivalRequest`)
- `backend/app/routers/drive_policies.py` (read only: `GET /api/drives/{drive}/addon-policies`)
- `inbox_items` table (written by Media Import)
- `docs/user-guide/ios-app.md`
- `docs/user-guide/inbox.md`
- `docs/addons/media-import.md`
- `.claude/rules/design-decisions.md` (drive boundary; addon policy is not an unload, so an in-process route answers under a policy-off drive and the extension must check the policy itself; addon-to-core is allowed)
- The `addons/media_import` gitlink in the core repository (bumped after the addon PR merges)

No protected path is edited.

## Invariants

I1. A link is sent to `POST /api/addons/media_import/link` only when its URL is video-shaped by the rule of SPEC-IOS-005 step 1, `media_import` is in `/api/addons/status?drive=` for the chosen drive, and that drive's `addon-policies` allows `url_import`; every other link goes to knowledge or becomes a link note exactly as SPEC-IOS-002 decides, and the preview shows the kind before **保存** is enabled.
I2. A YouTube channel, playlist or profile URL, a Vimeo URL without a numeric video id, and an X URL that is not a status post are never sent to `POST /link` from the share extension.
I3. A shared text is created at `<folder>/<deriveQuickNoteStem(text)>.txt` with its content byte-for-byte; a link note is still created as `.md` with SPEC-IOS-002's name and content.
I4. Every `.loft` created by a share has an open inbox row labelled **共有** / **Shared** in its drive, committed in the same transaction as its file row; a `POST /link` without `arrival` creates or renews no inbox row and sends no `inbox.updated`.
I5. A `POST /link` that answers 422, 400 or 500 leaves no `.loft` file and no inbox row; when its commit fails, neither the file nor the row remains.
I6. A share sends `POST /link` at most once per attempt; a 422 offers **リンクとして保存**, which saves a `.md` link note and sends no further `/link`; no Media Import request is sent for a share whose kind is not video.
I7. A failed `addon-policies` request never produces the video kind, and a failed `/api/addons/status` request gives a link note, as before.
I8. Photos, movies and other files are uploaded in the format and under the name SPEC-IOS-002 gives, and a mixed share is classified by SPEC-IOS-002's rule, unchanged.

## Revises

SPEC-IOS-002 I1. Every item a share saves has an open inbox row in the drive it was saved to, labelled **共有** / **Shared** for a file (upload init with `inbox_source: "share"`), text or link note (create with `arrival` `{ "share", "inbox.sourceShare" }`) and a video (`POST /link` with the same `arrival`), and **Web クリップ** for a web clip (`web_clip`); a subtitle sidecar, which has no file row, has no row.
SPEC-IOS-002 I8. A link is a video when SPEC-IOS-005 says so; otherwise it is sent to knowledge only when `/api/addons/status?drive=` answered with `knowledge` for the chosen drive and a viewer is mirrored; otherwise, including while a kind request is pending (**保存** disabled) or after the status request failed, it is a link note, and the preview shows the kind before **保存**.
SPEC-IOS-002 I9. A text note's name, and a titled link note's, equals web Quick Note's `deriveQuickNoteStem` for the same input and local time (the shared fixture), plus `.txt` for a text note and `.md` for a link note; a link note with no usable title is named `<host> <YYYYMMDD-HHmmss>.md`, and its content is `<title>\n\n<url>\n` or `<url>\n`.
SPEC-CORE-032 I1. An inbox row is created or renewed only by an upload whose init carried `inbox_source`, a text-file create carrying `arrival`, or a Media Import `POST /link` carrying `arrival`; a scan, a copy, a quick note, a new note, an upload without `inbox_source`, MCP `upload_file`, and every other Media Import path (the web dialog, subscriptions, a `/link` without `arrival`) never create or renew one.

SPEC-ADDON-188 I3. A successful `POST /link` without `arrival` answers and writes exactly what it did before SPEC-ADDON-188; with `arrival` it also writes the one inbox row of SPEC-ADDON-201 and sends one `inbox.updated` for the drive.

## Checked, no action

- **SoundCloud.** Media Import registers the provider, but a SoundCloud `.loft` shows only
  a link card (no player). A web clip keeps the page's text, so SoundCloud stays a link.
- **Asking Media Import to classify the URL.** `POST /subscriptions/resolve` is pure
  parsing, but it knows only YouTube shapes, and it answers `unknown` for X and Vimeo. A
  new classify endpoint would be a second request for one client. The rule in step 1
  mirrors the provider patterns Media Import registers (`provider_registration.py`,
  `x_stream.PATTERN`), restricted to single videos. A pattern added there later is not
  picked up by the extension until this rule is extended.
- **Trying `/link` first and falling back to a clip on 422.** yt-dlp's generic
  extractor accepts many pages that embed a video. Such a page would become a `.loft` that
  shows a link card, and its text would be lost without a word. The answer is also slow.
- **A per-share switch between video and clip.** One share is one kind with one preview
  (SPEC-IOS-002). A video wanted as a clip can be clipped from the web.
- **`stt_mode` from the sheet.** The web dialog remembers it in the web view's
  `localStorage`, which the extension cannot read. The default, `manual`, transcribes
  nothing on its own, and the file page can start it.
- **Stripping a trailing `.txt` from the first line.** `deriveQuickNoteStem` strips `.md`
  only, and it stays identical to the web's for the shared fixture. A first line ending
  in `.txt` gives `name.txt.txt`, which is harmless.
- **Renaming text shared before this change.** Earlier `.md` notes stay as they are.
- **Mixed shares.** Unchanged by decision (2026-12-03). R-5 measures what apps deliver.
- **An Internal API arrival endpoint for Media Import.** Media Import is in-process and
  already imports core modules (`app.models`, `app.database`), so it calls `record_arrival`
  directly in its own transaction, which keeps the file and the row atomic.
- **The X stream and the metadata fetch.** Untouched; they run as for any `.loft`.
