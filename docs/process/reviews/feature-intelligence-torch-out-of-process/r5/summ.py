"""Summarize a mon.jsonl: PID 1 RSS series highlights, helper lifetimes/peaks, zombies, cgroup peak.
usage: summ.py mon.jsonl [t_from_rel t_to_rel]"""
import json, sys
rows = [json.loads(l) for l in open(sys.argv[1])]
lo = float(sys.argv[2]) if len(sys.argv) > 2 else 0; hi = float(sys.argv[3]) if len(sys.argv) > 3 else 1e9
rows = [r for r in rows if lo <= r["rel"] <= hi]
last = rows[-1]
print("samples", len(rows), "span_s", rows[-1]["rel"] - rows[0]["rel"])
print("PID1 last: VmRSS %s RssAnon %s RssFile %s VmHWM %s libtorch %s" % (last["VmRSS"], last["RssAnon"], last["RssFile"], last["VmHWM"], last["libtorch"]))
print("PID1 max VmRSS in span", max(r["VmRSS"] for r in rows), "any libtorch", any(r["libtorch"] for r in rows))
print("cgroup current last", last["cg_current"], "peak last", last["cg_peak"], "max current", max(r["cg_current"] or 0 for r in rows))
hp = {}
for r in rows:
    for h in r["helpers"]:
        d = hp.setdefault(h["pid"], {"first": r["rel"], "last": r["rel"], "hwm": 0, "rss": 0, "pgid": h["pgid"], "ppid": h["ppid"]})
        d["last"] = r["rel"]; d["hwm"] = max(d["hwm"], h["hwm"] or 0); d["rss"] = max(d["rss"], h["rss"] or 0)
for pid, d in hp.items(): print("helper pid %s: seen %.0f..%.0f s (%.0f s), max VmRSS %s MiB, VmHWM %s MiB, pgid %s ppid %s" % (pid, d["first"], d["last"], d["last"] - d["first"] + 1, d["rss"], d["hwm"], d["pgid"], d["ppid"]))
print("max simultaneous helpers", max(len(r["helpers"]) for r in rows))
z = {(x["pid"], x["comm"]) for r in rows for x in r["zombies"]}
print("zombies seen", sorted(z))
