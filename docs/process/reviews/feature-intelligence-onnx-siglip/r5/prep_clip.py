"""Build the CLIP query list and the by-image picture list. Run in the intelligence container (reads the clone's search.db read-only)."""
import sqlite3, json, random, glob, os, sys
random.seed(20261221)
c = sqlite3.connect("file:/intelligence-data/search.db?mode=ro", uri=True)
qs = []
# real BLIP captions of indexed pictures/frames (English)
rows = c.execute("select content_preview from embeddings where embedding_type='blip_caption' and length(content_preview) between 12 and 90 order by random() limit 200").fetchall()
seen = set()
for (t,) in rows:
    t = t.strip()
    if t in seen: continue
    seen.add(t); qs.append({"q": t, "kind": "blip_caption(en)"})
    if len(qs) >= 12: break
# Japanese hand-written
for t in ["猫が走っているシーン", "夕焼けの海岸", "雪が積もった山道", "桜の花が咲く公園", "電車の車内", "料理をしている手元", "ライブ会場の観客", "ゲームの戦闘シーン", "白い犬と子供", "夜の街の明かり", "ホワイトボードに書かれた数式", "スマートフォンの画面を操作する"]:
    qs.append({"q": t, "kind": "ja"})
for t in ["a cat walking on a street", "sunset over the ocean", "two people talking at a table", "text on a slide", "an anime girl with long hair", "a red sports car"]:
    qs.append({"q": t, "kind": "en"})
for t in ["猫", "cat", "海", "dog", "車"]:
    qs.append({"q": t, "kind": "short"})
for t in [".", "a", "。", "の"]:
    qs.append({"q": t, "kind": "emptyish"})
# 64-token and longer queries, sized with the artifact's tokenizer
from tokenizers import Tokenizer
d = [p for p in glob.glob("/intelligence-data/models/onnx/1/llm-jp--waon*") if os.path.isdir(p)][0]
tk = Tokenizer.from_file(d + "/tokenizer.json")
tk.no_padding(); tk.no_truncation()
base_ja = "夕方の海岸沿いの道を、白いワンピースを着た女性が犬を連れてゆっくり歩いていて、遠くには灯台と沈む太陽、空は赤と紫に染まっている。"
base_en = "a woman in a white dress walking a dog along a coastal road at dusk with a lighthouse in the distance and a purple sky "
def fit(text, target):
    # cut characters until the tokenised length (with specials) is exactly target or just below
    ids = lambda s: len(tk.encode(s).ids)
    while ids(text) > target and text: text = text[:-1]
    return text
t64 = fit((base_ja * 3)[:200], 64)
tlong = (base_ja * 3)[:200]
for q, kind in [(t64, "64tok"), (tlong, "over64tok-ja"), ((base_en * 4)[:200], "en-200chars")]:
    qs.append({"q": q.strip(), "kind": kind, "tokens": len(tk.encode(q.strip()).ids), "chars": len(q.strip())})
json.dump(qs, open("/intelligence-data/r5tmp/clip_queries.json", "w"), ensure_ascii=False, indent=1)
from collections import Counter
print(len(qs), Counter(q["kind"] for q in qs)); print([ (q["kind"], q.get("tokens"), q.get("chars")) for q in qs if q["kind"].endswith("tok") or "64" in q["kind"]])
# by-image pictures: video thumbnails (core data) and test_images pictures
thumbs = sorted(glob.glob("/data/thumbnails/**/*.jpg", recursive=True))
pics = [p for p in glob.glob("/drives/test_images/**/*", recursive=True) if p.lower().endswith((".jpg", ".jpeg", ".png", ".webp"))]
random.shuffle(thumbs); random.shuffle(pics)
sel = thumbs[:6] + pics[:8]
json.dump(sel, open("/intelligence-data/r5tmp/byimage_files.json", "w"))
print(len(thumbs), len(pics)); [print(os.path.getsize(p), p) for p in sel]
