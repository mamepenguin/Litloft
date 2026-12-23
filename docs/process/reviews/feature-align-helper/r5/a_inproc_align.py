"""Container-side, arm A only (a fresh interpreter, not PID 1): the units arm A's in-process aligner gives for every corrected utterance,
on the whole-file waveform. usage (cwd /app): a_inproc_align.py cap_final.json OUT.json"""
import json, sys
sys.path.insert(0, "/app")
from app.workers import aligner
cap = json.load(open(sys.argv[1])); out = {}
for fn, d in cap.items():
    path = "/drives/r5synth/" + fn; wf = None; res = []
    for c in d["chunks"]:
        if not c["corrected"]: continue
        if wf is None: wf = aligner.load_waveform(path)
        units = aligner.align_segment(wf, c["start"], c["end"], c["text"], c["language"]) if wf is not None else None
        res.append({"index": c["index"], "language": c["language"], "start": c["start"], "end": c["end"], "text": c["text"], "units": units})
    out[fn] = res
    wf = None
json.dump(out, open(sys.argv[2], "w"), ensure_ascii=False)
print({k: [(r["index"], None if r["units"] is None else len(r["units"])) for r in v] for k, v in out.items()})
