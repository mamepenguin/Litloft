"""Container-side driver for pass line 7 (the alignment helper cannot start: `import whisperx` raises in this container).
usage: drive_nohelper.py nohelper
1. transcribe the three files as usual; 2. refine request for the English and the Japanese file (no pending follow-up item yet): the job must end with
intelligence.refine.failed and the stub must see no request; 3. one correction in each file; 4. every 30 s the state of each corrected chunk (words_pending,
words_pending_attempts) and of its follow-up item (attempts, last_attempt_at) is written, until every item has had its first attempt and three retries
(item attempts >= 4), or 50 minutes; 5. a refine request for a file with a pending item (expected 409 busy)."""
import json, os, sqlite3, subprocess, sys, time, urllib.parse, urllib.request, urllib.error
sys.argv = [sys.argv[0], "nohelper"]
DATA = os.environ["INTELLIGENCE_DATA_DIR"]; TMP = os.path.join(DATA, "r5tmp"); os.makedirs(TMP, exist_ok=True)
EV = open(os.path.join(TMP, "events.jsonl"), "a", buffering=1)
NAMES = ("en1.mp4", "ja1.mp4", "en2.mp4"); BASE = "http://127.0.0.1:8100"
def ev(name, **kw): EV.write(json.dumps({"t": round(time.time(), 3), "ev": name, **kw}, ensure_ascii=False) + "\n")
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
def fids(): return {fn: fid for fid, fn in dbq("select file_id, filename from indexed_files where drive='r5synth'") if fn in NAMES}
def refine_running(fid):
    st, body = http("GET", "/status", timeout=30)
    try: return any(p.get("file_id") == fid for p in json.loads(body)["queue"]["tasks"]["transcript_refine"]["processing"])
    except Exception: return True
def stub_count():
    try: return json.load(urllib.request.urlopen("http://r5stub:9100/count", timeout=5))["chat"]
    except Exception as e: return "err:" + str(e)
for i in range(300):
    if http("GET", "/health", timeout=3)[0] == 200: break
    time.sleep(2)
ev("healthy", mode="nohelper")
while True:
    ids = fids()
    if len(ids) == 3 and all(dbq("select whisper_indexed from indexed_files where file_id=?", (f,))[0][0] for f in ids.values()): break
    time.sleep(5)
ev("files_whisper_indexed", ids=ids); waitidle(); ev("queue_idle"); capture("cap_transcript.json"); time.sleep(30)
before = stub_count()
for fn in ("en1.mp4", "ja1.mp4"):
    ev("refine_request", file=fn)
    st, body = http("POST", "/refine/files/" + ids[fn], {}); ev("refine_response", file=fn, status=st, body=body[:200])
    time.sleep(2); t0 = time.time()
    while time.time() - t0 < 600 and refine_running(ids[fn]): time.sleep(1)
    ev("refine_end", file=fn, seconds=round(time.time() - t0, 1))
ev("stub_counts", before=before, after=stub_count())
capture("cap_after_refine_failed.json")
cap = json.load(open(os.path.join(TMP, "cap_after_refine_failed.json")))
plan = [("en1.mp4", 1), ("ja1.mp4", 1), ("en2.mp4", 1)]
def toggle(t, lang):
    t = t.rstrip()
    return t[:-1] if t.endswith(("。", ".")) else t + ("。" if lang == "ja" else ".")
T0 = time.time(); ev("corr_start")
for fn, i in plan:
    c = next(c for c in cap[fn]["chunks"] if c["index"] == i)
    st, body = http("PUT", "/files/%s/transcript/utterances/%d" % (ids[fn], i), {"text": toggle(c["text"], c["language"]), "expected_text": c["text"], "expected_start": c["start"]})
    ev("corr_put", file=fn, index=i, status=st)
state = open(os.path.join(TMP, "state.jsonl"), "a", buffering=1)
while time.time() - T0 < 3000:
    rows = []
    for fn, i in plan:
        ch = dbq("select words_pending, words_pending_attempts, corrected_at is not null from transcript_chunks where file_id=? and chunk_index=?", (ids[fn], i))
        fu = dbq("select attempts, last_attempt_at from followup_items where file_id=? and chunk_index=? and item_type='utterance'", (ids[fn], i))
        words = dbq("select count(*) from transcript_words w join transcript_chunks c on c.file_id=w.file_id where c.file_id=? and c.chunk_index=? and w.timestamp_start>=c.timestamp_start and w.timestamp_end<=c.timestamp_end", (ids[fn], i))[0][0]
        rows.append({"file": fn, "index": i, "chunk": ch[0] if ch else None, "item": fu[0] if fu else None, "words": words})
    state.write(json.dumps({"t": round(time.time(), 3), "rows": rows}) + "\n")
    if all(r["item"] and r["item"][0] >= 4 for r in rows): break
    time.sleep(30)
ev("retries_done", seconds=round(time.time() - T0, 1))
capture("cap_final.json")
fn = "en2.mp4"; st, body = http("POST", "/refine/files/" + ids[fn], {}); ev("refine_with_pending_item", file=fn, status=st, body=body[:200])
time.sleep(5)
open(os.path.join(TMP, "DONE"), "w").write(str(time.time()))
