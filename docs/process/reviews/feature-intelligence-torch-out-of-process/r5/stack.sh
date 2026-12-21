#!/bin/bash
# usage: R5_DATA=/intelligence-data/x R5_CFG=/intelligence-data/r5cfg/y.yml [R5_EXTRA=file.yml:file2.yml] stack.sh up -d intelligence
W=/Users/libre/Sources/video_share-torch-out
O=$W/docs/process/reviews/feature-intelligence-torch-out-of-process/r5
BASE=$(python3 -c "import json;print(':'.join(json.load(open('$W/.r5-stack/env.json'))['base_files']))")
EX=""
if [ -n "$R5_EXTRA" ]; then for f in ${R5_EXTRA//:/ }; do EX="$EX:$O/$f"; done; fi
export COMPOSE_FILE="$BASE:$W/.r5-stack/compose.yml:$O/extra.yml$EX" LITLOFT_PORT=$(python3 -c "import json;print(json.load(open('$W/.r5-stack/env.json'))['port'])")
cd $W && exec docker compose "$@"
