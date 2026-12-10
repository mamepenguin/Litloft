"""SPEC-CORE-199: the scan write lock and the per-file-id lock.

Covers I12, I13, I27 and I34.
"""
from __future__ import annotations

import threading

from sqlalchemy import event

from app.models import File
from app.services import scanner as scanner_module
from tests.test_spec_core_199_support import (
    ABSENT_DRIVE,
    OTHER_DRIVE,
    TEST_DRIVE,
    _aw_original,
    block_helper,
    env,
    hidden_replace_leftovers,
    patch_aw,
    replace,  # noqa: F401 - fixture
    replace_call,
    row_snapshot,
    temp_name,
    tree,
)


def _complete_identity(row, old_path):
    from app.services.hash import compute_file_hash
    from app.services.mtime import read_modified_at

    row.file_size = old_path.stat().st_size
    row.file_hash = compute_file_hash(old_path)
    row.modified_at = read_modified_at(old_path)


def _thread(target):
    outcome: dict = {}

    def run():
        try:
            outcome["result"] = target()
        except BaseException as exc:  # noqa: BLE001 - the test reports it
            outcome["error"] = exc

    thread = threading.Thread(target=run, daemon=True)
    thread.start()
    return thread, outcome


def _call_with_new_session(env, file_id, new_filename, source):
    session = env.new_session()
    try:
        return replace_call(
            session, file_id, session.get(File, file_id).file_path, source, new_filename
        )
    finally:
        session.close()


def test_i12_a_scan_during_the_copy_changes_nothing_on_the_replaced_row(env, monkeypatch):
    row = env.seed()
    old_path = env.path(row.file_path)
    _complete_identity(row, old_path)
    env.db.commit()

    from app.services.scanner import _scan_and_register

    # A first scan stamps the row (chapters_probed_at, updated_at). I12 is
    # about what the replace's temporary file does to a row the scanner has
    # already seen, not about that first-time stamping.
    setup_session = env.new_session()
    try:
        _scan_and_register(setup_session, TEST_DRIVE)
    finally:
        setup_session.close()
    before = row_snapshot(env.db, row.id)

    entered = threading.Event()
    release = threading.Event()
    real_stage = _aw_original("stage_copy")

    def stage(*args, **kwargs):
        result = real_stage(*args, **kwargs)
        entered.set()
        if not release.wait(15):
            raise RuntimeError("stage_copy was never released")
        return result

    patch_aw(monkeypatch, "stage_copy", stage)

    def do_replace():
        session = env.new_session()
        try:
            return replace_call(
                session, row.id, row.file_path, env.source("copy.mp4"), "Title.mp4"
            )
        finally:
            session.close()

    replace_thread, replace_outcome = _thread(do_replace)
    assert entered.wait(15), "the copy never started"
    temporary = env.path("a") / temp_name(row.id, "Title.mp4")
    assert temporary.exists()

    def do_scan():
        session = env.new_session()
        try:
            return _scan_and_register(session, TEST_DRIVE)
        finally:
            session.close()

    scan_thread, scan_outcome = _thread(do_scan)
    scan_thread.join(15)
    assert not scan_thread.is_alive(), "a scan was blocked during the copy"
    assert "error" not in scan_outcome, repr(scan_outcome.get("error"))
    scan_result = scan_outcome["result"]

    assert scan_result["added"] == 0
    assert env.db.query(File).filter(File.file_path.like("%litloft-replace-tmp%")).count() == 0
    assert row_snapshot(env.db, row.id) == before
    assert old_path.exists()

    release.set()
    replace_thread.join(20)
    assert "error" not in replace_outcome, repr(replace_outcome.get("error"))


def test_i13_a_replace_waits_for_a_running_scan(env, monkeypatch):
    row = env.seed()
    old_path = env.path(row.file_path)
    old_bytes = old_path.read_bytes()

    scanned = threading.Event()
    release_scan = threading.Event()
    real_classify = scanner_module.classify
    blocked = {"once": False}

    def classify(name):
        if not blocked["once"]:
            blocked["once"] = True
            scanned.set()
            assert release_scan.wait(15)
        return real_classify(name)

    monkeypatch.setattr(scanner_module, "classify", classify)

    from app.services.scanner import _scan_and_register

    def do_scan():
        session = env.new_session()
        try:
            return _scan_and_register(session, TEST_DRIVE)
        finally:
            session.close()

    scan_thread, scan_outcome = _thread(do_scan)
    assert scanned.wait(15), "the scan never reached the walk"

    published = threading.Event()
    real_publish = _aw_original("publish_staged")

    def publish(*args, **kwargs):
        published.set()
        return real_publish(*args, **kwargs)

    patch_aw(monkeypatch, "publish_staged", publish)

    def do_replace():
        session = env.new_session()
        try:
            return replace_call(
                session, row.id, row.file_path, env.source("delayed.mp4"), "Title.mp4"
            )
        finally:
            session.close()

    replace_thread, replace_outcome = _thread(do_replace)
    assert not published.wait(0.5), "the replace published while a scan held the lock"
    assert old_path.read_bytes() == old_bytes
    assert not env.path("a/Title.mp4").exists()
    assert hidden_replace_leftovers(env.drive_dir) == [
        f"a/{temp_name(row.id, 'Title.mp4')}"
    ]

    release_scan.set()
    scan_thread.join(20)
    assert "error" not in scan_outcome, repr(scan_outcome.get("error"))
    assert published.wait(15), "the replace never published after the scan ended"
    replace_thread.join(20)
    assert "error" not in replace_outcome, repr(replace_outcome.get("error"))
    assert env.path("a/Title.mp4").exists()


