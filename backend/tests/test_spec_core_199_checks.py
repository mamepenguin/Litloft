"""SPEC-CORE-199: every refusal is a check, and a check leaves no trace.

Covers I1, I2, I21, I25 (the refusal half), I26 and the recognition half of I36.
"""
from __future__ import annotations

import os
import unicodedata

import pytest
from fastapi import HTTPException

from app.models import File
from tests.nfd_helpers import require_sensitive_fs
from tests.test_spec_core_199_support import (
    ABSENT_DRIVE,
    FILE_DRIVE,
    TEST_DRIVE,
    env,
    hidden_replace_leftovers,
    replace,  # noqa: F401 - fixture
    row_snapshot,
    source_state,
    assert_source_untouched,
    tree,
)


class Case:
    def __init__(self, row, new_filename, source, error, code, *,
                 names=None, expected_file_path=None):
        self.row = row
        self.new_filename = new_filename
        self.source = source
        self.error = error
        self.code = code
        self.names = names
        self.expected_file_path = expected_file_path


def all_rows(session) -> list[dict]:
    session.expire_all()
    return [
        {column.name: getattr(row, column.name) for column in File.__table__.columns}
        for row in session.query(File).order_by(File.id).all()
    ]


class RefusalTrace:
    def __init__(self, env):
        self.drive = tree(env.drive_dir)
        self.rows = all_rows(env.db)
        self.thumbs = tree(env.thumbs)

    def unchanged(self, env):
        assert tree(env.drive_dir) == self.drive
        assert all_rows(env.db) == self.rows
        assert tree(env.thumbs) == self.thumbs
        assert hidden_replace_leftovers(env.drive_dir) == []


# -- the rows of the I2 table ------------------------------------------------


def _nonexistent_row(env):
    return Case(
        None, "Title.mp4", env.source(), "ReplaceTargetChanged", "target_changed"
    )


def _trashed_row(env):
    from tests.test_spec_core_199_support import utcnow

    row = env.seed(deleted_at=utcnow())
    return Case(row, "Title.mp4", env.source(), "ReplaceTargetChanged", "target_changed")


def _missing_row(env):
    from tests.test_spec_core_199_support import utcnow

    row = env.seed(missing_since=utcnow())
    return Case(row, "Title.mp4", env.source(), "ReplaceTargetChanged", "target_changed")


def _expected_path_mismatch(env):
    row = env.seed()
    return Case(
        row, "Title.mp4", env.source(), "ReplaceTargetChanged", "target_changed",
        expected_file_path="a/Elsewhere.loft",
    )


def _old_file_absent(env):
    row = env.seed()
    env.path(row.file_path).unlink()
    return Case(row, "Title.mp4", env.source(), "ReplaceTargetChanged", "target_changed")


def _final_name_on_disk(env):
    row = env.seed()
    env.path("a/Title.mp4").write_bytes(b"held on disk")
    return Case(row, "Title.mp4", env.source(), "ReplaceNameTaken", "name_taken")


def _active_row_at_final_path(env):
    row = env.seed()
    env.seed("Title.mp4", body=b"held by a row", file_type="video", mime="video/mp4")
    return Case(row, "Title.mp4", env.source(), "ReplaceNameTaken", "name_taken")


def _carry_name_taken(env):
    row = env.seed("Old.loft")
    env.path("a/Old.vtt").write_bytes(b"WEBVTT\n\nold\n")
    env.seed("Song.mp4", body=b"other video", file_type="video", mime="video/mp4")
    env.path("a/Song.vtt").write_bytes(b"WEBVTT\n\nanother row's bytes\n")
    return Case(
        row, "Song.mkv", env.source(), "ReplaceNameTaken", "subtitle_name_taken",
        names=["a/Song.vtt"],
    )


def _drive_unknown(env):
    row = env.seed()
    row.drive = "no-such-drive"
    env.db.commit()
    return Case(row, "Title.mp4", env.source(), "ReplaceError", "drive_unknown")


def _drive_unavailable(env):
    row = env.seed()
    row.drive = ABSENT_DRIVE
    env.db.commit()
    return Case(row, "Title.mp4", env.source(), "ReplaceError", "drive_unavailable")


def _invalid_name(env):
    row = env.seed()
    return Case(row, "bad/name.mp4", env.source(), "ReplaceError", "invalid_name")


