spec: docs/specs/share-routing.md

## Revisions

I10. (acceptance-test questions, owner 2026-12-03) A video item's fallback, whether sent after a 422 `unsupported_url` or by **save as other kind**, carries the URL as shared, never the rebuilt import URL; after **キャンセル**, an awaited `/link` answer sends no fallback.
I11. (acceptance-test questions, owner 2026-12-03) A trailing `/` after `youtu.be/<id>` or `/shorts/<id>` keeps the URL video-shaped; with several `v` query items the first is used.
