spec: docs/specs/frame-text-partition.md

## Revisions

I1. (r5) No call of `search()` — precision or recall, with or without `include_scene_clip`, `filter`, `file_id_constraint` or `file_id_scope`, in either state — returns a result or passage whose only support is a frame-text row's vector; a frame-text row whose text contains a query of three or more characters is still among the text-content keyword channel's matches for that query. A query shorter than three characters, which the trigram keyword index cannot match, finds frame text only through the find bar and exact search.
