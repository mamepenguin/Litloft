#!/bin/bash
# F2: docker stop mid-batch with BLIP on and 48 new pictures pending. usage: r2_f2.sh NAME [EXTRA_YML] [STOP_AFTER=8]
source "$(dirname "$0")/lib.sh"; cd $R5
NAME=$1; EXTRA=$2; K=${3:-8}; L=$VD/$NAME/r5tmp; LOG=$L/f2.log
[ -e $VD/$NAME ] && { echo "exists $NAME"; exit 1; }
./mkvar.sh $NAME > /dev/null
vmlist() { docker run --rm --pid=host alpine:3 ps -o pid,args 2>/dev/null | grep -c "app.helpers.blip"; }
./start_variant.sh $NAME onlong $EXTRA >> $LOG 2>&1
waithealth; echo "health at $(ts)" >> $LOG
for i in $(seq 1 1200); do n=$(nstored); [ "$n" -ge $K ] && break; sleep 0.25; done
docker exec $C python /r5/r2_state.py /intelligence-data/variants/$NAME/r5tmp/state_before.json >> $LOG
echo "stored=$n helper pid [$(hpid)] at $(ts)" >> $LOG
a=$(python3 -c "import time;print(time.time())"); docker stop $C >> $LOG 2>&1; b=$(python3 -c "import time;print(time.time())")
echo "docker stop (default grace) started $a took $(python3 -c "print(round($b-$a,2))") s" >> $LOG
docker logs -t $C > $L/container-stop.log 2>&1
echo "VM-wide helper processes after stop: $(vmlist)" >> $LOG
echo "exit status: $(docker inspect -f '{{.State.ExitCode}}' $C)" >> $LOG
# restart on the same data; same code
./start_variant.sh $NAME onlong $EXTRA >> $LOG 2>&1
waithealth; sleep 15
docker exec $C python /r5/waitidle.py 900 >> $LOG
sleep 10
docker exec $C python /r5/r2_state.py /intelligence-data/variants/$NAME/r5tmp/state_after.json >> $LOG
docker logs -t $C > $L/container-restart.log 2>&1
echo done >> $LOG
