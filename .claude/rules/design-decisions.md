# Design rules

Invariant rules to follow whenever you edit code. Read these as a "this is how we will keep doing it" declaration, not as a record of past circumstances. General naming conventions and patterns live in `backend-conventions.md` / `frontend-conventions.md`.

## Access control

- When a protected drive is locked, exclude it from API responses entirely. Return 404 (not 403) so its existence stays hidden.
- The root drive picker may link to `/unlock` as a generic access action. Do not list locked drive names, counts, thumbnails, or group names before unlock.
- **Unlock, Lock and the end of `/setup` end in a full page load**, not `router.push`. The sidebar, Cmd+K destinations, addon catalogue and the WebSocket's drive filter (fixed when it connects) are all read under the cookie of the moment, and nothing re-reads them on a client-side navigation.
- When `passwords.json` is absent **or empty `[]`**, every drive is public (graceful degradation — `auth.load_passwords()` treats absent and `[]` identically). Do not raise errors.
- `configure.py` generates `passwords.json` as an empty `[]` when it is absent (single-file bind-mount footgun guard, symmetric with `drives.json`), never overwrites an existing one (its contents are the GUI's), and writes an **unconditional read-write** mount `./passwords.json:/app/passwords.json` into the backend volumes of `docker-compose.override.yml`. **`:ro` is forbidden** — the GUI (`/setup`, `/admin/settings` PasswordsSection) writes this file in place and `:ro` causes EBUSY / write rejection. Do not edit `docker-compose.yml`.

## Drives

- **A drive is a security boundary.** Do not build cross-drive features such as cross-drive search, favorites, or tag aggregation.
- **A subtitle sidecar belongs to the longest stem among the folder's subtitle-serving rows.** `movie.ja.srt` belongs to `movie.ja.mp4` and not to `movie.mp4`; rows with the same stem (`movie.mp4`, `movie.mkv`) share `movie.srt`. A sidecar is listed, served, carried, copied and purged only by its owners, and a rename, move, copy or upload that would hand one to a different stem is refused.
- **Drive-partitioned tables are uniquely keyed per-drive, never globally.** `File` (`UniqueConstraint("drive", "file_path")`), `Tag`, `EmptyFolder`, `PinnedFolder`, `Collection` all use a composite `UniqueConstraint("drive", ...)`. `file_path` is stored drive-relative with no drive prefix, so two drives legitimately each hold e.g. a root `README.md`. Any query/upsert on these tables must be drive-scoped (`File.drive == drive AND ...`); never query `File.file_path` alone (the global single-column UNIQUE was a `videos`-era design bug, fixed 2026-05-17).
- Special views like favorites are expressed via the `?view=<name>` query (to avoid clashing with folder names).
- Drive configuration lives in `drives.json` (outside the DB). Changes take effect on container restart.

## File state (Active / Missing / Trash)

The three states are encoded in two columns, `deleted_at` and `missing_since`, which are mutually exclusive:

| State | `deleted_at` | `missing_since` | Auto-purge |
|---|---|---|---|
| Active | NULL | NULL | - |
| Missing | NULL | SET | none |
| Trash | SET | NULL | 30 days |

- File-listing queries must always go through `app.models.active_file_filter()`. Do not write `deleted_at.is_(None)` directly.
- `restore_file()` clears both `deleted_at` and `missing_since` (a safety net for out-of-band edits and future bugs).
- The scanner skips soft-deleted files (does not flip them to missing).

## Handling missing files

Treat the DB not as an FS cache, but as an independent source of truth that holds data which cannot be regenerated from the filesystem (watch history, comments, tags, transcripts, embeddings).

- An active file that is no longer present on the FS is not deleted; set `missing_since = now` and emit `files.missing`.
- When the same path reappears, set `missing_since = NULL` and emit `files.recovered`.
- If `drive_path.exists() == False`, the scanner returns early (so a mount failure does not flip every file to missing).
- An upload to the same path revives the missing record (do not INSERT a new row; this avoids the UNIQUE constraint).
- For missing files: stream returns 410 Gone, GET and mutating endpoints return 404, only thumbnails can still be served.
- Keep thumbnails for missing files (they are reused on recovery).
- Missing files are not auto-purged. They are kept indefinitely until the user explicitly deletes them.
- `purge_all_missing` commits in chunks of 200, then emits a single `files.purged` carrying every purged id after the loop. One event per run, not per batch — and nothing at all if it raises partway, including for the chunks already committed.
- The startup trash auto-purge emits one event per run too, but its transaction shape is **not** the same: it commits and rolls back each row on its own, so one file it cannot delete is skipped and retried on the next run instead of failing the run or riding out on another row's commit. Its `_PURGE_BATCH_SIZE` is a query page size, not a transaction size.

## Trash

- Moving to trash does not touch the FS. Physical deletion happens only on purge.
- Purging a trashed video deletes its own sidecar subtitles after the row's deletion commits, except a sidecar another row of the folder with the same stem also owns.
- Auto-purge runs at startup and every 24 h, removing items older than 30 days.

## Playlists

- Reject adding missing/trash files (apply `active_file_filter()`).
- Missing/trash files already in a playlist remain in the response; the frontend adjusts the rendering based on state.

## Tag editing

The canonical store depends on the file extension:

- **`.md`**: `frontmatter.tags` is canonical. `File.tags` is a projection cache.
- **non-`.md`**: `File.tags` is canonical.

Rules:

- The frontend must always save through `saveFileTags(file, tags)`. The mime_type / extension branching lives inside that function; the UI layer must not decide.
- For `.md`, rewrite the frontmatter via `PUT /api/files/{id}/content`; the core syncs `File.tags` as a projection inside the same handler.
- The content write and the tag projection commit separately. If the projection fails, the content write must still be durable.
- Content PUTs from chip editing are coalesced with a 500 ms debounce (2 s is too long; under 100 ms is wasteful).
- Auto_tags Approve also goes through `saveFileTags`. Retry on `ConflictError` exactly once.
- The frontmatter parser exists as three independent implementations — `backend/app/services/frontmatter.py`, `addons/knowledge/app/services/frontmatter.py` and the browser reader in `frontend/src/lib/frontmatter.ts` — because they live in different containers and cannot share code. Core and the browser reader are kept in step by the shared fixture table `backend/tests/fixtures/tag_edit_cases.json`, which both test suites read; drift between core's and knowledge's is caught in PR review.
- `POST /api/internal/files/{id}/tags` (gated by `CORE_INTERNAL_SECRET`) is exclusively for the knowledge scanner. The frontend must not call it.

## File relations

- `file_relations` (static relations with a `kind`, queryable via bidirectional OR) is a core table. It is premised on the core UI displaying and configuring it (`.claude/rules/internal-api-policy.md` R1/R4).
- The set of valid `kind` values is enforced at the application layer, not by a DB constraint (so addons can extend it).
- Both ends of a relation must be in the same drive. Violations return 400.
- The FK to `files.id` is `ON DELETE CASCADE`.
- The "active summary" pointer (`file_active_summaries`) lives **inside the knowledge addon**. It does not live in core (spec `2026-04-30-file-active-summary-to-knowledge`; would violate Internal API policy R1/R3).

## Watch history and profiles

- Keep the JWT (drive access control, cookie `access_token`) and the viewer-identity cookie (`lit_viewer`, or the `X-Lit-Viewer` header for non-browser clients) orthogonal. Do not mix them.
- The nickname is hashed with SHA-256 → viewer_id. There is no account management.
- When no profile is set, fall back to localStorage and do not persist server-side (return 204).
- Do not build a profile-listing API (privacy).
- `WatchHistory` covers both "view history" (file-detail page open) and "playback progress" (player position/duration):
  - On opening the file-detail page, POST an empty body to `/api/files/{file_id}/progress` to update `last_played_at`. This applies regardless of media type (text / markdown / image / PDF included).
  - For media files, after the player starts, re-POST with position/duration to update playback markers.
  - Both paths always refresh `last_played_at`. A view-only POST never overwrites the playback markers of media.
  - View-only records with `playback_position=0` / `duration=0` are filtered out naturally by the continue-watching gate (the 90% completion gate in `drives.py`).
- **Reaching the end of a media file records the final position; it never deletes the record.** Players write `position = currentTime`, `duration = duration` on `ended`, and the 90% gate keeps the row out of continue-watching. Deleting the row is reserved for an explicit user action ("remove from history"). Do not call `deleteWatchProgress` / `clearProgress` from a playback-completion path — that erases the distinction between "watched to the end" and "never opened".
  - When the duration is not a finite positive number (live streams, media that never probed its length), write nothing and let the last periodic save stand. Never fabricate a completed state.
  - Providers that cannot observe completion (plain iframe embeds) simply omit `LoftEmbedProps.onEnded`; absence means "unknown", not "unfinished".
  - This table is the single source of truth for syncing watch history across clients; `personal_history` (intelligence Ask) reads it as canonical.

## WebSocket

- The backend is not externally exposed. WS is also proxied through the Next.js Custom Server.
- Connections are accepted even when unauthenticated (so a fully public mode works); only protected-drive notifications are filtered.
- WS broadcasts from the scanner are bridged with `run_in_executor` → `call_soon_threadsafe`.
- The sidebar's drive-scoped lists (tags, pins, collections, the Missing Files count) follow the watched browser events; a write that changes one of them must make the core send one of them.

## Addons: scope and policy

Capability scope and per-drive policy are split into two layers:

- **Capability scope**: `"drive" | "global" | "both"` declared in `ADDON_META` / `manifest.json`. An undeclared scope is a load error and the addon is skipped (do not infer it).
- **Policy**: `drives.json.addons.<name>` (a bool, or `{feature: bool}`). The core treats it as a generic dictionary; it does not interpret addon names or feature names.
- Unspecified keys are enabled by graceful degradation.

Rules:

- Defense for policy-off data is two layers: pre_check in the host proxy (returns 404) plus `is_feature_enabled` in the addon worker (turns into a no-op).
- Filtering of event-hooks is fail-open (forward on lookup failure; the addon-side WHERE provides the second layer).
- When an addon starts up, run `purge_drive` on existing data for policy-off drives. If the policy lookup fails, skip the purge to avoid accidental deletion.
- Reflecting `drives.json` requires a process restart. The `policy_client` on the intelligence side caches with TTL 30 s + fail-open.

## Addons: drive-scope context propagation

- The URL is `/drive/{drive}/addons/{name}`, but the API is `/api/addons/{name}/...`.
- The frontend attaches the `X-Lit-Drive` header.
- The core's addon_proxy makes it required when scope=drive, validates against `accessible_drives`, and forwards upstream.
- The addon side just reads the header. It does not validate.
- `drive_optional` is restricted to inherently global paths (`<img>`, admin queue, etc.). Authorization for those paths is enforced through a separate route.

## Addons: implementation discipline

- **No core-to-addon dependencies.** Do not add addon-specific code to the core.
- Addon-to-core is fine (an addon may use `app.config`, `app.database`, `app.models`, `app.services.ws`, etc.).
- Addons must not hard-code caller authentication to cookies. Independent-service addons accept caller credentials through a frozen `CallerCredential` value that preserves either the inbound `Cookie` header or `Authorization: Bearer` token, then forwards the same shape when calling core public APIs. The duplicated `app/credentials.py` implementations in addons are intentionally kept in sync by PR review, like the duplicated `frontmatter.py` parsers.
- The UI is injected through slots (`search-modes`, `file-detail-sections`, `dashboard-widgets`, `folder-actions`, etc.). When no addon is installed, the slot is hidden (no holes in the UI).
- An addon's UI lives under `addons/{name}/frontend/`. If `Page.tsx` exists, the `/addons/{name}` route is auto-generated (do not write a manual wrapper).
- **An in-process addon is enabled by being checked out, and that is the only durable switch.** `backend/addons/` is what `_load_addons` walks (`pkgutil.iter_modules`), and it is generated: `setup-addons.sh` links every addon under `addons/` into it, and `backend/Dockerfile` deletes any link and copies each addon's `backend/` in as a real directory. So removing the symlink disables the addon only until the next `setup-addons.sh` run recreates it, and in a built image there is no symlink to remove at all. Not checking out the submodule is what actually turns one off, in both layouts. (This previously read "enable/disable is controlled by adding/removing a symlink". Measured against `57f65ecf`, before the link tree existed: the pre-existing script recreated a removed backend link on its very next run, so the sentence was already describing something that did not hold.) Do not modify core code to disable an addon.
- **`drives.json.addons.<name>` is not that switch either, and what it closes depends on which surface you mean.** It is not an unload: nothing is unmounted, and `main.py`'s `enabled_names` only filters which addons and slots a *drive* reports, so the UI hides them. But the two surfaces then differ, and the difference is measured, not assumed:
  - **An in-process addon's own routes keep answering.** `_load_addons` calls `app.include_router` unconditionally at import time; the policy is applied later and only to the listing.
  - **A proxied route closes with 404**, which is the two-layer defence stated above. Both paths end in `_require_addon_feature`, which raises 404 rather than 403 so a disabled route is not revealed, and a manifest reaches it two ways on purpose: a `pre_check` of `{type: addon_feature}`, and an `addon_feature` key on the route itself for file-scoped routes, which must compose the feature gate with the core file-access check and cannot use `pre_check`'s single discriminator (`addon_proxy.py:568-577`).

  So "policy-off means the data is unreachable" holds for the proxied surface and not for an in-process router. Use this to scope a feature to some drives; to stop an addon loading at all, do not check it out.
- Independent-service addons are added via `docker-compose.override.yml`. Do not modify the core's `docker-compose.yml`. The core DB is mounted read-only (`:ro`).
- **Mount the core's data as a directory (`./data:/data:ro`), never the DB file on its own.** SQLite runs the core DB in WAL mode, so a reader needs `data.db-wal` / `data.db-shm` beside `data.db`, and SQLite deletes both on clean shutdown. A per-file bind mount of a path that does not exist makes Docker create a **directory** there, after which the backend cannot open its own database (`unable to open database file`) and the whole stack fails to start. The addon is told where the DB is with `HOMEVAULT_DB_PATH=/data/data.db` rather than renaming it in the mount.
- **That directory mount must be paired with `- /dev/null:/data/.jwt_secret:ro`.** `data/.jwt_secret` is the core's token signing key and lives beside the DB; an addon that can read it can mint a token for any drive group (or `__admin__`) and call core write APIs, defeating the read-only drive mounts. `/dev/null` is the mask because it always exists on the host and so cannot itself become a Docker-created directory.
- **The mask makes `depends_on: backend: condition: service_healthy` load-bearing for startup.** A bind mount needs an existing target, and on a first run `data/.jwt_secret` appears only when the backend boots (`init_jwt_secret()` in the startup lifespan, before `/health` answers). Without the gate, container creation fails outright with `openat .jwt_secret: read-only file system`. Any service taking the data mount keeps the healthy gate.
- The residual exposure — other addons' DBs under `data/addons/`, plus `data/uploads` — is an accepted trade under the personal-tool premise where every addon is first-party. Scoping it tighter means giving the DB its own subdirectory, which breaks every existing `docker-compose.override.yml` on upgrade. A third-party addon gets the Internal API, not this mount.
- All three invariants are enforced in `tests/test_configure.py`, against `configure.py`, `docker-compose.override.yml.example`, and every published recipe under `docs/`.

## Internal API

- `routers/internal.py` is for the Docker-internal network only.
- Normal state/meta endpoints do not require a secret.
- `GET /api/internal/files/{id}/content` is the exception: a layered defense of text-mime allowlist (`_CONTENT_READ_ALLOWED_MIMES`) + `CORE_INTERNAL_CONTENT_MAX_BYTES` (default 10 MB) + `CORE_INTERNAL_SECRET`, because file bodies carry orders of magnitude more information than metadata. The secret here is the **optional** gate (`verify_internal_secret`): it is a no-op when the variable is unset, for dev parity. Only `verify_internal_write_secret` fails closed, and `PUT /files/{id}/chapters` is its sole user. See `internal-api-policy.md`.

## LLM features (intelligence addon)

- Configuration is the `llm` section in `search-config.yml` (or its GUI override), with named `profiles` and a `routing` that picks one per feature. Without `profiles` the section is one profile named `default`.
- **Every LLM call resolves its client through `app.llm_routing.resolve(drive, feature)` with the drive of the file or Ask it serves.** Nothing else builds a client or chooses a model; `tests/test_llm_caller_inventory.py` pins that. Ask binds the resolved profile for the request so its helpers use the same client.
- **A profile marked `offhost` (an external server; the default when undeclared) is used only when the drive's `llm_cloud` policy answers allowed.** Denied → `routing.local_fallback`, or the job does nothing. A policy that cannot be read → nothing is sent and nothing is written; the job is picked up again by a later sweep or request. Never fall back to local on a lookup failure, and never substitute a profile the user chose explicitly.
- A profile's key comes only from `LLM_API_KEY` or `LLM_API_KEY_<NAME>` named by its `api_key_env`. Any other variable could hand a container secret to the profile's `base_url`.
- Profile and routing changes saved from the GUI apply to the next job without a restart; a job already running keeps its client. `output_language` is global (not per profile) and still needs a restart.
- Stored LLM outputs record the model that produced them. "Already generated" never compares against the current routing, so a routing change regenerates nothing.
- `auto_tags` / `summaries` / `detailed_summaries` / `transcript_refine` each have three modes (`"false"` / `"manual"` / `"on_index"`). Defaults differ per feature and are declared on `FeaturesConfig` in `addons/intelligence/app/config.py` — currently `"manual"` for `auto_tags` and `summaries`, `"false"` for `detailed_summaries` and `transcript_refine`. Read that dataclass rather than assuming a uniform default.
- Ask is a bool flag (internally `features.rag`), and it is **enabled by default** — runtime still needs an LLM provider, so it stays inert until one is configured. Stateless: it does not write to the core DB or to the addon DB.
- `auto_tags` follows a Suggest → Approve/Dismiss workflow. It is never auto-applied.
- A dismissal is recorded in `rejected_tags` as a per-file decision of the viewer. The file never gets that tag suggested again, and its visually similar files count it as a vote against the tag. It is never a drive-wide ban, it is deleted only with the file's intelligence data, and a tag the file carries overrides it. A candidate that is a whole word of the file's own name (folder, file name, title; whole component or one run of letters and numbers, no per-language rules) is dropped by the worker in every channel and is not a rejection.
- The output language is controlled centrally by `llm.output_language`.
- Features that send file content (transcript / caption / text / frontmatter) to the LLM API are privacy-sensitive. A local LLM (ollama) is recommended.
- Ask citations are matched against the retriever's result set; anything outside that set is dropped (anti-hallucination).
- Ask applies access control twice: the internal filter (Internal API) and `drive_access_nested`.

## Transcript Refine

- **One kept original.** A file keeps exactly one machine-produced original per kind (transcript, picture text): its chunks and words, or its text, as they were immediately before the first correction or the first applied Refine window, whichever comes first. Restore puts it back and deletes it; there is no edit history. The original is written in the same transaction as that first write.
- **Automatic paths never overwrite a correction.** A corrected file without a confirmed redo is never transcribed or read again by startup recovery, reconciliation, the `.loft` reset, the OCR backlog or the embedding-model rebuild. Those paths only rebuild its search rows from the stored text. Replacing a correction needs an explicit reindex or Refine carrying `overwrite_corrections`, sent only after the owner confirms; folder Refine skips a corrected file.
- **A picture's OCR lines are the machine's and are never corrected.** They are used only while the stored picture text still equals them joined by newlines.
- The LLM is applied per chunk → words are rebuilt by WhisperX forced alignment → embeddings are recomputed from the refined text.
- If a Refine window's alignment ends in any non-success outcome (unsupported, load failure, no result, an error), keep the old word rows. Do not introduce a time-proportional fallback.
- A **corrected** utterance whose alignment ends in a non-success outcome has no word rows, rather than keeping the words that belonged to the replaced text; its subtitles fall back to its own text over its span. This is the one place the two rules differ.

## HEIC images

- Generate HEIC thumbnails with Pillow (`pillow-heif`). Do not use ffmpeg — it lacks libheif support and produces black thumbnails.
