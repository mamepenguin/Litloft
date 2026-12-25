import math
import re
from datetime import UTC, datetime
from typing import Any, Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    field_validator,
    model_serializer,
    model_validator,
)

from app.models import TRUST_TIERS
from app.services.chapters import ChapterRow, normalise_chapters
from app.services.thumbnail import versioned_thumbnail_url


class _UtcDateTimeMixin:
    """Ensure naive datetimes from SQLite are treated as UTC."""

    @model_validator(mode="after")
    def _attach_utc(self):
        for name, field_info in self.model_fields.items():
            value = getattr(self, name)
            if isinstance(value, datetime) and value.tzinfo is None:
                object.__setattr__(self, name, value.replace(tzinfo=UTC))
        return self


class SubtitleInfo(BaseModel):
    index: int
    language: str
    format: str
    label: str
    filename: str
    shared_with: int
    version: str


class SubtitleListResponse(BaseModel):
    subtitles: list[SubtitleInfo]


class SubtitleReplaceResponse(SubtitleListResponse):
    sidecar_errors: list[str] = []


class FileResponse(_UtcDateTimeMixin, BaseModel):
    id: str
    filename: str
    title: str
    description: str
    drive: str
    folder_path: str
    file_type: str
    mime_type: str
    thumbnail_url: str
    has_thumbnail: bool
    file_size: int
    duration: float | None
    # Populated for images only. Videos stay null: their thumbnails are
    # letterboxed to 320x180, so a listing has no true ratio to lay out.
    image_width: int | None = None
    image_height: int | None = None
    liked_at: datetime | None
    is_favorite: bool
    tags: list[str]
    subtitles: list[SubtitleInfo] = []
    created_at: datetime
    updated_at: datetime
    modified_at: datetime | None = None
    deleted_at: datetime | None = None
    missing_since: datetime | None = None
    # 'verified' plus a NULL reviewed stamp means the row was bulk-migrated
    # or declared by an addon at ingest, not judged by a person; the UI
    # tells those apart to offer a review queue.
    trust_tier: str = "verified"
    trust_reviewed_at: datetime | None = None
    # Set only by /api/drives/{name}/files when ``search`` matches: whether
    # the hit came from the title, the folder_path, or both.
    match_source: str | None = None

    model_config = {"from_attributes": True}


class FileOperationResponse(FileResponse):
    sidecar_errors: list[str] = []


class FileDetailResponse(FileResponse):
    has_chapters: bool


class FileVersionItemResponse(_UtcDateTimeMixin, BaseModel):
    id: int
    created_at: datetime
    nickname: str | None
    kind: Literal["auto", "explicit"]
    size_bytes: int
    lines_added: int
    lines_removed: int

    model_config = {"from_attributes": True}


class FileVersionsResponse(BaseModel):
    versions: list[FileVersionItemResponse]
    total: int
    limit: int
    offset: int


class FileVersionBodyResponse(BaseModel):
    id: int
    content: str
    etag: str


class FileVersionDiffLineResponse(BaseModel):
    kind: Literal["add", "del", "context"]
    text: str


class FileVersionDiffResponse(BaseModel):
    id: int
    lines: list[FileVersionDiffLineResponse]
    lines_added: int
    lines_removed: int


class FileUpdate(BaseModel):
    title: str | None = None
    description: str | None = None


class TagUpdate(BaseModel):
    tags: list[str]

    @field_validator("tags")
    @classmethod
    def validate_tags(cls, v: list[str]) -> list[str]:
        if len(v) > 10:
            raise ValueError("Maximum 10 tags per file")
        normalized = []
        for tag in v:
            tag = tag.strip()
            if not tag:
                continue
            if len(tag) > 30:
                raise ValueError(f"Tag '{tag}' exceeds 30 characters")
            if not re.match(r"^[\w\-]+$", tag, re.UNICODE):
                raise ValueError(f"Tag '{tag}' contains invalid characters")
            normalized.append(tag)
        seen: dict[str, str] = {}
        for tag in normalized:
            key = tag.lower()
            if key not in seen:
                seen[key] = tag
        return list(seen.values())


class ArchiveEntryResponse(BaseModel):
    path: str
    filename: str
    file_size: int
    compressed_size: int
    file_type: str
    mime_type: str
    is_dir: bool


class ArchiveContentsResponse(BaseModel):
    entries: list[ArchiveEntryResponse]
    total_entries: int
    total_size: int


