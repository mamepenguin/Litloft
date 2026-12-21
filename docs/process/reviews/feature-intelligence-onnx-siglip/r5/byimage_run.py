"""POST /search/by-image with real pictures. usage: byimage_run.py OUT.json (inside the container). Files from byimage_files.json, drives 動画 and テスト画像."""
import json, sys, time, urllib.request, urllib.parse, os
files = json.load(open("/intelligence-data/r5tmp/byimage_files.json"))
out = []
for f in files:
    ct = "image/png" if f.lower().endswith(".png") else "image/webp" if f.lower().endswith(".webp") else "image/jpeg"
    body = open(f, "rb").read()
    for drive in ("動画", "テスト画像"):
        req = urllib.request.Request("http://127.0.0.1:8100/search/by-image", data=body, method="POST",
                                     headers={"X-Lit-Drive": urllib.parse.quote(drive), "Content-Type": ct})
        t = time.time()
        try:
            with urllib.request.urlopen(req, timeout=300) as r: st, b = r.status, json.load(r)
        except urllib.error.HTTPError as e: st, b = e.code, {"error": e.read().decode()[:200]}
        out.append({"file": os.path.basename(f), "bytes": len(body), "drive": drive, "status": st, "secs": time.time() - t,
                    "images": [(h["file_id"], h["score"]) for h in b.get("images", [])],
                    "scenes": [(h["file_id"], round(h.get("peak", h.get("start", 0)), 2) if isinstance(h.get("peak", h.get("start", 0)), (int, float)) else 0, h["score"]) for h in b.get("scenes", [])],
                    "documents": [(h["file_id"], h["score"]) for h in b.get("documents", [])], "text_status": (b.get("text") or {}).get("status"), "err": b.get("error")})
json.dump(out, open(sys.argv[1], "w"), ensure_ascii=False)
print("done", len(out), "statuses", sorted({o["status"] for o in out}), "avg secs %.2f" % (sum(o["secs"] for o in out) / len(out)))
