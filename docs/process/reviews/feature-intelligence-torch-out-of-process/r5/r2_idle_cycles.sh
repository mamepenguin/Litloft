#!/bin/bash
# F3 repeat: N cycles of (start, 2 new pictures, helper alive and idle, stop 6 s after idle) on one variant, to see the spread of the idle stop time.
# usage: r2_idle_cycles.sh NAME SRC_VARIANT EXTRA_YML|- FIRST_START N
source "$(dirname "$0")/lib.sh"; cd $R5
NAME=$1; SRC=$2; EXTRA=$3; [ "$EXTRA" = "-" ] && EXTRA=""; S=$4; N=$5; L=$VD/$NAME/r5tmp
[ -e $VD/$NAME ] && { echo "exists $NAME"; exit 1; }
./mkvar_from.sh $NAME $SRC > /dev/null; mkdir -p $L; LOG=$L/cycles.log
for k in $(seq 1 $N); do
  ./start_variant.sh $NAME onlong $EXTRA >> $LOG 2>&1; waithealth; sleep 15; docker exec $C python /r5/waitidle.py 600 >> $LOG
  N0=$(nstored); ./addpics.sh $((S+k*10)) 2 >> $LOG 2>&1
  for i in $(seq 1 1200); do n=$(nstored); [ "$n" -ge $((N0+2)) ] && break; sleep 0.25; done
  docker exec $C python /r5/waitidle.py 300 >> $LOG; sleep 6
  echo "cycle $k: helper before the stop [$(hpid)]" >> $LOG
  a=$(python3 -c "import time;print(time.time())"); docker stop $C > /dev/null; b=$(python3 -c "import time;print(time.time())")
  echo "cycle $k: idle helper, docker stop took $(python3 -c "print(round($b-$a,2))") s" >> $LOG
  docker logs -t $C 2>&1 | python3 $R5/r2_filter.py | sed -n '/Shutting down/,$p' > $L/stop-$k.log
done
echo done >> $LOG
