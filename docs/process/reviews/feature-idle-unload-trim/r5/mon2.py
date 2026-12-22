"""Container-side sampler. usage: mon2.py OUT.jsonl [interval=1.0]
One JSON line per sample on an absolute 1 s schedule: epoch time, RssAnon / VmRSS / VmHWM of PID 1 in kB, cgroup memory.current in bytes."""
import json, re, sys, time
out = sys.argv[1]; iv = float(sys.argv[2]) if len(sys.argv) > 2 else 1.0
def kb(s, k):
    m = re.search(k + r":\s+(\d+) kB", s); return int(m.group(1)) if m else None
f = open(out, "a", buffering=1)
nxt = time.time()
while True:
    t = time.time()
    try: s = open("/proc/1/status").read()
    except Exception: s = ""
    try: cg = int(open("/sys/fs/cgroup/memory.current").read())
    except Exception: cg = None
    f.write(json.dumps({"t": round(t, 3), "RssAnon": kb(s, "RssAnon"), "VmRSS": kb(s, "VmRSS"), "VmHWM": kb(s, "VmHWM"), "cg": cg}) + "\n")
    nxt += iv
    d = nxt - time.time()
    if d > 0: time.sleep(d)
    else: nxt = time.time()
