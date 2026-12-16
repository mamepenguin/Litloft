"""SPEC-CORE-207: a file item's thumbnail URL carries a version, and the
thumbnail endpoint lets the browser keep a versioned picture for good.

The token's format is not part of the contract, so these tests only read
`v` back from a response and send it again.
"""

from __future__ import annotations

import os
import shutil
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import pytest

from app.models import File, FileRelation
from tests.conftest import TEST_DRIVE
from tests.test_target_drive_access import (  # noqa: F401
    LOCKED_DRIVE,
    LOCKED_PASSWORD,
    two_drives,
)

FIXTURES_DIR = Path(__file__).parent / "fixtures"

IMMUTABLE = "private, max-age=31536000, immutable"


def _seed_file(db, drive_dir, *, drive=TEST_DRIVE, name="test.mp4"):
    shutil.copy(FIXTURES_DIR / "long_video.mp4", drive_dir / name)
    file = File(
        filename=name,
        title=name,
        drive=drive,
        folder_path="",
        file_path=name,
        file_size=(drive_dir / name).stat().st_size,
        file_type="video",
        mime_type="video/mp4",
        duration=10.0,
    )
    db.add(file)
    db.commit()
    db.refresh(file)
    return file


def _write_thumb(data_dir, drive, name, size=(240, 320), color=(20, 60, 120)):
    from PIL import Image

    thumb = data_dir / "thumbnails" / drive / name
    thumb.parent.mkdir(parents=True, exist_ok=True)
    Image.new("RGB", size, color).save(thumb, quality=90)
    return thumb


def _seed_with_thumb(db, drive_dir, data_dir, *, drive=TEST_DRIVE, name="test.mp4"):
    file = _seed_file(db, drive_dir, drive=drive, name=name)
    thumb = _write_thumb(data_dir, drive, f"{file.id}.jpg")
    file.thumbnail_path = f"{drive}/{file.id}.jpg"
    db.commit()
    return file, thumb


def _v(url: str) -> str | None:
    values = parse_qs(urlsplit(url).query).get("v")
    return values[0] if values else None


def _path(url: str) -> str:
    return urlsplit(url).path


def _detail_url(c, file_id) -> str:
    res = c.get(f"/api/files/{file_id}")
    assert res.status_code == 200
    return res.json()["thumbnail_url"]