class PaginationMeta(BaseModel):
    total: int
    page: int
    limit: int


class PaginatedResponse(BaseModel):
    data: list[FileResponse]
    meta: PaginationMeta


FILE_IDS_QUERY_MAX = 10_000


class FileIdsQuery(BaseModel):
    """The body of the listing's and the shelves' ``/query`` POST routes.

    An empty list is a real value: it passes nothing through the ``in:``
    condition, so it must not be read as "no filter".
    """

    file_ids: list[str] = Field(..., max_length=FILE_IDS_QUERY_MAX)

    @field_validator("file_ids")
    @classmethod
    def validate_file_ids(cls, v: list[str]) -> list[str]:
        if any(not file_id for file_id in v):
            raise ValueError("file_ids cannot contain an empty element")
        return v


class NeighborsResponse(BaseModel):
    prev_id: str | None
    next_id: str | None
    # 1-origin place of this file in the sequence the arrows walk, out of
    # ``total``. Both are null together when the sort key cannot order
    # this file (an unliked file under ``sort=liked_at``): it is not in
    # the sequence, so it has neither a place in it nor a reason to
    # report its size.
    position: int | None = None
    total: int | None = None


class DriveResponse(BaseModel):
    name: str
    protected: bool = False
    file_count: int = 0


class DriveSummaryResponse(BaseModel):
    name: str
    trash_count: int
    missing_count: int


class AddonPolicy(BaseModel):
    """Per-drive addon policy snapshot for the public addon-policies endpoint.

    ``default`` is the bool shorthand (or the implicit-True default when a
    feature dict is provided). ``features`` is the per-feature override map
    (empty when only the bool shorthand is configured).
    """

    default: bool
    features: dict[str, bool]


class DriveAddonPoliciesResponse(BaseModel):
    """``GET /api/drives/{drive}/addon-policies`` response envelope.

    Empty dict when the drive has no ``addons`` configured.
    """

    addons: dict[str, AddonPolicy]


class DriveEntryVisibilityResponse(BaseModel):
    """``GET /api/drives/{drive}/entry-visibility`` response envelope.

    The keys are returned as configured; the browser keeps the ones it knows.
    An empty list when the drive has no ``hidden_entries`` configured.
    """

    hidden: list[str]


FolderKind = Literal[
    "text", "video", "image", "pdf", "audio", "document", "archive", "other"
]
"""The vocabulary a folder's contents are described in.

`FileKind` minus `subtitle`, which no surface offers a word for and
`_classify_kind` folds into `other`. `archive` is here because the folder
card names it: the Filter menu offers *Archive*, so a folder of zips
saying "40 items · Other" beside a filter that returns those forty would
be two names for one thing.
"""


class FolderResponse(BaseModel):
    name: str
    path: str
    file_count: int
    kind_counts: dict[str, int] = {}
    """How many active files of each kind the folder holds, recursively.

    Keys are ``FolderKind`` values; a kind the folder holds none of is
    absent rather than zero. The counts sum to ``file_count``, so a
    renderer can show the largest few and leave the rest to subtraction.

    Empty for a folder with no files (an ``EmptyFolder`` row).
    """
    dominant_kind: FolderKind | None = None


class FolderTreeNode(BaseModel):
    kind: Literal["folder", "file"]
    name: str
    path: str

    file_count: int | None = None
    has_children: bool | None = None

    file_id: str | None = None
    file_type: str | None = None
    mime_type: str | None = None


class TagResponse(BaseModel):
    name: str
    count: int


class FolderCountResponse(BaseModel):
    path: str
    count: int


class PinnedFolderResponse(BaseModel):
    path: str
    on_home: bool


class PinnedFolderCreateRequest(BaseModel):
    path: str


class ScanResponse(BaseModel):
    added: int
    missing: int = 0
    recovered: int = 0
    updated: int = 0
    total: int


class UploadInitRequest(BaseModel):
    filename: str
    file_size: int
    folder_path: str = ""
    relative_path: str = ""
    chunk_size: int = 5_242_880
    require_folder: bool = False
    inbox_source: Literal["upload", "share"] | None = None


class UploadInitResponse(BaseModel):
    upload_id: str
    chunk_size: int
    total_chunks: int


class SubtitleUploadResponse(BaseModel):
    """Answer for an uploaded subtitle: a sidecar file, so it has no record."""

    status: Literal["sidecar"] = "sidecar"
    drive: str
    file_path: str


