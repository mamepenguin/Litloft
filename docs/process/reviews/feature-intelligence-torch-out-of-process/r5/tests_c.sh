#!/bin/bash
# T4a the helper cannot start: BLIP model cache dir hidden, HF_HUB_OFFLINE=1. Container t3 on the state of t2.
source "$(dirname "$0")/lib.sh"; cd $R5
NAME=t3; L=$VD/$NAME/r5tmp; LOG=$L/tests_c.log
M=/Users/libre/Sources/video_share-torch-out/.r5-stack/data/addons/intelligence/models
[ -e $VD/$NAME ] || ./mkvar_from.sh $NAME t2
mv $M/models--Salesforce--blip-image-captioning-base $M/models--Salesforce--blip-image-captioning-base.r5hold
./start_variant.sh $NAME on extra-offline.yml >> $LOG 2>&1
waithealth; sleep 15
docker exec $C python /r5/waitidle.py 300 >> $LOG
docker exec -d $C python /r5/probe_loop.py /intelligence-data/variants/$NAME/r5tmp/probe.jsonl 1500
sleep 10
echo "== 20 pictures with the model unavailable at $(ts)" >> $LOG; ./addpics.sh 140 20 >> $LOG 2>&1
docker exec $C python /r5/waitidle.py 900 >> $LOG
echo "indexing idle at $(ts)" >> $LOG
docker logs $C 2>&1 | grep -E "BLIP helper|BLIP captioning" | cut -c1-260 >> $LOG
echo "== 4 more pictures inside the pause at $(ts)" >> $LOG; ./addpics.sh 160 4 >> $LOG 2>&1
sleep 30
docker exec $C python /r5/waitidle.py 300 >> $LOG
echo "helper pid during the pause: [$(hpid)]" >> $LOG
docker logs $C 2>&1 | grep -E "BLIP helper|BLIP captioning" | cut -c1-200 | tail -5 >> $LOG
mv $M/models--Salesforce--blip-image-captioning-base.r5hold $M/models--Salesforce--blip-image-captioning-base
echo "model restored at $(ts)" >> $LOG
docker exec $C python /r5/caps.py /intelligence-data/variants/$NAME/r5tmp/captions_4a_before.json "^p1([4-6]\d)\.jpg$" >> $LOG
echo done-phase1 >> $LOG
