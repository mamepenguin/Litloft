"""Container-side: every *_indexed flag of the r5 files. usage: r4_state.py OUT.json FILENAME_REGEX
Writes {file_id: {filename, flags: {column: bool}}} and prints the counts per flag. No text, no media-derived data."""
import json, os, re, sqlite3, sys
out = sys.argv[1]; pat = re.compile(sys.argv[2])
db = os.path.join(os.environ.get("INTELLIGENCE_DATA_DIR", "/intelligence-data"), "search.db")
c = sqlite3.connect(f"file:{db}?mode=ro", uri=True, timeout=30)
cols = [r[1] for r in c.execute("pragma table_info(indexed_files)") if r[1].endswith("_indexed")]
res = {}
for row in c.execute("select file_id, filename, %s from indexed_files" % ", ".join(cols)):
    if pat.match(row[1] or ""):
        res[row[0]] = {"filename": row[1], "flags": {k: bool(v) for k, v in zip(cols, row[2:])}}
json.dump(res, open(out, "w"))
print("files %d; " % len(res) + ", ".join("%s %d" % (k, sum(1 for r in res.values() if r["flags"][k])) for k in cols))
