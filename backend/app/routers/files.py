import asyncio
import json
import logging
import os
import re
import zipfile
from collections import defaultdict
from datetime import UTC, datetime
from pathlib import Path, PurePosixPath
from typing import Annotated
from urllib.parse import quote

from fastapi import APIRouter, Depends, File as FormFile, Form, HTTPException, Path as PathParam, Query, Request, UploadFile

from app.services import event_hooks
from fastapi.responses import FileResponse as FastAPIFileResponse
from fastapi.responses import Response, StreamingResponse
from sqlalchemy import and_, or_
from sqlalchemy.orm import Session

import app.config as config
from app.auth import check_drive_access, get_nickname, get_unlocked_groups, get_viewer_id
from app.database import get_db
from app.models import (
    File,
    FileChapter,
    FileExif,
    FileRelation,
    Tag,
    active_file_filter,
)
from app.schemas import (
    ArchiveContentsResponse,
    ArchiveEntryResponse,
    BatchCopyRequest,
    BatchCopyResponse,
    BatchIdsRequest,
    BatchMoveRequest,
    BatchPurgeResponse,
    BatchRenameRequest,
    BatchRenameResponse,
    BatchRestoreResponse,
    BatchTagRequest,
    ExifResponse,
    FileChapterResponse,
    FileChaptersResponse,
    FileCopyRequest,
    FileDetailResponse,
    FileRelationItem,
    FileRelationsResponse,
    FileResponse,
    FileMoveRequest,
    FileOperationResponse,
    FileRenameRequest,
    FileUpdate,
    FileVersionBodyResponse,
    FileVersionDiffResponse,
    FileVersionItemResponse,
    FileVersionsResponse,
    NeighborsResponse,
    RelatedFileSummary,
    SubtitleInfo,
    SubtitleListResponse,
    SubtitleReplaceResponse,
    TagUpdate,
    TrustTierUpdate,
    file_to_response,
)
from app.services import file_versions as file_version_service
from app.services import fileops
from app.services.fileops import validate_within_drive
from app.services import inbox as inbox_service
from app.services.filetype import classify
from app.services.frontmatter import (
    compose as compose_frontmatter,
    ensure_id,
    extract_valid_aliases,
    extract_valid_tags,
    has_unreadable_frontmatter,
    parse as parse_frontmatter,
    stamp_id,
)
from app.services.markdown_relations import (
    ResolveDiagnostic,
    extract_links,
    resolve_wiki_targets_with_map,
    sync_markdown_file_relations,
)
from app.services.markdown_images import project_markdown_thumbnail
from app.services.content_write import (
    ContentConflictError,
    ContentMissingError,
    compute_content_etag,
    write_text_content,
)
from app.services.diskpath import name_taken, new_or_409, resolve_on_disk
from app.services.heic import HEIC_MIME_TYPES, convert_heic_to_jpeg
from app.services import subtitle as subtitle_service
from app.services.subtitle import SIDECAR_MAX_BYTES, convert_srt_to_vtt, detect_subtitles
from app.services.tagops import cleanup_orphan_tags, load_tag_index, replace_file_tags
from app.services.origin import project_frontmatter_origin
from app.services.thumbnail import thumbnail_version, versioned_thumbnail_url
from app.services.zip_names import decode_zip_filename

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/files", tags=["files"])

FileId = Annotated[str, PathParam(min_length=12, max_length=12, pattern=r"^[A-Za-z0-9_-]+$")]

PLACEHOLDER_THUMBNAIL = Path(__file__).parent.parent / "static" / "placeholder.jpg"

_ARCHIVE_ENTRY_MAX_SIZE = 50 * 1024 * 1024  # 50MB
_MAX_ARCHIVE_ENTRIES = 10_000
_archive_semaphore = asyncio.Semaphore(3)

_TEXT_WRITE_ALLOWED_MIMES = frozenset({"text/markdown", "text/plain"})
_TEXT_WRITE_MAX_BYTES = 1 * 1024 * 1024  # 1 MB
_text_write_locks: dict[str, asyncio.Lock] = defaultdict(asyncio.Lock)

_DANGEROUS_INLINE_MIMES = frozenset({
    "text/html",
    "application/xhtml+xml",
    "image/svg+xml",
    "text/xml",
    "application/xml",
    "application/xslt+xml",
})

def _sync_md_file_relations(
    db: Session,
    file_id: str,
    drive: str,
    content: str,
    self_dir: str,
) -> list[ResolveDiagnostic]:
    return sync_markdown_file_relations(db, file_id, drive, content, self_dir)


def _is_markdown_file(file: File) -> bool:
    """Whether frontmatter should be parsed on content writes for ``file``.

    Must agree with the frontend's ``isMarkdown``. The extension fallback
    covers older rows that report ``text/plain`` for ``.md``.
    """
    if (file.mime_type or "") == "text/markdown":
        return True
    return file.filename.lower().endswith(".md")


def merge_file_tags(db: Session, file: File, tag_names: list[str]) -> None:
    """Add ``tag_names`` to ``file.tags`` without removing existing tags.

    Used by ``PUT /api/files/batch/tags`` so that bulk-tagging multiple files
    with different existing tags never destroys per-file history.
    Case-insensitive dedup: a name that already exists on the file (compared
    via ``lower()``) is silently skipped.

    SECURITY: same contract as ``replace_file_tags`` — callers must verify
    drive access upstream.

    Transactional contract: caller commits. No orphan cleanup needed because
    this helper never removes tags.
    """
    existing_lower = {t.name.lower() for t in file.tags}
    index = load_tag_index(db, file.drive)
    for tag_name in tag_names:
        if tag_name.lower() in existing_lower:
            continue
        tag = index.get(tag_name)
        if not tag:
            tag = Tag(name=tag_name, drive=file.drive)
            db.add(tag)
            db.flush()
            index.add(tag)
        file.tags.append(tag)
        existing_lower.add(tag_name.lower())




def _is_macos_metadata(name: str) -> bool:
    """Whether a ZIP entry is macOS packaging noise rather than archive content.

    The Finder's compressor writes a parallel `__MACOSX/` tree holding an
    AppleDouble sidecar (`._name`) for every file, plus a `.DS_Store` per
    directory. Sorted by path it lands at the top of almost every archive made
    on a Mac, so it is the first thing a reader sees and it never carries
    anything they opened the archive for.
    """
    parts = PurePosixPath(name.rstrip("/")).parts
    if not parts:
        return False
    return parts[0] == "__MACOSX" or parts[-1] == ".DS_Store"


_SAFE_INLINE_TYPES = frozenset({
    "image/jpeg", "image/png", "image/gif", "image/webp", "image/avif",
    "image/bmp", "text/plain",
})


def _validate_path(file_path: str, base_dir: Path) -> Path:
    real_path = Path(os.path.realpath(file_path))
    real_base = Path(os.path.realpath(base_dir))
    base_str = str(real_base)
    if not (str(real_path) == base_str or str(real_path).startswith(base_str + os.sep)):
        raise HTTPException(status_code=403, detail="Access denied")
    return real_path


def _on_disk_path(drive: str, rel: str) -> Path:
    """The existing on-disk path of a stored path, checked to stay inside the drive."""
    drive_path = config.get_drive_path(drive)
    return _validate_path(str(resolve_on_disk(drive_path, rel, cached=True)), drive_path)


_to_response = file_to_response


def _batch_error(file_id: str, detail) -> dict:
    if isinstance(detail, dict) and "code" in detail:
        return {
            "id": file_id,
            "error": detail["code"],
            "names": detail.get("names", []),
        }
    return {"id": file_id, "error": detail}


def _operation_response(file: File, sidecar_errors: list[str]) -> FileOperationResponse:
    return FileOperationResponse(
        **_to_response(file).model_dump(), sidecar_errors=sidecar_errors
    )


def _detect_file_subtitles(db: Session, file: File) -> list[SubtitleInfo]:
    if file.file_type != "video" and file.mime_type != "application/vnd.litloft.loft+json":
        return []
    drive_path = config.get_drive_path(file.drive)
    raw = detect_subtitles(
        file.file_path,
        drive_path,
        subtitle_service.serving_stems(db, file.drive, file.folder_path),
    )
    return [
        SubtitleInfo(
            index=i,
            language=s["language"],
            format=s["format"],
            label=s["label"],
            filename=s["filename"],
            shared_with=s["shared_with"],
            version=s["version"],
        )
        for i, s in enumerate(raw)
    ]


def _is_drive_accessible(drive_name: str, unlocked_groups: list[str]) -> bool:
    access_group = config.get_drive_access_group(drive_name)
    return not access_group or access_group in unlocked_groups


def _get_file_or_404(
    db: Session, file_id: str, unlocked_groups: list[str]
) -> File:
    file = db.query(File).filter(File.id == file_id, active_file_filter()).first()
    if not file:
        raise HTTPException(status_code=404, detail="File not found")
    check_drive_access(file.drive, unlocked_groups)
    return file


def _check_target_drive_access(
    target_drive: str | None, unlocked_groups: list[str]
) -> None:
    """Gate the *destination* of a move/copy.

    ``target_drive`` comes from the request body; without this a caller
    holding one drive's password could move files into a drive they cannot
    see.

    Any falsy value, including ``""``, means "same drive as the source"
    (``fileops`` uses ``target_drive or src_drive``), so this does not test
    ``is None``.

    Raises 404 (not 403) for both locked and unknown drives, so the response
    cannot be used to tell the two apart.
    """
    if not target_drive:
        return
    check_drive_access(target_drive, unlocked_groups)


def _get_trashed_file_or_404(
    db: Session, file_id: str, unlocked_groups: list[str]
) -> File:
    file = db.query(File).filter(File.id == file_id, File.deleted_at.isnot(None)).first()
    if not file:
        raise HTTPException(status_code=404, detail="File not found in trash")
    check_drive_access(file.drive, unlocked_groups)
    return file


def _get_missing_file_or_404(
    db: Session, file_id: str, unlocked_groups: list[str]
) -> File:
    file = db.query(File).filter(
        File.id == file_id,
        File.missing_since.isnot(None),
        File.deleted_at.is_(None),
    ).first()
    if not file:
        raise HTTPException(status_code=404, detail="File not found in missing")
    check_drive_access(file.drive, unlocked_groups)
    return file


