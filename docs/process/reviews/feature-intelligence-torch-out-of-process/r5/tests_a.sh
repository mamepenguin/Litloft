#!/bin/bash
# T3 idle exit and restart, T6 event loop, T7 environment. Container t1 on the state of runB, blip_idle_unload 20.
source "$(dirname "$0")/lib.sh"; cd $R5
NAME=t1; L=$VD/$NAME/r5tmp; LOG=$L/tests_a.log
[ -e $VD/$NAME ] || ./mkvar_from.sh $NAME runB
./start_variant.sh $NAME on >> $LOG 2>&1
waithealth; sleep 15
docker exec $C python /r5/waitidle.py 300 >> $LOG
docker exec -d $C python /r5/probe_loop.py /intelligence-data/variants/$NAME/r5tmp/probe.jsonl 900
sleep 10
echo "== batch 1 (3 pictures) at $(ts)" >> $LOG; ./addpics.sh 100 3 >> $LOG 2>&1
for i in $(seq 1 120); do P=$(hpid); [ -n "$P" ] && break; sleep 1; done
echo "helper first seen: pid $P at $(ts)" >> $LOG
sleep 12
echo "== envcheck at $(ts)" >> $LOG; docker exec $C python /r5/envcheck.py > $L/envcheck.json 2>&1; cat $L/envcheck.json | head -5 >> $LOG
PG=$(docker exec $C python -c "import os;print(os.getpgid($P))" 2>/dev/null); echo "pgid $PG" >> $LOG
docker exec $C python /r5/waitidle.py 300 >> $LOG
echo "waiting for helper exit, last caption stored count $(nstored) at $(ts)" >> $LOG
for i in $(seq 1 200); do [ -z "$(hpid)" ] && break; sleep 1; done
echo "helper gone at $(ts)" >> $LOG
docker exec $C python /r5/pgrp.py $PG >> $LOG
docker exec $C python /r5/caps.py $L/captions_after_batch1.json "^p10[0-2]\.jpg$" >> $LOG
echo "== batch 2 (3 pictures) at $(ts)" >> $LOG; ./addpics.sh 103 3 >> $LOG 2>&1
for i in $(seq 1 120); do P2=$(hpid); [ -n "$P2" ] && break; sleep 1; done
echo "second helper first seen: pid $P2 at $(ts) (first was $P)" >> $LOG
docker exec $C python /r5/waitidle.py 300 >> $LOG
sleep 5
docker exec $C python /r5/caps.py $L/captions_after_batch2.json "^p10[0-5]\.jpg$" >> $LOG
for i in $(seq 1 200); do [ -z "$(hpid)" ] && break; sleep 1; done
echo "second helper gone at $(ts)" >> $LOG
docker exec $C python /r5/pgrp.py $P2 >> $LOG
sleep 20
docker logs $C > $L/container.log 2>&1
echo done >> $LOG
