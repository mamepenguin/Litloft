#!/bin/bash
cd "$(dirname "$0")"
for n in s4a s4b s4c; do ./r4_s2.sh $n >> /private/tmp/claude-502/s/345381977866/scratchpad/r4/$n.out 2>&1; done
echo alldone > /private/tmp/claude-502/s/345381977866/scratchpad/r4/s2.done