def _get_trashed_or_missing_file_or_404(
    db: Session, file_id: str, unlocked_groups: list[str]
) -> File:
    """Get a file that is either trashed or missing (both purge-eligible)."""
    file = db.query(File).filter(
        File.id == file_id,
        or_(File.deleted_at.isnot(None), File.missing_since.isnot(None)),
    ).first()
    if not file:
        raise HTTPException(status_code=404, detail="File not found")
    check_drive_access(file.drive, unlocked_groups)
    return file


def _get_file_any_state_or_404(
    db: Session, file_id: str, unlocked_groups: list[str]
) -> File:
    """Get file regardless of state (for thumbnail/metadata access in trash or missing)."""
    file = db.query(File).filter(File.id == file_id).first()
    if not file:
        raise HTTPException(status_code=404, detail="File not found")
    check_drive_access(file.drive, unlocked_groups)
    return file


@router.post("/batch/get", response_model=list[FileResponse])
def batch_get(
    body: BatchIdsRequest,
    db: Annotated[Session, Depends(get_db)],
    unlocked_groups: Annotated[list[str], Depends(get_unlocked_groups)],
):
    files = db.query(File).filter(File.id.in_(body.ids), active_file_filter()).all()
    file_map = {f.id: f for f in files}
    return [
        _to_response(file_map[fid])
        for fid in body.ids
        if fid in file_map and _is_drive_accessible(file_map[fid].drive, unlocked_groups)
    ]


@router.post("/batch/delete")
def batch_delete(
    body: BatchIdsRequest,
    db: Annotated[Session, Depends(get_db)],
    unlocked_groups: Annotated[list[str], Depends(get_unlocked_groups)],
):
    deleted = 0
    deleted_ids = []
    inbox_drives: set[str] = set()
    errors = []
    for file_id in body.ids:
        try:
            file = _get_file_or_404(db, file_id, unlocked_groups)
            drive = file.drive
            if fileops.delete_file(db, file_id):
                inbox_drives.add(drive)
            deleted += 1
            deleted_ids.append(file_id)
        except HTTPException as e:
            errors.append({"id": file_id, "error": e.detail})
    if deleted_ids:
        event_hooks.emit_from_thread(
            "files.deleted", {"file_ids": deleted_ids, "type": "soft_delete"}
        )
    for drive in sorted(inbox_drives):
        inbox_service.notify_from_thread(drive)
    return {"deleted": deleted, "errors": errors}


@router.put("/batch/move")
async def batch_move(
    body: BatchMoveRequest,
    db: Annotated[Session, Depends(get_db)],
    unlocked_groups: Annotated[list[str], Depends(get_unlocked_groups)],
):
    _check_target_drive_access(body.target_drive, unlocked_groups)
    moved = 0
    moved_ids: list[str] = []
    touched_drives: set[str] = set()
    inbox_drives: set[str] = set()
    errors = []
    sidecar_errors: list[str] = []
    if body.target_drive:
        touched_drives.add(body.target_drive)
    try:
        for file_id in body.ids:
            try:
                source = _get_file_or_404(db, file_id, unlocked_groups)
                # Captured before the move: ``move_file`` rewrites
                # ``File.drive``, so afterwards only the destination is
                # visible and a tab on the source drive is never told.
                touched_drives.add(source.drive)
                _file, closed = await asyncio.to_thread(
                    fileops.move_file,
                    db,
                    file_id,
                    body.target_drive,
                    body.target_folder_path,
                    sidecar_errors,
                )
                if closed:
                    inbox_drives.add(source.drive)
                moved += 1
                moved_ids.append(file_id)
            except HTTPException as e:
                # Expected errors (404 not found, 409 conflict, 500 with rollback).
                # move_file guarantees the session is clean (rolled back) before
                # raising HTTPException, so the loop can safely continue.
                db.rollback()
                errors.append(_batch_error(file_id, e.detail))
            except Exception as e:
                # Unexpected error: roll back so the session stays usable for
                # the remaining files, then record and continue.
                db.rollback()
                errors.append({"id": file_id, "error": str(e)})
    finally:
        # Emit even if an unexpected exception aborts the loop: per-file
        # ``move_file`` commits individually, so ids already in ``moved_ids``
        # are durable on disk and need to reach addons regardless.
        if moved_ids:
            await event_hooks.emit(
                "files.moved", {"file_ids": moved_ids}, drives=sorted(touched_drives)
            )
    for drive in sorted(inbox_drives):
        await inbox_service.notify(drive)
    return {"moved": moved, "errors": errors, "sidecar_errors": sidecar_errors}


@router.put("/batch/tags")
async def batch_tags(
    body: BatchTagRequest,
    db: Annotated[Session, Depends(get_db)],
    unlocked_groups: Annotated[list[str], Depends(get_unlocked_groups)],
):
    updated = 0
    updated_ids = []
    inbox_drives: set[str] = set()
    errors = []
    for file_id in body.ids:
        try:
            file = _get_file_or_404(db, file_id, unlocked_groups)
            drive = file.drive
            before = {tag.name for tag in file.tags}
            if _is_markdown_file(file):
                closed = await _write_md_tags(db, file, body.tags, merge=True)
            else:
                merge_file_tags(db, file, body.tags)
                changed = {tag.name for tag in file.tags} != before
                closed = changed and inbox_service.close(db, drive, file.id)
                db.commit()
            if closed:
                inbox_drives.add(drive)
            updated += 1
            updated_ids.append(file_id)
        except HTTPException as e:
            errors.append({"id": file_id, "error": e.detail})
        except OSError:
            db.rollback()
            logger.exception("batch_tags: write failed for %s", file_id)
            errors.append({"id": file_id, "error": "Could not write file"})
    if updated_ids:
        asyncio.create_task(event_hooks.emit("files.updated", {"file_ids": updated_ids}))
    for drive in sorted(inbox_drives):
        await inbox_service.notify(drive)
    return {"updated": updated, "errors": errors}


@router.put("/batch/rename", response_model=BatchRenameResponse)
async def batch_rename(
    body: BatchRenameRequest,
    db: Annotated[Session, Depends(get_db)],
    unlocked_groups: Annotated[list[str], Depends(get_unlocked_groups)],
):
    files = []
    for file_id in body.ids:
        files.append(_get_file_or_404(db, file_id, unlocked_groups))

    kwargs = body.model_dump(
        exclude={"ids", "mode"},
        exclude_none=True,
    )
    sidecar_errors: list[str] = []
    results = await asyncio.to_thread(
        fileops.batch_rename,
        db,
        files,
        body.mode,
        sidecar_errors=sidecar_errors,
        **kwargs,
    )
    renamed_ids = [
        r["id"] for r in results if r.get("old_name") != r.get("new_name")
    ]
    if renamed_ids:
        await event_hooks.emit("files.moved", {"file_ids": renamed_ids})
    return {
        "renamed": len(results),
        "results": results,
        "sidecar_errors": sidecar_errors,
    }


@router.post("/batch/restore", response_model=BatchRestoreResponse)
def batch_restore(
    body: BatchIdsRequest,
    db: Annotated[Session, Depends(get_db)],
    unlocked_groups: Annotated[list[str], Depends(get_unlocked_groups)],
):
    restored = 0
    restored_ids = []
    errors = []
    for file_id in body.ids:
        try:
            _get_trashed_file_or_404(db, file_id, unlocked_groups)
            fileops.restore_file(db, file_id)
            restored += 1
            restored_ids.append(file_id)
        except HTTPException as e:
            errors.append({"id": file_id, "error": e.detail})
    if restored_ids:
        event_hooks.emit_from_thread("files.restored", {"file_ids": restored_ids})
    return {"restored": restored, "errors": errors}


@router.post("/batch/purge", response_model=BatchPurgeResponse)
def batch_purge(
    body: BatchIdsRequest,
    db: Annotated[Session, Depends(get_db)],
    unlocked_groups: Annotated[list[str], Depends(get_unlocked_groups)],
):
    purged = 0
    purged_ids = []
    purged_drives: set[str] = set()
    errors = []
    for file_id in body.ids:
        try:
            file = _get_trashed_or_missing_file_or_404(db, file_id, unlocked_groups)
            # Captured before the delete: afterwards the row is gone and the
            # drive is unrecoverable.
            purged_drives.add(file.drive)
            if file.missing_since is not None and file.deleted_at is None:
                fileops.purge_missing_file(db, file_id)
            else:
                fileops.purge_file(db, file_id)
            purged += 1
            purged_ids.append(file_id)
        except HTTPException as e:
            errors.append({"id": file_id, "error": e.detail})
    if purged_ids:
        event_hooks.emit_from_thread(
            "files.purged", {"file_ids": purged_ids}, drives=sorted(purged_drives)
        )
    return {"purged": purged, "errors": errors}


@router.post("/batch/copy", response_model=BatchCopyResponse)
def batch_copy(
    body: BatchCopyRequest,
    db: Annotated[Session, Depends(get_db)],
    unlocked_groups: Annotated[list[str], Depends(get_unlocked_groups)],
):
    _check_target_drive_access(body.target_drive, unlocked_groups)
    copied = 0
    copied_ids = []
    errors = []
    sidecar_errors: list[str] = []
    for file_id in body.ids:
        try:
            _get_file_or_404(db, file_id, unlocked_groups)
            new_file = fileops.copy_file(
                db,
                file_id,
                body.target_drive,
                body.target_folder_path,
                sidecar_errors,
            )
            copied_ids.append(new_file.id)
            copied += 1
        except HTTPException as e:
            db.rollback()
            errors.append(_batch_error(file_id, e.detail))
        except Exception as e:
            # ``copy_file`` touches the filesystem outside its own ``try``,
            # so an ENOSPC or EACCES arrives here as a bare OSError. Without
            # this the whole batch 500s after earlier files have already been
            # committed one at a time, and the caller is told nothing about
            # the ones that did land. Rolled back first: the path-conflict
            # step flushes a delete that must not ride out on the next
            # file's commit.
            db.rollback()
            errors.append({"id": file_id, "error": str(e)})
    if copied_ids:
        event_hooks.emit_from_thread("files.created", {"file_ids": copied_ids})
    return {"copied": copied, "errors": errors, "sidecar_errors": sidecar_errors}


