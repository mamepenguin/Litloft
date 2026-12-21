# Triage: r6

## Trajectory

This run:
- none

Earlier runs:
- none

C findings so far: 0

## Verdict

Verdict: PASS

Reasons:
- none

## Read coverage

Scope: full (ordinal 1)

Product files:
- addons/intelligence/app/database.py — partial: Read lines 1865-1895 (the new _create_rejected_tags_table and its neighbors) and the get_search_db / get_search_db_read definitions. The call site near line 197 was read through grep, not opened.
- addons/intelligence/app/indexer.py — partial: Read lines 3195-3244, the whole changed hunk of _purge_file with its context.
- addons/intelligence/app/purge.py — partial: Read through grep only: the docstring line and the _purge_file reuse at lines 50 and 79. The change is a one-line docstring.
- addons/intelligence/app/routers/files.py — full: Read lines 1925-2044, covering dismiss_suggested_tags in full and regenerate_suggested_tags.
- addons/intelligence/app/routers/suggested_tag_index.py — partial: Read lines 160-235, covering the whole dismiss_suggested_tag function.
- addons/intelligence/app/workers/auto_tags.py — partial: Read lines 205-304 and 355-604, covering _process_file, candidate generation, _filter_tags and _get_rejected_tags. The imports at the top of the file were not opened.
- addons/intelligence/app/workers/tag_knn.py — partial: Read lines 225-404, covering _load_tags_for_files, _load_rejections and recommend_tags_by_similarity in full. The import at line 29 was seen through grep.
- addons/intelligence/frontend/SuggestedTagsSection.test.tsx — partial: Read lines 200-271, covering the new test and its neighbors.
- addons/intelligence/frontend/SuggestedTagsSection.tsx — partial: Read lines 40-190, covering handleRegenerate and the render conditions around the setData(null) change.

Test files:
- addons/intelligence/tests/ai_tag_rejection_db.py — not_read: Not opened; judged from the diff in the prompt only.
- addons/intelligence/tests/test_auto_tags.py — not_read: Not opened; the diff is one stub line.
- addons/intelligence/tests/test_llm_routing_callers.py — not_read: Not opened; the diff is one stub line.
- addons/intelligence/tests/test_spec_addon_226_rejections.py — not_read: Not opened; judged from the diff in the prompt only.
- addons/intelligence/tests/test_spec_addon_227_knn_votes.py — not_read: Not opened; judged from the diff in the prompt only.
- addons/intelligence/tests/test_tag_knn.py — not_read: Not opened; the diff is one stub line.

## Unspecified behavior, recorded

- claude-read: Pressing Regenerate or Create again on the file page now clears the visible candidate list at once (setData(null)), so the old set is not shown while a new one is generated, and nothing is shown if the new run finds nothing.
  - F3 × I2 = 6, claude-read: It happens whenever someone presses Create AI tag candidates after Close. They see an empty section or a Generating row instead of the old candidates reappearing.
  - F4 × I2 = 8, claude-verify: Pressing Regenerate or Create again on the file page clears the old candidate list at once, so the user sees an empty section until the new run finishes (and sees nothing if it finds none), which is a minor visual change that is easy to understand.
- claude-read: The whole-row Dismiss now needs the core DB. If core cannot be read it answers 503 and the dismissal does not happen, and the file page swallows the error without telling the user.
  - F0 × I3 = 0, claude-read: It needs the core DB to be unreadable. The spec states the 503, but the silent swallow in the UI is not described.
  - F1 × I4 = 4, claude-verify: If the core DB cannot be read while the user presses Dismiss on the file page, the endpoint answers 503 (files.py:1953-1960) and handleDismiss swallows the error (SuggestedTagsSection.tsx:94-95), so the row stays visible with no message and the user has to retry; this is rare on a single-user LAN setup.

## Findings

A: 0
B: 2
C: 0

### claude-read:R1 — bucket B, LOW, open

Claim: The diff changes addons/intelligence/frontend/SuggestedTagsSection.tsx (handleRegenerate now calls setData(null)) and adds a test to SuggestedTagsSection.test.tsx, but the touch-point list says this file and the AI tags page are 'read only, unchanged'.
Impact: A user-visible behavior change that no invariant covers. On the file page, pressing Create again now removes the old candidate set at once. If the new run finds nothing (for example every candidate is rejected), the section stays empty. Before, the stale set remained until the poll replaced it. A reader who trusts the touch-point list would not look at the frontend.
Evidence: addons/intelligence/frontend/SuggestedTagsSection.tsx:101-104 (`setRegenerating(true); setData(null); setAcceptedTags(...); setHidden(false);`). Touch points in docs/specs/ai-tag-rejections.md: 'SuggestedTagsSection.tsx and the AI tags page: read only, unchanged'. New test at addons/intelligence/frontend/SuggestedTagsSection.test.tsx:245-270.
Repro: Read the diff. Open the file page with a pending set, press Close, then AI > Create AI tag candidates. Before the change, the old candidates reappear because setHidden(false) runs while data is still set. After the change they do not.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Either add the frontend change to the touch-point list and the spec, or drop the one-line change and its test from this commit.

</details>

### claude-read:R2 — bucket B, INFO, open

Claim: Three existing test files and one new helper outside the declared touch points are edited: test_auto_tags.py, test_llm_routing_callers.py and test_tag_knn.py each stub the new readers (_get_rejected_tags / _load_rejections), and tests/ai_tag_rejection_db.py is new.
Impact: Test-only. The stubs hide the new readers from the older tests, so those tests no longer exercise the real rejected_tags read. The new spec tests do cover it.
Evidence: test_auto_tags.py:434 `monkeypatch.setattr(at, "_get_rejected_tags", lambda fid: set())`; test_llm_routing_callers.py:45 (the same stub); test_tag_knn.py:44 `monkeypatch.setattr(tag_knn, "_load_rejections", lambda ids: {})`.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

## Not verified

- claude-read: I did not run any test or mutant.
- claude-read: I did not read the test files in full, only the diff in the prompt, and the test-file coverage entries say so.
- claude-read: I did not check whether require_drive / _get_indexed_file_or_404 in suggested_tag_index.py behave as I1 assumes.
- claude-read: I did not check the docs files (user guide, addon page, design-decisions) beyond the diff.
- claude-read: I did not verify the submodule pointer commit contents against the diff shown.
- claude-read: I did not check how get_tfidf_keywords_for_file and score_file_concepts treat an enlarged k / top_k.
- claude-verify: I did not run any tests or git commands, and I could not diff the commit, so I did not confirm which lines are new.
- claude-verify: I did not read auto_tags.py or tag_knn.py to check I3 to I8 (per-channel filtering before the cut, rejecter and carrier voting, I8 early return).
- claude-verify: I did not read database.py, indexer.py, purge.py or suggested_tag_index.py to check I1, I5 and I10.
- claude-verify: I did not verify the transaction and rollback behavior of get_search_db.
- claude-verify: I did not read the doc edits (design-decisions.md, intelligence.md, tags-and-relations.md) or the submodule pointer.

TOTAL: 2 findings
