"""Item 4: re-embed a few pictures and a short video through the indexer on the ONNX path and compare what search says before and after.
usage: reindex_check.py before|reindex|after STATEFILE   (inside the container)"""
import json, sys, time, urllib.request, urllib.parse, sqlite3, re
FILES = {"G5puWw2G4x4n": "テスト画像", "Ofvcg2p3-K1Y": "テスト画像", "rOs5uaBQVECq": "テスト画像", "NCqS2YkWqX9w": "テスト画像", "72R7GBxxbrw9": "動画"}
stage, state = sys.argv[1], sys.argv[2]
def req(path, drive, data=None, **p):
    r = urllib.request.Request("http://127.0.0.1:8100" + path + ("?" + urllib.parse.urlencode(p) if p else ""), data=json.dumps(data).encode() if data is not None else None,
                               method="POST" if data is not None else "GET", headers={"X-Lit-Drive": urllib.parse.quote(drive), "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(r, timeout=120) as resp: return resp.status, json.load(resp)
    except urllib.error.HTTPError as e: return e.code, {"error": e.read().decode()[:200]}
db = sqlite3.connect("file:/intelligence-data/search.db?mode=ro", uri=True)
def rows(fid):
    return db.execute("select embedding_type, count(*) from embeddings where file_id=? and embedding_type in ('clip','clip_thumbnail') group by 1", (fid,)).fetchall()
def caps(fid):
    r = db.execute("select content_preview from embeddings where file_id=? and embedding_type='blip_caption' limit 1", (fid,)).fetchall()
    return r[0][0] if r else None
out = json.load(open(state)) if stage != "before" else {}
if stage in ("before", "after"):
    res = {}
    for fid, drive in FILES.items():
        q = caps(fid) or "a photo"
        if fid == "72R7GBxxbrw9":
            st, b = req("/search/scene-segments", drive, q=q, limit=50)
            hit = [(s["peak"], s["score"]) for s in b.get("segments", []) if s["file_id"] == fid]
        else:
            st, b = req("/search/images", drive, q=q, limit=50)
            hit = [r["score"] for r in b.get("results", []) if r["file_id"] == fid]
        res[fid] = {"query": q, "status": st, "hit": hit, "rows": rows(fid), "indexed_at": db.execute("select indexed_at, clip_indexed from indexed_files where file_id=?", (fid,)).fetchall()}
    out[stage] = res
if stage == "reindex":
    for fid, drive in FILES.items():
        st, b = req(f"/files/{fid}/reindex", drive, data={"tasks": ["clip"]})
        out.setdefault("reindex", {})[fid] = (st, b)
json.dump(out, open(state, "w"), ensure_ascii=False)
if stage == "after":
    for fid in FILES:
        print(fid, "before", out["before"][fid]["hit"], out["before"][fid]["rows"], "| after", out["after"][fid]["hit"], out["after"][fid]["rows"], out["after"][fid]["indexed_at"])
else: print(stage, json.dumps(out.get(stage), ensure_ascii=False)[:600])
