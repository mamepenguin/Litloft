"""Container-side: per-picture state of the r5 batch. usage: r2_state.py OUT.json [filename_regex]
For each matching indexed file: clip_indexed (clip_indexed or clip_thumbnail_indexed) and whether a blip_caption row exists, with the sha1 of its text.
The caption text itself is not written."""
import hashlib, json, os, re, sqlite3, sys
out = sys.argv[1]; pat = re.compile(sys.argv[2] if len(sys.argv) > 2 else r"^p3[0-4]\d\.jpg$")
db = os.path.join(os.environ.get("INTELLIGENCE_DATA_DIR", "/intelligence-data"), "search.db")
c = sqlite3.connect(f"file:{db}?mode=ro", uri=True, timeout=30)
caps = {fid: hashlib.sha1((t or "").encode()).hexdigest() for fid, t in c.execute("select file_id, content_preview from embeddings where embedding_type='blip_caption'")}
res = {}
for fid, fn, a, b in c.execute("select file_id, filename, clip_indexed, clip_thumbnail_indexed from indexed_files"):
    if pat.match(fn or ""):
        res[fid] = {"filename": fn, "clip": bool(a or b), "caption_sha1": caps.get(fid)}
json.dump(res, open(out, "w"), ensure_ascii=False)
n = len(res); ci = sum(1 for r in res.values() if r["clip"]); ca = sum(1 for r in res.values() if r["caption_sha1"])
print("files %d, clip-indexed %d, with caption %d, clip-indexed without caption %d" % (n, ci, ca, sum(1 for r in res.values() if r["clip"] and not r["caption_sha1"])))
