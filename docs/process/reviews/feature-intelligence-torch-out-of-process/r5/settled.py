"""Settled-window statistics from mon.jsonl files. usage: settled.py WINDOW_S file...   (the last WINDOW_S seconds of each file)"""
import json, statistics as st, sys
w = float(sys.argv[1])
for p in sys.argv[2:]:
    rows = [json.loads(l) for l in open(p)]
    end = rows[-1]["rel"]; win = [r for r in rows if r["rel"] >= end - w]
    f = lambda k: (min(r[k] for r in win), round(st.mean(r[k] for r in win)), max(r[k] for r in win))
    print(p.split("/variants/")[1].split("/")[0], "last %.0f s (%d samples): VmRSS min/mean/max %s  RssAnon %s  RssFile %s  VmHWM(last) %s  cg_current %s  libtorch max %s" % (
        w, len(win), f("VmRSS"), f("RssAnon"), f("RssFile"), win[-1]["VmHWM"], f("cg_current"), max(r["libtorch"] for r in win)))