class ChunkResponse(BaseModel):
    chunk_index: int
    received_chunks: int
    total_chunks: int


class FilesProcessingRequest(BaseModel):
    file_ids: list[str] = Field(min_length=1, max_length=100)


class ProcessingStageResponse(BaseModel):
    addon: str | None
    key: str
    i18n_key: str
    state: Literal["pending", "running", "done", "failed"]
    required: bool


class FileProcessingResponse(BaseModel):
    stages: list[ProcessingStageResponse]
    ready: bool


class FilesProcessingResponse(BaseModel):
    files: dict[str, FileProcessingResponse]


class FolderCreateRequest(BaseModel):
    path: str = ""
    name: str


class ArrivalRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    source: str = Field(pattern=r"^[a-z][a-z0-9_.]{0,63}$")
    i18n_key: str = Field(pattern=r"^[A-Za-z][A-Za-z0-9_.]{0,127}$")


class TextFileCreateRequest(BaseModel):
    path: str
    content: str = ""
    conflict_mode: Literal["rename", "error"] = "rename"
    arrival: ArrivalRequest | None = None


class FolderRenameRequest(BaseModel):
    path: str
    new_name: str


class FolderMoveRequest(BaseModel):
    path: str
    target_path: str


class FileRenameRequest(BaseModel):
    new_filename: str


class FileMoveRequest(BaseModel):
    target_drive: str | None = None
    target_folder_path: str


_NANOID_RE = re.compile(r"^[A-Za-z0-9_-]{12}$")


def _validate_batch_ids(v: list[str]) -> list[str]:
    if not v:
        raise ValueError("At least one file ID is required")
    if len(v) > 100:
        raise ValueError("Maximum 100 files per batch operation")
    for fid in v:
        if not _NANOID_RE.match(fid):
            raise ValueError(f"Invalid file ID: {fid}")
    return v


class InboxDoneRequest(BaseModel):
    file_ids: list[str] | None = None
    all: bool = False
    up_to: datetime | None = None

    @field_validator("file_ids")
    @classmethod
    def validate_file_ids(cls, v: list[str] | None) -> list[str] | None:
        if v is None:
            return v
        if not 1 <= len(v) <= 1000:
            raise ValueError("Choose between 1 and 1000 file IDs")
        for file_id in v:
            if not _NANOID_RE.match(file_id):
                raise ValueError(f"Invalid file ID: {file_id}")
        return v

    @model_validator(mode="after")
    def validate_shape(self):
        has_ids = self.file_ids is not None
        wants_all = self.all
        if has_ids == wants_all:
            raise ValueError("Send either file_ids or all with up_to")
        if wants_all and self.up_to is None:
            raise ValueError("up_to is required with all")
        if not wants_all and self.up_to is not None:
            raise ValueError("up_to only applies with all")
        return self


class InboxUndoRequest(BaseModel):
    done_at: datetime


class InboxItemResponse(BaseModel):
    file: FileResponse
    arrived_at: str
    source: str
    source_i18n_key: str


class InboxListResponse(BaseModel):
    items: list[InboxItemResponse]
    next: str | None
    open_count: int


class InboxCountResponse(BaseModel):
    open: int


class InboxDoneResponse(BaseModel):
    done: int
    done_at: str


class InboxUndoResponse(BaseModel):
    reopened: int


class InboxNeighborsResponse(BaseModel):
    prev_id: str | None
    next_id: str | None
    position: int | None
    total: int | None


class BatchIdsRequest(BaseModel):
    ids: list[str]

    @field_validator("ids")
    @classmethod
    def validate_ids(cls, v: list[str]) -> list[str]:
        return _validate_batch_ids(v)


class BatchMoveRequest(BaseModel):
    ids: list[str]
    target_drive: str | None = None
    target_folder_path: str

    @field_validator("ids")
    @classmethod
    def validate_ids(cls, v: list[str]) -> list[str]:
        return _validate_batch_ids(v)


class FileCopyRequest(BaseModel):
    target_folder_path: str = Field(..., max_length=1000)
    target_drive: str | None = Field(None, max_length=100)


class BatchCopyRequest(BaseModel):
    ids: list[str]
    target_folder_path: str = Field(..., max_length=1000)
    target_drive: str | None = Field(None, max_length=100)

    @field_validator("ids")
    @classmethod
    def validate_ids(cls, v: list[str]) -> list[str]:
        return _validate_batch_ids(v)


