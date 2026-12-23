"""Container-side: dump the stored state of the synthetic files. usage: capture.py OUT.json [FILENAMES...]
chunks (index, start, end, text, language, refined, corrected, words_pending, words_pending_attempts), word rows (text, language, start, end),
followup items (type, chunk_index, attempts), per file. search.db is opened mode=ro inside the container."""
import json, os, sqlite3, sys
out = sys.argv[1]; names = sys.argv[2:] or ["en1.mp4", "ja1.mp4", "en2.mp4"]
db = "file:" + os.path.join(os.environ["INTELLIGENCE_DATA_DIR"], "search.db") + "?mode=ro"
c = sqlite3.connect(db, uri=True, timeout=30)
res = {}
for fid, fn, wi, dur in c.execute("select file_id, filename, whisper_indexed, duration from indexed_files where drive='r5synth'"):
    if fn not in names: continue
    chunks = [dict(index=r[0], start=r[1], end=r[2], text=r[3], language=r[4], refined=r[5] is not None, corrected=r[6] is not None, words_pending=bool(r[7]), words_pending_attempts=r[8])
              for r in c.execute("select chunk_index, timestamp_start, timestamp_end, text, language, text_refined_at, corrected_at, words_pending, words_pending_attempts from transcript_chunks where file_id=? order by chunk_index", (fid,))]
    words = [dict(text=r[0], language=r[1], start=r[2], end=r[3]) for r in c.execute("select text, language, timestamp_start, timestamp_end from transcript_words where file_id=? order by timestamp_start, id", (fid,))]
    fu = [dict(type=r[0], chunk_index=r[1], attempts=r[2]) for r in c.execute("select item_type, chunk_index, attempts from followup_items where file_id=? order by id", (fid,))]
    res[fn] = dict(file_id=fid, whisper_indexed=bool(wi), duration=dur, chunks=chunks, words=words, followups=fu)
json.dump(res, open(out, "w"), ensure_ascii=False, indent=0)
print("captured", {k: (len(v["chunks"]), len(v["words"]), len(v["followups"])) for k, v in res.items()})
