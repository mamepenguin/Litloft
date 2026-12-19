# Triage: r3

## Trajectory

This run:
- claude-read: Yes, the design is being patched. Two consecutive rounds each added a predicate to the same decision: which URL marks a page already obtained, and where the walk starts. Round 1 (r1 to r2) widened the condition of an existing stop: the already-fetched stop also compared against returned final URLs, without adding a branch. This round (r2 to r3) adds a new branch and a new stop state ('clipped page is a later page'). Its predicate has two rules, a query-pair name and value rule and a segment/file-name page-number rule against the canonical with percent-decoding. It also changes `_query_matches` to return the changed pair's name. Within the round the spec's first version of the predicate (1be6a88: page 1's path differs from the canonical) was removed and replaced (f932302: page 1's own URL is page j of the canonical), and 5b96c5c recorded a new known gap (alias-path page 3). No code branch was removed. The new rule absorbs the tracking-parameter self-link case and makes the r1 widening unreachable at k=2, so the two rounds overlap rather than compose. The r2 review predicted this. The remaining gaps sit on the same decision: a redirected later-page job URL counted as obtained (F1), mixed pager shapes, and alias-path later pages. Each would need yet another predicate.

Earlier runs:
- r2 / claude-read: There has been one fix round since r1. It is spec commits 1fb868f and 620e8dc, the code in addons/knowledge adc7a89 (core gitlink b43d977), and the doc records 73d3bea and 4c1832c. The round widened the condition of an existing stop: stop 2 at worker.py:292 now compares with `handed_urls + returned_finals`, and the matching clauses of step 6 and I10 were widened too. It added no new branch or state; `returned_finals` already existed for the redirect-back rule. It removed nothing. There is no earlier fix round to compare against, so no repetition can be shown yet. The tracking-parameter self-link case and F1 of this review (a clip started from page 3 or later) would each need another predicate on the same 'what counts as already obtained / where numbering starts' decision. A third widening of that kind would mean the design is being patched rather than settled.

C findings so far: 2

## Verdict

Verdict: HUMAN_REVIEW_REQUIRED

Reasons:
- open_c claude-read:F1

## Read coverage

Scope: fixes since 4c1832c2584ca5300ac7e0c9c55b3fe658fdda51 (ordinal 3)

Product files:
- addons/knowledge/app/services/pagination.py — full: Read the whole file (lines 1-334), including `_query_matches`, `_decoded_path`, `_value_is_later_page` and `is_later_page`.
- addons/knowledge/app/services/worker.py — full: Read the whole file (lines 1-498), including `_process`, `_follow_pages` with the new stop at 293-295, and `_politeness_wait`.

Test files:
- addons/knowledge/tests/test_clip_multipage_follow.py — full: Read the whole file in two ranges, lines 1-430 and 430-924.

## Needs a human

### open_c (claude-read:F1)

Question: When the clipped URL is page N (N >= 3) of an article and the worker's fetch of it redirects to page 1, the walk follows pages 2..N-1 and then stops at page N as 'complete', because page N's URL is the handed job URL. Page N's content was never obtained, yet the clip is recorded as a complete multi-page clip with no note.
Impact: Take a user who is signed in to a site that sends anonymous readers of later pages back to page 1, the pattern the spec itself names for members-only or expired pages. They read to page 3 and clip it. They get a note with pages 1 and 2, `pages: 2`, no `pages_missing_from` and no note line, while page 3 onward is silently absent. Clipping page 1 of the same article instead fetches page 3, sees the redirect back and records it as missing with a note. So the same article gives a silently truncated 'complete' clip or a flagged incomplete clip, depending only on which page was shared.
Evidence: worker.py:269 seeds `handed_urls` with `task.url`. worker.py:293 judges the later-page stop on `page1_final` only, which is the redirected page 1, so the stop does not fire. At k=3, worker.py:296-300 finds the candidate equal to the handed job URL and breaks with reason 'next link already fetched', leaving `missing` None (worker.py:370-378). The new test test_clip_multipage_follow.py:524-557 (`…page_k_already_handed_over_ends_the_article_complete`, ids query and segment) pins exactly this outcome. The job is `/articles/100?page=3` or `/articles/100/3` with `final=/articles/100`, the page-3 link equals the job URL, and the test asserts fetched == [job, page 2] and `pages=2` with no missing page. Spec step 6 ('a page that redirected is obtained under both its URL and its final URL') prescribes it, so code and spec agree.
Recommendation: Treat a candidate equal to a handed URL whose fetch redirected (and was not itself the obtained page) as the missing page, or apply the later-page judgement to the job URL as well as page 1's final URL. Update the test at test_clip_multipage_follow.py:524-557 accordingly.
Note: When the clipped URL is page N (N >= 3) of an article and the worker's fetch of it redirects to page 1, the walk follows pages 2..N-1 and then stops at page N as 'complete', because page N's URL is the handed job URL. Page N's content was never obtained, yet the clip is recorded as a complete multi-page clip with no note.

