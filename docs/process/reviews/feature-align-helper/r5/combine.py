#!/usr/bin/env python3
"""Additional information only: line 1 and line 2 over all 12 runs (first run in out/, second run in out2/), mean and range per arm.
Same window definitions as analyze.py. usage: combine.py > out2/combined.txt"""
import gzip, json, os
R5 = os.path.dirname(os.path.abspath(__file__)); MiB = 1024.0
def run_fig(d, run):
    ev = {}
    for l in open(f"{R5}/{d}/{run}/events.jsonl"):
        r = json.loads(l); ev.setdefault(r["ev"], []).append(r)
    mon = [json.loads(l) for l in gzip.open(f"{R5}/{d}/{run}/mon.jsonl.gz", "rt") if l.strip()]
    def w(key, f):
        s = ev[key][0]["t"]; x = [r for r in mon if s - 60 <= r["t"] <= s]
        return sum(f(r) for r in x) / len(x)
    return w("settle1_end", lambda r: r["RssAnon"] / MiB), w("settle2_end", lambda r: (r["RssAnon"] + r["RssFile"]) / MiB)
rows = []
for d, tag in (("out", "first run (B = 43f2d0f)"), ("out2", "second run (B' = 973db06)")):
    for arm in "AB":
        for i in "123":
            a, b = run_fig(d, f"{arm}{i}"); rows.append((d, tag, arm, f"{arm}{i}", a, b))
P = print
P("run                              line 1 (RssAnon, window 1)   line 2 (RssAnon+RssFile, window 2)   MiB")
for d, tag, arm, name, a, b in rows: P(f"{d:5s} {name}  {tag:28s} {a:8.1f} {b:10.1f}")
def stat(xs): return f"mean {sum(xs)/len(xs):.1f}  min {min(xs):.1f}  max {max(xs):.1f}  n {len(xs)}"
for k, idx in (("line 1", 4), ("line 2", 5)):
    A = [r[idx] for r in rows if r[2] == "A"]; B = [r[idx] for r in rows if r[2] == "B"]
    P(f"{k}: arm A {stat(A)}"); P(f"{k}: arm B (both B and B') {stat(B)}  A minus B {sum(A)/len(A)-sum(B)/len(B):.1f}  max(B) {max(B):.1f} vs min(A) {min(A):.1f}")
