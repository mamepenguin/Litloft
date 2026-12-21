"""D1 shape on granite: a short real passage padded against a longer real one, onnx vs torch alone."""
import random, sqlite3
import numpy as np
import app.config as config
from app.workers import embedder

c = sqlite3.connect("file:/intelligence-data/search.db?mode=ro", uri=True)
random.seed(5)
short = [r[0].strip() for r in c.execute("select text from transcript_chunks where length(text) between 4 and 14 order by random() limit 40")][:10]
mid = [r[0].strip() for r in c.execute("select text from video_frame_texts where length(text) between 400 and 600 order by random() limit 4")]
long_ = [r[0].strip() for r in c.execute("select visual_description from file_summaries where length(visual_description) > 1400 order by random() limit 3")]
other = [r[0].strip() for r in c.execute("select text from transcript_chunks where length(text) between 200 and 330 order by random() limit 4")]
rows = short + other + mid + long_
print("rows", len(rows), "chars", min(map(len, rows)), "to", max(map(len, rows)))


def mode(f):
    object.__setattr__(config.settings.models, "onnx_encoders", f)


mode(False); ref = np.stack([embedder.embed_passages([x])[0] for x in rows])
mode(True)
worst = 1.0
for L in long_ + mid:
    for batch_name, batch in [("short x10 + one longer row", short + [L]), ("all 21 rows", rows)]:
        out = embedder.embed_passages(batch)
        idx = [rows.index(x) for x in batch]
        cs = np.sum(out * ref[idx], axis=1)
        worst = min(worst, float(cs.min()))
print("onnx batches containing padded short rows vs torch alone: min cosine %.9f over %d batches" % (worst, 2 * len(long_ + mid)))
print("state", embedder._encoder_state.get(config.settings.models.text_embedding))
