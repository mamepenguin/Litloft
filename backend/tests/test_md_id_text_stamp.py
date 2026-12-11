"""SPEC-CORE-206: the frontmatter ``id:`` stamp edits the note's text.

Whichever path stamps a ``.md`` (``PUT /api/files/{id}/content``, the scan,
``register_single_file``), the stored file is the text before the stamp with
one line inserted or replaced, and nothing else.
"""
from __future__ import annotations

import hashlib
import json
import os

import pytest

import app.config as config
from app.models import File
from app.services.scanner import _scan_and_register, register_single_file
from tests.conftest import TEST_DRIVE

# (name, text before the stamp, stored text with "{id}" for the stamped id)
_STAMPED = [
    (
        "comments, a date, quoting and the tags list keep their text",
        "---\n# owner note\ndate: 2024-01-01\ntitle: \"Quoted\"\ntags: [b, a]\n---\nbody\n",
        "---\nid: '{id}'\n# owner note\ndate: 2024-01-01\ntitle: \"Quoted\"\ntags: [b, a]\n---\nbody\n",
    ),
    (
        "the blank lines before the body are kept",
        "---\ntags:\n  - x\n---\n\n\nbody\n",
        "---\nid: '{id}'\ntags:\n  - x\n---\n\n\nbody\n",
    ),
    (
        "an invalid id is replaced where it stands",
        "---\ntitle: x\nid: not-an-id\ntags: [a]\n---\nbody\n",
        "---\ntitle: x\nid: '{id}'\ntags: [a]\n---\nbody\n",
    ),
    (
        "an invalid id spanning several lines is replaced by one line",
        "---\nid:\n  - 1\n  - 2\nx: y\n---\nbody\n",
        "---\nid: '{id}'\nx: y\n---\nbody\n",
    ),
    (
        "a leading BOM is kept",
        "﻿---\ntitle: x\n---\nbody\n",
        "﻿---\nid: '{id}'\ntitle: x\n---\nbody\n",
    ),
]

# An ``id`` key the span rule cannot see: inserting a line would leave core
# reading the old value, so the stamp's check refuses and nothing changes.
_UNSTAMPED = [
    ("a quoted id key fails the check", "---\n\"id\": nope\ntitle: x\n---\nbody\n"),
]


def _etag_of(content: bytes) -> str:
    return hashlib.sha256(content).hexdigest()


def _seed_md(db, drive_dir, path: str, content: bytes) -> File:
    file_path = drive_dir / path
    file_path.parent.mkdir(parents=True, exist_ok=True)
    file_path.write_bytes(content)
    *folders, filename = path.split("/")
    f = File(
        filename=filename,
        title=filename,
        drive=TEST_DRIVE,
        folder_path="/".join(folders),
        file_path=path,
        file_size=len(content),
        file_type="document",
        mime_type="text/markdown",
    )
    db.add(f)
    db.commit()
    db.refresh(f)
    return f


@pytest.fixture()
def drive_env(tmp_path, monkeypatch):
    drive_dir = tmp_path / "drive"
    drive_dir.mkdir()
    drives_json = tmp_path / "drives.json"
    drives_json.write_text(json.dumps([{"name": "test-drive", "path": str(drive_dir)}]))
    monkeypatch.setattr(config, "DRIVES_CONFIG", drives_json)
    monkeypatch.setattr(config, "_drives_cache", None)
    data_dir = tmp_path / "data"
    data_dir.mkdir()
    monkeypatch.setattr(config, "DATA_DIR", data_dir)
    monkeypatch.setattr(config, "THUMBNAILS_DIR", data_dir / "thumbnails")
    return drive_dir


def _put(api, session, drive_dir, text: str) -> tuple[bytes, File]:
    seed = b"initial\n"
    f = _seed_md(session, drive_dir, "notes/n.md", seed)
    r = api.put(
        f"/api/files/{f.id}/content",
        content=text.encode("utf-8"),
        headers={
            "Content-Type": "text/plain; charset=utf-8",
            "If-Match": f'"{_etag_of(seed)}"',
        },
    )
    assert r.status_code == 200, r.text
    session.expire_all()
    record = session.query(File).filter(File.id == f.id).first()
    return (drive_dir / "notes/n.md").read_bytes(), record


def _register(db_session, drive_dir, text: str, via: str) -> tuple[bytes, File, float, float]:
    md = drive_dir / "n.md"
    md.write_bytes(text.encode("utf-8"))
    os.utime(md, (1_600_000_000, 1_600_000_000))
    before_mtime = md.stat().st_mtime
    if via == "register":
        file_id = register_single_file(db_session, "test-drive", md)
        db_session.commit()
        record = db_session.query(File).filter(File.id == file_id).first()
    else:
        _scan_and_register(db_session, "test-drive")
        db_session.commit()
        record = db_session.query(File).filter(File.filename == "n.md").first()
    return md.read_bytes(), record, before_mtime, md.stat().st_mtime


@pytest.mark.parametrize("name,text,expected", _STAMPED, ids=[c[0] for c in _STAMPED])
def test_i9_spec_core_206_put_content_stamps_one_line(client, name, text, expected):
    api, session, drive_dir, _ = client
    stored, record = _put(api, session, drive_dir, text)
    assert record.md_id is not None
    assert stored.decode("utf-8") == expected.format(id=record.md_id)


@pytest.mark.parametrize("via", ["register", "scan"])
@pytest.mark.parametrize("name,text,expected", _STAMPED, ids=[c[0] for c in _STAMPED])
def test_i9_spec_core_206_registration_stamps_one_line_and_keeps_mtime(
    db_session, drive_env, via, name, text, expected
):
    stored, record, before_mtime, after_mtime = _register(db_session, drive_env, text, via)
    assert record.md_id is not None
    assert stored.decode("utf-8") == expected.format(id=record.md_id)
    assert after_mtime == before_mtime


@pytest.mark.parametrize("name,text", _UNSTAMPED, ids=[c[0] for c in _UNSTAMPED])
def test_i9_spec_core_206_put_content_stores_as_sent_when_the_check_fails(client, name, text):
    api, session, drive_dir, _ = client
    stored, _record = _put(api, session, drive_dir, text)
    assert stored == text.encode("utf-8")


@pytest.mark.parametrize("via", ["register", "scan"])
@pytest.mark.parametrize("name,text", _UNSTAMPED, ids=[c[0] for c in _UNSTAMPED])
def test_i9_spec_core_206_registration_leaves_the_file_when_the_check_fails(
    db_session, drive_env, via, name, text
):
    stored, _record, before_mtime, after_mtime = _register(db_session, drive_env, text, via)
    assert stored == text.encode("utf-8")
    assert after_mtime == before_mtime
