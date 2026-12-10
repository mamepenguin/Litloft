"""SPEC-CORE-199: failures leave the old content where it was.

Covers I3, I10, I14, I14b, I22, I33 and I35.
"""
from __future__ import annotations

import errno
import logging
import os
import threading
from pathlib import Path

import pytest
from sqlalchemy import event, text
from sqlalchemy.exc import OperationalError

from app.models import File, FileExif
from tests.test_spec_core_199_support import (
    LOFT_MIME,
    TEST_DRIVE,
    _aw_original,
    assert_source_untouched,
    backup_name,
    chapters_snapshot,
    env,
    exif_snapshot,
    fail_helper,
    hidden_replace_leftovers,
    patch_aw,
    replace,  # noqa: F401 - fixture
    row_snapshot,
    source_state,
    temp_name,
    tree,
    utcnow,
)

OLD_BYTES = b"OLD CONTENT THAT MUST SURVIVE"
NEW_NAME = "Title.mp4"


def _seed(mode, env):
    if mode == "rename":
        row = env.seed("Title.loft", body=OLD_BYTES, file_type="video", mime=LOFT_MIME)
        old_rel = "a/Title.loft"
    else:
        row = env.seed("Title.mp4", body=OLD_BYTES, file_type="video", mime="video/mp4")
        old_rel = "a/Title.mp4"
    env.add_chapter(row.id, "Kept chapter", 0.0, 2.0, 0, "curated")
    env.db.add(FileExif(file_id=row.id, make="KEEPCAM", model="KEEP"))
    env.db.commit()
    return row, old_rel


def _arm_commit_failure(env, monkeypatch):
    armed = {"on": False}
    real_publish = _aw_original("publish_staged")

    def publish(*args, **kwargs):
        result = real_publish(*args, **kwargs)
        armed["on"] = True
        return result

    patch_aw(monkeypatch, "publish_staged", publish)

    real_commit = env.db.commit

    def commit(*args, **kwargs):
        if armed["on"]:
            armed["on"] = False
            raise OperationalError("COMMIT", None, Exception("database is locked"))
        return real_commit(*args, **kwargs)

    monkeypatch.setattr(env.db, "commit", commit)
    return armed


def _fail_deleting(path, monkeypatch):
    real_unlink, real_remove = os.unlink, os.remove

    def guarded(real):
        def fake(target, *args, **kwargs):
            if os.fspath(target) == os.fspath(path):
                raise OSError("cannot delete the file")
            return real(target, *args, **kwargs)

        return fake

    monkeypatch.setattr(os, "unlink", guarded(real_unlink))
    monkeypatch.setattr(os, "remove", guarded(real_remove))


def _inject(kind, env, monkeypatch):
    """Install the failure; returns (code, leftover_rel)."""
    if kind == "copy_enospc":
        fail_helper(monkeypatch, "stage_copy", OSError(errno.ENOSPC, "no space"))
        return "copy_refused", None
    if kind == "copy_eacces":
        fail_helper(monkeypatch, "stage_copy", OSError(errno.EACCES, "denied"))
        return "copy_refused", None
    if kind == "copy_enoent":
        fail_helper(monkeypatch, "stage_copy", FileNotFoundError("source vanished"))
        return "source_not_file", None
    if kind == "copy_eio":
        fail_helper(monkeypatch, "stage_copy", OSError(errno.EIO, "i/o error"))
        return "copy_failed", None
    if kind == "set_aside":
        fail_helper(monkeypatch, "set_aside", OSError(errno.EIO, "rename failed"))
        return "write_failed", None
    if kind == "publish":
        fail_helper(monkeypatch, "publish_staged", OSError(errno.EIO, "replace failed"))
        return "write_failed", None
    if kind == "commit":
        _arm_commit_failure(env, monkeypatch)
        return "commit_failed", None
    if kind == "reversal_put_back":
        fail_helper(monkeypatch, "publish_staged", OSError(errno.EIO, "replace failed"))
        fail_helper(monkeypatch, "put_back", OSError(errno.EIO, "put back failed"))
        return "reversal_failed", "backup"
    if kind == "reversal_delete_new":
        _arm_commit_failure(env, monkeypatch)
        return "reversal_failed", "new"
    if kind == "unexpected":
        fail_helper(monkeypatch, "publish_staged", RuntimeError("unexpected"))
        return None, None
    raise AssertionError(f"unknown injection {kind}")


