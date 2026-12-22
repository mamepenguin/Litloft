#!/bin/bash
# usage: R5_APP=<dir with app/> R5_DATA=/intelligence-data/variants/x R5_CFG=/intelligence-data/r5cfg/y.yml stack.sh up -d intelligence
W=/Users/libre/Sources/video_share-idle-trim
O=$W/docs/process/reviews/feature-idle-unload-trim/r5
BASE=$(python3 -c "import json;print(':'.join(json.load(open('$W/.r5-stack/env.json'))['base_files']))")
export COMPOSE_FILE="$BASE:$W/.r5-stack/compose.yml:$O/extra.yml" LITLOFT_PORT=$(python3 -c "import json;print(json.load(open('$W/.r5-stack/env.json'))['port'])")
export R5_APP="${R5_APP:-/private/tmp/claude-502/s/345381977866/scratchpad/armB/app}"
cd $W && exec docker compose "$@"
