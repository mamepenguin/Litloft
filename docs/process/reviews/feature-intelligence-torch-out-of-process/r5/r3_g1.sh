#!/bin/bash
# G1 (round 3, on F6): the helper cannot start (BLIP model cache directory hidden, HF_HUB_OFFLINE=1). usage: r2_f6.sh NAME [EXTRA_YML_BESIDES_OFFLINE]
source "$(dirname "$0")/lib.sh"; cd $R5
NAME=$1; L=$VD/$NAME/r5tmp
M=/Users/libre/Sources/video_share-torch-out/.r5-stack/data/addons/intelligence/models
[ -e $VD/$NAME ] && { echo "exists $NAME"; exit 1; }
./mkvar.sh $NAME > /dev/null; mkdir -p $L; LOG=$L/f6.log
mv $M/models--Salesforce--blip-image-captioning-base $M/models--Salesforce--blip-image-captioning-base.r5hold
trap 'mv $M/models--Salesforce--blip-image-captioning-base.r5hold $M/models--Salesforce--blip-image-captioning-base 2>/dev/null' EXIT
./start_variant.sh $NAME on extra-offline.yml$2 >> $LOG 2>&1
waithealth; sleep 15
docker exec -d $C python /r5/probe_loop.py /intelligence-data/variants/$NAME/r5tmp/probe.jsonl 1500
docker exec $C python /r5/waitidle.py 900 >> $LOG
echo "indexing idle at $(ts)" >> $LOG
docker logs -t $C 2>&1 | grep -E "BLIP helper|BLIP captioning" | python3 $R5/r2_filter.py > $L/failed-start-lines.txt
cat $L/failed-start-lines.txt | cut -c1-330 >> $LOG
echo "== 4 more pictures inside the pause at $(ts)" >> $LOG; ./addpics.sh 350 4 >> $LOG 2>&1
sleep 30; docker exec $C python /r5/waitidle.py 300 >> $LOG
echo "helper pid during the pause: [$(hpid)]" >> $LOG
echo "BLIP helper lines now: $(docker logs $C 2>&1 | grep -c 'BLIP helper failed to start')" >> $LOG
mv $M/models--Salesforce--blip-image-captioning-base.r5hold $M/models--Salesforce--blip-image-captioning-base; trap - EXIT
echo "model restored at $(ts)" >> $LOG
docker exec $C python /r5/r2_state.py /intelligence-data/variants/$NAME/r5tmp/state_during.json '^p3[0-9]\d\.jpg$' >> $LOG
# wait for the end of the 5 minute pause (third failure + 300 s), then 3 pictures
T3=$(docker logs -t $C 2>&1 | grep "failed to start" | tail -1 | cut -d' ' -f1)
echo "third failure at $T3" >> $LOG
END=$(python3 -c "
import datetime,sys; t=datetime.datetime.fromisoformat('$T3'[:26]+'+00:00'); print(t.timestamp()+305)")
while [ $(python3 -c "import time;print(int(time.time()>$END))") = 0 ]; do sleep 5; done
echo "== 3 pictures after the pause at $(ts)" >> $LOG; ./addpics.sh 360 3 >> $LOG 2>&1
for i in $(seq 1 120); do P=$(hpid); [ -n "$P" ] && break; sleep 1; done
echo "helper after the pause: pid [$P] at $(ts)" >> $LOG
docker exec $C python /r5/waitidle.py 300 >> $LOG; sleep 5
docker exec $C python /r5/r2_state.py /intelligence-data/variants/$NAME/r5tmp/state_after_pause.json '^p36[0-2]\.jpg$' >> $LOG
docker logs -t $C 2>&1 | grep -E "BLIP helper" | python3 $R5/r2_filter.py > $L/helper-lines-all.txt
echo done >> $LOG
