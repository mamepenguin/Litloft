# Correct behavior: looking up vector matches by embedding id

No spec covered this. It is the unspecified-behavior entry for a bug fix
(`docs/process/spec-and-design.md`). In tests, cite it as
`UNSPEC fix-embedding-id-lookup`.

## Behavior

After a vector KNN, the intelligence addon looks up the returned embedding ids in the
`embeddings` table, often together with conditions on the embedding (type, vector table,
timestamp) or on its file in `indexed_files` (drive, active, a file-id scope).

Every such lookup reads `embeddings` by its primary key, one probe per id, whatever other
conditions it carries. It never starts from an index on another column (`active`,
`drive`, `vector_table`, `file_id`) and walks the rows under it. This holds on a database
that has never been analysed (no `sqlite_stat1`), which is how `search.db` is today.

The rows each lookup returns are unchanged: the same ids and files as before, for every
caller (scene segments, scene and thumbnail matches in `/search`, scoped search, similar
files, and any other path that filters KNN ids this way), and every caller's results keep
their order.

Within one embedding type's similar-files search (`_find_similar_by_embedding`), files with
exactly equal scores are listed by file id. The merge of the types' lists that follows is
not changed. Before, their order was the
order the lookup happened to read rows in, which changes with the lookup's query plan and
with the `vec_clip` layout.

## Why

Without statistics SQLite prefers the equality index on `indexed_files.active` or
`embeddings.vector_table` and scans every active file's embeddings. Measured on
production (2026-12-09, 2.05 M clip rows): 500 ids took 2.6 s in the scene-segment
lookup, 7.1 s in the drive thumbnail lookup and 2.2 s in the scoped lookup, against
0.005 s by primary key.
