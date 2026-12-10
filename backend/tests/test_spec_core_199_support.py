"""Harness for the SPEC-CORE-199 acceptance tests.

Only setup and fakes live here; the expectations are in the test modules.
`replace_file_content` and the replace errors are imported inside the call
helpers, so collection does not fail while the feature is missing.
"""
from __future__ import annotations

import hashlib
import json
import shutil
import subprocess
import threading
from datetime import UTC, datetime
from pathlib import Path

import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

import app.config as config
from app.database import Base
from app.models import File, FileChapter, FileExif

TEST_DRIVE = "test-drive"
OTHER_DRIVE = "other-drive"
ABSENT_DRIVE = "absent-drive"
FILE_DRIVE = "file-drive"
LOFT_MIME = "application/vnd.litloft.loft+json"

FIXTURES_DIR = Path(__file__).parent / "fixtures"


def replace_call(db, file_id, expected_file_path, source, new_filename,
                 sidecar_errors=None):
    from app.services.fileops import replace_file_content

    if sidecar_errors is None:
        return replace_file_content(
            db, file_id, expected_file_path, source, new_filename
        )
    return replace_file_content(
        db,
        file_id,
        expected_file_path,
        source,
        new_filename,
        sidecar_errors=sidecar_errors,
    )


def temp_name(file_id: str, new_filename: str) -> str:
    return f".{new_filename}.litloft-replace-tmp-{file_id}"


def backup_name(file_id: str, old_filename: str) -> str:
    return f".{old_filename}.litloft-replace-backup-{file_id}"


def sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def tree(root: Path) -> dict[str, str]:
    """Every entry under ``root``: file digests, or a marker for a directory."""
    root = Path(root)
    found: dict[str, str] = {}
    if not root.exists():
        return found
    for path in sorted(root.rglob("*")):
        rel = str(path.relative_to(root))
        if path.is_symlink():
            found[rel] = "link"
        elif path.is_dir():
            found[rel] = "dir"
        else:
            found[rel] = sha(path)
    return found


def hidden_replace_leftovers(root: Path) -> list[str]:
    return sorted(
        str(path.relative_to(root))
        for path in Path(root).rglob("*")
        if "litloft-replace-" in path.name
    )


def row_snapshot(session, file_id: str) -> dict | None:
    session.expire_all()
    row = session.get(File, file_id)
    if row is None:
        return None
    return {column.name: getattr(row, column.name) for column in File.__table__.columns}


def chapters_snapshot(session, file_id: str) -> list[tuple]:
    session.expire_all()
    return [
        (row.ordering, row.title, row.start_time, row.end_time, row.source)
        for row in session.query(FileChapter)
        .filter(FileChapter.file_id == file_id)
        .order_by(FileChapter.ordering)
        .all()
    ]


def exif_snapshot(session, file_id: str) -> dict | None:
    session.expire_all()
    row = session.get(FileExif, file_id)
    if row is None:
        return None
    return {
        column.name: getattr(row, column.name)
        for column in FileExif.__table__.columns
    }


def source_state(source: Path) -> tuple[bytes, int]:
    stat = source.stat()
    return source.read_bytes(), stat.st_mtime_ns


def assert_source_untouched(source: Path, before: tuple[bytes, int]) -> None:
    body, mtime_ns = before
    assert source.exists(), "the source must not be moved or deleted"
    assert source.read_bytes() == body
    assert source.stat().st_mtime_ns == mtime_ns


class EventSpy:
    """Records `event_hooks.emit_sync` calls and database commits, in order."""

    def __init__(self, monkeypatch):
        self.calls: list[tuple] = []
        self.log: list[tuple] = []
        import app.services.event_hooks as hooks

        def fake(*args, **kwargs):
            name = args[0] if args else kwargs.get("event")
            data = args[1] if len(args) > 1 else kwargs.get("data")
            drives = kwargs.get("drives", args[2] if len(args) > 2 else None)
            self.calls.append((name, data, drives))
            self.log.append(("event", name))

        monkeypatch.setattr(hooks, "emit_sync", fake)
        import app.services.fileops as fileops

        if hasattr(fileops, "emit_sync"):
            monkeypatch.setattr(fileops, "emit_sync", fake)

    def watch_commits(self, monkeypatch, db):
        original = db.commit

        def commit(*args, **kwargs):
            self.log.append(("commit", None))
            return original(*args, **kwargs)

        monkeypatch.setattr(db, "commit", commit)

    def index_of_first_event(self) -> int:
        return next(
            index for index, (kind, _name) in enumerate(self.log) if kind == "event"
        )

    def index_of_last_commit(self) -> int:
        return max(
            index for index, (kind, _name) in enumerate(self.log) if kind == "commit"
        )


