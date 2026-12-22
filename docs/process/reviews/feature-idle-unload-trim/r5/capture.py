"""Container-side read of the stored picture text and image vectors of the test pictures. usage: capture.py DATA_DIR OUT.json
Opens search.db read-only inside the container (sqlite-vec loaded by hand)."""
import base64, json, sqlite3, sys
import numpy as np
data, out = sys.argv[1], sys.argv[2]
con = sqlite3.connect("file:%s/search.db?mode=ro" % data, uri=True, timeout=30)
con.enable_load_extension(True); con.load_extension("/usr/local/lib/sqlite-vec/vec0"); con.enable_load_extension(False)
rows = con.execute("select file_id, file_path, ocr_indexed, clip_indexed, metadata_indexed, active from indexed_files where file_path like '%/r5pics/%' order by file_path").fetchall()
res = {}
for fid, path, ocr, clip, meta, active in rows:
    t = con.execute("select text from picture_texts where file_id=?", (fid,)).fetchone()
    embs = con.execute("select id, embedding_type, vector_table from embeddings where file_id=? and embedding_type like 'clip%'", (fid,)).fetchall()
    vecs = []
    for eid, et, vt in embs:
        if vt == "vec_clip":
            b = con.execute("select vector from vec_clip where embedding_id=?", (eid,)).fetchone()
            v = np.frombuffer(b[0], dtype=np.float32) if b else None
        else:
            b = con.execute("select vector16 from %s where embedding_id=?" % vt, (eid,)).fetchone()
            v = np.frombuffer(b[0], dtype="<f2").astype(np.float32) if b else None
        vecs.append({"embedding_type": et, "table": vt, "b64": base64.b64encode(v.astype(np.float32).tobytes()).decode() if v is not None else None})
    res[path] = {"file_id": fid, "ocr_indexed": ocr, "clip_indexed": clip, "metadata_indexed": meta, "active": active,
                 "text": t[0] if t else None, "vecs": vecs}
json.dump(res, open(out, "w"), ensure_ascii=False)
n = len(res)
print("files", n, "ocr_indexed", sum(1 for v in res.values() if v["ocr_indexed"]), "clip_indexed", sum(1 for v in res.values() if v["clip_indexed"]),
      "with_text", sum(1 for v in res.values() if v["text"]), "with_vec", sum(1 for v in res.values() if v["vecs"] and v["vecs"][0]["b64"]))
