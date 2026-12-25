import pytest

from tests.conftest import TEST_DRIVE
from tests.test_target_drive_access import two_drives  # noqa: F401


def _seed_file(db, filename="song.mp4", drive=TEST_DRIVE, folder_path=""):
    from app.models import File
    file = File(
        filename=filename,
        title=filename.rsplit(".", 1)[0],
        drive=drive,
        folder_path=folder_path,
        file_path=f"{folder_path}/{filename}" if folder_path else filename,
        file_size=1000,
        file_type="audio",
        mime_type="audio/mpeg",
    )
    db.add(file)
    db.commit()
    db.refresh(file)
    return file


class TestCollectionCRUD:
    def test_list_empty(self, client):
        c, *_ = client
        res = c.get(f"/api/drives/{TEST_DRIVE}/collections")
        assert res.status_code == 200
        assert res.json() == []

    def test_create(self, client):
        c, *_ = client
        res = c.post(
            f"/api/drives/{TEST_DRIVE}/collections",
            json={"name": "My Collection"},
        )
        assert res.status_code == 201
        data = res.json()
        assert data["name"] == "My Collection"
        assert data["drive"] == TEST_DRIVE
        assert data["item_count"] == 0
        assert data["description"] is None

    def test_create_with_description(self, client):
        c, *_ = client
        res = c.post(
            f"/api/drives/{TEST_DRIVE}/collections",
            json={"name": "With Desc", "description": "A curated bundle"},
        )
        assert res.status_code == 201
        data = res.json()
        assert data["description"] == "A curated bundle"

    def test_create_duplicate_name(self, client):
        c, *_ = client
        c.post(f"/api/drives/{TEST_DRIVE}/collections", json={"name": "Dup"})
        res = c.post(f"/api/drives/{TEST_DRIVE}/collections", json={"name": "Dup"})
        assert res.status_code == 409

    def test_create_empty_name(self, client):
        c, *_ = client
        res = c.post(f"/api/drives/{TEST_DRIVE}/collections", json={"name": "   "})
        assert res.status_code == 422

    def test_create_long_name(self, client):
        c, *_ = client
        res = c.post(
            f"/api/drives/{TEST_DRIVE}/collections",
            json={"name": "x" * 101},
        )
        assert res.status_code == 422

    def test_get_detail(self, client):
        c, *_ = client
        create_res = c.post(
            f"/api/drives/{TEST_DRIVE}/collections",
            json={"name": "Detail", "description": "d"},
        )
        cid = create_res.json()["id"]
        res = c.get(f"/api/drives/{TEST_DRIVE}/collections/{cid}")
        assert res.status_code == 200
        data = res.json()
        assert data["name"] == "Detail"
        assert data["description"] == "d"
        assert data["items"] == []

    def test_get_not_found(self, client):
        c, *_ = client
        res = c.get(f"/api/drives/{TEST_DRIVE}/collections/nonexistent1")
        assert res.status_code == 404

    def test_rename(self, client):
        c, *_ = client
        create_res = c.post(
            f"/api/drives/{TEST_DRIVE}/collections",
            json={"name": "Old Name"},
        )
        cid = create_res.json()["id"]
        res = c.put(
            f"/api/drives/{TEST_DRIVE}/collections/{cid}",
            json={"name": "New Name"},
        )
        assert res.status_code == 200
        assert res.json()["name"] == "New Name"

    def test_update_description(self, client):
        c, *_ = client
        create_res = c.post(
            f"/api/drives/{TEST_DRIVE}/collections",
            json={"name": "Desc"},
        )
        cid = create_res.json()["id"]
        res = c.put(
            f"/api/drives/{TEST_DRIVE}/collections/{cid}",
            json={"description": "Added later"},
        )
        assert res.status_code == 200
        assert res.json()["description"] == "Added later"
        assert res.json()["name"] == "Desc"

    def test_clear_description(self, client):
        c, *_ = client
        create_res = c.post(
            f"/api/drives/{TEST_DRIVE}/collections",
            json={"name": "C", "description": "x"},
        )
        cid = create_res.json()["id"]
        res = c.put(
            f"/api/drives/{TEST_DRIVE}/collections/{cid}",
            json={"description": None},
        )
        assert res.status_code == 200
        assert res.json()["description"] is None

    def test_rename_duplicate(self, client):
        c, *_ = client
        c.post(f"/api/drives/{TEST_DRIVE}/collections", json={"name": "A"})
        create_b = c.post(
            f"/api/drives/{TEST_DRIVE}/collections",
            json={"name": "B"},
        )
        cid = create_b.json()["id"]
        res = c.put(
            f"/api/drives/{TEST_DRIVE}/collections/{cid}",
            json={"name": "A"},
        )
        assert res.status_code == 409

    def test_delete(self, client):
        c, *_ = client
        create_res = c.post(
            f"/api/drives/{TEST_DRIVE}/collections",
            json={"name": "ToDelete"},
        )
        cid = create_res.json()["id"]
        res = c.delete(f"/api/drives/{TEST_DRIVE}/collections/{cid}")
        assert res.status_code == 204
        res = c.get(f"/api/drives/{TEST_DRIVE}/collections")
        assert len(res.json()) == 0

    def test_invalid_drive(self, client):
        c, *_ = client
        res = c.get("/api/drives/no-such-drive/collections")
        assert res.status_code == 404

    def test_list_order_by_updated(self, client):
        c, *_ = client
        c.post(f"/api/drives/{TEST_DRIVE}/collections", json={"name": "First"})
        c.post(f"/api/drives/{TEST_DRIVE}/collections", json={"name": "Second"})
        res = c.get(f"/api/drives/{TEST_DRIVE}/collections")
        names = [p["name"] for p in res.json()]
        assert names == ["Second", "First"]


