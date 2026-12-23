"""Container-side sampler. usage: mon3.py OUT.jsonl [interval=1.0]
One JSON line per sample on an absolute schedule: epoch time; RssAnon, RssFile, VmRSS, VmHWM of PID 1 (kB); number of libtorch
mappings in PID 1; cgroup memory.current (bytes); every process whose command line has app.helpers.align (pid, ppid, state, VmRSS, VmHWM kB);
zombie count; process count."""
import json, os, re, sys, time
out = sys.argv[1]; iv = float(sys.argv[2]) if len(sys.argv) > 2 else 1.0
def rd(p):
    try:
        with open(p) as f: return f.read()
    except Exception: return ""
def kb(s, k):
    m = re.search(k + r":\s+(\d+) kB", s); return int(m.group(1)) if m else None
f = open(out, "a", buffering=1); nxt = time.time()
while True:
    t = time.time(); s = rd("/proc/1/status")
    row = {"t": round(t, 3), "RssAnon": kb(s, "RssAnon"), "RssFile": kb(s, "RssFile"), "VmRSS": kb(s, "VmRSS"), "VmHWM": kb(s, "VmHWM"),
           "libtorch": rd("/proc/1/maps").count("libtorch")}
    try: row["cg"] = int(rd("/sys/fs/cgroup/memory.current"))
    except Exception: row["cg"] = None
    helpers, z, n = [], 0, 0
    for p in os.listdir("/proc"):
        if not p.isdigit(): continue
        n += 1
        st = rd("/proc/%s/stat" % p)
        if not st: continue
        rp = st.rfind(")"); fl = st[rp + 2:].split()
        if fl[0] == "Z": z += 1
        if p == "1": continue
        cmd = rd("/proc/%s/cmdline" % p).replace("\0", " ")
        if "app.helpers.align" in cmd and "-c" not in cmd.split()[:2]:
            ps = rd("/proc/%s/status" % p)
            helpers.append({"pid": int(p), "ppid": int(fl[1]), "state": fl[0], "rss": kb(ps, "VmRSS"), "hwm": kb(ps, "VmHWM")})
    row["helpers"] = helpers; row["zombies"] = z; row["nproc"] = n
    f.write(json.dumps(row) + "\n")
    nxt += iv; d = nxt - time.time()
    if d > 0: time.sleep(d)
    else: nxt = time.time()
