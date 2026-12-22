#!/bin/bash
source "$(dirname "$0")/lib.sh"; cd $R5
NAME=t6; L=$VD/$NAME/r5tmp; LOG=$L/tests_f.log
ids() { docker exec -i $C python - <<'PY'
import os, sqlite3
c = sqlite3.connect("file:" + os.path.join(os.environ["INTELLIGENCE_DATA_DIR"], "search.db") + "?mode=ro", uri=True, timeout=30)
for fn in ("p150.jpg", "p151.jpg"):
    print(c.execute("select file_id from indexed_files where filename=?", (fn,)).fetchone()[0], end=" ")
PY
}
read A B <<< "$(ids)"
T0=$(docker logs $C 2>&1 | grep "Starting index manager" | head -1 | python3 -c "
import sys,re,datetime
m=re.match(r'(\d+-\d+-\d+ \d+:\d+:\d+),(\d+)',sys.stdin.read()); print(datetime.datetime.strptime(m.group(1),'%Y-%m-%d %H:%M:%S').replace(tzinfo=datetime.timezone.utc).timestamp()+int(m.group(2))/1000)")
echo "A $A B $B T0 $T0 helper now: [$(hpid)]" >> $LOG
docker exec $C python /r5/i10_stopping.py $A $B $T0 >> $LOG
sleep 30; docker exec $C python /r5/waitidle.py 300 >> $LOG
docker logs $C 2>&1 | grep -E "BLIP helper" | cut -c1-160 | tail -6 >> $LOG
docker logs $C 2>&1 | grep "BLIP caption stored" | cut -c1-24 | tail -3 >> $LOG
docker exec $C python /r5/caps.py /intelligence-data/variants/$NAME/r5tmp/captions_tests_f.json '^p15[01]\.jpg$' >> $LOG
echo done >> $LOG
