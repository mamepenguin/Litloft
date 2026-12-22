"""Container-side: PID 1 memory, libtorch/onnxruntime mappings, torch in sys.modules is not visible from outside, so maps only. Prints one JSON line."""
import json, re, os
def kb(s, k):
    m = re.search(k + r":\s+(\d+) kB", s); return int(m.group(1)) // 1024
s = open("/proc/1/status").read(); maps = open("/proc/1/maps").read()
cg = {k: int(open("/sys/fs/cgroup/" + k).read()) // 1048576 for k in ("memory.current", "memory.peak")}
procs = []
for p in os.listdir("/proc"):
    if p.isdigit():
        try: procs.append((int(p), open(f"/proc/{p}/cmdline").read().replace("\0", " ")[:100]))
        except Exception: pass
print(json.dumps({"VmRSS": kb(s, "VmRSS"), "RssAnon": kb(s, "RssAnon"), "RssFile": kb(s, "RssFile"), "VmHWM": kb(s, "VmHWM"),
    "libtorch_maps": maps.count("libtorch"), "torch_dir_maps": maps.count("/torch/"), "onnxruntime_maps": maps.count("onnxruntime"),
    "transformers_dir_maps": maps.count("transformers"), "cgroup": cg, "helper_procs": [p for p in procs if "app.helpers" in p[1]]}))
