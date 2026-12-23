#!/usr/bin/env python3
"""Figures of the six runs (A1 B1 A2 B2 A3 B3) from out/<run>/. usage: analyze.py > out/summary.txt
Definitions (fixed before the data was read):
  idle window 1  = the 60 s before settle1_end (settle1_end = queue idle + 270 s); mean of RssAnon of PID 1; last sample and 30 s median as supplements.
  idle window 2  = the 60 s before settle2_end (settle2_end = last follow-up item done + 300 s); mean of RssAnon+RssFile.
  refine window  = first refine request .. last refine end; peak = max of RssAnon+RssFile over the 1 s samples.
  alignment period = first refine request .. corr_end (helper start, both refine jobs, the backlog of corrections)."""
import gzip, json, os, statistics as st, sys, re, calendar, time
R5 = os.path.dirname(os.path.abspath(__file__)); OUT = R5 + "/" + os.environ.get("R5_SUB", "out")
RUNS = ["A1", "B1", "A2", "B2", "A3", "B3"]
MiB = 1024.0
def ev(run):
    d = {}
    for l in open(f"{OUT}/{run}/events.jsonl"):
        r = json.loads(l); d.setdefault(r["ev"], []).append(r)
    return d
def mon(run):
    with gzip.open(f"{OUT}/{run}/mon.jsonl.gz", "rt") as f: return [json.loads(l) for l in f if l.strip()]
def probe(run):
    rows = []
    with gzip.open(f"{OUT}/{run}/probe.tsv.gz", "rt") as f:
        for l in f:
            p = l.rstrip("\n").split("\t")
            if len(p) == 3: rows.append((float(p[0]), float(p[1]), p[2]))
    return rows
def win(rows, a, b, key=lambda r: r["t"]): return [r for r in rows if a <= key(r) <= b]
def anon(r): return r["RssAnon"] / MiB
def anon_file(r): return (r["RssAnon"] + r["RssFile"]) / MiB
def mean(x): return sum(x) / len(x)
P = lambda *a: print(*a)
data = {}
for run in RUNS:
    if not os.path.exists(f"{OUT}/{run}/events.jsonl"): continue
    data[run] = dict(ev=ev(run), mon=mon(run), probe=probe(run))
def t(run, name, i=0): return data[run]["ev"][name][i]["t"]

P("== line 1: Whisper import (PID 1 RssAnon after transcription and the idle unloads), MiB")
l1 = {}
for run, d in data.items():
    s1 = t(run, "settle1_end"); w = win(d["mon"], s1 - 60, s1); last = min(d["mon"], key=lambda r: abs(r["t"] - s1))
    w30 = win(d["mon"], s1 - 30, s1)
    l1[run] = dict(mean60=mean([anon(r) for r in w]), last=anon(last), med30=st.median([anon(r) for r in w30]), libtorch_max_run=max(r["libtorch"] for r in d["mon"]), libtorch_window=max(r["libtorch"] for r in w), n=len(w))
    P(run, {k: (round(v, 1) if isinstance(v, float) else v) for k, v in l1[run].items()})
def grp(dct, arm, k): return [v[k] for r, v in dct.items() if r.startswith(arm)]
for k in ("mean60", "last", "med30"):
    A, B = grp(l1, "A", k), grp(l1, "B", k)
    if A and B: P(f"  {k}: mean A {mean(A):.1f}  mean B {mean(B):.1f}  A-B {mean(A)-mean(B):.1f}  max(B) {max(B):.1f} < min(A) {min(A):.1f}: {max(B) < min(A)}")
P("  libtorch mappings in PID 1 over the whole run: " + ", ".join(f"{r}={v['libtorch_max_run']}" for r, v in l1.items()))

P("\n== line 2: settled RssAnon+RssFile of PID 1 after refine, corrections and the helper's exit, MiB")
l2 = {}
for run, d in data.items():
    if "settle2_end" not in d["ev"]: continue
    s2 = t(run, "settle2_end"); w = win(d["mon"], s2 - 60, s2); last = min(d["mon"], key=lambda r: abs(r["t"] - s2))
    l2[run] = dict(mean60=mean([anon_file(r) for r in w]), last=anon_file(last), anon60=mean([anon(r) for r in w]), helper_in_window=max(len(r["helpers"]) for r in w), libtorch_run=max(r["libtorch"] for r in d["mon"]))
    P(run, {k: (round(v, 1) if isinstance(v, float) else v) for k, v in l2[run].items()})
for k in ("mean60", "last"):
    A, B = grp(l2, "A", k), grp(l2, "B", k)
    if A and B: P(f"  {k}: mean A {mean(A):.1f}  mean B {mean(B):.1f}  A-B {mean(A)-mean(B):.1f}  max(B) {max(B):.1f} < min(A) {min(A):.1f}: {max(B) < min(A)}")

