#!/bin/bash
# side check 2 (control): usage: r4_s2b.sh NAME K EXTRA MODE   MODE=afterpdf waits until no page-OCR job is running and 5 or more image OCR tasks wait
# usage: r4_s2.sh NAME [K=8]
source "$(dirname "$0")/lib.sh"; cd $R5
NAME=$1; K=${2:-8}; EXTRA=$3; MODE=$4; L=$VD/$NAME/r5tmp; LOG=$L/s2.log
[ -e $VD/$NAME ] && { echo "exists $NAME"; exit 1; }
./mkvar_from.sh $NAME s4base > /dev/null; mkdir -p $L
vmlist() { docker run --rm --pid=host alpine:3 ps -o pid,args 2>/dev/null | grep -c "app.helpers.blip"; }
./start_variant.sh $NAME offcfg $EXTRA >> $LOG 2>&1
waithealth; echo "health at $(ts)" >> $LOG
if [ "$MODE" = afterpdf ]; then docker exec $C python /r5/r4_wait_afterpdf.py >> $LOG; n=$(docker logs $C 2>&1 | grep -c "CLIP indexed")
else for i in $(seq 1 2400); do n=$(docker logs $C 2>&1 | grep -c "CLIP indexed"); [ "$n" -ge $K ] && break; sleep 0.1; done; fi
echo "CLIP indexed lines at trigger: $n; helper pid [$(hpid)]" >> $LOG
docker exec $C python /r5/r4_status_probe.py >> $LOG
a=$(python3 -c "import time;print(time.time())"); docker stop $C >> $LOG 2>&1; b=$(python3 -c "import time;print(time.time())")
echo "docker stop (default grace) took $(python3 -c "print(round($b-$a,2))") s" >> $LOG
docker logs -t $C > $L/container-stop.log 2>&1
echo "VM-wide helper processes after stop: $(vmlist)" >> $LOG
echo "exit status: $(docker inspect -f '{{.State.ExitCode}}' $C)" >> $LOG
./start_variant.sh $NAME offcfg $EXTRA >> $LOG 2>&1
waithealth; sleep 15
docker exec $C python /r5/waitidle.py 900 >> $LOG
sleep 10
docker exec $C python /r5/r4_state.py /intelligence-data/variants/$NAME/r5tmp/state_after.json '^(p4\d\d\.jpg|doc400\.pdf)$' >> $LOG
docker logs -t $C > $L/container-restart.log 2>&1
echo done >> $LOG