@router.get("/{file_id}", response_model=FileDetailResponse)
def get_file(
    file_id: FileId,
    db: Annotated[Session, Depends(get_db)],
    unlocked_groups: Annotated[list[str], Depends(get_unlocked_groups)],
):
    file = _get_file_or_404(db, file_id, unlocked_groups)
    subtitles = _detect_file_subtitles(db, file)
    has_chapters = (
        db.query(FileChapter.id).filter(FileChapter.file_id == file_id).first()
        is not None
    )
    response = _to_response(file, subtitles=subtitles)
    return FileDetailResponse(
        **response.model_dump(),
        has_chapters=has_chapters,
    )


@router.get("/{file_id}/neighbors", response_model=NeighborsResponse)
def get_file_neighbors(
    file_id: FileId,
    db: Annotated[Session, Depends(get_db)],
    unlocked_groups: Annotated[list[str], Depends(get_unlocked_groups)],
    sort: str = Query("created_at", pattern="^(created_at|title|file_size|liked_at)$"),
    order: str = Query("desc", pattern="^(asc|desc)$"),
):
    file = _get_file_or_404(db, file_id, unlocked_groups)

    sort_col = getattr(File, sort)
    current_val = getattr(file, sort)

    folder = db.query(File.id).filter(
        File.drive == file.drive,
        File.folder_path == file.folder_path,
        active_file_filter(),
    )

    # ``position`` and ``total`` count the same rows the arrows can walk,
    # which is why the NULL filter is here and not only in the keyset
    # comparisons below: a NULL sort key drops out of every ``<`` / ``>``,
    # so counting it would report rows the arrows cannot reach. Applied to
    # every sort column, not just the nullable ``liked_at``.
    ranked = folder.filter(sort_col.is_not(None))
    total = ranked.count()

    if current_val is None:
        # The keyset comparisons need a total order, and a file that was
        # never liked has no place in a like-ordered sequence: it has no
        # neighbours there rather than a position invented by comparing
        # against NULL. ``total`` goes with it. The count of liked files
        # is a true number, but printed beside a file that is not one of
        # them it would answer a question nobody asked.
        return NeighborsResponse(
            prev_id=None, next_id=None, position=None, total=None
        )

    base = ranked.filter(File.id != file.id)

    if order == "asc":
        before = or_(
            sort_col < current_val,
            and_(sort_col == current_val, File.id < file.id),
        )
        after = or_(
            sort_col > current_val,
            and_(sort_col == current_val, File.id > file.id),
        )
        prev_query = base.filter(before).order_by(
            sort_col.desc(), File.id.desc()
        ).limit(1)
        next_query = base.filter(after).order_by(
            sort_col.asc(), File.id.asc()
        ).limit(1)
    else:
        before = or_(
            sort_col > current_val,
            and_(sort_col == current_val, File.id > file.id),
        )
        after = or_(
            sort_col < current_val,
            and_(sort_col == current_val, File.id < file.id),
        )
        prev_query = base.filter(before).order_by(
            sort_col.asc(), File.id.asc()
        ).limit(1)
        next_query = base.filter(after).order_by(
            sort_col.desc(), File.id.desc()
        ).limit(1)

    prev_row = prev_query.first()
    next_row = next_query.first()

    # The same predicate that finds the previous file counts everything
    # ahead of this one. Writing a second copy is what lets the two drift
    # apart on the day the ``asc`` branch changes.
    position = base.filter(before).count() + 1

    return NeighborsResponse(
        prev_id=prev_row[0] if prev_row else None,
        next_id=next_row[0] if next_row else None,
        position=position,
        total=total,
    )


@router.put("/{file_id}", response_model=FileResponse)
def update_file(
    file_id: FileId,
    update: FileUpdate,
    db: Annotated[Session, Depends(get_db)],
    unlocked_groups: Annotated[list[str], Depends(get_unlocked_groups)],
):
    file = _get_file_or_404(db, file_id, unlocked_groups)

    update_data = update.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        setattr(file, key, value)

    db.commit()
    db.refresh(file)
    event_hooks.emit_from_thread("files.updated", {"file_ids": [file_id]})
    return _to_response(file)


@router.post("/{file_id}/like", response_model=FileResponse)
def toggle_like(
    file_id: FileId,
    db: Annotated[Session, Depends(get_db)],
    unlocked_groups: Annotated[list[str], Depends(get_unlocked_groups)],
):
    """Toggle the like stamp.

    The stamp is the sort key for the Liked view, so a file that is
    unliked and liked again returns to the top rather than keeping the
    time it was first liked.
    """
    file = _get_file_or_404(db, file_id, unlocked_groups)

    file.liked_at = None if file.liked_at else datetime.now(UTC)
    db.commit()
    db.refresh(file)
    event_hooks.emit_from_thread("files.updated", {"file_ids": [file_id]})
    return _to_response(file)


@router.post("/{file_id}/favorite", response_model=FileResponse)
def toggle_favorite(
    file_id: FileId,
    db: Annotated[Session, Depends(get_db)],
    unlocked_groups: Annotated[list[str], Depends(get_unlocked_groups)],
):
    file = _get_file_or_404(db, file_id, unlocked_groups)

    file.is_favorite = not file.is_favorite
    db.commit()
    db.refresh(file)
    event_hooks.emit_from_thread("files.updated", {"file_ids": [file_id]})
    return _to_response(file)


def _merged_tag_list(existing: object, added: list[str]) -> list:
    if existing is None:
        existing = []
    if not isinstance(existing, list):
        raise HTTPException(status_code=422, detail="Frontmatter tags is not a list")
    present = {str(t).lower() for t in existing if isinstance(t, (str, int))}
    return existing + [t for t in added if t.lower() not in present]


async def _write_md_tags(db: Session, file: File, tags: list[str], *, merge: bool) -> bool:
    """Write ``tags`` into a Markdown file's frontmatter and project ``File.tags``.

    Never falls back to writing ``File.tags`` alone: the next content write
    re-projects the frontmatter and would silently drop such tags.
    """
    file_path = await asyncio.to_thread(_on_disk_path, file.drive, file.file_path)
    before = {tag.name for tag in file.tags}

    async with _text_write_locks[file.id]:
        try:
            current = file_path.read_bytes()
        except FileNotFoundError:
            raise HTTPException(status_code=404, detail="File not found on disk")
        if len(current) > _TEXT_WRITE_MAX_BYTES:
            raise HTTPException(status_code=413, detail="Content exceeds size limit")
        try:
            text = current.decode("utf-8")
        except UnicodeDecodeError:
            raise HTTPException(status_code=422, detail="File is not valid UTF-8")
        if has_unreadable_frontmatter(text):
            raise HTTPException(status_code=422, detail="Frontmatter cannot be parsed")

        parsed = parse_frontmatter(text)
        metadata = dict(parsed.metadata)
        new_tags = _merged_tag_list(metadata.get("tags"), tags) if merge else tags
        if new_tags:
            metadata["tags"] = new_tags
        else:
            metadata.pop("tags", None)
        if metadata:
            new_text = compose_frontmatter(metadata, parsed.body)
        elif text.lstrip("\ufeff").startswith("---\n"):
            # Dropping the block would let a body that opens with a `---` rule
            # be read back as frontmatter.
            new_text = "---\n---\n\n" + parsed.body
        else:
            new_text = text
        new_bytes = new_text.encode("utf-8")

        if new_bytes != current:
            if len(new_bytes) > _TEXT_WRITE_MAX_BYTES:
                raise HTTPException(status_code=413, detail="Content exceeds size limit")
            try:
                write_text_content(
                    db,
                    file,
                    file_path,
                    new_bytes,
                    expected_etag=_compute_text_etag(current),
                    kind="auto",
                    viewer_id=None,
                    nickname=None,
                )
            except ContentMissingError:
                raise HTTPException(status_code=404, detail="File not found on disk")
            except ContentConflictError:
                raise HTTPException(status_code=409, detail="File changed during tag write")

        try:
            projected = extract_valid_tags(parse_frontmatter(new_text).metadata)
            replace_file_tags(db, file, projected)
            cleanup_orphan_tags(db, file.drive)
            closed = set(projected) != before and inbox_service.close(
                db, file.drive, file.id
            )
            db.commit()
        except Exception:
            db.rollback()
            logger.exception("tags: projection failed for %s", file.id)
            raise HTTPException(status_code=500, detail="Tag projection failed")
        project_frontmatter_origin(db, file, new_text)
        db.commit()
        return closed


@router.put("/{file_id}/tags", response_model=FileResponse)
async def update_file_tags(
    file_id: FileId,
    update: TagUpdate,
    db: Annotated[Session, Depends(get_db)],
    unlocked_groups: Annotated[list[str], Depends(get_unlocked_groups)],
):
    file = _get_file_or_404(db, file_id, unlocked_groups)
    drive = file.drive
    before = {tag.name for tag in file.tags}
    if _is_markdown_file(file):
        closed = await _write_md_tags(db, file, update.tags, merge=False)
    else:
        replace_file_tags(db, file, update.tags)
        cleanup_orphan_tags(db, file.drive)
        closed = {tag.name for tag in file.tags} != before and inbox_service.close(
            db, drive, file.id
        )
        db.commit()
    db.refresh(file)
    asyncio.create_task(event_hooks.emit("files.updated", {"file_ids": [file_id]}))
    if closed:
        await inbox_service.notify(drive)
    return _to_response(file)


@router.put("/{file_id}/trust-tier", response_model=FileResponse)
def update_file_trust_tier(
    file_id: FileId,
    update: TrustTierUpdate,
    db: Annotated[Session, Depends(get_db)],
    unlocked_groups: Annotated[list[str], Depends(get_unlocked_groups)],
):
    """Vouch for a source, or withdraw that vouch.

    Stamping ``trust_reviewed_at`` is what separates a human judgement from
    a bulk migration or an addon's ingest-time declaration, so it is set on
    both directions — including a demotion back to the tier the file
    started at.

    Demoting never touches anything distilled from this file: a note holds
    the viewer's own words and stays verified on its own merit.
    """
    file = _get_file_or_404(db, file_id, unlocked_groups)

    file.trust_tier = update.tier
    file.trust_reviewed_at = datetime.now(UTC)
    db.commit()
    db.refresh(file)
    event_hooks.emit_from_thread("files.updated", {"file_ids": [file_id]})
    return _to_response(file)


