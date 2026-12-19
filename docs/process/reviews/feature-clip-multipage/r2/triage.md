# Triage: r2

## Trajectory

This run:
- claude-read: There has been one fix round since r1. It is spec commits 1fb868f and 620e8dc, the code in addons/knowledge adc7a89 (core gitlink b43d977), and the doc records 73d3bea and 4c1832c. The round widened the condition of an existing stop: stop 2 at worker.py:292 now compares with `handed_urls + returned_finals`, and the matching clauses of step 6 and I10 were widened too. It added no new branch or state; `returned_finals` already existed for the redirect-back rule. It removed nothing. There is no earlier fix round to compare against, so no repetition can be shown yet. The tracking-parameter self-link case and F1 of this review (a clip started from page 3 or later) would each need another predicate on the same 'what counts as already obtained / where numbering starts' decision. A third widening of that kind would mean the design is being patched rather than settled.

Earlier runs:
- none

C findings so far: 1

## Verdict

Verdict: HUMAN_REVIEW_REQUIRED

Reasons:
- open_c claude-read:F1

## Read coverage

Scope: full (ordinal 2)

Product files:
- addons/knowledge/app/config.py — full: Read the whole file.
- addons/knowledge/app/main.py — full: Read lines 1-140: the imports and the whole of _publish_clip, which hold every changed hunk.
- addons/knowledge/app/routers/clips.py — full: Read lines 60-332: _request_locale, create_clip and create_clip_from_html, which hold every changed hunk and their enclosing functions.
- addons/knowledge/app/services/extractors/base.py — full: Read the whole file.
- addons/knowledge/app/services/pagination.py — full: Read the whole file.
- addons/knowledge/app/services/worker.py — full: Read the whole file, including _process, _follow_pages after the fix, and _politeness_wait.

Test files:
- addons/knowledge/tests/clip_pages.py — full: Read as the new-file hunk in the diff.
- addons/knowledge/tests/test_clip_multipage_follow.py — full: Read as the new-file hunk in the diff, plus the fix diff's added tests. Line numbers were confirmed by grep.
- addons/knowledge/tests/test_clip_multipage_join.py — full: Read as the new-file hunk in the diff.
- addons/knowledge/tests/test_clip_multipage_record.py — full: Read as the new-file hunk in the diff.

## Needs a human

### open_c (claude-read:F1)

Question: When the clipped page is page 3 or later of an article paged by a query parameter (or by any shape against a canonical that points at page 1), the worker numbers the clipped page as page 1 and follows the article's earlier page 2. It then follows forward until it reaches the clipped page again, and publishes the pages out of order, without the real page 1, as a complete multi-page clip.
Impact: A user who finishes reading a 3-page article on a `?page=N` site (Gendai, PRESIDENT Online, Diamond Online and Toyo Keizai use `/articles/-/<id>?page=N`) and clips from the last page gets a note whose body is page 3 followed by page 2. The frontmatter says `pages: 2`, there is no note, and page 1 is absent. Clipping page 4 of 4 gives pages 4, 2, 3 with `pages: 3`. The result is silently wrong and nothing flags it. Before this change the same clip held page 3 only. The user doc (docs/addons/knowledge.md:234, 'A clip started from the second page or later saves that page only') tells the user the opposite.
Evidence: pagination.py:110-131 `_query_matches(base='…?page=3', candidate='…?page=2', k=2)` sees one pair whose value changed to '2' under the same name and returns True. The page's own final URL is a base (pagination.py:94), so no canonical is needed. worker.py:273 starts at k=2 whatever the clipped page's own number is. At worker.py:292-296 the candidate `?page=2` is not the same as the job URL `?page=3`, so it is fetched (worker.py:309) and joined (worker.py:338-359). At k=3 the candidate `?page=3` taken from page 2's pager equals the job URL, so worker.py:292-296 ends the walk as complete. The tests pin this outcome: test_clip_multipage_follow.py:506 (`…i10_page_k_already_handed_over…`) clips `?page=3` and asserts the body [P1, P2] with pages=2, where 'P1' is the content of the clipped page 3. :543 (`…page_k_equal_to_page_ones_final_url…`) does the same through a redirect to `?page=3`. The spec's rationale in 'Checked, no action' (clip-multipage.md:391, 'the next page wanted is "page 2", which is that page itself or nothing') holds only when the clipped page is page 2.
Recommendation: Before following, detect that page 1's final URL is itself page j ≥ 2 against page 1's bases. Examples are a query pair whose integer value ≥ 2 the k=2 candidate would change, or a final URL that is page j of the canonical. Then follow nothing, as the user doc promises. Rewrite the tests at test_clip_multipage_follow.py:506 and :543 so a job URL of page 3 does not pick up page 2.
Note: When the clipped page is page 3 or later of an article paged by a query parameter (or by any shape against a canonical that points at page 1), the worker numbers the clipped page as page 1 and follows the article's earlier page 2. It then follows forward until it reaches the clipped page again, and publishes the pages out of order, without the real page 1, as a complete multi-page clip.

