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
- open finding claude-read:R1 is bucket A or BLOCKER

## Read coverage

Scope: full (ordinal 1)

Product files:
- addons/intelligence/app/name_words.py — full: Read the whole file.
- addons/intelligence/app/routers/suggested_tag_index.py — full: Read the whole file.
- addons/intelligence/app/workers/auto_tags.py — full: Read the whole file.
- addons/intelligence/frontend/AiTagsPage/AiTagsPageContainer.tsx — full: Read the whole file.
- addons/intelligence/frontend/AiTagsPage/AiTagsPagePresenter.tsx — full: Read the whole file.
- addons/intelligence/frontend/aiTagsDismissAllHarness.ts — full: Read the whole file.
- addons/intelligence/frontend/api.ts — full: Read the changed hunk with its neighbouring functions, lines 690-759.
- addons/intelligence/frontend/messages/en.json — full: Read the changed hunk within the aiTags block, lines 730-779.
- addons/intelligence/frontend/messages/ja.json — full: Read the changed hunk within the aiTags block, lines 730-779.
- addons/intelligence/manifest.json — full: Read the new route entry and its sibling entries, lines 710-764.

Test files:
- addons/intelligence/frontend/__tests__/aiTags.dismissAll.test.tsx — full: The new file was read in full from the diff supplied in the task; only its first 30 lines were also opened from disk.
- addons/intelligence/tests/ai_tag_name_db.py — full: The new file was read in full from the diff supplied in the task; the first 60 lines were also opened from disk.
- addons/intelligence/tests/test_spec_addon_230_name_words.py — full: The new file was read in full from the diff supplied in the task, not opened from disk.
- addons/intelligence/tests/test_spec_addon_231_dismiss_tag.py — full: The new file was read in full from the diff supplied in the task, not opened from disk.
- addons/intelligence/tests/test_spec_addon_231_manifest.py — full: The new file was read in full from the diff supplied in the task, not opened from disk.

## Unspecified behavior, recorded

- claude-read: The "N dismissed" line, the Dismiss all error lines and the Approve all fetch error are not cleared by the other bulk action or by card actions, so a stale "Nothing was changed" line or two identical fetch-error strips with different retry actions can remain.
  - F1 × I3 = 3, claude-read: After a failed or finished bulk action the user runs the other one on the same tag and sees an outdated message beside the new result.
  - F1 × I2 = 2, claude-verify: After a failed list fetch or request (or a result line left from an earlier Dismiss all), a later bulk or card action does not clear the message, so the user sees a stale or duplicated strip.
- claude-read: When the retry after a lost response (or any Dismiss all press) finds the list empty, the tag index is not reloaded, so the left tag list keeps the old tag row and count.
  - F1 × I3 = 3, claude-read: A lost response or a change in another tab leaves the empty state beside a tag row that still shows a count until the page is reloaded.
  - F1 × I2 = 2, claude-verify: Pressing Dismiss all after the tag's files were already handled elsewhere (another tab or a lost response) shows the empty state while the left tag list keeps the old row and count until reloaded.
- claude-read: After a successful response and until the file list reload finishes, or indefinitely if that reload fails, the dismissed cards stay with enabled buttons and the old header count beside the "N dismissed" line, and Approve on such a card adds the dismissed tag.
  - F0 × I3 = 0, claude-read: It takes a failed reload right after a successful request, or a click within that very short interval.
  - F2 × I3 = 6, claude-verify: After every successful Dismiss all the old cards stay enabled until the list reload lands, which is normally momentary on a LAN, so only a very fast click or a failed reload lets Approve re-add the dismissed tag.
- claude-read: Name runs are cut on the raw characters and combining marks (M*) end them, so a decomposed (NFD) title or a script with vowel signs yields word fragments that can drop a candidate equal to a fragment.
  - F0 × I3 = 0, claude-read: Scanned names are NFC, so it needs a hand-typed NFD title or a name in a script that uses combining marks, after which a fragment candidate is silently missing.
  - F0 × I4 = 0, claude-verify: Core normalizes scanned and renamed paths to NFC (scanner.py:352-357), so fragmenting needs a decomposed hand-typed title or a script with combining vowel signs, which would silently drop a candidate equal to a fragment.
- claude-read: A tag change by browser navigation closes an open Dismiss all dialog without any message.
  - F0 × I1 = 0, claude-read: Pressing Back while the dialog is open makes it disappear and nothing is dismissed.
  - F1 × I1 = 1, claude-verify: Using browser back or forward while the Dismiss all dialog is open closes it silently and nothing is dismissed.

## Findings

A: 1
B: 5
C: 0

### claude-read:R1 — bucket A, LOW, open