## Unspecified behavior, recorded

- claude-read: A real page 1 whose final path is its canonical's path plus one short segment ending in a number of 2 or more is judged a later page and follows nothing. This happens when the canonical points at a parent or section path, or when the canonical is the slug-less ID path and the slug ends in digits, as in `/articles/12345/iphone16` with canonical `/articles/12345`.
  - F1 × I4 = 4, claude-read: Triggered by a site whose canonical is the article's parent path. The user silently gets page 1 alone with no note, where the same article was followed before this commit.
  - F1 × I6 = 6, claude-verify: A paged article whose URL ends in a short letters+digits segment (for example /articles/12345/iphone16) under a canonical that points at its parent or ID path is judged a later page (pagination.py:210-219 with _SEGMENT_PATTERN), so the user silently gets page 1 only and no note, which is no worse than before the change but the feature fails quietly.
- claude-read: A page 3 or later whose final URL carries the page number in a query pair but whose pager links page 2 in another shape (for example `/a?page=3` with canonical `/a` linking `/a/2`) is not judged a later page. The earlier page 2 is followed and joined after it as a complete clip.
  - F0 × I7 = 0, claude-read: Needs a site that mixes pager shapes between the URL and its links. The user would get pages out of order, marked complete.
  - F1 × I6 = 6, claude-verify: Clipping page 3 or later of a site that numbers its own URL with ?page=N but links its pager in segment form is not caught by the query rule (pagination.py:200-206 needs the page-2 candidate to be query-shaped), so the earlier page 2 is joined after page 3 and recorded as complete, out of order and without page 1.
- claude-read: Step 4 still compares paths literally, while the later-page rule percent-decodes them. A page-2 href written in another percent-escape case, or raw where page 1's URL and canonical are escaped, is not found, and the clip silently holds page 1 only.
  - F1 × I3 = 3, claude-read: Triggered by non-ASCII slugs written differently in hrefs and in the clipped URL. The user gets the single-page clip from before this change, with no note.
  - F1 × I5 = 5, claude-verify: When the page-2 href spells percent escapes differently from both page 1's final URL and its canonical (step 4 compares paths literally, pagination.py:111/147-150), page 2 is not found and the user gets page 1 only with no note; a WordPress canonical written in the same case as its pager links usually masks this.
- claude-read: A clip stopped by the later-page rule writes no log line (worker.py:365 logs only when a URL was handed after page 1), so the operator cannot tell it from a page with no next link.
  - F1 × I1 = 1, claude-read: Triggered by every clip of page 2 or later. Only the server log is affected.
  - F2 × I1 = 2, claude-verify: Clipping a later page logs nothing about following (worker.py:365), which matches spec section 8 line 280 ('once per clip that followed at least one link'), so the only effect is that an operator reading logs cannot tell it from a page with no next link.
