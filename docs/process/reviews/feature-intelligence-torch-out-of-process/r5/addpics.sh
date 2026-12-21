#!/bin/bash
# usage: addpics.sh START N   N new pictures p<START>.. in the writable drive clone, then a scan of the picture drive (the scan-complete event makes intelligence index them)
B=video_share-torch-out-backend-1
docker cp "$(dirname "$0")/mkpics.py" $B:/tmp/mkpics.py
docker exec $B python3 /tmp/mkpics.py /app/drives/test_images/r5-blip $2 $1
docker exec $B curl -s -X POST "http://localhost:8000/api/drives/テスト画像/scan"; echo
date +%H:%M:%S
