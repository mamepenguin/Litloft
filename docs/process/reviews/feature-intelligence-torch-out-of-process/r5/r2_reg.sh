#!/bin/bash
# Regression pass: a fresh container on base (48 new pictures pending), blip_idle_unload 20, monitor 1 s, probe 0.5 s, until idle and the helper is gone.
# usage: r2_reg.sh NAME [EXTRA_YML]
source "$(dirname "$0")/lib.sh"; cd $R5
NAME=$1; EXTRA=$2; L=$VD/$NAME/r5tmp
[ -e $VD/$NAME ] && { echo "exists $NAME"; exit 1; }
./mkvar.sh $NAME > /dev/null; mkdir -p $L; LOG=$L/reg.log
./start_variant.sh $NAME on $EXTRA >> $LOG 2>&1
waithealth; echo "health at $(ts)" >> $LOG
docker exec -d $C python /r5/probe_loop.py /intelligence-data/variants/$NAME/r5tmp/probe.jsonl 1500
sleep 20
docker exec $C python /r5/waitidle.py 1200 >> $LOG
echo "idle at $(ts)" >> $LOG
for i in $(seq 1 200); do [ -z "$(hpid)" ] && break; sleep 1; done
echo "helper gone (or never there) at $(ts); hpid [$(hpid)]" >> $LOG
sleep 5
docker exec $C python /r5/r2_state.py /intelligence-data/variants/$NAME/r5tmp/state.json >> $LOG
docker logs -t $C 2>&1 | grep -E "BLIP helper|Unloading BLIP|BLIP captioning|BLIP model" | python3 $R5/r2_filter.py > $L/helper-lines.txt
docker logs -t $C > $L/container.log 2>&1
python3 summ.py $L/mon.jsonl > $L/summary.txt; cat $L/summary.txt >> $LOG
echo done >> $LOG
