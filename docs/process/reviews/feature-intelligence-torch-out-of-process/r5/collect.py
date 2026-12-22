"""Copy the evidence out of the clone into r5/out/ (numbers, timings, process lists; no caption text and nothing derived from a picture or video)."""
import gzip, json, os, re, shutil, statistics as st, subprocess, sys
V = "/Users/libre/Sources/video_share-torch-out/.r5-stack/data/addons/intelligence/variants/"
O = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out"); os.makedirs(O + "/mon", exist_ok=True)
def clean(text):
    return "\n".join(l for l in text.splitlines() if "BLIP caption stored" not in l and "CLIP indexed" not in l and "Invalidated" not in l and "RapidOCR" not in l)
# monitors
for n in os.listdir(V):
    for f in ("mon.jsonl", "mon01.jsonl", "probe.jsonl"):
        p = f"{V}{n}/r5tmp/{f}"
        if os.path.exists(p) and n not in ("base",):
            with open(p, "rb") as a, gzip.open(f"{O}/mon/{n}.{f}.gz", "wb") as b: shutil.copyfileobj(a, b)
# per-run text files
for n in ("runA", "runA2", "runA3", "runAold", "runB", "runB2", "runB3", "runBold", "runBold2", "runAaudio", "runBaudio", "runTorch", "runTorchold"):
    d = f"{V}{n}/r5tmp/"
    for f in ("final.json", "summary.txt", "idle_at.txt", "waitidle.txt"):
        if os.path.exists(d + f): shutil.copy(d + f, f"{O}/{n}.{f}")
    if os.path.exists(d + "container.log"):
        lines = [l for l in open(d + "container.log", errors="replace") if re.search(r"BLIP helper|Releasing|Unloading BLIP|switched to ONNX|Loading BLIP|BLIP model|R5-IMPORT", l)]
        open(f"{O}/{n}.helper-and-release-lines.txt", "w").write("".join(lines))
# test logs
for n, f in (("t1", "tests_a.log"), ("t2", "tests_b.log"), ("t3", "tests_c.log"), ("t4", "tests_d.log"), ("t6", "tests_e.log"), ("t6", "tests_f.log")):
    p = f"{V}{n}/r5tmp/{f}"
    if os.path.exists(p): open(f"{O}/{n}.{f}", "w").write(clean(open(p, errors="replace").read()) + "\n")
for n, f in (("t1", "envcheck.json"), ("t6", "helper-lines.txt"), ("t5", "t9.json")):
    p = f"{V}{n}/r5tmp/{f}"
    if os.path.exists(p): shutil.copy(p, f"{O}/{n}.{f}")
# container log excerpts of the tests (helper lines only)
for n in ("t1", "t2", "t3", "t4", "t6"):
    p = f"{V}{n}/r5tmp/container.log"
    if os.path.exists(p):
        open(f"{O}/{n}.helper-lines.txt", "w").write("".join(l for l in open(p, errors="replace") if "BLIP helper" in l or "BLIP captioning" in l))
# probe summaries
lines = []
for n in ("t1", "t2", "t3"):
    p = f"{V}{n}/r5tmp/probe.jsonl"
    rows = [json.loads(l) for l in open(p)]
    cut = next((i for i, r in enumerate(rows) if r["health"][0] != 200 and all(x["health"][0] != 200 for x in rows[i:])), len(rows))
    rows = rows[:cut]  # samples after the container was replaced only show a refused connection
    for k in ("health", "search"):
        ls = [r[k][1] for r in rows]
        lines.append("%s %s: %d samples every 0.5 s over %.0f s, status codes %s, median %s ms, p95 %s ms, max %s ms" % (n, k, len(ls), rows[-1]["t"] - rows[0]["t"], sorted({str(r[k][0]) for r in rows}), st.median(ls), sorted(ls)[int(len(ls) * .95)], max(ls)))
open(O + "/probe-summary.txt", "w").write("\n".join(lines) + "\n")
# caption comparison (counts only)
def cj(n): return json.load(open(f"{V}{n}/r5tmp/captions.json"))
out = []
for new, old in (("runB", "runBold"), ("runB2", "runBold2"), ("runB3", "runBold")):
    if not (os.path.exists(f"{V}{new}/r5tmp/captions.json") and os.path.exists(f"{V}{old}/r5tmp/captions.json")): continue
    a, b = cj(new)["captions"], cj(old)["captions"]
    same = [k for k in a if k in b and a[k]["sha1"] == b[k]["sha1"]]
    out.append("%s (helper) against %s (previous code): captions %d / %d, identical text (sha1) for the same file id %d, different %d, only in one %d" % (new, old, len(a), len(b), len(same), len([k for k in a if k in b]) - len(same), len(set(a) ^ set(b))))
open(O + "/captions-compare.txt", "w").write("\n".join(out) + "\n")
print("\n".join(out))