FAILURE_KINDS = {
    "rename": [
        "copy_enospc", "copy_eacces", "copy_enoent", "copy_eio",
        "publish", "commit", "reversal_delete_new", "unexpected",
    ],
    "same-name": [
        "copy_enospc", "copy_eacces", "copy_enoent", "copy_eio",
        "set_aside", "publish", "commit", "reversal_put_back", "unexpected",
    ],
}
PARAMS = [
    pytest.param(mode, kind, id=f"{mode}-{kind}")
    for mode, kinds in FAILURE_KINDS.items()
    for kind in kinds
]


def _scan_completes(env, timeout: float = 15.0) -> None:
    from app.services.scanner import _scan_and_register

    session = env.new_session()
    outcome: dict = {}

    def run():
        try:
            outcome["result"] = _scan_and_register(session, TEST_DRIVE)
        except BaseException as exc:  # noqa: BLE001 - the assertion reports it
            outcome["error"] = exc
        finally:
            session.close()

    thread = threading.Thread(target=run, daemon=True)
    thread.start()
    thread.join(timeout)
    assert not thread.is_alive(), "the scan write lock was not released"
    assert "error" not in outcome, repr(outcome.get("error"))


@pytest.mark.parametrize("mode,kind", PARAMS)
def test_i10_i14b_a_failure_with_a_successful_reversal_undoes_everything(
    env, replace, monkeypatch, caplog, mode, kind
):
    row, old_rel = _seed(mode, env)
    source = env.source()
    source_before = source_state(source)
    before = {
        "row": row_snapshot(env.db, row.id),
        "chapters": chapters_snapshot(env.db, row.id),
        "exif": exif_snapshot(env.db, row.id),
        "drive": tree(env.drive_dir),
    }
    old_path = env.path(old_rel)

    with caplog.at_level(logging.ERROR, logger="app.services.fileops"):
        if mode == "rename" and kind == "reversal_delete_new":
            # The delete of the new file is part of the reversal; fail only that.
            _arm_commit_failure(env, monkeypatch)
            _fail_deleting(env.path("a/Title.mp4"), monkeypatch)
            code, leftover = "reversal_failed", "new"
        else:
            code, leftover = _inject(kind, env, monkeypatch)

        if code is None:
            with pytest.raises(RuntimeError):
                env.call(row.id, NEW_NAME, source)
        else:
            with pytest.raises(replace.ReplaceError) as info:
                env.call(row.id, NEW_NAME, source)
            assert type(info.value) is replace.ReplaceError
            assert info.value.code == code

    if leftover is None:
        assert hidden_replace_leftovers(env.drive_dir) == []
        assert tree(env.drive_dir) == before["drive"]
    else:
        if leftover == "backup":
            expected_backup = env.path("a") / backup_name(row.id, row.filename)
            assert expected_backup.read_bytes() == OLD_BYTES
            assert not old_path.exists()
            assert hidden_replace_leftovers(env.drive_dir) == [
                f"a/{expected_backup.name}"
            ]
        else:
            new_path = env.path("a/Title.mp4")
            assert new_path.exists() and new_path.read_bytes() != OLD_BYTES
            assert old_path.read_bytes() == OLD_BYTES
            assert hidden_replace_leftovers(env.drive_dir) == []
        messages = "\n".join(
            record.getMessage()
            for record in caplog.records
            if record.name == "app.services.fileops" and record.levelno >= logging.ERROR
        )
        assert row.id in messages
        assert (
            ("a/" + backup_name(row.id, row.filename)) in messages
            or "a/Title.mp4" in messages
        )

    if leftover is None:
        assert old_path.read_bytes() == OLD_BYTES
    assert not (env.path("a") / temp_name(row.id, NEW_NAME)).exists()
    if mode == "rename" and leftover is None:
        assert not env.path("a/Title.mp4").exists()
    assert row_snapshot(env.db, row.id) == before["row"]
    assert chapters_snapshot(env.db, row.id) == before["chapters"]
    assert exif_snapshot(env.db, row.id) == before["exif"]
    source_untouched = __import__(
        "tests.test_spec_core_199_support", fromlist=["assert_source_untouched"]
    ).assert_source_untouched
    source_untouched(source, source_before)

    # I14b: the session is usable, and I33: the scan write lock is free.
    assert env.db.get(File, row.id).file_path == old_rel
    env.db.execute(text("SELECT 1"))
    _scan_completes(env)


