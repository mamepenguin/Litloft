"""Filter a `docker logs -t` text: drops the caption text of 'BLIP caption stored' lines and long noise. usage: r2_filter.py < in > out"""
import re, sys
for l in sys.stdin:
    l = re.sub(r"(BLIP caption stored for [^:\s]+):.*", r"\1", l.rstrip("\n"))
    if "GET /health" in l or "GET /status" in l or "httpx" in l or "RapidOCR" in l or "Invalidated" in l: continue
    print(l[:260])
