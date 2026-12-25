# HTTP API reference

The browser uses these endpoints, and scripts can too. Every endpoint is served at `http://<host>:<port>/api/...` through the Next.js custom server, except [Smart collection members](#smart-collection-members), which the frontend serves itself.

Conventions:

- Responses are JSON unless noted. Errors are `{ "detail": "..." }`; the admin config and Markdown image routes put an object there instead, e.g. `{ "detail": { "code": "job_not_found" } }`.
- Authentication is the `access_token` JWT cookie. A non-browser client may send the JWT as `Authorization: Bearer <token>` instead. A Bearer credential takes priority over the cookie and never falls back to it.
- Viewer identity is a nickname in the `lit_viewer` cookie or the `X-Lit-Viewer` header. See [Viewer identity](#viewer-identity-and-watch-progress).
- Endpoints that take file ids from several drives filter them to the drives the caller can access.

---

## Status codes and pagination

| Code | Meaning |
|---|---|
| `200` / `201` | Success. `201` when a pin, collection, Smart Collection, text file, comment, highlight or (Internal API) file relation is created. |
| `202` | The Markdown image import job was queued. |
| `204` | Success, no body: unpin, delete a comment or highlight, Smart Collection, collection or collection item, delete progress, dismiss a Continue item, the Internal API writes, played-ranges writes, and progress writes made without a viewer identity. |
| `206` | A satisfied `Range` request on `/stream`. |
| `400` | Bad request: path traversal in a `path` / `folder` argument, a malformed `size` / `duration` / `modified` comparison, a missing drive context on a `scope=drive` addon call, a cross-drive collection item or relation. |
| `401` | A comment or highlight saved without a viewer identity. |
| `403` | A non-admin caller on an admin route, editing or deleting someone else's comment, an addon call naming a drive the caller cannot access, a wrong setup token, a wrong `X-Internal-Secret`. |
| `404` | Not found. Also returned for a locked protected drive, so its existence stays hidden, and for Missing or Trash files on GET and mutating endpoints. `/stream`, `/render`, `/preview-text` and `/thumbnail` still serve trashed files. |
| `409` | Conflict: scan already running, a collection or Smart Collection name already in use in the drive, folder already pinned, `conflict_mode=error` collision, a collection reorder whose item set does not match, setup already completed, a maintenance job already running, a relation that already exists, a new highlight past the 500-per-file ceiling, an Internal API trust-tier write on a file a viewer already ruled on, and the subtitle refusals `subtitle_name_taken`, `subtitle_owner_change`, `subtitle_conflict`, `subtitle_language_taken`. |
| `410` | Gone: `/stream`, `/render` or `/preview-text` on a Missing file. |
| `412` / `428` | `PUT /api/files/{id}/content`: `428` when `If-Match` is absent, `412` when it does not match the current ETag. |
| `413` | Body or file too large: 1 MB content write / text-file create, 5 MB render, 5 MB subtitle, 50 MB archive entry, `CORE_INTERNAL_CONTENT_MAX_BYTES` on the Internal API content read. |
| `415` | Unsupported media type: non-UTF-8 HTML on `/render`, a non-Markdown file on `/wiki-resolutions`, a mime outside the text allowlist on the content `PUT` or the Internal API content read. |
| `416` | A malformed or out-of-range `Range` header on `/stream`. |
| `422` | Validation error: schema rejection, the 500-comments-per-file ceiling, an invalid highlight (empty or over-length quote, a wrong `page`), a chapter promotion with no valid entry, an admin config payload that fails validation. |
| `429` | Rate limit: `POST /api/auth/unlock` and `POST /api/files/{id}/comments`, per client IP. |
| `502` | An external-service addon did not answer. |
| `503` | An addon's proxy target is not configured, or a strict Internal API write was called while `CORE_INTERNAL_SECRET` is unset. |

Pagination: `GET /api/drives/{drive}/files`, `/trash` and `/missing` take `page` (1-based) and `limit` (default 30, max 500) and return `{ "data": [...], "meta": { "total", "page", "limit" } }`. A `page` past the end returns an empty list. `GET /api/files/{id}/versions` takes `limit` (default 50, capped at 100) and `offset` instead.

---

## System

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/health` | `{ "status": "ok" }`. No auth. The Docker healthcheck polls it. |
| `GET` | `/api/addons/status?drive=` | `{ addons, slots }`: loaded addons and their UI slots. External-service addons whose target env var is unset are left out. Without `drive`, every loaded addon. With `drive`, addons whose `index` policy is off for that drive are dropped with their slots; an unknown drive, or one the caller has not unlocked, gives empty maps rather than `404`. |

## Auth

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/auth/unlock` | Body `{ "password": "...", "remember": bool }`. Always `200`: `{ "success": true, "groups": [...], "token": "..." }` on a match (and the `access_token` cookie is set), `{ "success": false, "error": "Invalid password" }` otherwise. `token` is for clients that send `Authorization: Bearer`. After 5 failed attempts from one IP within 60 s, further attempts get `429`. |
| `POST` | `/api/auth/lock` | Clear the `access_token` cookie. |
| `GET` | `/api/auth/status` | `{ unlocked_groups, has_protected_drives, is_admin }`. `is_admin` is true when the caller holds the `__admin__` group or has unlocked every protected drive. With no protected drive, it is true for everyone unless an `__admin__` password exists. |

## Drives

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/drives` | Drives the caller can access: `[{ name, protected, file_count }]`. `file_count` counts active files only. |
| `GET` | `/api/drives/{drive}/summary` | `{ name, trash_count, missing_count }`. |
| `GET` | `/api/drives/{drive}/folders?path=` | Direct subfolders of `path`: `[{ name, path, file_count, kind_counts, dominant_kind }]`. `file_count` and `kind_counts` cover the whole subtree. `kind_counts` maps a kind (`video`, `image`, `audio`, `document`, `archive`, `text`, `pdf`, `other`) to its file count, classified as the listing's `type` filter does; kinds with no files are absent, and the values sum to `file_count`. `dominant_kind` is the largest kind, or `null` for an empty folder. |
| `GET` | `/api/drives/{drive}/folder-tree?root=&type_filter=&depth=1&flat=&include_files=` | Tree nodes `{ kind: "folder" \| "file", name, path, ... }`, folders first. By default, one level of subfolders under `root`, each with `file_count` (subtree, after `type_filter`) and `has_children`. `include_files=true` (default `false`) also returns the files directly under `root` that match `type_filter`, each with `file_id`, `file_type`, `mime_type`. With files hidden, a folder that holds only files has `has_children: false`. `flat=true` returns the whole drive as one flat list, capped at 50,000 entries, and honours `include_files`. `depth` accepts only `1`. `type_filter` takes the listing's `type` values. |
| `GET` | `/api/drives/{drive}/files?path=&recursive=&search=&favorite=&liked=&tag=&type=&folder=&collection=&size=&duration=&modified=&exclude_tag=&exclude_type=&exclude_folder=&exclude_collection=&has_tag=&has_collection=&trust=&origin=&exclude_origin=&sort=&order=&page=&limit=` | Active files, paginated. `path` matches `folder_path` exactly (direct children); `recursive=true` includes the subtree, and with an empty `path` the whole drive. `search` (max 200 chars) matches title or folder path; each item then carries `match_source`: `filename`, `path` or `both`. `favorite` and `liked` take `true` / `false`. `tag` matches a tag name, case-insensitive; repeat it (`tag=a&tag=b`) to require every tag. `folder` keeps the folder's subtree, comparing `folder_path` case-sensitively and by whole path segments; repeat it to keep any of several folders. `collection` keeps the items of a collection of this drive, matching the name case-insensitively; repeat it to keep any of several collections. `size` and `duration` take a comparison in the wire form (`gt:1073741824`, `lte:1800`); repeat them and every comparison must hold. A size is in bytes; a duration compares the whole seconds shown in the UI, and a file whose duration is NULL never passes. `modified` takes a comparison in the wire form whose number is epoch seconds (`lt:1704034800`); repeat it and every comparison must hold, and a file whose `modified_at` is NULL never passes. A malformed `folder`, `size`, `duration` or `modified`, or more than 10 distinct `folder` / `collection` or 4 distinct `size` / `duration` / `modified` values, is `400`. `trust` is `verified`, `unverified`, or `unreviewed` (files no viewer has ruled on, in either tier). `origin` keeps only files whose `md_origin` — the Markdown frontmatter `origin` marker, stored as an opaque value of up to 32 characters — equals it; `exclude_origin` drops exactly those and keeps the files with no marker. Each takes 1 to 32 characters, an empty or longer value is `422`, and both may be given. `sort` is `created_at` (default), `title`, `file_size`, `liked_at`, `updated_at` or `random`; `order` is `desc` (default) or `asc`. `updated_at` changes on any row update, including tags, favourite and thumbnail, except that a change to only the projected Markdown `origin` marker leaves it as it was. Each row's `modified_at` is the file's filesystem modification time in whole seconds (UTC), or `null` before it has been recorded. `type` is `video`, `image`, `audio`, `document`, `archive`, `other`, `text`, `pdf`, `epub` or `subtitle`; `markdown` is accepted as an alias of `text`; anything else is `422`. Repeat `type` to accept any of several kinds. `document` includes `text`, `pdf` and `epub`. `text` is mime `text/markdown` or a name ending `.md`, `.markdown` or `.txt`. `pdf` is `application/pdf` or `.pdf`. `epub` is mime `application/epub+zip` or a name ending `.epub`; the folders view still counts an EPUB under `document`. `exclude_tag`, `exclude_type`, `exclude_folder` and `exclude_collection` are repeated and drop what their positive form keeps: the files carrying an excluded tag, a whole excluded kind (`exclude_type=document` drops `text`, `pdf` and `epub` too), an excluded folder with its subtree, and the items of an excluded collection of this drive, where a name matching no collection drops nothing. `has_tag` and `has_collection` take `true` / `false` and keep the files with at least one tag or none, and the files in at least one collection of this drive or in none; a Smart Collection is not a collection. An unknown `exclude_type` or a `has_` value that is not a boolean is `422`; a malformed `exclude_folder` / `exclude_collection`, or more than 10 distinct values of either, is `400`. |
| `POST` | `/api/drives/{drive}/files/query` | Takes every query parameter of `GET /api/drives/{drive}/files`, with the same validation and defaults, and a JSON body `{ "file_ids": [string, ...] }`: required, at most 10,000 entries, none empty, duplicates allowed and without effect. A file passes the `in:` condition when it is in a named `collection` **or** its id is in `file_ids`, and with no `collection` only when its id is listed, so `"file_ids": []` passes nothing through it. Every other condition still applies, so an id of another drive, of a trashed file or of a Missing file selects nothing. A body without `file_ids`, a `file_ids` that is not a list, an empty element or more than 10,000 entries is `422`. Answers exactly what the `GET` answers for the same parameters, restricted this way. |
| `GET` | `/api/drives/{drive}/shelves?by=&key=&page=&per_shelf=&shelf_limit=&offset=&sort=&order=&ids=&opened=` plus the listing's filters | The drive's active files grouped into shelves: `{ by, shelves: [{ key, label, count, items }], total_shelves, base }`. `by` is `all`, `folder`, `tag`, `month`, `duration` or `watch`. Every filter of the file listing (`search`, `favorite`, `liked`, `tag`, `type`, `folder`, `collection`, `size`, `duration`, `modified`, `exclude_tag`, `exclude_type`, `exclude_folder`, `exclude_collection`, `has_tag`, `has_collection`, `trust`, `origin`, `exclude_origin`) applies with the listing's meaning, as does `watch` (`unwatched`, `in_progress` or `finished`, the same boundary as `by=watch`), and a malformed `folder`, `collection`, `exclude_folder`, `exclude_collection`, `size`, `duration` or `modified` is `400`; `opened` keeps the files for which the requesting viewer has a history row (`true`) or none (`false`), whatever its position or duration, and with `by=watch`, `watch` or `sort=last_played` it is `422` before any viewer check; `path` and `recursive` are not accepted, and the endpoint adds no kind condition of its own. `ids` restricts every shelf to the listed file ids, repeated as `ids=a&ids=b`; an id still has to satisfy every other filter, so an id of another drive, of a trash or of a missing file matches nothing. More than 60 elements (duplicates counted) or an empty element is `422`. `count` is the whole shelf under the filters, `items` are the listing's file objects, and `label` is the data value, except that a `folder` shelf is labelled by its last path segment and `all`, fixed shelves and `no_tag` are empty (the client supplies their text). `all`: one shelf keyed `all` holding every matching file, with `total_shelves` 1; without `key`, `items` are the first `per_shelf`, and `key=all` with `page` pages through it; a `key` other than `all` is `200` with an empty shelf. `folder`: `base` starts at `""` and descends while no matching file sits at it and the matching files all lie under one child segment of it; the shelves are the child folders of `base`, keyed by their full folder path and labelled by the last path segment, plus the files directly in `base` keyed `<base>/` (`""` at the drive root), ordered by count descending then name. `base` and every key are NFC. A key ending `/` matches that folder exactly; any other non-empty key matches the folder and its subtree. `tag`: one shelf per tag of this drive, keyed by its stored name without case folding, ordered by count descending then name; a file appears in each of its tags' shelves, and files with no tag form a last shelf, key `no_tag`. `month`: calendar month of `created_at` in UTC, key `YYYY-MM`, newest first. `duration`: `under_10m` (below 600 s), `10_to_30m` (600 s up to but not including 1800 s), `30m_plus`, comparing whole seconds; a file with no duration is in none. `watch`: `in_progress`, `unwatched`, `finished` from the requesting viewer's own history row (finished: duration above 0 and position at or above 90 % of it; in progress: position above 0 and below 90 %; everything else, including no row, unwatched); under any `by`, each item also carries `watch_progress: { position, duration }` when the requesting viewer has a row, and `watched_ranges: [{ start, end }]` beside it: the viewer's stretches of watched 5-second segments merged into runs, ascending and never touching, `end` clipped to the watch duration when it is above 0, `[]` when none; both keys are omitted together on an item without `watch_progress`. Under `by=watch`, `key=continue` returns the Continue desk: the viewer's rows started (position at or above 3 % of `duration`), unfinished, last played within 14 days and not set aside, newest played first; `continue` is not a `watch` filter value and is `422` there. Fixed shelves with no files are omitted. `per_shelf` (1 to 60, default 5) is the number of items per shelf. `shelf_limit` (1 to 24, default 12) and `offset` page over shelves; an `offset` past the last shelf is `200` with `shelves: []` and the true `total_shelves`. `key` returns that one shelf alone (`total_shelves` is 1, `shelf_limit` and `offset` are ignored) and `page` (1-based) pages its items by `per_shelf`; a key that names no shelf, or a page past the end, is an empty shelf with `count` 0 or the true count. `key=` (empty) is the root-folder shelf and is valid only with `by=folder`. `sort` and `order` are the listing's, plus `last_played` (only with `by=watch`: the viewer's `last_played_at`, files with no row last); `random` cannot be combined with `key` and `page`. `by=watch` and `sort=last_played` without a viewer identity are `400` with `detail` `viewer_required`, as are the `watch` filter and `opened`. `page` without `key`, `sort=last_played` without `by=watch`, an empty `key` under another `by`, and out-of-range values are `422`. `base` is the folder classification's base (`""` unless `by=folder` without `key`). A locked or unknown drive is `404`. Read-only. |
| `POST` | `/api/drives/{drive}/shelves/query` | Takes every query parameter of `GET /api/drives/{drive}/shelves`, `by` included, with the same validation and defaults, and the same JSON body as `POST /api/drives/{drive}/files/query` with the same `422`s. Every grouping, keyed or not, answers what the `GET` answers for the same parameters restricted by the `file_ids` semantics; the `GET`'s own `ids` keeps its meaning and still narrows on top. |
| `GET` | `/api/drives/{drive}/files/by-path?path=...` | One active file by its exact drive-relative path. `404` when none matches. |
| `POST` | `/api/drives/{drive}/files` | Create a file with text content. Body `{ "path": "<rel>", "content": "<utf-8 text>", "conflict_mode": "rename" \| "error", "arrival": { "source": "...", "i18n_key": "..." } }`. `rename` (default) adds a suffix on collision (`foo.md` → `foo (1).md`); `error` returns `409` instead. Any extension except a subtitle's: a `.srt` or `.vtt` path is `400 subtitle_extension_reserved` and creates nothing. 1 MB cap; `400` on traversal. `201` on creation; `200` when, in `rename` mode, it revived a Missing row at the same path. A Markdown file's links are synced into relations as on the content `PUT`. The optional `arrival` records an inbox row for the file in the same commit: `source` matches `^[a-z][a-z0-9_.]{0,63}$` and `i18n_key` matches `^[A-Za-z][A-Za-z0-9_.]{0,127}$`, with no other keys inside `arrival` (`422` otherwise). |
| `GET` | `/api/drives/{drive}/tags?folder_path=&path=&type=` | `[{ name, count }]`. `folder_path` counts only files in that folder's subtree; `path` only files directly in that folder (`path=` is the drive root) and omits tags none of them carry. `type` counts only files of that kind and omits tags none of them carry. |
| `GET` | `/api/drives/{drive}/folder-counts` plus the listing's filters | `[{ path, count }]`: active files per exact `folder_path`, ordered by path. The root is `""`, folders with no matching file are absent, and every file is counted once. `search`, `favorite`, `liked`, `tag`, `type`, `folder`, `collection`, `size`, `duration`, `modified`, `exclude_tag`, `exclude_type`, `exclude_folder`, `exclude_collection`, `has_tag`, `has_collection`, `trust`, `origin` and `exclude_origin` take the listing's meaning; `type` also takes its list form, and `markdown` reads as `text`. A field that fails validation is `422`, a `folder`, `collection`, `exclude_folder`, `exclude_collection`, `size`, `duration` or `modified` that does not normalise is `400`, and a locked or unknown drive is `404`, as for the listing. |
| `POST` | `/api/drives/{drive}/folder-counts/query` | Takes every query parameter of the `GET` with the same validation and meaning, and the JSON body of `POST /api/drives/{drive}/files/query`, whose `file_ids` join `collection` in the `in:` condition the same way. Each `count` is the `total` the listing answers for the same parameters plus `path=<that path>`, and ids or collections of another drive count nothing. |
| `GET` | `/api/drives/{drive}/tag-counts` plus the listing's filters and `watch` | `[{ name, count }]`: the matching files' tags, grouped by name folded the way the listing's `tag` filter folds it (Python `str.lower`, so non-ASCII capitals group too), ordered by count descending, then by name compared case-insensitively, then by name in code-point order. `count` is the number of distinct matching files carrying any row of that group, and every Tag row linked to those files is counted — including another drive's row that a file moved before its tags followed still links to. `name` is this drive's spelling of the group, the first of several by that same order; when this drive holds none, it is the first spelling overall. A group with no matching file is absent. `watch` is `unwatched`, `in_progress` or `finished` with the shelves route's boundary and viewer requirement: without a viewer identity it is `400` with `detail` `viewer_required`. Another viewer filter such as `opened` is ignored, as are `sort`, `order`, `page` and `limit`. A field that fails validation is `422`, a `folder`, `collection`, `exclude_folder`, `exclude_collection`, `size`, `duration` or `modified` that does not normalise is `400`, and a locked or unknown drive is `404`, as for the listing. Each `count` is the `count` of the shelves route's `by=all&key=all` shelf for the same conditions plus `tag=<name>`. |
| `POST` | `/api/drives/{drive}/tag-counts/query` | Takes every query parameter of the `GET` with the same validation and meaning, and the JSON body of `POST /api/drives/{drive}/files/query`, whose `file_ids` join `collection` in the `in:` condition the same way. Answers what the `GET` answers for the same parameters restricted this way; ids or collections of another drive count nothing. |
| `GET` | `/api/drives/{drive}/duplicates` | `{ groups: [{ hash, total_size, files }], total_groups, total_wasted_bytes }`. Files are grouped by content hash and size. Not paginated. |
| `GET` | `/api/drives/{drive}/watch-history?limit=&filter=&type=&origin=&exclude_origin=` | This viewer's recently opened files in the drive, newest first, each with `watch_progress: { position, duration }` and `watched_ranges: [{ start, end }]`, the latter built the same way the shelves build it. `filter=unfinished` (default) keeps files played to less than 90 %, which leaves out files that were only opened; `filter=all` keeps everything; `filter=continue` keeps the Continue desk: files started (position at or above 3 % of `duration`), unfinished, last played within 14 days, and not set aside (`dismissed_at` null or earlier than `last_played_at`). `filter=not_continue` keeps what `filter=all` returns and `filter=continue` does not. `type` takes the listing's values and applies before `limit` (default 20, max 50). `origin` and `exclude_origin` take the listing's meaning and apply before `limit`. `{ "data": [] }` without a viewer identity. |
| `GET` | `/api/drives/{drive}/addon-policies` | `{ "addons": { "<name>": { "default": bool, "features": { ... } } } }` for this drive. A malformed `drives.json` is `500`. |
| `GET` | `/api/drives/{drive}/entry-visibility` | `{ "hidden": ["video"] }`: the drive's `hidden_entries` keys, returned as configured; `[]` when the key is absent. A value that is not a list of strings is `500`. A locked or unknown drive is `404`. |
| `GET` | `/api/drives/{drive}/pins` | Pinned folders: `[{ path, on_home }]`. |
| `POST` | `/api/drives/{drive}/pins` | Body `{ path }`. `201`; `409` if already pinned. Answers `{ path, on_home }`. |
| `DELETE` | `/api/drives/{drive}/pins?path=...` | Unpin (`204`; `404` if not pinned). |
| `GET` | `/api/drives/{drive}/home-shortcuts` | The drive's Home shortcuts, in the order they were placed: `[{ kind, id, name, query, file_type, app }]`. `kind` is `smart_folder`, `pin`, `collection` or `app_target`; `id` is the Smart Collection id, the pin's path, the collection id, or the app shortcut's target id (`collection:<id>` for a collection). `app` is the app's entry key for `app_target` and `null` otherwise. An `app_target` is listed only while its target still exists in this drive, named by the target's current name. |
| `PUT` | `/api/drives/{drive}/home-shortcuts` | Body `{ kind, id, on_home }`, plus `app` for `kind: "app_target"` — the app's entry key, at most 64 characters matching `^[a-z0-9][a-z0-9_-]*(/[a-z0-9][a-z0-9_-]*)?$`. Places the target on Home or takes it off (`204`); placing an existing app shortcut again keeps its placement time, and taking off one that is not there is still `204`. An unknown `kind` is `422`, as is a missing or malformed `app` or an `app` with another kind, and a target that is not in this drive (including `default`) is `404`; the target's `updated_at` is left unchanged. |
| `POST` | `/api/drives/{drive}/scan` | Rescan the drive and return `{ added, missing, recovered, updated, total }`. Only one scan runs at a time across all drives; `409` while one is running. |

## Files

File ids are 12-character nanoids and are validated as such in the path. Each file object's `thumbnail_url` is `/api/files/{id}/thumbnail`; it carries a `?v=<token>` query while the stored thumbnail file can be read, and the token changes when that file's modification time or size changes. Without a readable thumbnail file it is the plain URL.

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/files/{id}` | File metadata, plus the video's own subtitle tracks and `has_chapters`. A track is `{ index, language, format, label, filename, shared_with, version }`: `shared_with` counts the other rows that own the same sidecar and `version` is its `st_mtime_ns`. |
| `PUT` | `/api/files/{id}` | Update `title` / `description`. |
| `GET` | `/api/files/{id}/neighbors?sort=&order=` | `{ prev_id, next_id, position, total }` within the file's folder. `sort` is `created_at` (default), `title`, `file_size` or `liked_at`; anything else is `422`. The sequence is the folder's active files that have a value in the sort column; it ignores every listing filter and `recursive`. `position` (1-based) and `total` count that sequence. A file with no value in the sort column (an unliked file under `liked_at`) gets all four fields `null`. |
| `GET` | `/api/files/{id}/stream?download=` | The file's bytes, with `Range` support (`206`, or `416` on a bad range). `410` for a Missing file. Every response carries `X-Content-Type-Options: nosniff`. `text/html`, `application/xhtml+xml`, `image/svg+xml`, `text/xml`, `application/xml` and `application/xslt+xml` are always sent as `Content-Disposition: attachment`; `download=true` does the same for any file, and is the download path. HEIC/HEIF is converted to JPEG. A `text/markdown` or `text/plain` file of 1 MB or less, requested without `Range`, comes back whole with an `ETag` to send as `If-Match` on the content `PUT`. |
| `GET` | `/api/files/{id}/render` | A `text/html` file (`404` otherwise) as a sandboxed document for an iframe, with `Content-Security-Policy: sandbox allow-scripts allow-popups; default-src 'none'; ...` and an injected script that posts its `scrollHeight` to the parent. UTF-8 only (`415`), 5 MB cap (`413`). |
| `GET` | `/api/files/{id}/preview-text` | The first 400 characters of a `.docx` / `.xlsx` / `.pptx` file as `text/plain`. `400` for any other mime. |
| `GET` | `/api/files/{id}/thumbnail?v=` | JPEG, or WebP with alpha for a picture that carries transparency, at most 320 px on the long edge; `Content-Type` follows the bytes (`image/jpeg`, `image/webp`, or `image/png` for a `.loft` remote thumbnail saved as PNG); video, PDF and EPUB thumbnails are 320x180. An EPUB's is its declared cover (JPEG, PNG, GIF or WebP). Always carries an `ETag`. When `v` matches the stored file's current token, the response carries `Cache-Control: private, max-age=31536000, immutable` (on `200` and `304`); otherwise, including the placeholder image and any missing or stale `v`, it carries `Cache-Control: no-cache`. Send the `ETag` as `If-None-Match` to get `304` when unchanged. Falls back to a placeholder image. Served for trashed and Missing files too; a locked drive is `404` with no caching header. |
| `GET` | `/api/files/{id}/exif` | `{ datetime_original, make, model, f_number, exposure_time, iso_speed, focal_length, gps_lat, gps_lon }`. `404` when there is no EXIF data. |
| `PUT` | `/api/files/{id}/content` | Replace a `text/markdown` or `text/plain` file's body (`415` for other mimes) with the raw UTF-8 request body, 1 MB cap. Requires `If-Match` with the current ETag (`428` when absent, `412` on mismatch). Send `X-Litloft-Save-Kind: explicit` for a user-initiated save; anything else is recorded as `auto`. Responds `200` with the new `ETag`, and `X-Litloft-Version-Action: created \| collapsed \| promoted \| unchanged` when the version history was touched. For Markdown it adds a frontmatter `id:` when missing and updates the file's tags, aliases, relations and thumbnail from the body. Those updates commit separately, so a failure in one does not undo the write. |
| `GET` | `/api/files/{id}/versions?limit=&offset=` | Version history of a text file: `{ versions: [{ id, created_at, nickname, kind, size_bytes, lines_added, lines_removed }], total, limit, offset }`. `kind` is `auto` or `explicit`. `404` for a file outside the text allowlist. `Cache-Control: no-store`. |
| `GET` | `/api/files/{id}/versions/{version_id}` | `{ id, content, etag }`. `404` for an unknown version, `500` when the stored body cannot be read. |
| `GET` | `/api/files/{id}/versions/{version_id}/diff` | Line diff against the previous version: `{ id, lines: [{ kind: "add" \| "del" \| "context", text }], lines_added, lines_removed }`. |
| `GET` | `/api/files/{id}/wiki-resolutions` | How each `[[X]]` in a Markdown file resolves (`415` for other files): `{ "resolutions": { "<target>": { "kind": "resolved" \| "unresolved" \| "ambiguous", ... } } }`. Resolved entries carry `file_id`, `filename` and `basename`; ambiguous entries carry `candidates`. |
| `PUT` | `/api/files/{id}/tags` | Body `{ tags }`, at most 10. Replaces the file's tags. For Markdown it rewrites the frontmatter `tags:` (removing the key when the list is empty) and updates the file's tags from it; the file's other frontmatter keys and body are kept. A Markdown file it cannot rewrite is refused and left unchanged: `413` over 1 MB, `422` for non-UTF-8 content or a frontmatter block it cannot parse (including CRLF line endings), `404` when the file is gone from disk. There is no `GET`; tags are on the file response. |
| `PUT` | `/api/files/{id}/trust-tier` | Body `{ tier }`: `verified` or `unverified`. Returns the file. Also stamps `trust_reviewed_at`, which marks the tier as a viewer's decision. Unverified files stay searchable but are not used to ground Ask answers. |
| `GET` | `/api/files/{id}/relations?kind=` | `{ relations: [{ relation_id, kind, direction, origin, created_at, created_by, file }] }`, newest first, both directions. `direction` is `outgoing` when this file is the relation's `file_a`, else `incoming`. `origin` is `markdown` (from a Markdown file's links), `internal` (from the Internal API) or `null`. `file` has `id`, `drive`, `filename`, `title`, `folder_path`, `file_type`, `mime_type`, `thumbnail_url`, `has_thumbnail`, `file_size`, `duration`, `missing_since`, `created_at`, `updated_at`. Trashed counterparts are left out; Missing ones are included. |
| `GET` | `/api/files/{id}/chapters` | `{ chapters: [{ start_time, end_time, title, ordering }], source }`. `source` is `extracted`, `curated` or `null`. |
| `GET` | `/api/files/{id}/subtitles/{index}` | One of the video's own sidecar subtitles as WebVTT (SRT is converted). Video and `.loft` files only. 5 MB cap (`413`). |
| `POST` | `/api/files/{id}/subtitles` | `multipart/form-data` with `file` (`.srt` or `.vtt`) and `language` (empty for a bare track, otherwise 2–3 ASCII letters, lower-cased). Writes `<stem>[.<lang>].<ext>` beside the video and answers `201 { subtitles }`. Active `video` rows only; a `.loft`, another type, a trashed or Missing row, or a locked drive is `404`. |
| `PUT` | `/api/files/{id}/subtitles` | `multipart/form-data` with `name` (one of the video's own sidecar names) and `file`. Replaces that track, taking the picked file's extension, and answers `200 { subtitles, sidecar_errors }`. A name that is not one of its own sidecars is `404` and changes nothing. |
| `DELETE` | `/api/files/{id}/subtitles?name=` | Deletes one own sidecar from disk and answers `200 { subtitles }`. A name that is not one of them is `404`. |
| `GET` | `/api/files/{id}/archive` | Entries of a zip file, up to 10,000. `404` when the file is not an archive. |
| `GET` | `/api/files/{id}/archive/entry?path=...` | One entry's bytes. Symlink entries and traversal are `400`; entries over 50 MB (declared or decompressed) are `413`. Images and plain text are served inline, everything else as an attachment. |
| `GET` | `/api/files/{id}/comments` | Comments, oldest first, each with `is_mine`. |
| `POST` | `/api/files/{id}/comments` | Body `{ body }`, 1 to 1000 characters. `201`. Needs a viewer identity (`401`). 10 per 60 s per IP (`429`); `422` once a file has 500 comments. |
| `PUT` | `/api/files/{id}/comments/{cid}` | Edit your own comment (`403` otherwise). |
| `DELETE` | `/api/files/{id}/comments/{cid}` | Delete your own comment (`204`; `403` otherwise). |
| `POST` | `/api/files/{id}/progress` | Body `{ position?, duration? }`. Always updates `last_played_at`; the playback position is updated only when both fields are sent. An empty body records a view. For a PDF, `position` is the page (1-based) and `duration` the page count. |
| `POST` | `/api/files/{id}/progress/dismiss` | Set this viewer's history row aside from the Continue desk (`dismissed_at = now`) without deleting it (`204`). Any existing row is accepted, whatever its state. Without a viewer identity it is `204` and writes nothing; a missing or trashed file, a file in a drive the caller has not unlocked, or a file with no row for this viewer is `404`. Opening the file again clears the set-aside. |
| `GET` | `/api/files/{id}/progress` | `{ position, duration }`; zeros when there is no record or no viewer identity. |
| `DELETE` | `/api/files/{id}/progress` | Remove this viewer's history row and played segments for the file, in one transaction (`204`). |
| `GET` | `/api/files/{id}/highlights` | This viewer's highlights on the file, oldest first: `[{ id, page, quote, prefix, suffix, created_at }]`. `page` is set for a PDF and null otherwise. `[]` without a viewer identity. |
| `POST` | `/api/files/{id}/highlights` | Body `{ page, quote, prefix, suffix }`. `quote` is 1 to 2,000 characters after trimming; `prefix` and `suffix` are at most 64 each. `page` is required and at least 1 for a PDF, and must be null for any other file; otherwise `422`. `201`; an identical `quote`, `prefix`, `suffix` and `page` returns the existing record (`200`). Needs a viewer identity (`401`); `409` once the viewer has 500 highlights on the file. |
| `DELETE` | `/api/files/{id}/highlights/{hid}` | Remove this viewer's highlight (`204`). A record of another viewer, another file, or no record at all also answers `204` and removes nothing. |
| `POST` | `/api/files/{id}/played-ranges` | Body `{ ranges: [{ start, end }] }`, 1 to 256 ranges, each `0 <= start < end <= 604800` seconds; otherwise `422` and nothing is written. Each range's seconds are split at 5-second boundaries and added to this viewer's totals for the file (`204`). `204` without writing when there is no viewer identity. |
| `GET` | `/api/files/{id}/played-segments` | This viewer's played seconds per 5-second segment: `{ segment_seconds: 5, segments: [{ index, played_seconds }] }`, ascending by `index`, where segment `n` covers `[5n, 5n + 5)` and a segment never played is left out. Empty `segments` without a viewer identity. |
| `POST` | `/api/files/{id}/like` | Toggle the like. Liking sets `liked_at` to now, so a re-liked file sorts first in the Liked view. |
| `POST` | `/api/files/{id}/favorite` | Toggle the favourite flag. |
| `POST` | `/api/files/{id}/restore` | Restore from trash. |
| `DELETE` | `/api/files/{id}` | Move to trash. |
| `DELETE` | `/api/files/{id}/purge` | Delete permanently, from disk too. Accepts a trashed or Missing file. A trashed video's own sidecars are deleted after the row's commit unless another row of the folder with the same stem shares them; a Missing video's purge leaves them. Purging a subtitle row deletes the row and its thumbnail and leaves the file at its path. |
| `PUT` | `/api/files/{id}/rename` | Body `{ "new_filename": "..." }`. A `.srt` or `.vtt` name is `400 subtitle_extension_reserved`. The video's own subtitle sidecars follow it; the answer carries `sidecar_errors`. `409 subtitle_name_taken` or `subtitle_owner_change` refuses it before anything changes. |
| `PUT` | `/api/files/{id}/move` | Body `{ "target_drive": null, "target_folder_path": "..." }`. `null` or `""` means the file's current drive. A `target_drive` the caller cannot access is `404`, the same as one that does not exist. A move to another drive removes the file from the collections of the drive it leaves. The video's own sidecars follow it, with the same `409` refusals and `sidecar_errors` as rename. |
| `POST` | `/api/files/{id}/copy` | Same body and the same `404` as move. The copy takes the video's own sidecars under the copy's stem; the source's stay. A candidate whose sidecar name is taken, or that would hand a sidecar to another video, is skipped for the next `_copy` name. The answer carries `sidecar_errors`. |

### Batch operations

Batch endpoints take `{ "ids": [...] }`, 1 to 100 ids, plus the fields named below.

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/files/batch/get` | The files the caller can access, as a list. |
| `POST` | `/api/files/batch/delete` | Move to trash. `{ deleted, errors }`. |
| `PUT` | `/api/files/batch/move` | Adds `target_drive` / `target_folder_path`. `{ moved, errors, sidecar_errors }`. An inaccessible `target_drive` fails the whole request with `404`. A move to another drive removes each moved file from the collections of the drive it leaves. The batch stays per file: a file refused because of a subtitle stays where it is and its `errors` entry is `{ id, error, names }`, while the rest move. |
| `PUT` | `/api/files/batch/tags` | Adds the given tags to each file. The single-file `PUT` replaces them instead. For Markdown the tags are appended to the frontmatter `tags:`, with the same refusals as the single-file `PUT`, plus `422` when an existing `tags:` is not a list. A file that is refused or cannot be written is listed in `errors` and the rest are still tagged. `{ updated, errors }`. |
| `PUT` | `/api/files/batch/rename` | Adds `mode` (`template`, `regex` or `prefix_suffix`) and that mode's fields: `template`, `start_number`, `zero_pad`; `pattern`, `replacement`; `action`, `value`. `{ renamed, results: [{ id, old_name, new_name }], sidecar_errors }`. A computed `.srt` or `.vtt` name is `400 subtitle_extension_reserved`; a sidecar clash refuses the whole batch with `409 subtitle_conflict` and every conflicting name in `names`. Unlike the others, one inaccessible id fails the whole request with `404`. |
| `POST` | `/api/files/batch/restore` | Restore from trash. `{ restored, errors }`. |
| `POST` | `/api/files/batch/purge` | Delete trashed or Missing files permanently. `{ purged, errors }`. A purged video's own sidecars go with it after its deletion commits, unless another row with the same stem shares them; a purged subtitle row leaves its file on disk. |
| `POST` | `/api/files/batch/copy` | Adds `target_drive` / `target_folder_path`. `{ copied, errors, sidecar_errors }`. An inaccessible `target_drive` fails the whole request with `404`. |

`errors` lists the ids that failed and why; the rest of the batch still runs. An entry for a subtitle refusal is `{ id, error: "<code>", names: [...] }`; the other entries keep `error` as a string. `sidecar_errors` names the sidecars a carry or copy could not move, and is empty when nothing failed.

## Folder operations

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/drives/{drive}/folders` | Body `{ "path": "<parent>", "name": "..." }`. |
| `PUT` | `/api/drives/{drive}/folders` | Rename. Body `{ "path": "...", "new_name": "..." }`. |
| `PUT` | `/api/drives/{drive}/folders/move` | Body `{ "path": "...", "target_path": "..." }`. |
| `DELETE` | `/api/drives/{drive}/folders?path=...` | Move the folder's active files to trash. The drive root cannot be deleted (`400`). |

These emit the `folders.*` events, plus `files.moved` when a rename or move changed file paths. See [WebSocket events](websocket-events.md).

## Search

Keyword search is the `search` parameter of `GET /api/drives/{drive}/files`. Semantic search belongs to the intelligence addon. Saved searches are Smart Collections, shared by everyone who can open the drive:

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/drives/{drive}/smart-folders` | The drive's Smart Collections, newest first, each with `on_home`. |
| `POST` | `/api/drives/{drive}/smart-folders` | Body `{ name, query, file_type?, sort_by?, sort_order? }`. `201`; `409` `Name already in use` when the name is in use in the drive by a collection or Smart Collection, ignoring case. |
| `PATCH` | `/api/drives/{drive}/smart-folders/{id}` | Update any of those fields. `409` `Name already in use` as on `POST` when the request gives a name that differs and is in use. |
| `DELETE` | `/api/drives/{drive}/smart-folders/{id}` | `204`. |

## Smart collection members

Served by the frontend, not the backend. This is the one endpoint outside `/api`, so the `/api/*` rewrite never takes it.

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/app-api/smart-collection-members?drive=&id=&offset=&limit=&ids=&tz=` | A Smart Collection's members, evaluated when read exactly as its search page lists them: the drive listing merged with the intelligence addon's meaning search, in relevance order. `200` with `{ id, name, query, file_type, complete, total, files }`; `total` is the whole member count, `offset` (default `0`) and `limit` (default every member) slice `files`, and `ids=1` answers `ids` in place of `files`. `complete: false` means meaning search or the addon status could not be read; the members are then the listing alone. `tz` names an IANA zone (such as `Asia/Tokyo`) in which the query's absolute `modified:` dates are read, the browser's zone on the page; an unknown zone is `400`. Without `tz`, a query holding an absolute `modified:` date is `400` with the detail `tz is required for an absolute modified: date`, because the server's zone is not the viewer's; a query with only relative `modified:` amounts, or none, is answered as before. Every request it sends carries the caller's `Cookie` and `Authorization` to the backend's public `/api`, so the backend's drive access decides; it never calls the Internal API. `400` when `drive` or `id` is missing or `offset` / `limit` is not a non-negative integer; a Smart Collection lookup that fails answers with the backend's own status and body; `404` for an id that is not in the drive or for a listing page answering `404`; `502` for another listing failure or an unreachable backend; `500` for any other failure. |

## Trash and missing

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/drives/{drive}/trash?sort=&order=&page=&limit=` | Trashed files, paginated. `sort` is `deleted_at` (default), `created_at`, `title` or `file_size`. |
| `POST` | `/api/drives/{drive}/trash/empty` | Delete the drive's trash permanently. `{ "purged": n }`. Own sidecars of the purged videos go with them after the commit, unless another row with the same stem shares them. |
| `GET` | `/api/drives/{drive}/missing?sort=&order=&page=&limit=` | Missing files, paginated. `sort` is `missing_since` (default), `created_at`, `title` or `file_size`. |
| `POST` | `/api/drives/{drive}/missing/purge-all` | Delete every Missing record in the drive. `{ "purged": n }`. |

## Collections

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/drives/{drive}/collections` | Most recently updated first. |
| `POST` | `/api/drives/{drive}/collections` | Body `{ name, description? }`. `201`; `409` `Name already in use` when the name is in use in the drive by a collection or Smart Collection, ignoring case. |
| `GET` | `/api/drives/{drive}/collections/{id}` | The collection with its items and `on_home`. |
| `PUT` | `/api/drives/{drive}/collections/{id}` | Body `{ name?, description? }`. `409` `Name already in use` as on `POST` when the request gives a name that differs and is in use. |
| `DELETE` | `/api/drives/{drive}/collections/{id}` | `204`. |
| `POST` | `/api/drives/{drive}/collections/{id}/items` | Body `{ "file_ids": [...] }`, 1 to 100. Ids already in the collection are skipped. A Missing or trashed file is `404`, a file from another drive `400`. Returns the collection with its items. |
| `POST` | `/api/drives/{drive}/collections/{id}/items/remove` | Body `{ "file_ids": [...] }`. Removes those files' items from the collection in one transaction and returns the collection with its items and `on_home`. Ids not in the collection are ignored, and Missing and trashed files are removed like any other. An empty list or a malformed id is `422`; there is no upper count. |
| `DELETE` | `/api/drives/{drive}/collections/{id}/items/{item_id}` | `204`. |
| `PUT` | `/api/drives/{drive}/collections/{id}/items/reorder` | Body `{ "item_ids": [...] }`, exactly the current items in the new order (`409` otherwise). |

## Upload

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/drives/{drive}/upload/init` | Body `{ filename, file_size, folder_path, relative_path, chunk_size, require_folder, inbox_source }`; `chunk_size` defaults to 5 MiB and `require_folder` defaults to `false`. `inbox_source` is optional and accepts `"upload"` or `"share"`; any other value is `422`. Returns `{ upload_id, chunk_size, total_chunks }`. A subtitle over 5 MB is `413 subtitle_too_large`, a taken subtitle name `409 subtitle_name_taken`, and a video or `.loft` whose arrival would hand an owned sidecar to another stem `409 subtitle_owner_change`. |
| `POST` | `/api/drives/{drive}/upload/{upload_id}/chunk` | `multipart/form-data` with `chunk_index` and `chunk`. Returns the received and total chunk counts. |
| `POST` | `/api/drives/{drive}/upload/{upload_id}/complete` | Finish and return the file. An upload to the path of a Missing file revives that record. An upload whose init carried `inbox_source` records an open inbox row in the same commit. A path still held by a trashed file is refused with 409 at init. A subtitle (`.srt`, `.vtt` and the other subtitle extensions) is a sidecar file and gets no record: the answer is `{ "status": "sidecar", "drive", "file_path" }`, and a record already at that path is removed (announced with `files.purged`). A subtitle that is not UTF-8 is `400 subtitle_not_utf8` and no file is written. A subtitle that creates a folder holding only subtitles makes that folder appear in its parent's listing without a scan. |
| `DELETE` | `/api/drives/{drive}/upload/{upload_id}` | Cancel. |

An upload session belongs to the drive it was opened on; using it under another drive is `404`.

`require_folder: true` makes `init` check that `folder_path` is an existing directory of the drive. If it is not, `init` answers `404` with `{"detail": "destination_folder_not_found"}` and creates no directory, temp directory or session; otherwise it creates the dropped folder's subfolders as usual. The session remembers the request, and `complete` repeats the check before writing: if the folder has gone by then, `complete` answers the same `404`, deletes the session and its chunks, and writes nothing. Without `require_folder`, both requests behave as before and a missing folder is created.

### Inbox

A drive's inbox lists files that arrived on purpose (an upload with `inbox_source`, or a create with `arrival`) and have not been dealt with. The files stay where they landed. Every endpoint below calls `check_drive_access`, so a locked or unknown drive is `404`.

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/drives/{drive}/inbox?before=&limit=` | `{ "items": [{ "file": FileResponse, "arrived_at", "source", "source_i18n_key" }], "next", "open_count" }`. Open rows of active files only, ordered `arrived_at` descending then `file_id` descending. `limit` is 1 to 100 (default 100); anything else is `422`. `before` is the base64url cursor from a previous `next`; one that does not decode to a timestamp and a file id is `422`. `next` is the last item's cursor when more rows follow, else `null`. |
| `GET` | `/api/drives/{drive}/inbox/count` | `{ "open": <int> }`, under the same filter. |
| `POST` | `/api/drives/{drive}/inbox/done` | Body is exactly one of `{ "file_ids": [...] }` (1 to 1000 well-formed ids) or `{ "all": true, "up_to": "<timestamp>" }`. Closes the open rows of active files in this drive that are named, or whose `arrived_at` is at or before `up_to`. Other drives, unknown ids, done rows and inactive files are skipped. Answers `{ "done", "done_at" }`; `done_at` is the same timestamp written to every closed row. |
| `POST` | `/api/drives/{drive}/inbox/undo` | Body `{ "done_at": "<timestamp>" }`. Clears `done_at` on this drive's rows carrying that exact timestamp whose file is still active; `arrived_at` and `source` are unchanged. Answers `{ "reopened" }`. |
| `GET` | `/api/drives/{drive}/inbox/{file_id}/neighbors` | `{ "prev_id", "next_id", "position", "total" }` over the same list and order as the list endpoint. A row no longer open is placed by its `arrived_at` and id among the open rows, with `position` null. A file with no row in that drive answers all four `null`. |

Timestamps on the wire are ISO 8601 UTC with microseconds (`YYYY-MM-DDTHH:MM:SS.ffffffZ`). A move within the drive, a trash, a tag-set change, or a Markdown content write that changes the frontmatter tag set closes the row; a move to another drive deletes it. Done rows are deleted 30 days after `done_at`.

### Processing status

`POST /api/files/processing` takes `{ "file_ids": [...] }`, 1 to 100 ids, and answers `{ "files": { "<file_id>": { "stages": [...], "ready": bool } } }` for the ids the caller can access. An empty list or more than 100 ids is `422`. Ids that are unknown, trashed, missing or in a drive the caller cannot open are absent.

Each stage is `{ "addon", "key", "i18n_key", "state", "required" }`, with `state` one of `pending`, `running`, `done` or `failed`. The list starts with `{ "addon": null, "key": "saved", "i18n_key": "upload.stageSaved", "state": "done", "required": true }`, then the stages of each external addon that declares [`processing_status`](../ADDON-DEVELOPMENT.md#processing_status) and has its `index` feature on for the file's drive, in addon-name order. An addon that fails, takes longer than 3 seconds, answers a malformed body or leaves a file out contributes `{ "addon": "<name>", "key": "unavailable", "i18n_key": "upload.stageUnavailable", "state": "pending", "required": true }` for that file.

`ready` is true exactly when every required stage is `done`. A file with no addon declaring `processing_status` answers with the `saved` stage only and `ready: true`. The core writes nothing.

## Viewer identity and watch progress

There is no profile or account API. The nickname in the `lit_viewer` cookie or `X-Lit-Viewer` header is hashed into a `viewer_id`, and watch history and comment ownership are keyed by it. Requests without a nickname are accepted: progress writes do nothing and return `204`, and history reads come back empty.

Per-viewer endpoints: `POST` / `GET` / `DELETE /api/files/{id}/progress`, `POST /api/files/{id}/progress/dismiss`, `POST` / `GET /api/files/{id}/highlights`, `DELETE /api/files/{id}/highlights/{hid}`, `POST /api/files/{id}/played-ranges`, `GET /api/files/{id}/played-segments` and `GET /api/drives/{drive}/watch-history`.

## Admin

`/api/admin/dashboard` and `/api/admin/markdown-images/...` require an admin caller (`403` otherwise; see `is_admin` under [Auth](#auth)). Under `/api/admin/config`:

- `setup-status` and `setup-token/verify` need no auth.
- The `GET` routes require an admin caller.
- The writes and `complete-setup` require an admin caller once `data/setup_completed` exists, and the setup token in `X-Litloft-Setup-Token` until then.

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/admin/dashboard` | `{ drives, system }`. Each drive: `name`, `file_count`, `file_types`, `last_scanned_at`, `is_scanning`. `system`: `filesystems` (one row per mounted filesystem, with `mount_label`, `total_bytes`, `used_bytes`, `free_bytes` and the `drives` on it), `db_size_bytes`, `thumbnail_cache_bytes`, `converted_cache_bytes`, `upload_temp_bytes`, `total_files`, `trash_count`, `missing_count`, `uptime_seconds`. |
| `GET` | `/api/admin/config/setup-status` | `{ completed, drives }`. `drives` (`name`, `path`, `access_group`) is filled only while setup is incomplete. |
| `POST` | `/api/admin/config/setup-token/verify` | Body `{ token }` → `{ ok: true }`, or `403 setup_token_invalid`. `404` once setup is complete. |
| `POST` | `/api/admin/config/complete-setup` | Create `data/setup_completed`. `409 already_completed` if it exists. |
| `GET` | `/api/admin/config/drives` | `drives.json` as stored, including addon policy. |
| `PUT` | `/api/admin/config/drives` | Replace `drives.json`. Each entry needs a unique `name` and an absolute `path` that exists in the container. Returns `{ ok, count }`. |
| `GET` | `/api/admin/config/passwords` | `[{ password: "***", groups }]`. Real passwords are never returned. |
| `PUT` | `/api/admin/config/passwords` | Replace `passwords.json`. `***` is rejected as a value. Passwords must be unique. Each `groups` entry must be a drive's `access_group` or `__admin__`, which grants `/admin` without unlocking a drive. Once setup is complete, writing an entry with `__admin__` needs a caller holding `__admin__` (`403 admin_grant_forbidden`). Returns `{ ok, count }`. |
| `POST` | `/api/admin/config/passwords/append` | Add one `{ password, groups }` entry, validated and gated the same way. Returns `{ ok, count }`. |
| `DELETE` | `/api/admin/config/passwords/{index}` | Remove the entry at that 0-based index (`404` when out of range). |
| `GET` | `/api/admin/config/addon-policy` | `{ "<drive>": { "<addon>": bool \| { feature: bool } } }`. Drives without an `addons` field appear with `{}`. |
| `PUT` | `/api/admin/config/addon-policy` | Same shape. Each listed drive's `addons` is replaced; other drives and fields are kept. Unknown drives and addons are `422`. |
| `GET` | `/api/admin/config/restart-status` | `{ pending, files }`. `pending` is true after any successful write to `drives.json` or `passwords.json` through these routes, until the backend restarts. |

Validation errors from these routes are `422` with `{ "detail": { "code", "message", "field"? } }`.

### Markdown image import

Copies the remote images a folder's Markdown files reference into the drive and points the files at the local copies. Create an analysis first, then start an import from it.

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/admin/markdown-images/analyses` | Body `{ drive, folder_path, recursive }`. Returns `analysis_id`, `expires_at` (30 minutes later), `counts`, `host_counts` and `samples`. |
| `POST` | `/api/admin/markdown-images/imports` | Body `{ analysis_id, allowed_hosts }`; only images on those hosts are fetched. `202`. `404 analysis_not_found` for an expired or unknown id, `409 maintenance_busy` while another job runs. |
| `GET` | `/api/admin/markdown-images/imports/current` | `{ "job": ... }`, or `{ "job": null }`. |
| `GET` | `/api/admin/markdown-images/imports/{job_id}` | The job (`404 job_not_found`). |
| `POST` | `/api/admin/markdown-images/imports/{job_id}/cancel` | Request cancellation; returns the job. |

## Addons

Addon endpoints live under `/api/addons/<name>/`. An in-process addon (cloud-sync, media_import) serves them from its own router. An external-service addon (intelligence, knowledge) is reached through the core's proxy, which:

- reads the drive from the `X-Lit-Drive` header (percent-encoded). A `scope=drive` route without it is `400`; a drive the caller cannot access is `403`. A route marked `drive_optional` is gated another way.
- runs the route's pre-checks (file access, per-drive addon policy, admin). A route whose addon feature is off for the drive is `404`.
- removes items from inaccessible drives from the response.
- returns `404` for an unknown addon or route, `503` when the addon's target is not configured, `502` when the addon does not answer.

Examples:

- `GET /api/addons/intelligence/search?q=...`
- `GET /api/addons/intelligence/files/{id}/find?q=...`
- `POST /api/addons/intelligence/ask`
- `POST /api/addons/intelligence/refine/files/{id}`
- `POST /api/addons/knowledge/clips`
- `GET /api/addons/cloud-sync/status`
- `GET /api/addons/cloud-sync/config`, `PUT /api/addons/cloud-sync/config`
- `POST /api/addons/media_import/link`

In `GET /api/addons/intelligence/files/{id}/find` and `GET /api/addons/intelligence/search/exact`, a video's on-screen text line that stays on screen is listed once, in the segment where it appears: a line that was in an earlier segment ending at most 60 seconds before is not listed again, and a line gone for longer is.

A `picture_text` row of `GET /api/addons/intelligence/files/{id}/find` carries `boxes` when the picture's OCR lines are usable: a list of quads, each eight numbers as fractions of the picture, in row-major corner order. Rows of other kinds never carry it.

Each addon's page under [`docs/addons/`](../addons/) documents its endpoints.

### Ask about one file

The **Ask** tab on a file page asks about that file through the [intelligence addon](../addons/intelligence.md#ask-rag).

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/addons/intelligence/files/{id}/ask` | `{ "available": true }` when the file has at least one indexed chunk in the request drive, or when it is a picture or a video with no indexed text and some profile has a `vision_model` and has not been recorded as unable to read images (a `.loft` counts only when it is a frame source: a YouTube one, or another site's video once it has been classified and not given up); `false` otherwise. |
| `POST` | `/api/addons/intelligence/files/{id}/ask` | Body `{ question, profile?, position_seconds?, history? }`. `position_seconds` is the player's position in seconds, from 0 to 1,000,000 (`422` otherwise); it is sent while a video or audio file plays, ignored for other kinds, and for a video it adds the frame at that position when it is above 0. `history` is the earlier turns of the conversation, oldest first, at most 10, each `{ question, answer }` with a question of 1 to 1,000 characters and an answer of 0 to 20,000; a body that breaks these limits, or a turn with an unknown key, answers `422`. The turns and the passages share `rag.file_question_max_chars`, the turns at most half of it, so a follow-up can be answered from part of the file (`partial`). Streams `answer_chunk`, `citations`, `meta`, `done`. `meta` carries `image`: `attached` when an image was sent, `unavailable` when one was attempted and could not be sent, `none` when none applies. A picture with no indexed text answers `409 picture_needs_vision` when the profile the question resolves to cannot read images, and ends with `done` carrying `error: "image_unusable"` when its image could not be used. A video with no indexed text is answered from up to 8 frames of at most 1280 px on the long edge — representative scenes, evenly spaced times filling the budget, and the frame at `position_seconds` when it is above 0 — and answers `409 video_needs_vision` when the profile the question resolves to cannot read images. Its `citations` carry `position.seconds`, and the stream may carry SSE comment lines (`: keepalive`) between its events, which clients ignore. It ends with `done` carrying `error: "frames_unusable"` when no frame could be read (no model call), or `error: "frames_rejected"` when the provider refused the frames. A frame-source `.loft` or other video with indexed text, when the profile can read images, gets the same frames with its passages: frames are numbered after the passages, and a cited frame carries its time as `position.seconds`. When no frame can be read or the provider refuses them, it is answered from the passages alone with `image: "unavailable"`, never with those errors. A video question that sent frames also offers the model a `get_frames` tool (up to 4 frames per call, numbered after the first frames and cited the same way) and, when `partial` is true, a `get_transcript` tool (the text of a time range not yet sent, up to 3,000 characters per call, numbered and cited like passages), up to 3 calls of the two together; a reply that may call it is streamed only once complete, and the question ends by 300 seconds. A PDF, or an EPUB with `partial` true, whose profile can read images is offered `get_page_images` (PDF; up to 4 pages per call, numbered after the passages and cited with `position.page`) and, when `partial` is true, `get_text` (the text from a page, section or passage onward, up to 3,000 characters per call, numbered and cited like passages), up to 3 calls of the two together; its replies are streamed only once complete, and `meta.image` is `attached` when a page image was sent and `unavailable` when one was asked for and could not be used. |

## Internal API

For addons, on the Docker network only: the frontend server answers `/api/internal/*` with `404`.

In the Auth column, none means no secret. With secret, `X-Internal-Secret` must equal `CORE_INTERNAL_SECRET` when that variable is set, and is not checked when it is unset. Strict uses the same header, but an unset `CORE_INTERNAL_SECRET` is `503`. A wrong secret is `403`.

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/internal/accessible-drives` | none | `{ drives: [...] }`: drive names the forwarded credential (cookie or Bearer) can access. With no credential, public drives only. |
| `GET` | `/api/internal/drive-policy?drive=&addon=` | none | `{ default, features }` for one addon on one drive. Both parameters required; `404` for an unknown drive. |
| `GET` | `/api/internal/files/{id}` | none | `{ id, drive, filename, file_type, folder_path, thumbnail_path, updated_at }` of an active file. |
| `GET` | `/api/internal/files/{id}/content` | secret | The file's text. `text/markdown` and `text/plain` only (`415`), UTF-8 only (`415`), capped at `CORE_INTERNAL_CONTENT_MAX_BYTES` (default 10 MB, `413`). |
| `POST` | `/api/internal/files/{id}/tags` | secret | Body `{ tags }`. Replaces `File.tags` (`204`). |
| `PUT` | `/api/internal/files/{id}/chapters` | strict | Body `{ chapters: [{ start_time, end_time, title }] }`. Replaces the chapter set (`204`); core assigns the ordering and sets `source=curated`. `422` when no entry is valid. |
| `PUT` | `/api/internal/files/{id}/trust-tier` | strict | Body `{ tier }`. Sets the tier at ingest (`204`) without stamping `trust_reviewed_at`. `409` when a viewer has already ruled on the file. |
| `GET` | `/api/internal/viewer-history?viewer_id=&drive=&kind=&after=&before=` | secret | `{ file_ids }`: files in `drive` the viewer has (`kind=viewed`, default) or has not (`kind=not_viewed`) opened, optionally within an ISO-8601 `after` / `before` window. `viewer_id` is 16 hex characters. `404` for an unknown drive. |
| `POST` | `/api/internal/filter-file-ids` | none | Body `{ file_ids, trust_tier? }` → `{ accessible, trust_filtered }`: the active ids on drives the forwarded credential can access, optionally only those of that tier. `trust_filtered` says whether the tier filter was applied. |
| `POST` | `/api/internal/files/bulk-state` | none | Body `{ file_ids }` → `{ statuses: [{ id, drive, state }], not_found }`. `state` is `active`, `missing` or `trash`. |
| `POST` | `/api/internal/files/bulk` | none | Body `{ file_ids }` → `{ files, not_found }`. Full file responses for active ids, with `subtitles` empty; each item's `thumbnail_url` may carry `?v=`. Trashed and Missing ids are in `not_found`. |
| `POST` | `/api/internal/file_relations` | secret | Body `{ file_id_a, file_id_b, kind, viewer_id? }`. `201` with the relation. Both files must be in the same drive (`400`); `409` if it exists. |
| `GET` | `/api/internal/file_relations?file_id=&drive=&kind=&limit=` | none | Relations touching `file_id` in either direction, or all relations in `drive`. One of the two is required (`400`). `limit` defaults to 5000, max 20000. |
| `DELETE` | `/api/internal/file_relations/{id}` | secret | `204`. |
| `POST` | `/api/internal/restart-pending` | secret | Body `{ source, reason? }`. Sets the restart-pending flag the admin banner reads (`204`). |
| `POST` | `/api/internal/addon-events` | secret | Body `{ event, data, drive? }`. Broadcasts the event to browsers (`204`). See [WebSocket events](websocket-events.md#addon-events). |

The rules a new endpoint must pass are in [Internal API policy](../developer-guide/addon-dev.md#internal-api-policy).

## WebSocket

`/api/ws`. See [WebSocket events](websocket-events.md).

## Subtitle refusals

A rename, move, batch rename, copy, upload, add, replace or delete that a
subtitle blocks answers with an object detail:

```json
{"detail": {"code": "subtitle_name_taken", "names": ["a/movie.ja.srt"]}}
```

`names` holds the drive-relative paths the refusal is about and is empty when no
file is involved. A batch move or copy instead puts a per-file subtitle refusal
in its `errors[]` as `{ "id", "error": "<code>", "names": [...] }`. The codes are
`subtitle_name_taken`, `subtitle_owner_change`, `subtitle_conflict`,
`subtitle_language_taken`, `subtitle_language`, `subtitle_extension`,
`subtitle_extension_reserved`, `subtitle_too_large` and `subtitle_not_utf8`.
The older `destination_folder_not_found` detail stays a plain string.
