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
- addons/knowledge/app/services/extractor.py — full: Read the whole file, including extract_article and the NoReadablePost and unreadable_on_error handling.
- addons/knowledge/app/services/extractors/base.py — full: Read the whole file.
- addons/knowledge/app/services/extractors/sites/x.py — partial: Opened lines 290-500 (_post_id through _images and _render_text). The JavaScript literal parser, the crawler reader, next_url and extract I read from the diff in the brief.
- addons/knowledge/app/services/worker.py — partial: Read lines 150-410 (_process and the start of _follow_pages). Grepped the lease and politeness constants. The rest of the file was not opened.

Test files:
- addons/knowledge/tests/fixtures/x_bot_amp_reply.html — not_read: Seen only as diff text in the brief; the file was not opened.
- addons/knowledge/tests/fixtures/x_bot_amp_reply.md — not_read: Seen only as diff text in the brief; the file was not opened.
- addons/knowledge/tests/fixtures/x_bot_amp_text.html — not_read: Seen only as diff text in the brief; the file was not opened.
- addons/knowledge/tests/fixtures/x_bot_amp_text.md — not_read: Seen only as diff text in the brief; the file was not opened.
- addons/knowledge/tests/fixtures/x_bot_article.html — not_read: Seen only as diff text in the brief; the file was not opened.
- addons/knowledge/tests/fixtures/x_bot_long.html — not_read: Seen only as diff text in the brief; the file was not opened.
- addons/knowledge/tests/fixtures/x_bot_long.md — not_read: Seen only as diff text in the brief; the file was not opened.
- addons/knowledge/tests/fixtures/x_bot_one.html — not_read: Seen only as diff text in the brief; the file was not opened.
- addons/knowledge/tests/fixtures/x_bot_one_photo2_null.html — not_read: Seen only as diff text in the brief; the file was not opened.
- addons/knowledge/tests/fixtures/x_bot_reply.html — not_read: Seen only as diff text in the brief; the file was not opened.
- addons/knowledge/tests/fixtures/x_bot_shell.html — not_read: Seen only as diff text in the brief; the file was not opened.
- addons/knowledge/tests/fixtures/x_bot_two.html — not_read: Seen only as diff text in the brief; the file was not opened.
- addons/knowledge/tests/fixtures/x_bot_two_photo1.html — not_read: Seen only as diff text in the brief; the file was not opened.
- addons/knowledge/tests/fixtures/x_bot_two_photo2.html — not_read: Seen only as diff text in the brief; the file was not opened.
- addons/knowledge/tests/fixtures/x_bot_two_photo3_null.html — not_read: Seen only as diff text in the brief; the file was not opened.
- addons/knowledge/tests/test_x_bot_fixtures.py — not_read: Seen only as diff text in the brief; the file was not opened.
- addons/knowledge/tests/test_x_bot_page.py — not_read: Seen only as diff text in the brief; the file was not opened.
- addons/knowledge/tests/test_x_bot_walk.py — not_read: Seen only as diff text in the brief; the file was not opened.
- addons/knowledge/tests/x_pages.py — not_read: Seen only as diff text in the brief; the file was not opened.

## Unspecified behavior, recorded

- claude-read: An optional field of the crawler page with the wrong type (headMetadata or image not an object, description a non-string, isQuoteOrReply not a flag, or a bare $R[n] reference in their place) makes the whole page unreadable and fails the clip. The spec only says such fields count as absent when absent.
  - F1 × I5 = 5, claude-read: If X starts sharing an object by reference (for example headMetadata.image pointing to the author image), a post that is otherwise readable fails with the empty-body failure instead of losing only its image.
  - F1 × I4 = 4, claude-verify: X changes the type of an optional crawler-page field, so the clip fails with the empty-body error and the user must paste the HTML by hand.
- claude-read: A page in the earlier format whose reader raises (for example an oversize body) is turned into NoReadablePost by the extractor itself, and the job fails. The generic fallback is skipped.
  - F0 × I4 = 0, claude-read: It needs a post over the body ceiling in the earlier format. The user sees a failed clip where the old code gave a generic body.
  - F0 × I3 = 0, claude-verify: An earlier-format page whose body exceeds the size cap, which a post's text almost never does, fails the job instead of falling back to the generic extraction.
- claude-read: The photo-page URL is built from the screenName read out of the fetched page, with no check of its characters, and is fetched under the host lock of the job's own host (twitter.com for a twitter.com job, while the photo pages are on x.com).
  - F1 × I2 = 2, claude-read: A twitter.com job and an x.com job can overlap their requests to X. The spec records this and accepts it, but it is not stated as an invariant.
  - F1 × I1 = 1, claude-verify: A twitter.com clip fetches x.com photo pages under twitter.com's host lock, so two jobs can briefly overlap on x.com. Screen names are fixed characters and there is no adversary, so the user sees nothing.
- claude-read: next_url and extract each re-parse the status page and re-validate every photo page, so the status page is parsed once per walk step plus once more in extract, and the same checks run in both places.
  - F10 × I1 = 10, claude-read: Every X clip pays the extra parsing. It is harmless apart from a small CPU cost, but it duplicates the validation logic in two places.
  - F6 × I1 = 6, claude-verify: Every photo clip re-parses the status page at each walk step and again in extract, which costs milliseconds and produces the same result.