## Unspecified behavior, recorded

- claude-read: Clipping page 3 or later of a `?page=N` article follows the earlier page 2, then the pages up to the clipped one, and publishes them after the clipped page, out of order and without page 1, as a complete clip.
  - F2 × I7 = 14, claude-read: Triggered by clipping from the last page after reading a 3+ page article on a query-paged news site. The user gets a note reading page N, 2, …, N−1 with `pages:` set and no note, which the doc says cannot happen.
  - F2 × I7 = 14, claude-verify: Sharing page 3 or later of a ?page=N article (the share sheet sends the page being read) publishes the clipped page, then the earlier pages 2..N-1, as a complete clip with no note and without page 1, so the note is silently out of order and incomplete.
- claude-read: Clipping page 2 through a URL with extra query parameters (for example utm) and no redirect makes the page's own pager self-link a page-2 candidate against the canonical. It is fetched again, adds no text of its own, and the clip ends incomplete with a note pointing at the page the user clipped.
  - F1 × I4 = 4, claude-read: Triggered by sharing page 2 of a split article with tracking parameters on a site with a canonical and a self-link. The user sees a misleading note. The F1 fix does not cover this, because neither the job URL nor its final URL is the same as the candidate.
  - F1 × I3 = 3, claude-verify: Clipping page 2 through a link carrying utm-style parameters, on a site with a canonical to page 1 and a pager self-link, refetches the same page, adds no text, and ends with a wrong note and pages_missing_from pointing at the clipped page itself; the note is visible and the content is intact.
- claude-read: Paths are compared literally, without percent-decoding, so a page-2 href in a different encoding form from page 1's final URL is not recognised, and the clip silently holds page 1 only.
  - F1 × I3 = 3, claude-read: Triggered by non-ASCII path segments written raw in hrefs but percent-encoded in the clipped URL. The user gets the pre-change single-page clip, with no note.
  - F1 × I4 = 4, claude-verify: A paged article with non-ASCII path segments, whose pager href is written in a different percent-encoding form from the fetched final URL, is clipped as page 1 only with no note, the same as before this change.
- claude-read: An href whose urljoin raises (a bracket in the netloc), placed before the pager, aborts candidate reading for the whole page, so the walk ends complete at that page.
  - F0 × I3 = 0, claude-read: Needs a malformed href on a news page. The clip then looks complete but lacks its later pages.
  - F0 × I4 = 0, claude-verify: Only a malformed bracketed host in an href placed before the pager triggers it, which ordinary sites do not have; the walk then ends complete at that page, as spec step 4 (clip-multipage.md:70-73) prescribes for a page whose candidates cannot be read.
- claude-read: The info log line 'clip.follow' is skipped when the walk stops before the first follow-up fetch (the deadline at k=2), although the clip is recorded incomplete.
  - F0 × I1 = 0, claude-read: Needs page 1 to take more than 300 s. Only one server log line is lost.
  - F0 × I1 = 0, claude-verify: It needs the 300 s deadline to fire at k=2, which needs a page-1 fetch and extraction lasting about 300 s, beyond the fetcher's timeouts in ordinary use; the only effect is a missing info log line.
- claude-read: When the deadline stop fires, the politeness wait has already advanced the host's last-hit time without a fetch, so the next clip of that host waits up to 2 s longer.
  - F0 × I1 = 0, claude-read: Only after a 300 s walk. The next clip of that host is ready slightly later.
  - F0 × I1 = 0, claude-verify: It needs the 300 s follow deadline to fire, which ordinary clips do not reach; the only effect is that the next clip of that host waits up to 2 s more.

## Findings

A: 0
B: 1
C: 1

### claude-read:F2 — bucket B, LOW, open

Claim: After the fix widened the stop at worker.py:292-294 to `handed_urls + returned_finals`, no test has a candidate that equals a handed URL whose fetch redirected. Dropping `handed_urls` from that stop passes every test. Likewise, no test has a later page's final URL equal to a handed-but-redirected URL, so dropping `previous_urls` from the redirect-back rule (worker.py:319) passes every test.
Impact: A regression of either clause would ship unnoticed. With the stop-2 clause gone, a page linking back to a redirecting job URL (for example the short link the user clipped) is fetched again and recorded as missing, although I10 calls it complete. With the redirect-back clause gone, a page that redirects to the short job URL is joined instead of recorded as missing.
Evidence: In every fixture where a candidate matches an earlier URL, that URL is also a returned final URL. test_clip_multipage_follow.py:506: the job `?page=3` has no `final`, so it is also returned_finals[0]. :543, :561 and :531 match returned finals only. The redirect-back fixtures in test_clip_multipage_record.py return a final URL that is page 1's final URL (`sent-back`, `sent-back-final`) or a non-redirected page 2 (`three-to-two`), so each one sits in returned_finals too.
Repro: Mutations, traced by reading and not run. (a) worker.py:293 `handed_urls + returned_finals` → `returned_finals`: every test in the four files still passes. (b) worker.py:319 removed, keeping only the `returned_finals` clause: every test still passes.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Add a fixture whose job URL /s/1 redirects to /articles/100 and whose page 2 links back to /s/1 as page 3 under a canonical-based shape, or whose page 3 redirects to /s/1.

