#!/bin/bash
# usage: start_variant.sh NAME CFG [EXTRA...]  creates the variant if absent, recreates the container on it and starts the monitor
cd "$(dirname "$0")"
NAME=$1; CFG=$2; EXTRA=$3
[ -e /Users/libre/Sources/video_share-torch-out/.r5-stack/data/addons/intelligence/variants/$NAME ] || ./mkvar.sh $NAME >/dev/null
export R5_DATA=/intelligence-data/variants/$NAME R5_CFG=/intelligence-data/r5cfg/$CFG.yml R5_EXTRA=$EXTRA
./stack.sh up -d --force-recreate intelligence 2>&1 | tail -1
C=video_share-torch-out-intelligence-1
docker exec -d $C python /r5/mon.py /intelligence-data/variants/$NAME/r5tmp/mon.jsonl 1.0
echo started $NAME $(date +%H:%M:%S)
