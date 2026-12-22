# shared helpers for the R-5 scripts (source this)
C=video_share-torch-out-intelligence-1
R5=/Users/libre/Sources/video_share-torch-out/docs/process/reviews/feature-intelligence-torch-out-of-process/r5
VD=/Users/libre/Sources/video_share-torch-out/.r5-stack/data/addons/intelligence/variants
hpid() { docker exec $C python /r5/helperpid.py 2>/dev/null; }
ts() { date +%H:%M:%S; }
waithealth() { for i in $(seq 1 150); do docker exec $C python -c "import urllib.request;urllib.request.urlopen('http://127.0.0.1:8100/health',timeout=3)" >/dev/null 2>&1 && return 0; sleep 2; done; return 1; }
nstored() { docker logs $C 2>&1 | grep -c "BLIP caption stored"; }
