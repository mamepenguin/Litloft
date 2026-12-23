"""Container-side driver of one run. usage: drive_run.py MODE   (MODE: normal | nohelper)
Everything is done through the server's HTTP API on 127.0.0.1:8100 and read-only SQLite; times are this container's clock.
events.jsonl in $INTELLIGENCE_DATA_DIR/r5tmp holds one line per phase."""
import json, os, sqlite3, subprocess, sys, time, urllib.parse, urllib.request, urllib.error
MODE = sys.argv[1] if len(sys.argv) > 1 else "normal"
DATA = os.environ["INTELLIGENCE_DATA_DIR"]; TMP = os.path.join(DATA, "r5tmp"); os.makedirs(TMP, exist_ok=True)
EV = open(os.path.join(TMP, "events.jsonl"), "a", buffering=1)
NAMES = ("warm_en.mp4", "warm_ja.mp4") if MODE == "warm" else ("en1.mp4", "ja1.mp4", "en2.mp4")
BASE = "http://127.0.0.1:8100"
SETTLE1 = float(os.environ.get("R5_SETTLE1", 30 if MODE == "warm" else 270)); SETTLE2 = float(os.environ.get("R5_SETTLE2", 30 if MODE == "warm" else 300))
def ev(name, **kw):
    EV.write(json.dumps({"t": round(time.time(), 3), "ev": name, **kw}, ensure_ascii=False) + "\n")
def http(method, path, body=None, drive="r5synth", timeout=60):
    data = json.dumps(body).encode() if body is not None else None
    h = {"X-Lit-Drive": urllib.parse.quote(drive)}
    if data is not None: h["Content-Type"] = "application/json"
    req = urllib.request.Request(BASE + path, data=data, method=method, headers=h)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r: return r.status, r.read().decode()
    except urllib.error.HTTPError as e: return e.code, e.read().decode()
    except Exception as e: return type(e).__name__, str(e)
def dbq(sql, args=()):
    c = sqlite3.connect("file:" + os.path.join(DATA, "search.db") + "?mode=ro", uri=True, timeout=30)
    try: return c.execute(sql, args).fetchall()
    finally: c.close()
def capture(name):
    subprocess.run([sys.executable, "/r5/capture.py", os.path.join(TMP, name), *NAMES], check=True, stdout=open(os.path.join(TMP, name + ".log"), "w"))
def waitidle(timeout=3600):
    t0 = time.time(); ok = 0
    while time.time() - t0 < timeout:
        st, body = http("GET", "/status", timeout=30)
        try:
            s = json.loads(body); busy = s["queue"]["processing"] + s["queue"]["waiting"] + s["pending"]["total"]
            ok = ok + 1 if busy == 0 else 0
            if ok >= 3: return True
        except Exception: ok = 0
        time.sleep(3)
    return False
def fids():
    return {fn: fid for fid, fn in dbq("select file_id, filename from indexed_files where drive='r5synth'") if fn in NAMES}
def refine_running(fid):
    st, body = http("GET", "/status", timeout=30)
    try:
        s = json.loads(body)["queue"]["tasks"]["transcript_refine"]["processing"]
        return any((p.get("file_id") if isinstance(p, dict) else p) == fid for p in s)
    except Exception: return True
def toggle(text, lang):
    t = text.rstrip()
    if t.endswith(("。", ".")): return t[:-1]
    return t + ("。" if lang == "ja" else ".")

# P0/P1: wait for the server, the three files, and an empty queue
for i in range(300):
    st, _ = http("GET", "/health", timeout=3)
    if st == 200: break
    time.sleep(2)
ev("healthy", mode=MODE)
t_wait = time.time()
while time.time() - t_wait < 3600:
    ids = fids()
    if len(ids) == len(NAMES) and all(dbq("select whisper_indexed from indexed_files where file_id=?", (f,))[0][0] for f in ids.values()):
        break
    time.sleep(5)
ev("files_whisper_indexed", ids=fids())
ok = waitidle()
T_idle = time.time(); ev("queue_idle", ok=ok)
ids = fids()
capture("cap_transcript.json"); ev("captured_transcript")
# P3: settle, so every idle unload has happened
left = SETTLE1 - (time.time() - T_idle)
if left > 0: time.sleep(left)
ev("settle1_end", started_after_idle_s=SETTLE1)
# P4: refine the English and the Japanese file one after the other
stub_before = None
try: stub_before = json.load(urllib.request.urlopen("http://r5stub:9100/count", timeout=5))["chat"]
except Exception as e: stub_before = "err:" + str(e)
for fn in (NAMES[:2]):
    fid = ids[fn]
    ev("refine_request", file=fn, file_id=fid)
    st, body = http("POST", "/refine/files/" + fid, {})
    ev("refine_response", file=fn, status=st, body=body[:200])
    if st != 200: continue
    time.sleep(2)
    t0 = time.time()
    while time.time() - t0 < 1800 and refine_running(fid): time.sleep(2)
    ev("refine_end", file=fn, seconds=round(time.time() - t0, 1))
try: stub_after = json.load(urllib.request.urlopen("http://r5stub:9100/count", timeout=5))["chat"]
except Exception as e: stub_after = "err:" + str(e)
ev("stub_counts", before=stub_before, after=stub_after)
capture("cap_refine.json"); ev("captured_refine")
# P6: corrections, queued together
cap = json.load(open(os.path.join(TMP, "cap_refine.json")))
plan = [("warm_en.mp4", [0]), ("warm_ja.mp4", [0])] if MODE == "warm" else [("en1.mp4", [1, 3, 5]), ("ja1.mp4", [1, 3, 5]), ("en2.mp4", [1, 2])]
ev("corr_request_start")
sent = []
for fn, idxs in plan:
    ch = {c["index"]: c for c in cap[fn]["chunks"]}
    for i in idxs:
        if i not in ch: ev("corr_skip", file=fn, index=i); continue
        c = ch[i]; new = toggle(c["text"], c["language"])
        st, body = http("PUT", "/files/%s/transcript/utterances/%d" % (ids[fn], i), {"text": new, "expected_text": c["text"], "expected_start": c["start"]})
        sent.append({"file": fn, "index": i, "status": st}); ev("corr_put", file=fn, index=i, status=st, resp=body[:120])
ev("corr_requests_done", n=len(sent))
t0 = time.time()
while time.time() - t0 < 1800:
    n_items = dbq("select count(*) from followup_items")[0][0]; n_pend = dbq("select count(*) from transcript_chunks where words_pending=1")[0][0]
    if n_items == 0 and n_pend == 0: break
    time.sleep(2)
T_corr_end = time.time(); ev("corr_end", seconds=round(T_corr_end - t0, 1), items_left=dbq("select count(*) from followup_items")[0][0])
capture("cap_final.json"); ev("captured_final")
left = SETTLE2 - (time.time() - T_corr_end)
if left > 0: time.sleep(left)
ev("settle2_end", after_corr_end_s=SETTLE2)
open(os.path.join(TMP, "DONE"), "w").write(str(time.time()))