Claim: "Retry the N failed files", which re-runs Approve all, can start while a card action is in flight.
Impact: After a partly failed Approve all, the user can press Dismiss on a failed card and then the retry button before the dismissal returns, so the retry can add to that file the tag the user is dismissing, and both paths can lower the tag row count for the same file.
Evidence: addons/intelligence/frontend/AiTagsPage/AiTagsPageContainer.tsx:749-754 handleRetryFailed checks `bulkLocked` but not `busyIds.size > 0`, unlike handleApproveAll (561-569) and handleDismissAll (677-685). AiTagsPagePresenter.tsx:293 renders the retry button with no `disabled`. It therefore also looks enabled, but does nothing, while Dismiss all is loading or running. The I9 card-in-flight test in aiTags.dismissAll.test.tsx clicks only the two header buttons.
Repro: Not executed. Traced: Approve all with one failed save; hold POST /suggested-tag-index/dismiss; press Dismiss on the failed card; press the retry button; runApproveAll starts and calls saveFileTags for that id.
Introduced: pre-existing
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> Return from handleRetryFailed when busyIds.size > 0, disable the retry button under the same condition as the header buttons, and add that button to the I9 test.

</details>

### claude-read:R2 — bucket B, LOW, open

Claim: When a file has any name word, the k-NN channel now removes already-applied tags before its 10-item cut, so lower-ranked k-NN tags take their places, which the other two channels and the previous code do not do.
Impact: For an image or video that already carries tags, the suggestions and LLM reference candidates can contain extra 11th-or-later k-NN tags even when no candidate is a name word, and without an LLM these can push CLIP candidates out of the merged 10.
Evidence: addons/intelligence/app/workers/auto_tags.py:486 asks for 10 + len(names), and 494-498 filters names and existing tags, then slices to 10. CLIP (453-459) and TF-IDF (522-533) cut first and drop existing tags afterwards. With no name words tag_knn returns only 10, so existing tags still consume slots as before.
Repro: not_reproduced. Traced: k-NN ranks t01..t14, the file carries t01 and t02 and has two name words that match no candidate; the previous code yields t03..t10, the new code yields t03..t12.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Cut to _MAX_KNN_CANDIDATES after the name filter and before the existing-tag filter.

</details>

### claude-read:R3 — bucket B, INFO, open

Claim: Unplanned touch point: the new file addons/intelligence/frontend/aiTagsDismissAllHarness.ts, which the review classifies as a product file, is not in the touch-point list.
Impact: No user-visible effect; it is a test fake that lives outside __tests__.
Evidence: addons/intelligence/frontend/aiTagsDismissAllHarness.ts:1-119 imports vitest and is imported by aiTags.dismissAll.test.tsx; the Touch points section names api.ts, the two AiTagsPage files and the two message files for the frontend.
Repro: Compare the Touch points list with the product file list of the diff.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:R4 — bucket B, INFO, open

Claim: Unplanned touch points: auto_tags.py also changes _generate_candidates, _safe_clip_candidates and _safe_knn_candidates and adds _get_name_words, while the touch-point entry names only _process_file, _safe_tfidf_candidates and _filter_tags.
Impact: No direct user effect; the CLIP and k-NN paths are changed beyond what the list announces.
Evidence: addons/intelligence/app/workers/auto_tags.py:364-416, 429-459, 462-498 and 614-631. Spec section 7 mentions some of these functions, but the Touch points line does not.
Repro: Compare the diff hunks with the Touch points entry for auto_tags.py.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:R5 — bucket B, INFO, open

Claim: Unplanned touch point: the diff changes the logging of the shared _load_index, which the two existing GET routes use, and the new route reads indexed_files, while the list names only the new route for this file and omits indexed_files from the tables.
Impact: A failed core read on the tag list and file list routes now logs a traceback; there is no change in their responses.
Evidence: addons/intelligence/app/routers/suggested_tag_index.py:81-85 adds exc_info=True inside _load_index, which is called at lines 140, 167 and 254; line 55 joins indexed_files.
Repro: Compare the diff hunk in _load_index with the Touch points entries for the router and the search DB tables.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:R6 — bucket B, INFO, open

Claim: Unplanned touch points: the new test files and the shared test database helper are not in the touch-point list.
Impact: No user-visible effect.
Evidence: addons/intelligence/tests/ai_tag_name_db.py, test_spec_addon_230_name_words.py, test_spec_addon_231_dismiss_tag.py, test_spec_addon_231_manifest.py and frontend/__tests__/aiTags.dismissAll.test.tsx are added. The only test in the list, test_spec_addon_218_ai_tag_manifest.py, is not changed by the diff; the new 231 manifest test pins the new route instead.
Repro: Compare the Touch points list with the test file list of the diff.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

## Not verified

- claude-read: No test, build, type check or mutation was run; all behavior and mutation statements come from reading the code.
- claude-read: The UI for a tag with more than 10,000 files and layout at any width were not observed.
- claude-read: The real proxy, its timeout and body handling, and locked or policy-off drives were not exercised; only the path matching code was read.
- claude-read: Write-lock hold time for a 10,000-file dismissal against concurrent indexer writes was not measured.
- claude-read: The existing harness aiTagsHarness.ts and the older test suites were not read in full.
- claude-verify: No test, build or application run was executed; every reproduction is by reading the code.
- claude-verify: The base (origin/develop) version and the diff could not be read, so whether a given line was introduced by this change (for example exc_info in _load_index) is inferred.
- claude-verify: The 230 and 231 manifest and name-word tests were not reviewed line by line.
- claude-verify: The drive-policy and locked-drive behavior of the core proxy (I10) was not traced.
- claude-verify: Whether titles edited in core are NFC-normalized was not traced.

TOTAL: 6 findings