- claude-verify: A fetched page that carries a GraphQL results document without the post (for example a not-found page) and also carries a router stream is read by the crawler reader and fails the job. Before this change it fell back to the generic extraction. Only the pure results-without-stream case returns None.
  - F1 × I3 = 3, claude-verify: It needs a not-found X page that also embeds the new stream; the user sees a failed clip and can paste the HTML.
  - single-scored

## Findings

A: 0
B: 3
C: 0

### claude-read:F2 — bucket B, LOW, open

Claim: _find_status_entry picks the entry of greatest nesting depth among the candidates and then the first at that depth. Step 2 of the spec says that with two entries the first in document order is used.
Impact: If one page carried two entries for the same post id at different nesting depths, the code would clip the deeper one, not the first. No measured page has this shape, and the tests only put both entries at the same depth, so no test pins the rule.
Evidence: x.py (diff, _find_status_entry): `deepest = max(depth for depth, _ in candidates); return next(node for depth, node in candidates if depth == deepest)`. The tests use with_entry_before and with_own_entry_twice, which insert an entry as a sibling route match at the same depth.
Repro: not_reproduced. Reading only: a page where the first entry sits at depth d and a second entry of the same id sits at depth d+1 would return the second.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Return the first candidate in walk order, or drop the depth rule and state in the spec that the deepest entry is used.

</details>

### claude-read:F3 — bucket B, LOW, open

Claim: XExtractor.extract wraps the earlier-format reader (_legacy_article) in the same try/except as the crawler reader, for a fetched page. An exception from the earlier reader, for example the body-size ceiling, now returns NoReadablePost and fails the job. Before this change the exception reached the dispatcher, which fell back to the generic pipeline.
Impact: An oversize post in the earlier GraphQL format now fails the clip instead of yielding the generic body it yielded before. I9 says the earlier format yields what it yielded before. Step 2 and the failure list say a body over the ceiling is step 9 on a fetched X page, so the spec contradicts itself here. Very rare, because it needs a post over CLIP_MAX_BODY_BYTES.
Evidence: x.py (diff, XExtractor.extract, pages-is-not-None branch): `if copies: return _legacy_article(doc, post_id)` sits inside `try:` and the following `except Exception` returns NoReadablePost(). The same condition on the pasted route (pages is None) is unchanged. extractor.py:76 also returns an empty article for any exception when unreadable_on_error is set.
Repro: not_reproduced. A mutation to check: set CLIP_MAX_BODY_BYTES low and fetch a 205-format fixture. The expected result today is failed with 'extract: empty article body'. Before the change it was a generic body.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Decide which text governs. If I9 does, call _legacy_article outside the try, or let its exceptions reach the dispatcher.

</details>

### claude-read:F1 — bucket B, INFO, open

Claim: The diff adds four test files that the declared touch points do not name (tests/test_x_bot_fixtures.py, tests/test_x_bot_page.py, tests/test_x_bot_walk.py, tests/x_pages.py), while the two test files the touch points do name (tests/test_x_extractor.py, tests/test_worker.py) are not in the diff.
Impact: No runtime effect. A reader who audits the change against the touch-point list will not find the tests that actually pin the new behavior. The new harness (x_pages.py) also depends on the existing tests/clip_pages.py Site class and on tests/conftest.py fixtures, and neither is listed.
Evidence: Diff headers for addons/knowledge/tests/test_x_bot_*.py and tests/x_pages.py. The spec's Touch points name only tests/test_x_extractor.py, tests/test_worker.py and tests/fixtures/. test_worker.py was read at lines 40-220 and still passes the X legacy fixture through the new worker path (x_reply.html: results carry the post, so next_url returns None and extract runs with pages=[]).
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Add the three new test modules and x_pages.py to the touch-point list, or delete the two named test files from it.

</details>

## Not verified

- claude-read: I did not run any test or any mutation. I only had Read, Glob and Grep.
- claude-read: I did not open the fixture files or the three test modules. I saw their content only in the diff text of the brief.
- claude-read: I read x.py lines 290-500 from the file. The JavaScript parser and the crawler-reader hunks (roughly lines 1-290 and 500 to the end) I read from the diff only.
- claude-read: I did not read tests/test_x_extractor.py, so I did not check whether the old 205 tests still pass with the refactored extract and _legacy_article.
- claude-read: I did not read fetcher.py beyond the user_agent parameter, so I did not check the redirect, size-cap or content-type behavior for photo pages.
- claude-read: I did not check the live behavior of X, or the formats of video, quote and sensitive-media posts, which the spec marks as unmeasured.
- claude-read: I did not read the worker's _retry_or_fail, _fail and _politeness_wait bodies, or the rest of the worker after line 410, apart from the lease constants.
- claude-verify: I ran no tests, because I only have read tools.
- claude-verify: I did not read the fixtures, the new test files or `_JsLiteralParser` in full.
- claude-verify: I did not verify the docs changes (knowledge.md, env-variables.md, ios-app.md, notes.md) or the gitlink bump.
- claude-verify: I did not read worker.py `_retry_or_fail`/`_fail` or the clips.py router call.
- claude-verify: I did not diff against origin/develop, so I could not check whether the earlier fetched-route behavior was exactly the generic fallback.

TOTAL: 3 findings
