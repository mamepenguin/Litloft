"""CLIP text search through the server. usage: clip_search_run.py OUT.json   (inside the container)
Per query: GET /search/scene-segments (drive 動画, limit 50) and GET /search/images (drives 動画 and テスト画像, limit 30)."""
import json, sys, time, urllib.request, urllib.parse
out = sys.argv[1]
qs = json.load(open("/intelligence-data/r5tmp/clip_queries.json"))
def get(path, drive, **p):
    req = urllib.request.Request("http://127.0.0.1:8100" + path + "?" + urllib.parse.urlencode(p), headers={"X-Lit-Drive": urllib.parse.quote(drive)})
    t = time.time()
    try:
        with urllib.request.urlopen(req, timeout=300) as r:
            return time.time() - t, r.status, json.load(r)
    except urllib.error.HTTPError as e:
        return time.time() - t, e.code, {"error": e.read().decode()[:200]}
get("/search/scene-segments", "動画", q="warmup", limit=1)
res = []
for it in qs:
    q = it["q"]
    row = {"q": q, "kind": it["kind"]}
    dt, st, b = get("/search/scene-segments", "動画", q=q, limit=50)
    row["seg"] = {"secs": dt, "status": st, "items": [(s["file_id"], round(s["peak"], 2), s["score"]) for s in b.get("segments", [])], "err": b.get("error")}
    for drive in ("動画", "テスト画像"):
        dt, st, b = get("/search/images", drive, q=q, limit=30)
        row["img_" + drive] = {"secs": dt, "status": st, "items": [(r["file_id"], r["score"]) for r in b.get("results", [])], "err": b.get("error")}
    res.append(row)
json.dump(res, open(out, "w"), ensure_ascii=False)
print("done", len(res), "queries; statuses", sorted({(r["seg"]["status"], r["img_動画"]["status"], r["img_テスト画像"]["status"]) for r in res}))
print("avg secs seg %.3f img %.3f" % (sum(r["seg"]["secs"] for r in res) / len(res), sum(r["img_動画"]["secs"] for r in res) / len(res)))