class BatchCopyResponse(BaseModel):
    copied: int
    errors: list[dict]
    sidecar_errors: list[str] = []


class BatchRenameItem(BaseModel):
    id: str
    old_name: str
    new_name: str


class BatchRenameResponse(BaseModel):
    renamed: int
    results: list[BatchRenameItem]
    sidecar_errors: list[str] = []


class BatchRenameRequest(BaseModel):
    ids: list[str]
    mode: str
    # template mode
    template: str | None = Field(None, max_length=500)
    start_number: int = Field(default=1, ge=0, le=999999)
    zero_pad: int = Field(default=1, ge=1, le=10)
    # regex mode
    pattern: str | None = Field(None, max_length=200)
    replacement: str | None = Field(None, max_length=500)
    # prefix_suffix mode
    action: str | None = None
    value: str | None = Field(None, max_length=500)

    @field_validator("ids")
    @classmethod
    def validate_ids(cls, v: list[str]) -> list[str]:
        return _validate_batch_ids(v)

    @field_validator("mode")
    @classmethod
    def validate_mode(cls, v: str) -> str:
        if v not in ("template", "regex", "prefix_suffix"):
            raise ValueError("mode must be 'template', 'regex', or 'prefix_suffix'")
        return v

    @model_validator(mode="after")
    def validate_mode_fields(self):
        if self.mode == "template":
            if not self.template:
                raise ValueError("template is required for template mode")
        elif self.mode == "regex":
            if self.pattern is None:
                raise ValueError("pattern is required for regex mode")
            if self.replacement is None:
                raise ValueError("replacement is required for regex mode")
        elif self.mode == "prefix_suffix":
            valid_actions = ("add_prefix", "add_suffix", "remove_prefix", "remove_suffix")
            if self.action not in valid_actions:
                raise ValueError(f"action must be one of {valid_actions}")
            if self.value is None:
                raise ValueError("value is required for prefix_suffix mode")
        return self


class BatchTagRequest(BaseModel):
    ids: list[str]
    tags: list[str]

    @field_validator("ids")
    @classmethod
    def validate_ids(cls, v: list[str]) -> list[str]:
        return _validate_batch_ids(v)

    @field_validator("tags")
    @classmethod
    def validate_tags(cls, v: list[str]) -> list[str]:
        if len(v) > 10:
            raise ValueError("Maximum 10 tags")
        normalized = []
        for tag in v:
            tag = tag.strip()
            if not tag:
                continue
            if len(tag) > 30:
                raise ValueError(f"Tag '{tag}' exceeds 30 characters")
            if not re.match(r"^[\w\-]+$", tag, re.UNICODE):
                raise ValueError(f"Tag '{tag}' contains invalid characters")
            normalized.append(tag)
        seen: dict[str, str] = {}
        for tag in normalized:
            key = tag.lower()
            if key not in seen:
                seen[key] = tag
        return list(seen.values())


class ProgressUpdateRequest(BaseModel):
    # Both fields Optional so the same endpoint serves two use cases:
    # media playback (position+duration required) and "page-opened"
    # view records for non-media files (both omitted, only
    # last_played_at advances).
    position: float | None = None
    duration: float | None = None

    @field_validator("position")
    @classmethod
    def validate_position(cls, v: float | None) -> float | None:
        if v is None:
            return v
        if not math.isfinite(v):
            raise ValueError("position must be a finite number")
        if v < 0 or v > 86400:
            raise ValueError("position must be between 0 and 86400")
        return v

    @field_validator("duration")
    @classmethod
    def validate_duration(cls, v: float | None) -> float | None:
        if v is None:
            return v
        if not math.isfinite(v):
            raise ValueError("duration must be a finite number")
        if v <= 0 or v > 86400:
            raise ValueError("duration must be between 0 and 86400")
        return v

    @model_validator(mode="after")
    def position_within_duration(self):
        # All-or-nothing: sending only one of {position, duration}
        # leaves the WatchHistory row in an undefined state (e.g. a
        # position with no duration cannot be checked against the
        # 90% completion gate).
        if (self.position is None) != (self.duration is None):
            raise ValueError(
                "position and duration must be sent together or both omitted"
            )
        if self.position is not None and self.duration is not None:
            if self.position > self.duration:
                raise ValueError("position cannot exceed duration")
        return self


