#!/usr/bin/env python3
"""One R-5 run. usage: run_one.py NAME ARM(A|B)
fresh variant + fresh container on that arm's app/ -> sampler and probe -> wait until the 30 pictures are indexed (ocr and clip) and both queues are empty
-> capture stored text/vectors (before) -> wait for the two idle releases -> reindex the same pictures (ocr, clip) -> capture (after) -> compare
-> copy raw files to r5/out/NAME -> stop and remove the container. Prints marker lines; exits 2 when the run has to be discarded."""
import json, os, re, subprocess, sys, time, urllib.parse
R5 = os.path.dirname(os.path.abspath(__file__))
C = "video_share-idle-trim-intelligence-1"
W = "/Users/libre/Sources/video_share-idle-trim"
VD = W + "/.r5-stack/data/addons/intelligence/variants"
name, arm = sys.argv[1], sys.argv[2]
DATA = "/intelligence-data/variants/" + name
OUT = "%s/out/%s" % (R5, name)
os.makedirs(OUT, exist_ok=True)

def sh(cmd, check=True, **kw):
    return subprocess.run(cmd, shell=True, capture_output=True, text=True, check=check, **kw)
def dx(cmd, check=True):
    return sh("docker exec %s %s" % (C, cmd), check=check)
def log(msg):
    print("[%s] %s" % (time.strftime("%H:%M:%S"), msg), flush=True)
def logs():
    return subprocess.run("docker logs -t %s 2>&1" % C, shell=True, capture_output=True, text=True).stdout
def ts_epoch(s):
    from datetime import datetime, timezone
    m = re.match(r"(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(\.\d+)?Z", s)
    d = datetime.strptime(m.group(1), "%Y-%m-%dT%H:%M:%S").replace(tzinfo=timezone.utc).timestamp()
    return d + (float(m.group(2)) if m.group(2) else 0.0)
def find(pattern, text):
    for line in text.splitlines():
        if re.search(pattern, line):
            return ts_epoch(line.split(" ", 1)[0]), line
    return None, None

def discard(why):
    log("DISCARD " + why)
    open(OUT + "/DISCARDED.txt", "w").write(why + "\n")
    stop(); sys.exit(2)
def stop():
    sh("%s/stack.sh stop intelligence" % R5, check=False)
    sh("%s/stack.sh rm -f intelligence" % R5, check=False)

log("start %s arm %s" % (name, arm))
sh("rm -rf %s/%s" % (VD, name), check=False)
sh("%s/start_run.sh %s %s" % (R5, name, arm))
t_start = time.time()
for _ in range(180):
    if dx("python -c \"import urllib.request;urllib.request.urlopen('http://127.0.0.1:8100/health',timeout=3)\"", check=False).returncode == 0: break
    time.sleep(2)
else: discard("not healthy")
log("healthy after %.0f s" % (time.time() - t_start))

# 1. wait for all 30 pictures indexed and queues idle
t0 = time.time()
while time.time() - t0 < 1800:
    r = dx("python /r5/capture.py %s %s/r5tmp/cap_before.json" % (DATA, DATA), check=False)
    if "files 30 ocr_indexed 30 clip_indexed 30" in r.stdout:
        break
    time.sleep(5)
else: discard("pictures not indexed in 30 min: " + r.stdout)
r = dx("python /r5/waitidle.py 600")
log("indexed + idle: " + r.stdout.strip().replace("\n", " | "))
idle_at = float(r.stdout.split()[-1])
r = dx("python /r5/capture.py %s %s/r5tmp/cap_before.json" % (DATA, DATA))
log("capture before: " + r.stdout.strip())
cap_before_done = time.time()
txt = logs()
if "CLIP image encoder switched to ONNX" not in txt: discard("no 'CLIP image encoder switched to ONNX' line")
log("ONNX image encoder line present")

# 2. wait for both releases
ocr_t = clip_t = None
t0 = time.time()
while time.time() - t0 < 1500:
    txt = logs()
    ocr_t, _ = find(r"Releasing OCR engine", txt)
    clip_t, _ = find(r"Releasing SigLIP vision session", txt)
    if ocr_t and clip_t: break
    time.sleep(10)
else: discard("releases not seen: ocr=%s clip=%s" % (ocr_t, clip_t))
log("releases: OCR %.1f, image session %.1f (%.0f s apart); capture-before finished %.0f s before the OCR line" % (ocr_t, clip_t, clip_t - ocr_t, ocr_t - cap_before_done))
time.sleep(20)
txt = logs()
rel = [l for l in txt.splitlines() if re.search(r"Releasing|unloaded|Unloading|released", l) and "GET /health" not in l]
open(OUT + "/release_lines.txt", "w").write("\n".join(rel) + "\n")
log("release/unload lines: %d" % len(rel))
for l in rel: log("   " + l[:200])
if ocr_t - cap_before_done < 10: discard("capture-before too close to the OCR release")

# 3. reindex the same pictures
before = json.load(open("%s/%s/r5tmp/cap_before.json" % (VD, name)))
ids = [v["file_id"] for v in before.values()]
drive = urllib.parse.quote("テスト画像")
code = ("import urllib.request, json, sys\n"
        "ids=%r\nok=0\nfor i in ids:\n"
        " rq=urllib.request.Request('http://127.0.0.1:8100/files/%%s/reindex'%%i, data=json.dumps({'tasks':['ocr','clip']}).encode(), headers={'Content-Type':'application/json','X-Lit-Drive':%r}, method='POST')\n"
        " r=urllib.request.urlopen(rq, timeout=60); ok+=1\nprint('posted', ok)\n") % (ids, drive)
open(OUT + "/reindex_post.py", "w").write(code)
sh("docker cp %s/reindex_post.py %s:/tmp/reindex_post.py" % (OUT, C))
r = dx("python /tmp/reindex_post.py", check=False)
log("reindex: " + (r.stdout + r.stderr).strip()[-300:])
t_re = time.time()
time.sleep(8)
t0 = time.time()
while time.time() - t0 < 900:
    r = dx("python /r5/waitidle.py 900", check=False)
    if r.returncode == 0: break
else: discard("reindex not finished")
r = dx("python /r5/capture.py %s %s/r5tmp/cap_after.json" % (DATA, DATA))
log("capture after: " + r.stdout.strip() + " (reindex took ~%.0f s)" % (time.time() - t_re))
dx("sh -c 'python /r5/compare.py %s/r5tmp/cap_before.json %s/r5tmp/cap_after.json > %s/r5tmp/compare.txt'" % (DATA, DATA, DATA))

# 4. collect and stop
full = logs()
open(OUT + "/container.log", "w").write("\n".join(l for l in full.splitlines() if "GET /health" not in l) + "\n")
open(OUT + "/health_lines_count.txt", "w").write("%d\n" % sum(1 for l in full.splitlines() if "GET /health" in l))
for f in ("mon.jsonl", "probe.tsv", "cap_before.json", "cap_after.json", "compare.txt"):
    sh("cp %s/%s/r5tmp/%s %s/%s" % (VD, name, f, OUT, f))
open(OUT + "/meta.json", "w").write(json.dumps({"name": name, "arm": arm, "ocr_release_epoch": ocr_t, "clip_release_epoch": clip_t,
    "idle_at_epoch": idle_at, "capture_before_done_epoch": cap_before_done, "reindex_posted_epoch": t_re, "stop_epoch": time.time()}) + "\n")
stop()
log("DONE " + name)
