import os, time, re, json, urllib.request, urllib.parse, threading
t0 = time.time(); best = {}; lat = []
def monitor():
    while time.time() - t0 < 200:
        for p in os.listdir("/proc"):
            if not p.isdigit(): continue
            try: c = open(f"/proc/{p}/cmdline", "rb").read().replace(b"\0", b" ").decode()
            except Exception: continue
            if "-m app.encoders.build" in c and "python3 -" not in c:
                try: s = open(f"/proc/{p}/status").read()
                except Exception: continue
                hwm = int(re.search(r"VmHWM:\s+(\d+)", s).group(1)); best.setdefault(p, [time.time()-t0, 0]); best[p][1] = max(best[p][1], hwm); best[p].append(time.time()-t0)
        time.sleep(0.3)
def queries():
    while time.time() - t0 < 200:
        try:
            urllib.request.urlopen("http://127.0.0.1:8100/health", timeout=2).read(); break
        except Exception: time.sleep(0.3)
    print("health ok at t=%.1f" % (time.time() - t0), flush=True)
    qs = ["猫が走っている", "プログラミングの勉強方法", "旅行の思い出", "仕事が辛い"]
    i = 0
    while time.time() - t0 < 200:
        q = qs[i % 4]; i += 1
        req = urllib.request.Request("http://127.0.0.1:8100/search?q=" + urllib.parse.quote(q) + "&limit=10", headers={"X-Lit-Drive": urllib.parse.quote("動画")})
        a = time.time()
        try:
            urllib.request.urlopen(req, timeout=120).read(); ok = True
        except Exception as e: ok = str(e)
        lat.append((round(a - t0, 1), round(time.time() - a, 3), ok)); time.sleep(1.5)
th = [threading.Thread(target=monitor), threading.Thread(target=queries)]
[t.start() for t in th]; [t.join() for t in th]
print("child:", {k: (round(v[0],1), round(v[1]/1024), round(v[-1],1)) for k, v in best.items()})
print("requests:", len(lat), "max latency", max(l[1] for l in lat), "all ok", all(l[2] is True for l in lat))
print("latency timeline (t, secs):", [(l[0], l[1]) for l in lat])
