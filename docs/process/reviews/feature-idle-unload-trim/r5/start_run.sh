#!/bin/bash
# usage: start_run.sh NAME ARM(A|B)   fresh variant (COW copy of the clone's data), fresh container on that arm's app/, sampler and probe started inside it
cd "$(dirname "$0")"; . ./lib.sh
NAME=$1; ARM=$2
[ -e $VD/$NAME ] || ./mkvar.sh $NAME >/dev/null
export R5_APP=$(arm_app $ARM) R5_DATA=/intelligence-data/variants/$NAME R5_CFG=/intelligence-data/r5cfg/idle.yml
./stack.sh up -d --force-recreate intelligence 2>&1 | tail -2
docker exec -d $C python /r5/mon2.py /intelligence-data/variants/$NAME/r5tmp/mon.jsonl 1.0
docker exec -d $C python /r5/probe.py /intelligence-data/variants/$NAME/r5tmp/probe.tsv 0.1
echo started $NAME arm $ARM $(ts)
