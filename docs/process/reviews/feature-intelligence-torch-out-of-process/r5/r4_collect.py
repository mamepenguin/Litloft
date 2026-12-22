"""Copy the round-4 evidence out of the clone into r5/out4/ (counts, timings, filtered log lines; no caption text, no hash of
caption text, nothing derived from a picture). The state files stay in the clone; only counts are written."""
import json, os, re, subprocess, sys
V = "/Users/libre/Sources/video_share-torch-out/.r5-stack/data/addons/intelligence/variants/"
R5 = os.path.dirname(os.path.abspath(__file__)); O = R5 + "/out4"; os.makedirs(O, exist_ok=True)
flt = lambda text: subprocess.run([sys.executable, R5 + "/r2_filter.py"], input=text, capture_output=True, text=True).stdout
rd = lambda p: open(p, errors="replace").read() if os.path.exists(p) else ""
put = lambda name, text: open(f"{O}/{name}", "w").write(text)
def after(text, pat):
    m = re.search(pat, text, re.M); return text[m.start():] if m else text
def shutdown_facts(stop_log):
    lines = [l for l in stop_log.splitlines() if "GET /" not in l and "Invalidated" not in l]
    t = lambda l: float(re.match(r"\S+T(\d\d):(\d\d):(\d\d\.\d+)", l).group(1)) * 3600 + int(re.match(r"\S+T(\d\d):(\d\d):(\d\d\.\d+)", l).group(2)) * 60 + float(re.match(r"\S+T(\d\d):(\d\d):(\d\d\.\d+)", l).group(3))
    sd = next((l for l in lines if "Shutting down" in l), None)
    if not sd: return "no 'Shutting down' line"
    t0 = t(sd); post = lines[lines.index(sd):]
    comp = next((l for l in post if "Application shutdown complete" in l), None); fin = next((l for l in post if "Finished server process" in l), None)
    drop = next((l for l in post if "dropped reply" in l), None)
    return ("Application shutdown complete %s; Finished server process %s; CLIP indexed after the signal %d; BLIP caption stored after the signal %d; dropped-reply line %s; last log line %.2f s after the signal"
            % (("+%.2f s" % (t(comp) - t0)) if comp else "ABSENT", ("+%.2f s" % (t(fin) - t0)) if fin else "ABSENT",
               sum("CLIP indexed" in l for l in post), sum("BLIP caption stored" in l for l in post),
               ("+%.2f s" % (t(drop) - t0)) if drop else "none", t(post[-1]) - t0))
# check 1
out = []
for n in ("h4a", "h4b", "h4c"):
    f2 = rd(V + f"{n}/r5tmp/f2.log"); put(f"{n}.f2.log", flt("\n".join(l for l in f2.splitlines() if "stderr:" not in l)))
    stop = rd(V + f"{n}/r5tmp/container-stop.log"); put(f"{n}.shutdown-container-stop.log", after(flt(stop), r"Shutting down"))
    b = json.load(open(V + f"{n}/r5tmp/state_before.json")); a = json.load(open(V + f"{n}/r5tmp/state_after.json"))
    Q = [k for k, v in b.items() if not v["caption_sha1"]]
    lost = [k for k in Q if a[k]["clip"] and not a[k]["caption_sha1"]]
    kept = [k for k in b if b[k]["caption_sha1"] and a[k]["caption_sha1"] == b[k]["caption_sha1"]]
    took = re.search(r"took ([\d.]+) s", f2).group(1); ex = re.search(r"exit status: (\d+)", f2).group(1); vm = re.search(r"helper processes after stop: (\d+)", f2).group(1)
    hp = re.search(r"helper pid \[(\d*)\]", f2).group(1)
    out.append("%s: docker stop %s s, exit code %s, helper pid at the request [%s], helper processes in the VM afterwards %s; %s; at the request %d of %d had a caption, %d had none (%d of those clip-indexed = in flight); after the restart and settling %d of the %d without caption are indexed with no caption (lost), stored-before-stop captions unchanged %d of %d, all %d clip-indexed, %d with caption"
               % (n, took, ex, hp, vm, shutdown_facts(stop), len(b) - len(Q), len(b), len(Q), sum(1 for k in Q if b[k]["clip"]), len(lost), len(Q), len(kept), len(b) - len(Q), sum(1 for v in a.values() if v["clip"]), sum(1 for v in a.values() if v["caption_sha1"])))
put("check1-counts.txt", "\n".join(out) + "\n")
# check 2 and controls
ref = json.load(open(V + "s4x/r5tmp/state_ref.json"))
out = []
for n, what in (("s4a", "new code"), ("s4b", "new code"), ("s4c", "new code"), ("c4a", "new code, stop after the PDF job had finished"), ("c4b", "previous addon commit d699d28 (pause at shutdown)"), ("c4c", "previous addon commit d699d28 (pause at shutdown)")):
    lg = rd(V + f"{n}/r5tmp/s2.log"); put(f"{n}.s2.log", flt("\n".join(l for l in lg.splitlines() if "stderr:" not in l)))
    stop = rd(V + f"{n}/r5tmp/container-stop.log"); put(f"{n}.shutdown-container-stop.log", after(flt(stop), r"Shutting down"))
    rs = rd(V + f"{n}/r5tmp/container-restart.log")
    a = json.load(open(V + f"{n}/r5tmp/state_after.json"))
    byname = {v["filename"]: v["flags"] for v in ref.values()}
    diff = [fn for fn, v in ((x["filename"], x["flags"]) for x in a.values()) if byname.get(fn) != v]
    took = re.search(r"took ([\d.]+) s", lg).group(1); ex = re.search(r"exit status: (\d+)", lg).group(1)
    st = json.loads(re.search(r'^(\{"processing".*)$', lg, re.M).group(1))
    errs = sum(1 for l in rs.splitlines() if re.search(r"\[(ERROR|WARNING)\]", l) and "RapidOCR" not in l and "httpx" not in l)
    out.append("%s (%s): docker stop %s s, exit code %s; at the request: page-OCR job running %s, image OCR running %d waiting %d, CLIP running %d waiting %d, pending %s; %s; after the restart and settling: %d files, flags equal to the uninterrupted reference run for %d of %d (differing: %s); ERROR/WARNING lines (RapidOCR and httpx excluded) in the restart log: %d; idle %s"
               % (n, what, took, ex, st["page_ocr_processing"], st["ocr_processing"], st["ocr_waiting"], st["clip_processing"], st["clip_waiting"], json.dumps(st["pending"]), shutdown_facts(stop),
                  len(a), len(a) - len(diff), len(a), diff or "none", errs, (re.search(r"idle after (\d+) s", lg) or [0, "?"])[1] + " s"))
put("check2-counts.txt", "\n".join(out) + "\n")
print(open(O + "/check1-counts.txt").read(), open(O + "/check2-counts.txt").read())
