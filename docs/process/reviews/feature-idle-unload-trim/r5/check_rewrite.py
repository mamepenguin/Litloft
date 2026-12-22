"""usage (in the backend container, which has the clone's data at /app/data): check_rewrite.py NAME CLIP_RELEASE_EPOCH
Shows whether the reindex rewrote the stored rows: embeddings.created_at and picture_texts.updated_at of the 30 pictures against the release time."""
import datetime, sqlite3, sys
name, T = sys.argv[1], float(sys.argv[2])
con = sqlite3.connect("file:/app/data/addons/intelligence/variants/%s/search.db?mode=ro" % name, uri=True, timeout=30)
ids = [r[0] for r in con.execute("select file_id from indexed_files where filename like 'r5pic%'")]
q = ",".join("'%s'" % i for i in ids)
def ep(s):
    return datetime.datetime.fromisoformat(s).replace(tzinfo=datetime.timezone.utc).timestamp()
e = [ep(r[0]) for r in con.execute("select created_at from embeddings where embedding_type like 'clip%%' and file_id in (%s)" % q)]
p = [ep(r[0]) for r in con.execute("select updated_at from picture_texts where file_id in (%s)" % q)]
print("files", len(ids), "| clip rows", len(e), "newer than clip release:", sum(1 for x in e if x > T), "| picture_texts rows", len(p), "newer:", sum(1 for x in p if x > T))
print("clip rows created_at: min %.1f max %.1f (s after release)" % (min(e) - T, max(e) - T), "| picture_texts updated_at: min %.1f max %.1f" % (min(p) - T, max(p) - T))
