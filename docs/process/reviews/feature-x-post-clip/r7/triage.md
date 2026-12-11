# Triage: r7

## Trajectory

This run:
- claude-read: Only one fix commit (7f3eb6d) is shown since r6. It removed one rule: the strip('  ') blank-line test became an explicit '' sentinel, which is simpler. It added a new branch and a new prediction about the renderer: at the start of a paragraph, the indent is written as '&nbsp;' because markdown-it trims a leading U+00A0. The indentation handling from the earlier round (spaces to U+00A0, so they never form a code block) also rested on predictions about how markdown-it treats whitespace. This round adds another prediction in the same area, and the U+3000 gap (CR-1) shows the list is still incomplete. So the whitespace part of the design is being patched case by case, not settled. The rest of the extractor did not change.

Earlier runs:
- none

C findings so far: 0

## Verdict

Verdict: FAIL

Reasons:
- open finding claude-read:CR-1 is bucket A or BLOCKER

## Read coverage

Product files:
- addons/knowledge/app/services/extractor.py — full: I read the whole file.
- addons/knowledge/app/services/extractors/__init__.py — full: I read the whole file.
- addons/knowledge/app/services/extractors/base.py — full: I read the whole file.
- addons/knowledge/app/services/extractors/sites/x.py — full: I read the whole file at HEAD, including the fixed _render_text.
- addons/knowledge/app/services/worker.py — full: I read lines 170-229: the changed hunk and its whole enclosing function, _process.
- addons/knowledge/requirements-test.txt — full: I read the whole file.

Test files:
- addons/knowledge/tests/fixtures/x_article.html — partial: I scanned it in the diff for the article key, the copies of the focal post and the url_entities. I did not read every serialized block.
- addons/knowledge/tests/fixtures/x_long.html — partial: I scanned it in the diff for the focal post, the thread post 2111437355303551260, note_tweet and media_entities2.
- addons/knowledge/tests/fixtures/x_long.md — full: I read the whole golden in the diff.
- addons/knowledge/tests/fixtures/x_long_thread.md — full: I read the whole golden in the diff.
- addons/knowledge/tests/fixtures/x_one.html — partial: I scanned it in the diff for the three copies of the focal post and their fields.
- addons/knowledge/tests/fixtures/x_one.md — full: I read the whole golden in the diff.
- addons/knowledge/tests/fixtures/x_reply.html — partial: I scanned it in the diff for the reply and parent copies and display_text_range.
- addons/knowledge/tests/fixtures/x_reply.md — full: I read the whole golden in the diff.
- addons/knowledge/tests/fixtures/x_two.html — partial: I scanned it in the diff for the focal post copies and media_entities2.
- addons/knowledge/tests/fixtures/x_two.md — full: I read the whole golden in the diff.
- addons/knowledge/tests/test_worker.py — partial: I read only the added hunk: _run_one and the two I7 tests.
- addons/knowledge/tests/test_x_extractor.py — full: I read the whole new file in the diff and the fix-commit hunk.

## Unspecified behavior, recorded

- claude-read: An indent at the start of a paragraph is stored as the literal entity '&nbsp;' followed by U+00A0 characters, not as U+00A0 only.
  - F1 × I1 = 1, claude-read: When a post's paragraph starts with spaces, the raw .md (search, Ask, external editors) shows '&nbsp;' in the text, while the preview renders it as a space.
  - F3 × I2 = 6, claude-verify: Any post whose paragraph starts with an indented line is stored with a literal '&nbsp;' in the Markdown, which the preview renders correctly but which shows up raw in the stored or exported note text.
- claude-read: A leading ideographic space (U+3000) on a paragraph's first line is dropped in the preview, but kept on continuation lines.
  - F2 × I2 = 4, claude-read: When a Japanese post indents a paragraph with 全角スペース, the preview loses that indent on the paragraph's first line.
  - F3 × I3 = 9, claude-verify: A Japanese post that indents a paragraph with a full-width space loses that indent in the preview on the paragraph's first line but keeps it on later lines, so the indentation is silently inconsistent, though the text itself is intact.
- claude-read: Each leading tab counts as exactly 4 no-break spaces, with no tab stops, so a mix such as ' \t' becomes 5.
  - F0 × I1 = 0, claude-read: Mixed space and tab indentation essentially never appears in posts typed on X, and the difference is one column.
  - F1 × I1 = 1, claude-verify: A post with a leading tab, which is rare on X, gets a fixed 4-space indent (and a space-plus-tab mix gets 5) instead of tab-stop alignment, a trivial visual difference.
- claude-verify: A line that holds only U+3000 is not treated as blank by the extractor (x.py:184-187), so it does not produce a paragraph break the way a whitespace-only ASCII line does. It is written as a text line with hard breaks around it.
  - F1 × I2 = 2, claude-verify: A post that separates paragraphs with a line containing only a full-width space renders as one paragraph with an empty-looking line, instead of as a paragraph break, which is a minor layout difference.
  - single-scored

## Findings

A: 1
B: 0
C: 0

### claude-read:CR-1 — bucket A, LOW, open

Claim: Only ASCII spaces and tabs at the start of a line become no-break spaces. A leading ideographic space (U+3000), the usual Japanese paragraph indent, is left as it is, and markdown-it drops it whenever the line opens a paragraph.
Impact: A Japanese post that indents its first line, or the first line after a blank line, with 全角スペース shows that line without the indent in the preview. The author's leading space is lost, which goes against I8 ('leading spaces survive'). The same indent on a continuation line survives, so indentation is kept on some lines and not others.
Evidence: x.py:184 `line.lstrip(" \t")` and x.py:188-193 build the NBSP or &nbsp; indent only from U+0020 and U+0009. The comment at x.py:191-192 already notes that markdown-it trims whitespace from the start of a paragraph. The paragraph rule takes getLines(...).strip(), and Python's str.strip (JS .trim in the core preview) also strips U+3000. The newline rule skips only space and tab, so U+3000 survives on continuation lines. _LITERAL_TEXTS and the new cases (test_x_extractor.py, '  先頭の字下げ', '本文\n\n  段落頭の字下げ') use only ASCII spaces.
Repro: not_reproduced (read-only). Add "　先頭の字下げ\n次の行" to _LITERAL_TEXTS. Expected: _visible gives "先頭の字下げ\n次の行", without the leading U+3000, which differs from _normalised(text).
Introduced: introduced
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> At the start of a paragraph, also protect a leading U+3000 (and other Unicode whitespace), for example by writing the first such character as an entity (&#x3000;) as is already done with &nbsp;. Add a U+3000 case to _LITERAL_TEXTS.

</details>

## Not verified

- claude-read: I did not run the tests or markdown-it-py. The claim that the paragraph rule strips U+3000 rests on my reading of markdown-it-py (getLines(...).strip()) and on Python's str.isspace, not on execution.
- claude-read: I did not check whether the core MarkdownPreview (JS markdown-it) trims exactly as markdown-it-py does for U+3000. JS .trim() also removes U+3000, so I expect the same result.
- claude-read: I did not read the generic pipeline (generic.py, preprocess.py) or the helpers _insert_job and _get_job in test_worker.py.
- claude-read: I did not check whether X keeps a leading U+3000 in full_text and note text.
- claude-verify: Did not run markdown-it-py to observe the rendered output; the trim behaviour comes from what I know of markdown-it's paragraph rule.
- claude-verify: Did not check whether extract_article or the worker strips U+3000 at the very start of the body before storage.
- claude-verify: Did not review the rest of the diff (worker, dispatcher, docs) beyond the CR-1 code path.

TOTAL: 1 findings
