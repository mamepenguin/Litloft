import sqlite3, json, random
random.seed(20261220)
c = sqlite3.connect("file:/intelligence-data/search.db?mode=ro", uri=True)
rows = c.execute("""select t.text, i.drive from transcript_chunks t join indexed_files i on i.file_id=t.file_id
                    where i.active=1 and length(t.text) between 18 and 45 order by random() limit 400""").fetchall()
seen=set(); qs=[]
for text,drive in rows:
    if text in seen or len(text.strip(' 。、'))<12: continue
    seen.add(text); qs.append({"q":text.strip(), "drive":drive, "src":"transcript"})
    if len(qs)>=16: break
rows = c.execute("""select e.content_preview, i.drive from embeddings e join indexed_files i on i.file_id=e.file_id
                    where e.embedding_type='text_content' and i.active=1 and length(e.content_preview) between 20 and 80 order by random() limit 300""").fetchall()
n=0
for text,drive in rows:
    t=text.strip().replace("\n"," ")[:40]
    if t in seen: continue
    seen.add(t); qs.append({"q":t,"drive":drive,"src":"text_content"}); n+=1
    if n>=8: break
for q in ["料理のレシピ","プログラミングの勉強方法","旅行の思い出","ゲームの攻略","音楽のライブ映像","仕事が辛い","how to cook","machine learning tutorial"]:
    qs.append({"q":q,"drive":"動画","src":"handwritten"})
json.dump(qs, open("/tmp/r5_queries.json","w"), ensure_ascii=False, indent=1)
# passages for bulk rate: real chunks, length distribution as indexed
rows = c.execute("""select t.text from transcript_chunks t where length(t.text)>200 order by random() limit 400""").fetchall()
rows2 = c.execute("""select e.content_preview from embeddings e where e.embedding_type='text_content' and length(e.content_preview)>150 order by random() limit 400""").fetchall()
ps=[r[0] for r in rows]+[r[0] for r in rows2]
json.dump(ps, open("/tmp/r5_passages.json","w"), ensure_ascii=False)
print(len(qs), len(ps), sum(len(p) for p in ps)/len(ps))
from collections import Counter
print(Counter(q["src"] for q in qs), Counter(q["drive"] for q in qs))
