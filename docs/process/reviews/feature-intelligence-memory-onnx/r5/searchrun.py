import json, sys, time, urllib.request, urllib.parse
out = sys.argv[1]
qs = json.load(open("/tmp/r5_queries.json"))
def get(q, drive, mode):
    url = "http://127.0.0.1:8100/search?" + urllib.parse.urlencode({"q": q, "limit": 20, "mode": mode, "passages": "true"})
    req = urllib.request.Request(url, headers={"X-Lit-Drive": urllib.parse.quote(drive)})
    t = time.time()
    with urllib.request.urlopen(req, timeout=300) as r:
        body = json.load(r)
    return time.time() - t, body
get("warmup query", "動画", "precision")
res = []
for item in qs:
    for mode in ("precision", "recall"):
        dt, body = get(item["q"], item["drive"], mode)
        res.append({"q": item["q"], "mode": mode, "secs": dt, "total": body["total"],
                    "results": [{"id": r["file_id"], "score": r["score"],
                                 "passages": [(p.get("kind"), p.get("chunk_index"), p.get("start"), p.get("score")) for p in (r.get("passages") or [])]} for r in body["results"]]})
json.dump(res, open(out, "w"), ensure_ascii=False)
print("done", len(res), "avg secs", sum(r["secs"] for r in res) / len(res))