@router.get("/{file_id}/stream")
def stream_file(
    file_id: FileId,
    request: Request,
    db: Annotated[Session, Depends(get_db)],
    unlocked_groups: Annotated[list[str], Depends(get_unlocked_groups)],
    download: bool = False,
):
    file = _get_file_any_state_or_404(db, file_id, unlocked_groups)
    if file.missing_since is not None and file.deleted_at is None:
        raise HTTPException(status_code=410, detail="File is missing")

    file_path = _on_disk_path(file.drive, file.file_path)
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="File not found on disk")

    content_type = file.mime_type or "application/octet-stream"

    # HEIC/HEIF: serve converted JPEG for browser compatibility
    if content_type in HEIC_MIME_TYPES:
        jpeg_path = convert_heic_to_jpeg(str(file_path), config.CONVERTED_DIR)
        if jpeg_path is not None:
            file_path = jpeg_path
            content_type = "image/jpeg"

    file_size = file_path.stat().st_size
    range_header = request.headers.get("range")

    if range_header:
        try:
            range_spec = range_header.replace("bytes=", "").split(",")[0]
            parts = range_spec.split("-")
            start = int(parts[0])
            end = (
                int(parts[1])
                if parts[1]
                else min(start + config.CHUNK_SIZE - 1, file_size - 1)
            )
            end = min(end, file_size - 1)
            if start < 0 or start > end or start >= file_size:
                raise HTTPException(status_code=416, detail="Range not satisfiable")
        except HTTPException:
            raise
        except (ValueError, IndexError):
            raise HTTPException(status_code=416, detail="Invalid range header")

        def iter_chunks():
            with open(file_path, "rb") as f:
                f.seek(start)
                remaining = end - start + 1
                while remaining > 0:
                    chunk = f.read(min(config.CHUNK_SIZE, remaining))
                    if not chunk:
                        break
                    remaining -= len(chunk)
                    yield chunk

        headers = {
            "Content-Range": f"bytes {start}-{end}/{file_size}",
            "Accept-Ranges": "bytes",
            "Content-Length": str(end - start + 1),
            "Content-Type": content_type,
            "X-Content-Type-Options": "nosniff",
        }
        if download or content_type in _DANGEROUS_INLINE_MIMES:
            headers["Content-Disposition"] = f"attachment; filename*=UTF-8''{quote(file.filename, safe='')}"

        return StreamingResponse(iter_chunks(), status_code=206, headers=headers)

    # Small text files: serve as full body with ETag so clients can use
    # the content-hash for optimistic locking on PUT /content without having
    # to hash on the client (crypto.subtle is unavailable in non-secure contexts
    # like HTTP over LAN IPs).
    if (
        (file.mime_type or "") in _TEXT_WRITE_ALLOWED_MIMES
        and file_size <= _TEXT_WRITE_MAX_BYTES
    ):
        data = file_path.read_bytes()
        headers = {
            "Accept-Ranges": "bytes",
            "Content-Length": str(len(data)),
            "Content-Type": content_type,
            "ETag": f'"{_compute_text_etag(data)}"',
            "X-Content-Type-Options": "nosniff",
        }
        if download or content_type in _DANGEROUS_INLINE_MIMES:
            headers["Content-Disposition"] = f"attachment; filename*=UTF-8''{quote(file.filename, safe='')}"
        return Response(content=data, headers=headers)

    def iter_full():
        with open(file_path, "rb") as f:
            while chunk := f.read(config.CHUNK_SIZE):
                yield chunk

    headers = {
        "Accept-Ranges": "bytes",
        "Content-Length": str(file_size),
        "Content-Type": content_type,
        "X-Content-Type-Options": "nosniff",
    }
    if download or content_type in _DANGEROUS_INLINE_MIMES:
        headers["Content-Disposition"] = f"attachment; filename*=UTF-8''{quote(file.filename, safe='')}"

    return StreamingResponse(iter_full(), headers=headers)


_RENDER_MAX_BYTES = 5 * 1024 * 1024  # 5 MB

# Inline script appended to HTML responses so the iframe can report its
# rendered height to the parent window via postMessage. The parent listens
# for `litloft:height` messages and resizes the iframe accordingly, which
# yields a single-scroll layout (the page scrolls, the iframe does not).
# Skipped in fullscreen mode (#litloft-fullscreen hash), where the iframe
# already occupies the viewport.
_RENDER_BOOTSTRAP = (
    b"<script>(function(){"
    b"if(location.hash==='#litloft-fullscreen')return;"
    b"function s(){parent.postMessage({type:'litloft:height',"
    b"value:Math.ceil(document.documentElement.scrollHeight)},'*');}"
    b"new ResizeObserver(s).observe(document.documentElement);s();"
    b"})();</script>"
)

# CSP for /render responses. The `sandbox` directive forces a null origin
# even on top-level navigation, so the document cannot read parent cookies
# or storage. The token list mirrors the iframe `sandbox` attribute:
# without `allow-scripts` the document cannot run any JS, so both the
# bootstrap resize script and the AI artifact's own code would silently
# fail. `allow-popups` keeps `<a target="_blank">` working. We intentionally
# omit `allow-same-origin`, `allow-top-navigation`, and
# `allow-popups-to-escape-sandbox` to keep the document in an opaque origin.
# `default-src 'none'` blocks all network egress (fetch, WebSocket, beacon,
# EventSource); the explicit allowlists let common AI artifact CDNs load
# scripts/styles/fonts without opening generic exfil paths.
_RENDER_CSP = (
    "sandbox allow-scripts allow-popups; "
    "default-src 'none'; "
    "script-src 'unsafe-inline' 'unsafe-eval' "
    "https://cdn.jsdelivr.net https://unpkg.com https://esm.sh "
    "https://cdnjs.cloudflare.com https://cdn.tailwindcss.com; "
    "style-src 'unsafe-inline' https://cdn.jsdelivr.net https://fonts.googleapis.com; "
    "img-src 'self' data: blob:; "
    "font-src https://fonts.gstatic.com data:; "
    "connect-src 'none'; "
    "form-action 'none'; "
    "frame-ancestors 'self'"
)

# Case-insensitive locator for </body>. Falls back to end-of-document
# append when absent. The regex consumes the literal </body> so we can
# splice the bootstrap immediately before it.
_BODY_CLOSE_RE = re.compile(rb"</body\s*>", re.IGNORECASE)


def _inject_render_bootstrap(html_bytes: bytes) -> bytes:
    """Inject the height-reporting bootstrap script into an HTML response.

    Inserts before the final </body> when present (case-insensitive),
    otherwise appends to the end. Returns the modified bytes; callers
    must ensure the input decodes as UTF-8 before reaching this helper.
    """
    match = None
    for m in _BODY_CLOSE_RE.finditer(html_bytes):
        match = m
    if match is None:
        return html_bytes + _RENDER_BOOTSTRAP
    return html_bytes[: match.start()] + _RENDER_BOOTSTRAP + html_bytes[match.start() :]


@router.get("/{file_id}/render")
def render_file(
    file_id: FileId,
    db: Annotated[Session, Depends(get_db)],
    unlocked_groups: Annotated[list[str], Depends(get_unlocked_groups)],
):
    """Serve text/html in a sandboxed iframe with strict CSP.

    Companion to /stream which forces `Content-Disposition: attachment`
    for HTML to block top-level XSS via link luring. /render is a
    separate path intended only for the in-app file detail iframe;
    even on direct navigation, the CSP `sandbox` directive forces a
    null origin so parent cookies and storage stay isolated.
    """
    file = _get_file_any_state_or_404(db, file_id, unlocked_groups)
    if file.missing_since is not None and file.deleted_at is None:
        raise HTTPException(status_code=410, detail="File is missing")
    if (file.mime_type or "") != "text/html":
        raise HTTPException(status_code=404, detail="Not an HTML file")

    file_path = _on_disk_path(file.drive, file.file_path)
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="File not found on disk")

    file_size = file_path.stat().st_size
    if file_size > _RENDER_MAX_BYTES:
        raise HTTPException(status_code=413, detail="HTML file too large to render")

    raw = file_path.read_bytes()
    try:
        raw.decode("utf-8")
    except UnicodeDecodeError:
        raise HTTPException(
            status_code=415,
            detail="Only UTF-8 encoded HTML is supported",
        )

    body = _inject_render_bootstrap(raw)
    headers = {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Disposition": "inline",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": _RENDER_CSP,
        "Cache-Control": "no-store",
    }
    return Response(content=body, headers=headers)


_OFFICE_MIME_EXTENSIONS = {
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ".xlsx",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation": ".pptx",
}
_PREVIEW_TEXT_MAX_CHARS = 400


def _extract_office_preview(file_path: Path, mime_type: str) -> str:
    ext = _OFFICE_MIME_EXTENSIONS.get(mime_type, "")
    try:
        if ext == ".docx":
            import docx
            doc = docx.Document(str(file_path))
            parts: list[str] = []
            for para in doc.paragraphs:
                text = para.text.strip()
                if text:
                    parts.append(text)
                if sum(len(p) for p in parts) >= _PREVIEW_TEXT_MAX_CHARS:
                    break
            return "\n".join(parts)[:_PREVIEW_TEXT_MAX_CHARS]

        if ext == ".xlsx":
            import openpyxl
            wb = openpyxl.load_workbook(str(file_path), read_only=True, data_only=True)
            lines: list[str] = []
            ws = wb.worksheets[0] if wb.worksheets else None
            if ws:
                for row in ws.iter_rows(values_only=True, max_row=20):
                    cells = [str(c) for c in row if c is not None and str(c).strip()]
                    if cells:
                        lines.append(" ".join(cells))
                    if sum(len(l) for l in lines) >= _PREVIEW_TEXT_MAX_CHARS:
                        break
            wb.close()
            return "\n".join(lines)[:_PREVIEW_TEXT_MAX_CHARS]

        if ext == ".pptx":
            from pptx import Presentation
            prs = Presentation(str(file_path))
            parts = []
            for slide in prs.slides:
                for shape in slide.shapes:
                    if shape.has_text_frame:
                        for para in shape.text_frame.paragraphs:
                            text = para.text.strip()
                            if text:
                                parts.append(text)
                if sum(len(p) for p in parts) >= _PREVIEW_TEXT_MAX_CHARS:
                    break
            return "\n".join(parts)[:_PREVIEW_TEXT_MAX_CHARS]
    except Exception as e:
        logger.warning("Office preview extraction failed for %s: %s", file_path, e)
    return ""