- claude-read: An href whose urljoin raises (a bracket in the netloc), placed before the pager, ends candidate reading for the whole page, and the walk ends complete at that page.
  - F0 × I3 = 0, claude-read: Needs a malformed href on a news page. The clip then looks complete but lacks its later pages.
  - F0 × I5 = 0, claude-verify: A malformed href such as one with an unclosed '[' in its host makes urljoin raise inside _iter_candidates (pagination.py:86), and spec step 4 (lines 72-73) treats that as no candidate, so the walk ends complete; this needs broken markup that ordinary article pages essentially never carry.
- claude-read: An encoded slash (`%2F`) in page 1's final path is decoded to `/` before the segment comparison of the later-page rule, so `/a%2F3` with canonical `/a` counts as page 3.
  - F0 × I2 = 0, claude-read: Needs an encoded slash before a number in an article path. The user would get page 1 alone.
  - F0 × I3 = 0, claude-verify: An encoded slash in page 1's final path is decoded before the segment comparison (pagination.py:186, 208-219), so /a%2F3 with canonical /a is judged page 3 and nothing is followed; real article URLs with %2F plus a matching canonical and a page-2 link are practically nonexistent.
- claude-read: When the deadline stop fires, the politeness wait has already advanced the host's last-hit time without a fetch, so the next clip of that host waits up to 2 s longer.
  - F0 × I1 = 0, claude-read: Only after a 300 s walk. The next clip of that host is ready slightly later.
  - F1 × I1 = 1, claude-verify: Only when the 300 s follow deadline fires does the politeness wait at worker.py:305 (an order spec step 6 line 113 prescribes) record a host hit with no fetch, delaying the next clip of that host by up to 2 s, which the user would not notice.
- claude-verify: A page 1 whose on-host canonical is the site's home page ('/'), a common misconfiguration, and whose final path is a single segment of at most 8 letters followed by a number of 2 or more (for example /12345 or /p12345) is judged a later page of '/' (pagination.py:210-219 with an empty canonical path, so the prefix is '/'). Nothing is followed and the clip silently holds page 1 only.
  - F1 × I5 = 5, claude-verify: Triggered by a site whose canonical points at its home page and whose article IDs sit in a single short path segment; the user sees only page 1 and no note.
  - single-scored

## Findings

A: 0
B: 2
C: 1

### claude-read:F2 — bucket B, LOW, open

Claim: The tests leave the zero-handling and digit class of `_value_is_later_page` (pagination.py:190-194) unpinned: no fixture uses a zero-padded or non-ASCII-digit query value.
Impact: A regression would ship unnoticed. Dropping `lstrip("0")` makes a page 1 at `?page=01` count as a later page, so it follows nothing. Widening `[0-9]` to `\d` makes a full-width `?page=３` count as later. Ordinary users rarely hit either.
Evidence: pagination.py:191 uses `re.fullmatch(r"[0-9]+", value)` and pagination.py:193-194 uses `value.lstrip("0")` with the length or `>= "2"` test. The `_LATER_PAGES` and `_NOT_LATER_PAGES` fixtures (test_clip_multipage_follow.py:793-854) use the values 3, 2, 10, 1 and '2a'. None is '01', '02', '0' or a full-width digit.
Repro: Mutations, traced and not run. (a) pagination.py:193 `stripped = value.lstrip("0")` → `stripped = value`: '1', '2', '3' and '10' give the same results, so every test passes. (b) pagination.py:191 `[0-9]+` → `\d+`: no fixture has a non-ASCII digit, so every test passes.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Add `?page=01` to `_NOT_LATER_PAGES`, and `?page=02` to `_LATER_PAGES` if the spec intends it to be later.

</details>

### claude-read:F3 — bucket B, INFO, open

Claim: `is_later_page` is called at worker.py:293 outside any try block, unlike `page_bases` (worker.py:258-264) and `next_page_url` (worker.py:276-289). An exception there would escape `_follow_pages` and leave the job in `fetching`, not published.
Impact: None in ordinary use. The only raising path I can construct is `int()` on a digit run longer than Python's 4,300-digit limit in page 1's final path (pagination.py:213), which is outside the threat model. A later edit that makes the function raise, for example `errors="strict"` in `_decoded_path`, would break I6 without any test noticing.
Evidence: worker.py:293 calls `is_later_page(page1_final, bases, candidate)` with no handler. pagination.py:186 uses `unquote(..., errors="replace")`, which does not raise. pagination.py:212-213 calls `int(match.group())` on every digit run of the decoded final path.
Repro: not_reproduced: it needs a crafted URL outside the threat model.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Wrap the call like the other follow-up steps and treat an exception as 'not a later page' with a warning.

