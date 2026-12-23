#!/bin/bash
# usage: mkvar.sh NAME [BASE]   a fresh data variant of the clone: this review's overrides, a link to the shared models/,
# empty frames/ and loft_media/, and (with BASE) a copy-on-write copy of variants/BASE/search.db (+wal)
W=/Users/libre/Sources/video_share-align-helper
D=$W/.r5-stack/data/addons/intelligence
R5=$W/docs/process/reviews/feature-align-helper/r5
set -e
V=$D/variants/$1
[ -e "$V" ] && { echo "exists: $V"; exit 1; }
mkdir -p $V/loft_media $V/r5tmp $V/frames
cp $R5/overrides/*.json $V/
ln -s ../../models $V/models
if [ -n "$2" ]; then
  cp -c $D/variants/$2/search.db $V/search.db
  [ -f $D/variants/$2/search.db-wal ] && cp -c $D/variants/$2/search.db-wal $V/search.db-wal
  [ -d $D/variants/$2/frames ] && cp -c -R $D/variants/$2/frames/. $V/frames/ 2>/dev/null || true
fi
ls $V