def test_i10_a_same_name_publish_keeps_the_old_content_in_the_backup(env, monkeypatch):
    row, old_rel = _seed("same-name", env)
    old_path = env.path(old_rel)
    final = env.path("a/Title.mp4")
    backup = env.path("a") / backup_name(row.id, row.filename)
    source = env.source()
    source_body = source.read_bytes()
    seen: dict = {}
    real_set_aside = _aw_original("set_aside")
    real_publish = _aw_original("publish_staged")

    def set_aside(*args, **kwargs):
        result = real_set_aside(*args, **kwargs)
        path = args[0] if args else kwargs.get("path")
        target = args[1] if len(args) > 1 else kwargs.get("backup")
        seen["after_set_aside"] = (Path(path).exists(), Path(target).read_bytes())
        return result

    def publish(*args, **kwargs):
        seen["before_publish"] = (final.exists(), backup.read_bytes())
        result = real_publish(*args, **kwargs)
        seen["after_publish"] = (old_path.read_bytes(), backup.read_bytes())
        return result

    patch_aw(monkeypatch, "set_aside", set_aside)
    patch_aw(monkeypatch, "publish_staged", publish)

    env.call(row.id, "Title.mp4", source)

    assert seen["after_set_aside"] == (False, OLD_BYTES)
    assert seen["before_publish"] == (False, OLD_BYTES)
    assert seen["after_publish"] == (source_body, OLD_BYTES)


def test_i10_a_renaming_publish_never_empties_the_old_path(env, monkeypatch):
    row, old_rel = _seed("rename", env)
    old_path = env.path(old_rel)
    final = env.path("a/Title.mp4")
    seen: list[tuple[bytes, bool]] = []
    real_publish = _aw_original("publish_staged")

    def publish(*args, **kwargs):
        seen.append((old_path.read_bytes(), final.exists()))
        return real_publish(*args, **kwargs)

    patch_aw(monkeypatch, "publish_staged", publish)

    env.call(row.id, "Title.mp4", env.source())

    assert seen == [(OLD_BYTES, False)]


def test_i3_no_database_write_happens_before_the_copy_finishes(env, monkeypatch):
    row = env.seed()
    real_stage = _aw_original("stage_copy")
    copied = threading.Event()

    def stage(*args, **kwargs):
        try:
            return real_stage(*args, **kwargs)
        finally:
            copied.set()

    patch_aw(monkeypatch, "stage_copy", stage)
    writes: list[tuple[str, bool]] = []

    def before_execute(_conn, _cursor, statement, _params, _context, _many):
        verb = statement.lstrip().split(None, 1)[0].upper()
        if verb in ("INSERT", "UPDATE", "DELETE", "REPLACE"):
            writes.append((statement, copied.is_set()))

    event.listen(env.engine, "before_cursor_execute", before_execute)
    try:
        env.call(row.id, "Title.mp4", env.source())
    finally:
        event.remove(env.engine, "before_cursor_execute", before_execute)

    assert writes, "the call made no write, so the observation proves nothing"
    assert all(done for _statement, done in writes), [
        statement for statement, done in writes if not done
    ]


