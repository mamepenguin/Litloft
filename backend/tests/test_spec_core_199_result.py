"""SPEC-CORE-199: what a successful call leaves on the row and its files.

Covers I4, I6, I7, I8 and I23.
"""
from __future__ import annotations

from datetime import datetime

import pytest

from app.models import (
    Collection,
    CollectionItem,
    Comment,
    File,
    FileExif,
    Tag,
    WatchHistory,
)
from app.services.hash import compute_file_hash
from app.services.mtime import read_modified_at
from tests.test_spec_core_199_support import (
    TEST_DRIVE,
    chapters_snapshot,
    env,
    exif_snapshot,
    replace,  # noqa: F401 - fixture
    sha,
)


def _classify(final_name: str, path):
    from app.services.filetype import classify, refine_classification_with_probe

    file_type, mime_type = classify(final_name)
    return refine_classification_with_probe(path, file_type, mime_type)


DT = datetime(2020, 1, 2, 3, 4, 5)


def test_i4_a_successful_call_keeps_identity_relationships_and_trust(env):
    row = env.seed(
        "Title.loft",
        description="kept description",
        liked_at=DT,
        is_favorite=True,
        trust_tier="unverified",
        trust_reviewed_at=DT,
        md_id="md-id-1",
        md_aliases="alpha,beta",
        md_origin="manual",
        created_at=DT,
    )
    tag = Tag(name="kept-tag", drive=TEST_DRIVE)
    row.tags.append(tag)
    env.db.add(Comment(file_id=row.id, body="a kept comment", created_at=DT))
    collection = Collection(drive=TEST_DRIVE, name="kept collection")
    env.db.add(collection)
    env.db.flush()
    env.db.add(CollectionItem(collection_id=collection.id, file_id=row.id, position=0))
    env.db.add(
        WatchHistory(
            viewer_id="viewer000000001",
            file_id=row.id,
            playback_position=42.0,
            duration=100.0,
            last_played_at=DT,
        )
    )
    env.db.commit()
    file_id = row.id
    created_at = row.created_at

    result = env.call(file_id, "New_Title.mp4", env.source())

    final = env.path("a/New_Title.mp4")
    file_type, mime_type = _classify("New_Title.mp4", final)
    assert result.id == file_id
    assert result.created_at == created_at
    assert result.description == "kept description"
    assert result.liked_at == DT
    assert result.is_favorite is True
    assert result.trust_tier == "unverified"
    assert result.trust_reviewed_at == DT
    assert result.md_id == "md-id-1"
    assert result.md_aliases == "alpha,beta"
    assert result.md_origin == "manual"
    assert result.deleted_at is None
    assert result.missing_since is None

    assert result.filename == "New_Title.mp4"
    assert result.file_path == "a/New_Title.mp4"
    assert result.title == "New Title"
    assert result.file_size == final.stat().st_size
    assert result.file_hash == compute_file_hash(final)
    assert (result.file_type, result.mime_type) == (file_type, mime_type)
    assert result.modified_at == read_modified_at(final)

    session = env.new_session()
    try:
        fresh = session.get(File, file_id)
        assert [tag.name for tag in fresh.tags] == ["kept-tag"]
        assert session.query(Comment).filter_by(file_id=file_id).count() == 1
        assert session.query(CollectionItem).filter_by(file_id=file_id).count() == 1
        assert session.query(WatchHistory).filter_by(file_id=file_id).count() == 1
    finally:
        session.close()


def test_i4_a_same_name_replace_keeps_the_title(env):
    row = env.seed("Title.mp4", body=b"old bytes", file_type="video",
                   mime="video/mp4")
    row.title = "A Title A Person Chose"
    env.db.commit()

    result = env.call(row.id, "Title.mp4", env.source())

    assert result.title == "A Title A Person Chose"
    assert result.filename == "Title.mp4"


def test_i6_probeable_media_gets_the_probed_duration(env):
    row = env.seed(duration=99.0)
    source = env.source()

    result = env.call(row.id, "Title.mp4", source)

    from app.services.thumbnail import get_video_duration

    assert result.duration == pytest.approx(
        get_video_duration(str(env.path("a/Title.mp4"))), abs=0.5
    )
    assert result.image_width is None
    assert result.image_height is None
    assert exif_snapshot(env.db, row.id) is None


def test_i6_a_probe_that_gives_nothing_keeps_the_previous_duration(env):
    row = env.seed(duration=12.5)
    source = env.source(name="unreadable.mp4", body=b"not a media container")

    result = env.call(row.id, "Unreadable.mp4", source)

    assert result.duration == 12.5
    assert chapters_snapshot(env.db, row.id) == []


def test_i6_a_non_media_type_has_no_duration_dimensions_or_exif(env):
    row = env.seed(duration=42.0)
    env.db.add(FileExif(file_id=row.id, make="OLDCAM", model="OLD"))
    env.db.commit()

    result = env.call(row.id, "Note.txt", env.source(name="note.txt", body=b"plain text\n"))

    assert result.duration is None
    assert result.image_width is None
    assert result.image_height is None
    assert exif_snapshot(env.db, row.id) is None


