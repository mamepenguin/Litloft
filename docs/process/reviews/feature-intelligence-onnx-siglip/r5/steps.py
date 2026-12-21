"""Stepwise RSS of a fresh interpreter on the ONNX path (ruri + waon of the real dir)."""
import re, sys, json
def st():
    s = open("/proc/self/status").read(); g = lambda k: int(re.search(k + r":\s+(\d+)", s).group(1)) // 1024
    return f"RSS {g('VmRSS')} MiB (anon {g('RssAnon')}, file {g('RssFile')})"
print("python start:", st())
import app.config as config
import numpy as np
from PIL import Image
from app.workers import embedder, clip
print("imports of the workers (no model):", st())
embedder.embed_query("旅行の思い出"); print("after first text query (text session):", st())
clip.embed_text_clip("a cat"); print("after first CLIP text query (body session + mapped table):", st())
clip.embed_image(Image.new("RGB", (300, 200), (10, 20, 30))); print("after first image (vision session):", st())
print("torch imported:", "torch" in sys.modules)
