"""Copy the round-2 evidence out of the clone into r5/out2/ (numbers, timings, process lists, filtered log lines; no caption text,
no sha1 of caption text and nothing derived from a picture: the state files stay in the clone and only counts are written)."""
import gzip, json, os, re, shutil, statistics as st, subprocess, sys
V = "/Users/libre/Sources/video_share-torch-out/.r5-stack/data/addons/intelligence/variants/"
R5 = os.path.dirname(os.path.abspath(__file__)); O = R5 + "/out2"; os.makedirs(O + "/mon", exist_ok=True)
flt = lambda text: subprocess.run([sys.executable, R5 + "/r2_filter.py"], input=text, capture_output=True, text=True).stdout
def rd(p): return open(p, errors="replace").read() if os.path.exists(p) else ""
def after(text, pat):
    m = re.search(pat, text, re.M); return text[m.start():] if m else text
def put(name, text): open(f"{O}/{name}", "w").write(text)
# raw script logs
for n, files in {"f2new": ["f2.log"], "f2old": ["f2.log"], "f1new": ["f1.log"], "f1new2": ["f1.log"], "f1old": ["f1.log"], "f1off": ["f1.log"], "f3new": ["f3.log"], "f3old": ["f3.log"],
                 "c3new": ["cycles.log"], "f4new": ["f4.log"], "f4old": ["f4.log"], "f6new": ["f6.log"], "regnew": ["reg.log"], "regddae": ["reg.log"]}.items():
    for f in files:
        t = rd(f"{V}{n}/r5tmp/{f}")
        if n == "f6new": t = "\n".join(l for l in t.splitlines() if "stderr:" not in l)  # the failed-start lines are in f6new.failed-start-lines.txt
        put(f"{n}.{f}", flt(t))
# shutdown excerpts (from "Shutting down" on)
for n, f in (("f2new", "container-stop.log"), ("f2old", "container-stop.log"), ("f1new", "container.log"), ("f1new2", "container.log"), ("f1old", "container.log"), ("f1off", "container.log"),
             ("f3new", "stop-idle.log"), ("f3new", "stop-busy.log"), ("f3old", "stop-idle.log"), ("f3old", "stop-busy.log"), ("c3new", "stop-1.log"), ("c3new", "stop-2.log"), ("c3new", "stop-3.log")):
    t = rd(f"{V}{n}/r5tmp/{f}")
    if t: put(f"{n}.shutdown-{f}", after(flt(t), r"Shutting down"))
for f in os.listdir(V + "c3new/r5tmp"):
    if f.startswith("idleprobe"): put("c3new." + f, rd(f"{V}c3new/r5tmp/{f}"))
# helper lines
put("f4new.helper-lines.txt", "".join(l for l in flt(rd(V + "f4new/r5tmp/container.log")).splitlines(True) if "BLIP helper" in l or "R5-HANG" in l))
put("f4old.helper-lines.txt", "".join(l for l in flt(rd(V + "f4old/r5tmp/container.log")).splitlines(True) if "BLIP helper" in l or "R5-HANG" in l))
put("f6new.failed-start-lines.txt", rd(V + "f6new/r5tmp/failed-start-lines.txt") and flt(rd(V + "f6new/r5tmp/failed-start-lines.txt")))
put("f6new.helper-lines-all.txt", flt(rd(V + "f6new/r5tmp/helper-lines-all.txt")))
put("regnew.helper-lines.txt", flt(rd(V + "regnew/r5tmp/helper-lines.txt")))
put("regddae.helper-lines.txt", flt(rd(V + "regddae/r5tmp/helper-lines.txt")))
# monitors
for n in ("regnew", "regddae", "f6new", "f4new"):
    p = f"{V}{n}/r5tmp/mon.jsonl"
    if os.path.exists(p):
        with open(p, "rb") as a, gzip.open(f"{O}/mon/{n}.mon.jsonl.gz", "wb") as b: shutil.copyfileobj(a, b)
# F2 numbers (counts only)
lines = []
for n in ("f2new", "f2old"):
    b = json.load(open(f"{V}{n}/r5tmp/state_before.json")); a = json.load(open(f"{V}{n}/r5tmp/state_after.json"))
    Q = [k for k, v in b.items() if not v["caption_sha1"]]
    lost = [k for k in Q if a[k]["clip"] and not a[k]["caption_sha1"]]
    kept = [k for k in b if b[k]["caption_sha1"] and a[k]["caption_sha1"] == b[k]["caption_sha1"]]
    lines.append("%s: %d new pictures; at the stop request %d had a caption, %d had none (still queued or in flight; %d of those already clip-indexed = in flight); after the restart and settling: %d of the %d without caption are indexed with no caption (lost), captions stored before the stop unchanged %d of %d; all %d clip-indexed"
                 % (n, len(b), len(b) - len(Q), len(Q), sum(1 for k in Q if b[k]["clip"]), len(lost), len(Q), len(kept), len(b) - len(Q), sum(1 for v in a.values() if v["clip"])))
put("f2-counts.txt", "\n".join(lines) + "\n")
# caption comparison regnew (helper, after fixes) against regddae (previous code, in-process) and f2new / f2old
def cap(p): return {k: v["caption_sha1"] for k, v in json.load(open(p)).items()}
cmp = []
rn = cap(V + "regnew/r5tmp/state.json")
for other, p in (("regddae (ddae4de, in-process)", V + "regddae/r5tmp/state.json"), ("f2new after restart (bf5f089)", V + "f2new/r5tmp/state_after.json"), ("f2old after restart (02ab833)", V + "f2old/r5tmp/state_after.json")):
    if not os.path.exists(p): continue
    o = cap(p); both = [k for k in rn if rn[k] and o.get(k)]
    same = [k for k in both if rn[k] == o[k]]
    cmp.append("regnew (bf5f089) against %s: captions %d / %d, in both %d, identical text %d, different %d" % (other, sum(1 for v in rn.values() if v), sum(1 for v in o.values() if v), len(both), len(same), len(both) - len(same)))
put("captions-compare.txt", "\n".join(cmp) + "\n")
# probe summary
out = []
for n in ("f6new", "regnew", "regddae"):
    p = f"{V}{n}/r5tmp/probe.jsonl"
    if not os.path.exists(p): continue
    rows = [json.loads(l) for l in open(p)]
    cut = next((i for i, r in enumerate(rows) if r["health"][0] != 200 and all(x["health"][0] != 200 for x in rows[i:])), len(rows)); rows = rows[:cut]
    for k in ("health", "search"):
        ls = [r[k][1] for r in rows]
        out.append("%s %s: %d samples every 0.5 s over %.0f s, status codes %s, median %s ms, p95 %s ms, max %s ms" % (n, k, len(ls), rows[-1]["t"] - rows[0]["t"], sorted({str(r[k][0]) for r in rows}), st.median(ls), sorted(ls)[int(len(ls) * .95)], max(ls)))
put("probe-summary.txt", "\n".join(out) + "\n")
print(open(O + "/f2-counts.txt").read(), open(O + "/captions-compare.txt").read(), open(O + "/probe-summary.txt").read())
