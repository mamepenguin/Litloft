"""Container-side: one trivial correction of one stored utterance (a punctuation mark added or removed) of an existing transcript in the clone,
which queues the follow-up that re-aligns the words with WhisperX. Prints status codes and word-row counts only (no text)."""
import json, os, sqlite3, sys, time, urllib.parse, urllib.request
fid, idx = sys.argv[1], int(sys.argv[2])
db = "file:" + os.path.join(os.environ["INTELLIGENCE_DATA_DIR"], "search.db") + "?mode=ro"
c = sqlite3.connect(db, uri=True, timeout=30)
text, start, end = c.execute("select text, timestamp_start, timestamp_end from transcript_chunks where file_id=? and chunk_index=?", (fid, idx)).fetchone()
def words():
    c2 = sqlite3.connect(db, uri=True, timeout=30)
    return c2.execute("select count(*) from transcript_words where file_id=? and timestamp_start>=? and timestamp_end<=?", (fid, start - 0.01, end + 0.01)).fetchone()[0]
def state():
    c2 = sqlite3.connect(db, uri=True, timeout=30)
    return c2.execute("select words_pending, words_pending_attempts, corrected_at is not null from transcript_chunks where file_id=? and chunk_index=?", (fid, idx)).fetchone()
new = text[:-1] if text.endswith("。") else text + "。"
print("words before", words(), "state before", state())
body = json.dumps({"text": new, "expected_text": text, "expected_start": start}).encode()
req = urllib.request.Request(f"http://127.0.0.1:8100/files/{fid}/transcript/utterances/{idx}", data=body, method="PUT", headers={"X-Lit-Drive": urllib.parse.quote("動画"), "Content-Type": "application/json"})
try:
    with urllib.request.urlopen(req, timeout=120) as r: print("PUT status", r.status)
except urllib.error.HTTPError as e: print("PUT status", e.code, e.read().decode()[:120]); sys.exit(1)
for i in range(120):
    time.sleep(2); s = state()
    if not s[0]: break
print("after %d s: words" % (2 * (i + 1)), words(), "state (pending, attempts, corrected)", state())
