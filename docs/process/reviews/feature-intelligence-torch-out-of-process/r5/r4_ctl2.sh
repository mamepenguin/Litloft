#!/bin/bash
cd "$(dirname "$0")"
for n in d4a d4b d4c; do ./r4_s2b.sh $n 8 extra-old4.yml "" >> /private/tmp/claude-502/s/345381977866/scratchpad/r4/$n.out 2>&1; done
echo alldone > /private/tmp/claude-502/s/345381977866/scratchpad/r4/ctl2.done