@router.get("/{file_id}/preview-text")
def get_preview_text(
    file_id: FileId,
    db: Annotated[Session, Depends(get_db)],
    unlocked_groups: Annotated[list[str], Depends(get_unlocked_groups)],
):
    file = _get_file_any_state_or_404(db, file_id, unlocked_groups)
    if file.mime_type not in _OFFICE_MIME_EXTENSIONS:
        raise HTTPException(status_code=400, detail="Not an Office document")

    if file.missing_since is not None and file.deleted_at is None:
        raise HTTPException(status_code=410, detail="File is missing")

    file_path = _on_disk_path(file.drive, file.file_path)
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="File not found on disk")

    text = _extract_office_preview(file_path, file.mime_type)
    return Response(content=text, media_type="text/plain; charset=utf-8")


def _if_none_match(request: Request, etag: str) -> bool:
    """RFC 9110 §13.1.2, to the extent a thumbnail needs it.

    `*` matches anything that exists; otherwise the header is a list and
    a weak validator compares equal to its strong form, because a
    revalidating browser echoes whatever it was sent.
    """
    header = request.headers.get("if-none-match")
    if not header:
        return False
    if header.strip() == "*":
        return True
    strip_weak = lambda tag: tag[2:] if tag.startswith("W/") else tag
    return strip_weak(etag) in {strip_weak(t.strip()) for t in header.split(",")}


def _image_media_type(path: Path) -> str:
    """The type of a thumbnail's bytes.

    Read from the bytes rather than the name: every cache slot ends in
    `.jpg`, and a slot can hold a WebP with alpha or, for a `.loft`, the
    remote thumbnail exactly as it was downloaded.
    """
    try:
        with open(path, "rb") as stored:
            head = stored.read(12)
    except OSError:
        head = b""
    if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return "image/webp"
    if head[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    return "image/jpeg"


def _revalidating_image(
    request: Request, path: Path, *, immutable: bool = False
) -> Response:
    """A `no-cache` image response that answers its own revalidation.

    The two belong together, on every branch that sends the header.
    `FileResponse` sets an ETag and ignores `If-None-Match` — only
    `StaticFiles` wraps it in a `NotModifiedResponse` — so `no-cache`
    alone turns every cache hit into a full body, which is the opposite
    of what the header is for.

    `no-cache` at all because the bytes behind a thumbnail URL change
    while the URL does not: a thumbnail regenerated into the picture box,
    a replaced file, a placeholder that a later scan turns into a real
    picture.
    """
    try:
        stat_result = os.stat(path)
    except OSError:
        raise HTTPException(status_code=404, detail="Thumbnail not found")
    cache_control = (
        "private, max-age=31536000, immutable" if immutable else "no-cache"
    )
    response = FastAPIFileResponse(
        str(path),
        media_type=_image_media_type(path),
        stat_result=stat_result,
        headers={"Cache-Control": cache_control},
    )
    etag = response.headers.get("etag")
    if not etag or not _if_none_match(request, etag):
        return response
    # RFC 9110 §15.4.5: a 304 carries the header fields a 200 would have
    # sent that are useful for updating the cached entry.
    headers = {"ETag": etag, "Cache-Control": cache_control}
    last_modified = response.headers.get("last-modified")
    if last_modified:
        headers["Last-Modified"] = last_modified
    return Response(status_code=304, headers=headers)


@router.get("/{file_id}/thumbnail")
def get_thumbnail(
    file_id: FileId,
    request: Request,
    db: Annotated[Session, Depends(get_db)],
    unlocked_groups: Annotated[list[str], Depends(get_unlocked_groups)],
    v: str | None = None,
):
    file = _get_file_any_state_or_404(db, file_id, unlocked_groups)

    if file.thumbnail_path:
        thumb_path = _validate_path(
            str(config.THUMBNAILS_DIR / file.thumbnail_path), config.DATA_DIR
        )
        if thumb_path.exists():
            current_version = thumbnail_version(file.thumbnail_path)
            return _revalidating_image(
                request,
                thumb_path,
                immutable=v is not None
                and current_version is not None
                and v == current_version,
            )

    if PLACEHOLDER_THUMBNAIL.exists():
        return _revalidating_image(request, PLACEHOLDER_THUMBNAIL)

    raise HTTPException(status_code=404, detail="Thumbnail not found")



@router.get("/{file_id}/archive", response_model=ArchiveContentsResponse)
def get_archive_contents(
    file_id: FileId,
    db: Annotated[Session, Depends(get_db)],
    unlocked_groups: Annotated[list[str], Depends(get_unlocked_groups)],
):
    file = _get_file_or_404(db, file_id, unlocked_groups)
    if file.file_type != "archive":
        raise HTTPException(status_code=404, detail="File is not an archive")

    file_path = _on_disk_path(file.drive, file.file_path)
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="File not found on disk")

    entries = []
    total_size = 0
    with zipfile.ZipFile(str(file_path), "r") as zf:
        for info in zf.infolist():
            if len(entries) >= _MAX_ARCHIVE_ENTRIES:
                break
            if _is_macos_metadata(decode_zip_filename(info)):
                continue
            # Skip symlink entries
            if info.external_attr != 0:
                mode = info.external_attr >> 16
                if mode != 0 and (mode & 0o170000) == 0o120000:
                    continue
            decoded_name = decode_zip_filename(info)
            is_dir = info.is_dir()
            clean_path = decoded_name.rstrip("/") if is_dir else decoded_name
            entry_name = PurePosixPath(clean_path).name
            file_type, mime_type = classify(decoded_name) if not is_dir else ("other", "")
            entries.append(ArchiveEntryResponse(
                path=decoded_name,
                filename=entry_name,
                file_size=info.file_size,
                compressed_size=info.compress_size,
                file_type=file_type if not is_dir else "directory",
                mime_type=mime_type,
                is_dir=is_dir,
            ))
            total_size += info.file_size

    entries_sorted = sorted(entries, key=lambda e: e.path)
    return ArchiveContentsResponse(
        entries=entries_sorted,
        total_entries=len(entries_sorted),
        total_size=total_size,
    )


