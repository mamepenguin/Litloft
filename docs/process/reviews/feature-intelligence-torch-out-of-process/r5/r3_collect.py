"""Copy the round-3 evidence out of the clone into r5/out3/ (counts, timings, filtered log lines; no caption text,
no hash of caption text, nothing derived from a picture). The state files stay in the clone; only counts are written."""
import gzip, json, os, re, shutil, statistics as st, subprocess, sys
V = "/Users/libre/Sources/video_share-torch-out/.r5-stack/data/addons/intelligence/variants/"
R5 = os.path.dirname(os.path.abspath(__file__)); O = R5 + "/out3"; os.makedirs(O + "/mon", exist_ok=True)
flt = lambda text: subprocess.run([sys.executable, R5 + "/r2_filter.py"], input=text, capture_output=True, text=True).stdout
rd = lambda p: open(p, errors="replace").read() if os.path.exists(p) else ""
put = lambda name, text: open(f"{O}/{name}", "w").write(text)
def after(text, pat):
    m = re.search(pat, text, re.M); return text[m.start():] if m else text
# G1
put("g1.f6.log", flt("\n".join(l for l in rd(V + "g1/r5tmp/f6.log").splitlines() if "stderr:" not in l)))
put("g1.failed-start-lines.txt", flt(rd(V + "g1/r5tmp/failed-start-lines.txt")))
put("g1.helper-lines-all.txt", flt(rd(V + "g1/r5tmp/helper-lines-all.txt")))
with open(V + "g1/r5tmp/mon.jsonl", "rb") as a, gzip.open(O + "/mon/g1.mon.jsonl.gz", "wb") as b: shutil.copyfileobj(a, b)
rows = [json.loads(l) for l in open(V + "g1/r5tmp/probe.jsonl")]
cut = next((i for i, r in enumerate(rows) if r["health"][0] != 200 and all(x["health"][0] != 200 for x in rows[i:])), len(rows)); rows = rows[:cut]
out = []
for k in ("health", "search"):
    ls = [r[k][1] for r in rows]
    out.append("g1 %s: %d samples every 0.5 s over %.0f s, status codes %s, median %s ms, p95 %s ms, max %s ms" % (k, len(ls), rows[-1]["t"] - rows[0]["t"], sorted({str(r[k][0]) for r in rows}), st.median(ls), sorted(ls)[int(len(ls) * .95)], max(ls)))
put("probe-summary.txt", "\n".join(out) + "\n")
# G2
lines = []
for n in ("g2a", "g2b", "g2c"):
    put(f"{n}.f2.log", flt("\n".join(l for l in rd(V + f"{n}/r5tmp/f2.log").splitlines() if "stderr:" not in l)))
    put(f"{n}.shutdown-container-stop.log", after(flt(rd(V + f"{n}/r5tmp/container-stop.log")), r"Shutting down"))
    b = json.load(open(V + f"{n}/r5tmp/state_before.json")); a = json.load(open(V + f"{n}/r5tmp/state_after.json"))
    Q = [k for k, v in b.items() if not v["caption_sha1"]]
    lost = [k for k in Q if a[k]["clip"] and not a[k]["caption_sha1"]]
    kept = [k for k in b if b[k]["caption_sha1"] and a[k]["caption_sha1"] == b[k]["caption_sha1"]]
    lines.append("%s: %d new pictures; at the stop request %d had a caption, %d had none (still queued or in flight; %d of those already clip-indexed = in flight); after the restart and settling: %d of the %d without caption are indexed with no caption (lost), captions stored before the stop unchanged %d of %d; all %d clip-indexed"
                 % (n, len(b), len(b) - len(Q), len(Q), sum(1 for k in Q if b[k]["clip"]), len(lost), len(Q), len(kept), len(b) - len(Q), sum(1 for v in a.values() if v["clip"])))
put("g2-counts.txt", "\n".join(lines) + "\n")
print(open(O + "/g2-counts.txt").read(), open(O + "/probe-summary.txt").read())
