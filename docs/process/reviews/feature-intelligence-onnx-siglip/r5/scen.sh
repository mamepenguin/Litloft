#!/bin/bash
# scen.sh CFG [EXTRA]: recreate the intelligence container on the fresh dir with config CFG, queue paused as soon as it answers.
W=/Users/libre/Sources/video_share-memory-onnx; O=$W/docs/process/reviews/feature-intelligence-onnx-siglip/r5
R5_DATA=/intelligence-data/siglip-run R5_CFG=/intelligence-data/r5cfg/$1.yml R5_EXTRA=$2 $O/stack.sh up -d --force-recreate intelligence 2>&1 | tail -1
docker exec -d video_share-memory-onnx-intelligence-1 sh -c 'python3 /r5/pause_asap.py > /intelligence-data/r5tmp/pause.txt 2>&1'