@router.get("/{file_id}/archive/entry")
async def get_archive_entry(
    file_id: FileId,
    db: Annotated[Session, Depends(get_db)],
    unlocked_groups: Annotated[list[str], Depends(get_unlocked_groups)],
    path: str = Query(..., min_length=1),
):
    clean = PurePosixPath(path)
    if clean.is_absolute() or ".." in clean.parts:
        raise HTTPException(status_code=400, detail="Invalid entry path")

    file = _get_file_or_404(db, file_id, unlocked_groups)
    if file.file_type != "archive":
        raise HTTPException(status_code=404, detail="File is not an archive")

    file_path = await asyncio.to_thread(_on_disk_path, file.drive, file.file_path)
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="File not found on disk")

    async with _archive_semaphore:
        with zipfile.ZipFile(str(file_path), "r") as zf:
            # Look up entry by decoded name (handles Shift_JIS re-encoding)
            info = None
            for zi in zf.infolist():
                if decode_zip_filename(zi) == path:
                    info = zi
                    break
            if info is None:
                raise HTTPException(
                    status_code=404, detail="Entry not found in archive"
                )

            # Reject symlink entries
            if info.external_attr != 0:
                mode = info.external_attr >> 16
                if mode != 0 and (mode & 0o170000) == 0o120000:
                    raise HTTPException(
                        status_code=400, detail="Symlink entries not supported"
                    )

            if info.file_size > _ARCHIVE_ENTRY_MAX_SIZE:
                raise HTTPException(
                    status_code=413,
                    detail="Entry exceeds maximum allowed size",
                )

            # Read with size limit to defend against ZIP bombs
            # (declared file_size can be spoofed in ZIP headers)
            with zf.open(info) as entry_fp:
                data = entry_fp.read(_ARCHIVE_ENTRY_MAX_SIZE + 1)
                if len(data) > _ARCHIVE_ENTRY_MAX_SIZE:
                    raise HTTPException(
                        status_code=413,
                        detail="Decompressed entry exceeds maximum allowed size",
                    )

    _, mime_type = classify(path)
    entry_filename = PurePosixPath(path).name
    disposition = "inline" if mime_type in _SAFE_INLINE_TYPES else "attachment"

    # RFC 6266: use filename* for non-ASCII names
    encoded_filename = quote(entry_filename, safe="")
    content_disp = f"{disposition}; filename*=UTF-8''{encoded_filename}"

    return Response(
        content=data,
        media_type=mime_type,
        headers={
            "Content-Length": str(len(data)),
            "Content-Disposition": content_disp,
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.get("/{file_id}/subtitles/{index}")
def get_subtitle(
    file_id: FileId,
    index: int,
    db: Annotated[Session, Depends(get_db)],
    unlocked_groups: Annotated[list[str], Depends(get_unlocked_groups)],
):
    file = _get_file_or_404(db, file_id, unlocked_groups)
    if file.file_type != "video" and file.mime_type != "application/vnd.litloft.loft+json":
        raise HTTPException(status_code=404, detail="Not a video file")

    drive_path = config.get_drive_path(file.drive)
    raw = detect_subtitles(
        file.file_path,
        drive_path,
        subtitle_service.serving_stems(db, file.drive, file.folder_path),
    )
    if index < 0 or index >= len(raw):
        raise HTTPException(status_code=404, detail="Subtitle not found")

    sub = raw[index]
    sub_path = _on_disk_path(file.drive, sub["path"])
    if not sub_path.exists():
        raise HTTPException(status_code=404, detail="Subtitle file not found on disk")

    if sub_path.stat().st_size > SIDECAR_MAX_BYTES:
        raise HTTPException(status_code=413, detail="Subtitle file too large")

    content = sub_path.read_text(encoding="utf-8-sig")

    if sub["format"] == "srt":
        content = convert_srt_to_vtt(content)

    return Response(
        content=content,
        media_type="text/vtt",
        headers={"Content-Type": "text/vtt; charset=utf-8"},
    )


def _subtitle_video_or_404(
    db: Session, file_id: str, unlocked_groups: list[str]
) -> File:
    file = _get_file_or_404(db, file_id, unlocked_groups)
    if file.file_type != "video" or file.mime_type == subtitle_service.LOFT_MIME:
        raise HTTPException(status_code=404, detail="Not a video file")
    return file


def _subtitle_body(upload: UploadFile) -> bytes:
    body = upload.file.read(SIDECAR_MAX_BYTES + 1)
    if len(body) > SIDECAR_MAX_BYTES:
        raise HTTPException(
            status_code=413, detail={"code": "subtitle_too_large", "names": []}
        )
    try:
        body.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise HTTPException(
            status_code=400, detail={"code": "subtitle_not_utf8", "names": []}
        ) from None
    return body


def _subtitle_extension(upload: UploadFile) -> str:
    extension = Path(upload.filename or "").suffix.lower()
    if extension not in subtitle_service.SIDECAR_EXTENSIONS:
        raise HTTPException(
            status_code=400, detail={"code": "subtitle_extension", "names": []}
        )
    return extension


def _own_sidecar_or_404(
    index: subtitle_service.FolderSidecars, file: File, name: str
) -> subtitle_service.Sidecar:
    wanted = subtitle_service.nfc(name)
    for sidecar in index.own(subtitle_service.stem_of(file.filename)):
        if sidecar.name == wanted:
            return sidecar
    raise HTTPException(status_code=404, detail="Subtitle not found")


def _subtitle_refusal(
    status_code: int, code: str, names: list[str] | None = None
) -> HTTPException:
    return HTTPException(
        status_code=status_code, detail={"code": code, "names": names or []}
    )


@router.post(
    "/{file_id}/subtitles",
    response_model=SubtitleListResponse,
    status_code=201,
)
def add_subtitle(
    file_id: FileId,
    db: Annotated[Session, Depends(get_db)],
    unlocked_groups: Annotated[list[str], Depends(get_unlocked_groups)],
    file: Annotated[UploadFile, FormFile()],
    language: Annotated[str, Form()] = "",
):
    video = _subtitle_video_or_404(db, file_id, unlocked_groups)
    code = subtitle_service.generate_language(language)
    extension = _subtitle_extension(file)
    body = _subtitle_body(file)

    index = subtitle_service.folder_sidecars(db, video.drive, video.folder_path)
    stem = subtitle_service.stem_of(video.filename)
    own = index.own(stem)
    wanted = subtitle_service.language_key(code)
    if any(subtitle_service.language_key(sc.language) == wanted for sc in own):
        raise _subtitle_refusal(409, "subtitle_language_taken")

    name = f"{stem}.{code}.{extension[1:]}" if code else f"{stem}.{extension[1:]}"
    stems = list(index.stem_counts.elements())
    if subtitle_service.owner_stem(name, stems) != stem:
        raise _subtitle_refusal(409, "subtitle_owner_change", [name])

    drive_path = config.get_drive_path(video.drive)
    rel = f"{video.folder_path}/{name}" if video.folder_path else name
    target = new_or_409(drive_path, rel)
    validate_within_drive(target, drive_path)
    if name_taken(target):
        raise _subtitle_refusal(409, "subtitle_name_taken", [rel])

    try:
        subtitle_service.write_sidecar(target, body)
    except OSError:
        logger.exception("subtitle add: could not write %s", target)
        raise HTTPException(status_code=500, detail="Could not write subtitle") from None

    return SubtitleListResponse(subtitles=_detect_file_subtitles(db, video))


@router.put(
    "/{file_id}/subtitles",
    response_model=SubtitleReplaceResponse,
)
def replace_subtitle(
    file_id: FileId,
    db: Annotated[Session, Depends(get_db)],
    unlocked_groups: Annotated[list[str], Depends(get_unlocked_groups)],
    file: Annotated[UploadFile, FormFile()],
    name: Annotated[str, Form()],
):
    video = _subtitle_video_or_404(db, file_id, unlocked_groups)
    extension = _subtitle_extension(file)

    index = subtitle_service.folder_sidecars(db, video.drive, video.folder_path)
    sidecar = _own_sidecar_or_404(index, video, name)
    body = _subtitle_body(file)

    new_name = f"{Path(sidecar.name).stem}.{extension[1:]}"
    if new_name == sidecar.name:
        target = sidecar.path
    else:
        drive_path = config.get_drive_path(video.drive)
        rel = (
            f"{video.folder_path}/{new_name}"
            if video.folder_path
            else new_name
        )
        target = new_or_409(drive_path, rel)
        validate_within_drive(target, drive_path)
        if name_taken(target):
            code = (
                "subtitle_language_taken"
                if subtitle_service.owner_stem(
                    new_name, list(index.stem_counts.elements())
                )
                is not None
                else "subtitle_name_taken"
            )
            raise _subtitle_refusal(409, code, [rel])

    try:
        subtitle_service.write_sidecar(target, body)
    except OSError:
        logger.exception("subtitle replace: could not write %s", target)
        raise HTTPException(status_code=500, detail="Could not write subtitle") from None

    sidecar_errors: list[str] = []
    if target != sidecar.path:
        try:
            subtitle_service.delete_sidecar(sidecar.path)
        except OSError:
            logger.exception("subtitle replace: could not delete %s", sidecar.path)
            sidecar_errors.append(sidecar.name)

    return SubtitleReplaceResponse(
        subtitles=_detect_file_subtitles(db, video),
        sidecar_errors=sidecar_errors,
    )


@router.delete(
    "/{file_id}/subtitles",
    response_model=SubtitleListResponse,
)
def delete_subtitle(
    file_id: FileId,
    db: Annotated[Session, Depends(get_db)],
    unlocked_groups: Annotated[list[str], Depends(get_unlocked_groups)],
    name: Annotated[str, Query()],
):
    video = _subtitle_video_or_404(db, file_id, unlocked_groups)
    index = subtitle_service.folder_sidecars(db, video.drive, video.folder_path)
    sidecar = _own_sidecar_or_404(index, video, name)
    try:
        subtitle_service.delete_sidecar(sidecar.path)
    except OSError:
        logger.exception("subtitle delete: could not delete %s", sidecar.path)
        raise HTTPException(status_code=500, detail="Could not delete subtitle") from None
    return SubtitleListResponse(subtitles=_detect_file_subtitles(db, video))


@router.put("/{file_id}/rename", response_model=FileOperationResponse)
async def rename_file_endpoint(
    file_id: FileId,
    body: FileRenameRequest,
    db: Annotated[Session, Depends(get_db)],
    unlocked_groups: Annotated[list[str], Depends(get_unlocked_groups)],
):
    _get_file_or_404(db, file_id, unlocked_groups)
    sidecar_errors: list[str] = []
    file = await asyncio.to_thread(
        fileops.rename_file, db, file_id, body.new_filename, sidecar_errors
    )
    await event_hooks.emit("files.moved", {"file_ids": [file.id]})
    return _operation_response(file, sidecar_errors)


@router.put("/{file_id}/move", response_model=FileOperationResponse)
async def move_file_endpoint(
    file_id: FileId,
    body: FileMoveRequest,
    db: Annotated[Session, Depends(get_db)],
    unlocked_groups: Annotated[list[str], Depends(get_unlocked_groups)],
):
    source = _get_file_or_404(db, file_id, unlocked_groups)
    source_drive = source.drive  # captured before move_file rewrites it
    _check_target_drive_access(body.target_drive, unlocked_groups)
    sidecar_errors: list[str] = []
    file, closed = await asyncio.to_thread(
        fileops.move_file,
        db,
        file_id,
        body.target_drive,
        body.target_folder_path,
        sidecar_errors,
    )
    await event_hooks.emit(
        "files.moved",
        {"file_ids": [file.id]},
        drives=sorted({source_drive, file.drive}),
    )
    if closed:
        await inbox_service.notify(source_drive)
    return _operation_response(file, sidecar_errors)


@router.post("/{file_id}/copy", response_model=FileOperationResponse)
def copy_file_endpoint(
    file_id: FileId,
    body: FileCopyRequest,
    db: Annotated[Session, Depends(get_db)],
    unlocked_groups: Annotated[list[str], Depends(get_unlocked_groups)],
):
    _get_file_or_404(db, file_id, unlocked_groups)
    _check_target_drive_access(body.target_drive, unlocked_groups)
    sidecar_errors: list[str] = []
    new_file = fileops.copy_file(
        db, file_id, body.target_drive, body.target_folder_path, sidecar_errors
    )
    event_hooks.emit_from_thread("files.created", {"file_ids": [new_file.id]})
    return _operation_response(new_file, sidecar_errors)


@router.delete("/{file_id}")
def delete_file_endpoint(
    file_id: FileId,
    db: Annotated[Session, Depends(get_db)],
    unlocked_groups: Annotated[list[str], Depends(get_unlocked_groups)],
):
    file = _get_file_or_404(db, file_id, unlocked_groups)
    drive = file.drive
    closed = fileops.delete_file(db, file_id)
    event_hooks.emit_from_thread(
        "files.deleted", {"file_ids": [file_id], "type": "soft_delete"}
    )
    if closed:
        inbox_service.notify_from_thread(drive)
    return {"status": "deleted"}


@router.post("/{file_id}/restore", response_model=FileResponse)
def restore_file_endpoint(
    file_id: FileId,
    db: Annotated[Session, Depends(get_db)],
    unlocked_groups: Annotated[list[str], Depends(get_unlocked_groups)],
):
    _get_trashed_file_or_404(db, file_id, unlocked_groups)
    file = fileops.restore_file(db, file_id)
    event_hooks.emit_from_thread("files.restored", {"file_ids": [file_id]})
    return _to_response(file)


def _compute_text_etag(data: bytes) -> str:
    return compute_content_etag(data)


def _inject_md_id(
    db: Session,
    file: File,
    body: bytes,
) -> tuple[bytes, str | None]:
    """Inject a frontmatter ``id:`` into ``body`` if missing.

    Returns ``(possibly_rewritten_body, new_md_id)``. ``new_md_id`` is
    ``None`` when the body keeps no valid id (malformed UTF-8/YAML, or
    the stamp refused); when the body already had a valid id, that id is
    returned for projection so ``File.md_id`` stays in sync.
    """
    try:
        body_str = body.decode("utf-8")
    except UnicodeDecodeError:
        return body, None

    parsed = parse_frontmatter(body_str)
    if not parsed.metadata:
        return body, None

    fm_id_raw = parsed.metadata.get("id")
    now = datetime.now(UTC)
    _, new_id = ensure_id(
        parsed.metadata, existing_id=file.md_id, now=now
    )

    came_from_fm = isinstance(fm_id_raw, (str, int)) and str(fm_id_raw) == new_id
    came_from_db = (not came_from_fm) and file.md_id == new_id
    if not came_from_fm and not came_from_db:
        # Same-second collision insurance: when the freshly
        # generated 14-digit id already exists as another file's md_id
        # in the same drive, append the millisecond component to extend
        # to 17 digits. 14-digit ids remain the common case.
        collision = (
            db.query(File.id)
            .filter(
                File.drive == file.drive,
                File.id != file.id,
                File.md_id == new_id,
            )
            .first()
        )
        if collision is not None:
            new_id = f"{new_id}{(now.microsecond // 1000):03d}"

    if str(parsed.metadata.get("id", "")) == new_id and "id" in parsed.metadata:
        return body, new_id

    stamped = stamp_id(body_str, new_id)
    if stamped is None:
        return body, None
    return stamped.encode("utf-8"), new_id


def _strip_etag_quotes(value: str) -> str:
    value = value.strip()
    if value.startswith("W/"):
        value = value[2:].strip()
    if len(value) >= 2 and value[0] == '"' and value[-1] == '"':
        return value[1:-1]
    return value


@router.put("/{file_id}/content")
async def put_file_content(
    file_id: FileId,
    request: Request,
    db: Annotated[Session, Depends(get_db)],
    unlocked_groups: Annotated[list[str], Depends(get_unlocked_groups)],
    viewer_id: Annotated[str | None, Depends(get_viewer_id)],
    nickname: Annotated[str | None, Depends(get_nickname)],
):
    """Overwrite a text file's content with optimistic-lock safety.

    Body: raw UTF-8 text, Content-Type: text/plain
    Required header: If-Match (ETag of current content)

    Responses:
    - 200 OK with new ETag on success
    - 412 if If-Match doesn't match current content's ETag
    - 413 if body exceeds size limit
    - 415 if target file's mime isn't in allowlist (text/markdown, text/plain)
    - 428 if If-Match is missing
    - 404 if file not found, trashed, or missing
    """
    if_match = request.headers.get("if-match")
    if not if_match:
        raise HTTPException(status_code=428, detail="If-Match header is required")

    body = await request.body()
    if len(body) > _TEXT_WRITE_MAX_BYTES:
        raise HTTPException(status_code=413, detail="Content exceeds size limit")

    file = _get_file_or_404(db, file_id, unlocked_groups)
    if (file.mime_type or "") not in _TEXT_WRITE_ALLOWED_MIMES:
        raise HTTPException(
            status_code=415,
            detail=f"Mime type not writable via this endpoint: {file.mime_type}",
        )

    file_path = await asyncio.to_thread(_on_disk_path, file.drive, file.file_path)
    drive = file.drive
    before_tags = {tag.name for tag in file.tags} if _is_markdown_file(file) else set()
    inbox_closed = False

    lock = _text_write_locks[file.id]
    async with lock:
        # Current ETag comes from actual file bytes (ETag is strong, content-hashed)
        try:
            current_bytes = file_path.read_bytes()
        except FileNotFoundError:
            raise HTTPException(status_code=404, detail="File not found on disk")
        current_etag = _compute_text_etag(current_bytes)

        if _strip_etag_quotes(if_match) != current_etag:
            raise HTTPException(status_code=412, detail="ETag mismatch")

        # Inject frontmatter ``id:`` for .md writes so wiki-link resolution
        # has a stable handle.
        # Skipped silently on UnicodeDecodeError / malformed YAML — id is
        # never blocked on the write path.
        injected_md_id: str | None = None
        if _is_markdown_file(file):
            body, injected_md_id = _inject_md_id(db, file, body)
            if len(body) > _TEXT_WRITE_MAX_BYTES:
                raise HTTPException(
                    status_code=413, detail="Content exceeds size limit after id injection"
                )

        try:
            write_result = write_text_content(
                db,
                file,
                file_path,
                body,
                expected_etag=current_etag,
                kind=(
                    "explicit"
                    if request.headers.get("X-Litloft-Save-Kind") == "explicit"
                    else "auto"
                ),
                viewer_id=viewer_id,
                nickname=nickname,
            )
        except ContentMissingError:
            raise HTTPException(status_code=404, detail="File not found on disk")
        except ContentConflictError:
            raise HTTPException(status_code=412, detail="ETag mismatch")

        # For .md files,
        # the frontmatter's ``tags:`` is the source of truth for
        # ``File.tags``. Project synchronously so UI edits see the
        # effect without waiting for the knowledge scanner's hourly
        # pass and without a core → knowledge round-trip.
        #
        # Separate transaction so a projection failure (broken YAML,
        # invalid UTF-8, DB error on the tag write) cannot roll back
        # the content write that already landed on disk. Worst case
        # we log the error, the file bytes stay correct, and the
        # scanner reconciles ``File.tags`` within the hour.
        if _is_markdown_file(file):
            if injected_md_id is not None:
                try:
                    file.md_id = injected_md_id
                    db.commit()
                except Exception:
                    db.rollback()
                    logger.exception(
                        "put_content: md_id projection failed for %s", file_id
                    )
            try:
                parsed = parse_frontmatter(body.decode("utf-8"))
                tags = extract_valid_tags(parsed.metadata)
                changed = set(tags) != before_tags
                replace_file_tags(db, file, tags)
                cleanup_orphan_tags(db, file.drive)
                if changed:
                    inbox_closed = inbox_service.close(db, drive, file.id)
                db.commit()
            except UnicodeDecodeError:
                db.rollback()
                logger.warning(
                    "put_content: %s is not valid UTF-8; skipping tag projection",
                    file_id,
                )
            except Exception:
                db.rollback()
                logger.exception(
                    "put_content: tag projection failed for %s", file_id
                )

            # Project frontmatter
            # ``aliases:`` to ``File.md_aliases`` so the wiki-link
            # resolver can match alias-form targets. Isolated like the
            # tag projection — a parse / write failure must not roll
            # back the durable content write.
            try:
                parsed = parse_frontmatter(body.decode("utf-8"))
                aliases = extract_valid_aliases(parsed.metadata)
                file.md_aliases = json.dumps(aliases) if aliases else None
                db.commit()
            except UnicodeDecodeError:
                db.rollback()
                logger.warning(
                    "put_content: %s is not valid UTF-8; skipping aliases projection",
                    file_id,
                )
            except Exception:
                db.rollback()
                logger.exception(
                    "put_content: md_aliases projection failed for %s", file_id
                )

            # The frontmatter ``origin`` marker → ``File.md_origin``. Isolated
            # like the other projections: the bytes are already durable.
            try:
                project_frontmatter_origin(db, file, body.decode("utf-8"))
                db.commit()
            except UnicodeDecodeError:
                db.rollback()
                logger.warning(
                    "put_content: %s is not valid UTF-8; skipping origin projection",
                    file_id,
                )
            except Exception:
                db.rollback()
                logger.exception(
                    "put_content: origin projection failed for %s", file_id
                )

            # Sync loft:// + wiki-link relations → file_relations. Same
            # isolation pattern: a sync failure must not roll back the
            # content write. The resolver needs ``file.folder_path`` to
            # interpret ``./`` and ``../`` targets.
            try:
                content_str = body.decode("utf-8")
                _sync_md_file_relations(
                    db, file_id, file.drive, content_str, file.folder_path
                )
                db.commit()
            except UnicodeDecodeError:
                db.rollback()
                logger.warning(
                    "put_content: %s is not valid UTF-8; skipping link sync",
                    file_id,
                )
            except Exception:
                db.rollback()
                logger.exception(
                    "put_content: link sync failed for %s", file_id
                )

            # The Markdown body is canonical; thumbnail_path is a local,
            # network-free projection of its first loft:// image. Keep this
            # isolated like the other projections so a thumbnail failure can
            # never roll back the durable content write.
            try:
                content_str = body.decode("utf-8")
                project_markdown_thumbnail(db, file, content_str)
                db.commit()
            except UnicodeDecodeError:
                db.rollback()
                logger.warning(
                    "put_content: %s is not valid UTF-8; skipping thumbnail projection",
                    file_id,
                )
            except Exception:
                db.rollback()
                logger.exception(
                    "put_content: thumbnail projection failed for %s", file_id
                )

    asyncio.create_task(
        event_hooks.emit("files.updated", {"file_ids": [file_id]})
    )
    if inbox_closed:
        await inbox_service.notify(drive)
    return Response(
        status_code=200,
        headers={
            "ETag": f'"{write_result.etag}"',
            **(
                {"X-Litloft-Version-Action": write_result.version_action}
                if write_result.version_action is not None
                else {}
            ),
        },
    )


def _get_versionable_file_or_404(
    db: Session, file_id: str, unlocked_groups: list[str]
) -> File:
    file = _get_file_or_404(db, file_id, unlocked_groups)
    if (file.mime_type or "") not in _TEXT_WRITE_ALLOWED_MIMES:
        raise HTTPException(status_code=404, detail="File not found")
    return file


@router.get("/{file_id}/versions", response_model=FileVersionsResponse)
def get_file_versions(
    file_id: FileId,
    db: Annotated[Session, Depends(get_db)],
    unlocked_groups: Annotated[list[str], Depends(get_unlocked_groups)],
    response: Response,
    limit: Annotated[int, Query(ge=1)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> FileVersionsResponse:
    _get_versionable_file_or_404(db, file_id, unlocked_groups)
    response.headers["Cache-Control"] = "no-store"
    safe_limit = min(limit, 100)
    rows, total = file_version_service.list_versions(
        db, file_id=file_id, limit=safe_limit, offset=offset
    )
    return FileVersionsResponse(
        versions=[FileVersionItemResponse.model_validate(row) for row in rows],
        total=total,
        limit=safe_limit,
        offset=offset,
    )


@router.get(
    "/{file_id}/versions/{version_id}", response_model=FileVersionBodyResponse
)
def get_file_version_body(
    file_id: FileId,
    version_id: int,
    db: Annotated[Session, Depends(get_db)],
    unlocked_groups: Annotated[list[str], Depends(get_unlocked_groups)],
    response: Response,
) -> FileVersionBodyResponse:
    _get_versionable_file_or_404(db, file_id, unlocked_groups)
    response.headers["Cache-Control"] = "no-store"
    try:
        result = file_version_service.get_version_body(
            db, file_id=file_id, version_id=version_id
        )
    except file_version_service.FileVersionReadError:
        logger.exception(
            "Stored file version unavailable: file_id=%s version_id=%s",
            file_id,
            version_id,
        )
        raise HTTPException(
            status_code=500,
            detail="Stored version is unavailable",
            headers={"Cache-Control": "no-store"},
        ) from None
    if result is None:
        raise HTTPException(
            status_code=404,
            detail="Version not found",
            headers={"Cache-Control": "no-store"},
        )
    row, content = result
    return FileVersionBodyResponse(id=row.id, content=content, etag=row.etag)


@router.get(
    "/{file_id}/versions/{version_id}/diff",
    response_model=FileVersionDiffResponse,
)
def get_file_version_diff(
    file_id: FileId,
    version_id: int,
    db: Annotated[Session, Depends(get_db)],
    unlocked_groups: Annotated[list[str], Depends(get_unlocked_groups)],
    response: Response,
) -> FileVersionDiffResponse:
    _get_versionable_file_or_404(db, file_id, unlocked_groups)
    response.headers["Cache-Control"] = "no-store"
    try:
        result = file_version_service.diff_version(
            db, file_id=file_id, version_id=version_id
        )
    except file_version_service.FileVersionReadError:
        logger.exception(
            "Stored file version diff unavailable: file_id=%s version_id=%s",
            file_id,
            version_id,
        )
        raise HTTPException(
            status_code=500,
            detail="Stored version is unavailable",
            headers={"Cache-Control": "no-store"},
        ) from None
    if result is None:
        raise HTTPException(
            status_code=404,
            detail="Version not found",
            headers={"Cache-Control": "no-store"},
        )
    row, lines, lines_added, lines_removed = result
    return FileVersionDiffResponse(
        id=row.id,
        lines=[{"kind": line.kind, "text": line.text} for line in lines],
        lines_added=lines_added,
        lines_removed=lines_removed,
    )


@router.get("/{file_id}/wiki-resolutions")
def get_wiki_resolutions(
    file_id: FileId,
    db: Annotated[Session, Depends(get_db)],
    unlocked_groups: Annotated[list[str], Depends(get_unlocked_groups)],
):
    """Return the resolver verdict for every ``[[X]]`` in a ``.md`` body.

    Lets the renderer pick per-link styling (resolved / unresolved / ambiguous)
    without re-parsing the body in the browser.

    Response shape::

        {
          "resolutions": {
            "<target>": {"kind": "resolved", "file_id": "<id>"},
            "<target>": {"kind": "unresolved"},
            "<target>": {"kind": "ambiguous", "candidates": ["..."]}
          }
        }

    Errors: ``404`` for unknown / trashed / missing / inaccessible
    files; ``415`` when the file is not markdown. Drive-access gating
    flows through :func:`_get_file_or_404` so password-protected drives
    return ``404`` while locked.
    """
    file = _get_file_or_404(db, file_id, unlocked_groups)
    if not _is_markdown_file(file):
        raise HTTPException(status_code=415, detail="Not a markdown file")

    file_path = _on_disk_path(file.drive, file.file_path)
    try:
        content = file_path.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError):
        return {"resolutions": {}}

    extracted = extract_links(content)
    target_to_id, diagnostics = resolve_wiki_targets_with_map(
        db, file.drive, file.folder_path, extracted.wiki_targets
    )
    diagnostics_by_target = {d.target: d for d in diagnostics}

    # Bulk-load resolved files in one query so the renderer can show the
    # file's basename for id-form targets (``[[20260512143028]]``) instead
    # of the opaque id. Drive-scoped, active filter, .md predicate.
    resolved_ids = set(target_to_id.values())
    file_meta: dict[str, str] = {}
    if resolved_ids:
        rows = db.query(File.id, File.filename).filter(File.id.in_(resolved_ids)).all()
        file_meta = {r.id: r.filename for r in rows}

    resolutions: dict[str, dict] = {}
    # Preserve insertion order = body order for deterministic UI render.
    for target in extracted.wiki_targets:
        if target in resolutions:
            continue
        if target in target_to_id:
            fid = target_to_id[target]
            entry: dict = {"kind": "resolved", "file_id": fid}
            filename = file_meta.get(fid)
            if filename:
                # Basename without .md so the renderer can use it as
                # human-readable display text for id-form targets.
                basename = filename[:-3] if filename.lower().endswith(".md") else filename
                entry["filename"] = filename
                entry["basename"] = basename
            resolutions[target] = entry
        elif target in diagnostics_by_target:
            diag = diagnostics_by_target[target]
            entry = {"kind": diag.kind}
            if diag.kind == "ambiguous":
                entry["candidates"] = diag.candidates
            resolutions[target] = entry
    return {"resolutions": resolutions}


@router.delete("/{file_id}/purge")
def purge_file_endpoint(
    file_id: FileId,
    db: Annotated[Session, Depends(get_db)],
    unlocked_groups: Annotated[list[str], Depends(get_unlocked_groups)],
):
    file = _get_trashed_or_missing_file_or_404(db, file_id, unlocked_groups)
    purged_drive = file.drive  # captured before the row is deleted
    if file.missing_since is not None and file.deleted_at is None:
        fileops.purge_missing_file(db, file_id)
    else:
        fileops.purge_file(db, file_id)
    event_hooks.emit_from_thread(
        "files.purged", {"file_ids": [file_id]}, drives=[purged_drive]
    )
    return {"status": "purged"}


def _related_file_summary(file: File) -> RelatedFileSummary:
    return RelatedFileSummary(
        id=file.id,
        drive=file.drive,
        filename=file.filename,
        title=file.title,
        folder_path=file.folder_path,
        file_type=file.file_type,
        mime_type=file.mime_type,
        thumbnail_url=versioned_thumbnail_url(file.id, file.thumbnail_path),
        has_thumbnail=file.thumbnail_path is not None,
        file_size=file.file_size,
        duration=file.duration,
        missing_since=file.missing_since,
        created_at=file.created_at,
        updated_at=file.updated_at,
    )


@router.get("/{file_id}/relations", response_model=FileRelationsResponse)
def list_file_relations(
    file_id: FileId,
    db: Annotated[Session, Depends(get_db)],
    unlocked_groups: Annotated[list[str], Depends(get_unlocked_groups)],
    kind: Annotated[str | None, Query(max_length=32)] = None,
) -> FileRelationsResponse:
    """List files related to ``file_id`` via ``file_relations`` rows.

    The source file must be accessible to the caller (drive unlock).
    Results exclude related files that have been trashed; missing files
    are included so the UI can grey them out without dropping history.
    Related files live on the same drive as the source, so access already
    covers both sides.
    """
    source = _get_file_or_404(db, file_id, unlocked_groups)

    q = db.query(FileRelation).filter(
        or_(
            FileRelation.file_id_a == file_id,
            FileRelation.file_id_b == file_id,
        )
    )
    if kind is not None:
        q = q.filter(FileRelation.kind == kind)
    q = q.order_by(FileRelation.created_at.desc())
    relations = q.all()
    if not relations:
        return FileRelationsResponse(relations=[])

    other_ids: list[str] = []
    relation_other: dict[int, str] = {}
    for rel in relations:
        other = rel.file_id_b if rel.file_id_a == file_id else rel.file_id_a
        relation_other[rel.id] = other
        other_ids.append(other)

    # Include missing files (missing_since set, deleted_at null) but drop
    # trashed ones. The UI wants a stable history with a greyed-out tile
    # rather than silent removal.
    other_files = (
        db.query(File)
        .filter(
            File.id.in_(other_ids),
            File.deleted_at.is_(None),
            File.drive == source.drive,
        )
        .all()
    )
    by_id = {f.id: f for f in other_files}

    items: list[FileRelationItem] = []
    for rel in relations:
        other = by_id.get(relation_other[rel.id])
        if other is None:
            continue
        items.append(
            FileRelationItem(
                relation_id=rel.id,
                kind=rel.kind,
                direction="outgoing" if rel.file_id_a == file_id else "incoming",
                origin=rel.origin,
                created_at=rel.created_at,
                created_by=rel.created_by,
                file=_related_file_summary(other),
            )
        )

    return FileRelationsResponse(relations=items)


@router.get("/{file_id}/chapters", response_model=FileChaptersResponse)
def list_file_chapters(
    file_id: FileId,
    db: Annotated[Session, Depends(get_db)],
    unlocked_groups: Annotated[list[str], Depends(get_unlocked_groups)],
) -> FileChaptersResponse:
    """Return the accessible active file's ordered chapter set."""
    _get_file_or_404(db, file_id, unlocked_groups)
    rows = (
        db.query(FileChapter)
        .filter(FileChapter.file_id == file_id)
        .order_by(FileChapter.ordering, FileChapter.id)
        .all()
    )
    return FileChaptersResponse(
        chapters=[FileChapterResponse.model_validate(row) for row in rows],
        source=rows[0].source if rows else None,
    )


@router.get("/{file_id}/exif", response_model=ExifResponse)
def get_file_exif(
    file_id: FileId,
    db: Annotated[Session, Depends(get_db)],
    unlocked_groups: Annotated[list[str], Depends(get_unlocked_groups)],
):
    file = _get_file_or_404(db, file_id, unlocked_groups)
    if file.file_type != "image":
        raise HTTPException(status_code=404, detail="No EXIF data")
    exif = db.get(FileExif, file_id)
    if not exif:
        raise HTTPException(status_code=404, detail="No EXIF data")
    return ExifResponse.model_validate(exif)
