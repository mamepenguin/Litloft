"""Container-side (stopped-traffic) one-off: remove the test pictures from the search index with the addon's own _purge_files,
so that a data variant made from this DB starts with the pictures not indexed. usage: purge_pics.py DATA_DIR"""
import sqlite3, sys
data = sys.argv[1]
from app.database import init_search_db
init_search_db()
from app.indexer import _purge_files
con = sqlite3.connect("%s/search.db" % data, timeout=60)
ids = [r[0] for r in con.execute("select file_id from indexed_files where filename like 'r5pic%'")]
con.close()
print("purging", len(ids))
print("purged", _purge_files(ids))
con = sqlite3.connect("%s/search.db" % data, timeout=60)
print("left in indexed_files:", con.execute("select count(*) from indexed_files where filename like 'r5pic%'").fetchone()[0])
for t in ("embeddings", "picture_texts", "picture_lines", "transcript_chunks", "file_insights", "followup_items"):
    try: print(t, con.execute("select count(*) from %s where file_id in (%s)" % (t, ",".join("'%s'" % i for i in ids))).fetchone()[0])
    except Exception as e: print(t, "n/a", e)
print(con.execute("PRAGMA wal_checkpoint(TRUNCATE)").fetchall())
con.close()