def test_i13_a_scan_started_in_the_publish_window_reads_after_it_closes(env, monkeypatch):
    row = env.seed()

    window_open = threading.Event()
    release_publish = threading.Event()
    real_publish = _aw_original("publish_staged")

    def publish(*args, **kwargs):
        window_open.set()
        if not release_publish.wait(15):
            raise RuntimeError("publish_staged was never released")
        result = real_publish(*args, **kwargs)
        window_open.clear()
        return result

    patch_aw(monkeypatch, "publish_staged", publish)

    classified = threading.Event()
    real_classify = scanner_module.classify

    def classify(name):
        classified.set()
        return real_classify(name)

    monkeypatch.setattr(scanner_module, "classify", classify)

    def do_replace():
        session = env.new_session()
        try:
            return replace_call(
                session, row.id, row.file_path, env.source("window.mp4"), "Title.mp4"
            )
        finally:
            session.close()

    replace_thread, replace_outcome = _thread(do_replace)
    assert window_open.wait(15), "the replace never reached the publish window"

    from app.services.scanner import _scan_and_register

    scan_started = threading.Event()
    scan_thread_ident: dict = {}
    file_reads: list[bool] = []

    def before_execute(_conn, _cursor, statement, _params, _context, _many):
        if threading.get_ident() != scan_thread_ident.get("id"):
            return
        verb = statement.lstrip().split(None, 1)[0].upper()
        if verb == "SELECT" and "files" in statement:
            file_reads.append(window_open.is_set())

    event.listen(env.engine, "before_cursor_execute", before_execute)

    def do_scan():
        session = env.new_session()
        try:
            scan_thread_ident["id"] = threading.get_ident()
            scan_started.set()
            return _scan_and_register(session, TEST_DRIVE)
        finally:
            session.close()

    scan_thread, scan_outcome = _thread(do_scan)
    assert scan_started.wait(10)
    assert not classified.wait(0.5), "the scan walked the drive inside the publish window"

    release_publish.set()
    replace_thread.join(20)
    assert "error" not in replace_outcome, repr(replace_outcome.get("error"))
    scan_thread.join(20)
    event.remove(env.engine, "before_cursor_execute", before_execute)
    assert "error" not in scan_outcome, repr(scan_outcome.get("error"))
    assert file_reads, "the scan read no rows, so the observation proves nothing"
    assert not any(file_reads), "the scan read the drive's rows inside the publish window"
    result = scan_outcome["result"]
    assert (result["added"], result["missing"]) == (0, 0)
    assert classified.is_set()
    env.db.expire_all()
    assert env.db.get(File, row.id).file_path == "a/Title.mp4"