class TestCollectionItems:
    def test_add_items(self, client):
        c, db, *_ = client
        file = _seed_file(db, "song.mp3")
        create_res = c.post(
            f"/api/drives/{TEST_DRIVE}/collections",
            json={"name": "Songs"},
        )
        cid = create_res.json()["id"]

        res = c.post(
            f"/api/drives/{TEST_DRIVE}/collections/{cid}/items",
            json={"file_ids": [file.id]},
        )
        assert res.status_code == 200
        data = res.json()
        assert len(data["items"]) == 1
        assert data["items"][0]["file"]["id"] == file.id
        assert data["items"][0]["position"] == 0

    def test_add_duplicate_skipped(self, client):
        c, db, *_ = client
        file = _seed_file(db, "dup.mp3")
        create_res = c.post(
            f"/api/drives/{TEST_DRIVE}/collections",
            json={"name": "DupTest"},
        )
        cid = create_res.json()["id"]

        c.post(
            f"/api/drives/{TEST_DRIVE}/collections/{cid}/items",
            json={"file_ids": [file.id]},
        )
        res = c.post(
            f"/api/drives/{TEST_DRIVE}/collections/{cid}/items",
            json={"file_ids": [file.id]},
        )
        assert res.status_code == 200
        assert len(res.json()["items"]) == 1

    def test_add_file_not_found(self, client):
        c, *_ = client
        create_res = c.post(
            f"/api/drives/{TEST_DRIVE}/collections",
            json={"name": "NotFound"},
        )
        cid = create_res.json()["id"]
        res = c.post(
            f"/api/drives/{TEST_DRIVE}/collections/{cid}/items",
            json={"file_ids": ["abcdefghijkl"]},
        )
        assert res.status_code == 404

    def test_remove_item(self, client):
        c, db, *_ = client
        file = _seed_file(db, "remove.mp3")
        create_res = c.post(
            f"/api/drives/{TEST_DRIVE}/collections",
            json={"name": "RemoveTest"},
        )
        cid = create_res.json()["id"]
        add_res = c.post(
            f"/api/drives/{TEST_DRIVE}/collections/{cid}/items",
            json={"file_ids": [file.id]},
        )
        item_id = add_res.json()["items"][0]["id"]

        res = c.delete(f"/api/drives/{TEST_DRIVE}/collections/{cid}/items/{item_id}")
        assert res.status_code == 204

        detail = c.get(f"/api/drives/{TEST_DRIVE}/collections/{cid}")
        assert len(detail.json()["items"]) == 0

    def test_remove_item_not_found(self, client):
        c, *_ = client
        create_res = c.post(
            f"/api/drives/{TEST_DRIVE}/collections",
            json={"name": "RemoveNF"},
        )
        cid = create_res.json()["id"]
        res = c.delete(f"/api/drives/{TEST_DRIVE}/collections/{cid}/items/99999")
        assert res.status_code == 404

    def test_reorder(self, client):
        c, db, *_ = client
        f1 = _seed_file(db, "a.mp3")
        f2 = _seed_file(db, "b.mp3")
        create_res = c.post(
            f"/api/drives/{TEST_DRIVE}/collections",
            json={"name": "Reorder"},
        )
        cid = create_res.json()["id"]
        add_res = c.post(
            f"/api/drives/{TEST_DRIVE}/collections/{cid}/items",
            json={"file_ids": [f1.id, f2.id]},
        )
        items = add_res.json()["items"]
        item_ids = [items[1]["id"], items[0]["id"]]  # reverse

        res = c.put(
            f"/api/drives/{TEST_DRIVE}/collections/{cid}/items/reorder",
            json={"item_ids": item_ids},
        )
        assert res.status_code == 200
        reordered = res.json()["items"]
        assert reordered[0]["file"]["id"] == f2.id
        assert reordered[1]["file"]["id"] == f1.id

    def test_reorder_mismatch(self, client):
        c, db, *_ = client
        f1 = _seed_file(db, "mis.mp3")
        create_res = c.post(
            f"/api/drives/{TEST_DRIVE}/collections",
            json={"name": "Mismatch"},
        )
        cid = create_res.json()["id"]
        c.post(
            f"/api/drives/{TEST_DRIVE}/collections/{cid}/items",
            json={"file_ids": [f1.id]},
        )

        res = c.put(
            f"/api/drives/{TEST_DRIVE}/collections/{cid}/items/reorder",
            json={"item_ids": [99999]},
        )
        assert res.status_code == 409


