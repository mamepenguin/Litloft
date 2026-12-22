"""Container-side: a request that arrives while the helper is 'stopping'. T0 = epoch of the idle task's first sleep (ticks at T0 + 60 n).
1. reindex file A (a picture without a caption) so a helper starts and captions it;  2. SIGSTOP the helper 3 s before the first tick that is at least 25 s later,
so the stop message cannot be acted on;  3. 1 s after that tick reindex file B (also without a caption): its caption request arrives while the manager is 'stopping';
4. print what happened with timestamps.   usage: i10_stopping.py FILE_A FILE_B T0"""
import json, math, os, signal, subprocess, sys, time, urllib.parse, urllib.request
a, b, t0 = sys.argv[1], sys.argv[2], float(sys.argv[3])
def reindex(fid):
    req = urllib.request.Request(f"http://127.0.0.1:8100/files/{fid}/reindex", data=json.dumps({"tasks": ["clip"]}).encode(), method="POST",
                                 headers={"X-Lit-Drive": urllib.parse.quote("テスト画像"), "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r: return r.status
    except urllib.error.HTTPError as e: return e.code
def helper():
    out = subprocess.run([sys.executable, "/r5/helperpid.py"], capture_output=True, text=True).stdout.strip()
    return int(out) if out else None
def log(msg): print("%.2f %s" % (time.time(), msg), flush=True)
log("reindex A status %s" % reindex(a))
for _ in range(100):
    h = helper()
    if h: break
    time.sleep(0.2)
log("helper pid %s" % h)
tick = t0 + 60 * math.ceil((time.time() + 25 - t0) / 60)
time.sleep(max(0, tick - 3 - time.time()))
os.kill(h, signal.SIGSTOP); log("SIGSTOP helper %s (tick at %.2f)" % (h, tick))
time.sleep(max(0, tick + 1.0 - time.time()))
log("reindex B status %s (tick+%.2f)" % (reindex(b), time.time() - tick))
t = time.time()
while time.time() - t < 40:
    h2 = helper()
    if h2 and h2 != h: log("new helper pid %s" % h2); break
    time.sleep(0.1)
else: log("no new helper within 40 s")
try: os.kill(h, 0); log("old helper %s still exists" % h)
except ProcessLookupError: log("old helper %s gone" % h)
