"""SPEC-CORE-199: what a successful call leaves on the drive and on listeners.

Covers I5, I9 (r4), I11, I15, I24 (r4), the success half of I25 (r4) and I38.
"""
from __future__ import annotations

import ast
import logging
import os
from pathlib import Path

import pytest

from app.models import File
from app.services.subtitle import FolderSidecars
from tests.test_spec_core_199_support import (
    TEST_DRIVE,
    EventSpy,
    _aw_original,
    assert_source_untouched,
    chapters_snapshot,
    env,
    patch_aw,
    replace,  # noqa: F401 - fixture
    row_snapshot,
    source_state,
    tree,
)


def test_i5_a_scan_after_the_call_changes_nothing(env):
    row = env.seed()
    thumb = env.thumbnail("slots/kept.jpg")
    row.thumbnail_path = "slots/kept.jpg"
    env.db.commit()
    env.call(row.id, "Title.mp4", env.source())
    before = row_snapshot(env.db, row.id)
    before_chapters = chapters_snapshot(env.db, row.id)
    before_thumbs = tree(env.thumbs)
    row_count = env.db.query(File).count()

    from app.services.scanner import _scan_and_register

    scan_db = env.new_session()
    try:
        result = _scan_and_register(scan_db, TEST_DRIVE)
    finally:
        scan_db.close()

    assert result["added"] == 0
    assert result["missing"] == 0
    assert env.db.query(File).count() == row_count
    assert row_snapshot(env.db, row.id) == before
    assert chapters_snapshot(env.db, row.id) == before_chapters
    assert tree(env.thumbs) == before_thumbs
    assert thumb.exists()


def test_i9_a_renaming_replace_moves_the_bytes_and_leaves_one_row(env):
    row = env.seed(body=b"old content")
    old_path = env.path(row.file_path)
    source = env.source()
    source_body = source.read_bytes()

    result = env.call(row.id, "Title.mp4", source)

    assert not old_path.exists()
    assert env.path("a/Title.mp4").read_bytes() == source_body
    rows = env.db.query(File).all()
    assert [entry.file_path for entry in rows] == ["a/Title.mp4"]
    assert result.id == row.id
    assert result.file_path == "a/Title.mp4"


def test_i11_a_successful_call_leaves_the_source_untouched(env):
    row = env.seed()
    source = env.source()
    before = source_state(source)

    env.call(row.id, "Title.mp4", source)

    assert_source_untouched(source, before)


def test_i9_a_stem_change_beside_a_sidecar_is_refused_and_moves_nothing(
    env, replace
):
    row = env.seed("Old.loft")
    vtt = env.path("a/Old.vtt")
    ja = env.path("a/Old.ja.vtt")
    vtt.write_bytes(b"WEBVTT\n\nplain\n")
    ja.write_bytes(b"WEBVTT\n\njapanese\n")
    before = tree(env.drive_dir)

    with pytest.raises(replace.ReplaceError) as info:
        env.call(row.id, "New.mp4", env.source())

    assert info.value.code == "sidecar_owner_change"
    assert tree(env.drive_dir) == before


def test_i9_an_unchanged_stem_moves_no_sidecar(env):
    row = env.seed("Title.loft")
    vtt = env.path("a/Title.vtt")
    vtt.write_bytes(b"WEBVTT\n\nserved\n")
    before = vtt.stat().st_mtime_ns

    env.call(row.id, "Title.mp4", env.source())

    assert vtt.exists()
    assert vtt.read_bytes() == b"WEBVTT\n\nserved\n"
    assert vtt.stat().st_mtime_ns == before
    index = FolderSidecars.load(env.db, TEST_DRIVE, "a")
    assert [sidecar.name for sidecar in index.own("Title")] == ["Title.vtt"]


def test_i9_a_failed_old_file_delete_still_returns_the_replaced_row(
    env, monkeypatch, caplog
):
    row = env.seed("Title.loft")
    old_path = env.path("a/Title.loft")
    real_unlink, real_remove = os.unlink, os.remove

    def guard(real):
        def fake(path, *args, **kwargs):
            if os.fspath(path) == os.fspath(old_path):
                raise OSError("cannot delete the old file")
            return real(path, *args, **kwargs)

        return fake

    monkeypatch.setattr(os, "unlink", guard(real_unlink))
    monkeypatch.setattr(os, "remove", guard(real_remove))
    with caplog.at_level(logging.ERROR, logger="app.services.fileops"):
        result = env.call(row.id, "Title.mp4", env.source())

    assert result.file_path == "a/Title.mp4"
    assert old_path.read_bytes() == b'{"url": "https://example.invalid/v"}'
    messages = "\n".join(
        record.getMessage()
        for record in caplog.records
        if record.name == "app.services.fileops" and record.levelno >= logging.ERROR
    )
    assert row.id in messages
    assert "a/Title.loft" in messages


