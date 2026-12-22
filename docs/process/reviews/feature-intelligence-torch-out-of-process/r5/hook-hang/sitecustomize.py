# Diagnostic only: in the BLIP helper process (command line contains app.helpers.blip) the first import of torch never returns.
import sys, time
try:
    _cmd = open("/proc/self/cmdline", "rb").read()
except Exception:
    _cmd = b""
if b"app.helpers.blip" in _cmd:
    class _Hang:
        def find_spec(self, name, path=None, target=None):
            if name == "torch":
                sys.stderr.write("R5-HANG import of torch blocks here\n"); sys.stderr.flush()
                time.sleep(100000)
            return None
    sys.meta_path.insert(0, _Hang())
