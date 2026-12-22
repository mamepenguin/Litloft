#!/bin/bash
# usage: run_set.sh NAME CFG [EXTRA]   start on a fresh variant, wait until the new files are indexed, wait SETTLE s (default 200), record, save the log, stop
cd "$(dirname "$0")"
NAME=$1; CFG=$2; EXTRA=$3; SETTLE=${SETTLE:-200}
C=video_share-torch-out-intelligence-1
V=/Users/libre/Sources/video_share-torch-out/.r5-stack/data/addons/intelligence/variants/$NAME
./start_variant.sh $NAME $CFG $EXTRA
for i in $(seq 1 120); do docker exec $C python -c "import urllib.request;urllib.request.urlopen('http://127.0.0.1:8100/health',timeout=3)" >/dev/null 2>&1 && break; sleep 2; done
sleep 20
docker exec $C python /r5/waitidle.py 1200 | tee $V/r5tmp/waitidle.txt
date +%H:%M:%S > $V/r5tmp/idle_at.txt
sleep $SETTLE
docker exec $C python /r5/final.py | tee $V/r5tmp/final.json
docker exec $C python /r5/caps.py /intelligence-data/variants/$NAME/r5tmp/captions.json | tee $V/r5tmp/caps.txt
docker logs $C > $V/r5tmp/container.log 2>&1
python3 summ.py $V/r5tmp/mon.jsonl > $V/r5tmp/summary.txt; cat $V/r5tmp/summary.txt
R5_DATA=/intelligence-data/variants/$NAME R5_CFG=/intelligence-data/r5cfg/$CFG.yml ./stack.sh stop intelligence >/dev/null 2>&1
echo done $NAME
