"""Fresh interpreter peak RSS. usage: peak.py onnx|torch PHASE   PHASE: idle | batch32 | long2500 | clip64x32
Uses the server's own embed_passages / embed_query / embed_text_clip with the default models of the config."""
import sys, json, re, time, os
mode, phase = sys.argv[1], sys.argv[2]
import app.config as config
object.__setattr__(config.settings.models, "onnx_encoders", mode == "onnx")
if len(sys.argv) > 3: object.__setattr__(config.settings.models, "text_embedding", sys.argv[3])
import numpy as np
from app.workers import embedder, clip
def status():
    s = open("/proc/self/status").read(); g = lambda k: int(re.search(k + r":\s+(\d+)", s).group(1)) // 1024
    return {"rss_mb": g("VmRSS"), "hwm_mb": g("VmHWM"), "anon_mb": g("RssAnon"), "file_mb": g("RssFile")}
heavy = ["torch", "transformers", "sentence_transformers", "onnx", "ml_dtypes", "onnxruntime", "tokenizers"]
m = config.settings.models
out = {"mode": mode, "phase": phase, "text_model": m.text_embedding, "clip": m.clip, "start": status()}
ps = json.load(open("/intelligence-data/r5tmp/long32.json"))
if phase == "idle":
    embedder.embed_query("旅行の思い出と写真"); clip.embed_text_clip("a cat walking on a street")
    out["after_one_text_and_one_clip_query"] = status()
elif phase == "batch32":
    embedder.embed_query("warm"); out["before"] = status()
    t = time.time(); v = embedder.embed_passages(ps[:32]); out["secs"] = time.time() - t; out["rows"] = len(v); out["chars"] = [min(len(p) for p in ps[:32]), max(len(p) for p in ps[:32])]
    out["after"] = status()
elif phase == "long2500":
    embedder.embed_query("warm"); out["before"] = status()
    from tokenizers import Tokenizer
    d = f"/intelligence-data/models/onnx/1/{m.text_embedding.replace('/', '--')}/tokenizer.json" if os.environ.get("INTELLIGENCE_DATA_DIR") is None else os.path.join(os.environ["INTELLIGENCE_DATA_DIR"], "models/onnx/1", m.text_embedding.replace("/", "--"), "tokenizer.json")
    tk = Tokenizer.from_file(d); tk.no_truncation(); tk.no_padding()
    base = "今日は晴れていて、散歩に出かけた。"; text = base
    while len(tk.encode(text, add_special_tokens=False).ids) < 2500: text += base
    out["chars"] = len(text); out["tokens"] = len(tk.encode(text, add_special_tokens=False).ids)
    t = time.time(); embedder.embed_passages([text]); out["secs"] = time.time() - t; out["after"] = status()
elif phase == "clip64x32":
    clip.embed_text_clip("warm"); out["before"] = status()
    qs = [("夕方の海岸沿いの道を白いワンピースの女性が犬と歩いている %d " % i) * 3 for i in range(32)]
    t = time.time(); [clip.embed_text_clip(q) for q in qs]; out["secs"] = time.time() - t; out["after"] = status()
out["loaded"] = {n: (n in sys.modules) for n in heavy}
out["encoder_state_text"] = dict(embedder._encoder_state) if hasattr(embedder, "_encoder_state") else None
out["encoder_state_clip"] = dict(clip._clip_text_encoder_state)
print(json.dumps(out, ensure_ascii=False))
