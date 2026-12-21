#!/bin/bash
# usage: mkvar.sh NAME   a variant data dir: the overrides, shared models (relative link), a COW copy of frames/, an empty loft_media, a COW copy of variants/base/search.db(+wal)
D=/Users/libre/Sources/video_share-torch-out/.r5-stack/data/addons/intelligence
set -e
V=$D/variants/$1
[ -e "$V" ] && { echo "exists: $V"; exit 1; }
mkdir -p $V/loft_media $V/r5tmp
cp -c -R $D/frames $V/frames
for f in $D/*-overrides.json; do cp "$f" $V/; done
ln -s ../../models $V/models
cp -c $D/variants/base/search.db $V/search.db
[ -f $D/variants/base/search.db-wal ] && cp -c $D/variants/base/search.db-wal $V/search.db-wal
ls $V
