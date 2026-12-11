# Triage: r6

## Trajectory

This run:
- none

Earlier runs:
- none

C findings so far: 0

## Verdict

Verdict: FAIL

Reasons:
- open finding claude-read:CR-2 is bucket A or BLOCKER
- open finding claude-read:CR-3 is bucket A or BLOCKER

## Read coverage

Product files:
- addons/knowledge/app/services/extractor.py — full: I read the whole file.
- addons/knowledge/app/services/extractors/__init__.py — full: The diff hunk covers the whole registry module body.
- addons/knowledge/app/services/extractors/base.py — full: I read the whole file.
- addons/knowledge/app/services/extractors/sites/x.py — full: I read the whole file.
- addons/knowledge/app/services/worker.py — full: I read lines 170-229, which hold the changed hunk and its whole enclosing function, _process.
- addons/knowledge/requirements-test.txt — full: The changed hunk is the whole change, an appended block of three pins, read in the diff.

Test files:
- addons/knowledge/tests/fixtures/x_article.html — missing from coverage
- addons/knowledge/tests/fixtures/x_long.html — missing from coverage
- addons/knowledge/tests/fixtures/x_long.md — missing from coverage
- addons/knowledge/tests/fixtures/x_long_thread.md — missing from coverage
- addons/knowledge/tests/fixtures/x_one.html — missing from coverage
- addons/knowledge/tests/fixtures/x_one.md — missing from coverage
- addons/knowledge/tests/fixtures/x_reply.html — missing from coverage
- addons/knowledge/tests/fixtures/x_reply.md — missing from coverage
- addons/knowledge/tests/fixtures/x_two.html — missing from coverage
- addons/knowledge/tests/fixtures/x_two.md — missing from coverage
- addons/knowledge/tests/test_worker.py — missing from coverage
- addons/knowledge/tests/test_x_extractor.py — missing from coverage

## Unspecified behavior, recorded

- claude-read: A line of only ASCII spaces in a post becomes NBSPs and merges the lines around it into one rendered line.
  - F1 × I3 = 3, claude-read: When a post contains a space-only line, the preview loses the paragraph break and the line breaks around it.
  - F1 × I3 = 3, claude-verify: A post that uses an ASCII-space-only line as a spacer has the lines around it merged into one rendered line in the preview, which is visibly wrong but easy to fix by hand.
- claude-read: Tab-indented lines are not converted to no-break spaces and can render as a code block.
  - F1 × I3 = 3, claude-read: When a post has a line that starts with a tab after a blank line, the preview shows it as a monospace code block.
  - F1 × I3 = 3, claude-verify: A post with a tab-indented line after a blank line shows that line as a code block with stray backslashes; tabs are rare in posts typed on X.
- claude-read: A bare http(s) URL in the post text is protected greedily up to whitespace or < >, so Markdown characters directly after it (Japanese text with *, _, [ ]) are not escaped.
  - F1 × I2 = 2, claude-read: A rare non-t.co URL written with no following space could have the text after it rendered as emphasis or a link.
  - F1 × I3 = 3, claude-verify: X wraps almost all URLs in t.co, which are handled separately, so a bare http(s) URL followed directly by Markdown characters is rare; when it happens, the following *, _ or [ ] can render as formatting.
- claude-read: When the X body exceeds the clip ceiling, the X extractor raises, the dispatcher logs it and falls back to the generic pipeline instead of failing the clip.
  - F0 × I2 = 0, claude-read: It needs a post larger than CLIP_MAX_BODY_BYTES, which no ordinary post reaches.
  - F0 × I3 = 0, claude-verify: A single post, even a long note post, does not reach the clip size ceiling in ordinary use, so the fallback to the generic pipeline does not happen.
- claude-read: If the first embedded copy of the post lacks display_text_range while a later copy has it, the trailing media t.co link is written into the body as an autolink.
  - F1 × I2 = 2, claude-read: It depends on X's order of embedded results. The measured pages put the full copy first, but a reorder would add a stray https://t.co link above the images.
  - F1 × I2 = 2, claude-verify: Embedded copies of the same post from X's GraphQL normally carry the same fields, so a trailing media t.co autolink would appear only in an unusual page shape and only adds one stray link line.

## Findings

A: 2
B: 1
C: 0

### claude-read:CR-2 — bucket A, LOW, open

