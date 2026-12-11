# Triage: r8

## Trajectory

This run:
- claude-read: Read in order, the whitespace fixes run r6 → 7f3eb6d → fede86b. 7f3eb6d (after r6) added a blank-line sentinel, tab-to-NBSP mapping, and a branch with a new renderer prediction: markdown-it trims a leading U+00A0 at paragraph start, so write '&nbsp;'. fede86b (after r7) changes the same area again, but it generalises rather than adding a parallel case. The ASCII-only `lstrip(\" \\t\")` becomes `lstrip()`, and the hard-coded '&nbsp;' becomes a numeric entity for whatever the first indent character is. Its prediction is a widened form of the previous round's (markdown-it trims every Unicode whitespace character at paragraph start and decodes entities only afterwards). It also adds a small three-way per-character mapping: space, tab, or keep. So each round has again added a prediction about markdown-it's whitespace handling in the same place, which means the design is still being patched, but this round replaced a special case with a general rule and removed the constant. This round raised no new defect.

Earlier runs:
- r7 / claude-read: Only one fix commit (7f3eb6d) is shown since r6. It removed one rule: the strip('  ') blank-line test became an explicit '' sentinel, which is simpler. It added a new branch and a new prediction about the renderer: at the start of a paragraph, the indent is written as '&nbsp;' because markdown-it trims a leading U+00A0. The indentation handling from the earlier round (spaces to U+00A0, so they never form a code block) also rested on predictions about how markdown-it treats whitespace. This round adds another prediction in the same area, and the U+3000 gap (CR-1) shows the list is still incomplete. So the whitespace part of the design is being patched case by case, not settled. The rest of the extractor did not change.

C findings so far: 0

## Verdict

Verdict: PASS

Reasons:
- none

## Read coverage

Product files:
- addons/knowledge/app/services/extractor.py — full: Read the whole file at HEAD.
- addons/knowledge/app/services/extractors/__init__.py — full: The diff hunk covers the whole module body, the imports and the REGISTRY.
- addons/knowledge/app/services/extractors/base.py — full: Read the changed hunk, the ExtractedArticle dataclass with its new `vouched` field, in the diff together with the enclosing class. The rest of the file did not change in this commit.
- addons/knowledge/app/services/extractors/sites/x.py — full: Read the whole new file in the diff, and re-read lines 140-229 at HEAD, including the fixed _render_text and _escape_line.
- addons/knowledge/app/services/worker.py — full: Read lines 180-219 at HEAD: the changed hunk and its whole enclosing function, _process.
- addons/knowledge/requirements-test.txt — full: The changed hunk, an appended block of three pins, is the whole change; read in the diff.

Test files:
- addons/knowledge/tests/fixtures/x_article.html — partial: Scanned in the diff for the article key, the copies of the focal post and url_entities; did not read every serialized block.
- addons/knowledge/tests/fixtures/x_long.html — partial: Scanned in the diff for the focal post, the thread post, note_tweet and media_entities2.
- addons/knowledge/tests/fixtures/x_long.md — full: Read the whole golden in the diff.
- addons/knowledge/tests/fixtures/x_long_thread.md — full: Read the whole golden in the diff.
- addons/knowledge/tests/fixtures/x_one.html — partial: Scanned in the diff for the three copies of the focal post and their fields.
- addons/knowledge/tests/fixtures/x_one.md — full: Read the whole golden in the diff.
- addons/knowledge/tests/fixtures/x_reply.html — partial: Scanned in the diff for the reply and parent copies and display_text_range.
- addons/knowledge/tests/fixtures/x_reply.md — full: Read the whole golden in the diff.
- addons/knowledge/tests/fixtures/x_two.html — partial: Scanned in the diff for the focal post copies and media_entities2.
- addons/knowledge/tests/fixtures/x_two.md — full: Read the whole golden in the diff.
- addons/knowledge/tests/test_worker.py — partial: Read only the added hunk: _run_one and the two I7 tests.
- addons/knowledge/tests/test_x_extractor.py — full: Read the whole new file in the diff and the fix-commit hunk that adds three U+3000 cases.

## Unspecified behavior, recorded

- claude-read: When the first line of a paragraph is indented, the first indent character is stored in the raw .md as a numeric character reference (`&#xA0;` or `&#x3000;`), not as the character itself.
  - F3 × I2 = 6, claude-read: Japanese posts often indent paragraphs with a full-width space, so the raw note text that search, Ask and external editors such as Obsidian see shows `&#x3000;` at each paragraph start, while the preview shows a space.
  - F3 × I2 = 6, claude-verify: Any post whose paragraph starts with an indent, which is common in Japanese posts that use a full-width space, gets `&#x3000;` or `&#xA0;` in the raw .md (x.py:194-198); the preview renders correctly, but anyone reading or editing the raw file sees an entity instead of the space.
- claude-read: A line of the post that holds only Unicode whitespace (for example a single U+3000 used as a spacer) is turned into a blank line, so it renders as a paragraph break, and several such lines collapse into one break.
  - F1 × I1 = 1, claude-read: A post that uses full-width-space lines for extra vertical spacing shows a single paragraph gap in the preview instead of the taller gap it has on X.
  - F2 × I2 = 4, claude-verify: A post that uses a U+3000-only line as a spacer has that line turned into an empty line (x.py:184-186), and the consecutive empty lines render as a single paragraph break, so the user sees less vertical space than in the original post, while the text stays intact.
- claude-read: Leading whitespace other than space, tab and U+3000 that Python counts as whitespace (U+00A0, U+2000-U+200A, control separators) is kept as typed. Only the first such character at the start of a paragraph is turned into an entity.
  - F0 × I1 = 0, claude-read: Posts typed on X almost never start a line with these characters, and when one does, the only visible effect is a slightly different indent width.
  - F1 × I1 = 1, claude-verify: Leading U+00A0 or U+2000-U+200A in a post is copied through unchanged, except that the first character at the start of a paragraph becomes an entity (x.py:190-198); the user sees the rendered indent as typed, so the only effect is a small inconsistency in the raw file.

## Findings

A: 0
B: 0
C: 0


## Not verified

- claude-read: I did not run the tests or markdown-it-py. The claims that the paragraph rule trims before entity decoding, and that the newline rule skips only space and tab, come from reading and from what I know of markdown-it, not from execution.
- claude-read: I did not check that the core JS MarkdownPreview decodes `&#x3000;` and handles a U+3000 at the start of a continuation line the same way markdown-it-py does.
- claude-read: I did not read `_publish` or the drive write path to confirm that the body is written unchanged and that leading or trailing whitespace is not stripped again.
- claude-read: I did not check whether X actually keeps a leading U+3000 or tab in full_text and note text.
- claude-read: I did not read the generic pipeline (generic.py, preprocess.py) or the test_worker.py helpers _insert_job and _get_job.
- claude-verify: I did not run the markdown-it-py rendering, because I cannot execute code; the rendering behavior is inferred by reading the code.
- claude-verify: I did not re-check invariants I1-I7, I9 or I10 in depth, since no findings were submitted against them.
- claude-verify: I did not read the test files or the fixtures and goldens.

TOTAL: 0 findings
