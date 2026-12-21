"""Container-side: processes in a process group, and zombies. usage: grp.py PGID"""
import os, sys
pg = int(sys.argv[1]); out = []; z = []
for p in os.listdir("/proc"):
    if not p.isdigit(): continue
    try: st = open(f"/proc/{p}/stat").read()
    except Exception: continue
    rp = st.rfind(")"); f = st[rp + 2:].split()
    if int(f[2]) == pg: out.append((int(p), st[st.find("(") + 1:rp], f[0]))
    if f[0] == "Z": z.append((int(p), st[st.find("(") + 1:rp]))
print("group", pg, "members", out, "zombies in container", z)
