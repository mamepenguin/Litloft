import re, time, sys
dur = float(sys.argv[1]); t0 = time.time()
while time.time() - t0 < dur:
    s = open("/proc/1/status").read()
    print("%6.1f VmRSS %d MiB  RssAnon %d MiB  libtorch %d" % (time.time() - t0, int(re.search(r"VmRSS:\s+(\d+)", s).group(1)) // 1024, int(re.search(r"RssAnon:\s+(\d+)", s).group(1)) // 1024, open("/proc/1/maps").read().count("libtorch")), flush=True)
    time.sleep(2)
