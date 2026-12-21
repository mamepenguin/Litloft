"""Container-side: write the stored BLIP caption fingerprints for the files of the r5 folders. usage: caps.py OUT.json [filename_prefix_regex]
Output keeps only: filename, sha1 of the caption text, its length (the text itself is not written)."""
import hashlib, json, os, re, sqlite3, sys
out = sys.argv[1]; pat = re.compile(sys.argv[2] if len(sys.argv) > 2 else r"^(p\d{3}\.jpg|v\d{2}\.mp4)$")
db = os.path.join(os.environ.get("INTELLIGENCE_DATA_DIR", "/intelligence-data"), "search.db")
c = sqlite3.connect(f"file:{db}?mode=ro", uri=True, timeout=30)
res = {}
for fid, fn, txt in c.execute("select e.file_id, f.filename, e.content_preview from embeddings e join indexed_files f on f.file_id=e.file_id where e.embedding_type='blip_caption'"):
    if pat.match(fn or ""):
        res[fid] = {"filename": fn, "sha1": hashlib.sha1((txt or "").encode()).hexdigest(), "len": len(txt or "")}
allf = {fid: fn for fid, fn in c.execute("select file_id, filename from indexed_files") if pat.match(fn or "")}
json.dump({"captions": res, "files_indexed": allf}, open(out, "w"), ensure_ascii=False)
print("captions", len(res), "files", len(allf))