Claim: A post line that holds only ASCII spaces becomes a line of only U+00A0. markdown-it does not treat that line as blank, but _render_text joins it with plain newlines, so the line breaks around it render as soft breaks and the lines run together.
Impact: A post such as "行1\n \n行2" is stored as "行1\n \n行2". The preview shows one paragraph, 行1 and 行2 on one line separated by spaces. The paragraph break and line breaks the author typed are lost, against I8.
Evidence: x.py:184-185 turns the leading spaces of a space-only line into U+00A0. x.py:193 then treats that line as blank because of strip("  ") and appends "\n" instead of "  \n" on both sides. markdown-it counts only space and tab when it decides whether a line is empty, so the NBSP line continues the paragraph and the joins are softbreaks. No entry in _LITERAL_TEXTS in test_x_extractor.py has a whitespace-only line, so _visible would not show the `<softbreak>` marker in any test.
Repro: not_reproduced (read-only). Add "行1\n \n行2" to _LITERAL_TEXTS. Expected: _visible shows `行1<softbreak> <softbreak>行2` or similar and does not equal _normalised(text) == "行1\n\n行2".
Introduced: introduced
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> Treat a line whose stripped content is empty as truly empty: write "" instead of NBSPs. Add a whitespace-only-line case to _LITERAL_TEXTS.

</details>

### claude-read:CR-3 — bucket A, LOW, open

Claim: Only leading ASCII spaces become no-break spaces. A line indented with a tab keeps the tab, so after a blank line it renders as an indented code block.
Impact: A post whose paragraph starts with a tab-indented line, for example pasted code or a list, renders in the preview as a code block instead of literal text, against I8.
Evidence: x.py:184 `line.lstrip(" ")` strips only U+0020. _escape_line (x.py:201-219) does not handle a leading \t. _LITERAL_TEXTS covers only space indentation ("本文\n    四字下げ\n  二字下げ").
Repro: not_reproduced. Add "本文\n\n\tタブ下げ" to _LITERAL_TEXTS. Expected: _visible contains `<code_block>`.
Introduced: introduced
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> Also convert leading tabs, for example lstrip(" \t") with each tab mapped to NBSPs, and add a tab case to the I8 table.

</details>

### claude-read:CR-1 — bucket B, LOW, open

Claim: The diff rewrites addons/knowledge/README.md, a place that is not in the touch-point list of the declared invariants.
Impact: The addon README loses its quick start, configuration table and secret setup instructions and now only links to the core docs. The links point to docs/addons/knowledge.md, which does hold the secrets (9 matches for CORE_INTERNAL_SECRET / KNOWLEDGE_WEBHOOK_SECRET). Nothing a user runs changes, but the submodule bump ships an unplanned documentation change under a feature commit.
Evidence: In the diff, the hunk `addons/knowledge/README.md @@ -1,111 +1,17 @@` falls inside the submodule range f53c024..497dda8. The spec's touch points list x.py, extractors/__init__.py, base.py, extractor.py, worker.py, tests, requirements-test.txt, tests/fixtures/, docs/addons/knowledge.md and the gitlink. README.md is not among them. The current addons/knowledge/README.md:1-18 is the 18-line pointer version. docs/process/reviews/feature-x-post-clip/*.md never mentions README.
Repro: Compare the touch-point list in docs/specs/x-post-clip.md with the file headers in the submodule part of the diff. README.md is the only path in neither the list nor the implicit spec, INDEX or review set.
Introduced: unverified
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Either add `addons/knowledge/README.md` to the spec's touch points with a one-line reason, or move the README rewrite into a separate submodule commit and change outside this feature.

</details>

## Not verified

- claude-read: I did not run the test suite, so I did not confirm that markdown-it-py 4.3.0, linkify-it-py 2.2.0 and mdit-py-plugins 0.7.0 exist and install.
- claude-read: I did not verify that markdown-it-py treats an NBSP-only line as non-blank (CR-2); this is from my knowledge of the parser.
- claude-read: I did not check whether the README rewrite comes from this feature's submodule commit or from an earlier, unrelated submodule commit picked up by the gitlink bump.
- claude-read: I did not read the generic pipeline (generic.py, preprocess.py) or the test helpers _insert_job and _get_job in test_worker.py.
- claude-verify: I did not run markdown-it-py; the rendering behaviour comes from reading the code, based on its known blank-line and indent rules.
- claude-verify: I could not view the README hunk in the submodule diff (packed git objects); I inferred it by comparing the worktree README with the main checkout's README.
- claude-verify: I did not check whether X actually keeps space-only or tab-indented lines in full_text or note text.

TOTAL: 3 findings