def _aw_original(name: str):
    import app.services.atomic_write as atomic_write

    return getattr(atomic_write, name)


def patch_aw(monkeypatch, name: str, fake) -> None:
    """Patch a helper where `fileops` would resolve it, however it imported it."""
    import app.services.atomic_write as atomic_write

    monkeypatch.setattr(atomic_write, name, fake)
    import app.services.fileops as fileops

    if getattr(fileops, name, None) is not None:
        monkeypatch.setattr(fileops, name, fake)


def block_helper(monkeypatch, name: str, entered: threading.Event,
                 release: threading.Event, calls: list | None = None,
                 only_when=None):
    """A helper that signals, waits for ``release``, then does the real work."""
    real = _aw_original(name)

    def fake(*args, **kwargs):
        if calls is not None:
            calls.append(args)
        if only_when is None or only_when(*args, **kwargs):
            entered.set()
            if not release.wait(10):
                raise RuntimeError(f"{name} was never released")
        return real(*args, **kwargs)

    patch_aw(monkeypatch, name, fake)
    return fake


def fail_helper(monkeypatch, name: str, error: BaseException, calls: list | None = None):
    def fake(*args, **kwargs):
        if calls is not None:
            calls.append(args)
        raise error

    patch_aw(monkeypatch, name, fake)
    return fake


def fake_move_sidecars(monkeypatch, failures: list[str]):
    import app.services.subtitle as subtitle
    import app.services.fileops as fileops

    def fake(carries):
        return list(failures)

    monkeypatch.setattr(fileops, "move_sidecar_subtitles", fake)
    monkeypatch.setattr(subtitle, "move_sidecar_subtitles", fake)
    return fake


