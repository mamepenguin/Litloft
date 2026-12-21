"""Poll /proc for the ONNX build children (peak VmHWM per child), the server's own RSS and /health + a CLIP-free /search every 1.5 s.
usage: python3 mon2.py SECONDS [port]   (inside the intelligence container)"""
import os, re, sys, time, json, threading, urllib.request, urllib.parse
DUR = float(sys.argv[1]); PORT = sys.argv[2] if len(sys.argv) > 2 else "8100"
t0 = time.time(); best = {}; lat = []; server = []
def monitor():
    while time.time() - t0 < DUR:
        for p in os.listdir("/proc"):
            if not p.isdigit(): continue
            try: c = open(f"/proc/{p}/cmdline", "rb").read().replace(b"\0", b" ").decode()
            except Exception: continue
            if "app.encoders.build" in c and "-c" not in c.split()[:2]:
                try: s = open(f"/proc/{p}/status").read()
                except Exception: continue
                hwm = int(re.search(r"VmHWM:\s+(\d+)", s).group(1))
                part = re.search(r"--part (\S+)", c)
                b = best.setdefault(p, {"part": part.group(1) if part else "?", "first": time.time() - t0, "hwm_kb": 0})
                b["hwm_kb"] = max(b["hwm_kb"], hwm); b["last"] = time.time() - t0
        try:
            s = open("/proc/1/status").read()
            server.append((round(time.time() - t0, 1), int(re.search(r"VmRSS:\s+(\d+)", s).group(1)) // 1024))
        except Exception: pass
        time.sleep(0.3)
def queries():
    while time.time() - t0 < DUR:
        try:
            urllib.request.urlopen(f"http://127.0.0.1:{PORT}/health", timeout=2).read(); break
        except Exception: time.sleep(0.3)
    print("health ok at t=%.1f" % (time.time() - t0), flush=True)
    qs = ["猫が走っている", "プログラミングの勉強方法", "旅行の思い出", "仕事が辛い"]
    i = 0
    while time.time() - t0 < DUR:
        q = qs[i % 4]; i += 1
        req = urllib.request.Request(f"http://127.0.0.1:{PORT}/search?q=" + urllib.parse.quote(q) + "&limit=10", headers={"X-Lit-Drive": urllib.parse.quote("動画")})
        a = time.time()
        try:
            urllib.request.urlopen(req, timeout=120).read(); ok = True
        except Exception as e: ok = str(e)
        lat.append((round(a - t0, 1), round(time.time() - a, 3), ok)); time.sleep(1.5)
th = [threading.Thread(target=monitor), threading.Thread(target=queries)]
[t.start() for t in th]; [t.join() for t in th]
print("children:", json.dumps({k: {"part": v["part"], "first_s": round(v["first"], 1), "last_s": round(v["last"], 1), "peak_MiB": round(v["hwm_kb"] / 1024)} for k, v in best.items()}, ensure_ascii=False))
print("requests:", len(lat), "max latency", max((l[1] for l in lat), default=None), "all ok", all(l[2] is True for l in lat))
print("latency timeline (t, secs):", [(l[0], l[1]) for l in lat])
print("server RSS MiB timeline (t, MiB) every ~3 s:", server[::10])
