"""usage: python3 waitidle.py [timeout_s=900]  run in the intelligence container: wait until /status shows nothing pending and nothing queued for 3 polls."""
import json, sys, time, urllib.request
t0 = time.time(); ok = 0; to = float(sys.argv[1]) if len(sys.argv) > 1 else 900
while time.time() - t0 < to:
    try:
        s = json.load(urllib.request.urlopen("http://127.0.0.1:8100/status", timeout=30))
        busy = s["queue"]["processing"] + s["queue"]["waiting"] + s["pending"]["total"]
        ok = ok + 1 if busy == 0 else 0
        if ok >= 3: print("idle after %.0f s" % (time.time() - t0)); sys.exit(0)
    except Exception as e: print("poll failed", e)
    time.sleep(3)
print("TIMEOUT", json.dumps(s["pending"]), json.dumps({"p": s["queue"]["processing"], "w": s["queue"]["waiting"]})); sys.exit(1)