class Env:
    def __init__(self, tmp_path: Path, monkeypatch):
        self.tmp_path = tmp_path
        self.drive_dir = tmp_path / "drive"
        self.drive_dir.mkdir()
        self.data_dir = tmp_path / "data"
        self.data_dir.mkdir()
        self.thumbs = self.data_dir / "thumbnails"
        self.thumbs.mkdir()
        self.converted = self.data_dir / "converted"
        self.converted.mkdir()
        self.src_dir = tmp_path / "src"
        self.src_dir.mkdir()

        self.absent_root = tmp_path / "absent-root"  # deliberately not created
        self.other_root = tmp_path / "other-drive"
        self.other_root.mkdir()
        (self.other_root / "note.txt").write_text("another drive\n", encoding="utf-8")
        self.file_root = tmp_path / "not-a-directory"
        self.file_root.write_text("not a drive root\n", encoding="utf-8")

        drives_json = tmp_path / "drives.json"
        drives_json.write_text(
            json.dumps(
                [
                    {"name": TEST_DRIVE, "path": str(self.drive_dir)},
                    {"name": OTHER_DRIVE, "path": str(self.other_root)},
                    {"name": ABSENT_DRIVE, "path": str(self.absent_root)},
                    {"name": FILE_DRIVE, "path": str(self.file_root)},
                ]
            )
        )

        monkeypatch.setattr(config, "DRIVES_CONFIG", drives_json)
        monkeypatch.setattr(config, "_drives_cache", None)
        monkeypatch.setattr(config, "DATA_DIR", self.data_dir)
        monkeypatch.setattr(config, "THUMBNAILS_DIR", self.thumbs)
        monkeypatch.setattr(config, "CONVERTED_DIR", self.converted)

        db_path = tmp_path / "test.db"
        self.engine = create_engine(
            f"sqlite:///{db_path}",
            connect_args={"check_same_thread": False, "timeout": 30},
        )

        @event.listens_for(self.engine, "connect")
        def _configure(dbapi_conn, _record):
            cursor = dbapi_conn.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.execute("PRAGMA journal_mode=WAL")
            cursor.close()

        Base.metadata.create_all(bind=self.engine)
        self.Session = sessionmaker(autocommit=False, autoflush=False, bind=self.engine)
        self.db = self.Session()

    def close(self):
        self.db.close()
        self.engine.dispose()

    def new_session(self):
        return self.Session()

    # -- seeding -----------------------------------------------------------

    def path(self, rel: str) -> Path:
        return self.drive_dir / rel

    def source(self, name: str = "clip.mp4", body: bytes | None = None) -> Path:
        path = self.src_dir / name
        if body is None:
            shutil.copy(FIXTURES_DIR / "short_video.mp4", path)
        else:
            path.write_bytes(body)
        return path

    def seed(self, filename: str = "Title.loft", folder: str = "a", *,
             body: bytes | None = None, write: bool = True,
             file_type: str = "video", mime: str = LOFT_MIME,
             drive: str = TEST_DRIVE, **state) -> File:
        rel = f"{folder}/{filename}" if folder else filename
        path = self.drive_dir / rel
        if write:
            path.parent.mkdir(parents=True, exist_ok=True)
            if body is None:
                path.write_text('{"url": "https://example.invalid/v"}', encoding="utf-8")
            else:
                path.write_bytes(body)
        row = File(
            filename=filename,
            title=Path(filename).stem,
            drive=drive,
            folder_path=folder,
            file_path=rel,
            file_size=path.stat().st_size if path.exists() else 1,
            file_type=file_type,
            mime_type=mime,
            **state,
        )
        self.db.add(row)
        self.db.commit()
        self.db.refresh(row)
        return row

    def thumbnail(self, rel: str, body: bytes = b"\xff\xd8\xff\xe0fake-jpeg") -> Path:
        path = self.thumbs / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(body)
        return path

    def heic_cache(self, old_path: Path) -> Path:
        path_hash = hashlib.sha256(
            str(Path(old_path).resolve()).encode("utf-8")
        ).hexdigest()[:16]
        cached = self.converted / f"{path_hash}.jpg"
        self.converted.mkdir(parents=True, exist_ok=True)
        cached.write_bytes(b"\xff\xd8\xff\xe0cached-heic")
        return cached

    def add_chapter(self, file_id: str, title: str, start: float = 0.0,
                    end: float | None = 1.0, ordering: int = 0,
                    source: str = "curated", session=None) -> None:
        session = session or self.db
        session.add(
            FileChapter(
                file_id=file_id,
                start_time=start,
                end_time=end,
                title=title,
                ordering=ordering,
                source=source,
            )
        )
        session.commit()

    def chaptered_media(self, name: str = "chaptered.mkv") -> Path:
        metadata = self.src_dir / "chapters.ffmeta"
        metadata.write_text(
            ";FFMETADATA1\n"
            "[CHAPTER]\n"
            "TIMEBASE=1/1000\n"
            "START=0\n"
            "END=1000\n"
            "title=Opening\n"
            "[CHAPTER]\n"
            "TIMEBASE=1/1000\n"
            "START=1000\n"
            "END=2000\n"
            "title=Closing\n",
            encoding="utf-8",
        )
        output = self.src_dir / name
        subprocess.run(
            [
                "ffmpeg", "-y", "-v", "error",
                "-i", str(FIXTURES_DIR / "short_video.mp4"),
                "-f", "ffmetadata", "-i", str(metadata),
                "-map", "0", "-map_metadata", "1", "-map_chapters", "1",
                "-c", "copy", str(output),
            ],
            check=True,
        )
        return output

    def image(self, name: str = "picture.jpg", size=(40, 30)) -> Path:
        from PIL import Image

        path = self.src_dir / name
        Image.new("RGB", size, (120, 60, 20)).save(path)
        return path

    def audio_only_mp4(self, name: str = "audio_only.mp4") -> Path:
        """A `.mp4` whose extension says video and whose probe says audio."""
        path = self.src_dir / name
        subprocess.run(
            [
                "ffmpeg", "-y", "-v", "quiet",
                "-f", "lavfi", "-i", "sine=frequency=440:duration=1",
                "-c:a", "aac", str(path),
            ],
            check=True,
        )
        return path

    # -- calls -------------------------------------------------------------

    def call(self, file_id, new_filename, source, expected_file_path=None,
             sidecar_errors=None):
        expected = (
            expected_file_path
            if expected_file_path is not None
            else self.db.get(File, file_id).file_path
        )
        return replace_call(
            self.db, file_id, expected, source, new_filename,
            sidecar_errors=sidecar_errors,
        )


@pytest.fixture()
def env(tmp_path, monkeypatch):
    instance = Env(tmp_path, monkeypatch)
    try:
        yield instance
    finally:
        instance.close()


@pytest.fixture()
def replace(env):
    """`ReplaceError`, `ReplaceTargetChanged`, `ReplaceNameTaken` as a bundle."""
    from app.services import fileops

    return fileops


def utcnow() -> datetime:
    return datetime.now(UTC)
