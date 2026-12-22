"""Container-side: GET /health and GET /search (drive header, a text query) every 0.5 s; JSONL of latencies. usage: probe_loop.py OUT.jsonl DURATION"""
import json, sys, time, urllib.parse, urllib.request
out, dur = sys.argv[1], float(sys.argv[2]); f = open(out, "a", buffering=1); t0 = time.time(); i = 0
qs = ["a person walking", "海の写真", "red car", "朝の風景"]
def get(url, drive=None):
    req = urllib.request.Request(url, headers={"X-Lit-Drive": urllib.parse.quote(drive)} if drive else {}); a = time.time()
    try:
        with urllib.request.urlopen(req, timeout=60) as r: r.read(); code = r.status
    except Exception as e: code = str(e)[:40]
    return code, round((time.time() - a) * 1000)
while time.time() - t0 < dur:
    i += 1; c1, l1 = get("http://127.0.0.1:8100/health")
    c2, l2 = get("http://127.0.0.1:8100/search?" + urllib.parse.urlencode({"q": qs[i % 4] + " %d" % (i % 7), "limit": 5}), "動画")
    f.write(json.dumps({"t": round(time.time(), 2), "health": [c1, l1], "search": [c2, l2]}) + "\n")
    time.sleep(max(0, 0.5 - (time.time() - t0) % 0.5))
