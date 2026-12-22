#!/usr/bin/env python3
"""usage: summary.py A1 A2 A3 B1 B2 B3 -> per-run figures and the verdict per line (spec item 10)."""
import json, statistics as st, sys
from analyze import load, drop, lat, drop_median
names = sys.argv[1:]
runs = {}
for n in names:
    mon, probe, meta = load(n)
    o, c = meta["ocr_release_epoch"], meta["clip_release_epoch"]
    runs[n] = {"arm": meta["arm"], "ocr": {**drop(mon, o), **lat(probe, o), **drop_median(mon, o)}, "clip": {**drop(mon, c), **lat(probe, c), **drop_median(mon, c)}, "apart": c - o}
for part, line in (("ocr", 100), ("clip", 60)):
    A = [runs[n][part]["drop_MiB"] for n in names if runs[n]["arm"] == "A"]
    B = [runs[n][part]["drop_MiB"] for n in names if runs[n]["arm"] == "B"]
    la = max(runs[n][part]["max_ms"] if "max_ms" in runs[n][part] else 0 for n in names if runs[n]["arm"] == "A")
    lb = max(runs[n][part]["max_ms"] if "max_ms" in runs[n][part] else 0 for n in names if runs[n]["arm"] == "B")
    diff = st.mean(B) - st.mean(A)
    ok = diff >= line and min(B) > max(A)
    print(part, "drops A", A, "mean %.1f" % st.mean(A), "| B", B, "mean %.1f" % st.mean(B), "| B-A %.1f (line %d)" % (diff, line),
          "| min(B) %.1f %s max(A) %.1f" % (min(B), ">" if min(B) > max(A) else "<=", max(A)), "=>", "PASS" if ok else "SHORTFALL",
          "| worst latency A %.1f ms, B %.1f ms, B-A %.1f ms (limit 250) => %s" % (la, lb, lb - la, "ok" if lb - la <= 250 else "FAIL"))
for part in ("ocr", "clip"):
    A = [runs[n][part]["med_drop_MiB"] for n in names if runs[n]["arm"] == "A"]
    B = [runs[n][part]["med_drop_MiB"] for n in names if runs[n]["arm"] == "B"]
    print("SUPPLEMENTARY (30 s medians, not the spec figure)", part, "A", A, "mean %.1f" % st.mean(A), "| B", B, "mean %.1f" % st.mean(B), "| B-A %.1f" % (st.mean(B) - st.mean(A)))
print(json.dumps(runs, indent=1))
