"""usage: t8sum.py mon.jsonl  - server RSS and container cgroup memory before the first caption (helper start or BLIP load) and during captions."""
import json, sys
rows = [json.loads(l) for l in open(sys.argv[1])]
first_h = next((r for r in rows if r["helpers"]), None)
print("samples", len(rows), "span", rows[-1]["rel"])
if first_h:
    t = first_h["rel"]; pre = [r for r in rows if t - 8 <= r["rel"] < t]
    print("helper first seen at %.0f s" % t)
    print("before first caption (8 s window): PID1 VmRSS %s MiB, cg_current %s MiB, libtorch %s" % (pre[-1]["VmRSS"], pre[-1]["cg_current"], pre[-1]["libtorch"]))
    dur = [r for r in rows if r["helpers"]]
    print("while a helper exists (%d samples): PID1 VmRSS max %s, helper RSS max %s, cg_current max %s, cg_peak %s, max simultaneous helpers %d" % (len(dur), max(r["VmRSS"] for r in dur), max(h["rss"] for r in dur for h in r["helpers"]), max(r["cg_current"] for r in dur), dur[-1]["cg_peak"], max(len(r["helpers"]) for r in rows)))
else:
    print("no helper in this run (in-process BLIP)")
    # in-process: first big rise after the first BLIP load: report max
    print("PID1 VmRSS max", max(r["VmRSS"] for r in rows), "cg_current max", max(r["cg_current"] for r in rows), "cg_peak", rows[-1]["cg_peak"])
    pre = [r for r in rows if 25 <= r["rel"] <= 40]
    print("PID1 VmRSS at 25-40 s (before captions): %s..%s cg_current %s..%s" % (min(r["VmRSS"] for r in pre), max(r["VmRSS"] for r in pre), min(r["cg_current"] for r in pre), max(r["cg_current"] for r in pre)))
