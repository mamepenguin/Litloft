#!/bin/bash
cd "$(dirname "$0")"
./r4_s2b.sh c4a 8 "" afterpdf >> /private/tmp/claude-502/s/345381977866/scratchpad/r4/c4a.out 2>&1
./r4_s2b.sh c4b 8 extra-old3.yml "" >> /private/tmp/claude-502/s/345381977866/scratchpad/r4/c4b.out 2>&1
./r4_s2b.sh c4c 8 extra-old3.yml "" >> /private/tmp/claude-502/s/345381977866/scratchpad/r4/c4c.out 2>&1
echo alldone > /private/tmp/claude-502/s/345381977866/scratchpad/r4/ctl.done