</details>

### claude-read:F1 — bucket C, HIGH, open

Claim: When the clipped page is page 3 or later of an article paged by a query parameter (or by any shape against a canonical that points at page 1), the worker numbers the clipped page as page 1 and follows the article's earlier page 2. It then follows forward until it reaches the clipped page again, and publishes the pages out of order, without the real page 1, as a complete multi-page clip.
Impact: A user who finishes reading a 3-page article on a `?page=N` site (Gendai, PRESIDENT Online, Diamond Online and Toyo Keizai use `/articles/-/<id>?page=N`) and clips from the last page gets a note whose body is page 3 followed by page 2. The frontmatter says `pages: 2`, there is no note, and page 1 is absent. Clipping page 4 of 4 gives pages 4, 2, 3 with `pages: 3`. The result is silently wrong and nothing flags it. Before this change the same clip held page 3 only. The user doc (docs/addons/knowledge.md:234, 'A clip started from the second page or later saves that page only') tells the user the opposite.
Evidence: pagination.py:110-131 `_query_matches(base='…?page=3', candidate='…?page=2', k=2)` sees one pair whose value changed to '2' under the same name and returns True. The page's own final URL is a base (pagination.py:94), so no canonical is needed. worker.py:273 starts at k=2 whatever the clipped page's own number is. At worker.py:292-296 the candidate `?page=2` is not the same as the job URL `?page=3`, so it is fetched (worker.py:309) and joined (worker.py:338-359). At k=3 the candidate `?page=3` taken from page 2's pager equals the job URL, so worker.py:292-296 ends the walk as complete. The tests pin this outcome: test_clip_multipage_follow.py:506 (`…i10_page_k_already_handed_over…`) clips `?page=3` and asserts the body [P1, P2] with pages=2, where 'P1' is the content of the clipped page 3. :543 (`…page_k_equal_to_page_ones_final_url…`) does the same through a redirect to `?page=3`. The spec's rationale in 'Checked, no action' (clip-multipage.md:391, 'the next page wanted is "page 2", which is that page itself or nothing') holds only when the clipped page is page 2.
Repro: Traced by reading; not run. Fixture: site.add(b+'?page=3', Page(P3, links=('?page=1','?page=2','?page=3'))); site.add(b+'?page=2', Page(P2, links=('?page=1','?page=3'))); run = await site.clip(b+'?page=3'). From the code: fetched == [b+'?page=3', b+'?page=2'], published body P3 then P2, pages: 2, no pages_missing_from, no note.
Introduced: introduced
Reviewer bucket: C | Author bucket: 

<details><summary>Proposed fix</summary>

> Before following, detect that page 1's final URL is itself page j ≥ 2 against page 1's bases. Examples are a query pair whose integer value ≥ 2 the k=2 candidate would change, or a final URL that is page j of the canonical. Then follow nothing, as the user doc promises. Rewrite the tests at test_clip_multipage_follow.py:506 and :543 so a job URL of page 3 does not pick up page 2.

</details>

## Not verified

- claude-read: Nothing was executed. Every repro and every mutant result is traced by reading.
- claude-read: Whether the real sites named in the spec (Gendai, PRESIDENT, Diamond, Toyo Keizai) put page 1's URL or the page's own URL in the canonical of page 3, and whether their page-3 pager links page 2 as `?page=2`. F1 needs only the query shape against the page's own final URL.
- claude-read: Whether the existing worker tests still pass with _follow_pages in the path.
- claude-read: The iOS share extension's Accept-Language and the frontend's NEXT_LOCALE cookie path.
- claude-read: How lxml and urljoin behave on malformed documents and hrefs.
- claude-verify: Tests were not run and no mutants were executed; F2 is traced statically from the fixtures.
- claude-verify: main.py _publish_clip (frontmatter order, note placement) was not read.
- claude-verify: CLIP_HTTP_TIMEOUT_SEC and fetcher.py's way of building final_url (percent-encoding) were not read in detail; the scores for indexes 2, 4 and 5 rest on that assumption.
- claude-verify: test_clip_multipage_join.py and the unread ranges of the follow and record test files were not read in full.

TOTAL: 2 findings
