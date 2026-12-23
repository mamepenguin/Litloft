#!/usr/bin/env python3
"""Pass line 6 from out/<run>/cap_*.json and out/<run>/a_inproc.json. usage: compare.py > out/compare.txt"""
import json, os, sys
R5 = os.path.dirname(os.path.abspath(__file__)); OUT = R5 + "/" + os.environ.get("R5_SUB", "out")
RUNS = [r for r in ("A1", "B1", "A2", "B2", "A3", "B3") if os.path.exists(f"{OUT}/{r}/cap_final.json")]
P = print
def load(run, name): return json.load(open(f"{OUT}/{run}/{name}"))
def keyc(c): return (c["index"], c["start"], c["end"], c["text"], c["language"])
def keyw(w): return (w["text"], w["language"], w["start"], w["end"])
def eq_state(a, b, label):
    bad = []
    for fn in a:
        ca, cb = [keyc(c) for c in a[fn]["chunks"]], [keyc(c) for c in b[fn]["chunks"]]
        wa, wb = [keyw(w) for w in a[fn]["words"]], [keyw(w) for w in b[fn]["words"]]
        if ca != cb: bad.append((fn, "chunks", len(ca), len(cb)))
        if wa != wb:
            md = max([max(abs(x[2] - y[2]), abs(x[3] - y[3])) for x, y in zip(wa, wb) if x[:2] == y[:2]] or [0])
            bad.append((fn, "words", len(wa), len(wb), "text-or-count differs" if [x[:2] for x in wa] != [y[:2] for y in wb] else "times differ, max %.6f s" % md))
    P(f"  {label}: " + ("equal (chunks and word rows, text and times exactly)" if not bad else "DIFFERENT " + str(bad)))
    return not bad
P("== transcription (before refine): every run against A1")
base = load(RUNS[0], "cap_transcript.json")
for r in RUNS[1:]: eq_state(base, load(r, "cap_transcript.json"), f"{r} vs {RUNS[0]}")
for fn, v in base.items(): P(f"  {fn}: {len(v['chunks'])} chunks, {len(v['words'])} word rows, language {sorted({c['language'] for c in v['chunks']})}, word language {sorted({w['language'] for w in v['words']})}")
P("\n== refine path (after the two refine jobs): B_i against A_i, and every run against A1")
for i in "123":
    if f"A{i}" in RUNS and f"B{i}" in RUNS: eq_state(load(f"A{i}", "cap_refine.json"), load(f"B{i}", "cap_refine.json"), f"B{i} vs A{i}")
for r in RUNS[1:]: eq_state(load(RUNS[0], "cap_refine.json"), load(r, "cap_refine.json"), f"{r} vs {RUNS[0]}")
ref = load(RUNS[0], "cap_refine.json")
for fn, v in ref.items(): P(f"  {fn}: {len(v['chunks'])} chunks after refine ({sum(c['refined'] for c in v['chunks'])} refined), {len(v['words'])} word rows")
P("\n== follow-up path: B's stored word rows of each corrected utterance against arm A's in-process align_segment on the whole-file waveform")
for i in "123":
    a, b = f"A{i}", f"B{i}"
    if a not in RUNS or b not in RUNS or not os.path.exists(f"{OUT}/{a}/a_inproc.json"): continue
    ain = load(a, "a_inproc.json"); fa, fb = load(a, "cap_final.json"), load(b, "cap_final.json")
    P(f" pair {a}/{b}")
    tot = 0; ok = 0
    for fn, items in ain.items():
        for it in items:
            idx = it["index"]
            cb = next(c for c in fb[fn]["chunks"] if c["index"] == idx); ca = next(c for c in fa[fn]["chunks"] if c["index"] == idx)
            rows_b = [w for w in fb[fn]["words"] if w["start"] >= cb["start"] and w["end"] <= cb["end"]]
            rows_a = [w for w in fa[fn]["words"] if w["start"] >= ca["start"] and w["end"] <= ca["end"]]
            units = it["units"] or []
            same_text = ca["text"] == cb["text"] and keyc(ca)[1:] == keyc(cb)[1:]
            texts_eq = [w["text"] for w in rows_b] == [u["text"] for u in units]
            dmax = max([max(abs(w["start"] - u["timestamp_start"]), abs(w["end"] - u["timestamp_end"])) for w, u in zip(rows_b, units)] or [0]) if len(rows_b) == len(units) else None
            good = same_text and texts_eq and dmax is not None and dmax <= 0.1 and len(rows_b) > 0
            tot += 1; ok += good
            P(f"   {fn} #{idx} [{cb['language']}]: same corrected text/span in both arms {same_text}; B rows {len(rows_b)} A in-process units {len(units)} A stored rows after its follow-up {len(rows_a)}; texts equal {texts_eq}; max |dt| {None if dmax is None else round(dmax*1000,1)} ms -> {'OK' if good else 'FAIL'}")
    P(f"   {ok}/{tot} corrected utterances satisfy the line (rows present, texts equal, each start and end within 100 ms)")
P("\n== end state of the corrections (cap_final)")
for r in RUNS:
    f = load(r, "cap_final.json")
    pend = sum(1 for v in f.values() for c in v["chunks"] if c["words_pending"]); corr = sum(1 for v in f.values() for c in v["chunks"] if c["corrected"])
    with_words = 0
    for v in f.values():
        for c in v["chunks"]:
            if c["corrected"] and any(w["start"] >= c["start"] and w["end"] <= c["end"] for w in v["words"]): with_words += 1
    P(f"  {r}: corrected {corr}, with word rows {with_words}, still pending {pend}, follow-up items left {sum(len(v['followups']) for v in f.values())}, attempts counters {[c['words_pending_attempts'] for v in f.values() for c in v['chunks'] if c['corrected']]}")
