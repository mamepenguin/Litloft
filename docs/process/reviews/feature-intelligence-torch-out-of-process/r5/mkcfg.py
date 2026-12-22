"""Write a config copy into the clone's intelligence data dir (r5cfg/NAME.yml) from addons/intelligence/search-config.yml.
usage: mkcfg.py NAME [section.key=value ...]   e.g. models.blip='""' memory.blip_idle_unload=20  (values written as given)"""
import re, sys, pathlib
W = pathlib.Path("/Users/libre/Sources/video_share-torch-out")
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
for k, v in kv.items():
    sec, key = k.split(".", 1)
    src = set_in_section(src, sec, key, v)
(dest / f"{name}.yml").write_text(src)
print("wrote", dest / f"{name}.yml", kv)
