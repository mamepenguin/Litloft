#!/bin/bash
# usage: mkvar.sh NAME   a fresh data variant: COW copy of the clone's search.db (+wal) and frames/, the overrides, a link to the shared models/, empty loft_media
D=/Users/libre/Sources/video_share-idle-trim/.r5-stack/data/addons/intelligence
set -e
V=$D/variants/$1
[ -e "$V" ] && { echo "exists: $V"; exit 1; }
mkdir -p $V/loft_media $V/r5tmp
cp -c -R $D/frames $V/frames
for f in $D/*-overrides.json; do cp "$f" $V/; done
ln -s ../../models $V/models
cp -c $D/search.db $V/search.db
[ -f $D/search.db-wal ] && cp -c $D/search.db-wal $V/search.db-wal
ls $V
