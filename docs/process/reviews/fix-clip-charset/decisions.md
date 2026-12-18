# Decisions

decision:
ran_in_app: yes
at: 201a85e986458fd117fd6353a564f04dc10c1827
by: agent
evidence: Stack from this worktree (`r5_stack.py clone --with-drives --port 3123`, then `up`), opened at http://video-share-clip-charset.localhost:3123 in headless Chromium (Playwright; the Claude in Chrome extension was not connected). The knowledge container was built from addons/knowledge at 6260aec: `/app/app/services/fetcher.py:188 def decode_body` exists and `worker.py:201` calls `decode_body(result.body, result.content_type)`. Source pages checked with curl: both ITmedia pages send `Content-Type: text/html` with no charset and declare `charset=shift_jis` in a meta tag; Zenn sends `text/html; charset=utf-8`. Steps, all in drive テスト画像 (0 clips at start), Clips app, "Clip a web page", URL typed, Clip button, destination /Drive root:
  1. Without a profile the form shows "Profile (nickname) not set — knowledge requires a profile" (GET /clips -> 401). Set nickname r5-agent through Profile Setup (r5/profile-1.png).
  2. ITmedia https://www.itmedia.co.jp/business/articles/2612/18/news041.html: POST /api/addons/knowledge/clips -> 200; clip appeared ready within seconds, card title 自前技術は-ほどほど-で急成長-インドの車メーカー-マヒンドラ-を分解して見えた勝算の正体 (r5/itm-1-filled.png, r5/itm-2-submitted.png, r5/itm-3-clips.png). File in the drive: `自前技術は-ほどほど-で急成長-インドの車メーカー-マヒンドラ-を分解して見えた勝算の正体.md`, 8321 bytes, U+FFFD count 0. First body lines: `» 2026年12月18日 10時45分 公開` / `[[長内厚](https://www.itmedia.co.jp/author/267247/)，ITmedia]` / `丸裸に解体され、会場にずらりと並べられたSUVの部品群。…「マヒンドラのコア技術は何ですか？」──。` Opened in the file view: readable Japanese, U+FFFD in page text 0 (r5/itm-4-open.png).
  3. MONOist https://monoist.itmedia.co.jp/mn/articles/2612/18/news057.html: POST -> 200, ready. File `jeita-2030年デジタル市場12-1兆ドル予測も-ai投資は-5年スパンで注視.md`, 7440 bytes, U+FFFD 0. First body line: `JEITAは記者会見を開催し、フィジカルAIや業界横断のデータ連携、AI投資の持続性とルールづくりについて説明した。…` File view U+FFFD 0 (r5/mono-3-clips.png, r5/mono-4-open.png).
  4. Zenn (UTF-8) https://zenn.dev/loglass/articles/e250a06fca1f4a: POST -> 200, ready. File `aiの質問を-選択肢-推奨度-理由-にしたら-意思決定の質と速度が圧倒的にあがった.md`, 12878 bytes, U+FFFD 0. First body lines: `こんにちは、ログラスの松岡([@little\_hand\_s](https://x.com/little_hand_s))です` / `## 3行まとめ`. File view U+FFFD 0 (r5/zenn-3-clips.png, r5/zenn-4-open.png). Unchanged-from-before check, run inside the knowledge container on the same fetch: `decode_body(body, content_type) == body.decode("utf-8", errors="replace")` True, and `extract_article` output identical for both.
  5. All three clips listed in the Clips app with readable titles (r5/all-3-clips.png).
  Observed outside the change's scope, not checked against any spec: the two ITmedia clip cards show no thumbnail although the pages carry og:image (the Zenn card has one, taken from an image in its body); the ITmedia body ends with site blocks (`PR注目記事ランキング`, `SaaS最新情報 by ITセレクトPR`, `あなたにおすすめの記事PR`).
  Screenshots are under docs/process/reviews/fix-clip-charset/r5/ (gitignored).
pending: none
