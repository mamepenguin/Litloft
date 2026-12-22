#!/usr/bin/env python3
"""usage: analyze.py NAME...   per-run drops (RssAnon, MiB) around each Releasing line and probe latency in the windows [T-3 s, T+5 s]."""
import json, os, re, sys
R5 = os.path.dirname(os.path.abspath(__file__))
def load(name):
    d = "%s/out/%s" % (R5, name)
    mon = [json.loads(l) for l in open(d + "/mon.jsonl") if l.strip()]
    probe = []
    for l in open(d + "/probe.tsv"):
        p = l.rstrip("\n").split("\t")
        if len(p) == 3: probe.append((float(p[0]), float(p[1]), p[2]))
    meta = json.load(open(d + "/meta.json"))
    return mon, probe, meta
def drop(mon, T):
    pre = [s for s in mon if s["t"] <= T - 3 and s["RssAnon"] is not None]
    post = [s for s in mon if s["t"] >= T + 5 and s["RssAnon"] is not None]
    a, b = pre[-1], post[0]
    return {"pre_t": round(a["t"] - T, 1), "pre_MiB": round(a["RssAnon"] / 1024, 1), "post_t": round(b["t"] - T, 1), "post_MiB": round(b["RssAnon"] / 1024, 1),
            "drop_MiB": round((a["RssAnon"] - b["RssAnon"]) / 1024, 1)}
def drop_median(mon, T, span=30):
    """Supplementary, not the spec's figure: median RssAnon over the 30 s ending 3 s before T minus the median over the 30 s starting 5 s after T."""
    import statistics
    pre = [s["RssAnon"] for s in mon if T - 3 - span <= s["t"] <= T - 3 and s["RssAnon"] is not None]
    post = [s["RssAnon"] for s in mon if T + 5 <= s["t"] <= T + 5 + span and s["RssAnon"] is not None]
    return {"med_pre_MiB": round(statistics.median(pre) / 1024, 1), "med_post_MiB": round(statistics.median(post) / 1024, 1),
            "med_drop_MiB": round((statistics.median(pre) - statistics.median(post)) / 1024, 1), "n_pre": len(pre), "n_post": len(post)}
def lat(probe, T):
    w = [p for p in probe if T - 3 <= p[0] <= T + 5]
    ms = sorted(p[1] for p in w)
    bad = [p for p in w if p[2] != "200"]
    return {"n": len(w), "max_ms": round(ms[-1], 1) if ms else None, "p50_ms": round(ms[len(ms) // 2], 1) if ms else None, "non200": len(bad)}
if __name__ == "__main__":
    res = {}
    for name in sys.argv[1:]:
        mon, probe, meta = load(name)
        o, c = meta["ocr_release_epoch"], meta["clip_release_epoch"]
        gaps = max(b["t"] - a["t"] for a, b in zip(mon, mon[1:]))
        pg = max(b[0] - a[0] for a, b in zip(probe, probe[1:]))
        res[name] = {"arm": meta["arm"], "samples": len(mon), "max_sample_gap_s": round(gaps, 2), "probes": len(probe), "max_probe_gap_s": round(pg, 2),
                     "probe_first_to_last_s": round(probe[-1][0] - probe[0][0]), "ocr": {"T": o, **drop(mon, o), **{"lat_" + k: v for k, v in lat(probe, o).items()}},
                     "clip": {"T": c, **drop(mon, c), **{"lat_" + k: v for k, v in lat(probe, c).items()}}, "ticks_apart_s": round(c - o, 1)}
        print(json.dumps({name: res[name]}))
