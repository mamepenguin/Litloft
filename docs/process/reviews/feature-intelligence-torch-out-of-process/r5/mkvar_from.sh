#!/bin/bash
# usage: mkvar_from.sh NAME SRC   a variant that starts from the search.db(+wal) of the stopped variant SRC
cd "$(dirname "$0")"; D=/Users/libre/Sources/video_share-torch-out/.r5-stack/data/addons/intelligence/variants
./mkvar.sh $1 >/dev/null
cp -c $D/$2/search.db $D/$1/search.db; rm -f $D/$1/search.db-wal; [ -f $D/$2/search.db-wal ] && cp -c $D/$2/search.db-wal $D/$1/search.db-wal; ls -la $D/$1 | grep search
