import sys, json, time, os, re
mode, phase = sys.argv[1], sys.argv[2]
model = sys.argv[3] if len(sys.argv) > 3 else None
import app.config as config
m = config.settings.models
object.__setattr__(m, "onnx_encoders", mode == "onnx")
if model:
    object.__setattr__(m, "text_embedding", model)
import numpy as np
from app.workers import embedder
def status():
    s = open("/proc/self/status").read()
    g = lambda k: int(re.search(k + r":\s+(\d+)", s).group(1)) // 1024
    return {"rss_mb": g("VmRSS"), "hwm_mb": g("VmHWM"), "anon_mb": g("RssAnon")}
heavy = ["torch", "transformers", "sentence_transformers", "onnx", "ml_dtypes", "onnxruntime", "tokenizers"]
qs = [q["q"] for q in json.load(open("/intelligence-data/r5tmp/r5_queries.json"))]
ps = json.load(open("/intelligence-data/r5tmp/r5_passages.json"))
out = {"mode": mode, "phase": phase, "model": m.text_embedding, "cores": os.cpu_count(), "start": status()}
tag = f"{mode}_{(m.text_embedding).split('/')[-1]}"
if phase == "idle":
    vq = np.stack([embedder.embed_query(q) for q in qs])
    vp = embedder.embed_passages(ps[:64])
    out["after_queries"] = status()
    out["loaded"] = {n: (n in sys.modules) for n in heavy}
    os.makedirs("/intelligence-data/r5tmp", exist_ok=True)
    np.savez(f"/intelligence-data/r5tmp/vec_{tag}.npz", q=vq, p=vp)
    out["backend"] = embedder._encoder_state.get(m.text_embedding, "torch-or-none")
elif phase == "batch32":
    longest = json.load(open("/intelligence-data/r5tmp/r5_long.json"))
    out["longest_chars"] = max(len(x) for x in longest)
    embedder.embed_passages(ps[:2])
    out["before"] = status()
    t = time.time(); embedder.embed_passages(longest); out["secs"] = time.time() - t
    out["after"] = status()
elif phase == "long2500":
    base = "今日は晴れていて、散歩に出かけた。"
    from tokenizers import Tokenizer
    import glob
    d = f"/intelligence-data/models/onnx/1/{m.text_embedding.replace('/', '--')}/tokenizer.json"
    tk = Tokenizer.from_file(d)
    text = base
    while len(tk.encode(text, add_special_tokens=False).ids) < 2500:
        text += base
    out["chars"] = len(text)
    embedder.embed_passages(ps[:2])
    out["before"] = status()
    t = time.time(); embedder.embed_passages([text]); out["secs"] = time.time() - t
    out["after"] = status()
elif phase == "rate":
    embedder.embed_passages(ps[:32])  # warm up
    out["before"] = status()
    n = 0; chars = 0
    t = time.time()
    for i in range(0, len(ps), 64):
        b = ps[i:i + 64]; embedder.embed_passages(b); n += len(b); chars += sum(len(x) for x in b)
    dt = time.time() - t
    out.update({"passages": n, "secs": dt, "passages_per_sec": n / dt, "avg_chars": chars / n, "after": status()})
print(json.dumps(out, ensure_ascii=False))
