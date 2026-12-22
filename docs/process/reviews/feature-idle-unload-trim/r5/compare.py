"""usage: compare.py BEFORE.json AFTER.json   picture text equality and image-vector cosine per picture"""
import base64, json, sys
import numpy as np
a = json.load(open(sys.argv[1])); b = json.load(open(sys.argv[2]))
neq = 0; cos = []; missing = 0; empty = 0
for p, va in a.items():
    vb = b.get(p)
    if vb is None: missing += 1; continue
    if (va["text"] or "") == "": empty += 1
    if va["text"] != vb["text"]: neq += 1; print("TEXT DIFF", p)
    ca = [x for x in va["vecs"] if x["b64"]]; cb = [x for x in vb["vecs"] if x["b64"]]
    if len(ca) != len(cb) or not ca: print("VEC COUNT", p, len(ca), len(cb)); missing += 1; continue
    x = np.frombuffer(base64.b64decode(ca[0]["b64"]), dtype=np.float32); y = np.frombuffer(base64.b64decode(cb[0]["b64"]), dtype=np.float32)
    cos.append(float(np.dot(x, y) / (np.linalg.norm(x) * np.linalg.norm(y))))
print(json.dumps({"files_before": len(a), "files_after": len(b), "missing_or_vec_count_mismatch": missing, "text_differs": neq, "text_empty_before": empty,
                  "cos_n": len(cos), "cos_min": min(cos) if cos else None, "cos_mean": float(np.mean(cos)) if cos else None}))
