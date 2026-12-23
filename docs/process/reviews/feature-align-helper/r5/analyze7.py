#!/usr/bin/env python3
"""Pass line 7 from out/<run>/ of the nohelper variant. usage: analyze7.py RUN > out/line7.txt"""
import json, os, sys, re
R5 = os.path.dirname(os.path.abspath(__file__)); run = sys.argv[1]; D = f"{R5}/out/{run}"
ev = {}
for l in open(f"{D}/events.jsonl"):
    r = json.loads(l); ev.setdefault(r["ev"], []).append(r)
P = print
P("refine requests:", [(e["file"], e["status"]) for e in ev["refine_response"]], "refine jobs ended after", [(e["file"], e["seconds"]) for e in ev["refine_end"]])
sc = ev["stub_counts"][0]; P("LLM stub chat requests before / after the two refine requests:", sc["before"], sc["after"])
kl = open(f"{D}/key_lines.txt").read().splitlines()
for l in kl:
    if "refine.failed" in l or "refine.started" in l: P("  log:", l[:330])
fails = [l for l in kl if "alignment helper failed to start" in l]; P("helper start failures in the log:", len(fails)); [P("  log:", l[:260]) for l in fails[:6]]
P("corrections:", [(e["file"], e["index"], e["status"]) for e in ev["corr_put"]])
rows = [json.loads(l) for l in open(f"{D}/state.jsonl")]
P("samples of state:", len(rows), "over %.0f s" % (rows[-1]["t"] - rows[0]["t"]))
last_att = {}
for r in rows:
    for x in r["rows"]:
        k = (x["file"], x["index"]); a = x["item"][0] if x["item"] else None
        if last_att.get(k, (None,))[0] != a: last_att[k] = (a, round(r["t"] - rows[0]["t"]))
        pass
first = {}
for r in rows:
    for x in r["rows"]:
        k = (x["file"], x["index"]); a = x["item"][0] if x["item"] else None
        first.setdefault(k, {})
        if a not in first[k]: first[k][a] = round(r["t"] - ev["corr_start"][0]["t"])
P("item attempts first seen at (s after the corrections were sent):")
for k, v in first.items(): P("  ", k, v)
P("last state:")
for x in rows[-1]["rows"]: P("  ", x)
cf = json.load(open(f"{D}/cap_final.json"))
for fn, v in cf.items():
    for c in v["chunks"]:
        if c["corrected"]:
            n = sum(1 for w in v["words"] if w["start"] >= c["start"] and w["end"] <= c["end"])
            P(f"  cap_final {fn} #{c['index']}: corrected, words_pending {c['words_pending']}, words_pending_attempts {c['words_pending_attempts']}, word rows in its span {n}, follow-up items of the file {v['followups']}")
P("refine request on a file with a pending item:", [(e["file"], e["status"], e["body"]) for e in ev["refine_with_pending_item"]])