def test_i6_an_image_describes_the_new_file(env):
    row = env.seed(duration=42.0)
    env.db.add(FileExif(file_id=row.id, make="OLDCAM", model="OLD"))
    env.db.commit()
    source = env.image("picture.jpg", size=(40, 30))

    result = env.call(row.id, "Picture.jpg", source)

    assert result.duration is None
    assert (result.image_width, result.image_height) == (40, 30)
    exif = exif_snapshot(env.db, row.id)
    assert exif is None or exif["make"] != "OLDCAM"


def test_i7_existing_chapters_are_kept_exactly(env):
    row = env.seed()
    row.chapters_probed_at = DT
    env.db.commit()
    env.add_chapter(row.id, "A person's chapter", 0.0, 5.0, ordering=0, source="curated")
    env.add_chapter(row.id, "An extracted chapter", 5.0, 10.0, ordering=1, source="extracted")
    before = chapters_snapshot(env.db, row.id)
    source = env.chaptered_media()

    result = env.call(row.id, "Title.mp4", source)

    assert chapters_snapshot(env.db, row.id) == before
    assert result.chapters_probed_at is not None
    assert result.chapters_probed_at != DT


def test_i7_a_row_without_chapters_gets_the_new_media_chapters(env):
    row = env.seed()
    source = env.chaptered_media()

    result = env.call(row.id, "Title.mp4", source)

    assert chapters_snapshot(env.db, row.id) == [
        (0, "Opening", 0.0, 1.0, "extracted"),
        (1, "Closing", 1.0, 2.0, "extracted"),
    ]
    assert result.chapters_probed_at is not None


def test_i7_a_row_and_a_media_file_without_chapters_get_none(env):
    row = env.seed()

    result = env.call(row.id, "Title.mp4", env.source())

    assert chapters_snapshot(env.db, row.id) == []
    assert result.chapters_probed_at is not None


def test_i7_chapters_added_during_the_copy_are_kept(env, monkeypatch):
    from tests.test_spec_core_199_support import _aw_original, patch_aw

    row = env.seed()
    real = _aw_original("stage_copy")

    def stage_then_write(*args, **kwargs):
        other = env.new_session()
        try:
            env.add_chapter(
                row.id, "Written while copying", 0.0, 3.0,
                ordering=0, source="curated", session=other,
            )
        finally:
            other.close()
        return real(*args, **kwargs)

    patch_aw(monkeypatch, "stage_copy", stage_then_write)

    env.call(row.id, "Title.mp4", env.chaptered_media())

    assert chapters_snapshot(env.db, row.id) == [
        (0, "Written while copying", 0.0, 3.0, "curated")
    ]


def test_i8_an_existing_thumbnail_is_kept_byte_for_byte(env):
    row = env.seed()
    thumb = env.thumbnail("slots/kept.jpg", b"\xff\xd8\xff\xe0kept picture")
    row.thumbnail_path = "slots/kept.jpg"
    env.db.commit()
    before = sha(thumb)

    result = env.call(row.id, "Title.mp4", env.source())

    assert result.thumbnail_path == "slots/kept.jpg"
    assert thumb.read_bytes() == b"\xff\xd8\xff\xe0kept picture"
    assert sha(thumb) == before


@pytest.mark.parametrize("pointer", [None, "slots/dangling.jpg"])
def test_i8_a_missing_thumbnail_pointer_ends_at_the_generated_slot(env, pointer):
    row = env.seed()
    if pointer is not None:
        row.thumbnail_path = pointer
        env.db.commit()

    result = env.call(row.id, "Title.mp4", env.source())

    from app.services.thumbnail import thumbnail_slot_rel

    slot = thumbnail_slot_rel(row.id)
    assert result.thumbnail_path == slot
    slot_file = env.thumbs / slot
    assert slot_file.exists()
    assert slot_file.stat().st_size > 0


def test_i8_a_type_without_a_generator_keeps_the_pointer_null(env):
    row = env.seed()

    result = env.call(row.id, "Note.txt", env.source(name="note.txt", body=b"text\n"))

    assert result.thumbnail_path is None
    assert [path for path in env.thumbs.rglob("*") if path.is_file()] == []


def test_i8_a_failed_generation_leaves_no_dangling_pointer(env):
    row = env.seed()

    result = env.call(
        row.id, "Broken.mp4",
        env.source(name="broken.mp4", body=b"this is not a decodable video"),
    )

    from app.services.thumbnail import thumbnail_slot_rel

    assert result.thumbnail_path is None
    assert not (env.thumbs / thumbnail_slot_rel(row.id)).exists()
    assert [path for path in env.thumbs.rglob("*") if path.is_file()] == []


def test_i23_a_replaced_heic_picture_loses_its_conversion_cache(env):
    row = env.seed("Picture.heic", body=b"fake heic bytes",
                   file_type="image", mime="image/heic")
    old_path = env.path(row.file_path)
    cache = env.heic_cache(old_path)
    assert cache.exists()

    env.call(row.id, "Picture.jpg", env.image("replacement.jpg"))

    assert not cache.exists()
