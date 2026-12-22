#!/bin/bash
# T8: the server already imports torch for the encoders (models.onnx_encoders false): container total during captions, new code and old code. 330 s after the start, then stop.
source "$(dirname "$0")/lib.sh"; cd $R5
for pair in "runTorch:" "runTorchold:extra-old.yml"; do
  NAME=${pair%%:*}; EX=${pair##*:}; L=$VD/$NAME/r5tmp
  ./start_variant.sh $NAME torchenc $EX
  sleep 330
  docker exec $C python /r5/final.py > $L/final.json
  docker logs $C > $L/container.log 2>&1
  python3 summ.py $L/mon.jsonl > $L/summary.txt
  ./stack.sh stop intelligence > /dev/null 2>&1
done
echo done
