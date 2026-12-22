#!/bin/bash
# check 1 of round 4: three repetitions of r2_f2.sh (docker stop with a busy helper, 48 pending pictures, default grace)
cd "$(dirname "$0")"
for n in h4a h4b h4c; do ./r2_f2.sh $n >> /private/tmp/claude-502/s/345381977866/scratchpad/r4/$n.out 2>&1; done
echo alldone > /private/tmp/claude-502/s/345381977866/scratchpad/r4/g2.done
