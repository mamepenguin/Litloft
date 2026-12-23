#!/bin/bash
# third, scoped R-5 run on addons/intelligence 75fe2ec: one pair (A1 then B1), pass line 6 only; output under out3/
cd "$(dirname "$0")"
export R5_SUB=out3
for spec in "A1 A" "B1 B"; do
  set -- $spec
  python3 run_one.py $1 $2 normal > run3_$1.log 2>&1; rc=$?
  echo "RUNEXIT_$1 $rc" >> run3_$1.log
  echo "driver3: $1 rc=$rc $(date +%H:%M:%S)" >> driver3.log
  [ $rc -ne 0 ] && exit $rc
done
echo "DRIVER_DONE" >> driver3.log
