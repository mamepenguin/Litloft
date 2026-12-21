"""embed_image on non-RGB and odd-size images, one process per mode. usage: clipvec2.py onnx|torch ; then cmpvec2.py"""
import sys, io, json
mode = sys.argv[1]
import app.config as config
object.__setattr__(config.settings.models, "onnx_encoders", mode == "onnx")
import numpy as np
from PIL import Image, ImageDraw
from app.workers import clip
rng = np.random.default_rng(20261221)
def noise(w, h): return Image.fromarray(rng.integers(0, 255, (h, w, 3), dtype=np.uint8))
imgs = {}
base = noise(300, 200); d = ImageDraw.Draw(base); d.ellipse((50, 40, 250, 160), fill=(200, 30, 30)); d.rectangle((0, 0, 120, 60), fill=(20, 200, 90))
imgs["rgb"] = base
rgba = base.convert("RGBA"); a = np.array(rgba); a[:, :150, 3] = 0; imgs["rgba_half_transparent"] = Image.fromarray(a, "RGBA")
imgs["palette"] = base.convert("P", palette=Image.ADAPTIVE, colors=64)
imgs["gray"] = base.convert("L"); imgs["gray_alpha"] = base.convert("LA"); imgs["cmyk"] = base.convert("CMYK")
imgs["1bit"] = base.convert("1"); imgs["tiny_8x8"] = noise(8, 8); imgs["wide_2000x50"] = noise(2000, 50); imgs["tall_50x2000"] = noise(50, 2000)
imgs["large_3000x2000"] = noise(3000, 2000)
import glob
for i, p in enumerate(sorted(glob.glob("/drives/test_images/test_images/*.jpg"))[:3]): imgs[f"real_{i}"] = Image.open(p)
vec = {}; errs = {}
for k, v in imgs.items():
    try: vec[k] = clip.embed_image(v)
    except Exception as e: errs[k] = f"{type(e).__name__}: {e}"[:160]
print(mode, "errors:", errs)
np.savez(f"/intelligence-data/r5tmp/clipvec2_{mode}.npz", **vec)
print(mode, "done", len(vec), "dim", len(next(iter(vec.values()))), "torch_in_sys_modules", "torch" in sys.modules)