def _subtitle_extension(env):
    row = env.seed()
    return Case(row, "Title.vtt", env.source(), "ReplaceError", "subtitle_extension_reserved")


def _markdown_new_name(env):
    row = env.seed()
    return Case(row, "Note.md", env.source(), "ReplaceError", "markdown_not_supported")


def _markdown_old_row(env):
    row = env.seed("Note.md", body=b"# a note\n", file_type="document", mime="text/markdown")
    return Case(row, "Note.mp4", env.source(), "ReplaceError", "markdown_not_supported")


def _source_not_file(env):
    row = env.seed()
    return Case(row, "Title.mp4", env.src_dir / "nowhere.mp4", "ReplaceError", "source_not_file")


def _ambiguous_path(env):
    require_sensitive_fs(env.tmp_path)
    stored = unicodedata.normalize("NFC", "がっこうばなな.loft")
    full = unicodedata.normalize("NFD", stored)
    mixed = unicodedata.normalize("NFD", "が") + "っこうばなな.loft"
    assert len({stored, full, mixed}) == 3
    (env.drive_dir / "a").mkdir(parents=True, exist_ok=True)
    (env.drive_dir / "a" / full).write_bytes(b"one")
    (env.drive_dir / "a" / mixed).write_bytes(b"two")
    row = env.seed(stored, write=False)
    return Case(row, "Title.mp4", env.source(), "ReplaceError", "ambiguous_path")


def _outside_drive(env):
    outside = env.tmp_path / "outside"
    outside.mkdir()
    (env.drive_dir / "a").mkdir(exist_ok=True)
    os.symlink(outside, env.drive_dir / "a" / "link")
    row = env.seed("Old.loft", folder="a/link")
    return Case(row, "New.mp4", env.source(), "ReplaceError", "outside_drive")


def _sidecar_owner_change_audio(env):
    row = env.seed()
    env.path("a/Title.vtt").write_bytes(b"WEBVTT\n\nhello\n")
    return Case(row, "Title.m4a", env.source(name="audio.m4a"), "ReplaceError",
                "sidecar_owner_change")


def _sidecar_from_no_owner(env):
    row = env.seed("Old.loft")
    env.path("a/Old.vtt").write_bytes(b"WEBVTT\n\nold\n")
    env.path("a/New.vtt").write_bytes(b"WEBVTT\n\nunowned bytes\n")
    return Case(row, "New.mp4", env.source(), "ReplaceError", "sidecar_owner_change")


def _sidecar_of_another_row(env):
    row = env.seed(
        "Title.m4a", body=b"audio bytes", file_type="audio", mime="audio/mp4"
    )
    env.seed("Title.mp4", body=b"video bytes", file_type="video", mime="video/mp4")
    env.path("a/Title.ja.vtt").write_bytes(b"WEBVTT\n\njapanese\n")
    return Case(
        row, "Title.ja.mp4", env.source(), "ReplaceError", "sidecar_owner_change"
    )


REFUSALS = [
    pytest.param(_nonexistent_row, id="nonexistent-row"),
    pytest.param(_trashed_row, id="trashed"),
    pytest.param(_missing_row, id="missing"),
    pytest.param(_expected_path_mismatch, id="expected-path-mismatch"),
    pytest.param(_old_file_absent, id="old-file-absent"),
    pytest.param(_final_name_on_disk, id="final-name-on-disk"),
    pytest.param(_active_row_at_final_path, id="active-row-at-final-path"),
    pytest.param(_carry_name_taken, id="carry-name-taken"),
    pytest.param(_drive_unknown, id="drive-unknown"),
    pytest.param(_drive_unavailable, id="drive-unavailable"),
    pytest.param(_invalid_name, id="invalid-name"),
    pytest.param(_subtitle_extension, id="subtitle-extension-reserved"),
    pytest.param(_markdown_new_name, id="markdown-new-name"),
    pytest.param(_markdown_old_row, id="markdown-old-row"),
    pytest.param(_source_not_file, id="source-not-file"),
    pytest.param(_ambiguous_path, id="ambiguous-path"),
    pytest.param(_outside_drive, id="outside-drive"),
    pytest.param(_sidecar_owner_change_audio, id="sidecar-owner-change-audio"),
    pytest.param(_sidecar_from_no_owner, id="sidecar-owner-change-no-owner"),
    pytest.param(_sidecar_of_another_row, id="sidecar-of-another-row"),
]


