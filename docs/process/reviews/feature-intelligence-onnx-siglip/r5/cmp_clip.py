"""Compare two clip_search_run outputs. usage: cmp_clip.py A.json B.json"""
import json, sys
A = json.load(open(sys.argv[1])); B = json.load(open(sys.argv[2]))
tot = {"lists": 0, "set_diff": 0, "order_diff": 0, "rows": 0, "maxd": 0.0, "empty_both": 0}
detail = []
for a, b in zip(A, B):
    assert a["q"] == b["q"]
    for key in ("seg", "img_動画", "img_テスト画像"):
        x, y = a[key], b[key]
        tot["lists"] += 1
        if x["status"] != y["status"]:
            detail.append((a["kind"], a["q"][:30], key, "status", x["status"], y["status"])); continue
        ia = [t[0] if key != "seg" else (t[0], t[1]) for t in x["items"]]; ib = [t[0] if key != "seg" else (t[0], t[1]) for t in y["items"]]
        sa = {t[0] if key != "seg" else (t[0], t[1]): t[-1] for t in x["items"]}; sb = {t[0] if key != "seg" else (t[0], t[1]): t[-1] for t in y["items"]}
        if not ia and not ib: tot["empty_both"] += 1
        for k in sa.keys() & sb.keys():
            tot["rows"] += 1; d = abs(sa[k] - sb[k]); tot["maxd"] = max(tot["maxd"], d)
        if set(ia) != set(ib):
            tot["set_diff"] += 1
            only = set(ia) ^ set(ib)
            detail.append((a["kind"], a["q"][:30], key, "set", len(ia), len(ib), "only-in-one:", [(k, sa.get(k), sb.get(k)) for k in list(only)[:4]]))
        elif ia != ib:
            tot["order_diff"] += 1
            swaps = [(p, q, sa[p], sb[p], sa[q], sb[q]) for p, q in zip(ia, ib) if p != q][:2]
            detail.append((a["kind"], a["q"][:30], key, "order", sum(1 for p, q in zip(ia, ib) if p != q), swaps))
print(tot)
for d in detail: print(d)
