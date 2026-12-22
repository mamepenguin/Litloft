"""F4: the helper's import of torch never returns (extra-hang.yml). usage: r2_f4.py NAME [EXTRA_YML_BESIDES_HANG] [OBSERVE_SECONDS=200]
Fresh container on base (48 pictures pending). Samples the helper process every 1 s and looks for the manager's deadline line. Writes f4.log."""
import os, subprocess, sys, time
R5 = os.path.dirname(os.path.abspath(__file__)); C = "video_share-torch-out-intelligence-1"
VD = "/Users/libre/Sources/video_share-torch-out/.r5-stack/data/addons/intelligence/variants"
name = sys.argv[1]; extra = sys.argv[2] if len(sys.argv) > 2 else ""; obs = float(sys.argv[3]) if len(sys.argv) > 3 else 200
L = f"{VD}/{name}/r5tmp"
sh = lambda *a: subprocess.run(a, cwd=R5, capture_output=True, text=True)
if os.path.exists(f"{VD}/{name}"): sys.exit("exists")
sh("./mkvar.sh", name)
os.makedirs(L, exist_ok=True)
out = open(f"{L}/f4.log", "w")
def say(s): out.write(s + "\n"); out.flush(); print(s, flush=True)
sh("./start_variant.sh", name, "on", "extra-hang.yml" + (":" + extra if extra else ""))
t0 = time.time(); first = None; gone = None; deadline_line = None; seen_pids = set()
while time.time() - t0 < obs + 60:
    r = sh("docker", "exec", C, "python", "/r5/helperpid.py"); hp = r.stdout.strip()
    if hp:
        if first is None: first = time.time(); say("helper pid %s first seen at +%.1f s" % (hp, first - t0))
        seen_pids.add(hp); gone = None
    elif first is not None and gone is None: gone = time.time(); say("helper process gone at +%.1f s (%.1f s after first seen)" % (gone - t0, gone - first))
    lg = sh("docker", "logs", "-t", C); txt = lg.stdout + lg.stderr
    for l in txt.splitlines():
        if "BLIP helper" in l and ("failed to start" in l or "ready" in l) and l not in (deadline_line or ""):
            deadline_line = (deadline_line or "") + l + "\n"; say("log: " + l[:230])
    if first and time.time() - first > obs: break
    time.sleep(1)
say("helper pids seen: %s" % sorted(seen_pids))
lg = sh("docker", "logs", "-t", C); open(f"{L}/container.log", "w").write(lg.stdout + lg.stderr)
r = sh("docker", "exec", C, "python", "-c", "import urllib.request;print(urllib.request.urlopen('http://127.0.0.1:8100/health',timeout=5).status)")
say("health: %s" % r.stdout.strip())
