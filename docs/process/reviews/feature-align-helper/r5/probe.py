"""Container-side /health probe. usage: probe.py OUT.tsv [interval=0.1]
One line per request on an absolute schedule: send time (epoch), response time (ms), status (or the error)."""
import http.client, sys, time
out = sys.argv[1]; iv = float(sys.argv[2]) if len(sys.argv) > 2 else 0.1
f = open(out, "a", buffering=1)
nxt = time.time()
while True:
    t0 = time.time(); p0 = time.perf_counter()
    try:
        c = http.client.HTTPConnection("127.0.0.1", 8100, timeout=60)
        c.request("GET", "/health"); r = c.getresponse(); r.read(); st = r.status; c.close()
    except Exception as e:
        st = type(e).__name__
    f.write("%.3f\t%.1f\t%s\n" % (t0, (time.perf_counter() - p0) * 1000, st))
    nxt += iv
    d = nxt - time.time()
    if d > 0: time.sleep(d)
    else: nxt = time.time()
