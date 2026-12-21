import json, sys
A = json.load(open(sys.argv[1])); B = json.load(open(sys.argv[2]))
tot = dict(requests=len(A), lists=0, set_diff=0, order_diff=0, status_diff=0, rows=0, maxd=0.0, rows_total=0); det = []
for a, b in zip(A, B):
    assert (a["file"], a["drive"]) == (b["file"], b["drive"])
    if a["status"] != b["status"]: tot["status_diff"] += 1; det.append((a["file"], a["drive"], "status", a["status"], b["status"])); continue
    for k in ("images", "scenes", "documents"):
        x, y = a[k], b[k]; tot["lists"] += 1; tot["rows_total"] += len(x)
        key = (lambda t: (t[0], t[1]) if k == "scenes" else t[0])
        ia = [key(t) for t in x]; ib = [key(t) for t in y]
        sa = {key(t): t[-1] for t in x}; sb = {key(t): t[-1] for t in y}
        for q in sa.keys() & sb.keys(): tot["rows"] += 1; tot["maxd"] = max(tot["maxd"], abs(sa[q] - sb[q]))
        if set(ia) != set(ib): tot["set_diff"] += 1; det.append((a["file"], a["drive"], k, "set", len(ia), len(ib), [(q, sa.get(q), sb.get(q)) for q in list(set(ia) ^ set(ib))[:3]]))
        elif ia != ib: tot["order_diff"] += 1; det.append((a["file"], a["drive"], k, "order", [(p, q, sa[p], sb[p], sa[q], sb[q]) for p, q in zip(ia, ib) if p != q][:2]))
print(tot)
for d in det: print(d)
