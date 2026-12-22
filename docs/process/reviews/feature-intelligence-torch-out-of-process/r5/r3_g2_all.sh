#!/bin/bash
# G2: three repetitions of r2_f2.sh (docker stop with a busy helper, 48 pending pictures, default grace)
cd "$(dirname "$0")"
for n in g2a g2b g2c; do ./r2_f2.sh $n >> /private/tmp/claude-502/s/345381977866/scratchpad/r3/$n.out 2>&1; done
echo alldone > /private/tmp/claude-502/s/345381977866/scratchpad/r3/g2.done
