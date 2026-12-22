# Triage: r7

## Trajectory

This run:
- claude-read: Only one earlier round (r6) is in the record, so a repeated pattern across rounds cannot be judged. This round's UI fix adds one more copy of the existing busy guard (bulkLocked or busyIds non-empty) plus a prop to carry it into the result panel; it adds no new state or prediction. The k-NN fix removes a divergence from the other channels and the earlier behavior by moving the cut, with no new branch or state. This is not yet design patching, though the guard now has to be repeated per control.

Earlier runs:
- none

C findings so far: 0

## Verdict

Verdict: PASS

Reasons:
- none

## Read coverage

Scope: full (ordinal 2)

Product files:
- addons/intelligence/app/name_words.py — full: Read the whole file.
- addons/intelligence/app/routers/suggested_tag_index.py — full: Read the whole file.
- addons/intelligence/app/workers/auto_tags.py — full: Read the whole file.
- addons/intelligence/frontend/AiTagsPage/AiTagsPageContainer.tsx — full: Read the whole file.
- addons/intelligence/frontend/AiTagsPage/AiTagsPagePresenter.tsx — full: Read the whole file.
- addons/intelligence/frontend/aiTagsDismissAllHarness.ts — full: Read the whole file.
- addons/intelligence/frontend/api.ts — full: Read lines 660-759, which contain the changed hunk and its neighbouring functions.
- addons/intelligence/frontend/messages/en.json — full: Read lines 728-782, which contain the changed hunk.
- addons/intelligence/frontend/messages/ja.json — full: Read lines 728-782, which contain the changed hunk.
- addons/intelligence/manifest.json — full: Read the new route entry and its sibling entries, lines 715-764.

Test files:
- addons/intelligence/frontend/__tests__/aiTags.dismissAll.test.tsx — full: Read the whole new file from the diff supplied in the task, and lines 560-729 from disk.
- addons/intelligence/tests/ai_tag_name_db.py — full: Read the whole new file from the diff supplied in the task.
- addons/intelligence/tests/test_spec_addon_230_name_words.py — full: Read the whole new file from the diff supplied in the task.
- addons/intelligence/tests/test_spec_addon_231_dismiss_tag.py — full: Read the whole new file from the diff supplied in the task.
- addons/intelligence/tests/test_spec_addon_231_manifest.py — full: Read the whole new file from the diff supplied in the task.

## Unspecified behavior, recorded

- claude-read: Retrying failed Approve all files also adds the tag to a failed file whose candidate the user has since dismissed from its card.
  - F1 × I6 = 6, claude-read: Dismissing one failed card and then pressing the retry button for the rest silently puts the dismissed tag on that file.
  - F1 × I6 = 6, claude-verify: After a partly failed Approve all, dismissing a failed card and then pressing the retry button adds the just-dismissed tag to that file if the failure cause has cleared.
- claude-read: After a successful Dismiss all and until the file list reload finishes, or indefinitely if that reload fails, the dismissed cards stay with enabled buttons and the old header count, and Approve on such a card adds the dismissed tag.
  - F1 × I3 = 3, claude-read: A very fast click or a failed reload right after the request leaves stale cards beside the "N dismissed" line.
  - F2 × I3 = 6, claude-verify: After a successful Dismiss all the old cards and count remain enabled until the file list reload lands, usually momentarily on a LAN, so only a very quick Approve or a failed reload re-adds a dismissed tag.
- claude-read: The "N dismissed" line, the Dismiss all error lines and the Approve all fetch error are not cleared by the other bulk action or by card actions.
  - F1 × I2 = 2, claude-read: Running another action on the same tag after a failed or finished bulk action leaves an outdated or duplicated message on screen.
  - F1 × I2 = 2, claude-verify: After a failed bulk action or a finished Dismiss all, running another bulk or card action leaves the earlier message on screen, so the user sees a stale strip.
- claude-read: When a Dismiss all press finds the list empty, the tag index is not reloaded, so the left tag list keeps the old tag row and count.
  - F1 × I2 = 2, claude-read: After a lost response or a change in another tab, the empty state appears beside a tag row that still shows a count until the page is reloaded.
  - F1 × I2 = 2, claude-verify: Pressing Dismiss all after the tag's files were handled elsewhere shows the empty state while the left tag list keeps the old row and count until it is reloaded.
- claude-read: The retry buttons in the error strips look enabled while a bulk action or card action holds the page, but pressing them does nothing.
  - F0 × I2 = 0, claude-read: It needs an error strip still shown while another action is running, and the click is then silently ignored.
  - F1 × I1 = 1, claude-verify: A leftover error strip's retry button pressed while another bulk or card action holds the page looks enabled but does nothing.
