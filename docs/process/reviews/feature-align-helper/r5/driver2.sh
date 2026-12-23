#!/bin/bash
# second R-5 run on addons/intelligence 973db06: the six runs one after another, alternating the arms; output under out2/
cd "$(dirname "$0")"
export R5_SUB=out2
for spec in "A1 A" "B1 B" "A2 A" "B2 B" "A3 A" "B3 B"; do
  set -- $spec
  python3 run_one.py $1 $2 normal > run2_$1.log 2>&1; rc=$?
  echo "RUNEXIT_$1 $rc" >> run2_$1.log
  echo "driver2: $1 rc=$rc $(date +%H:%M:%S)" >> driver2.log
  [ $rc -ne 0 ] && exit $rc
done
echo "DRIVER_DONE" >> driver2.log