@pytest.mark.parametrize("build", REFUSALS)
def test_i2_a_refusal_is_the_named_replace_error_and_leaves_no_trace(
    env, replace, build
):
    case = build(env)
    file_id = case.row.id if case.row is not None else "zzzzzzzzzzzz"
    expected = (
        case.expected_file_path
        if case.expected_file_path is not None
        else (case.row.file_path if case.row is not None else "a/Title.loft")
    )
    before = RefusalTrace(env)
    source_before = source_state(case.source) if case.source.exists() else None

    error_class = getattr(replace, case.error)
    with pytest.raises(error_class) as info:
        env.call(file_id, case.new_filename, case.source, expected_file_path=expected)

    exc = info.value
    assert not isinstance(exc, HTTPException)
    assert exc.code == case.code
    if case.error == "ReplaceError":
        assert type(exc) is replace.ReplaceError
    if case.names is not None:
        assert exc.names == case.names
    before.unchanged(env)
    if source_before is not None:
        assert_source_untouched(case.source, source_before)


@pytest.mark.parametrize("build", [pytest.param(_trashed_row, id="trashed"),
                                   pytest.param(_missing_row, id="missing")])
def test_i1_an_inactive_row_is_not_replaced(env, replace, build):
    """The two inactive states keep their own columns while I2 also holds."""
    case = build(env)
    before = RefusalTrace(env)
    with pytest.raises(replace.ReplaceTargetChanged):
        env.call(case.row.id, case.new_filename, case.source)
    before.unchanged(env)


def test_i2_a_refused_renaming_replace_leaves_a_trashed_ghost_at_the_final_path(
    env, replace
):
    from tests.test_spec_core_199_support import utcnow

    row = env.seed()
    env.path("a/Title.vtt").write_bytes(b"WEBVTT\n\nhello\n")
    ghost = env.seed(
        "Title.m4a", write=False, file_type="audio", mime="audio/mp4",
        deleted_at=utcnow(),
    )
    ghost_thumb = env.thumbnail("ghost/picture.jpg")
    ghost.thumbnail_path = "ghost/picture.jpg"
    env.db.commit()
    before = RefusalTrace(env)

    with pytest.raises(replace.ReplaceError) as info:
        env.call(row.id, "Title.m4a", env.source(name="audio.m4a"))

    assert info.value.code == "sidecar_owner_change"
    assert row_snapshot(env.db, ghost.id) is not None
    before.unchanged(env)
    assert ghost_thumb.exists()


def test_i2_a_refused_renaming_replace_leaves_a_missing_row_at_the_final_path(
    env, replace
):
    from tests.test_spec_core_199_support import utcnow

    row = env.seed()
    env.path("a/Title.vtt").write_bytes(b"WEBVTT\n\nhello\n")
    missing = env.seed(
        "Title.m4a", write=False, file_type="audio", mime="audio/mp4",
        missing_since=utcnow(),
    )
    before = RefusalTrace(env)

    with pytest.raises(replace.ReplaceError) as info:
        env.call(row.id, "Title.m4a", env.source(name="audio.m4a"))

    assert info.value.code == "sidecar_owner_change"
    expected = next(entry for entry in before.rows if entry["id"] == missing.id)
    assert row_snapshot(env.db, missing.id) == expected
    before.unchanged(env)


def test_i26_a_root_that_cannot_be_listed_is_drive_unavailable(env, replace):
    row = env.seed(drive=FILE_DRIVE, folder="", write=False)
    row.folder_path = ""
    row.file_path = "Title.loft"
    env.db.commit()
    before = RefusalTrace(env)

    with pytest.raises(replace.ReplaceError) as info:
        env.call(row.id, "Title.mp4", env.source())

    assert type(info.value) is replace.ReplaceError
    assert info.value.code == "drive_unavailable"
    before.unchanged(env)


def test_i26_a_drive_missing_from_drives_json_is_drive_unknown(env, replace):
    row = env.seed()
    row.drive = "not-configured"
    env.db.commit()
    before = RefusalTrace(env)

    with pytest.raises(replace.ReplaceError) as info:
        env.call(row.id, "Title.mp4", env.source())

    assert type(info.value) is replace.ReplaceError
    assert info.value.code == "drive_unknown"
    assert "target_changed" not in info.value.code
    before.unchanged(env)


