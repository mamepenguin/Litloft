"""Container-side: return when the page-OCR job has been seen running and is no longer running, with at least 5 image OCR tasks still waiting."""
import json, time, urllib.request
seen = False; t0 = time.time()
while time.time() - t0 < 600:
    s = json.load(urllib.request.urlopen("http://127.0.0.1:8100/status", timeout=20)); t = s["queue"]["tasks"]
    run = bool(t["page_ocr"]["processing"])
    seen = seen or run
    if seen and not run and t["ocr"]["waiting"] >= 5: print("afterpdf at %.1f s" % (time.time() - t0)); break
    time.sleep(0.3)
else: print("TIMEOUT")
