"""Build out/memory.txt from the variant dirs of the clone: one line per run (final sample, last-60-s window, helper, captions per second)."""
import json, re, statistics as st, datetime, sys
V = "/Users/libre/Sources/video_share-torch-out/.r5-stack/data/addons/intelligence/variants/"
runs = [("A   (new code, blip off)", "runA"), ("A2  (new code, blip off)", "runA2"), ("A3  (new code, blip off)", "runA3"), ("Aold (previous code, blip off)", "runAold"),
        ("B   (new code, blip on)", "runB"), ("B2  (new code, blip on)", "runB2"), ("B3  (new code, blip on)", "runB3"),
        ("Bold  (previous code ddae4de, blip on)", "runBold"), ("Bold2 (previous code ddae4de, blip on)", "runBold2"),
        ("A-audio (new code, blip off, 2 videos with sound)", "runAaudio"), ("B-audio (new code, blip on, 2 videos with sound)", "runBaudio")]
def caps(p):
    ts = []
    for l in open(p):
        if "BLIP caption stored" in l:
            m = re.match(r"(\d+-\d+-\d+ \d+:\d+:\d+),(\d+)", l); ts.append(datetime.datetime.strptime(m.group(1), "%Y-%m-%d %H:%M:%S").timestamp() + int(m.group(2)) / 1000)
    return ts
out = []
for label, n in runs:
    d = V + n + "/r5tmp/"
    f = json.load(open(d + "final.json")); rows = [json.loads(l) for l in open(d + "mon.jsonl")]
    end = rows[-1]["rel"]; win = [r for r in rows if r["rel"] >= end - 60]
    hp = {}
    for r in rows:
        for h in r["helpers"]:
            x = hp.setdefault(h["pid"], [r["rel"], r["rel"], 0]); x[1] = r["rel"]; x[2] = max(x[2], h["hwm"] or 0)
    ts = caps(d + "container.log")
    out.append("%s\n  final sample: VmRSS %d  RssAnon %d  RssFile %d  VmHWM %d  libtorch maps %d | last 60 s VmRSS min/mean/max %d/%d/%d | cgroup current %d peak %d MiB\n  helper: %s | captions stored %d%s" % (
        label, f["VmRSS"], f["RssAnon"], f["RssFile"], f["VmHWM"], f["libtorch_maps"], min(r["VmRSS"] for r in win), st.mean(r["VmRSS"] for r in win), max(r["VmRSS"] for r in win),
        f["cgroup"]["memory.current"], f["cgroup"]["memory.peak"],
        "; ".join("pid %s seen %.0f-%.0f s (%.0f s), VmHWM %d MiB" % (p, a, b, b - a + 1, h) for p, (a, b, h) in hp.items()) or "none",
        len(ts), (", first to last %.0f s (%.2f s per caption)" % (ts[-1] - ts[0], (ts[-1] - ts[0]) / (len(ts) - 1))) if len(ts) > 2 else ""))
open("out/memory.txt", "w").write("MiB; one fresh container per run on a COW copy of the same search.db; 31 new files (30 pictures, 1 video without sound) unless the label says otherwise.\n\n" + "\n".join(out) + "\n")
print("\n".join(out))
