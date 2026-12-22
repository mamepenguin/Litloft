"""R4-4 evidence (ddae4de runs d4a..d4c) into r5/out4/. Counts, timings and filtered log lines only. The reference of R4-2 (s4x) is gone with its stack; the comparison here is 'every *_indexed flag set for every file', which is what the reference showed."""
import json, os, re, subprocess, sys
V = "/Users/libre/Sources/video_share-torch-out/.r5-stack/data/addons/intelligence/variants/"
R5 = os.path.dirname(os.path.abspath(__file__)); O = R5 + "/out4"
flt = lambda text: subprocess.run([sys.executable, R5 + "/r2_filter.py"], input=text, capture_output=True, text=True).stdout
rd = lambda p: open(p, errors="replace").read()
def tsec(l):
    m = re.match(r"\S+T(\d\d):(\d\d):(\d\d\.\d+)", l); return int(m[1]) * 3600 + int(m[2]) * 60 + float(m[3])
out = []
for n in ("d4a", "d4b", "d4c"):
    lg = rd(V + f"{n}/r5tmp/s2.log"); open(f"{O}/{n}.s2.log", "w").write(flt("\n".join(l for l in lg.splitlines() if "stderr:" not in l)))
    stop = rd(V + f"{n}/r5tmp/container-stop.log"); m = re.search(r"^.*Shutting down.*$", stop, re.M)
    lines = [l for l in stop[m.start():].splitlines() if "GET /" not in l and "Invalidated" not in l]
    open(f"{O}/{n}.shutdown-container-stop.log", "w").write(flt("\n".join(lines)))
    t0 = tsec(lines[0]); comp = next((l for l in lines if "Application shutdown complete" in l), None)
    a = json.load(open(V + f"{n}/r5tmp/state_after.json")); setall = sum(1 for v in a.values() if all(v["flags"].values()))
    st = json.loads(re.search(r'^(\{"processing".*)$', lg, re.M).group(1))
    rs = rd(V + f"{n}/r5tmp/container-restart.log")
    out.append("%s (ddae4de): docker stop %s s, exit code %s; at the request page-OCR job running %s, image OCR waiting %d, CLIP waiting %d; Application shutdown complete %s; Queue paused in the log %s; CLIP indexed after the signal %d; after the restart %d files, every flag set for %d; ERROR/WARNING lines (RapidOCR, httpx excluded) %d; idle %s s"
        % (n, re.search(r"took ([\d.]+) s", lg)[1], re.search(r"exit status: (\d+)", lg)[1], st["page_ocr_processing"], st["ocr_waiting"], st["clip_waiting"],
           ("+%.2f s" % (tsec(comp) - t0)) if comp else "ABSENT", "yes" if "Queue paused" in stop else "no", sum("CLIP indexed" in l for l in lines),
           len(a), setall, sum(1 for l in rs.splitlines() if re.search(r"\[(ERROR|WARNING)\]", l) and "RapidOCR" not in l and "httpx" not in l), re.search(r"idle after (\d+) s", lg)[1]))
open(O + "/check2-ddae4de.txt", "w").write("\n".join(out) + "\n"); print("\n".join(out))
