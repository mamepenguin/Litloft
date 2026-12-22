"""Container-side: print the pid of the BLIP helper process (the python -m app.helpers.blip child), or nothing."""
import os
for p in os.listdir("/proc"):
    if p.isdigit():
        try: c = open(f"/proc/{p}/cmdline").read().replace("\0", " ")
        except Exception: continue
        if "app.helpers.blip" in c and "-c" not in c.split()[:2]:
            print(p); break
