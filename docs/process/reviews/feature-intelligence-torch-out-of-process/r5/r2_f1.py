"""F1: docker stop right after the start, before the first caption was requested. usage: r2_f1.py NAME [EXTRA_YML] [TRIGGER_REGEX]
Starts a fresh container on a variant of base (48 new pictures pending), polls the log every 0.1 s for TRIGGER (default: Reconciliation complete),
then `docker stop` (default grace); during the stop samples the helper process every 0.25 s. Saves the timestamped log."""
import os, re, subprocess, sys, time
R5 = os.path.dirname(os.path.abspath(__file__)); C = "video_share-torch-out-intelligence-1"
VD = "/Users/libre/Sources/video_share-torch-out/.r5-stack/data/addons/intelligence/variants"
name = sys.argv[1]; extra = sys.argv[2] if len(sys.argv) > 2 else ""; trig = re.compile(sys.argv[3] if len(sys.argv) > 3 else "Reconciliation complete")
L = f"{VD}/{name}/r5tmp"
sh = lambda *a, **k: subprocess.run(a, cwd=R5, capture_output=True, text=True, **k)
if os.path.exists(f"{VD}/{name}"): sys.exit("exists")
sh("./mkvar.sh", name)
t_start = time.time(); sh("./start_variant.sh", name, os.environ.get("R2_CFG", "onlong"), extra)
out = open(f"{L}/f1.log", "w")
def say(s): out.write(s + "\n"); out.flush(); print(s, flush=True)
say("container started at %.2f" % t_start)
t_trig = None
while time.time() - t_start < 120:
    lg = sh("docker", "logs", "--tail", "60", C)
    txt = lg.stdout + lg.stderr
    if trig.search(txt): t_trig = time.time(); break
    time.sleep(0.1)
say("trigger seen at +%.2f s" % (t_trig - t_start))
n_cap_before = (sh("docker", "logs", C).stdout + sh("docker", "logs", C).stderr).count("BLIP caption stored")
hp = sh("docker", "exec", C, "python", "/r5/helperpid.py").stdout.strip()
say("at the stop request: captions stored %d, helper process [%s]" % (n_cap_before, hp))
p = subprocess.Popen(["docker", "stop", C], cwd=R5, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
t_stop = time.time(); samples = []
while p.poll() is None:
    r = sh("docker", "exec", C, "python", "/r5/helperpid.py")
    hp = r.stdout.strip()
    if r.returncode == 0: samples.append((round(time.time() - t_stop, 2), hp))
    time.sleep(0.2)
t_end = time.time()
say("docker stop request at %.2f, finished after %.2f s" % (t_stop, t_end - t_stop))
say("helper process seen during the stop: %s" % ([s for s in samples if s[1]] or "none (%d samples)" % len(samples)))
lg = sh("docker", "logs", "-t", C); open(f"{L}/container.log", "w").write(lg.stdout + lg.stderr)
vm = sh("docker", "run", "--rm", "--pid=host", "alpine:3", "ps", "-o", "pid,args").stdout.count("app.helpers.blip")
say("VM-wide helper processes after stop: %d; exit code %s" % (vm, sh("docker", "inspect", "-f", "{{.State.ExitCode}}", C).stdout.strip()))
