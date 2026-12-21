"""Vector-level parity of the ONNX text path against torch for the granite default.

Run in the intelligence container with INTELLIGENCE_DATA_DIR pointing at a data dir
whose models/onnx holds the granite artifact, and /intelligence-data/r5tmp/ holding
r5_queries.json and r5_passages.json (real queries and passages of the live index).
"""
import json, random, sys, time
import numpy as np
import app.config as config
from app.workers import embedder

model = config.settings.models.text_embedding
assert "granite" in model, model
qs = [q["q"] for q in json.load(open("/intelligence-data/r5tmp/r5_queries.json"))]
ps = json.load(open("/intelligence-data/r5tmp/r5_passages.json"))
ps = sorted(set(ps), key=len)
print("model", model, "queries", len(qs), "passages", len(ps),
      "chars min/median/max", len(ps[0]), len(ps[len(ps) // 2]), len(ps[-1]))


def onnx(fn, x):
    object.__setattr__(config.settings.models, "onnx_encoders", True)
    return fn(x)


def torch_(fn, x):
    object.__setattr__(config.settings.models, "onnx_encoders", False)
    return fn(x)


def cos(a, b):
    return np.sum(a * b, axis=-1) / (np.linalg.norm(a, axis=-1) * np.linalg.norm(b, axis=-1))


def report(label, a, b):
    c = cos(a, b)
    print(f"{label}: rows={len(c)} min_cosine={c.min():.9f} max_abs_elem_diff={np.abs(a - b).max():.2e}")
    return c


# the code path under test is the server's: embed_passages / embed_query
onnx(embedder.embed_passages, ps[:2])
print("encoder state after first onnx call:", embedder._encoder_state.get(model))

# 1. one batch holding real passages of very different lengths (the case that failed)
random.seed(7)
n = len(ps)
tier = [ps[: n // 4], ps[n // 4: n // 2], ps[n // 2: 3 * n // 4], ps[3 * n // 4:]]
mixed = [x for t in tier for x in random.sample(t, 16)]
random.shuffle(mixed)
lens = sorted(len(x) for x in mixed)
print("batch of 64 mixed lengths (chars):", lens[0], "to", lens[-1], "median", lens[len(lens) // 2])
a = onnx(embedder.embed_passages, mixed)
b = torch_(embedder.embed_passages, mixed)
report("mixed batch of 64, onnx vs torch", a, b)
singles = np.stack([torch_(embedder.embed_passages, [x])[0] for x in mixed])
report("mixed batch of 64, onnx batch vs torch alone", a, singles)
osingle = np.stack([onnx(embedder.embed_passages, [x])[0] for x in mixed])
report("mixed batch of 64, onnx batch vs onnx alone", a, osingle)

# 2. the shortest passages with the longest one, in pairs and in a 32 batch (every short row is padded)
short, long_ = ps[:16], ps[-1]
pairs_a = np.stack([onnx(embedder.embed_passages, [s, long_])[0] for s in short])
pairs_b = np.stack([torch_(embedder.embed_passages, [s])[0] for s in short])
report(f"short row padded against the longest passage ({len(long_)} chars), onnx vs torch alone", pairs_a, pairs_b)
batch32 = ps[:31] + [long_]
report("31 shortest + longest in one batch, onnx vs torch", onnx(embedder.embed_passages, batch32),
       torch_(embedder.embed_passages, batch32))

# 3. all real passages, calls of 64 (indexing's call shape)
A = np.concatenate([onnx(embedder.embed_passages, ps[i:i + 64]) for i in range(0, len(ps), 64)])
B = np.concatenate([torch_(embedder.embed_passages, ps[i:i + 64]) for i in range(0, len(ps), 64)])
report(f"all {len(ps)} real passages in calls of 64, onnx vs torch", A, B)

# 4. queries
QA = np.stack([onnx(embedder.embed_query.__wrapped__, q) for q in qs])
QB = np.stack([torch_(embedder.embed_query.__wrapped__, q) for q in qs])
report("queries, onnx vs torch", QA, QB)

# 5. retrieval over the passage pool: top 20 of the pool by cosine for each query
same = 0; swaps = 0; maxd = 0.0
for i in range(len(qs)):
    sa = A @ QA[i]; sb = B @ QB[i]
    ta = list(np.argsort(-sa)[:20]); tb = list(np.argsort(-sb)[:20])
    same += set(ta) == set(tb); swaps += ta != tb
    maxd = max(maxd, float(np.abs(sa - sb).max()))
print(f"top-20 over {len(ps)} real passages, {len(qs)} queries: same set {same}/{len(qs)}, "
      f"different order {swaps}, max score difference {maxd:.2e}")