PLAYED_RANGES_MAX = 256
PLAYED_RANGE_MAX_SECONDS = 604800
PLAYED_SEGMENT_SECONDS = 5


class PlayedRange(BaseModel):
    start: float
    end: float

    @model_validator(mode="before")
    @classmethod
    def drop_non_finite(cls, data: Any) -> Any:
        # The 422 body echoes each rejected input, and a NaN or an infinity
        # there cannot be encoded as JSON, which turns the 422 into a 500.
        if not isinstance(data, dict):
            return data
        return {
            key: None if isinstance(value, float) and not math.isfinite(value) else value
            for key, value in data.items()
        }

    @model_validator(mode="after")
    def validate_bounds(self):
        if not (0 <= self.start < self.end <= PLAYED_RANGE_MAX_SECONDS):
            raise ValueError(
                f"range must satisfy 0 <= start < end <= {PLAYED_RANGE_MAX_SECONDS}"
            )
        return self


class PlayedRangesRequest(BaseModel):
    ranges: list[PlayedRange] = Field(min_length=1, max_length=PLAYED_RANGES_MAX)


class PlayedSegmentItem(BaseModel):
    index: int
    played_seconds: float


class PlayedSegmentsResponse(BaseModel):
    segment_seconds: int = PLAYED_SEGMENT_SECONDS
    segments: list[PlayedSegmentItem]


class ProgressResponse(BaseModel):
    position: float
    duration: float


class WatchProgressInfo(BaseModel):
    position: float
    duration: float


class WatchedRange(BaseModel):
    start: float
    end: float


class WatchHistoryItemResponse(_UtcDateTimeMixin, BaseModel):
    id: str
    filename: str
    title: str
    description: str
    drive: str
    folder_path: str
    file_type: str
    mime_type: str
    thumbnail_url: str
    has_thumbnail: bool
    file_size: int
    duration: float | None
    # Mirrors FileResponse: the frontend's WatchHistoryItem extends
    # FileItem, so a field dropped here would make that type lie.
    image_width: int | None = None
    image_height: int | None = None
    liked_at: datetime | None
    is_favorite: bool
    tags: list[str]
    trust_tier: str = "verified"
    trust_reviewed_at: datetime | None = None
    created_at: datetime
    updated_at: datetime
    watch_progress: WatchProgressInfo
    watched_ranges: list[WatchedRange]

    model_config = {"from_attributes": True}


class WatchHistoryResponse(BaseModel):
    data: list[WatchHistoryItemResponse]


class ShelfItemResponse(FileResponse):
    watch_progress: WatchProgressInfo | None = None
    watched_ranges: list[WatchedRange] | None = None

    @model_serializer(mode="wrap")
    def _omit_absent_progress(self, handler):
        data = handler(self)
        if data.get("watch_progress") is None:
            data.pop("watch_progress", None)
            data.pop("watched_ranges", None)
        return data


class ShelfResponse(BaseModel):
    key: str
    label: str
    count: int
    items: list[ShelfItemResponse]


class ShelvesResponse(BaseModel):
    by: str
    shelves: list[ShelfResponse]
    total_shelves: int
    base: str = ""


def _validate_collection_name(v: str) -> str:
    v = v.strip()
    if not v:
        raise ValueError("Collection name is required")
    if len(v) > 100:
        raise ValueError("Collection name exceeds 100 characters")
    return v


def _validate_collection_description(v: str | None) -> str | None:
    if v is None:
        return v
    v = v.strip()
    if not v:
        return None
    if len(v) > 1000:
        raise ValueError("Collection description exceeds 1000 characters")
    return v


class CollectionCreateRequest(BaseModel):
    name: str
    description: str | None = None

    @field_validator("name")
    @classmethod
    def validate_name(cls, v: str) -> str:
        return _validate_collection_name(v)

    @field_validator("description")
    @classmethod
    def validate_description(cls, v: str | None) -> str | None:
        return _validate_collection_description(v)


class CollectionUpdateRequest(BaseModel):
    name: str | None = None
    description: str | None = None

    @field_validator("name")
    @classmethod
    def validate_name(cls, v: str | None) -> str | None:
        if v is None:
            return v
        return _validate_collection_name(v)

    @field_validator("description")
    @classmethod
    def validate_description(cls, v: str | None) -> str | None:
        return _validate_collection_description(v)