def test_i27_a_scan_holds_the_lock_process_while_a_missing_root_does_not(env, monkeypatch):
    from app.services.scanner import _scan_and_register

    row = env.seed()

    scanned = threading.Event()
    release_scan = threading.Event()
    other_drive_classified = threading.Event()
    test_drive_thread: dict = {}
    real_classify = scanner_module.classify
    blocked = {"once": False}

    def classify(name):
        if threading.get_ident() == test_drive_thread.get("id"):
            if not blocked["once"]:
                blocked["once"] = True
                scanned.set()
                assert release_scan.wait(15)
        else:
            other_drive_classified.set()
        return real_classify(name)

    monkeypatch.setattr(scanner_module, "classify", classify)

    def do_scan(drive_name):
        session = env.new_session()
        try:
            return _scan_and_register(session, drive_name)
        finally:
            session.close()

    def first_scan():
        test_drive_thread["id"] = threading.get_ident()
        return do_scan(TEST_DRIVE)

    holding_thread, holding_outcome = _thread(first_scan)
    assert scanned.wait(15), "the scan never reached the walk"

    other_thread, other_outcome = _thread(lambda: do_scan(OTHER_DRIVE))
    assert not other_drive_classified.wait(0.5), (
        "a scan of another drive ran while one scan held the lock"
    )

    def do_missing_scan():
        session = env.new_session()
        try:
            return _scan_and_register(session, ABSENT_DRIVE)
        finally:
            session.close()

    missing_thread, missing_outcome = _thread(do_missing_scan)
    missing_thread.join(3)
    assert not missing_thread.is_alive(), "a missing root was blocked on the scan lock"

    release_scan.set()
    holding_thread.join(20)
    other_thread.join(20)

    assert "error" not in holding_outcome, repr(holding_outcome.get("error"))
    assert "error" not in other_outcome, repr(other_outcome.get("error"))
    assert "error" not in missing_outcome, repr(missing_outcome.get("error"))
    assert other_drive_classified.is_set()
    assert missing_outcome["result"] == {
        "added": 0, "missing": 0, "recovered": 0, "moved": 0, "total": 0,
    }


def test_i27_a_scan_that_raises_releases_the_lock(env, monkeypatch):
    from app.services.scanner import _scan_and_register

    row = env.seed()
    real_classify = scanner_module.classify

    def failing_classify(name):
        raise RuntimeError("the scan failed")

    monkeypatch.setattr(scanner_module, "classify", failing_classify)

    def do_scan():
        session = env.new_session()
        try:
            return _scan_and_register(session, TEST_DRIVE)
        finally:
            session.close()

    scan_thread, scan_outcome = _thread(do_scan)
    scan_thread.join(20)
    assert not scan_thread.is_alive()
    assert isinstance(scan_outcome.get("error"), RuntimeError)

    monkeypatch.setattr(scanner_module, "classify", real_classify)
    replace_thread, replace_outcome = _thread(
        lambda: _call_with_new_session(
            env, row.id, "Title.mp4", env.source("after-failed-scan.mp4")
        )
    )
    replace_thread.join(20)
    assert not replace_thread.is_alive(), "the failed scan did not release the lock"
    assert "error" not in replace_outcome, repr(replace_outcome.get("error"))
    assert replace_outcome["result"].file_path == "a/Title.mp4"


def test_i34_a_second_call_for_the_same_id_waits_for_the_first(env, monkeypatch):
    from app.services.fileops import ReplaceTargetChanged

    row = env.seed()
    old_path = env.path(row.file_path)
    before = tree(env.drive_dir)

    entered = threading.Event()
    release = threading.Event()
    block_helper(monkeypatch, "stage_copy", entered, release)

    first_thread, first_outcome = _thread(
        lambda: _call_with_new_session(env, row.id, "Title.mp4", env.source("first.mp4"))
    )
    assert entered.wait(15)

    attempted = threading.Event()

    def second_call():
        session = env.new_session()
        try:
            attempted.set()
            return replace_call(
                session, row.id, row.file_path, env.source("second.mp4"), "Title.mp4"
            )
        finally:
            session.close()

    second_thread, second_outcome = _thread(second_call)
    assert attempted.wait(10)
    finished_early = second_thread.join(0.5)
    assert not finished_early, "the second call for the same id ran while the first was live"
    assert tree(env.drive_dir) == before
    assert old_path.exists()

    release.set()
    first_thread.join(20)
    second_thread.join(20)

    assert "error" not in first_outcome, repr(first_outcome.get("error"))
    assert isinstance(second_outcome.get("error"), ReplaceTargetChanged)
    env.db.expire_all()
    assert env.db.get(File, row.id).file_path == "a/Title.mp4"


def test_i34_calls_for_different_ids_do_not_wait_on_each_other(env, monkeypatch):
    first = env.seed("First.loft", folder="a")
    second = env.seed("Second.loft", folder="b")

    entered = threading.Event()
    release = threading.Event()
    block_helper(
        monkeypatch, "stage_copy", entered, release,
        only_when=lambda *args, **kwargs: first.id
        in str(args[1] if len(args) > 1 else kwargs.get("temporary")),
    )

    first_thread, first_outcome = _thread(
        lambda: _call_with_new_session(
            env, first.id, "First.mp4", env.source("first.mp4")
        )
    )
    assert entered.wait(15)

    second_result = env.call(second.id, "Second.mp4", env.source("second.mp4"))

    assert second_result.id == second.id
    assert env.path("b/Second.mp4").exists()
    assert first_thread.is_alive(), "the first call finished before it was released"

    release.set()
    first_thread.join(20)
    assert "error" not in first_outcome, repr(first_outcome.get("error"))
