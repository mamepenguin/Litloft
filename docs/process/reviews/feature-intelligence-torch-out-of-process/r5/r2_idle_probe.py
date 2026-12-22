"""Idle-stop probe: restart the variant, 2 new pictures so a helper is alive and idle, then docker stop while sampling every 0.15 s
the helper process (state) and the python threads of PID 1 (count). usage: r2_idle_probe.py NAME START [EXTRA_YML]"""
import os, subprocess, sys, time
R5 = os.path.dirname(os.path.abspath(__file__)); C = "video_share-torch-out-intelligence-1"
VD = "/Users/libre/Sources/video_share-torch-out/.r5-stack/data/addons/intelligence/variants"
name, start = sys.argv[1], sys.argv[2]; extra = sys.argv[3] if len(sys.argv) > 3 else ""
L = f"{VD}/{name}/r5tmp"
sh = lambda *a: subprocess.run(a, cwd=R5, capture_output=True, text=True)
out = open(f"{L}/idleprobe-{start}.log", "w")
def say(s): out.write(s + "\n"); out.flush(); print(s, flush=True)
sh("./start_variant.sh", name, "onlong", extra)
for i in range(150):
    if sh("docker", "exec", C, "python", "-c", "import urllib.request;urllib.request.urlopen('http://127.0.0.1:8100/health',timeout=3)").returncode == 0: break
    time.sleep(2)
time.sleep(15); sh("docker", "exec", C, "python", "/r5/waitidle.py", "600")
n0 = (sh("docker", "logs", C).stdout + sh("docker", "logs", C).stderr).count("BLIP caption stored")
sh("./addpics.sh", start, "2")
for i in range(1200):
    t = sh("docker", "logs", C); 
    if (t.stdout + t.stderr).count("BLIP caption stored") >= n0 + 2: break
    time.sleep(0.25)
sh("docker", "exec", C, "python", "/r5/waitidle.py", "300"); time.sleep(6)
say("helper before the stop: [%s]" % sh("docker", "exec", C, "python", "/r5/helperpid.py").stdout.strip())
snippet = ("import os\nfor p in os.listdir('/proc'):\n"
           " if p.isdigit():\n"
           "  try: c=open(f'/proc/{p}/cmdline').read().replace('\\0',' ')\n"
           "  except Exception: continue\n"
           "  if 'app.helpers.blip' in c and '-c' not in c.split()[:2]:\n"
           "   st=open(f'/proc/{p}/stat').read(); print('helper',p,st[st.rfind(')')+2])\n"
           "print('threads1', len(os.listdir('/proc/1/task')))\n")
p = subprocess.Popen(["docker", "stop", C], cwd=R5, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
t0 = time.time()
while p.poll() is None:
    r = sh("docker", "exec", C, "python", "-c", snippet)
    if r.returncode == 0: say("+%.2f s: %s" % (time.time() - t0, r.stdout.replace("\n", " | ")))
    time.sleep(0.1)
say("docker stop finished after %.2f s" % (time.time() - t0))