def test_i21_a_pending_caller_change_is_discarded_on_success(env):
    row = env.seed()
    pending = File(
        id="pending12345",
        filename="ghost.mp4",
        title="Ghost",
        drive=TEST_DRIVE,
        folder_path="a",
        file_path="a/ghost.mp4",
        file_size=1,
        file_type="video",
        mime_type="video/mp4",
    )
    env.db.add(pending)
    env.db.flush()
    row.title = "changed in the caller's session"
    env.db.flush()

    env.call(row.id, "Title.mp4", env.source())

    session = env.new_session()
    try:
        assert session.get(File, "pending12345") is None
        assert session.get(File, row.id).title == "Title"
    finally:
        session.close()


def test_i21_a_pending_caller_change_is_discarded_on_failure(env, replace):
    row = env.seed()
    pending = File(
        id="pending54321",
        filename="ghost.mp4",
        title="Ghost",
        drive=TEST_DRIVE,
        folder_path="a",
        file_path="a/ghost.mp4",
        file_size=1,
        file_type="video",
        mime_type="video/mp4",
    )
    env.db.add(pending)
    env.db.flush()
    row.title = "changed in the caller's session"
    env.db.flush()

    with pytest.raises(replace.ReplaceError):
        env.call(row.id, "bad/name.mp4", env.source())

    session = env.new_session()
    try:
        assert session.get(File, "pending54321") is None
        assert session.get(File, row.id).title == "Title"
    finally:
        session.close()


def test_i25_a_sidecar_owner_change_refusal_changes_nothing(env, replace):
    row = env.seed()
    vtt = env.path("a/Title.vtt")
    vtt.write_bytes(b"WEBVTT\n\nhello\n")
    before = RefusalTrace(env)
    source_before = source_state(vtt)
    source = env.source(name="audio.m4a")

    with pytest.raises(replace.ReplaceError) as info:
        env.call(row.id, "Title.m4a", source)

    assert info.value.code == "sidecar_owner_change"
    before.unchanged(env)
    assert_source_untouched(vtt, source_before)


def test_i25_another_rows_sidecar_keeps_its_owner_across_a_refused_replace(env, replace):
    from app.services.subtitle import owner_stem, serving_stems

    video = env.seed(
        "Title.mp4", body=b"video bytes", file_type="video", mime="video/mp4"
    )
    audio = env.seed(
        "Title.m4a", body=b"audio bytes", file_type="audio", mime="audio/mp4"
    )
    vtt = env.path("a/Title.ja.vtt")
    vtt.write_bytes(b"WEBVTT\n\njapanese\n")
    before = RefusalTrace(env)
    source_before = source_state(vtt)

    with pytest.raises(replace.ReplaceError) as info:
        env.call(audio.id, "Title.ja.mp4", env.source())

    assert info.value.code == "sidecar_owner_change"
    before.unchanged(env)
    assert_source_untouched(vtt, source_before)
    assert owner_stem(
        "Title.ja.vtt", serving_stems(env.db, video.drive, video.folder_path)
    ) == "Title"


def test_i25_a_replace_that_changes_no_sidecar_owner_is_not_refused(env, replace):
    from app.services.subtitle import owner_stem, serving_stems

    video = env.seed("Title.mp4", body=b"video bytes", file_type="video",
                     mime="video/mp4")
    audio = env.seed("Title.m4a", body=b"audio bytes", file_type="audio",
                     mime="audio/mp4")
    vtt = env.path("a/Title.vtt")
    vtt.write_bytes(b"WEBVTT\n\nhello\n")
    source = env.source(name="other.m4a")

    row = env.call(audio.id, "Other.m4a", source)

    # The audio row never owned the sidecar, so the video row keeps it.
    assert row.filename == "Other.m4a"
    assert vtt.read_bytes() == b"WEBVTT\n\nhello\n"
    assert env.db.get(File, video.id).filename == "Title.mp4"
    assert owner_stem(
        "Title.vtt", serving_stems(env.db, video.drive, video.folder_path)
    ) == "Title"


def test_i25_a_shared_stem_sidecar_is_not_handed_over_by_a_stem_change(
    env, replace
):
    """Two serving rows share ``Title``; the track stays the other row's."""
    from app.services.subtitle import owner_stem, serving_stems

    loft = env.seed("Title.loft")
    video = env.seed(
        "Title.mp4", body=b"video bytes", file_type="video", mime="video/mp4"
    )
    vtt = env.path("a/Title.ja.vtt")
    vtt.write_bytes(b"WEBVTT\n\njapanese\n")
    before = RefusalTrace(env)
    source = env.source()

    with pytest.raises(replace.ReplaceError) as info:
        env.call(loft.id, "Title.ja.mp4", source)

    assert info.value.code == "sidecar_owner_change"
    before.unchanged(env)
    assert vtt.read_bytes() == b"WEBVTT\n\njapanese\n"
    assert env.db.get(File, video.id).filename == "Title.mp4"
    assert owner_stem(
        "Title.ja.vtt", serving_stems(env.db, video.drive, video.folder_path)
    ) == "Title"