- claude-read: Name runs are cut on the raw characters and combining marks end them, so a decomposed title or a script with vowel signs yields word fragments that can drop a candidate equal to a fragment.
  - F0 × I4 = 0, claude-read: It needs a decomposed hand-typed title or a name in a script with combining marks, after which a fragment candidate is silently missing.
  - F0 × I4 = 0, claude-verify: It needs a decomposed hand-typed title or a script with combining vowel signs, after which a candidate equal to a word fragment is silently not suggested.
- claude-read: A tag change by browser navigation closes an open Dismiss all dialog without any message.
  - F1 × I1 = 1, claude-read: Using browser back or forward while the dialog is open makes it disappear and nothing is dismissed.
  - F1 × I1 = 1, claude-verify: Using browser back or forward while the Dismiss all dialog is open closes it without a message and nothing is dismissed.
- claude-verify: handleApproveAll does not check that the selected tag is unchanged after its list fetch, so after browser navigation during the fetch an unavailable or empty result for the old tag is written into the new tag's pane.
  - F0 × I3 = 0, claude-verify: It needs browser back or forward inside a momentary list fetch whose result is empty or unavailable, after which the other tag's pane briefly or persistently looks empty.
  - single-scored

## Findings

A: 0
B: 2
C: 0

### claude-read:R1 — bucket B, LOW, open

Claim: "Retry the N failed files" still includes a failed file whose candidate the user has since dismissed from its card, so the retry adds the dismissed tag to that file.
Impact: After a partly failed Approve all, the user can dismiss the tag on a failed card, wait for it to finish, press the retry button for the other failures, and get the dismissed tag added to the dismissed file as a real tag; the file is also recorded as rejecting it.
Evidence: addons/intelligence/frontend/AiTagsPage/AiTagsPageContainer.tsx:530-534 handleDismiss drops the id from heldIds and the tag row but leaves result.failed unchanged; lines 749-753 build the retry ids from result.failed; runApproveAll calls approveFile(id, tag, true) at line 627, which only skips a file that already carries the tag and otherwise saves it (lines 110-128). The R1 fix of this round blocks only the in-flight case (line 750).
Repro: Not executed. Traced: Approve all over four files with one failing save; press Dismiss on the failed card and let it succeed; remove the save fault; press the retry button; saveFileTags is called for the dismissed file.
Introduced: pre-existing
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Remove a file from result.failed when a card Approve or Dismiss on it succeeds, or filter the retry ids by the held ids.

</details>

### claude-read:R2 — bucket B, LOW, open

Claim: No test fails if the k-NN cut-order fix of this round is reverted, or if its 10-item slice is removed.
Impact: A later edit can again let already-applied tags be backfilled by 11th-or-later k-NN tags on images and videos whose names have words, changing suggestions and LLM reference candidates with a green test run.
Evidence: addons/intelligence/app/workers/auto_tags.py:494-498 is the fix; the fix commit changes no Python test. The k-NN tests in addons/intelligence/tests/test_spec_addon_230_name_words.py give the source file no applied tags, and in the I3 cases four name words are removed from a request of 14, leaving at most 10 without the slice.
Repro: Mutation traced by reading, not run: restore the previous comprehension (filter names and existing tags, then slice); the outputs differ only when the source file carries a tag ranked in the k-NN list and has name words, which no test read or searched sets up.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Add a worker test where the file carries a top-ranked k-NN tag, has a name word matching no candidate, and more than ten k-NN tags exist; assert the 11th is not suggested.

</details>

## Not verified

- claude-read: No test, build, type check or mutation was run; all behavior and mutation statements come from reading the code.
- claude-read: The base version on origin/develop was not read; whether a behavior predates the change is inferred from the diff.
- claude-read: The real proxy, its timeout and body handling, and locked or policy-off drives were not exercised.
- claude-read: Layout at any width and the UI for a tag with more than 10,000 files were not observed.
- claude-read: Write-lock hold time for a 10,000-file dismissal was not measured.
- claude-read: The existing frontend harness aiTagsHarness.ts and the older test suites were not read in full.
- claude-read: Only the r6 record and its fix commit were supplied; earlier rounds' diffs were not read.
- claude-verify: No tests, mutants, build or application run were executed; every conclusion comes from reading the code.
- claude-verify: The router suggested_tag_index.py, api.ts, mergeAndSaveTags and the 231 and frontend tests were not read in this pass.
- claude-verify: The diff and the fix commit could not be inspected with git, so the statement that the fix commit changes no Python test was not checked.
- claude-verify: Whether core NFC-normalizes hand-edited titles was not traced.
- claude-verify: The checked-out addon sources are assumed to match the commit under review.

TOTAL: 2 findings
