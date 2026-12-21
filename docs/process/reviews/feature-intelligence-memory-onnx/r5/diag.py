import sys, time, json, resource
from pathlib import Path
import numpy as np
import app.config as config
model = sys.argv[1]
object.__setattr__(config.settings.models, "text_embedding", model)
from sentence_transformers import SentenceTransformer
from app.encoders import build, probes, text, _real, store
cache = Path(config.settings.model_cache_dir)
sm = SentenceTransformer(model, cache_folder=str(cache), device="cpu")
out = Path("/tmp/diag_out"); out.mkdir(exist_ok=True)
build._export_transformer(sm, out / "model.onnx")
snap = build._snapshot_name(cache, model)
build._copy_tokenizer(sm, cache / store.hf_folder(model) / "snapshots" / snap, out)
session = _real.create_session(out / "model.onnx")
tok = _real.load_tokenizer(out / "tokenizer.json", int(getattr(sm, "max_seq_length", 512)))
meta = {"dim": int(sm.get_sentence_embedding_dimension()), "pooling": store.TEXT_MODEL_POOLING[model], "normalize": True, "max_seq_length": int(sm.max_seq_length)}
print("meta", meta)
from app.workers import embedder
qp, pp = embedder._get_prefixes()
base = probes.text_probes(tok)
variants = [qp + b for b in base] + [pp + b for b in base]
names = [("q", i) for i in range(len(base))] + [("p", i) for i in range(len(base))]
ts = [build._torch_encode(sm, [v])[0] for v in variants]
tb = build._torch_encode(sm, variants)
os_ = [text.encode_texts(session, tok, meta, [v])[0] for v in variants]
ob = text.encode_texts(session, tok, meta, variants)
def rep(label, A, B):
    cs = [probes.cosine(a, b) for a, b in zip(A, B)]
    bad = [(names[i], round(c, 6)) for i, c in enumerate(cs) if c < probes.COSINE_THRESHOLD]
    print(label, "min %.9f" % min(cs), "n_bad", len(bad), bad[:12])
rep("torch_single vs onnx_single", ts, os_)
rep("torch_batch  vs onnx_batch ", tb, ob)
rep("onnx_single  vs onnx_batch ", os_, ob)
rep("torch_single vs torch_batch", ts, tb)
rep("torch_single vs onnx_batch ", ts, ob)
print("probe token lens", [len(tok.encode(v).ids) for v in variants][:14])
print("maxrss MB", resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024)
