"""Wait for /health, then POST /queue/pause every second for 20 s (the indexer starts a moment after the server)."""
import time, urllib.request
t0 = time.time()
while time.time() - t0 < 60:
    try: urllib.request.urlopen("http://127.0.0.1:8100/health", timeout=2).read(); break
    except Exception: time.sleep(0.2)
print("health at %.1f" % (time.time() - t0), flush=True)
for i in range(20):
    try:
        r = urllib.request.urlopen(urllib.request.Request("http://127.0.0.1:8100/queue/pause", method="POST"), timeout=5)
        if i == 0: print("pause", r.status, r.read()[:80], "at %.1f" % (time.time() - t0), flush=True)
    except Exception as e: print("pause failed", e)
    time.sleep(1)
