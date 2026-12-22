"""Container-side functional check on new files (no caption text, no picture content is printed or written).
usage: t9.py OUT.json   For each new picture/video of the r5 folders: indexed flags, embedding row types, a text query made from its own stored caption
(GET /search/images or /search/scene-segments), the rank of the file in the result, and for pictures POST /search/by-image of the file itself (rank, score)."""
import json, os, re, sqlite3, sys, urllib.parse, urllib.request
db = os.path.join(os.environ["INTELLIGENCE_DATA_DIR"], "search.db")
c = sqlite3.connect(f"file:{db}?mode=ro", uri=True, timeout=30)
rows = c.execute("select file_id, drive, filename, file_path, file_type, clip_indexed, clip_thumbnail_indexed, whisper_indexed, ocr_indexed, metadata_indexed from indexed_files where filename glob 'p[0-9][0-9][0-9].jpg' or filename glob 'v0[0-9].mp4'").fetchall()
def get(path, drive, **p):
    req = urllib.request.Request("http://127.0.0.1:8100" + path + "?" + urllib.parse.urlencode(p), headers={"X-Lit-Drive": urllib.parse.quote(drive)})
    with urllib.request.urlopen(req, timeout=120) as r: return r.status, json.load(r)
out = []; summary = {"files": 0, "caption": 0, "text_query_found": 0, "by_image_self_rank0": 0, "pictures": 0, "videos": 0, "ocr_flag": 0, "whisper_flag": 0, "clip_flag": 0, "errors": 0}
for fid, drive, fn, fp, ft, clip, thumb, wh, ocr, meta in rows:
    types = dict(c.execute("select embedding_type, count(*) from embeddings where file_id=? group by 1", (fid,)).fetchall())
    cap = c.execute("select content_preview from embeddings where file_id=? and embedding_type='blip_caption'", (fid,)).fetchone()
    rec = {"file": fn, "drive": drive, "type": ft, "flags": {"clip": clip, "thumb": thumb, "whisper": wh, "ocr": ocr, "metadata": meta}, "rows": types}
    summary["files"] += 1; summary["pictures" if fn.endswith(".jpg") else "videos"] += 1
    summary["ocr_flag"] += bool(ocr and fn.endswith(".jpg")); summary["whisper_flag"] += bool(wh and fn.endswith(".mp4")); summary["clip_flag"] += bool(clip or thumb)
    if cap and cap[0]:
        summary["caption"] += 1
        try:
            if fn.endswith(".jpg"):
                st, b = get("/search/images", drive, q=cap[0][:200], limit=30)
                ids = [h["file_id"] for h in b.get("results", b.get("images", []))]
            else:
                st, b = get("/search/scene-segments", drive, q=cap[0][:200], limit=30)
                ids = [h["file_id"] for h in b.get("segments", [])]
            rec["text_query"] = {"status": st, "rank": ids.index(fid) if fid in ids else None, "n": len(ids)}
            summary["text_query_found"] += rec["text_query"]["rank"] is not None
        except Exception as e:
            rec["text_query"] = {"error": str(e)[:80]}; summary["errors"] += 1
    if fn.endswith(".jpg"):
        path = "/drives/test_images/" + fp.lstrip("/") if not fp.startswith("/drives") else fp
        for cand in (path, "/drives/test_images/" + fp.split("/", 1)[-1], "/drives/test_images/r5-blip/" + fn):
            if os.path.exists(cand): path = cand; break
        try:
            body = open(path, "rb").read()
            req = urllib.request.Request("http://127.0.0.1:8100/search/by-image", data=body, method="POST", headers={"X-Lit-Drive": urllib.parse.quote(drive), "Content-Type": "image/jpeg"})
            with urllib.request.urlopen(req, timeout=300) as r: b = json.load(r); st = r.status
            ids = [h["file_id"] for h in b.get("images", [])]
            rec["by_image"] = {"status": st, "rank": ids.index(fid) if fid in ids else None, "score": next((h["score"] for h in b.get("images", []) if h["file_id"] == fid), None)}
            summary["by_image_self_rank0"] += rec["by_image"]["rank"] == 0
        except Exception as e:
            rec["by_image"] = {"error": str(e)[:80]}; summary["errors"] += 1
    out.append(rec)
json.dump({"summary": summary, "files": out}, open(sys.argv[1], "w"), ensure_ascii=False)
print(json.dumps(summary))