class TestThumbnailUrlCarriesAVersion:
    """SPEC-CORE-207 I1."""

    def test_spec_core_207_i1_a_readable_thumbnail_gives_a_versioned_url(self, client):
        c, db, drive_dir, data_dir = client
        file, _ = _seed_with_thumb(db, drive_dir, data_dir)

        url = _detail_url(c, file.id)

        assert _path(url) == f"/api/files/{file.id}/thumbnail"
        assert _v(url)

    def test_spec_core_207_i1_a_listing_item_carries_the_same_version(self, client):
        c, db, drive_dir, data_dir = client
        file, _ = _seed_with_thumb(db, drive_dir, data_dir)

        res = c.get(f"/api/drives/{TEST_DRIVE}/files?limit=30")
        assert res.status_code == 200
        [item] = [i for i in res.json()["data"] if i["id"] == file.id]

        assert _v(item["thumbnail_url"])
        assert item["thumbnail_url"] == _detail_url(c, file.id)

    def test_spec_core_207_i1_internal_bulk_items_carry_the_version(self, client):
        c, db, drive_dir, data_dir = client
        file, _ = _seed_with_thumb(db, drive_dir, data_dir)

        res = c.post("/api/internal/files/bulk", json={"file_ids": [file.id]})
        assert res.status_code == 200
        [item] = res.json()["files"]

        assert _v(item["thumbnail_url"])
        assert item["thumbnail_url"] == _detail_url(c, file.id)

    def test_spec_core_207_i1_a_related_file_summary_carries_the_version(self, client):
        c, db, drive_dir, data_dir = client
        source = _seed_file(db, drive_dir, name="source.mp4")
        target, _ = _seed_with_thumb(db, drive_dir, data_dir, name="target.mp4")
        db.add(FileRelation(file_id_a=source.id, file_id_b=target.id, kind="related", origin="internal"))
        db.commit()

        res = c.get(f"/api/files/{source.id}/relations")
        assert res.status_code == 200
        [rel] = res.json()["relations"]

        assert _path(rel["file"]["thumbnail_url"]) == f"/api/files/{target.id}/thumbnail"
        assert _v(rel["file"]["thumbnail_url"])
        assert rel["file"]["thumbnail_url"] == _detail_url(c, target.id)

    def test_spec_core_207_i1_a_modification_time_change_alone_changes_v(self, client):
        c, db, drive_dir, data_dir = client
        file, thumb = _seed_with_thumb(db, drive_dir, data_dir)
        before = _v(_detail_url(c, file.id))
        assert before

        st = thumb.stat()
        os.utime(thumb, ns=(st.st_atime_ns, st.st_mtime_ns + 1_000_000_000))
        assert thumb.stat().st_size == st.st_size

        after = _v(_detail_url(c, file.id))
        assert after and after != before

    def test_spec_core_207_i1_a_size_change_alone_changes_v(self, client):
        c, db, drive_dir, data_dir = client
        file, thumb = _seed_with_thumb(db, drive_dir, data_dir)
        before = _v(_detail_url(c, file.id))
        assert before

        st = thumb.stat()
        with thumb.open("ab") as fh:
            fh.write(b"\0" * 17)
        os.utime(thumb, ns=(st.st_atime_ns, st.st_mtime_ns))
        assert thumb.stat().st_mtime_ns == st.st_mtime_ns

        after = _v(_detail_url(c, file.id))
        assert after and after != before

    def test_spec_core_207_i1_the_same_file_gives_the_same_v_every_time(self, client):
        c, db, drive_dir, data_dir = client
        file, _ = _seed_with_thumb(db, drive_dir, data_dir)

        first = _detail_url(c, file.id)
        assert _v(first)
        assert _detail_url(c, file.id) == first

    @pytest.mark.parametrize("slot", ["none", "file_missing"])
    def test_spec_core_207_i1_an_unreadable_slot_gives_the_plain_url(self, slot, client):
        c, db, drive_dir, data_dir = client
        file, thumb = _seed_with_thumb(db, drive_dir, data_dir)
        # The same row with a readable slot is versioned; the RED for this case.
        assert _v(_detail_url(c, file.id))

        if slot == "none":
            file.thumbnail_path = None
            db.commit()
        else:
            thumb.unlink()

        res = c.get(f"/api/files/{file.id}")
        assert res.status_code == 200
        assert res.json()["thumbnail_url"] == f"/api/files/{file.id}/thumbnail"

    def test_spec_core_207_i1_a_failed_stat_does_not_fail_a_listing(self, client):
        c, db, drive_dir, data_dir = client
        good, _ = _seed_with_thumb(db, drive_dir, data_dir, name="good.mp4")
        gone, gone_thumb = _seed_with_thumb(db, drive_dir, data_dir, name="gone.mp4")
        gone_thumb.unlink()

        res = c.get(f"/api/drives/{TEST_DRIVE}/files?limit=30")
        assert res.status_code == 200
        by_id = {i["id"]: i["thumbnail_url"] for i in res.json()["data"]}

        assert _v(by_id[good.id])
        assert by_id[gone.id] == f"/api/files/{gone.id}/thumbnail"


