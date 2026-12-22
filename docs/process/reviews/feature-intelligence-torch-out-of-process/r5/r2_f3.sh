#!/bin/bash
# F3: stop times with an idle helper and with a busy helper, with the timestamped log of each stop.
# usage: r2_f3.sh NAME SRC_VARIANT EXTRA_YML|- START_IDLE START_BUSY
source "$(dirname "$0")/lib.sh"; cd $R5
NAME=$1; SRC=$2; EXTRA=$3; [ "$EXTRA" = "-" ] && EXTRA=""; S1=$4; S2=$5; L=$VD/$NAME/r5tmp
[ -e $VD/$NAME ] && { echo "exists $NAME"; exit 1; }
./mkvar_from.sh $NAME $SRC > /dev/null
mkdir -p $L; LOG=$L/f3.log
vmlist() { docker run --rm --pid=host alpine:3 ps -o pid,args 2>/dev/null | grep -c "app.helpers.blip"; }
startc() { ./start_variant.sh $NAME onlong $EXTRA >> $LOG 2>&1; waithealth; sleep 15; docker exec $C python /r5/waitidle.py 600 >> $LOG; }
timedstop() {
  a=$(python3 -c "import time;print(time.time())"); docker stop $C >> $LOG 2>&1; b=$(python3 -c "import time;print(time.time())")
  echo "$1: docker stop request at $a, took $(python3 -c "print(round($b-$a,2))") s" >> $LOG
  docker logs -t $C 2>&1 | python3 $R5/r2_filter.py > $L/$2.log
  echo "VM-wide helper processes after stop: $(vmlist)" >> $LOG
}
waitstored() { N0=$(nstored); ./addpics.sh $1 $2 >> $LOG 2>&1; for i in $(seq 1 1200); do n=$(nstored); [ "$n" -ge $((N0+$3)) ] && break; sleep 0.25; done; echo "stored now $n (before $N0), helper [$(hpid)] at $(ts)" >> $LOG; }
echo "== idle helper" >> $LOG
startc; waitstored $S1 2 2
# idle: wait until the helper has no work (all queued done), then stop 6 s later (blip_idle_unload is 600)
docker exec $C python /r5/waitidle.py 300 >> $LOG; sleep 6
echo "helper before the stop: [$(hpid)]" >> $LOG
timedstop "idle helper" stop-idle
echo "== busy helper" >> $LOG
startc; waitstored $S2 20 3
echo "helper before the stop: [$(hpid)]" >> $LOG
timedstop "busy helper" stop-busy
echo done >> $LOG
