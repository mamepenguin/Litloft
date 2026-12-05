# Addon development guide

The contract between Litloft's core and its addons: how addons are loaded,
the manifest and proxy fields, event hooks, the Internal API, and the UI
slots. For the decisions to make before writing an addon, start with
[developer-guide/addon-dev.md](developer-guide/addon-dev.md).

## Addon types

| Type | How it runs | Examples |
|------|-------------|----------|
| In-process | Inside the backend Python process, sharing the FastAPI app and the database session | `cloud-sync`, `media_import` |
| External service | Its own Docker container, reached through the core's addon proxy | `intelligence`, `knowledge` |

---

## Clean separation principle

Core code must not depend on a specific addon.

- Each addon is its own Git repository, checked out as a submodule at
  `addons/{name}/`. Addon files are committed there; the main repository
  records only the submodule pointer (see the Git section of `CLAUDE.md`).
- An addon declares itself at load time: `ADDON_META` in its `router.py`
  (in-process) or `manifest.json` in its repository root (external service).
- An addon that is not checked out does not exist for the core: no sidebar
  row, no slot entries, no proxy routes.
- Core code uses generic loaders only. Status data comes from
  `useAddonStatus(addonName)` in `@/components/AddonSlotsProvider`.

The rule is `.claude/rules/design-decisions.md` → *Addons: implementation
discipline*.

---

## How addons are loaded

### File layout

```
addons/my-addon/                 # the addon's own repository
  backend/                       # in-process addons: Python package
    __init__.py
    router.py
    requirements.txt             # optional, pip-installed at image build
    install.sh                   # optional, run at image build (system packages)
  frontend/
    Page.tsx                     # optional: the addon's page
    pages/{slug}.tsx             # optional: sub-pages
    slots.ts                     # optional: slot components
    messages/{ja,en}.json        # the addon's translations
  manifest.json                  # external service addons only
```

`setup-addons.sh` links every checked-out addon into the source tree for
local development: `backend/addons/{name}` becomes a symlink to the addon's
`backend/`, and `frontend/src/addons/{name}/` a real directory holding one
symlink per file. Use the script rather than linking by hand: tools that walk
the tree (type-checking, lint, coverage) do not descend a symlinked
directory. Both trees are gitignored.

The Docker builds do not use the symlinks. The backend image copies each
addon's `backend/` to `/app/addons/{name}/`, copies its `manifest.json` next
to it, installs `requirements.txt` and runs `install.sh`; a failure in either
step fails the backend image build. The frontend image
copies each addon's `frontend/` to `src/addons/{name}/` and merges the addon
translation files into the core catalogue.

### Backend discovery at startup

1. `_load_addons()` in `main.py` walks `backend/addons/` with
   `pkgutil.iter_modules`. For each package it imports `addons.{name}.router`,
   includes its `router` on the app, registers `ADDON_META`, and collects
   `on_startup`. The router is included even when `ADDON_META` is invalid; the
   addon is then left out of the registry.
2. `addon_registry.load_external_manifests()` reads `*/manifest.json` from
   `/app/addons` (Docker) and `<repo>/addons` (local development). The addon
   name is the directory name. When both hold the same addon, the first
   (Docker) one wins. No manifest at all is the normal state of a core-only
   install and logs `No addon manifests found`.
3. `GET /api/addons/status` returns the merged catalogue:
   `{addons: {name: meta}, slots: {slotId: [entries sorted by priority]}}`.
   Only `label`, `description`, `icon`, `href`, `type`, `slots`, `scope`,
   `policy_features` and `navigation` are returned; `proxy` is not.
   - An external service whose `proxy.target_env` variable is unset in the
     backend container is left out, with its slot entries.
   - With `?drive=`, addons whose `index` feature is off for that drive are
     left out with their slot entries. A drive that does not exist or is not
     unlocked returns an empty catalogue, not 404.

### Frontend discovery at runtime

`AddonSlotsProvider` (in the root layout) fetches
`/api/addons/status?drive=<current drive>` whenever the current drive
changes, and preloads each listed addon's `slots.ts`. Core components read
the catalogue through `useAddonSlots()` and render `<AddonSlot>`.

---

## In-process addon

### Minimum required files

```
addons/{name}/
  backend/
    __init__.py       # can be empty
    router.py         # must export `router` (APIRouter)
                      # optional: ADDON_META (dict), on_startup (async function)
```

### router.py

```python
import logging
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

import app.config as config
from app.database import get_db

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/addons/my-addon", tags=["my-addon"])

ADDON_META = {
    "label": "My Addon",
    "description": "One sentence shown in the setup wizard.",
    "scope": "drive",               # required: "drive" | "global" | "both"
    "href": "/addons/my-addon",     # presence enables the addon page; omit if none
    "navigation": {                 # optional sidebar row(s), see `navigation`
        "label": "My Addon",
        "placement": "utility",
        "priority": 50,
    },
    "slots": {
        "file-detail-sections": [
            {"id": "my-section", "label": "My Section", "priority": 30},
        ],
    },
}

async def on_startup() -> None:
    logger.info("My addon initialized")

@router.get("/items")
async def list_items(db: Session = Depends(get_db)):
    ...
```

