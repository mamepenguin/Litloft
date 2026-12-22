"""Container-side: one compact line of /status (counts only, plus the file names of the page-OCR job)."""
import json, urllib.request
s = json.load(urllib.request.urlopen("http://127.0.0.1:8100/status", timeout=20))
t = s["queue"]["tasks"]
print(json.dumps({"processing": s["queue"]["processing"], "waiting": s["queue"]["waiting"], "pending": s["pending"],
                  "page_ocr_processing": [x["filename"] for x in t["page_ocr"]["processing"]],
                  "ocr_processing": len(t["ocr"]["processing"]), "ocr_waiting": t["ocr"]["waiting"],
                  "clip_processing": len(t["clip"]["processing"]), "clip_waiting": t["clip"]["waiting"]}))