class TestVersionedThumbnailCaching:
    """SPEC-CORE-207 I2."""

    def test_spec_core_207_i2_the_current_v_is_cached_for_good(self, client):
        c, db, drive_dir, data_dir = client
        file, _ = _seed_with_thumb(db, drive_dir, data_dir)
        url = _detail_url(c, file.id)
        assert _v(url)

        res = c.get(url)

        assert res.status_code == 200
        assert res.headers["cache-control"] == IMMUTABLE
        assert res.headers["etag"]
        assert len(res.content) > 0

    def test_spec_core_207_i2_a_304_for_the_current_v_keeps_the_immutable_header(self, client):
        c, db, drive_dir, data_dir = client
        file, _ = _seed_with_thumb(db, drive_dir, data_dir)
        url = _detail_url(c, file.id)
        assert _v(url)
        full = c.get(url)

        res = c.get(url, headers={"If-None-Match": full.headers["etag"]})

        assert res.status_code == 304
        assert res.content == b""
        assert res.headers["cache-control"] == IMMUTABLE
        assert res.headers["etag"] == full.headers["etag"]

    def test_spec_core_207_i2_a_v_that_is_no_longer_current_is_revalidated(self, client):
        c, db, drive_dir, data_dir = client
        file, thumb = _seed_with_thumb(db, drive_dir, data_dir)
        old_url = _detail_url(c, file.id)
        assert c.get(old_url).headers["cache-control"] == IMMUTABLE

        _write_thumb(data_dir, TEST_DRIVE, thumb.name, size=(320, 240), color=(200, 60, 20))
        st = thumb.stat()
        os.utime(thumb, ns=(st.st_atime_ns, st.st_mtime_ns + 1_000_000_000))
        assert _detail_url(c, file.id) != old_url

        res = c.get(old_url)
        assert res.status_code == 200
        assert res.headers["cache-control"] == "no-cache"
        assert res.headers["etag"]
        assert len(res.content) > 0

        again = c.get(old_url, headers={"If-None-Match": res.headers["etag"]})
        assert again.status_code == 304
        assert again.headers["cache-control"] == "no-cache"

    @pytest.mark.parametrize("query", ["", "?v=", "?v=not-a-token"])
    def test_spec_core_207_i2_a_missing_or_foreign_v_is_revalidated(self, query, client):
        c, db, drive_dir, data_dir = client
        file, _ = _seed_with_thumb(db, drive_dir, data_dir)
        current = _detail_url(c, file.id)
        assert c.get(current).headers["cache-control"] == IMMUTABLE

        res = c.get(f"/api/files/{file.id}/thumbnail{query}")

        assert res.status_code == 200
        assert res.headers["cache-control"] == "no-cache"
        assert res.headers["etag"]

    def test_spec_core_207_i2_another_files_v_is_not_current_here(self, client):
        c, db, drive_dir, data_dir = client
        a, _ = _seed_with_thumb(db, drive_dir, data_dir, name="a.mp4")
        b, b_thumb = _seed_with_thumb(db, drive_dir, data_dir, name="b.mp4")
        _write_thumb(data_dir, TEST_DRIVE, b_thumb.name, size=(100, 50), color=(1, 2, 3))
        a_v = _v(_detail_url(c, a.id))
        b_url = _detail_url(c, b.id)
        assert a_v and _v(b_url) != a_v
        assert c.get(b_url).headers["cache-control"] == IMMUTABLE

        res = c.get(f"/api/files/{b.id}/thumbnail?v={a_v}")

        assert res.headers["cache-control"] == "no-cache"

    def test_spec_core_207_i2_the_placeholder_is_revalidated_whatever_v_says(self, client):
        c, db, drive_dir, data_dir = client
        file, thumb = _seed_with_thumb(db, drive_dir, data_dir)
        url = _detail_url(c, file.id)
        assert c.get(url).headers["cache-control"] == IMMUTABLE

        thumb.unlink()
        res = c.get(url)

        assert res.status_code == 200
        assert res.headers["cache-control"] == "no-cache"
        assert res.headers["etag"]
        again = c.get(url, headers={"If-None-Match": res.headers["etag"]})
        assert again.status_code == 304
        assert again.headers["cache-control"] == "no-cache"

    def test_spec_core_207_i2_a_locked_drive_answers_404_without_a_caching_header(
        self, two_drives
    ):
        c, db, _open_dir, locked_dir = two_drives
        import app.config as config

        file, _ = _seed_with_thumb(
            db, locked_dir, config.DATA_DIR, drive=LOCKED_DRIVE, name="locked.mp4"
        )
        assert c.post("/api/auth/unlock", json={"password": LOCKED_PASSWORD}).status_code == 200
        url = _detail_url(c, file.id)
        assert _v(url)
        assert c.get(url).headers["cache-control"] == IMMUTABLE

        c.cookies.clear()
        res = c.get(url)

        assert res.status_code == 404
        assert "cache-control" not in res.headers
