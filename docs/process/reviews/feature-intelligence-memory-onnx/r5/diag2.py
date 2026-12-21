import sys
from pathlib import Path
import numpy as np
import app.config as config
model = "ibm-granite/granite-embedding-97m-multilingual-r2"
object.__setattr__(config.settings.models, "text_embedding", model)
from sentence_transformers import SentenceTransformer
from app.encoders import build, probes, text, _real, store
cache = Path(config.settings.model_cache_dir)
sm = SentenceTransformer(model, cache_folder=str(cache), device="cpu")
out = Path("/tmp/diag2"); out.mkdir(exist_ok=True)
build._export_transformer(sm, out / "model.onnx")
snap = build._snapshot_name(cache, model)
build._copy_tokenizer(sm, cache / store.hf_folder(model) / "snapshots" / snap, out)
session = _real.create_session(out / "model.onnx")
tok = _real.load_tokenizer(out / "tokenizer.json", int(sm.max_seq_length))
meta = {"dim": 384, "pooling": "cls", "normalize": True, "max_seq_length": int(sm.max_seq_length)}
def cos(a, b): return probes.cosine(a, b)
short = "猫が走っているシーン"; mid = "今日は晴れていて、散歩に出かけた。" * 3; longer = "今日は晴れていて、散歩に出かけた。" * 40; xl = "今日は晴れていて、散歩に出かけた。" * 200
def lens(ts): return [len(tok.encode(t).ids) for t in ts]
for name, batch in [("short+mid", [short, mid]), ("short+longer(40x)", [short, longer]), ("short+xl(200x)", [short, xl]), ("mid+mid", [mid, mid]), ("3 rows mixed", [short, mid, longer])]:
    single = [text.encode_texts(session, tok, meta, [t])[0] for t in batch]
    batched = text.encode_texts(session, tok, meta, batch)
    t_batched = build._torch_encode(sm, batch)
    print(name, "token lens", lens(batch), "onnx single-vs-batch cos", [round(cos(a, b), 6) for a, b in zip(single, batched)], "torch batch-vs-onnx batch", [round(cos(a, b), 6) for a, b in zip(t_batched, batched)])