def _inject_step3(monkeypatch, kind):
    """Make one call of step 3 (describe the staged copy) raise."""
    import app.services.fileops as fileops

    if kind == "stat":
        real_stat = Path.stat

        def fake_stat(self, *args, **kwargs):
            if "litloft-replace-tmp" in self.name:
                raise OSError(errno.EIO, "stat of the staged copy failed")
            return real_stat(self, *args, **kwargs)

        monkeypatch.setattr(Path, "stat", fake_stat)
        return OSError
    if kind == "hash":
        def boom(_path):
            raise OSError(errno.EIO, "hashing the staged copy failed")

        monkeypatch.setattr(fileops, "compute_file_hash", boom)
        return OSError
    if kind == "probe":
        def boom(_path):
            raise OSError(errno.EIO, "probing the staged copy failed")

        monkeypatch.setattr(fileops, "get_video_duration", boom)
        return OSError
    if kind == "unexpected":
        def boom(*_args, **_kwargs):
            raise RuntimeError("describing the staged copy failed")

        monkeypatch.setattr(fileops, "refine_classification_with_probe", boom)
        return RuntimeError
    if kind in ("interrupt", "exit"):
        error = KeyboardInterrupt() if kind == "interrupt" else SystemExit(3)

        def boom(*_args, **_kwargs):
            raise error

        monkeypatch.setattr(fileops, "refine_classification_with_probe", boom)
        return type(error)
    raise AssertionError(f"unknown step 3 injection {kind}")


@pytest.mark.parametrize(
    "kind", ["stat", "hash", "probe", "unexpected"],
)
def test_i10_i33_a_step_3_failure_removes_the_temporary_and_is_a_replace_error(
    env, replace, monkeypatch, kind,
):
    row, old_rel = _seed("rename", env)
    old_path = env.path(old_rel)
    source = env.source()
    source_before = source_state(source)
    before = {
        "row": row_snapshot(env.db, row.id),
        "chapters": chapters_snapshot(env.db, row.id),
        "exif": exif_snapshot(env.db, row.id),
        "drive": tree(env.drive_dir),
    }
    raised = _inject_step3(monkeypatch, kind)

    with pytest.raises(replace.ReplaceError) as info:
        env.call(row.id, NEW_NAME, source)

    # I10: the old file and the row are as before, with no temporary or final file.
    assert type(info.value) is replace.ReplaceError
    if raised is OSError:
        assert info.value.code == "copy_failed"
    elif raised is RuntimeError:
        assert info.value.code == "unexpected"
        assert isinstance(info.value.__cause__, raised)
    assert hidden_replace_leftovers(env.drive_dir) == []
    assert tree(env.drive_dir) == before["drive"]
    assert old_path.read_bytes() == OLD_BYTES
    assert not env.path("a/Title.mp4").exists()
    assert row_snapshot(env.db, row.id) == before["row"]
    assert chapters_snapshot(env.db, row.id) == before["chapters"]
    assert exif_snapshot(env.db, row.id) == before["exif"]
    assert_source_untouched(source, source_before)


@pytest.mark.parametrize("kind", ["interrupt", "exit"])
def test_i33_an_interrupt_during_step_3_removes_the_temporary_and_propagates(
    env, monkeypatch, kind,
):
    row, old_rel = _seed("rename", env)
    old_path = env.path(old_rel)
    before = {
        "row": row_snapshot(env.db, row.id),
        "drive": tree(env.drive_dir),
    }
    raised = _inject_step3(monkeypatch, kind)

    with pytest.raises(raised):
        env.call(row.id, NEW_NAME, env.source())

    assert hidden_replace_leftovers(env.drive_dir) == []
    assert tree(env.drive_dir) == before["drive"]
    assert old_path.read_bytes() == OLD_BYTES
    assert not env.path("a/Title.mp4").exists()
    assert row_snapshot(env.db, row.id) == before["row"]


