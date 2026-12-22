# shared helpers (source this)
C=video_share-idle-trim-intelligence-1
W=/Users/libre/Sources/video_share-idle-trim
R5=$W/docs/process/reviews/feature-idle-unload-trim/r5
VD=$W/.r5-stack/data/addons/intelligence/variants
SCR=/private/tmp/claude-502/s/345381977866/scratchpad
arm_app() { case $1 in A) echo $SCR/armA/app;; B) echo $SCR/armB/app;; esac; }
ts() { date +%H:%M:%S; }
waithealth() { for i in $(seq 1 180); do docker exec $C python -c "import urllib.request;urllib.request.urlopen('http://127.0.0.1:8100/health',timeout=3)" >/dev/null 2>&1 && return 0; sleep 2; done; return 1; }
