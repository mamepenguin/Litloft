"""Write a config copy into the clone's intelligence data dir (r5cfg/NAME.yml) from addons/intelligence/search-config.yml.
usage: mkcfg.py NAME [key=value ...]   keys: onnx_encoders, blip, clip, text_embedding (models.*), clip_image_idle_unload (memory.*), indexing, search (features.*)
Values are written as given (bool words unquoted)."""
import re, sys, pathlib
W = pathlib.Path("/Users/libre/Sources/video_share-memory-onnx")
src = (W / "addons/intelligence/search-config.yml").read_text()
dest = W / ".r5-stack/data/addons/intelligence/r5cfg"; dest.mkdir(exist_ok=True)
name = sys.argv[1]; kv = dict(a.split("=", 1) for a in sys.argv[2:])
def set_in_section(text, section, key, value):
    m = re.search(rf"^{section}:\s*$", text, re.M)
    assert m, section
    rest = text[m.end():]
    nxt = re.search(r"^\S", rest, re.M)
    end = m.end() + (nxt.start() if nxt else len(rest))
    body = text[m.end():end]
    pat = re.compile(rf"^(\s+){key}:.*$", re.M)
    if pat.search(body):
        body = pat.sub(lambda mm: f"{mm.group(1)}{key}: {value}", body, count=1)
    else:
        body = f"\n  {key}: {value}" + body
    return text[:m.end()] + body + text[end:]
secs = {"onnx_encoders": "models", "blip": "models", "clip": "models", "text_embedding": "models",
        "clip_image_idle_unload": "memory", "indexing": "features", "search": "features"}
for k, v in kv.items():
    src = set_in_section(src, secs[k], k, v)
(dest / f"{name}.yml").write_text(src)
print("wrote", dest / f"{name}.yml", kv)