P("\n== line 3: peak RssAnon+RssFile of PID 1 while the two refine jobs align, MiB (supplement: the whole alignment period, and VmHWM)")
l3 = {}
for run, d in data.items():
    if "refine_end" not in d["ev"]: continue
    a = t(run, "refine_request", 0); b = d["ev"]["refine_end"][-1]["t"]
    w = win(d["mon"], a, b + 1)
    pk = max(w, key=anon_file); ce = t(run, "corr_end"); w2 = win(d["mon"], a, ce)
    hs = [h for r in w2 for h in r["helpers"]]
    l3[run] = dict(peak_refine=anon_file(pk), peak_period=max(anon_file(r) for r in w2), at_s=round(pk["t"] - a, 1), refine_s=round(b - a, 1),
                   helper_peak_rss=max([h["rss"] / MiB for h in hs] or [0]), helper_hwm=max([h["hwm"] / MiB for h in hs] or [0]),
                   sum_peak=max(anon_file(r) + sum(h["rss"] / MiB for h in r["helpers"]) for r in w2), vmhwm_end=max(r["VmHWM"] for r in w2) / MiB)
    P(run, {k: round(v, 1) for k, v in l3[run].items()})
for k in ("peak_refine", "peak_period"):
    A, B = grp(l3, "A", k), grp(l3, "B", k)
    if A and B: P(f"  {k}: mean A {mean(A):.1f}  mean B {mean(B):.1f}  A-B {mean(A)-mean(B):.1f}  max(B) {max(B):.1f} vs min(A) {min(A):.1f}")

P("\n== line 4: /health and the write lock")
l4 = {}
for run, d in data.items():
    if "corr_end" not in d["ev"]: continue
    a = t(run, "refine_request", 0); ce = t(run, "corr_end"); h0 = t(run, "healthy")
    pr = [p for p in d["probe"] if p[0] >= h0]; per = [p for p in pr if a <= p[0] <= ce + 1]
    bad = [p for p in pr if p[2] != "200"]
    lk = [json.loads(l) for l in open(f"{OUT}/{run}/lockholds.jsonl")] if os.path.exists(f"{OUT}/{run}/lockholds.jsonl") else []
    al = [x for x in lk if x["align_calls"] > 0]
    kl = open(f"{OUT}/{run}/key_lines.txt").read() if os.path.exists(f"{OUT}/{run}/key_lines.txt") else ""
    l4[run] = dict(worst_period=max(p[1] for p in per), med_period=st.median([p[1] for p in per]), n_period=len(per), worst_run_after_healthy=max(p[1] for p in pr), n_run=len(pr), non200=len(bad),
                   max_hold_aligning=max([x["hold"] for x in al] or [0]), n_aligning_holds=len(al), max_hold_any=max([x["hold"] for x in lk] or [0]), max_wait=max([x["wait"] for x in lk] or [0]),
                   write_lock_timeout_lines=kl.count("WriteLockTimeout"))
    P(run, {k: (round(v, 3) if isinstance(v, float) else v) for k, v in l4[run].items()})
for k in ("worst_period", "worst_run_after_healthy", "max_hold_aligning"):
    A, B = grp(l4, "A", k), grp(l4, "B", k)
    if A and B: P(f"  {k}: A {[round(x,3) for x in A]} B {[round(x,3) for x in B]}  mean A {mean(A):.3f} mean B {mean(B):.3f}  B-A {mean(B)-mean(A):.3f}  worst-of-three B-A {max(B)-max(A):.3f}")

P("\n== line 5: the helper's process (arm B)")
for run, d in data.items():
    if not run.startswith("B") or "corr_end" not in d["ev"]: continue
    ce = t(run, "corr_end"); rq = t(run, "corr_request_start"); a = t(run, "refine_request", 0)
    pids = []
    for r in d["mon"]:
        for h in r["helpers"]:
            if h["pid"] not in pids: pids.append(h["pid"])
    maxsim = max(len(r["helpers"]) for r in d["mon"])
    last_seen = max([r["t"] for r in d["mon"] if r["helpers"]] or [0])
    during = {h["pid"] for r in win(d["mon"], rq, ce) for h in r["helpers"]}
    P(run, dict(distinct_helper_pids=pids, max_simultaneous=maxsim, pids_during_backlog=sorted(during), backlog_items=d["ev"]["corr_requests_done"][0]["n"], backlog_s=d["ev"]["corr_end"][0]["seconds"],
                helper_last_seen_after_corr_end_s=round(last_seen - ce, 1), zombies_max=max(r["zombies"] for r in d["mon"])))
    kl = open(f"{OUT}/{run}/key_lines.txt").read()
    P("   helper log lines:", [l[:140] for l in kl.splitlines() if "alignment helper" in l and "stderr" not in l])
