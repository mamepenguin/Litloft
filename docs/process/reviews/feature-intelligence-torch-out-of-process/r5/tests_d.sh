#!/bin/bash
# T6 shutdown: docker stop with an idle helper, with a busy helper (default 10 s and -t 60), docker kill with a busy helper. Container t4, blip_idle_unload 600.
source "$(dirname "$0")/lib.sh"; cd $R5
NAME=t4; L=$VD/$NAME/r5tmp; LOG=$L/tests_d.log
[ -e $VD/$NAME ] || ./mkvar_from.sh $NAME t3
vmlist() { docker run --rm --pid=host alpine:3 ps -o pid,args 2>/dev/null | grep -c "app.helpers.blip"; }
startc() { ./start_variant.sh $NAME onlong >> $LOG 2>&1; waithealth; sleep 15; docker exec $C python /r5/waitidle.py 300 >> $LOG; }
waitstored() { N0=$(nstored); echo "stored before: $N0" >> $LOG; ./addpics.sh $1 $2 >> $LOG 2>&1; for i in $(seq 1 600); do n=$(nstored); [ "$n" -ge $((N0+$3)) ] && break; sleep 0.5; done; echo "stored now $n helper [$(hpid)] at $(ts)" >> $LOG; }
echo "VM-wide helper processes before: $(vmlist)" >> $LOG
echo "== part 1: docker stop, helper idle" >> $LOG
startc; waitstored 180 2 2; sleep 6
a=$(python3 -c "import time;print(time.time())"); docker stop $C >> $LOG 2>&1; b=$(python3 -c "import time;print(time.time())")
echo "docker stop (idle helper) took $(python3 -c "print(round($b-$a,2))") s" >> $LOG
docker logs $C 2>&1 | tail -12 | cut -c1-200 >> $LOG
echo "VM-wide helper processes after stop: $(vmlist)" >> $LOG
echo "== part 2a: docker stop (default timeout), helper busy" >> $LOG
startc; waitstored 190 20 3
a=$(python3 -c "import time;print(time.time())"); docker stop $C >> $LOG 2>&1; b=$(python3 -c "import time;print(time.time())")
echo "docker stop (busy helper, default timeout) took $(python3 -c "print(round($b-$a,2))") s" >> $LOG
docker logs $C 2>&1 | tail -12 | cut -c1-200 >> $LOG
echo "VM-wide helper processes after stop: $(vmlist)" >> $LOG
echo "== part 2b: docker stop -t 60, helper busy" >> $LOG
startc; waitstored 210 20 3
a=$(python3 -c "import time;print(time.time())"); docker stop -t 60 $C >> $LOG 2>&1; b=$(python3 -c "import time;print(time.time())")
echo "docker stop -t 60 (busy helper) took $(python3 -c "print(round($b-$a,2))") s" >> $LOG
docker logs $C 2>&1 | tail -12 | cut -c1-200 >> $LOG
echo "VM-wide helper processes after stop: $(vmlist)" >> $LOG
echo "== part 3: docker kill, helper busy" >> $LOG
startc; waitstored 240 20 3
docker kill $C >> $LOG 2>&1; echo "killed at $(ts)" >> $LOG
sleep 12
echo "VM-wide helper processes 12 s after kill: $(vmlist)" >> $LOG
docker ps -a --filter name=$C --format '{{.Status}}' >> $LOG
docker stop $C >> $LOG 2>&1
sleep 2; echo "VM-wide helper processes at the end: $(vmlist)" >> $LOG
echo done >> $LOG
