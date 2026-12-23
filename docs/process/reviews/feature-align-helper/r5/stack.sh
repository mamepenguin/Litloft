#!/bin/bash
# usage: [R5_APP=<dir with app/>] [R5_DATA=...] [R5_CFG=...] [R5_OUT=...] [R5_NOWHISPERX=1] stack.sh <compose args>
# Runs docker compose for this worktree's own project (video_share-align-helper) on the clone in .r5-stack.
W=/Users/libre/Sources/video_share-align-helper
O=$W/docs/process/reviews/feature-align-helper/r5
BASE=$(python3 -c "import json;print(':'.join(json.load(open('$W/.r5-stack/env.json'))['base_files']))")
EXTRA="$W/.r5-stack/compose.yml:$O/extra.yml"
[ -n "$R5_NOWHISPERX" ] && EXTRA="$EXTRA:$O/extra-nowhisperx.yml"
export COMPOSE_FILE="$BASE:$EXTRA" LITLOFT_PORT=$(python3 -c "import json;print(json.load(open('$W/.r5-stack/env.json'))['port'])")
export R5_APP="${R5_APP:-/private/tmp/claude-502/s/345381977866/scratchpad/armB/app}"
cd $W && exec docker compose -p video_share-align-helper "$@"
