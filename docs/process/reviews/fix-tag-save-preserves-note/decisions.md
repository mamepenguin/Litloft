# Decisions

decision:
ran_in_app: yes
at: 607934c45fb4b19489e0e6d6572ba6369f1b6190
by: agent
evidence: Stack run on its own clone (`r5_stack.py clone --with-drives`, port 3101), driven with headless Chromium (Playwright) at locale ja. Fixture notes in `テスト画像/r5-tagsave/`. Byte checks with diff/od on the cloned drive; core `parse` run inside the backend container. Screenshots in `docs/process/reviews/fix-tag-save-preserves-note/r5/` (gitignored).
  (1) File page, inspector chips (content mode, Knowledge editor mounted in preview): obsidian.md (comment line, `date: 2024-01-01`, `aliases: [ml-notes]`, block tags incl. `machine learning`, `draft  # revisit`, `rating`) add `newtag` -> one item line appended after last item; remove `python` -> only that item line gone; every other byte equal. obsidian2.md (id stripped after scan) add+remove -> diff is the tag lines plus `id: '20261211151419632'` (the existing md_id) inserted right after the opening `---`. File.tags = [draft, newtag]. Same edits with knowledge policy-off (standalone mode: GET stream -> PUT) on obsidian.md: append `standalone`, remove `draft  # revisit` -> only those lines changed (s1sa-*.png). PASS.
  (2) unprojected.md (File.tags [], frontmatter tags existing-a/existing-b added out of band): add `added` -> file keeps both and appends `added`; File.tags = [existing-a, existing-b, added] (s2-*.png). PASS.
  (3) crlf.md with a CRLF block (rewritten CRLF out of band after registration). Standalone (knowledge policy-off): add/remove in the properties-panel chips and in the inspector chips -> 「frontmatter を読み取れないため、このノートのタグは変更できません」 shown, no PUT, file bytes unchanged, chips back to `win` (s3sa-*.png, s3insp-*.png). PASS. Default file page with Knowledge installed (content mode): add `tryadd` -> NO refusal; one PUT; the whole file was rewritten with LF line endings (block and body) and `tryadd` replaced `win` (s3-after-add.png). The editor buffer the chips edit has CRLF already folded to LF, so the refusal never fires. DIFFERENCE from I5 / failure table (content mode should refuse and leave the buffer unchanged).
  (3b) Scanner registration of a new CRLF note (SPEC-CORE-206): crlf.md written with CRLF block and body before scan -> after scan the file had `id:` stamped and every CRLF turned into LF (od). Spec: an unreadable block gets no stamp, and every other byte is unchanged. DIFFERENCE.
  (4) dashbody.md (`---\ntags:\n  - lonely\n---\n---\nThis line follows a rule.\n`, id stripped out of band): remove `lonely` -> file `---\n---\n---\nThis line follows a rule.\n`; core parse body before and after is identical (`'---\nThis line follows a rule.\n'`). The main pane shows a blank body both before and after (s4dash-before.png, s4dash-reload2.png). plainbody.md: remove `solo` -> block dropped, file `Plain body line.\n`, body renders "Plain body line." (s4plain-after.png). PASS.
  (5) Folder list, cmd-click Bulk-a, Bulk-b, Crlf (CRLF block) -> selection bar タグ付け `bulked` -> PUT /api/files/batch/tags 200; toast 「1 件にはタグを付けられませんでした」; selection narrowed to Crlf only (1件選択); Bulk-a/b show `bulked`; crlf.md bytes unchanged (s5-result.png). PASS. (Bulk-a's file gained `tags:\n- bulked` and a blank line before the body through the unchanged batch endpoint.)
  (6) Knowledge editor in 編集 mode on knowledge.md (comment, quoted title, date, nested `extra`): add `fromchip` -> CodeMirror buffer gains one item line, everything else identical; remove `keep` -> buffer loses only that line; autosave PUT; saved file diff is only `- keep` -> `- fromchip` (s6-*.png). PASS.
  Re-run at 607934c45 (scope: scanner `_ensure_md_id_for_new_file` from 0aecc2266/911de7c17 and the frontend block-drop path from 911de7c17; earlier scenarios not repeated). Own clone (`r5_stack.py clone --with-drives`, port 3101), images built from this tree, Knowledge on. Fixtures written with printf into the cloned drive folder `テスト画像/r5-rerun/`, then `POST /api/drives/テスト画像/scan`; pristine copies compared with cmp/od; DB read inside the backend/knowledge containers. Screenshots rr*.png in the r5/ folder above.
  (R1) winnote.md = `---\r\ntitle: Win\r\ntags: [w1, w2]\r\naliases: [WinAlias]\r\n---\r\nbody\r\n`, registered by scan -> bytes identical (cmp, od: CRLF kept, no id). Row: tags w1, w2; md_aliases ["WinAlias"]; md_id '20261211155042686' although the file holds no id. File page shows chips w1, w2 and alias WinAlias, body "body"; opening the page left the bytes unchanged (rr1-winnote.png). linker.md `[[WinAlias]]` renders `<a class="wiki-link wiki-resolved" href="/files/_GAYjdtoDOI1">`, clicking opens winnote.md (rr1-linker*.png). PASS for I9 / 3b. Knowledge scanner: winnote.md has no note_origins row (note_origins holds only notes made through Knowledge's own routes; no Knowledge hook on file creation), so two Knowledge passes (each forced by restarting the knowledge container) never requested it (no backend access-log line for its id); file unchanged, no warning.
  (R1b) Same CRLF content created through the Knowledge notes API (`POST /api/addons/knowledge/notes`, curl, not the UI) as kwin.md -> stored CRLF, no id; core row md_id NULL, md_aliases NULL, tags [] after creation (unlike the scan path). Pass 1: backend log `GET /api/internal/files/d3vMHaO8wdDa` 200, `GET .../content` 200, `PUT /api/files/d3vMHaO8wdDa/content` 412, `POST /api/internal/files/d3vMHaO8wdDa/tags` 204; knowledge log `note scan: id fill etag-conflict drive=テスト画像 path=r5-rerun/kwin.md (retrying next pass)`; file bytes unchanged (cmp), no second block; tags became k1, k2, md_id and md_aliases stay NULL. Pass 2: only `GET /api/internal/files/d3vMHaO8wdDa` 200, no content read, no PUT, no warning; file unchanged. Warning count over two passes: 1.
  (R2) lfnew.md `---\ntitle: Lf New\ntags: [lf1]\n---\nLF body line.\n` (and linker.md, tagsonly.md) registered by scan -> exactly one line `id: '<id>'` inserted after the opening `---`, every other byte equal (cat -e). PASS.
  (R3) tagsonly.md: after its scan stamp, id stripped out of band to `---\ntags: [lastone]\n---\nBody stays here.\n`; file page inspector chip remove `lastone` -> one `PUT /api/files/ycOfcV7jSY_Y/content` 200; file is `Body stays here.\n` (od); File.tags []; after reload the body renders "Body stays here." and no chips (rr3-reload.png). PASS.
pending: none (no agent_cannot_verify part is touched)
author_resolutions:
- claude-deep:F3 fix: 911de7c17 drops the BOM with the block (test in frontmatter.test.ts and a fixture row).
- claude-deep:F4 fix: 911de7c17 drops the block only when `tags` is its only key, otherwise the step 6 check refuses (fixture row).
- claude-deep:F5 fix: 911de7c17 skips only the write when the stamp is refused; md_id and aliases are still projected (test_scanner_md_id.py).
- claude-read:R3 fix: same change as claude-deep:F5.
- claude-deep:F1 accept: owner, 2026-12-12, answered "受け入れる" after R-5 (R1b) showed no second block: Knowledge's id fill gets one 412 and logs one warning, the file and tags are unchanged.
- claude-verify:V1 accept: same owner decision as claude-deep:F1; a scanned CRLF note has md_id in the database only, and its alias links resolve (R-5 R1).
- claude-deep:F2 accept: js-yaml 4 is the loader the spec's step 6 check names; gray-matter's js-yaml 3 only seeds content-mode chips, and a scalar both read differently is refused by the step 6 check rather than written.
- claude-read:R1 accept: the dependency is the js-yaml 4 the spec's check names; touch-point wording only.
- claude-read:R2 accept: the shim types only the two calls the code makes; no behaviour depends on it.
- claude-read:R4 accept: test file placement only.
- unspecified 1, 6 (md_id recorded without a file stamp) accept: same owner decision as claude-deep:F1.
- unspecified 2 fix: same change as claude-deep:F5.
- unspecified 3, 8 (no-op burst calls onSaveSuccess) accept: one extra refetch, nothing visible.
- unspecified 4, 7 (numeric tag entry in content mode) accept: needs a numeric tag; the chip goes on the next buffer change.
- unspecified 5 (412 on Knowledge id fill) accept: same owner decision as claude-deep:F1.
- unspecified 9 (integer beyond 2^53 in a flow list) accept: does not occur in ordinary notes.
- r7 claude-read:R1 fix: 31863c169 leaves the BOM in the body when a block is created (editTags unit case).
- r7 claude-deep:D1 accept: a skipped stamp keeps recording md_id, as registration did before this branch (it always assigned one); the owner accepted the database-only id under claude-deep:F1. test_scanner_md_id.py now asserts it. PUT content keeps its own rule.
- r7 claude-read:R2 accept: same as r7 claude-deep:D1.
- r7 claude-deep:D2 accept: the direct editTags cases in frontmatter.test.ts guard the BOM rows; the parity table stays as the core/browser drift guard.
- r7 unspecified 1, 3 accept: same as r7 claude-deep:D1.
- r7 unspecified 2 fix: same change as r7 claude-read:R1.
- r7 unspecified 4 accept: the browser loaders strip a BOM before a buffer exists.
- R-5 not re-run for 31863c169: it changes only a BOM-prefixed buffer, which no loader produces (fileContent.ts and the Knowledge editor both decode with res.text()).
- r8 claude-deep:E1 accept: needs two or more leading BOMs, which only hand-made text has; the browser loaders strip one before editTags sees it.
- r8 claude-read:R1 accept: needs a BOM in mid-file right after the closing line, which only hand-made text has.
- r8 claude-read:R2 accept: same as r7 claude-deep:D1; the next web save reuses the recorded id.
- r8 unspecified 1, 3 accept: same as r7 claude-deep:D1.
- r8 unspecified 2, 4 accept: needs a BOM-prefixed buffer, which no loader produces; core reads the same body.
