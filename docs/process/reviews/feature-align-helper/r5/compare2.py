#!/usr/bin/env python3
"""Pass line 6, transcription and refine path, region-aware. usage: R5_SUB=out2 compare2.py > out2/compare_regions.txt
The transcription of the last chunk of a file is not repeatable between two runs of the same arm on this media (faster-whisper's
temperature fallback samples at random when the tail decodes badly). For every pair of runs, the file's transcript is compared exactly
before the first differing chunk (T = start of the first chunk whose text, span or word rows differ); the refine output (cap_refine)
is compared exactly for chunks and word rows that end at or before T. Chunks and words after T are reported as not comparable."""
import json, os, itertools
R5 = os.path.dirname(os.path.abspath(__file__)); OUT = R5 + "/" + os.environ.get("R5_SUB", "out")
RUNS = [r for r in ("A1", "B1", "A2", "B2", "A3", "B3") if os.path.exists(f"{OUT}/{r}/cap_refine.json")]
def load(run, name): return json.load(open(f"{OUT}/{run}/{name}"))
def ck(c): return (c["start"], c["end"], c["text"], c["language"])
def wk(w): return (w["text"], w["language"], w["start"], w["end"])
def first_diff_start(a, b):
    ws = lambda v, c: [wk(w) for w in v["words"] if w["start"] >= c["start"] - 1e-9 and w["end"] <= c["end"] + 1e-9]
    ca, cb = a["chunks"], b["chunks"]
    for i in range(max(len(ca), len(cb))):
        if i >= len(ca) or i >= len(cb): return (ca[i] if i < len(ca) else cb[i])["start"]
        if ck(ca[i]) != ck(cb[i]) or ws(a, ca[i]) != ws(b, cb[i]): return min(ca[i]["start"], cb[i]["start"])
    return float("inf")
def upto(v, T): return ([ck(c) for c in v["chunks"] if c["end"] <= T + 1e-9], [wk(w) for w in v["words"] if w["end"] <= T + 1e-9])
print(f"{'pair':8s} {'file':9s} {'T (first differing transcript chunk starts at, s)':50s} {'transcript before T':20s} refine output before T")
for x, y in itertools.combinations(RUNS, 2):
    ta, tb = load(x, "cap_transcript.json"), load(y, "cap_transcript.json"); ra, rb = load(x, "cap_refine.json"), load(y, "cap_refine.json")
    for fn in ta:
        T = first_diff_start(ta[fn], tb[fn])
        same_t = upto(ta[fn], T) == upto(tb[fn], T)
        if fn in ra:
            a, b = upto(ra[fn], T), upto(rb[fn], T)
            rr = "equal" if a == b else "DIFFERENT"; rr += f" ({len(a[0])} chunks, {len(a[1])} words compared)"
        else: rr = "(file not refined)"
        print(f"{x+'/'+y:8s} {fn:9s} {('none: equal over the whole file' if T == float('inf') else '%.3f' % T):50s} {'equal' if same_t else 'DIFFERENT':20s} {rr}")
