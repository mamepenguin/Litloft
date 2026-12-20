"""Granite ONNX against torch on real indexed text of very different lengths in one batch.

Passages come from the live index: transcript chunks (1 to 334 characters), frame texts
(to 1,000), file visual descriptions (to 1,583) and PDF text (a real 4,000 and 9,000 character run).
Run like granite_vec.py, in the intelligence container with INTELLIGENCE_DATA_DIR on the granite data.
"""
import random, sqlite3
import numpy as np
import app.config as config
from app.workers import embedder

model = config.settings.models.text_embedding
assert "granite" in model, model
c = sqlite3.connect("file:/intelligence-data/search.db?mode=ro", uri=True)
random.seed(11)


def pick(sql, n):
    rows = [r[0].strip() for r in c.execute(sql) if r[0] and r[0].strip()]
    return random.sample(rows, min(n, len(rows)))


tiers = {
    "transcript <=12": pick("select text from transcript_chunks where length(text) between 2 and 12 order by random() limit 300", 12),
    "transcript 30-80": pick("select text from transcript_chunks where length(text) between 30 and 80 order by random() limit 300", 12),
    "transcript 250-334": pick("select text from transcript_chunks where length(text) between 250 and 334 order by random() limit 300", 12),
    "frame text 700-1000": pick("select text from video_frame_texts where length(text) between 700 and 1000 order by random() limit 300", 12),
    "visual description 1000-1583": pick("select visual_description from file_summaries where length(visual_description) > 1000 order by random() limit 300", 12),
}
pdf = [r[0] for r in c.execute("select markdown from pdf_markdown order by length(markdown) desc limit 3")]
tiers["pdf 4000"] = [pdf[0][20000:24000], pdf[1][30000:34000]]
tiers["pdf 9000"] = [pdf[0][50000:59000]]
for k, v in tiers.items():
    print(f"{k}: {len(v)} passages, chars {min(map(len, v))}..{max(map(len, v))}")


def mode(flag):
    object.__setattr__(config.settings.models, "onnx_encoders", flag)


def cos(a, b):
    return np.sum(a * b, axis=-1) / (np.linalg.norm(a, axis=-1) * np.linalg.norm(b, axis=-1))


def report(label, a, b):
    d = cos(a, b)
    print(f"{label}: rows={len(d)} min_cosine={d.min():.9f} max_abs_elem_diff={np.abs(a - b).max():.2e}")


mode(True)
embedder.embed_passages(["warm"])
print("encoder state:", embedder._encoder_state.get(model))
batch = [x for v in tiers.values() for x in v]
random.shuffle(batch)
print("one batch of", len(batch), "chars", min(map(len, batch)), "to", max(map(len, batch)))
mode(True); a = embedder.embed_passages(batch)
# torch is only run one row at a time: sentence_transformers pads a batch of 32 to its longest row,
# and a 4,500 token row makes that a 30 GB attention matrix (the first run of this script was OOM-killed there)
alone = []
for x in batch:
    mode(False); alone.append(embedder.embed_passages([x])[0])
report("one mixed batch, onnx batch vs torch each alone", a, np.stack(alone))
# per tier: the rows that are padded most
lens = np.array([len(x) for x in batch])
d = cos(a, np.stack(alone))
for k, v in tiers.items():
    idx = [i for i, x in enumerate(batch) if x in set(v)]
    print(f"  tier {k}: min_cosine={d[idx].min():.9f}")
# reversed and shuffled orders of the same rows give the same vectors
mode(True)
r = embedder.embed_passages(batch[::-1])[::-1]
report("same batch reversed, onnx vs onnx", a, r)
# a short row with the 9,000 character one, in pairs
long_ = tiers["pdf 9000"][0]
sh = tiers["transcript <=12"][:6]
pa = np.stack([embedder.embed_passages([s, long_])[0] for s in sh])
mode(False); pb = np.stack([embedder.embed_passages([s])[0] for s in sh])
report("a <=12 character row padded against the 9,000 character row, onnx vs torch alone", pa, pb)