class CollectionItemAddRequest(BaseModel):
    file_ids: list[str]

    @field_validator("file_ids")
    @classmethod
    def validate_file_ids(cls, v: list[str]) -> list[str]:
        if not v:
            raise ValueError("At least one file ID is required")
        if len(v) > 100:
            raise ValueError("Maximum 100 files per operation")
        for fid in v:
            if not _NANOID_RE.match(fid):
                raise ValueError(f"Invalid file ID: {fid}")
        return v


class CollectionItemRemoveRequest(BaseModel):
    file_ids: list[str]

    @field_validator("file_ids")
    @classmethod
    def validate_file_ids(cls, v: list[str]) -> list[str]:
        if not v:
            raise ValueError("At least one file ID is required")
        for fid in v:
            if not _NANOID_RE.match(fid):
                raise ValueError(f"Invalid file ID: {fid}")
        return v


class CollectionItemReorderRequest(BaseModel):
    item_ids: list[int]

    @field_validator("item_ids")
    @classmethod
    def validate_item_ids(cls, v: list[int]) -> list[int]:
        if not v:
            raise ValueError("At least one item ID is required")
        return v


class CollectionItemResponse(BaseModel):
    id: int
    position: int
    file: FileResponse


class CollectionSummaryResponse(_UtcDateTimeMixin, BaseModel):
    id: str
    name: str
    description: str | None
    drive: str
    item_count: int
    first_file_id: str | None
    created_at: datetime
    updated_at: datetime


class CollectionDetailResponse(_UtcDateTimeMixin, BaseModel):
    id: str
    name: str
    description: str | None
    drive: str
    items: list[CollectionItemResponse]
    created_at: datetime
    updated_at: datetime
    on_home: bool


class DashboardDriveInfo(BaseModel):
    name: str
    file_count: int
    file_types: dict[str, int]
    last_scanned_at: datetime | None = None
    is_scanning: bool


class DashboardFilesystemInfo(BaseModel):
    """One mounted filesystem, and the drives that live on it.

    Reported per filesystem rather than per drive because that is what
    the number measures: drives sharing a disk would otherwise all show
    the same bar.
    """

    mount_label: str
    total_bytes: int
    used_bytes: int
    free_bytes: int
    drives: list[str]


class DashboardSystemInfo(BaseModel):
    filesystems: list[DashboardFilesystemInfo] = []
    db_size_bytes: int
    thumbnail_cache_bytes: int
    converted_cache_bytes: int
    upload_temp_bytes: int
    total_files: int
    trash_count: int
    missing_count: int = 0
    uptime_seconds: float


class DashboardResponse(_UtcDateTimeMixin, BaseModel):
    drives: list[DashboardDriveInfo]
    system: DashboardSystemInfo


class DuplicateGroup(BaseModel):
    hash: str
    total_size: int
    files: list[FileResponse]


class DuplicatesResponse(BaseModel):
    groups: list[DuplicateGroup]
    total_groups: int
    total_wasted_bytes: int


class BatchRestoreResponse(BaseModel):
    restored: int
    errors: list[dict]


class BatchPurgeResponse(BaseModel):
    purged: int
    errors: list[dict]


# Strip dangerous control characters but keep newlines and tabs
_CONTROL_CHAR_RE = re.compile(
    r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f"
    r"\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]"
)


def _sanitize_comment_body(v: str) -> str:
    v = _CONTROL_CHAR_RE.sub("", v)
    v = v.strip()
    if not v:
        raise ValueError("Comment body is required")
    return v


class CommentCreateRequest(BaseModel):
    body: str = Field(..., min_length=1, max_length=1000)

    @field_validator("body")
    @classmethod
    def validate_body(cls, v: str) -> str:
        return _sanitize_comment_body(v)


class CommentUpdateRequest(BaseModel):
    body: str = Field(..., min_length=1, max_length=1000)

    @field_validator("body")
    @classmethod
    def validate_body(cls, v: str) -> str:
        return _sanitize_comment_body(v)


class CommentResponse(_UtcDateTimeMixin, BaseModel):
    id: str
    nickname: str | None
    body: str
    is_mine: bool
    created_at: datetime
    updated_at: datetime


class CommentsListResponse(BaseModel):
    comments: list[CommentResponse]
    total: int