def test_i15_a_renaming_replace_emits_moved_then_updated_after_commits(env, monkeypatch):
    row = env.seed()
    spy = EventSpy(monkeypatch)
    spy.watch_commits(monkeypatch, env.db)

    env.call(row.id, "Title.mp4", env.source())

    assert spy.calls == [
        ("files.moved", {"file_ids": [row.id]}, [TEST_DRIVE]),
        ("files.updated", {"file_ids": [row.id]}, [TEST_DRIVE]),
    ]
    assert spy.index_of_first_event() > spy.index_of_last_commit()


def test_i15_a_same_name_replace_emits_only_updated(env, monkeypatch):
    row = env.seed("Title.mp4", body=b"old bytes", file_type="video",
                   mime="video/mp4")
    spy = EventSpy(monkeypatch)
    spy.watch_commits(monkeypatch, env.db)

    env.call(row.id, "Title.mp4", env.source())

    assert spy.calls == [("files.updated", {"file_ids": [row.id]}, [TEST_DRIVE])]
    assert spy.index_of_first_event() > spy.index_of_last_commit()


def test_i15_a_failed_call_emits_nothing(env, replace, monkeypatch):
    row = env.seed()
    spy = EventSpy(monkeypatch)

    with pytest.raises(replace.ReplaceError):
        env.call(row.id, "bad/name.mp4", env.source())

    assert spy.calls == []


def test_i24_sidecar_errors_is_accepted_and_left_empty(env):
    row = env.seed("Title.loft")
    vtt = env.path("a/Title.vtt")
    vtt.write_bytes(b"WEBVTT\n\nserved\n")
    before = vtt.stat().st_mtime_ns
    sidecar_errors: list[str] = []

    result = env.call(
        row.id, "Title.mp4", env.source(), sidecar_errors=sidecar_errors
    )

    assert sidecar_errors == []
    assert result.file_path == "a/Title.mp4"
    assert vtt.read_bytes() == b"WEBVTT\n\nserved\n"
    assert vtt.stat().st_mtime_ns == before


def test_i24_a_refused_call_leaves_sidecar_errors_empty(env, replace):
    row = env.seed("Title.loft")
    env.path("a/Title.vtt").write_bytes(b"WEBVTT\n\nserved\n")
    sidecar_errors: list[str] = []

    with pytest.raises(replace.ReplaceError) as info:
        env.call(
            row.id, "Title.m4a", env.source(name="audio.m4a"),
            sidecar_errors=sidecar_errors,
        )

    assert info.value.code == "sidecar_owner_change"
    assert sidecar_errors == []


def test_i25_a_same_stem_replace_keeps_every_owner(env):
    row = env.seed("A.mp4", body=b"a movie", file_type="video", mime="video/mp4")
    env.path("a/A.vtt").write_bytes(b"WEBVTT\n\nfor a\n")
    env.seed("B.mp4", body=b"b movie", file_type="video", mime="video/mp4")
    env.path("a/B.vtt").write_bytes(b"WEBVTT\n\nfor b\n")

    env.call(row.id, "A.mkv", env.source())

    index = FolderSidecars.load(env.db, TEST_DRIVE, "a")
    assert [sidecar.name for sidecar in index.own("A")] == ["A.vtt"]
    assert [sidecar.name for sidecar in index.own("B")] == ["B.vtt"]
    assert env.path("a/A.vtt").read_bytes() == b"WEBVTT\n\nfor a\n"
    assert env.path("a/B.vtt").read_bytes() == b"WEBVTT\n\nfor b\n"


def test_i38_the_publish_goes_through_atomic_write_helpers(env, monkeypatch):
    import app.services.atomic_write as atomic_write

    for name in ("stage_copy", "publish_staged", "set_aside", "put_back"):
        assert callable(getattr(atomic_write, name))

    calls = {"set_aside": 0, "publish_staged": 0}

    def recorder(name):
        real = _aw_original(name)

        def fake(*args, **kwargs):
            calls[name] += 1
            return real(*args, **kwargs)

        return fake

    patch_aw(monkeypatch, "set_aside", recorder("set_aside"))
    patch_aw(monkeypatch, "publish_staged", recorder("publish_staged"))

    row = env.seed("Title.mp4", body=b"old bytes", file_type="video",
                   mime="video/mp4")
    env.call(row.id, "Title.mp4", env.source())

    assert calls == {"set_aside": 1, "publish_staged": 1}


def test_i38_a_renaming_replace_does_not_set_aside_a_backup(env, monkeypatch):
    calls = {"set_aside": 0}
    real = _aw_original("set_aside")

    def fake(*args, **kwargs):
        calls["set_aside"] += 1
        return real(*args, **kwargs)

    patch_aw(monkeypatch, "set_aside", fake)
    row = env.seed()

    env.call(row.id, "Title.mp4", env.source())

    assert calls["set_aside"] == 0


def test_i38_fileops_contains_no_os_replace_of_its_own():
    import app.services.fileops as fileops

    assert callable(getattr(fileops, "replace_file_content"))
    source = Path(fileops.__file__).read_text(encoding="utf-8")
    for node in ast.walk(ast.parse(source)):
        if not isinstance(node, ast.Call) or not isinstance(node.func, ast.Attribute):
            continue
        owner = getattr(node.func.value, "id", None)
        assert not (node.func.attr == "replace" and owner in ("os", "_os"))