def _stage_then(env, monkeypatch, mutation):
    real_stage = _aw_original("stage_copy")

    def stage(*args, **kwargs):
        mutation()
        return real_stage(*args, **kwargs)

    patch_aw(monkeypatch, "stage_copy", stage)


def _set_columns(env, file_id, **columns):
    other = env.new_session()
    try:
        other.query(File).filter(File.id == file_id).update(columns)
        other.commit()
    finally:
        other.close()


MUTATIONS = [
    pytest.param("trashed", id="trashed-during-copy"),
    pytest.param("missing", id="missing-during-copy"),
    pytest.param("renamed", id="renamed-during-copy"),
    pytest.param("moved", id="moved-during-copy"),
    pytest.param("final-name-on-disk", id="final-name-taken-during-copy"),
    pytest.param("active-row-at-final", id="active-row-at-final-during-copy"),
]


@pytest.mark.parametrize("mutation", MUTATIONS)
def test_i14_a_change_during_the_copy_is_caught_by_the_publish_re_read(
    env, replace, monkeypatch, mutation
):
    row = env.seed("Title.loft", body=OLD_BYTES, file_type="video", mime=LOFT_MIME)
    old_path = env.path("a/Title.loft")
    source = env.source()
    source_before = source_state(source)
    expected_rows: list[str] | None = None

    if mutation == "trashed":
        _stage_then(env, monkeypatch,
                    lambda: _set_columns(env, row.id, deleted_at=utcnow()))
    elif mutation == "missing":
        _stage_then(env, monkeypatch,
                    lambda: _set_columns(env, row.id, missing_since=utcnow()))
    elif mutation == "renamed":
        _stage_then(env, monkeypatch,
                    lambda: _set_columns(env, row.id, file_path="a/Moved.loft"))
    elif mutation == "moved":
        _stage_then(
            env, monkeypatch,
            lambda: _set_columns(
                env, row.id, file_path="b/Title.loft", folder_path="b"
            ),
        )
    elif mutation == "final-name-on-disk":
        def create_held_file():
            env.path("a/Title.mp4").write_bytes(b"held during the copy")

        _stage_then(env, monkeypatch, create_held_file)
        expected_rows = ["a/Title.loft"]
    else:
        def create_active_row():
            other = env.new_session()
            try:
                env.path("a/Title.mp4").write_bytes(b"active row's bytes")
                other.add(
                    File(
                        id="active000001",
                        filename="Title.mp4",
                        title="Title",
                        drive=TEST_DRIVE,
                        folder_path="a",
                        file_path="a/Title.mp4",
                        file_size=17,
                        file_type="video",
                        mime_type="video/mp4",
                    )
                )
                other.commit()
            finally:
                other.close()

        _stage_then(env, monkeypatch, create_active_row)
        expected_rows = ["a/Title.mp4", "a/Title.loft"]

    if mutation in ("final-name-on-disk", "active-row-at-final"):
        with pytest.raises(replace.ReplaceNameTaken) as info:
            env.call(row.id, NEW_NAME, source)
        assert info.value.code == "name_taken"
    else:
        with pytest.raises(replace.ReplaceTargetChanged) as info:
            env.call(row.id, NEW_NAME, source)
        assert info.value.code == "target_changed"

    assert old_path.read_bytes() == OLD_BYTES
    assert not (env.path("a") / temp_name(row.id, NEW_NAME)).exists()
    if mutation in ("trashed", "missing", "renamed", "moved"):
        assert not env.path("a/Title.mp4").exists()
    check_source = __import__(
        "tests.test_spec_core_199_support", fromlist=["assert_source_untouched"]
    ).assert_source_untouched
    check_source(source, source_before)
    assert hidden_replace_leftovers(env.drive_dir) == []

    if mutation == "trashed":
        assert row_snapshot(env.db, row.id)["deleted_at"] is not None
    elif mutation == "missing":
        assert row_snapshot(env.db, row.id)["missing_since"] is not None
    elif mutation == "renamed":
        assert row_snapshot(env.db, row.id)["file_path"] == "a/Moved.loft"
    elif mutation == "moved":
        snapshot = row_snapshot(env.db, row.id)
        assert (snapshot["file_path"], snapshot["folder_path"]) == ("b/Title.loft", "b")
    else:
        assert sorted(entry.file_path for entry in env.db.query(File).all()) == sorted(expected_rows)
        assert env.db.get(File, row.id).file_path == "a/Title.loft"

    env.db.execute(text("SELECT 1"))
    _scan_completes(env)


