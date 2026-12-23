#!/usr/bin/env python3
"""usage: run_one.py NAME ARM(A|B) [MODE=normal|warm|nohelper] [BASE=base]
A fresh data variant (a copy-on-write copy of variants/BASE), a fresh container on this arm's app/ tree, the sampler and the /health probe
started inside it as soon as it exists, drive_run.py inside it; waits for DONE; copies the evidence out; removes the container by its exact name."""
import json, os, shutil, subprocess, sys, time, gzip
W = "/Users/libre/Sources/video_share-align-helper"; R5 = W + "/docs/process/reviews/feature-align-helper/r5"
SCR = "/private/tmp/claude-502/s/345381977866/scratchpad"; C = "video_share-align-helper-intelligence-1"
VD = W + "/.r5-stack/data/addons/intelligence/variants"
NAME, ARM = sys.argv[1], sys.argv[2]; MODE = sys.argv[3] if len(sys.argv) > 3 else "normal"; BASE = sys.argv[4] if len(sys.argv) > 4 else ("warm2" if MODE != "warm" else "")
SUB = os.environ.get("R5_SUB", "out"); OUT = f"{R5}/{SUB}/{NAME}"; os.makedirs(OUT, exist_ok=True)
def sh(cmd, env=None, check=True, **kw):
    e = dict(os.environ); e.update(env or {})
    return subprocess.run(cmd, shell=isinstance(cmd, str), env=e, check=check, capture_output=True, text=True, **kw)
def dx(*a, **kw): return subprocess.run(["docker", "exec", *a], capture_output=True, text=True, **kw)
def log(*a): print(time.strftime("%H:%M:%S"), *a, flush=True)
env = {"R5_APP": f"{SCR}/arm{ARM}/app", "R5_DATA": f"/intelligence-data/variants/{NAME}", "R5_CFG": "/intelligence-data/r5cfg/r5.yml", "R5_OUT": f"/intelligence-data/variants/{NAME}/r5tmp"}
if MODE == "nohelper": env["R5_NOWHISPERX"] = "1"
if os.environ.get("R5_TRACE_IMPORT"): env["R5_TRACE_IMPORT"] = "1"
log("variant", NAME, "arm", ARM, "mode", MODE, "base", BASE or "-")
sh([f"{R5}/mkvar.sh", NAME] + ([BASE] if BASE else []))
t_up = time.time()
r = sh([f"{R5}/stack.sh", "up", "-d", "--force-recreate", "--no-deps", "intelligence"], env=env, check=False)
log("up rc", r.returncode, r.stderr.strip().splitlines()[-1:] )
for i in range(120):
    if dx(C, "true").returncode == 0: break
    time.sleep(1)
tmp = f"/intelligence-data/variants/{NAME}/r5tmp"
for cmd in (f"python /r5/mon3.py {tmp}/mon.jsonl 1.0", f"python /r5/probe.py {tmp}/probe.tsv 0.1"):
    subprocess.run(["docker", "exec", "-d", C, "sh", "-c", cmd + f" >> {tmp}/sampler.err 2>&1"], check=True)
drv = "drive_run.py" if MODE in ("normal", "warm") else "drive_nohelper.py"
subprocess.run(["docker", "exec", "-d", C, "sh", "-c", f"python /r5/{drv} {MODE} > {tmp}/drive.log 2>&1"], check=True)
log("driver started", round(time.time() - t_up), "s after up")
t0 = time.time(); limit = float(os.environ.get("R5_LIMIT", 4800))
while time.time() - t0 < limit:
    if dx(C, "test", "-f", f"{tmp}/DONE").returncode == 0: break
    if dx(C, "true").returncode != 0: log("container gone"); break
    time.sleep(20)
else: log("TIMEOUT")
t_end = time.time(); log("done after", round(t_end - t_up), "s")
if ARM == "A" and MODE in ("normal", "warm"):
    r = dx("-w", "/app", C, "python", "/r5/a_inproc_align.py", f"{tmp}/cap_final.json", f"{tmp}/a_inproc.json")
    log("a_inproc rc", r.returncode, (r.stdout + r.stderr)[-300:])
sh(f"docker logs {C} > {SCR}/r5logs234/{SUB}_{NAME}.container.log 2>&1", check=False)
vt = f"{VD}/{NAME}/r5tmp"
for f in os.listdir(vt):
    src = f"{vt}/{f}"
    if f in ("mon.jsonl", "probe.tsv"):
        with open(src, "rb") as a, gzip.open(f"{OUT}/{f}.gz", "wb") as b: shutil.copyfileobj(a, b)
    elif f.endswith((".json", ".jsonl", ".log", ".err")) or f == "DONE": shutil.copy(src, f"{OUT}/{f}")
stub = f"{W}/.r5-stack/stublog/stub.jsonl"
if os.path.exists(stub):
    with open(f"{OUT}/stub.jsonl", "w") as o:
        for line in open(stub):
            try: t = json.loads(line)["t_recv"]
            except Exception: continue
            if t_up - 5 <= t <= t_end + 5: o.write(line)
json.dump({"name": NAME, "arm": ARM, "mode": MODE, "t_up": t_up, "t_end": t_end, "app_tree": env["R5_APP"]}, open(f"{OUT}/meta.json", "w"))
if os.environ.get("R5_KEEP") != "1": sh(["docker", "rm", "-f", C], check=False)
log("collected", OUT)