The `ADDON_META` keys are the same as the manifest's top-level fields
(see [Top-level Manifest Fields](#top-level-manifest-fields)), without `proxy`.

An in-process router is not behind the addon proxy. Its routes are
served directly, so none of the proxy's checks apply to them: validate
`X-Lit-Drive` against the caller's unlocked drives yourself
(`check_drive_access(drive, get_unlocked_groups(request))` raises 404
when it fails), and check per-drive policy with `config.is_addon_feature_enabled()`.
A policy that turns the addon off hides it in the UI but does not stop its
routes answering.

### Frontend files (optional)

```
addons/{name}/
  frontend/
    Page.tsx          # the addon page; must use this exact name
    pages/{slug}.tsx  # sub-pages
    api.ts            # your API client
```

`Page.tsx` default-exports the page component:

```tsx
// addons/{name}/frontend/Page.tsx
export { default } from "./MyAddonPage";
```

The core ships generic routes that load it:

| Route | Loads | Serves scope |
|---|---|---|
| `/addons/{name}` | `Page.tsx` | `global`, `both` |
| `/drive/{drive}/addons/{name}` | `Page.tsx` | `drive`, `both` |
| `/addons/{name}/{slug}` | `pages/{slug}.tsx` | `global`, `both` |
| `/drive/{drive}/addons/{name}/{slug}` | `pages/{slug}.tsx` | `drive`, `both` |

The addon name must match `^[a-z][a-z0-9_-]*$` and a slug `^[a-z][a-z0-9-]*$`.
A URL that does not match the addon's scope is a 404. Write no page wrapper
of your own.

Your frontend must send `X-Lit-Drive: encodeURIComponent(drive)` on every
drive-scoped call to `/api/addons/{name}/...`.

---

## External service addon

An external service runs in its own container. Browser traffic reaches it
through the generic addon proxy at `/api/addons/{name}/{path}`, and it
calls back into the core through the [Internal API](#internal-api).

### What goes where

| What | Where |
|------|-------|
| Service code, `Dockerfile` | `addons/{name}/` (addon repository) |
| Manifest | `addons/{name}/manifest.json` (addon repository) |
| Frontend | `addons/{name}/frontend/` (addon repository) |
| Event hook declarations | `event_hooks` in the manifest; `configure.py` writes `event-hooks.json` |
| Container definition | `docker-compose.override.yml` (not tracked) |

### Manifest file

```json
{
    "label": "My Service",
    "description": "One sentence shown in the setup wizard.",
    "scope": "drive",
    "href": "/drive/{drive}/addons/my-service",

    "navigation": {"label": "My Service", "placement": "primary", "priority": 30},

    "slots": {
        "search-modes": [
            {"id": "my-search", "label": "My Search", "priority": 10}
        ]
    },

    "policy_features": [
        {"name": "my_feature", "default": true, "i18n_key": "myService.policyFeatures.myFeature"}
    ],

    "event_hooks": [
        {"event": "files.purged", "url": "http://my-service:8100/webhook/files-purged", "addon": "my-service", "feature": "index"}
    ],

    "proxy": {
        "target_env": "MY_SERVICE_URL",
        "target_default": "http://my-service:8100",
        "routes": []
    }
}
```

#### Top-level manifest fields

| Field | Required | Description |
|-------|----------|-------------|
| `scope` | Yes | `"drive"` \| `"global"` \| `"both"` (see [Addon Scope](#addon-scope)). Missing or invalid: the addon is not registered |
| `type` | No | Defaults to `"external_service"` for a manifest and `"in_process"` for `ADDON_META` |
| `label` | No | Product name, shown in the admin addon policy table. Falls back to the addon name |
| `description` | No | Shown in the setup wizard's addon step |
| `href` | No | Its presence tells the core the addon has a page. The value is not used as a link; the route is built from the scope and name |
| `icon` | No | Not drawn by the core. The sidebar uses `navigation.icon` |
| `navigation` | No | The addon's sidebar row(s) (see [`navigation`](#navigation)) |
| `slots` | No | UI slot entries (see [UI Slot System](#ui-slot-system)) |
| `policy_features` | No | Per-drive feature toggles in the admin GUI |
| `event_hooks` | No | Lifecycle webhooks (see [Event Hooks](#event-hooks)) |
| `proxy` | Yes for a proxied service | `target_env`, `target_default`, `routes`. The target URL is the value of `target_env`, or `target_default` when it is unset or empty. No URL: the proxy answers 503. An addon without `proxy` gets no proxy routes |
| `processing_status` | No | `{ "path": "/files/processing" }`. Makes the addon part of the upload drawer's stage list (see [`processing_status`](#processing_status)) |

#### `navigation`

One sidebar row for the addon, separate from its product `label`, so the
settings screen can say "Knowledge" while the sidebar says "Notes".

```json
"navigation": {
    "label": "Notes",
    "i18n_key": "knowledge.nav.label",
    "icon": "notebook-pen",
    "placement": "primary",
    "priority": 20
}
```

| Field | Required | Description |
|-------|----------|-------------|
| `label` | Yes | Non-empty English fallback name |
| `placement` | Yes | `"primary"` \| `"sources"` \| `"utility"` |
| `priority` | Yes | Integer (not a boolean); order within the placement |
| `i18n_key` | No | String key in the addon's own message catalogue |
| `icon` | No | String icon token |
| `path` | No | A subpage slug, `^[a-z][a-z0-9-]{0,39}$`. The row points at `/addons/{name}/{path}` (`/drive/{drive}/addons/{name}/{path}` for a drive-scoped addon) instead of the addon's page |

`navigation` may instead be a list of 1 to 4 such objects, so one addon can
show several entrances:

```json
"navigation": [
    {"label": "Notes", "placement": "primary", "priority": 20},
    {"label": "Clips", "placement": "primary", "priority": 21, "icon": "newspaper", "path": "clips"}
]
```

An entry that fails a check, or whose `path` repeats an earlier entry's
(absence counts as a value, so two entries without `path` repeat), is dropped
with a warning naming the addon and its 0-based index; the other entries stay.
The whole `navigation` block is dropped, with a warning, when it is neither an
object nor a list, when the list is empty or holds more than 4 objects, or when
no entry survives. The addon, its slots and its proxy routes still load. Other
keys in an accepted object are passed through, and the catalogue keeps the
shape the manifest used: an object stays an object, a list stays a list of the
surviving objects.

The sidebar draws the row when the addon has a valid `navigation`, an `href`,
and a route it can build (a `drive`-scoped addon needs a current drive).

| `placement` | Where the row goes |
|---|---|
| `primary` | After **Library**, before the **Views** heading |
| `sources` | Under a **Sources** heading after the views. The heading appears only when some addon declares `sources` |
| `utility` | Unheaded, after the user's own sections and before **Trash** |

Rows sort by `priority`, then by addon name, then by the entry's place in the
list. The label is the translation of `i18n_key` when it resolves, otherwise
`label`. Among addon rows of every placement, only the row whose `href` is the
longest that equals the current page or lies above it is highlighted, so a
page under `/addons/notes/clips` lights Clips and not Notes.

Icon tokens that are drawn: `download`, `images`, `message-circle-question`,
`newspaper`, `notebook-pen`, `package`, `rss`. A missing or unknown token draws
`package`. To add one, extend `ADDON_NAV_ICONS` in
`frontend/src/lib/addonNavIcons.ts`. The sidebar, page jump and the drive's
Home entry row all read that one table.

A `primary` entry is also drawn on every drive's Home, in the row of app
destinations above the rows, in the same order.

#### `policy_features`

Features an operator can switch per drive in **Settings** → **System** →
the addon policy table. A feature's row appears under a drive only while the
addon itself (its `index` feature) is on for that drive.

| Field | Description |
|-------|-------------|
| `name` | Feature key in `drives.json` → `addons.{addon}.{name}` |
| `i18n_key` | Translation prefix. The GUI reads `<i18n_key>.label`, `<i18n_key>.help` and `<i18n_key>.warning` from the addon's messages |
| `default` | Not read by the core. A feature missing from `drives.json` is always enabled |

### Proxy route configuration

The proxy serves `/api/addons/{name}/{path}` for `GET`, `POST`, `PUT`,
`PATCH` and `DELETE`, and forwards only requests that match a declared route.
A route with `"path": "/search"` is `GET /api/addons/my-service/search`.

```json
{
    "path": "/files/{file_id}/thing",
    "methods": ["GET"],
    "pre_check": {"type": "file_access", "param": "file_id"},
    "addon_feature": "my_feature",
    "response_filter": null
}
```

| Field | Default | Meaning |
|-------|---------|---------|
| `path` | — | URL pattern; `{param}` captures one segment |
| `methods` | `["GET"]` | Allowed methods |
| `pre_check` | none | One gate run before proxying (see [Pre-Check Hooks](#pre-check-hooks)) |
| `addon_feature` | none | A per-drive feature gate added to the `pre_check`. Use it on file routes that need both a `file_access` check and a feature gate. Requires `X-Lit-Drive`, and the file's drive must equal it; otherwise 404 |
| `drive_optional` | `false` | On a `scope=drive` addon, accept the request without `X-Lit-Drive` (for `<img>` URLs and admin views). The route must also declare a `pre_check` or `addon_feature`, or it answers 404 |
| `stream` | `false` | Pass the response bytes through unchanged (images, SSE, file streams). No response filter, no `available` field |
| `timeout` | `15` | Upstream timeout in seconds for non-stream routes |
| `response_filter` | none | Drive filtering of the JSON response (see [Response Filters](#response-filters)) |

`require_drive` appears in some manifests but the core does not read it.

What the proxy does with a request:

- `X-Lit-Drive` is percent-decoded. A drive the caller has not unlocked is
  403. On a `scope=drive` addon, a missing header is 400 unless the route is
  `drive_optional`. The validated header is forwarded.
- `X-Lit-Viewer-Id` is set by the proxy (see
  [Viewer Identity Header](#viewer-identity-header-x-lit-viewer-id)).
- An upstream 4xx is returned with the upstream `detail`. A 5xx, a timeout
  or an unreachable service is 502.
- JSON object responses get `"available": true` added when absent.
  Non-JSON responses (for example `text/vtt`) pass through unfiltered.

### processing_status

An external-service addon that prepares uploaded files can report their stages
to the upload drawer. Declare a top-level key in `manifest.json`:

```json
"processing_status": { "path": "/files/processing" }
```

The key is ignored on an in-process addon. When the file's drive has the
addon's `index` feature on, the core calls `POST <target><path>` directly,
where `<target>` is the same URL the proxy resolves. The request carries
`X-Lit-Drive` with the percent-encoded drive name, decoded as the proxy
decodes the [Drive context header (`X-Lit-Drive`)](#drive-context-header-x-lit-drive),
and `{ "file_ids": [...] }` (at most 100), with no secret.

Answer with the stages of each requested file:

```json
{
    "files": {
        "<file_id>": {
            "stages": [
                {"key": "search", "i18n_key": "myService.processing.search", "state": "pending", "required": true}
            ]
        }
    }
}
```

| Field | Meaning |
|-------|---------|
| `key` | Stage identifier, matching `^[a-z][a-z0-9_.]*$` |
| `i18n_key` | Translation key in the addon's own catalogue |
| `state` | `pending`, `running`, `done` or `failed` |
| `required` | Boolean. The file is ready only when every required stage is `done` |

Stages are listed in display order. A file id the addon does not hold in that
drive may be left out. An empty `stages` list contributes no stage. A stage
list that breaks this shape counts as that file left out; a body that is not
this shape counts as every requested file left out. Ids the core did not ask
for are dropped. A file left out gets one required, `pending` stage saying it
cannot be checked, and the addon is called again on the drawer's next request.

An addon that reports stages also posts `processing.updated` with
`{ "file_ids": [...] }` and `drive` through `POST /api/internal/addon-events`
whenever a stage changes, so the drawer refreshes before its next 30-second
request.

### Response filters

The proxy filters the response after the upstream answers. Your service can
return rows from every drive; the proxy removes the ones the caller may not
see. Each filtered array's parent also gets a `total` field with the new count.

`drive_access`: keep items whose drive the caller has unlocked.

```json
{"type": "drive_access", "array_path": "results", "drive_field": "drive"}
```

`drive_access_nested`: the same for several arrays, keyed by dotted path.

```json
{"type": "drive_access_nested", "paths": {"section_a.results": "drive", "section_b.results": "drive"}}
```

`current_drive_only` / `current_drive_only_nested`: the same shapes,
but keep only items in the request's `X-Lit-Drive` drive. With no header,
nothing is kept. Use these on `scope=drive` addons so one drive's data never
shows in another, even when the caller has unlocked both.

`null`: no filtering.

### Pre-check hooks

`file_access`: the file must be active and in a drive the caller has
unlocked, otherwise 404. `param` names the path parameter (default
`file_id`); a `param` that is not in the route's path makes the route 404.

```json
{"type": "file_access", "param": "file_id"}
```

`addon_feature`: 404 when there is no `X-Lit-Drive`, or when
`drives.json` turns the feature off for that drive (by name or through the
boolean shorthand `"addons": {"my-service": false}`). `feature` defaults to
`index`. A drive with no entry is enabled. This gate replaces
`file_access`; to have both on a file route, use `file_access` here and the
route-level `addon_feature` field.

```json
{"type": "addon_feature", "feature": "rag"}
```

`admin`: 403 unless the caller is an admin: they hold the admin
password's group, or have unlocked every protected `access_group` in
`drives.json`. It is the same test as `/api/admin` (`app.auth.is_admin`).

Any other `type` makes the route answer 404.

> Do not put addon routes under `/api/admin/...`. Those paths belong to the
> core's admin dashboard and settings API and never reach the proxy. Use
> `/api/addons/{name}/...`.

### Docker Compose

Add the container in `docker-compose.override.yml` (not tracked), and set the
`target_env` variable on the backend:

```yaml
services:
  backend:
    environment:
      - MY_SERVICE_URL=http://my-service:8100

  my-service:
    build: ./addons/my-service
    expose: ["8100"]
    volumes:
      - ./data:/data:ro
      - /dev/null:/data/.jwt_secret:ro
    environment:
      - HOMEVAULT_DB_PATH=/data/data.db
    depends_on:
      backend:
        condition: service_healthy
    restart: unless-stopped
```

Mount the data directory, never `data.db` alone; mask `.jwt_secret`; keep the
`service_healthy` dependency. Why each one matters is in
`.claude/rules/design-decisions.md` → *Addons: implementation discipline*.

### Event hooks

The core POSTs lifecycle events (scan finished, file trashed, purged, moved…)
to webhook URLs. Declare the ones your addon needs in `manifest.json`;
`configure.py` writes `event-hooks.json` from the manifests of the addons
the operator enables. Do not edit `event-hooks.json`; re-run `configure.py`
after changing `event_hooks`.

The event names, when each fires, their payloads, and the file format are in
[reference/websocket-events.md → Event-hook webhooks](reference/websocket-events.md#event-hook-webhooks) and
[reference/configuration.md](reference/configuration.md#event-hooksjson).

#### Declaring hooks in manifest.json

```json
"event_hooks": [
    {
        "event": "files.purged",
        "url": "http://my-service:8100/webhook/files-purged",
        "addon": "my-service",
        "feature": "index",
        "secret_env": "MY_SERVICE_WEBHOOK_SECRET"
    }
]
```

| Field | Required | Description |
|-------|----------|-------------|
| `event` | Yes | Event name |
| `url` | Yes | Webhook URL reachable from the backend container |
| `addon` | No | Addon name, for per-drive policy filtering. Without it, every event is delivered |
| `feature` | No | Feature key checked with `addon`. Default `index` |
| `secret_env` | No | Name of an environment variable in the backend container; its value is sent as `X-Webhook-Secret` when non-empty |

`configure.py` keeps the first entry for each URL and drops later ones, even
for a different event. Give each event its own URL.

#### Drive-aware filtering

With `addon` set, the core checks the feature before sending. A payload with
a `drive` is dropped when the feature is off there, or when the drive no
longer exists. A payload with `file_ids` is narrowed to the files in drives
where the feature is on, and dropped when none remain. When the policy lookup
fails, or the file ids cannot be resolved to drives, the event is delivered
unchanged, so a handler that must not act on a disabled drive checks
`GET /api/internal/drive-policy` itself.

### Internal API

External services call the core at `http://backend:8000/api/internal` on the
Docker network. The backend is not exposed outside it. Before proposing a new
endpoint, read [`.claude/rules/internal-api-policy.md`](../.claude/rules/internal-api-policy.md):
an endpoint must pass R1 to R5, needs the two-layer contract tests described
there, and is documented here in the same PR.

Auth, per endpoint:

- Caller credential: the endpoint evaluates the caller's unlocked drive
  groups. Forward the original request's `Cookie` header (the JWT cookie is
  `access_token`) or its `Authorization: Bearer` token. Without either, only
  public drives count.
- Optional secret: `X-Internal-Secret` must equal `CORE_INTERNAL_SECRET`
  when that variable is set on the backend (403 otherwise). When it is unset,
  the check is skipped. Set it on both sides in production.
- Strict secret: `CORE_INTERNAL_SECRET` must be set (503 when it is unset
  or blank) and `X-Internal-Secret` must equal it (403 otherwise).
- None: no check beyond the Docker network.

Secrets are compared in constant time.

#### Read endpoints (no secret)

| Endpoint | Auth | Description |
|----------|------|-------------|
| `GET /accessible-drives` | Caller credential | `{drives: [name]}`: drives the caller can open. |
| `GET /drive-policy?drive=&addon=` | None | Per-drive policy for one addon (see [Drive policy shape](#drive-policy-shape)). 404 for an unknown drive. |
| `GET /files/{file_id}` | None | `{id, drive, filename, file_type, folder_path, thumbnail_path, updated_at}` for an active file; 404 for missing, trashed or unknown. `updated_at` is ISO-8601 or `null`; use it as a change marker when reconciling a cache. No access check. |
| `POST /filter-file-ids` | Caller credential | Body `{file_ids: [], trust_tier?}` → `{accessible: [], trust_filtered: bool}`. Keeps the active files in drives the caller can open. With `trust_tier` (`verified` \| `unverified`) it also keeps only that tier; any other value is 422. `trust_filtered` is `true` exactly when `trust_tier` was sent. A core too old to know `trust_tier` ignores it and omits `trust_filtered`, so a caller that asked for a tier and does not get `trust_filtered: true` must treat the list as unfiltered. |
| `POST /files/bulk-state` | None | Body `{file_ids: []}` → `{statuses: [{id, drive, state}], not_found: []}`. `state` is `active`, `missing` or `trash`. Unknown ids are in `not_found`. |
| `POST /files/bulk` | None | Body `{file_ids: []}` → `{files: [FileResponse], not_found: []}`, in request order. Missing, trashed and unknown files are in `not_found`. `subtitles` is always `[]`; use `GET /files/{file_id}` or the public API when you need them. |
| `POST /files/matching` | None | Body `{drive, tags: [], kinds: [], favorite?, liked?, folders: [], collections: [], sizes: [], durations: [], modified: [], exclude_tags: [], exclude_kinds: [], exclude_folders: [], exclude_collections: [], has_tag?, has_collection?}` → `{file_ids: []}`, sorted ascending. The ids of the drive's active files matching the same `tag` / `type` / `favorite` / `liked` / `folder` / `collection` / `size` / `duration` / `modified` predicates as `GET /api/drives/{drive}/files`: tags are ANDed, kinds are ORed with `markdown` read as `text` and `epub` accepted as `application/epub+zip` or a name ending `.epub`, and a non-null flag compares `is_favorite` / `liked_at`. Several folders keep the union of their subtrees, compared case-sensitively by whole path segment; several collections keep the union of their items, and only collections of `drive` are considered. `exclude_tags` and `exclude_kinds` are ANDed with everything else and drop the files `tags` and `kinds` would keep (`exclude_kinds: ["document"]` drops text, PDF and EPUB files); `exclude_folders` drops each named folder and its subtree, and `exclude_collections` drops the items of each named collection of `drive`, a name matching no collection dropping nothing. `has_tag` and `has_collection` are strict booleans: `true` keeps the files with at least one tag, or in at least one collection of `drive`, and `false` the files with none; a Smart Collection is not a collection. `sizes`, `durations` and `modified` are comparisons in the wire form `<operator>:<number>` with `gt`, `gte`, `lt` or `lte`; every comparison must hold. A size is bytes; a duration compares the whole seconds the UI shows, and a NULL duration never passes; a modified value is epoch seconds and a NULL `modified_at` never passes. Unknown keys are `422`, so a caller and the core cannot silently disagree about a filter field. 404 for an unknown drive; password-protected drives answer like any other and no viewer credential is checked. Caps: at most 20 tags after empty-name dropping and case-insensitive dedup, each at most 200 characters; at most 8 kinds after dedup; at most 10 folders of up to 1024 characters, NFC-normalised and trimmed of `/`, deduplicated after normalisation; at most 10 collections of up to 100 characters, trimmed with blanks dropped and deduplicated case-insensitively; at most 4 distinct size comparisons, 4 distinct duration comparisons and 4 distinct modified comparisons, counted after dedup. `exclude_tags` follows `tags` counted apart from it; `exclude_kinds` follows `kinds`; `exclude_folders` and `exclude_collections` follow `folders` and `collections`. A size is a whole number from 0 to 2⁵³ − 1; a duration is a number from 0 to 10,000,000 with at most three decimals, written plainly (no exponent, no trailing `.0`); a modified value is a whole number from 0 to 253402300799. An impossible range is not an error and answers no ids. 422 outside these rules. |
| `GET /file_relations?file_id=&drive=&kind=&limit=` | None | List of `{id, file_id_a, file_id_b, kind, created_at, created_by}`. At least one of `file_id` (relations on either side) or `drive` is required, else 400; both together are ANDed. `kind` filters. `limit` defaults to 5000, max 20000. |

#### Secret-gated endpoints (optional secret)

| Endpoint | Description |
|----------|-------------|
| `GET /files/{file_id}/content` | The file's UTF-8 text as `text/plain; charset=utf-8`. Ignores drive locks. Only `text/markdown` and `text/plain` files (415 otherwise); 413 above `CORE_INTERNAL_CONTENT_MAX_BYTES` (default 10 MB); 415 when not valid UTF-8; 404 when the file is not active or not on disk. The stored path is resolved to the on-disk name first, so a file whose name is stored in NFC but written to disk in NFD is found. |
| `POST /files/{file_id}/tags` | Body `{tags: []}` → 204. Replaces the file's tags with the validation of `PUT /api/files/{id}/tags` (at most 10, each at most 30 word characters or `-`, case-insensitive dedup; 422 otherwise). 404 for a file that is not active. Used by the knowledge scanner to project frontmatter tags. Also notifies browsers with `drive.tags_changed` (`{drive}` scoped to the file's drive) and sends no webhook. |
| `POST /file_relations` | Body `{file_id_a, file_id_b, kind, viewer_id?}` → 201 with the relation. `kind` matches `^[a-z][a-z0-9_.-]*$`, 1–32 characters; `viewer_id` is 16 hex characters and is stored as `created_by`. 400 when the two ids are equal or in different drives, 404 when either file does not exist, 409 for a duplicate. The core's Markdown link sync never removes or rewrites a relation created here. |
| `DELETE /file_relations/{relation_id}` | 204, or 404 for an unknown id. |
| `GET /viewer-history?viewer_id=&drive=&after=&before=&kind=` | `{file_ids: []}`, unordered, active files in `drive` only. `kind=viewed` (default): files the viewer opened within `[after, before)`. `kind=not_viewed`: active files in the drive the viewer did not open in that window. `after` / `before` are optional ISO-8601; a value with an offset is converted to UTC. 400 for a `viewer_id` that is not 16 hex characters, another `kind`, an unparsable time, or `after` not earlier than `before`. 404 for an unknown drive. |
| `GET /collections/{collection_id}/file-ids?drive=` | `{file_ids: []}`: the active files of the collection in `drive`, in `position` then item-id order. A trashed or missing file, and a file whose drive is not `drive`, is left out; an empty collection answers `[]`. 400 for a `collection_id` that is not 12 characters of `A-Z a-z 0-9 _ -`; 404 for an unknown drive, and 404 `Collection not found` for a collection that does not exist or belongs to another drive. |
| `POST /restart-pending` | Body `{source, reason?}` → 204. Touches `data/restart_pending` so the admin screens show the pending-restart banner. `source` is the addon name (`^[a-z][a-z0-9_.-]*$`, 1–64 characters). 500 when the file cannot be written. Call it after changing configuration that needs a restart. |

#### Strict write endpoints

##### Promote approved chapters

```http
PUT /api/internal/files/{file_id}/chapters
Content-Type: application/json
X-Internal-Secret: <CORE_INTERNAL_SECRET>

{
  "chapters": [
    {"start_time": 0.0, "end_time": 42.5, "title": "Opening"},
    {"start_time": 42.5, "end_time": null, "title": "Discussion"}
  ]
}
```

Success returns 204. The body may contain only `chapters`, and each item only
`start_time`, `end_time` and `title`; any other field (including `source` and
`ordering`) is 422. The core drops entries with a blank title or a missing or
non-finite start, sets an invalid end to `null`, and numbers the rest in
order. It does not cap the count or title length, require non-negative or
ordered times, or sort.

The call replaces the file's whole chapter set and always stores
`source="curated"`. A list with no usable entry is 422 and leaves the
existing chapters untouched. 404 when the file is not active.

Policy check:

| Rule | Why this endpoint passes |
|------|--------------------------|
| R1 first-class core entity | `file_chapters` is owned and rendered by core in the file-detail player companion. |
| R2 generic shape | The path and body carry only chapter values; no addon, source or workflow name. |
| R3 multi-addon viability | Intelligence promotes transcript-derived chapters; Media Import writes the same entity. |
| R4 write asymmetry | Core's chapter panel reads and navigates the promoted data. |
| R5 promotion target | Candidates stay in the producing addon until a user approves them into the core-owned set. |

##### Declare a file's trust tier

```http
PUT /api/internal/files/{file_id}/trust-tier
Content-Type: application/json
X-Internal-Secret: <CORE_INTERNAL_SECRET>

{"tier": "unverified"}
```

Success returns 204. `tier` must be `verified` or `unverified`; another
value, a missing `tier` or any extra field is 422. 404 when the file is not
active.

409 when a viewer has already ruled on the file (`trust_reviewed_at` is
set). The file is left untouched. The check and the write are one
conditional update, so a viewer acting at the same time wins. Treat 409 as
done.

Call it at ingest time only, to declare what a file you are creating is: a
Web Clip lands `unverified`; a file the operator placed lands `verified`,
which is the column default, so most ingests need no call. The endpoint never
sets `trust_reviewed_at`; only a person, through the public
`PUT /api/files/{id}/trust-tier`, does.

Policy check:

| Rule | Why this endpoint passes |
|------|--------------------------|
| R1 first-class core entity | `files.trust_tier` is a column of the core `files` table, and core search filters on it. |
| R2 generic shape | The path and values name no addon or feature. |
| R3 multi-addon viability | Knowledge lands Web Clips unverified; Media Import does the same for imported media. |
| R4 write asymmetry | Core's search filter and file-detail control read the column; core's UI performs the human promotion. |
| R5 promotion target | The tier is a core entity; nothing addon-owned is promoted. |

#### WS bridge

| Endpoint | Auth | Description |
|----------|------|-------------|
| `POST /addon-events` | Optional secret | Body `{event, data, drive?}` → 204. The core broadcasts `data` to connected browsers as `event` (`^[a-z][a-z0-9_.]*$`, 1–128 characters). With `drive`, only viewers who can open that drive receive it. A broadcast failure is logged and still returns 204. |

Chapter events addons use:

| Event | Transport | Payload | Meaning |
|-------|-----------|---------|---------|
| `intelligence.chapter_suggestions.ready` | `POST /addon-events` | `{file_id, drive, created_at}` | A new candidate set is stored; the Intelligence UI reloads it. |
| `intelligence.chapter_suggestions.failed` | `POST /addon-events` | `{file_id, drive, reason}` | Generation ended without a usable candidate set; the UI stops its progress state and keeps any existing chapters. `reason` is diagnostic. |
| `litloft:chapters-updated` | Browser `CustomEvent` | `{fileId}` | An addon UI promoted a chapter set. Dispatch it with `FILE_CHAPTERS_UPDATED_EVENT` from `frontend/src/lib/addonEvents.ts`; core's chapter panel refetches on it. |
| `litloft:file-page-closed` | Browser `CustomEvent` | `{fileId}` | Core's file page stopped showing that file: it moved to another file or unmounted, and never for a sheet, tab or breakpoint change. Core dispatches it with `FILE_PAGE_CLOSED_EVENT` from `frontend/src/lib/addonEvents.ts`; in-flight work an addon holds for that file is the addon's to abort and drop. |

#### Drive policy shape

```json
{
    "default": true,
    "features": { "rag": false, "auto_tags": true }
}
```

- A feature's value is `features[name]` when present, otherwise `default`.
- No entry for the addon in `drives.json` → `{"default": true, "features": {}}`.
- Boolean shorthand (`"intelligence": false`) → `{"default": false, "features": {}}`.
- Unknown drive → 404.

The core reads `drives.json` once per process, so a cache of about 30 seconds
that fails open is safe.

---

## Addon scope

Every addon declares `scope` in `ADDON_META` or `manifest.json`. It says
whether the addon works inside a drive. The operator cannot change it.

| Scope | Meaning | Page URL | Sidebar row |
|-------|---------|----------|-------------|
| `drive` | Only meaningful within a drive | `/drive/{drive}/addons/{name}` | Only when a drive is selected |
| `global` | Drive-independent | `/addons/{name}` | Always |
| `both` | Works in either context | Both | Drive URL when a drive is selected, global URL otherwise |

### Choosing a scope

- `drive`: the addon's data belongs to one drive, such as an importer that
  writes into a drive or an index of a drive's files.
- `global`: the addon has no drive concept, such as an admin-only backup
  dashboard.
- `both`: the addon offers a drive view and a drive-independent view.

Drives are a security boundary; do not build a cross-drive feature
(`.claude/rules/design-decisions.md` → *Drives*).

### Validation

An addon without a valid `scope` is logged and left out of the registry: it
is not in `/api/addons/status` and no UI shows it. An in-process addon's
router is still mounted.

### Drive context header (`X-Lit-Drive`)

The addon frontend sends `X-Lit-Drive: encodeURIComponent(drive)` on calls
to `/api/addons/{name}/...` made from a drive. For an external service, the
proxy validates it (see [Proxy Route Configuration](#proxy-route-configuration))
and forwards it, so the service reads the header without re-checking access;
`addons/intelligence/app/drive_context.py` is a reference reader. An
in-process addon validates it itself (see [In-Process Addon](#in-process-addon)).

### Viewer identity header (`X-Lit-Viewer-Id`)

For features that depend on who is asking, the proxy sends `X-Lit-Viewer-Id`
to the upstream service:

1. It removes any `X-Lit-Viewer-Id` and `X-Lit-Viewer` the client sent.
2. It takes the nickname from the `lit_viewer` cookie or the `X-Lit-Viewer`
   header, trims it, and sends the first 16 hex characters of its SHA-256.
   An empty nickname, or one longer than 50 characters, sends no header.

The nickname itself never reaches the addon. When no header arrives, there is
no profile; do not substitute a value.

### Per-drive policy

Operators turn addon features off per drive in `drives.json` (written by
**Settings**):

```json
{
    "name": "Family",
    "path": "/app/drives/family",
    "addons": {
        "intelligence": { "rag": false, "auto_tags": false },
        "media_import": false
    }
}
```

A missing addon or feature is enabled. `false` for the whole addon turns
every feature off. By convention the `index` feature stands for the addon as
a whole: when it is off, `/api/addons/status?drive=` drops the addon and its
slot entries for that drive.

Enforce the policy in two places:

1. Proxy: gate routes with an `addon_feature` pre-check or route field
   (404 when off). For an in-process addon, check
   `config.is_addon_feature_enabled()` in the route.
2. Worker: ask `GET /api/internal/drive-policy` and do nothing when the
   feature is off. At startup, purge the data you hold for drives whose
   `index` is off; if the policy lookup fails, skip the purge.

A policy change takes effect after a restart.

---

## UI slot system

Addons render components into named slots in the core UI. A slot with no
entries renders nothing.

### Available slots

Every file-page slot (`file-detail-sections`, `file-detail-actions`,
`file-actions-menu`, `file-relations`, `player-side`, `inspector-tabs`,
`document-side`, `file-preview-actions`) receives `{ fileId, drive, filename,
fileType, mimeType, videoRef, mediaController, subtitles,
documentCaptureController, documentController, lowerInspector, trustTier,
trustReviewedAt, onFileChange }` plus what its row lists.

| Slot ID | Location | Props / contract |
|---------|----------|------------------|
| `search-modes` | Search results page (`/drive/{drive}/search`), inside the results bar's `…` menu. Not the header search modal, and not drawn for a query with operators | `{ query, drive, filter, onSelect, closeMenu }`. Draw each entry as an `ActionMenuItem` row and call `closeMenu` before `onSelect`, so the menu closes before the page changes. The slot mounts on every open of the menu |
| `smart-collection-actions` | Search results page (`/drive/{drive}/search`), inside the results bar's `…` menu, after the saved block, while the page is a saved Smart Collection's and its query and type equal the saved ones; in both Files and Passages | `{ drive, smartCollectionId, smartCollectionName, closeMenu }`. Draw each entry as an `ActionMenuItem` row and call `closeMenu` before navigating, so the menu closes before the page changes. With no entry nothing is drawn |
| `search-results-top` | Search results page (`/drive/{drive}/search`), under the results bar and above the results. Not drawn for a query with operators, nor in Passages with a non-blank query | `{ query, drive, includeSceneClip, typeFilter, smartFolderId }`. `typeFilter` and `smartFolderId` are `null` when unset. Draw nothing when you have nothing to show: the host adds no wrapper |
| `search-result-actions` | Next to a match excerpt in search results | `{ capture }` |
| `file-detail-sections` | File detail inspector, **Info** tab | File props. On a file without a player, an entry whose id is also a `document-side` entry is drawn only as that slot's inspector tab. On a player file, an entry whose id is also a `player-side` entry is drawn only as that panel. On a Markdown document layout (a note with the editor, a plain-text document, HTML) the core still places `detailed-summary` and `knowledge-edit` itself. Not for derived relations (`file-relations`) |
| `file-relations` | Inspector **Related** tab, after the core's own relation lists | File props. See [below](#contributing-to-the-related-tab) |
| `player-side` | Under a media player, as a panel: a row of toggles on the wide forms, one above the other below `41rem`; a tab in the stacked inspector and on the phone. Placement belongs to the core | File props plus `fillHeight`, `labelledByHost`, `onAvailability`, `active`. See [Occupying the player-side slot](#occupying-the-player-side-slot) |
| `inspector-tabs` | File detail inspector, as a tab after the core tabs and after any panel tabs, on every file page with an inspector (including the HTML preview; not the collection surface) | File props plus `fillHeight`, `labelledByHost`, `onAvailability`, and a required `i18n_key`. See [Occupying the inspector-tabs slot](#occupying-the-inspector-tabs-slot) |
| `document-side` | File detail inspector, as a tab after the core tabs and before **Related**, on the file page of a file without a player (a PDF, an EPUB, an archive, an image, a text preview, an Office excerpt, a Markdown file shown without the editor, the no-preview card). Not on a player file, a Markdown document layout or the collection surface | File props plus `fillHeight`, `labelledByHost`, `onAvailability`, `active`, `select`, `openInViewer`, a required `i18n_key`, and an optional `wide` on the entry. See [Occupying the document-side slot](#occupying-the-document-side-slot) |
| `file-preview-actions` | Under the media player, right-aligned. On the wide forms of a player file it moves to the trailing end of the panel-toggle row, which spans the canvas width; in the stacked inspector and on the phone it stays in the player box | File props. Inline buttons |
| `loft-metadata` | File detail inspector, **Info** tab, under the title, `.loft` (external URL) files only. On the collection playback surface, which has no inspector, under the player | `{ fileId, drive }` |
| `file-detail-actions` | The file page's action row, before the `[...]` menu | File props. See [Contributing to the file action row](#contributing-to-the-file-action-row) |
| `file-actions-menu` | The file page's `[...]` menu | File props plus `onRequestClose`, `onDialogOpenChange`. See [Contributing to the file actions menu](#contributing-to-the-file-actions-menu) |
| `folder-actions-menu` | The folder toolbar's **Add** menu, below the core rows | See [Contributing to the add menu](#contributing-to-the-add-menu) |
| `folder-bulk-actions-menu` | The folder toolbar's `…` menu, below the core rows. Only on a folder or the drive root | See [Contributing to the folder `…` menu](#contributing-to-the-folder--menu) |
| `collection-actions` | The collection page's header, between **再生** and the `…` menu | `{ drive, collectionId, collectionName }`. `layout="stack"` draws the entries side by side in the actions row; with no entry the slot draws nothing |
| `document-viewer-actions` | Top bar of the full-screen PDF viewer | File props plus `documentCaptureController` and `tone: "on-dark"`. The bar is black: draw a transparent control with a white glyph. The controller publishes the page in view or the selected text, never an anchor |
| `header-actions` | App header | `{ drive }` |
| `active-summary-view` | File detail, with the summaries | `{ fileId, drive, summaryNote }`. Drawn only when `GET /api/addons/knowledge/file_active_summary/{id}/note` reports an active summary; without an entry the core draws the note itself |
| `drive-home-sections` | Drive home, between **Continue** and **Recently Viewed** | `{ drive }` |
| `video-discover-recommended` | Video app, **Discover** face, the **Recommended** shelf | A provider slot; see [Frontend slot providers](#frontend-slot-providers). The first entry by `priority` whose `slotProviders` has a function under its `id` supplies Recommended. Called only with a profile; its `restrict` narrows to the target only and adds no watch condition, so the provider decides which videos the viewer has watched. **See all** opens the core page `/drive/{drive}/apps/video/shelf?entry={id}&slot=recommended` when that entry also has a page provider (below), and is absent otherwise |
| `video-discover-shelves` | Video app, **Discover** face, one shelf per entry between Recommended and New | A provider slot, with or without a profile. Each entry's provider supplies one shelf, in `priority` order. `i18n_key` (or `label`) titles it. **See all** opens the core page `/drive/{drive}/apps/video/shelf?entry={id}` when the entry has a page provider (below), otherwise the entry's `href` relative to `/drive/{drive}/`, and is absent when it has neither |
| `sidebar-sections` | Sidebar, end of the library section | No props |
| `dashboard-widgets` | Admin dashboard (`/admin`) | No props. Cards |
| `dashboard-alerts` | Admin dashboard, above the drive cards | No props. For something an operator must see first. Render nothing when nothing is wrong: the host draws no wrapper |
| `admin-settings-sections` | **Settings** → **System** tab, after the core sections | No props |
| `admin-intelligence-sections` | **Settings** → **Intelligence** tab. The tab exists only while this slot has entries | No props |

### Naming a slot entry in the reader's language

A manifest is not a translation catalogue, so a `label` written there shows
in English. Add `i18n_key`:

```json
{ "id": "transcript", "label": "Transcript", "priority": 10,
  "i18n_key": "intelligence.slots.transcript" }
```

The key is resolved against the merged catalogue and belongs in your addon's
`frontend/messages/{ja,en}.json`, never in core's `messages-core/`
(`.claude/rules/frontend-conventions.md`). Keep `label`: it is shown when
there is no key or the key does not resolve. The backend passes the field
through, so no core change is needed.

An `inspector-tabs` entry must declare `i18n_key`: its label is the tab
button, and falling back to the English `label` in a Japanese strip is the
failure the field exists to prevent.

### Occupying the `player-side` slot

One entry is one panel. Where it is drawn belongs to the core:

- On the canonical page in a wide form, and on the collection surface: a panel
  under the player, with a toggle in the row above it. Up to two panels are
  shown, in the panel list's order.
- In the stacked inspector and on the phone sheet: a tab, in the panel list's
  order.

Besides the file props it receives:

| Prop | Meaning |
|---|---|
| `fillHeight: boolean` | Fill the height you are given as a flex item and scroll inside yourself. Do not use `h-full`: the budget is a `max-height`, and a percentage height against it resolves to `auto`, so the list lays out at full length and is clipped. |
| `labelledByHost: boolean` | The panel card or the tab already shows your name; drop your own title when `true`. |
| `onAvailability: (available: boolean) => void` | Report whether you have anything for this file. |
| `active: boolean` | `true` while your panel is shown under the player, or while your tab is the selected tab of an open inspector or a raised phone sheet. `false` otherwise. |

Treat every one of these as optional: a placement, or a reader who has turned
nothing on, may not pass them. An entry that reads none of them keeps working:
it is mounted, listed when silent, and shown when on.

In a narrow form your list grows to full length and the host scrolls it; a
`scrollTo` on your list does nothing. The host marks that scroller with
`data-inspector-scroller` and sets `--inspector-sticky-top` on the inspector
root to the height of its pinned tab strip.

- Find the scroller with `element.closest("[data-inspector-scroller]")`.
  When there is one, scroll it, treat its top `--inspector-sticky-top`
  pixels (read with `getComputedStyle` on your element) as covered, and
  listen for `wheel` / `touchmove` on it. It is shared with the other tabs,
  so ignore those events while your panel is inside a `[hidden]` ancestor.
- When there is none, scroll only your own list. Do not scroll an ancestor
  that overflows: on the file page it can be the canvas holding the video.
- Pin your own headers with `position: sticky; top: var(--inspector-sticky-top, 0px)`
  and a `z-index` below `10`, so they sit under the tab strip.

`onAvailability` keeps a panel off files it has nothing for.

- Call it with `false` when you mount, before your fetch settles, and with
  `true` when you find something. Never calling it means available.
- Answering `false` does not unmount you: your toggle and panel are hidden, so
  you can answer `true` later.
- The answer is per file. The core forgets it when the file changes but
  cannot tell which file an in-flight request was for; drop stale responses
  yourself.
- If every entry answers `false`, the row has no toggle. The core still draws
  it for `file-preview-actions` entries, and not at all when there are none.

**Ids.** An entry whose id equals a core panel id (`active-summary`,
`chapters`) or a core tab id (`info`, `find`, `pages`, `chapters`, `related`) is
not mounted; the core's own item is kept. An entry whose id is also a
`file-detail-sections` entry is drawn only as the panel on a player file, and
only in that slot on a file without a player.

### Occupying the `inspector-tabs` slot

One entry is one tab on any file page that has an inspector: a PDF, an EPUB,
media, a Markdown note or the HTML preview. The collection surface has no
inspector and draws no `inspector-tabs` entry.

The entry receives the same `fillHeight`, `labelledByHost` and `onAvailability`
as a [player-side](#occupying-the-player-side-slot) entry, and must declare an
`i18n_key` for its tab label. The tab is drawn after the core tabs and, in a
narrow form, after the panels' tabs.

- **Silence means unavailable.** Unlike `player-side`, an entry that has not
  called `onAvailability` gets no tab button. Report `false` when you mount,
  before your fetch settles, and `true` once you have something for this file.
- Reporting `false` keeps you mounted and takes only the button away, so you
  can report `true` later.
- Availability, tab ids and DOM ids are keyed by slot and entry id. An entry
  may share an id with a `player-side` entry or a core tab without taking its
  button or panel.

### Occupying the `document-side` slot

One entry is one inspector tab on the **file page of a file without a
player**: a PDF, an EPUB, an archive, an image, a text preview, an Office
excerpt, a Markdown file shown without the editor, and the no-preview card.
Player files, the Markdown document layout and the collection surface draw no
`document-side` entry. The tab is drawn after the core tabs (Find, Pages) and
before **Related**; several entries sort by `priority`.

The manifest entry is `{ "id", "component", "i18n_key", "priority"?, "wide"? }`.
`i18n_key` is required, for the same reason as `inspector-tabs`.

Besides the file props it receives:

| Prop | Meaning |
|---|---|
| `fillHeight: boolean` | Fill the bounded height you are given as a flex column and scroll inside yourself, as for [`player-side`](#occupying-the-player-side-slot). |
| `labelledByHost: boolean` | The tab already shows your name; drop your own title when `true`. |
| `onAvailability: (available: boolean) => void` | Report whether you have anything for this file. Silence means unavailable, as for `inspector-tabs`: only `true` gives you a button. |
| `active: boolean` | `true` only while your tab is the selected one. Turn window-level keys off when it is `false`. |
| `select(): void` | Selects your tab. An unlisted entry's call does nothing, so report `true` first — reporting and selecting in the same handler works. On a phone it also raises the sheet to its half snap. |
| `openInViewer({ fileId, page?, section? }): boolean` | Ask the open viewer to move before you navigate. It answers `true` and moves the viewer in place when `fileId` is the open file and that viewer has a controller (a PDF lands on the page, an EPUB at the section); on a phone it also lowers the sheet. It answers `false` for another file, on a kind with no controller, and on the collection surface, which does not pass it — then navigate as before. |

- **`wide: true` on the entry** widens the inspector while your tab is
  selected in the `beside` form: `max(40% of the row, 512px)`. It is read on
  this slot only and ignored on every other.
- Availability, tab and DOM ids are keyed by slot: `document-side:<id>`. An
  id may equal a core tab id or another slot's entry without taking its
  button.
- An id registered here is not drawn from `file-detail-sections` on such a
  file; keep it out of that slot rather than letting it appear twice.

### Moving the open viewer and lowering the sheet

Two more file props are for controls that act on the page rather than on the
file:

| Prop | Meaning |
|---|---|
| `documentController: { goTo(location) } \| null` | Non-null while the PDF viewer is mounted or the EPUB reader has finished opening, and `null` otherwise and after it unmounts. `goTo({ page })` on a PDF lands where the **Pages** panel lands and does nothing for a page out of range. `goTo({ section })` on an EPUB moves to the start of that spine section, the 1-based numbering `?section=` uses, and writes no reading progress; an out-of-range section does nothing. `{ page }` on an EPUB and `{ section }` on a PDF do nothing. Its identity changes only when the viewer mounts, becomes ready or unmounts. |
| `lowerInspector(): void` | A stable function. On a phone with the inspector sheet at half or full height it drops the sheet to its bar; at the bar, closed, or on desktop it does nothing. Use it after moving the viewer, so the page underneath becomes visible. |

### Contributing to the Related tab

- Move an entry here from `file-detail-sections`. An entry left in both
  slots renders in both places.
- The **Related** tab is listed whenever any addon has a `file-relations`
  entry, whether or not your entry has anything for this file. A section that
  is only ever a placeholder does not belong here; a collapsed control that
  computes when opened does. Render nothing for a file your entry does not
  apply to.
- Draw a label styled like the core's section labels
  (`text-xs font-medium text-text-muted`, no card, no glyph; see
  `DESIGN.md` → *The Related tab*). The core pads the slot.

### Contributing to the file action row

`file-detail-actions` sits in the row with the like, favourite and trust
controls, before the `[...]` menu. The row wraps, and it is also drawn in the
narrow Markdown inspector and on a phone. An entry must:

- Bring its own trigger. The host draws no wrapper, label or separator.
- Take no fixed width or height.
- Keep a 44px tap target on a coarse pointer, on the control itself. The
  host grows only the row's direct children on a coarse pointer, so a trigger
  wrapped in your own element (for a popover, say) stays small. Give the
  control its own `pointer-coarse:h-11 pointer-coarse:w-11` and, if it has no
  `display`, `inline-flex items-center justify-center`.
- Render nothing when it has nothing for this file.

### Contributing to the file actions menu

`file-actions-menu` is hosted by a transient popup. Besides the file props an
entry receives two callbacks. `onRequestClose` and `onDialogOpenChange` are
reserved: the host sets them after the file props, so an entry cannot
override them.

| Prop | Type | Meaning |
|---|---|---|
| `onDialogOpenChange` | `(open: boolean) => void` | Tell the host a dialog of yours is open. While it is, the menu does not close on an outside click or Escape. |
| `onRequestClose` | `() => void` | Ask the host to close the menu. |

Do not close the menu when you open a dialog: closing it unmounts your
entry and the dialog with it.

1. On click: open your dialog and call `onDialogOpenChange(true)`.
2. On dismiss: call `onDialogOpenChange(false)`, then `onRequestClose()`.

The host clears the flag whenever the menu closes, so a missed step 2 does
not leave the menu stuck.

- Render `ActionMenuItem` rows directly (a fragment for several), from
  `@/components/ActionMenuItem`: `{ icon, label, onClick, disabled?, danger?, active? }`.
  Wrapping them in your own element breaks the `menu` → `menuitem`
  relationship.
- Portal dialogs out of the menu at `z-50` (the modal tier in
  `DESIGN.md` → *Layering*), into `useDialogPortalTarget()`, not
  `document.body`:

  ```tsx
  import { useDialogPortalTarget } from "@/components/DialogPortal";

  const host = useDialogPortalTarget();
  if (!open || !host) return null;
  return createPortal(<YourDialog />, host);
  ```

  On a phone the menu lives in a modal bottom sheet, which makes anything
  portalled beside it inert. The hook returns a node inside the sheet there,
  and `document.body` elsewhere.
- The menu is narrow and clips overflow. Keep labels short, and put larger
  content in a dialog rather than a nested popover.
- Return `null` when the entry does not apply. The host drops the separator
  when the slot is empty.

### Offering an action to the file "AI" menu

The intelligence addon draws an **AI** menu in the file action row. Any addon
can add an entry to it from a component already mounted on the file page,
through `@/lib/fileAiActions`:

```tsx
import { useOfferFileAiAction } from "@/lib/fileAiActions";

useOfferFileAiAction({
  fileId,
  id: "your_addon.action",   // unique across addons; prefix it with your addon
  label: t("yourLabel"),     // already translated
  icon: SomeLucideIcon,
  order: 100,                // ascending; intelligence uses 10-50
  active: true,              // offered while true
  busy: requestInFlight,     // disables the entry and pulses the AI icon
  run: handleRun,
});
```

- Call it above your component's early returns, so the offer exists before
  your data has loaded.
- The menu closes when an entry is chosen. Report the outcome with a toast
  (`useToast`) or in your own component, not in the menu.
- Set `busy` only while your request is in flight; a `busy` that never clears
  leaves the icon pulsing until the page reloads.
- With no intelligence addon installed there is no menu, and the offer is not
  shown anywhere.

### Contributing to the add menu

`folder-actions-menu` follows the file actions menu's contract: render
`ActionMenuItem` rows directly, and the same dialog sequence applies. The host
owns the menu container, the separator and the styling.

| Prop | Type | Meaning |
|---|---|---|
| `drive` | `string` | The drive being browsed. |
| `surface` | `"home" \| "library"` | The drive's Home, or Library (the drive root or a folder). |
| `path` | `string` | Where the entry writes, drive-relative: the folder in Library, `""` at the root and always `""` on Home. |
| `fileIds` | `string[]` | The files the Library listing holds. Always `[]` on Home. |
| `onRequestClose` | `() => void` | Reserved, as in the file actions menu. |
| `onDialogOpenChange` | `(open: boolean) => void` | Reserved, as in the file actions menu. |

With no entries the host draws nothing, not even the separator.

### Contributing to the folder `…` menu

`folder-bulk-actions-menu` takes the same rows and reserved props as
[the add menu](#contributing-to-the-add-menu). The add menu puts something
into the folder; this one acts on the files already listed.

| Prop | Type | Meaning |
|---|---|---|
| `drive` | `string` | The drive being browsed. |
| `surface` | `"library"` | Always Library; Home has no `…` menu. |
| `path` | `string` | The folder, drive-relative; `""` at the root. |
| `fileIds` | `string[]` | The files the listing has loaded, which part-way down a long folder is not the whole folder. |
| `onRequestClose` | `() => void` | Reserved. |
| `onDialogOpenChange` | `(open: boolean) => void` | Reserved. |

The slot is shown only on a folder or the drive root, not on search results,
a tag filter or a special view. Return `null` when there is nothing to act on;
the separator goes with it.

### Declaring slots

In `ADDON_META` or the manifest:

```json
"slots": {
    "file-detail-sections": [
        {"id": "suggested-tags", "label": "Suggested Tags", "priority": 20}
    ]
}
```

- `id`: unique within the addon; the key of the component in `slots.ts`.
- `label`: fallback display name. `i18n_key`: see above.
- `priority`: lower comes first (default 100).

### How the frontend renders slots

```tsx
import { AddonSlot } from "@/components/AddonSlot";

<AddonSlot id="file-detail-sections" props={{ fileId }} layout="stack" />
```

`layout` is `"stack"` (default) or `"tabs"`. `includeIds` / `excludeIds`
narrow the entries by id. `AddonSlot` loads `slots.ts` from
`frontend/src/addons/{addonName}/` and renders the component registered
under each entry's `id`. A new slot needs a row in
[Available Slots](#available-slots).

### Frontend slot components

```typescript
// addons/{name}/frontend/slots.ts
import { lazy } from "react";

export const slotComponents = {
  "similar-files": lazy(() => import("./SimilarFilesSection")),
};
```

`slots.ts` is imported for every listed addon as soon as the catalogue loads,
so it is also the place for registrations that must run early, such as a
`.loft` player.

### Frontend slot providers

A slot entry can return data instead of a component. Beside `slotComponents`,
`slots.ts` may export `slotProviders`; the core draws the shelf with its own
cards, after narrowing the ids through its own filter for the app's target.

```typescript
// addons/{name}/frontend/slots.ts
import { listWatch } from "./api";

export const slotProviders = {
  "shelf-a": async ({ drive, limit, restrict }) => {
    const items = await listWatch(drive, { limit: 60 });
    return restrict(items.map((item) => item.id));
  },
};
```

A provider is `({ drive, limit, restrict }) => Promise<string[]>`, returning
ordered file ids, best first. It is found the same way as a component: the
slot's entries sorted by `priority`, then `addonName` → that addon's `slots.ts`
→ `slotProviders[entry.id]`. It shares the module cache with `AddonSlot`. An
entry whose module or function is missing is absent, as is one whose provider
rejects.

`restrict(ids)` calls the core shelves endpoint with the app's target and
returns the subset of `ids` that matched, in the order given. It sends at most
60 ids per request and returns `[]` without a request for an empty list. Only
ids that `restrict` returned may be drawn: an id the provider never passed
through it is dropped.

### Page providers

A `video-discover-shelves` entry may page instead of returning one list. A
`video-discover-recommended` entry may supply a page for its **See all** in the
same way. Export `slotPageProviders` beside `slotProviders`:

```typescript
// addons/{name}/frontend/slots.ts
import { listWatch } from "./api";

export const slotPageProviders = {
  "shelf-a": async ({ drive, locale, limit, cursor, restrict }) => {
    const page = await listWatch(drive, { limit, cursor, locale });
    const accepted = new Set(await restrict(page.items.map((item) => item.id)));
    return {
      items: page.items
        .filter((item) => accepted.has(item.id))
        .map((item) => ({ id: item.id, byline: `${item.channel} · ${item.date}` })),
      cursor: page.next, // an opaque string, or null at the end
    };
  },
};
```

A page provider is
`({ drive, locale, limit, cursor, restrict }) => Promise<{ items, cursor }>`:

| Argument | Meaning |
|---|---|
| `drive` | The drive, as for a list provider |
| `locale` | The viewer's UI locale, e.g. `"ja"`. Format the byline with it |
| `limit` | Items wanted: 12 on Discover, 60 on the core page. An answer may hold more: the core page draws every accepted item, while Discover cuts the first page to 12 |
| `cursor` | `null` for the first page; afterwards exactly the string the previous answer returned |
| `restrict` | The same filter a list provider receives |

`items` is ordered, best first. Each item is `{ id, byline? }`: `byline` is
drawn as one muted, truncated line under the card's title (a channel name and
publish date, say), as text and never as HTML. The core draws it only when it is
a non-empty string; it does not parse, translate or format it. A reader sees it
on Discover and on the core page.

Two requirements:

- **Fill the page.** Keep reading your source until you hold at least `limit`
  restricted items or the source ends, so that a page is short only at the end.
  You may answer with more than that; the core page never cuts an answer, while
  Discover draws only its first 12 items.
- **Never repeat an earlier item.** Use a keyset cursor (the last item's sort
  key and id, say), not an offset over a list that grows. The core stops at a
  page that adds nothing new, whatever cursor it returns, so a cursor that
  repeats items ends the list early.

Only a non-empty string cursor continues; `null`, `undefined`, an empty string
or any other value means there is no further page. The core drops an item that
is not an object or whose `id` is not a non-empty string, and draws the rest of
the page; an answer whose `items` is not an array counts as rejected.

The page provider is found like the list provider: the entry's `addonName` →
that addon's `slots.ts` → `slotPageProviders[entry.id]`. For
`video-discover-shelves` it is consulted on Discover and by the core page. For
`video-discover-recommended` it is consulted only by the core page that **See
all** opens, `/drive/{drive}/apps/video/shelf?entry={id}&slot=recommended`,
which asks with the same target-only restrict as Discover, without a watch
condition; Discover itself never calls it. A list provider receives no `locale`. On
Discover a page provider is called with `cursor: null` and `limit: 12`, and its
cursor is not followed. The entry's **See all** opens the core page; a module
that fails to import counts as having no page provider, and for
`video-discover-shelves` the list provider is tried next.

### Item actions on Recommended cards

A `video-discover-recommended` entry may attach actions to the cards the video
app draws for it, on Discover's **Recommended** shelf and on its **See all** page.
Export `slotItemActions` beside `slotProviders`, keyed by the entry id:

```typescript
// addons/{name}/frontend/slots.ts
import { Ban } from "lucide-react";
import { markNotInterested, clearNotInterested } from "./api";

export const slotItemActions = {
  pickup: ({ drive, locale, t }) => [
    {
      id: "not-interested",
      label: t("myAddon.notInterested"),
      icon: Ban,
      run: async (fileId) => {
        await markNotInterested(drive, fileId, locale);
        return {
          message: t("myAddon.removed"),
          undo: () => clearNotInterested(drive, fileId),
        };
      },
    },
  ],
};
```

A factory is `({ drive, locale, t }) => ShelfItemAction[]`:

| Argument | Meaning |
|---|---|
| `drive` | The drive the cards belong to |
| `locale` | The viewer's UI locale, e.g. `"ja"` |
| `t` | The core's translator over the merged catalogue, so the addon's own keys resolve |

An action is `{ id, label, icon?, run }`. `label` is drawn as given. `icon` is a
component drawn at 14px; omit it and the row keeps an empty 14px slot.
`run(fileId)` must resolve with `{ message, undo? }`:

- A string `message` is shown in the core's success toast, with an Undo action
  when `undo` is a function. On that resolution the card leaves the shelf at
  once.
- `undo()` is called when the viewer chooses Undo. The card returns only when it
  resolves, at the position it left; a rejection shows the core's save-failed
  toast and leaves the card removed.
- A rejection, or a resolution without a string `message`, leaves the card where
  it is and shows the core's save-failed toast.

The core reads item actions only for `video-discover-recommended` entries, and
only with a profile set. The card's right-click / 500 ms long-press menu draws
the valid actions first, then one divider, then the shared file menu. A factory
that is missing, throws or returns anything but an array gives the card the file
menu without action rows or divider. Within the array, an element without a
string `id` and `label` or a function `run`, and a repeated `id`, is dropped on
its own.

### Leading rows in the shared file menu

An addon that draws `CarouselSection` or `FileGrid` (either layout) passes
`extraMenuItems(file)` to put its own rows above the shared file menu's rows:

```tsx
<CarouselSection
  title={t("pickup")}
  files={files}
  loading={loading}
  extraMenuItems={(file) => [
    {
      id: "not-interested",
      label: t("notInterested"),
      icon: Ban,
      onSelect: () => markNotInterested(file.id),
      disabled: pending.has(file.id),
    },
  ]}
/>
```

A row is `{ id, label, icon, onSelect, disabled? }`. The rows come first, then one
divider, then the menu's own rows. The core only invokes `onSelect`; it does not
await it, catch it, or show a toast for it, so the addon owns the pending state,
the toast and the failure. Without `extraMenuItems` the menu draws exactly its
own rows and no divider.

### The app card menu on a `FileGrid`

An addon that draws `FileGrid` for an app (as Photo Diary does) passes
`appCardMenu` to give its cards the menu the Video and Reading cards have. The menu
gains **Open in new tab**, which opens the card's own link
(`fileLinkHref(file, sortQuery)`). Every row acts in the click that chooses it. The
card's text cannot be selected, so a long press on a touch device opens the menu
without starting a selection. The prop is off by default, and the core grids (folder,
collection, right pane) do not pass it. With `selectable` the cards still open no
menu.

### `FileContextMenu` action callbacks

`FileContextMenu` also takes three optional callbacks: `onTrashed(file)`,
`onRenamed(file)` and `onMoved(file)`. Each is called once after its request
succeeds, before `onUpdate`, and not at all when the request fails. A caller that
passes none behaves as before.

### Registering a `.loft` player

A `.loft` file stores an external URL and a `provider` name. To play a
provider's URLs:

- Backend (in-process): `register_provider(name, pattern)` from
  `app.services.provider_registry` maps URLs to the name. Unknown URLs get
  `generic`.
- Frontend: `registerLoftPlayer(name, Component)` from
  `@/components/loft/playerRegistry`, imported from `slots.ts`. The component
  receives `LoftEmbedProps` (`frontend/src/components/loft/types.ts`). The
  name `generic` is reserved; it renders a link card.
  An embed that cannot play its URL (no video id in it, or the provider's
  player failed to load) renders `GenericLinkCard` from
  `@/components/loft/GenericLinkCard` with the props it received, rather than
  nothing.

`addons/media_import` registers YouTube and Vimeo this way.

`LoftEmbedProps` carries one optional capability for drawing over the picture.
`pictureOverlay` is a node the core passes to every embed, without knowing the
provider. An embed that supports it renders the node inside its own full-screen
frame, filling the box its picture is drawn in (for YouTube, the iframe's box,
which becomes the full-screen box), above the iframe. In the Litloft-UI mode the
node sits under the embed's own controls, gesture overlay and poster; when the
provider draws its controls inside the picture (the YouTube-UI mode) the node
sits over the iframe and so over those controls. The embed adds no wrapper that
takes pointer events, and it does not re-create the iframe when the node
changes. An embed that ignores the prop renders exactly as before.

An addon that relays a provider's media through its own backend can render the
core video player instead of an embed. Import `VideoPlayer` from
`@/components/VideoPlayer` and pass `videoId={fileId}`, `src` set to the
addon's own stream URL (`/api/addons/<name>/files/<fileId>/stream`, not
`LoftEmbedProps.url`), `onError`, and from `LoftEmbedProps` the `initialTime`,
`duration={durationHint}`, `onEnded`, `onMediaController` and `posterUrl`; set
`title` and `subtitleText` from `mediaSessionMetadata?.title` and
`mediaSessionMetadata?.artist`. Do not render `pictureOverlay`: the player
draws the core find overlay itself. A request to that stream path bypasses the
Next.js rewrite and goes straight to the backend, so the route must be an
in-process router: it loads the file by id, calls `check_drive_access`, and
answers 404 for a locked or unknown drive and for a trashed file, and 410 or 404
for a missing one. Core does not apply the addon's per-drive policy to an
in-process route, so whether the route honours it is the addon's decision.
Independent-service addons are not a supported `src`: their proxied streams are
cut at 600 s of wall time, which ends a long video mid-play.

### Opening Quick Note

An addon that offers "write a note" can open the core Quick Note panel, the
same one the header button and `N` open.

```typescript
import { useQuickNote } from "@/components/quick-note";

const quickNote = useQuickNote();
quickNote.open({ drive, folder });
```

| Option | Type | Meaning |
|---|---|---|
| `drive` | `string` (optional) | Drive to preselect, if the viewer can reach it; otherwise the panel chooses as usual. |
| `folder` | `string` (optional) | Drive-relative folder to preselect with that drive; `""` is the root. Ignored without a usable `drive`; replaced by the drive's remembered Quick Note folder when missing or invalid. |

- Opening creates nothing. A file exists only after **Save** or
  **Save and open**.
- The preselection applies to that opening only.
- `open` does nothing while the panel is open, or outside the app shell.
- **Save and open** opens the new file with `edit=1`, which starts an editor
  where one is installed.

### Scoping the search modal

The header search modal (`Cmd/Ctrl+K`) can be opened narrowed to one kind of
file. The label, the kind and the see-all destination come from you.

```typescript
import {
  useGlobalSearch,
  useSearchScope,
  type SearchScope,
} from "@/components/search/GlobalSearchProvider";

const scope: SearchScope = {
  label: t("notes"),
  type: "text",
  seeAllHref: (query) => `/drive/${encodeURIComponent(drive)}/my-list?q=${encodeURIComponent(query)}`,
};

useSearchScope(isRelevant ? scope : null); // the modal is scoped while this is mounted
useGlobalSearch().open();                    // open it now, in that scope
```

| Field | Type | Meaning |
|---|---|---|
| `label` | `string` | Shown in the chip before the query and in the see-all link; pass it translated. |
| `type` | `FileKind` | The kind the name search is narrowed to (the listing's `type` values). |
| `seeAllHref` | `(query: string) => string` (optional) | Where the see-all link and `Enter` with no highlighted row go. The query is trimmed and not encoded. Without it, both go to the core search page. |

- `useSearchScope(scope)` applies while the calling component is mounted, to
  `Cmd/Ctrl+K`, the header button, `open()` and an already open modal. If the
  component unmounts while the modal is open, the scope is removed and the
  query runs unscoped. `null` registers nothing. With two registrations, the
  later one wins until it unmounts. Keep the object stable (`useMemo`); a new
  object replaces the registered one.
- `open()` does nothing while the modal is open, or outside the app shell.
- A scoped search runs the name search with `type` and no semantic search,
  and lists recently opened files of that kind only. The viewer can remove the
  scope (`×`, or `Backspace` in an empty field).
- Results stay in the current drive.

---

## Drawing the app header and Target on an addon page

The built-in apps share one header: the app's icon and title, a scope line
naming the drive and the item count, a **Target** menu that narrows the app to
one of the drive's collections or Smart Collections, and a tabs row. An addon
page draws the same header, with its own app key.

```tsx
// addons/{name}/frontend/Page.tsx — the parts that touch the target
import { useCallback } from "react";
import type { TargetMenuProps } from "@/components/appshell/TargetMenu";
import { useLoad } from "@/components/appshell/useLoad";
import { useMemberTarget } from "@/components/appshell/useMemberTarget";
import { getCollections, getSmartFolders } from "@/lib/api";
import {
  parseAppTargetId,
  resolveAppTarget,
  resolveCollectionTarget,
} from "@/lib/appTarget";
import { readAppTarget, writeAppTarget, type AppKey } from "@/lib/appPrefs";
import { resolveMemberTarget } from "@/lib/memberTarget";
import type { FileKind } from "@/types";

const APP: AppKey = { addon: "<name>" }; // the addon's own name
const BASE_KINDS: readonly FileKind[] = ["image"]; // the kinds the page lists

// `useLoad` requests again whenever its loader changes, so keep each one stable.
const loadFolders = useCallback(() => getSmartFolders(drive), [drive]);
const { state: folders, retry: retryFolders } = useLoad(loadFolders);
const loadCollections = useCallback(() => getCollections(drive), [drive]);
const { state: collections, retry: retryCollections } = useLoad(loadCollections);
// "default", a Smart Collection id, or "collection:<id>".
const savedId = readAppTarget(drive, APP);
const saved = parseAppTargetId(savedId);

const folder =
  saved.kind === "smart" && folders.status === "loaded"
    ? (folders.data.find((candidate) => candidate.id === saved.id) ?? null)
    : null;
const collection =
  saved.kind === "collection" && collections.status === "loaded"
    ? (collections.data.find((candidate) => candidate.id === saved.id) ?? null)
    : null;

// The conditions a listing target adds: a collection's, or a Smart Collection's.
const target =
  collection !== null
    ? resolveCollectionTarget(collection, BASE_KINDS)
    : resolveAppTarget(folder, BASE_KINDS);

// Some Smart Collections are member targets instead: send `evaluation.fileIds`
// rather than `target.params`.
const member = resolveMemberTarget(folder, BASE_KINDS);
const { evaluation } = useMemberTarget(drive, folder, member);

// `AppHeader` takes this as its `target`; keep the chosen id in state.
const targetProps: TargetMenuProps = {
  drive,
  app: APP,
  name: targetName, // the chosen target's name, null while looked up
  folders,
  collections: { list: collections, retry: retryCollections },
  selectedId: savedId,
  currentCount: count,
  label: t("target"), // "Target"
  defaultLabel: t("allPhotos"),
  unavailableLabel: t("unavailableAsTarget"),
  defaultTargetTypes: BASE_KINDS,
  // A member target can be chosen whatever else its query holds.
  isUsable: (candidate) =>
    resolveAppTarget(candidate, BASE_KINDS).usable ||
    resolveMemberTarget(candidate, BASE_KINDS) !== null,
  onChoose: (id) => {
    setSelectedId(id);
    writeAppTarget(drive, APP, id);
  },
  onRetryFolders: retryFolders,
};
```

| Name | Import from |
|---|---|
| `AppHeader`, `AppHeaderProps` | `@/components/appshell/AppHeader` |
| `TargetMenuProps` | `@/components/appshell/TargetMenu` |
| `AppKey`, `readAppTarget`, `writeAppTarget` | `@/lib/appPrefs` |
| `readTargetView`, `writeTargetView`, `readLegacyGroup`, `TargetView` | `@/lib/appPrefs` |
| `GroupMenu`, `SortMenu`, `LibraryControlRow`, `ViewMenuOption` | `@/components/appshell/ViewMenus` |
| `FilterMenus`, `FilterMenuOption`, `FilterMenuState`, `FilterMenusProps` | `@/components/appshell/FilterMenus` |
| `NameFilter`, `NameFilterProps` | `@/components/appshell/NameFilter` |
| `getTagCounts`, `getTagCountsWithFileIds` | `@/lib/api` |
| `formatMonth`, `isMonthKey` | `@/lib/formatMonth` |
| `resolveAppTarget`, `resolveCollectionTarget`, `parseAppTargetId`, `collectionTargetId`, `AppTarget`, `AppTargetParams` | `@/lib/appTarget` |
| `useLoad`, `LoadState` | `@/components/appshell/useLoad` |
| `getSmartFolders`, `getCollections` | `@/lib/api` |
| `PageTabs` | `@/components/PageTabs` |
| `SmartFolder` | `@/types/smartFolder` |
| `FileKind` | `@/types` |

`AppHeader` takes two optional slots beside the Target:

- `actions`: view controls. From `sm` they sit before the Target; below `sm`
  they are a row after the tabs.
- `primaryAction`: the page's one main action (a "New" button, for example).
  From `sm` it follows the Target on the title row; below `sm` it is a
  full-width row after the tabs and after `actions`. It is drawn only when the
  header has a Target.

`TargetMenuProps.defaultTargetExcludeOrigin` is optional. When set, the default
target's count in the menu leaves out files of that `origin`; when absent, every
origin is counted. Pass the same origin the page's own listing excludes, so the
menu and the page agree.
`TargetMenuProps.defaultTargetOrigin` is its counterpart: when set, the count
covers only files of that `origin`; it may be combined with the exclude prop.

`TargetMenuProps.homeEntry` is optional and names the key of this app's own
entry in the drive's Home row: the addon name, or `<addon name>/<path>` for a
manifest entry that has a `path`. With it, and a Target other than the default
in force, the menu shows **Put on Home** / **Remove from Home** after the
separator and before **Manage…**. Put on Home stores
`{kind: "app_target", app: <homeEntry>, id: <Target id>, on_home: true}`; the
tile then links to this entry's href followed by `?target=<id>`.

Read `target` on the app's root route only and remove it with
`router.replace`: hold every listing, shelf, count and tag-counts request until
the id resolves to a usable Target, then save it as the app's Target exactly as
a menu choice does. An id the page cannot use (`default`, an empty value, a
Target missing from the list, a failed list) leaves the saved Target in force,
writes nothing, and is removed from the URL too. The shelf and other routes
leave `target` alone.

### The app key and its storage keys

`TargetMenuProps.app` and the target helpers take an `AppKey`: a built-in app
id (`"video"`, `"reading"`), or `{ addon: "<name>" }` where `<name>` is the
addon's own name, `^[a-z][a-z0-9_-]*$` — the rule the loader already applied
before a page can call this. The name is used as written: nothing checks or
encodes it.

`readAppTarget(drive, app)` reads `"default"`, a Smart Collection id, or —
once the page passes `collections` to the menu — `collection:<id>`. A bare id
always means a Smart Collection. `writeAppTarget(drive, app, id)` saves a
choice. Both use the keys below, with `<d>` = `encodeURIComponent(drive)`:

| App key | Target | Shown set |
|---|---|---|
| `"video"` | `litloft.videoApp.target.<d>` | `litloft.videoApp.targets.<d>` |
| `"reading"` | `litloft.readingApp.target.<d>` | `litloft.readingApp.targets.<d>` |
| `{ addon: "<name>" }` | `litloft.addon.<name>.target.<d>` | `litloft.addon.<name>.targets.<d>` |

- An addon's keys sit under `litloft.addon.<name>.`, apart from every built-in
  key: a name never reaches Video's or Reading's target or shown set.
- An empty stored value, and a read that storage refuses, give `"default"`. A
  write that storage refuses is dropped, and the open page keeps its choice.
- The saved id is not checked against the drive's folders. Fall back to the
  default target when the folder is gone or unusable and keep the saved id, as
  the built-in apps do.

### Remembering the view per Target

An app that has a grouping and a sort keeps them per Target with the same store the
built-in apps use. `readTargetView(app, drive, targetId)` answers `{ group?, sort? }`,
and `writeTargetView(app, drive, targetId, change)` merges one field into that Target's
entry and leaves every other entry alone. Both use one JSON object from target id to
view, under `litloft.<app>.view.<encodeURIComponent(drive)>` — or
`litloft.addon.<name>.view.<d>` for an addon. The target id is the one in force, not the
saved one: a saved Target that is gone or unusable reads and writes `default` while the
saved id stays stored. A key that cannot be parsed reads as `{}`, and the next write
replaces it with an object holding only the new entry.

Resolve the view in this order: a URL parameter where the page has one; the Target's
stored value if the app offers it in the current state; only for the default Target, the
app's old per-drive grouping from `readLegacyGroup(drive, app)` (read only, never
written); then the app's default. Keep the value chosen in this mount beside the stored
one so a failed write still shows the choice, and clear it on a drive or Target change.
Resolve it synchronously, before the page's first listing request.

`GroupMenu`, `SortMenu` and `LibraryControlRow` describe the shared controls: the menu
labels come from the `appView.groupBy` / `appView.sortBy` keys in the merged messages,
and each app passes its own options as `{ value, label }`. `SortMenu` takes `showLabel`,
default true. `formatMonth(key, locale)` formats a `YYYY-MM` month shelf title, and
`isMonthKey(key)` validates one.

`LibraryControlRow` takes the Library's filters as `filters` and its view menus as
children. Below `sm` the two groups stack, each a two-column grid, so one filter keeps the
left half and two share a row; from `sm` the filter group, a 20px gap and the view group
follow one another, and the view group wraps as a unit when the line is too narrow.

### The Library's tag and state filters

`FilterMenus` draws an outlined **Tag** menu and, when the caller passes one, an outlined
**State** menu. The caller owns the values and the requests:

```tsx
<FilterMenus
  tags={tags}                       // the chosen names, in choice order
  onToggle={(name) => toggle(name)}
  onClear={() => setTags([])}
  loadCandidates={(signal) => getTagCounts(drive, conditions, { signal })}
  conditionsKey={JSON.stringify(conditions)} // changes whenever the conditions do
  excludeTags={targetTagConditions} // the Target's own `tag` conditions
  state={{ options, value, onChange }} // or null for no state menu
  onViewerRejected={onViewerRejected}  // tag-counts answered `viewer_required`
/>
```

`loadCandidates` is the caller's own `tag-counts` request under every condition in force.
The menu asks once when it opens and again after each toggle, keeps its rows until a
reload answers, and drops any answer whose `conditionsKey` is no longer current. Its list
is the chosen tags first, each once and even at count 0, then the answer's other tags in
the answer's order, minus `excludeTags`; names are compared with `toLowerCase()`. The
search narrows the list on the client. A first load shows a skeleton, a failure shows
**Try again**, and a failed reload keeps the rows already drawn.

`getTagCounts(drive, params, options)` and `getTagCountsWithFileIds(drive, params, ids,
options)` call `GET /api/drives/{drive}/tag-counts` and its `POST .../query` form. `params`
carries the listing's filters plus `watch`, and the answer is `[{ name, count }]` in the
endpoint's order. Under a member Target, pass the members through
`AppRequests.tagCounts`, which is the POST form.

### The tab row's trailing slot and the name filter

`PageTabs` takes an optional `trailing` node. Without it the row renders exactly as before;
with it, the tabs keep their size in a non-wrapping row, and `trailing` fills what is left
of the row, outside the `nav` and its tablist. `AppTabs` passes it through.

```tsx
<AppTabs
  current="library"
  onSelect={setFace}
  // …
  trailing={<NameFilter value={name} onApply={setName} />}
/>
```

`NameFilter` is the name field. Its labels come from core `appFilters`, so a caller passes
no copy. `value` is the applied name; `onApply(name)` is called 300 ms after the last input
and at once on Enter, with the draft trimmed, cut to 200 UTF-16 code units and trimmed
again. `alwaysOpen` draws the field without the icon. `onLeavePending` receives a pending
name once when the part unmounts, and a change of `scopeKey` drops a pending apply instead.
On the Library it goes in `trailing`; on a page header, put it in `actions` before the sort.

### Resolving the chosen folder

`resolveAppTarget(folder, baseKinds)` turns the saved folder (`null` for the
default target) into the conditions to request:

- `{ usable: true, params }` — `params` holds the listing's `type` (always
  within `baseKinds`), plus `search`, `tag`, `folder`, `collection`,
  `favorite`, `liked` and `size` as the folder's query names them, and
  `exclude_tag`, `exclude_type`, `exclude_folder`, `exclude_collection`,
  `has_tag` and `has_collection` for a `-` or `has:` part. Spread the whole
  object into each of the page's requests so none of them is dropped.
- `{ usable: true, empty: true, params: null }` — no file of `baseKinds` can
  match, so nothing is requested.
- `{ usable: false, reason: "unsupported_part" }` — the query holds a duration
  part, a `modified:` part, or another part the listing has no parameter for.
  List the folder's row disabled and do not request it.

`baseKinds` is the kinds the page lists: non-empty, and every one a leaf kind
(`document` is the one kind that holds others). Either would silently widen or
empty every target, so the resolver throws instead of answering, and nothing
catches it: a page that passes such a list fails on its first render.

### Reading a saved target id

`parseAppTargetId(id)` says which kind of target a saved id names:
`{ kind: "default" }` for `"default"`, `{ kind: "collection", id }` for
`collection:<id>`, and `{ kind: "smart", id }` for anything else.
`collectionTargetId(collectionId)` builds the `collection:<id>` form, so the
two round-trip. Collection and Smart Collection ids are 12-character nanoids
with no `:`, so an id saved before a collection could be a target keeps its
meaning.

`resolveCollectionTarget(collection, baseKinds)` answers what a collection
target adds: `{ usable: true, params: { type: [...baseKinds], collection:
[collection.name] } }`, and nothing else — no `search`, `tag`, `folder`,
`size`, `duration`, `favorite` or `liked`. It takes the same `baseKinds` check
as `resolveAppTarget` and throws for the same lists. A collection is always
usable.

### Applying the target

Pass `params` to your own requests, keeping the target's own filters. On the
backend, `filtered_drive_files` (see [Core API surface for in-process
addons](#core-api-surface-for-in-process-addons)) answers as
`GET /api/drives/{drive}/files` does for the same parameters; narrow your own
query to the ids it selects.

For per-folder counts under the same filters, call
`GET /api/drives/{drive}/folder-counts` or
`POST /api/drives/{drive}/folder-counts/query` with the member ids, passing the
target's `params`; each `count` is the `total` the listing answers for the same
parameters plus `path=<that path>`.

### Members, the collection list and their states

A Smart Collection whose query has free text, or one with an exclusion or a
`has:` part beside a `duration:` the page cannot send itself, is a member
target: evaluate it and send the resulting ids instead of its query's
conditions.

| Name | Import from | Meaning |
|---|---|---|
| `resolveMemberTarget(folder, baseKinds, options?)` | `@/lib/memberTarget` | The `MemberTarget` (`{ id, kinds }`) of a Smart Collection with free text, or with an exclusion or `has:` and a `duration:` the page cannot send; `null` for one that resolves to listing parameters. `options.directDuration` (default `false`) is set by a page that sends `duration` itself. `kinds` stays within `baseKinds`, and is empty when none of them meet it. |
| `evaluateMemberTarget(drive, folder)` | `@/lib/memberTarget` | Evaluates the collection: `{ status: "ready", fileIds }`, `{ status: "failed" }`, or `{ status: "tooLarge" }`. |
| `MemberTarget`, `MemberEvaluation` | `@/lib/memberTarget` | The two types above. |
| `useMemberTarget(drive, folder, target)` | `@/components/appshell/useMemberTarget` | One evaluation for the life of the page, re-run on a target change and on `retry`; answers `{ evaluation, retry }`. |
| `MEMBER_ID_LIMIT` | `@/lib/inNameResolution` | The most ids one evaluation may send (10,000); more answers `tooLarge`. |
| `getCollections(drive)` | `@/lib/api` | The drive's collections, which the menu lists beside the Smart Collections. |
| `CollectionSummary` | `@/types` | A collection's id, name and counts, as `getCollections` returns them. |
| `RetryButton` | `@/components/appshell/RetryButton` | The retry control shown in place of a list or a body that failed. |
| `EmptyState` | `@/components/EmptyState` | The empty body; `variant="no-files"` is the plain one. |

A page that sends members to its own routes builds those requests itself: the
core's `appRequests` and `…WithFileIds` request functions are not part of this
surface.

---

## Core API surface for in-process addons

In-process addons share the Python process and import core modules.

### Allowed imports

| Module | What to use | Purpose |
|--------|-------------|---------|
| `app.config` | `DATA_DIR`, `load_drives()`, `get_drive_names()`, `get_drive_path()`, `is_addon_feature_enabled()` | Drive configuration and policy |
| `app.database` | `get_db`, `SessionLocal`, `Base` | DB sessions |
| `app.models` | `File`, `Tag`, `active_file_filter()`, … | Read-only queries |
| `app.auth` | `get_unlocked_groups`, `check_drive_access`, `filter_drives`, `require_admin`, `get_viewer_id` | Access control |
| `app.services.scanner` | `register_single_file()` | Register a new file |
| `app.services.fileops` | `replace_file_content()` | Replace a file's content, keeping its id |
| `app.services.chapters` | `normalise_chapters()`, `replace_chapters()` | Write a file's chapters |
| `app.services.provider_registry` | `register_provider()` | `.loft` providers |
| `app.services.ws` | `manager.broadcast()`, `broadcast_from_thread()` | Browser notifications |
| `app.services.event_hooks` | `emit()`, `emit_from_thread()` | Lifecycle events |
| `app.routers.drives` | `filtered_drive_files()` | The file listing's filters, to apply a target to your own query |
| `app.nanoid` | `generate_nanoid()` | IDs |

Always `import app.config as config`, never `from app.config import X`
(`.claude/rules/backend-conventions.md`).

### `filtered_drive_files`

The predicate `GET /api/drives/{drive}/files` and the shelves endpoint share,
so an addon applying a Smart Collection selects the same files the listing does.

```python
from app.models import File
from app.routers.drives import filtered_drive_files

query, normalized_search = filtered_drive_files(
    db,
    drive_name,
    path="",
    recursive=True,
    search=None,
    favorite=None,
    liked=None,
    tag=[],
    type=[],
    folder=[],
    collection=[],
    size=[],
    duration=[],
    exclude_tag=[],
    exclude_type=[],
    exclude_folder=[],
    exclude_collection=[],
    has_tag=None,
    has_collection=None,
    file_ids=None,
)
ids = {row[0] for row in query.with_entities(File.id)}
```

`filtered_drive_files(db, drive_name, *, path, recursive, search, favorite,
liked, tag, type, folder, collection, size, duration, modified, exclude_tag,
exclude_type, exclude_folder, exclude_collection, has_tag, has_collection,
file_ids)` answers with a
pair: `query` selects the drive's active files under those filters, with the
listing's meaning for each, and `normalized_search` is the NFC-normalised
search text, or `None` without a search. Narrow your own query to
`query.with_entities(File.id)`.

- `exclude_tag`, `exclude_type`, `exclude_folder` and `exclude_collection`
  are the listing's four exclusions with its meaning, and `has_tag` /
  `has_collection` its two presence booleans: a file carrying an excluded tag
  or kind, inside an excluded folder's subtree or in an excluded collection is
  dropped, and the booleans keep the files with or without a tag and in or out
  of a collection of this drive. Every condition is ANDed with the rest.
- `has_collection` and a non-empty `collections` or `exclude_collection`
  resolve only `drive_name`'s collections, so pass the drive they belong to.

- `file_ids` is the `in:` condition the listing takes in a POST body: a file
  passes when it is in one of the named `collection`s or its id is in
  `file_ids`; with no collection, only when its id is listed; `file_ids=[]`
  passes nothing through `in:`; every other condition still applies. `None`
  (the default) is the query without `in:`. The caller owns the cap: the core's
  routes pass at most 10,000 ids.
- The listing validates two inputs in FastAPI before calling it, so the caller
  owns them: `search` is at most 200 characters, and every `type` and
  `exclude_type` is a `FileKind` or `"markdown"`.
- Given those, it answers as the listing does, including `HTTPException(400)`
  for a `path` holding `..` or starting with `/`, and for a `folder`,
  `collection`, `exclude_folder`, `exclude_collection`, `size`, `duration` or
  `modified` that does not normalise. Pass it on from your route.
- Its `trust`, `origin` and `exclude_origin` parameters are not part of this
  surface.
- It filters by the drive it is given and does not check access itself: run
  your own drive check first (see [Drive context header](#drive-context-header-x-lit-drive)).

### `replace_file_content`

Put another file's bytes at a name in a file's folder, keeping the row and its
id — for an in-process addon that converts a `.loft` into the media file it
points at.

```python
from app.services.fileops import (
    ReplaceError, ReplaceNameTaken, ReplaceTargetChanged, replace_file_content,
)

row = replace_file_content(
    db,
    file_id,
    expected_file_path,   # the row's drive-relative file_path, as last read
    source,               # a finished regular file the backend can read
    "Title.mp4",
    sidecar_errors=errors,
)
```

- **It blocks** on the copy, the ffprobe runs, every running scan and the event
  listeners, so call it from a worker thread, never the event loop, with that
  thread's own session and nothing pending on it: the call starts with
  `db.rollback()` and commits on `db` itself.
- **It keeps** the id, its creation time, tags, comments, collection items,
  watch history, favourites and likes, its chapters and its thumbnail.
- **It updates** filename, path, title (when the name changed), size, hash,
  type, mime, duration, image dimensions and EXIF, the modification time and
  the chapter probe stamp. A row with no chapters gets the new media's, and a
  `thumbnail_path` that named no file is filled from the new content when its
  type has a generator.
- `source` stays yours: its bytes are copied, never moved, changed or deleted,
  on success or failure.
- **Errors** are `ReplaceError` (`code`, `detail`), `ReplaceTargetChanged` and
  `ReplaceNameTaken` (`code`, `detail`, `names`), never `HTTPException`.
  `ReplaceNameTaken` is raised only for a name a file holds on disk or an
  active row holds at the final path. Retry later only `copy_failed`,
  `write_failed`, `commit_failed` and `drive_unavailable`; `reversal_failed`,
  `backup_exists`, `sidecar_owner_change` and `unexpected` need a person.
  `ReplaceTargetChanged` means re-read the row before deciding anything.
- **Sidecars** are never moved, renamed, copied or deleted. The call is
  refused with `ReplaceError` code `sidecar_owner_change` (not retryable),
  changing nothing, when:
  - the stem changes while any sidecar file in the folder is owned under the
    old stem (by this row or another serving row sharing it);
  - the row owns a sidecar and the new type does not serve subtitles, checked
    again with the type the probe refines it to; or
  - the new name and type would make the row the owner of a sidecar file that
    another row or no row owned before.

  A same-stem replace leaves a `.vtt` beside the file served exactly as
  before. `sidecar_errors` is accepted for compatibility and is always left
  empty.
- **Events**: `files.moved` for a renaming replace, then `files.updated`, each
  with `{"file_ids": [file_id]}` and the drive, emitted after the commit.
- It performs no access control: check the viewer's drive access yourself, as
  for every `fileops` function.

### Rules

| Rule | Reason |
|------|--------|
| Prefix addon tables with the addon name (`myaddon_items`) | Avoid collisions |
| Do not INSERT/UPDATE/DELETE core tables directly; call core service functions | Keep core invariants |
| Reading core tables is fine | Query `File`, `Tag`, … |
| Do not change core model schemas | Core migrations must keep working |
| Create addon tables in `on_startup()` with `checkfirst=True` | Idempotent startup |

### Example: custom table

```python
# service.py
from sqlalchemy import Column, Integer, String
from app.database import Base

class MyAddonItem(Base):
    __tablename__ = "myaddon_items"
    id = Column(Integer, primary_key=True)
    name = Column(String, nullable=False)

def init_table():
    from app.database import engine
    MyAddonItem.__table__.create(bind=engine, checkfirst=True)
```

```python
# router.py
async def on_startup() -> None:
    init_table()
```

### WebSocket event naming

Name addon events `{addon_name}.{domain}.{verb}`, for example
`intelligence.detailed_summary.updated` with `{file_id, edited_at}`.

- Prefix with the addon name.
- Name the domain (`detailed_summary`, `transcript`), not a route.
- Use a past-tense verb (`updated`, `ready`, `failed`), not an HTTP method.
- Keep payloads small (`{file_id}`); the frontend refetches for details.

An in-process addon emits core-owned names (`files.*`) through
`event_hooks.emit()`, not `manager.broadcast()`; see
[reference/websocket-events.md](reference/websocket-events.md).

### Per-drive policy gating for state-mutating routes

Gate a route that changes addon state (generate, edit, revert) on its
feature, so turning the feature off stops writes with 404 before they reach
the addon. On a file route, keep the file check and add the feature as the
route field:

```json
{"path": "/files/{file_id}/chapter-suggestions/generate", "methods": ["POST"],
 "pre_check": {"type": "file_access", "param": "file_id"},
 "addon_feature": "chapter_suggestions"}
```

An `addon_feature` pre-check alone would replace the file check. Read-only
routes can use `file_access` alone, so data already stored stays visible
after the feature is turned off; the startup purge removes it eventually.

---

## Quick start

### In-process addon

```bash
# 1. Create the addon repository
mkdir -p addons/my-addon/backend addons/my-addon/frontend
touch addons/my-addon/backend/__init__.py

# 2. Write backend/router.py with `router` and ADDON_META
# 3. Write frontend components and frontend/slots.ts

# 4. Link it into the source tree for local development
./setup-addons.sh

# 5. Build and run
docker compose up -d --build
```

### External service addon

```bash
# 1. Create the addon repository
mkdir -p addons/my-service && cd addons/my-service
git init

# 2. Write the service (Dockerfile + app code)
# 3. Write manifest.json (scope, proxy routes, slots, event_hooks)
# 4. Commit in the addon repository

# 5. Add the container and its target_env variable to
#    docker-compose.override.yml (see "Docker Compose")
# 6. Optional: frontend components in addons/my-service/frontend/
# 7. With event_hooks, re-run configure.py so event-hooks.json is regenerated

# 8. Build and run, from the Litloft root
docker compose up -d --build
```

Nothing in the main repository changes except the submodule pointer when the
addon is added as a submodule.

### Verifying clean absence

Before shipping, check that removing the addon leaves nothing behind:

```bash
mv addons/my-service /tmp/
docker compose up -d --build
curl http://localhost:3000/api/addons/status | jq .   # the addon must not appear
# Load the UI: no sidebar row, no empty slots
mv /tmp/my-service addons/
docker compose up -d --build
```

If anything still refers to the addon, core code knows about it; move that
code into the addon.

### Where the addon's documentation goes

What a viewer or an operator needs (installation, settings, per-drive policy,
the HTTP API, troubleshooting) goes in `docs/addons/<name>.md` in this
repository, listed in [Addon overview](addons/overview.md), and is updated in
the same pull request as the change it describes. Those pages link to the user
guide and admin guide, which an addon repository cannot follow at the matching
version.

The addon's own `README.md` is the entry point for someone who lands on its
repository: what the addon is, that it needs Litloft, and links to its
`docs/addons/` page. Notes that only matter while developing the addon
(internals, evaluation harnesses) stay in the addon repository. Write both in
English.

---

## Extension-point changes

Core internals are reworked often; the surface listed in this guide is what an
addon, or a fork that carries its own addon, is meant to build on. When a change
breaks that surface, it gets a row here in the same pull request. Breaking means
an existing addon stops working or silently behaves differently:

- a slot id renamed or removed, or a prop a slot passes removed, renamed or
  given a different type or meaning;
- a manifest or `ADDON_META` field removed or reinterpreted;
- an Internal API endpoint removed, or its request or response shape changed;
- a name, prop or storage key shape in [Drawing the app header and Target on an
  addon page](#drawing-the-app-header-and-target-on-an-addon-page) removed,
  renamed or given another meaning;
- a name in [Core API surface for in-process addons](#core-api-surface-for-in-process-addons)
  removed or changed.

Adding a slot, a prop, a field or an endpoint is not breaking and gets no row.

| Date | What changed | What an addon does instead |
|---|---|---|
| 2026-11-25 | `AppTargetParams` and `VideoTargetParams` widened to carry a target's exclusions and `has:` values — `exclude_tag`, `exclude_type`, `exclude_folder`, `exclude_collection`, `has_tag`, `has_collection`, and `favorite` / `liked` as `false` — and a query with a negated or `has:` token is no longer `unsupported_part` | Spread the target's `params` into each request rather than copying named keys, so every exclusion reaches the listing |
| 2026-11-19 | Recommended's `restrict` no longer carries `watch=unwatched`; it narrows only to the app's target | A `video-discover-recommended` provider must leave out the videos the viewer has watched itself |
| 2026-11-18 | A new `document-side` slot; on the file page of a file without a player, an id that is a `document-side` entry is drawn only as that slot's tab and no longer from `file-detail-sections`, and the canvas no longer draws `detailed-summary` or the summary note for such a file | Register a document tab in `document-side` with an `i18n_key` and report its availability; do not expect `file-detail-sections` to draw it on those files |
| 2026-11-12 | `player-side` entries are panels under the player on the wide forms, not tabs beside it; the core chooses the placement, passes `active`, and no longer mounts an entry whose id collides with a core panel or tab id | Treat one entry as one panel, read `active` where it changes what you do, and rename any id that collides with `active-summary`, `chapters`, `info`, `find`, `pages` or `related` |
| 2026-11-12 | On the wide forms of a player file, `file-preview-actions` entries move from the player box to the trailing end of the panel-toggle row under the player | Draw inline buttons as before; do not position them relative to the player box |
| 2026-11-12 | `loft-metadata` entries move from beside the player into the inspector's **Info** tab, under the title, on the canonical file page; they stay under the player on the collection playback surface, which has no inspector | Draw the same panel as before; the host decides where it sits |
| 2026-11-12 | `navigation` may be a list of 1 to 4 objects, each with an optional `path` slug; a list entry can be dropped on its own, and the `newspaper` icon token was added | Existing single-object manifests are unchanged. To show more than one entrance, make `navigation` a list. |

## Existing addons

| Addon | Type | Scope | Page | Guide |
|-------|------|-------|------|-------|
| `cloud-sync` | In-process | `global` | none (dashboard widget and settings section; admin only) | [addons/cloud-sync.md](addons/cloud-sync.md) |
| `media_import` | In-process | `drive` | yes | [addons/media-import.md](addons/media-import.md) |
| `intelligence` | External service (port 8100) | `drive` | yes | [addons/intelligence.md](addons/intelligence.md) |
| `knowledge` | External service (port 8200) | `drive` | yes | [addons/knowledge.md](addons/knowledge.md) |

Installation, configuration and memory requirements are in each addon's
guide.

### UI slots provided

Slot entries each addon declares, for reference when designing your own.

| Addon | Slot | Entry IDs |
|-------|------|-----------|
| `intelligence` | `smart-collection-actions` | `smart-collection-ask` |
| `intelligence` | `search-results-top` | `scene-segments` |
| `intelligence` | `file-detail-sections` | `unverified-source`, `suggested-tags`, `suggested-chapters`, `summary`, `detailed-summary`, `visual-description` |
| `intelligence` | `file-relations` | `similar-files` |
| `intelligence` | `player-side` | `transcript`, `scenes`, `detailed-summary` |
| `intelligence` | `document-side` | `detailed-summary` |
| `intelligence` | `inspector-tabs` | `ask` |
| `intelligence` | `file-detail-actions` | `file-ai-actions` |
| `intelligence` | `file-actions-menu` | `index-details` |
| `intelligence` | `folder-bulk-actions-menu` | `folder-ai-actions` |
| `intelligence` | `video-discover-recommended` | `pickup` |
| `intelligence` | `dashboard-widgets` | `index-status` |
| `intelligence` | `dashboard-alerts` | `failed-jobs` |
| `intelligence` | `admin-intelligence-sections` | `admin-features`, `admin-llm`, `admin-embedding`, `admin-transcription`, `admin-rag` |
| `knowledge` | `file-detail-sections` | `knowledge-edit` |
| `knowledge` | `file-relations` | `knowledge-connections-link` |
| `knowledge` | `file-detail-actions` | `knowledge-media-capture`, `knowledge-note-search-scope` |
| `knowledge` | `file-actions-menu` | `knowledge-create-note`, `knowledge-version-history` |
| `knowledge` | `folder-actions-menu` | `knowledge-new-note`, `knowledge-clip-web-page` |
| `knowledge` | `document-viewer-actions` | `knowledge-media-capture` |
| `knowledge` | `header-actions` | `knowledge-capture-basket`, `knowledge-clip-notifier` |
| `knowledge` | `search-result-actions` | `knowledge-search-capture` |
| `knowledge` | `active-summary-view` | `knowledge-active-summary` |
| `media_import` | `loft-metadata` | `loft-metadata` |
| `media_import` | `folder-actions-menu` | `media-import-url` |
| `media_import` | `file-actions-menu` | `loft-refresh` |
| `media_import` | `video-discover-shelves` | `media-import-regular`, `media-import-feed` |
| `cloud-sync` | `dashboard-widgets`, `admin-settings-sections` | `cloud-sync`, `cloud-sync-settings` |