</details>

### claude-read:F1 — bucket C, MEDIUM, open

Claim: When the clipped URL is page N (N >= 3) of an article and the worker's fetch of it redirects to page 1, the walk follows pages 2..N-1 and then stops at page N as 'complete', because page N's URL is the handed job URL. Page N's content was never obtained, yet the clip is recorded as a complete multi-page clip with no note.
Impact: Take a user who is signed in to a site that sends anonymous readers of later pages back to page 1, the pattern the spec itself names for members-only or expired pages. They read to page 3 and clip it. They get a note with pages 1 and 2, `pages: 2`, no `pages_missing_from` and no note line, while page 3 onward is silently absent. Clipping page 1 of the same article instead fetches page 3, sees the redirect back and records it as missing with a note. So the same article gives a silently truncated 'complete' clip or a flagged incomplete clip, depending only on which page was shared.
Evidence: worker.py:269 seeds `handed_urls` with `task.url`. worker.py:293 judges the later-page stop on `page1_final` only, which is the redirected page 1, so the stop does not fire. At k=3, worker.py:296-300 finds the candidate equal to the handed job URL and breaks with reason 'next link already fetched', leaving `missing` None (worker.py:370-378). The new test test_clip_multipage_follow.py:524-557 (`…page_k_already_handed_over_ends_the_article_complete`, ids query and segment) pins exactly this outcome. The job is `/articles/100?page=3` or `/articles/100/3` with `final=/articles/100`, the page-3 link equals the job URL, and the test asserts fetched == [job, page 2] and `pages=2` with no missing page. Spec step 6 ('a page that redirected is obtained under both its URL and its final URL') prescribes it, so code and spec agree.
Repro: Traced by reading, not run. It is the fixture at test_clip_multipage_follow.py:548-557 itself: P1 is served at `?page=3` with final `/articles/100`, P2 at `?page=2` links to `/articles/100/?page=3`, and the published clip is [P1, P2], pages=2, no note.
Introduced: pre-existing
Reviewer bucket: C | Author bucket: 

<details><summary>Proposed fix</summary>

> Treat a candidate equal to a handed URL whose fetch redirected (and was not itself the obtained page) as the missing page, or apply the later-page judgement to the job URL as well as page 1's final URL. Update the test at test_clip_multipage_follow.py:524-557 accordingly.

</details>

## Not verified

- claude-read: Nothing was executed. No tests were run and no mutants were run; every repro and mutant result is traced by reading.
- claude-read: Whether real members-only sites redirect an anonymous fetch of page N to page 1, which F1's frequency depends on, or answer with a teaser or a login page instead.
- claude-read: How often real sites in the spec's sample set a canonical that is a parent path, or set a self-canonical on later pages.
- claude-read: The files outside this review's narrowed list (main.py, clips.py, clip_pages.py, the join and record test files) were not re-read in this round; the r1 and r2 records were relied on.
- claude-read: Whether the existing worker tests still pass with the new stop in the path.
- claude-verify: No tests were run; every conclusion comes from reading the code.
- claude-verify: No diff against origin/develop was viewed, so introduced versus pre-existing could not be told directly.
- claude-verify: addons/knowledge is a gitlink; I read the submodule working tree and did not prove it matches the SHA pinned at 810958f5d.
- claude-verify: Not read: test_clip_multipage_join.py, test_clip_multipage_record.py, config.py, fetcher.py, extractor.py and docs/addons/knowledge.md.
- claude-verify: Not checked: the exact CPython int-string digit limit in the deployed Python version.

TOTAL: 3 findings
