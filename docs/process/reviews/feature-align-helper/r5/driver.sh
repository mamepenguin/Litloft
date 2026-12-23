#!/bin/bash
# runs the six runs one after another, alternating the arms; stops at the first run that fails
cd "$(dirname "$0")"
for spec in "A1 A" "B1 B" "A2 A" "B2 B" "A3 A" "B3 B"; do
  set -- $spec
  python3 run_one.py $1 $2 normal > run_$1.log 2>&1; rc=$?
  echo "RUNEXIT_$1 $rc" >> run_$1.log
  echo "driver: $1 rc=$rc $(date +%H:%M:%S)" >> driver.log
  [ $rc -ne 0 ] && exit $rc
done
echo "DRIVER_DONE" >> driver.log
