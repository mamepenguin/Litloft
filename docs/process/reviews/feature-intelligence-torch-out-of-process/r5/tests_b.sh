#!/bin/bash
# T4b kill -9 the helper mid-caption, T4c kill -9 while idle. Container t2 on the state of t1, blip_idle_unload 600.
source "$(dirname "$0")/lib.sh"; cd $R5
NAME=${1:-t2}; L=$VD/$NAME/r5tmp; LOG=$L/tests_b.log
[ -e $VD/$NAME ] || ./mkvar_from.sh $NAME ${2:-t1}
./start_variant.sh $NAME onlong >> $LOG 2>&1
waithealth; sleep 15
docker exec $C python /r5/waitidle.py 300 >> $LOG
docker exec -d $C python /r5/probe_loop.py /intelligence-data/variants/$NAME/r5tmp/probe.jsonl 900
sleep 10
N0=$(nstored); echo "== T4b: 20 pictures at $(ts), stored count before $N0" >> $LOG; ./addpics.sh 200 20 >> $LOG 2>&1
for i in $(seq 1 400); do n=$(nstored); [ "$n" -ge $((N0+4)) ] && break; sleep 0.5; done
P=$(hpid); echo "stored=$n helper pid $P: kill -9 at $(ts)" >> $LOG
docker exec $C python -c "import os,signal;os.kill($P,signal.SIGKILL)"
for i in $(seq 1 60); do P2=$(hpid); [ -n "$P2" ] && [ "$P2" != "$P" ] && break; sleep 1; done
echo "new helper pid after kill: $P2 at $(ts)" >> $LOG
docker exec $C python /r5/waitidle.py 600 >> $LOG
sleep 5
docker exec $C python /r5/caps.py /intelligence-data/variants/$NAME/r5tmp/captions_4b.json "^p2(0\d|1\d)\.jpg$" >> $LOG
docker exec $C python -c "
import json,urllib.request
print('health', urllib.request.urlopen('http://127.0.0.1:8100/health',timeout=5).status)" >> $LOG
echo "== T4c: kill -9 the idle helper at $(ts)" >> $LOG
P3=$(hpid); echo "idle helper pid $P3" >> $LOG; docker exec $C python -c "import os,signal;os.kill($P3,signal.SIGKILL)"; sleep 3
docker exec $C python /r5/pgrp.py $P3 >> $LOG
echo "helper after kill (should be none): [$(hpid)]" >> $LOG
./addpics.sh 230 2 >> $LOG 2>&1
for i in $(seq 1 120); do P4=$(hpid); [ -n "$P4" ] && break; sleep 1; done
echo "helper after the next pictures: pid $P4 at $(ts)" >> $LOG
docker exec $C python /r5/waitidle.py 300 >> $LOG; sleep 5
docker exec $C python /r5/caps.py /intelligence-data/variants/$NAME/r5tmp/captions_4c.json "^p23[01]\.jpg$" >> $LOG
docker logs $C > $L/container.log 2>&1
echo done >> $LOG
