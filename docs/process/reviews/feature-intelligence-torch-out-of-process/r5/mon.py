"""Container-side monitor. usage: mon.py OUT.jsonl [interval=1.0] [duration=86400]
One JSON line per sample: PID 1 memory (MiB), libtorch mappings in PID 1, cgroup memory.current / memory.peak (MiB),
every process whose command line contains app.helpers.blip (pid, ppid, pgid, state, VmRSS, VmHWM in MiB), zombies, process count."""
import json, os, re, sys, time
out, iv, dur = sys.argv[1], float(sys.argv[2]) if len(sys.argv) > 2 else 1.0, float(sys.argv[3]) if len(sys.argv) > 3 else 86400
def kb(s, k):
    m = re.search(k + r":\s+(\d+) kB", s); return int(m.group(1)) // 1024 if m else None
def rd(p):
    try: return open(p).read()
    except Exception: return ""
t0 = time.time(); f = open(out, "a", buffering=1)
while time.time() - t0 < dur:
    s = rd("/proc/1/status")
    row = {"t": round(time.time(), 2), "rel": round(time.time() - t0, 1), "VmRSS": kb(s, "VmRSS"), "RssAnon": kb(s, "RssAnon"), "RssFile": kb(s, "RssFile"), "VmHWM": kb(s, "VmHWM"),
           "libtorch": rd("/proc/1/maps").count("libtorch"), "threads": int(re.search(r"Threads:\s+(\d+)", s).group(1)) if s else None}
    for k in ("memory.current", "memory.peak"):
        v = rd("/sys/fs/cgroup/" + k).strip()
        row[k.replace("memory.", "cg_")] = int(v) // 1048576 if v else None
    helpers, zombies, n = [], [], 0
    for p in os.listdir("/proc"):
        if not p.isdigit(): continue
        n += 1
        st = rd(f"/proc/{p}/stat")
        if not st: continue
        rp = st.rfind(")"); fields = st[rp + 2:].split()
        state, ppid, pgid = fields[0], int(fields[1]), int(fields[2])
        if state == "Z": zombies.append({"pid": int(p), "comm": st[st.find("(") + 1:rp], "ppid": ppid})
        cmd = rd(f"/proc/{p}/cmdline").replace("\0", " ")
        if "app.helpers.blip" in cmd and "-c" not in cmd.split()[:2]:
            ps = rd(f"/proc/{p}/status")
            helpers.append({"pid": int(p), "ppid": ppid, "pgid": pgid, "state": state, "rss": kb(ps, "VmRSS"), "hwm": kb(ps, "VmHWM")})
    row["helpers"] = helpers; row["zombies"] = zombies; row["nproc"] = n
    f.write(json.dumps(row) + "\n")
    time.sleep(iv)