class OwnershipCase:
    def __init__(self, row, new_filename, source, *, refused,
                 after_files=None, gone=(), keep_owner=None):
        self.row = row
        self.new_filename = new_filename
        self.source = source
        self.refused = refused
        self.after_files = after_files or {}
        self.gone = gone
        self.keep_owner = keep_owner


def _shared_stem_stem_change(env):
    row = env.seed("Title.loft")
    env.seed("Title.mp4", body=b"video bytes", file_type="video", mime="video/mp4")
    env.path("a/Title.ja.vtt").write_bytes(b"WEBVTT\n\njapanese\n")
    return OwnershipCase(
        row, "Title.ja.mp4", env.source(), refused=True,
        keep_owner=("Title.ja.vtt", "Title"),
    )


def _sole_owner_stem_change(env):
    row = env.seed("Old.loft")
    env.path("a/Old.vtt").write_bytes(b"WEBVTT\n\nplain\n")
    env.path("a/Old.ja.vtt").write_bytes(b"WEBVTT\n\njapanese\n")
    return OwnershipCase(
        row, "New.mp4", env.source(), refused=False,
        after_files={
            "a/New.vtt": b"WEBVTT\n\nplain\n",
            "a/New.ja.vtt": b"WEBVTT\n\njapanese\n",
        },
        gone=("a/Old.vtt", "a/Old.ja.vtt"),
    )


def _same_stem(env):
    row = env.seed("Title.loft")
    env.path("a/Title.vtt").write_bytes(b"WEBVTT\n\nserved\n")
    return OwnershipCase(
        row, "Title.mp4", env.source(), refused=False,
        after_files={"a/Title.vtt": b"WEBVTT\n\nserved\n"},
    )


def _audio_old_row_another_sidecar(env):
    row = env.seed(
        "Title.m4a", body=b"audio bytes", file_type="audio", mime="audio/mp4"
    )
    env.seed("Title.mp4", body=b"video bytes", file_type="video", mime="video/mp4")
    env.path("a/Title.ja.vtt").write_bytes(b"WEBVTT\n\njapanese\n")
    return OwnershipCase(
        row, "Title.ja.mp4", env.source(), refused=True,
        keep_owner=("Title.ja.vtt", "Title"),
    )


def _no_sidecars(env):
    row = env.seed("Title.loft")
    return OwnershipCase(row, "New.mp4", env.source(), refused=False)


OWNERSHIP_CASES = [
    pytest.param(_shared_stem_stem_change, id="shared-stem-stem-change"),
    pytest.param(_sole_owner_stem_change, id="sole-owner-stem-change"),
    pytest.param(_same_stem, id="same-stem"),
    pytest.param(_audio_old_row_another_sidecar, id="audio-old-row-anothers-sidecar"),
    pytest.param(_no_sidecars, id="no-sidecars"),
]


@pytest.mark.parametrize("build", OWNERSHIP_CASES)
def test_i25_sidecar_ownership_across_a_replace(env, replace, build):
    from app.services.subtitle import owner_stem, serving_stems

    case = build(env)
    before = RefusalTrace(env)
    source_before = source_state(case.source)

    if case.refused:
        with pytest.raises(replace.ReplaceError) as info:
            env.call(case.row.id, case.new_filename, case.source)
        assert info.value.code == "sidecar_owner_change"
        before.unchanged(env)
        assert_source_untouched(case.source, source_before)
        if case.keep_owner is not None:
            name, owner = case.keep_owner
            assert owner_stem(
                name, serving_stems(env.db, case.row.drive, case.row.folder_path)
            ) == owner
        return

    row = env.call(case.row.id, case.new_filename, case.source)
    assert row.filename == case.new_filename
    assert_source_untouched(case.source, source_before)
    for rel, body in case.after_files.items():
        assert env.path(rel).read_bytes() == body
    for rel in case.gone:
        assert not env.path(rel).exists()