class HighlightCreateRequest(BaseModel):
    page: int | None = None
    quote: str
    prefix: str = ""
    suffix: str = ""

    @field_validator("quote")
    @classmethod
    def validate_quote(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("quote is required")
        if len(v) > 2000:
            raise ValueError("quote exceeds 2000 characters")
        return v

    @field_validator("prefix", "suffix")
    @classmethod
    def validate_context(cls, v: str) -> str:
        if len(v) > 64:
            raise ValueError("prefix and suffix are limited to 64 characters")
        return v


class HighlightResponse(_UtcDateTimeMixin, BaseModel):
    id: str
    page: int | None
    quote: str
    prefix: str
    suffix: str
    created_at: datetime

    model_config = {"from_attributes": True}


class RelatedFileSummary(_UtcDateTimeMixin, BaseModel):
    """Compact view of a file shown in the Related Files section.

    Intentionally slimmer than ``FileResponse`` — no tags, subtitles, or
    description — because this payload is rendered as a compact card
    grid rather than a full detail panel.
    """

    id: str
    drive: str
    filename: str
    title: str
    folder_path: str
    file_type: str
    mime_type: str
    thumbnail_url: str
    has_thumbnail: bool
    file_size: int
    duration: float | None = None
    missing_since: datetime | None = None
    created_at: datetime
    updated_at: datetime


class FileRelationItem(_UtcDateTimeMixin, BaseModel):
    relation_id: int
    kind: str
    direction: Literal["outgoing", "incoming"]
    origin: str | None = None
    created_at: datetime
    created_by: str | None = None
    file: RelatedFileSummary


class FileRelationsResponse(BaseModel):
    relations: list[FileRelationItem]


class FileChapterResponse(BaseModel):
    start_time: float
    end_time: float | None
    title: str
    ordering: int

    model_config = {"from_attributes": True}


class FileChaptersResponse(BaseModel):
    chapters: list[FileChapterResponse]
    source: Literal["extracted", "curated"] | None


class ChapterPromotionItem(BaseModel):
    """Untrusted chapter value supplied across the addon boundary.

    Values intentionally stay loose here so the shared chapter normaliser can
    apply the same drop/null rules used by ffprobe and yt-dlp. Core-owned
    ``source`` and ``ordering`` are absent and extra fields are forbidden.
    """

    start_time: Any = None
    end_time: Any = None
    title: Any = None

    model_config = {"extra": "forbid"}


class ChapterPromotionRequest(BaseModel):
    chapters: list[ChapterPromotionItem]

    model_config = {"extra": "forbid"}

    def normalised_chapters(self) -> list[ChapterRow]:
        return normalise_chapters(
            chapter.model_dump() for chapter in self.chapters
        )

    @model_validator(mode="after")
    def _require_usable_chapter(self):
        if not self.normalised_chapters():
            raise ValueError("At least one valid chapter is required")
        return self


class TrustTierUpdate(BaseModel):
    """Set a file's trust tier.

    Symmetric on purpose: promotion and demotion travel the same path, so
    reversibility is visible in the API shape rather than being a second
    endpoint.
    """

    tier: str

    model_config = {"extra": "forbid"}

    @field_validator("tier")
    @classmethod
    def validate_tier(cls, v: str) -> str:
        if v not in TRUST_TIERS:
            raise ValueError(
                f"tier must be one of {', '.join(TRUST_TIERS)}"
            )
        return v


_SMART_FOLDER_FILE_TYPES = {"video", "image", "audio", "document"}
_SMART_FOLDER_SORT_ORDERS = {"asc", "desc"}


def _validate_smart_folder_name(v: str) -> str:
    v = v.strip()
    if not v:
        raise ValueError("Smart folder name is required")
    if len(v) > 100:
        raise ValueError("Smart folder name exceeds 100 characters")
    return v


def _validate_smart_folder_query(v: str) -> str:
    v = v.strip()
    if not v:
        raise ValueError("Smart folder query is required")
    if len(v) > 1000:
        raise ValueError("Smart folder query exceeds 1000 characters")
    return v


def _validate_optional_file_type(v: str | None) -> str | None:
    if v is None:
        return v
    if v not in _SMART_FOLDER_FILE_TYPES:
        raise ValueError(
            f"file_type must be one of {sorted(_SMART_FOLDER_FILE_TYPES)}"
        )
    return v


def _validate_optional_sort_order(v: str | None) -> str | None:
    if v is None:
        return v
    if v not in _SMART_FOLDER_SORT_ORDERS:
        raise ValueError(
            f"sort_order must be one of {sorted(_SMART_FOLDER_SORT_ORDERS)}"
        )
    return v


class SmartFolderCreate(BaseModel):
    name: str
    query: str
    file_type: str | None = None
    sort_by: str | None = Field(default=None, max_length=100)
    sort_order: str | None = None

    @field_validator("name")
    @classmethod
    def _v_name(cls, v: str) -> str:
        return _validate_smart_folder_name(v)

    @field_validator("query")
    @classmethod
    def _v_query(cls, v: str) -> str:
        return _validate_smart_folder_query(v)

    @field_validator("file_type")
    @classmethod
    def _v_file_type(cls, v: str | None) -> str | None:
        return _validate_optional_file_type(v)

    @field_validator("sort_order")
    @classmethod
    def _v_sort_order(cls, v: str | None) -> str | None:
        return _validate_optional_sort_order(v)


class SmartFolderUpdate(BaseModel):
    name: str | None = None
    query: str | None = None
    file_type: str | None = None
    sort_by: str | None = Field(default=None, max_length=100)
    sort_order: str | None = None

    @field_validator("name")
    @classmethod
    def _v_name(cls, v: str | None) -> str | None:
        if v is None:
            return v
        return _validate_smart_folder_name(v)

    @field_validator("query")
    @classmethod
    def _v_query(cls, v: str | None) -> str | None:
        if v is None:
            return v
        return _validate_smart_folder_query(v)

    @field_validator("file_type")
    @classmethod
    def _v_file_type(cls, v: str | None) -> str | None:
        return _validate_optional_file_type(v)

    @field_validator("sort_order")
    @classmethod
    def _v_sort_order(cls, v: str | None) -> str | None:
        return _validate_optional_sort_order(v)


class SmartFolderResponse(_UtcDateTimeMixin, BaseModel):
    id: str
    drive: str
    name: str
    query: str
    file_type: str | None
    sort_by: str | None
    sort_order: str | None
    created_at: datetime
    updated_at: datetime | None
    on_home: bool

    model_config = {"from_attributes": True}


_APP_KEY_PATTERN = r"^[a-z0-9][a-z0-9_-]*(/[a-z0-9][a-z0-9_-]*)?$"


class HomeShortcutResponse(BaseModel):
    kind: Literal["smart_folder", "pin", "collection", "app_target"]
    id: str
    name: str
    query: str | None
    file_type: str | None
    app: str | None


class HomeShortcutUpdate(BaseModel):
    kind: Literal["smart_folder", "pin", "collection", "app_target"]
    id: str
    on_home: bool
    app: str | None = Field(default=None, max_length=64, pattern=_APP_KEY_PATTERN)

    @model_validator(mode="after")
    def _app_matches_kind(self):
        if self.kind == "app_target":
            if self.app is None:
                raise ValueError("app is required for kind 'app_target'")
        elif self.app is not None:
            raise ValueError("app is only allowed for kind 'app_target'")
        return self


class ExifResponse(BaseModel):
    datetime_original: str | None
    make: str | None
    model: str | None
    f_number: float | None
    exposure_time: str | None
    iso_speed: int | None
    focal_length: float | None
    gps_lat: float | None
    gps_lon: float | None

    model_config = {"from_attributes": True}


def file_to_response(
    file,
    subtitles: list[SubtitleInfo] | None = None,
    match_source: str | None = None,
) -> FileResponse:
    return FileResponse(
        id=file.id,
        filename=file.filename,
        title=file.title,
        description=file.description,
        drive=file.drive,
        folder_path=file.folder_path,
        file_type=file.file_type,
        mime_type=file.mime_type,
        thumbnail_url=versioned_thumbnail_url(file.id, file.thumbnail_path),
        has_thumbnail=file.thumbnail_path is not None,
        file_size=file.file_size,
        duration=file.duration,
        image_width=file.image_width,
        image_height=file.image_height,
        liked_at=file.liked_at,
        is_favorite=file.is_favorite,
        tags=[tag.name for tag in file.tags],
        subtitles=subtitles or [],
        created_at=file.created_at,
        updated_at=file.updated_at,
        modified_at=file.modified_at,
        deleted_at=file.deleted_at,
        missing_since=file.missing_since,
        trust_tier=file.trust_tier,
        trust_reviewed_at=file.trust_reviewed_at,
        match_source=match_source,
    )