class TestCollectionRemoveItems:
    def _create(self, c, name="Pick"):
        res = c.post(f"/api/drives/{TEST_DRIVE}/collections", json={"name": name})
        assert res.status_code == 201, res.text
        return res.json()["id"]

    def _add(self, c, cid, file_ids):
        res = c.post(
            f"/api/drives/{TEST_DRIVE}/collections/{cid}/items",
            json={"file_ids": file_ids},
        )
        assert res.status_code == 200, res.text
        return res.json()

    def _remove(self, c, cid, file_ids, drive=TEST_DRIVE):
        return c.post(
            f"/api/drives/{drive}/collections/{cid}/items/remove",
            json={"file_ids": file_ids},
        )

    def test_spec_core_219_i1_removes_only_this_collections_items_and_keeps_files_and_bytes(self, client):
        from app.models import CollectionItem, File

        c, db, drive_dir, _ = client
        f1 = _seed_file(db, "a.pdf")
        f2 = _seed_file(db, "b.pdf")
        f1_path = drive_dir / f1.file_path
        f1_path.write_bytes(b"still here")
        cid = self._create(c, "One")
        other_cid = self._create(c, "Two")
        self._add(c, cid, [f1.id, f2.id])
        self._add(c, other_cid, [f1.id])

        res = self._remove(c, cid, [f1.id])

        assert res.status_code == 200, res.text
        assert [i["file"]["id"] for i in res.json()["items"]] == [f2.id]
        other = c.get(f"/api/drives/{TEST_DRIVE}/collections/{other_cid}").json()
        assert [i["file"]["id"] for i in other["items"]] == [f1.id]
        db.expire_all()
        assert db.query(File).filter(File.id == f1.id).one().filename == "a.pdf"
        assert f1_path.read_bytes() == b"still here"
        other_items = (
            db.query(CollectionItem)
            .filter(CollectionItem.collection_id == other_cid)
            .all()
        )
        assert [i.file_id for i in other_items] == [f1.id]

    def test_spec_core_220_i3_more_than_100_ids_removed_in_one_request(self, client):
        c, db, _, _ = client
        files = [_seed_file(db, f"f{i:03d}.pdf") for i in range(120)]
        cid = self._create(c, "Many")
        ids = [f.id for f in files]
        self._add(c, cid, ids[:100])
        self._add(c, cid, ids[100:])

        res = self._remove(c, cid, ids)

        assert res.status_code == 200, res.text
        assert res.json()["items"] == []
        assert c.get(f"/api/drives/{TEST_DRIVE}/collections/{cid}").json()["items"] == []

    def test_spec_core_220_i3_missing_and_trashed_files_are_removed_like_any_other(self, client):
        from datetime import UTC, datetime

        c, db, _, _ = client
        good = _seed_file(db, "good.pdf")
        missing = _seed_file(db, "missing.pdf")
        trashed = _seed_file(db, "trashed.pdf")
        cid = self._create(c, "Gone")
        self._add(c, cid, [good.id, missing.id, trashed.id])
        missing.missing_since = datetime.now(UTC).replace(tzinfo=None)
        trashed.deleted_at = datetime.now(UTC).replace(tzinfo=None)
        db.commit()

        res = self._remove(c, cid, [missing.id, trashed.id])

        assert res.status_code == 200, res.text
        assert [i["file"]["id"] for i in res.json()["items"]] == [good.id]
        detail = c.get(f"/api/drives/{TEST_DRIVE}/collections/{cid}").json()
        assert [i["file"]["id"] for i in detail["items"]] == [good.id]

    def test_spec_core_220_i3_ids_not_in_the_collection_are_ignored(self, client):
        c, db, _, _ = client
        kept = _seed_file(db, "keep.pdf")
        outside = _seed_file(db, "outside.pdf")
        cid = self._create(c, "Ignore")
        self._add(c, cid, [kept.id])

        res = self._remove(c, cid, [outside.id, "abcdefghijkl"])

        assert res.status_code == 200, res.text
        assert [i["file"]["id"] for i in res.json()["items"]] == [kept.id]

        res = self._remove(c, cid, ["abcdefghijkl"])
        assert res.status_code == 200, res.text
        assert [i["file"]["id"] for i in res.json()["items"]] == [kept.id]

    def test_spec_core_220_i3_all_absent_ids_still_broadcast_once(self, client, monkeypatch):
        import app.services.ws as ws

        c, db, _, _ = client
        kept = _seed_file(db, "keep2.pdf")
        cid = self._create(c, "Absent")
        self._add(c, cid, [kept.id])
        broadcasts = []
        monkeypatch.setattr(
            ws,
            "broadcast_from_thread",
            lambda event, data, drive=None: broadcasts.append((event, data, drive)),
        )

        res = self._remove(c, cid, ["abcdefghijkl"])

        assert res.status_code == 200, res.text
        assert broadcasts == [("drive.collections_changed", {"drive": TEST_DRIVE}, TEST_DRIVE)]

    def test_spec_core_220_i3_relative_order_and_positions_are_unchanged(self, client):
        from app.models import CollectionItem

        c, db, _, _ = client
        files = [_seed_file(db, f"{n}.pdf") for n in ("a", "b", "c", "d")]
        cid = self._create(c, "Order")
        added = self._add(c, cid, [f.id for f in files])["items"]
        positions = {item["file"]["id"]: item["position"] for item in added}

        res = self._remove(c, cid, [files[1].id, files[3].id])

        assert res.status_code == 200, res.text
        items = res.json()["items"]
        assert [i["file"]["id"] for i in items] == [files[0].id, files[2].id]
        assert [i["position"] for i in items] == [positions[files[0].id], positions[files[2].id]]
        db.expire_all()
        rows = (
            db.query(CollectionItem)
            .filter(CollectionItem.collection_id == cid)
            .order_by(CollectionItem.position)
            .all()
        )
        assert [r.file_id for r in rows] == [files[0].id, files[2].id]
        assert [r.position for r in rows] == [positions[files[0].id], positions[files[2].id]]

    @pytest.mark.parametrize(
        "body",
        [
            {"file_ids": []},
            {"file_ids": ["not-a-valid-id"]},
            {"file_ids": ["bad"]},
            {"file_ids": [123]},
        ],
    )
    def test_spec_core_220_i3_empty_or_malformed_id_422_removes_nothing_and_is_silent(
        self, client, monkeypatch, body
    ):
        import app.services.ws as ws

        c, db, _, _ = client
        file = _seed_file(db, "stay.pdf")
        cid = self._create(c, "Reject")
        self._add(c, cid, [file.id])
        broadcasts = []
        monkeypatch.setattr(
            ws,
            "broadcast_from_thread",
            lambda event, data, drive=None: broadcasts.append((event, data, drive)),
        )

        res = self._remove(c, cid, body["file_ids"])

        assert res.status_code == 422, res.text
        detail = c.get(f"/api/drives/{TEST_DRIVE}/collections/{cid}").json()
        assert [i["file"]["id"] for i in detail["items"]] == [file.id]
        assert broadcasts == []

    def test_spec_core_220_i4_unknown_locked_and_foreign_collection_404_removes_nothing(self, two_drives):
        from app.models import Collection, CollectionItem, File
        from tests.test_target_drive_access import LOCKED_DRIVE, LOCKED_PASSWORD, OPEN_DRIVE

        api, db, open_dir, locked_dir = two_drives
        open_file = File(
            filename="open.pdf",
            title="open",
            drive=OPEN_DRIVE,
            folder_path="",
            file_path="open.pdf",
            file_size=1,
            file_type="document",
            mime_type="application/pdf",
        )
        locked_file = File(
            filename="locked.pdf",
            title="locked",
            drive=LOCKED_DRIVE,
            folder_path="",
            file_path="locked.pdf",
            file_size=1,
            file_type="document",
            mime_type="application/pdf",
        )
        db.add_all([open_file, locked_file])
        db.flush()
        open_coll = Collection(drive=OPEN_DRIVE, name="Open")
        locked_coll = Collection(drive=LOCKED_DRIVE, name="Locked")
        db.add_all([open_coll, locked_coll])
        db.flush()
        db.add_all(
            [
                CollectionItem(collection_id=open_coll.id, file_id=open_file.id, position=0),
                CollectionItem(collection_id=locked_coll.id, file_id=locked_file.id, position=0),
            ]
        )
        db.commit()

        def remaining(coll_id):
            db.expire_all()
            return [
                row.file_id
                for row in db.query(CollectionItem)
                .filter(CollectionItem.collection_id == coll_id)
                .all()
            ]

        res = api.post(
            f"/api/drives/no-such-drive/collections/{open_coll.id}/items/remove",
            json={"file_ids": [open_file.id]},
        )
        assert res.status_code == 404, res.text
        assert remaining(open_coll.id) == [open_file.id]

        res = api.post(
            f"/api/drives/{LOCKED_DRIVE}/collections/{locked_coll.id}/items/remove",
            json={"file_ids": [locked_file.id]},
        )
        assert res.status_code == 404, res.text
        assert remaining(locked_coll.id) == [locked_file.id]

        unlock = api.post("/api/auth/unlock", json={"password": LOCKED_PASSWORD})
        assert unlock.status_code == 200, unlock.text
        res = api.post(
            f"/api/drives/{LOCKED_DRIVE}/collections/{open_coll.id}/items/remove",
            json={"file_ids": [open_file.id]},
        )
        assert res.status_code == 404, res.text
        assert remaining(open_coll.id) == [open_file.id]

    def test_spec_core_220_answer_includes_on_home_and_broadcasts_once(self, client, monkeypatch):
        from datetime import UTC, datetime

        import app.services.ws as ws
        from app.models import Collection

        c, db, _, _ = client
        f1 = _seed_file(db, "home1.pdf")
        f2 = _seed_file(db, "home2.pdf")
        cid = self._create(c, "Home")
        self._add(c, cid, [f1.id, f2.id])
        coll = db.query(Collection).filter(Collection.id == cid).one()
        coll.home_added_at = datetime.now(UTC).replace(tzinfo=None)
        db.commit()
        broadcasts = []
        monkeypatch.setattr(
            ws,
            "broadcast_from_thread",
            lambda event, data, drive=None: broadcasts.append((event, data, drive)),
        )

        res = self._remove(c, cid, [f1.id])

        assert res.status_code == 200, res.text
        data = res.json()
        assert data["on_home"] is True
        assert [i["file"]["id"] for i in data["items"]] == [f2.id]
        assert broadcasts == [("drive.collections_changed", {"drive": TEST_DRIVE}, TEST_DRIVE)]