def test_i22_a_purged_ghost_comes_back_and_keeps_its_picture_on_failure(
    env, replace, monkeypatch
):
    row = env.seed("Title.loft", body=OLD_BYTES)
    ghost = env.seed(
        "Title.mp4", write=False, deleted_at=utcnow(), file_type="video",
        mime="video/mp4", thumbnail_path="ghost/picture.jpg",
    )
    ghost_file = env.thumbnail("ghost/picture.jpg", b"ghost picture")
    ghost_before = row_snapshot(env.db, ghost.id)
    _arm_commit_failure(env, monkeypatch)

    with pytest.raises(replace.ReplaceError) as info:
        env.call(row.id, "Title.mp4", env.source())

    assert info.value.code == "commit_failed"
    assert row_snapshot(env.db, ghost.id) == ghost_before
    assert ghost_file.exists()
    assert env.path(row.file_path).read_bytes() == OLD_BYTES
    assert not env.path("a/Title.mp4").exists()
    assert hidden_replace_leftovers(env.drive_dir) == []


def test_i22_a_successful_replace_removes_the_ghost_and_its_picture(env):
    row = env.seed("Title.loft")
    ghost = env.seed(
        "Title.mp4", write=False, deleted_at=utcnow(), file_type="video",
        mime="video/mp4", thumbnail_path="ghost/picture.jpg",
    )
    ghost_file = env.thumbnail("ghost/picture.jpg", b"ghost picture")

    env.call(row.id, "Title.mp4", env.source())

    assert env.db.get(File, ghost.id) is None
    assert not ghost_file.exists()


def test_i35_a_held_backup_name_refuses_before_any_rename(env, replace, caplog):
    row = env.seed("Title.mp4", body=OLD_BYTES, file_type="video", mime="video/mp4")
    old_path = env.path("a/Title.mp4")
    held = env.path("a") / backup_name(row.id, "Title.mp4")
    held.write_bytes(b"crashed earlier call")
    before = tree(env.drive_dir)
    row_before = row_snapshot(env.db, row.id)
    source = env.source()
    source_before = source_state(source)

    with caplog.at_level(logging.WARNING, logger="app.services.fileops"):
        with pytest.raises(replace.ReplaceError) as info:
            env.call(row.id, "Title.mp4", source)

    assert type(info.value) is replace.ReplaceError
    assert info.value.code == "backup_exists"
    assert held.read_bytes() == b"crashed earlier call"
    assert old_path.read_bytes() == OLD_BYTES
    assert tree(env.drive_dir) == before
    assert not (env.path("a") / temp_name(row.id, "Title.mp4")).exists()
    assert row_snapshot(env.db, row.id) == row_before
    from tests.test_spec_core_199_support import assert_source_untouched

    assert_source_untouched(source, source_before)
    messages = "\n".join(
        record.getMessage()
        for record in caplog.records
        if record.name == "app.services.fileops" and record.levelno >= logging.WARNING
    )
    assert row.id in messages
    assert f"a/{held.name}" in messages
