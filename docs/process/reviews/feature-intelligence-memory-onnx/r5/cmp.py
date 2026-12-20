import json, sys
a = json.load(open(sys.argv[1])); b = json.load(open(sys.argv[2]))
assert len(a) == len(b)
maxd = 0; rank_diff = 0; set_diff = 0; pdiff = 0; maxpd = 0; n = 0; resulting = 0
details = []
for x, y in zip(a, b):
    assert x["q"] == y["q"] and x["mode"] == y["mode"]
    ia = [r["id"] for r in x["results"]]; ib = [r["id"] for r in y["results"]]
    resulting += len(ia)
    if set(ia) != set(ib): set_diff += 1; details.append(("set", x["mode"], len(ia), len(ib), len(set(ia) ^ set(ib))))
    elif ia != ib: rank_diff += 1; details.append(("rank", x["mode"], sum(1 for p, q in zip(ia, ib) if p != q)))
    ma = {r["id"]: r for r in x["results"]}; mb = {r["id"]: r for r in y["results"]}
    for k in ma.keys() & mb.keys():
        d = abs(ma[k]["score"] - mb[k]["score"]); maxd = max(maxd, d); n += 1
        pa = ma[k]["passages"]; pb = mb[k]["passages"]
        for u, v in zip(pa, pb):
            if u[3] is not None and v[3] is not None:
                maxpd = max(maxpd, abs(u[3] - v[3]))
        if [p[:3] for p in pa] != [p[:3] for p in pb]: pdiff += 1
print(f"requests={len(a)} results_total={resulting} set_differs={set_diff} order_differs={rank_diff} max_score_diff={maxd:.5f} over {n} common results; max passage score diff={maxpd:.5f}; results whose passage list differs={pdiff}")
print(details)
ta = sum(r["secs"] for r in a)/len(a); tb = sum(r["secs"] for r in b)/len(b)
print(f"avg secs A={ta:.3f} B={tb:.3f}")
