#!/bin/bash
# usage: R5_DATA=/intelligence-data/x R5_CFG=/intelligence-data/r5cfg/y.yml stack.sh up -d intelligence
W=/Users/libre/Sources/video_share-memory-onnx
O=$W/docs/process/reviews/feature-intelligence-onnx-siglip/r5
BASE=$(python3 -c "import json;print(':'.join(json.load(open('$W/.r5-stack/env.json'))['base_files']))")
export COMPOSE_FILE="$BASE:$W/.r5-stack/compose.yml:$O/extra.yml${R5_EXTRA:+:$R5_EXTRA}" LITLOFT_PORT=$(python3 -c "import json;print(json.load(open('$W/.r5-stack/env.json'))['port'])")
cd $W && exec docker compose "$@"
