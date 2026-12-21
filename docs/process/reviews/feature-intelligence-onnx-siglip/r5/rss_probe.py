"""Server-level memory: PID 1 of the container, after startup settle, one text query, one CLIP query.
usage: rss_probe.py LABEL   (container; the server has been started with the config under test, queue paused by pause_asap.py)"""
import json, re, sys, time, urllib.request, urllib.parse, random
label = sys.argv[1]
def st():
    s = open("/proc/1/status").read(); g = lambda k: int(re.search(k + r":\s+(\d+)", s).group(1)) // 1024
    maps = open("/proc/1/maps").read()
    return {"VmRSS_MiB": g("VmRSS"), "RssAnon_MiB": g("RssAnon"), "RssFile_MiB": g("RssFile"), "VmHWM_MiB": g("VmHWM"),
            "libtorch_maps": maps.count("libtorch"), "onnxruntime_maps": maps.count("onnxruntime"), "torch_python_maps": maps.count("/torch/")}
def get(path, drive, **p):
    req = urllib.request.Request("http://127.0.0.1:8100" + path + "?" + urllib.parse.urlencode(p), headers={"X-Lit-Drive": urllib.parse.quote(drive)})
    t = time.time()
    with urllib.request.urlopen(req, timeout=300) as r: r.read()
    return round(time.time() - t, 3)
out = {"label": label}
while True:
    try: urllib.request.urlopen("http://127.0.0.1:8100/health", timeout=2).read(); break
    except Exception: time.sleep(0.5)
time.sleep(25)
out["idle_after_start"] = st()
tag = str(random.randint(1000, 9999))
out["text_query_secs"] = get("/search", "動画", q="旅行の思い出と写真 " + tag, limit=10)
time.sleep(3); out["after_text_query"] = st()
out["clip_query_secs"] = get("/search/images", "動画", q="a cat walking on a street " + tag, limit=10)
time.sleep(3); out["after_clip_query"] = st()
out["clip_query2_secs"] = get("/search/scene-segments", "動画", q="夕焼けの海岸 " + tag, limit=10)
time.sleep(5); out["settled"] = st()
print(json.dumps(out, ensure_ascii=False))