class TestCollectionCascadeDelete:
    def test_file_delete_removes_from_collection(self, client):
        c, db, *_ = client
        file = _seed_file(db, "cascade.mp3")
        create_res = c.post(
            f"/api/drives/{TEST_DRIVE}/collections",
            json={"name": "Cascade"},
        )
        cid = create_res.json()["id"]
        c.post(
            f"/api/drives/{TEST_DRIVE}/collections/{cid}/items",
            json={"file_ids": [file.id]},
        )

        # Soft delete keeps DB record, so cascade doesn't trigger
        c.delete(f"/api/files/{file.id}")
        detail = c.get(f"/api/drives/{TEST_DRIVE}/collections/{cid}")
        assert len(detail.json()["items"]) == 1

        # Purge permanently removes, triggering cascade
        c.delete(f"/api/files/{file.id}/purge")
        detail = c.get(f"/api/drives/{TEST_DRIVE}/collections/{cid}")
        assert len(detail.json()["items"]) == 0

    def test_collection_delete_removes_items(self, client):
        c, db, *_ = client
        file = _seed_file(db, "cdelete.mp3")
        create_res = c.post(
            f"/api/drives/{TEST_DRIVE}/collections",
            json={"name": "CDelete"},
        )
        cid = create_res.json()["id"]
        c.post(
            f"/api/drives/{TEST_DRIVE}/collections/{cid}/items",
            json={"file_ids": [file.id]},
        )

        c.delete(f"/api/drives/{TEST_DRIVE}/collections/{cid}")
        res = c.get(f"/api/drives/{TEST_DRIVE}/collections/{cid}")
        assert res.status_code == 404
