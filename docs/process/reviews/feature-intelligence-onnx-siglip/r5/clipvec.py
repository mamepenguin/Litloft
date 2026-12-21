"""Vector level CLIP parity, one process per mode. usage: clipvec.py onnx|torch   (fresh interpreter, inside the container)
Encodes the 42 queries (embed_text_clip) and the by-image pictures (embed_image) and saves them."""
import sys, json, re, os, time
mode = sys.argv[1]
import app.config as config
object.__setattr__(config.settings.models, "onnx_encoders", mode == "onnx")
import numpy as np
from PIL import Image
from app.workers import clip
def status():
    s = open("/proc/self/status").read(); g = lambda k: int(re.search(k + r":\s+(\d+)", s).group(1)) // 1024
    return {"rss_mb": g("VmRSS"), "hwm_mb": g("VmHWM")}
qs = [q["q"] for q in json.load(open("/intelligence-data/r5tmp/clip_queries.json"))]
files = json.load(open("/intelligence-data/r5tmp/byimage_files.json"))
t = time.time(); vq = np.stack([clip.embed_text_clip(q) for q in qs]); tq = time.time() - t
imgs = []
for f in files:
    im = Image.open(f); im.load(); imgs.append(im)
t = time.time(); vi = np.stack([clip.embed_image(im) for im in imgs]); ti = time.time() - t
np.savez(f"/intelligence-data/r5tmp/clipvec_{mode}.npz", q=vq, i=vi)
print(json.dumps({"mode": mode, "queries": len(qs), "images": len(files), "text_secs_per_query": tq / len(qs), "image_secs_per_image": ti / len(files), "dim": vq.shape[1],
                  "state_text": dict(clip._clip_text_encoder_state), "state_image": dict(clip._clip_image_encoder_state), **status(),
                  "torch_in_sys_modules": "torch" in sys.modules}))
