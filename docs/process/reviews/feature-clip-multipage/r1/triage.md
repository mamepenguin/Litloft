# Triage: r1

## Trajectory

This run:
- none

Earlier runs:
- none

C findings so far: 0

## Verdict

Verdict: FAIL

Reasons:
- open finding claude-read:F1 is bucket A or BLOCKER

## Read coverage

Scope: full (ordinal 1)

Product files:
- addons/knowledge/app/config.py — full: Read the whole file.
- addons/knowledge/app/main.py — full: Read the whole file, including _publish_clip.
- addons/knowledge/app/routers/clips.py — full: Read the whole file, including _request_locale, create_clip and the pasted endpoint.
- addons/knowledge/app/services/extractors/base.py — full: Read the whole file.
- addons/knowledge/app/services/pagination.py — full: Read the whole new file.
- addons/knowledge/app/services/worker.py — full: Read the whole file, including _process and _follow_pages.

Test files:
- addons/knowledge/tests/clip_pages.py — full: Read as a new-file hunk in the diff.
- addons/knowledge/tests/test_clip_multipage_follow.py — full: Read as a new-file hunk in the diff.
- addons/knowledge/tests/test_clip_multipage_join.py — full: Read as a new-file hunk in the diff.
- addons/knowledge/tests/test_clip_multipage_record.py — full: Read as a new-file hunk in the diff.

## Unspecified behavior, recorded

- claude-read: Paths are compared literally, with no percent-decoding, so a page-2 href written in another encoding form than page 1's final URL (raw non-ASCII against %XX, or a different hex case) is not recognised as page 2 and the clip silently saves page 1 only.
  - F1 × I3 = 3, claude-read: Japanese sites with non-ASCII path segments may write hrefs raw while the shared URL is percent-encoded. The user sees a single-page clip with no note, as before this change.
  - F1 × I6 = 6, claude-verify: A page-2 href written in a different percent-encoding form than page 1's final URL is not matched, because fetch_html returns the URL string as given (fetcher.py:355) and paths are compared literally; an on-host canonical in the href's own form often avoids this. When it happens, the user silently gets page 1 only, with no note.
- claude-read: Clipping page 2 from a URL with extra query parameters (e.g. utm) and no redirect makes the page's own self-link a 'page 2' candidate against the canonical base; it is fetched again, adds no text of its own, and the clip gets a note pointing at the clipped page itself.
  - F1 × I3 = 3, claude-read: Triggered by sharing page 2 of a split article with tracking parameters on a site that has a canonical and a pager self-link. The user sees an incomplete-clip note naming the page they clipped.
  - F1 × I4 = 4, claude-verify: Clipping a mid-article page 2 through a URL with extra query parameters and no redirect makes the page's own self-link a page-2 candidate against the canonical base. That candidate is fetched again, adds 0 bytes of its own text, and ends 'too little new text', so the user sees a note claiming the article continues at the very page they clipped.
- claude-read: A malformed href before the next-page link (e.g. an unbalanced '[' that makes urljoin raise) aborts candidate reading for the whole page, so the walk ends 'complete' at that page.
  - F0 × I3 = 0, claude-read: Needs a broken href on a news page ahead of the pager. The clip then looks complete but lacks the later pages; I could not run this to confirm it.
  - F1 × I5 = 5, claude-verify: urljoin raises only when an href puts a bracket in the netloc (for example 'http://[x'). The spec (lines 72-73) already makes a raising read 'no candidate', so such a rare broken href ends the walk complete and the user silently gets the pages before it.
- claude-read: The info log line 'clip.follow' is skipped when the walk stops before the first follow-up fetch (for example on the deadline at k=2), although a page-2 link was found and the clip is recorded incomplete.
  - F0 × I1 = 0, claude-read: Needs page 1's fetch to take more than 300 s. The operator then sees no follow log line for an incomplete clip.
  - F0 × I1 = 0, claude-verify: The log line is skipped only when the 300 s deadline fires before the first follow-up fetch (worker.py:359 needs a handed URL). Only the server log loses one info line; the clip and its note are correct.
- claude-read: When the deadline stop fires, the politeness wait has already advanced the host's last-hit time without a fetch, so the next clip of that host waits up to 2 s longer.
  - F0 × I1 = 0, claude-read: Only after a 300 s follow; the user sees a slightly later next clip.
  - F0 × I1 = 0, claude-verify: This needs the 300 s follow deadline to fire right after the wait (worker.py:486 then :300). The next clip of that host then starts at most 2 s later, which the user cannot notice.

## Findings

A: 1
B: 5
C: 0

### claude-read:F1 — bucket A, MEDIUM, open

Claim: When the job URL is not the same as page 1's final URL, and that final URL is itself a page-2 shape against page 1's on-host canonical, the worker fetches page 1's own final URL again as page 2 and then stops it with the redirect-back rule, although that page never redirected.
Impact: A user who clips page 2 of a split article through a redirecting URL (a short link, an m.→www host redirect, a redirect that strips tracking parameters) gets a clip marked incomplete: `pages: 1`, `pages_missing_from` set to the URL of the page they just clipped, and a note saying the article continues at that same page. The site also gets one needless extra request.
Evidence: addons/knowledge/app/services/worker.py:268 seeds `handed_urls` with `task.url` only, and :269 seeds `returned_finals` with `page1_final`. The second stop at worker.py:292 compares the candidate only against `handed_urls`. pagination.py:92-107 makes the canonical a base, so with final `/articles/100?page=2` and canonical `/articles/100`, a self-link `/articles/100?page=2` passes `_query_matches` against the canonical base for k=2 (pagination.py:110-122). It is not the same as the job URL, so it is fetched at worker.py:307. Its final URL equals `returned_finals[0]`, so worker.py:316-321 sets `missing` with reason 'redirected to an earlier URL'. I10 requires that 'a page k that does not redirect ... is never stopped by the redirect-back rule'. Preconditions: (1) the job URL differs from page 1's final URL under urls_same; (2) page 1 has an on-host canonical that makes the final URL a page-2 shape; (3) page 1 links to itself (a pager's current-page link, or a `<link rel=next>` that is not needed). No test covers this: test_spec_addon_216_clipping_page_two_holds_that_page_alone clips page 2 directly, with no redirect.
Repro: not_reproduced (traced by reading). Suggested fixture: site.add(h+'/s/2', Page(P2, final=h+'/articles/100?page=2', head=f'<link rel="canonical" href="{h}/articles/100">', links=('/articles/100?page=2',))) and site.add(h+'/articles/100?page=2', Page(P2)). Expected from the code: fetched == [h+'/s/2', h+'/articles/100?page=2'], published with pages=1, missing=h+'/articles/100?page=2' and the note.
Introduced: introduced
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> At the second stop, also treat a candidate that is the same as a final URL already returned for pages 1..k-1 as 'already fetched' (complete), and add the redirect fixture above as a test.

</details>

### claude-read:F5 — bucket B, LOW, open

Claim: No test has a job host that differs from page 1's host on a clip that follows pages, so keying the follow-up `_politeness_wait` on `page1_host` instead of the job host would pass every test.
Impact: A regression to I4 spacing (no 2 s wait before page 2 when page 1 was reached through another host) would ship unnoticed.
Evidence: worker.py:299 calls `_politeness_wait(host)`, where `host` is the job URL's host (worker.py:204). In test_clip_multipage_follow.py every following test uses the same host for the job and the pages: the page-one redirect test stays on h, and zenn-final-url follows nothing.
Repro: Mutation: worker.py:299 `host` -> `page1_host`. No test in the three new files has a job host that differs from page 1's final host on a followed clip, so the mutant would survive (traced by reading).
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:F6 — bucket B, LOW, open

Claim: The query-shape tests have no decoy in which one pair is replaced by a pair with a different name and value k, so dropping `old_name == new_name` in `_query_matches` would pass every test.
Impact: A regression that follows `?a=1&c=2` from `?a=1&b=1` (a link of another shape, I2) would go unnoticed.
Evidence: pagination.py:123-131. The decoys at test_clip_multipage_follow.py (_DECOYS 'query-base' and 'two-values-changed') cover added pairs, leading zeros and two changed values, but no name change.
Repro: Mutation: remove `and old_name == new_name` at pagination.py:129. Expected to survive the suite (traced by reading).
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:F2 — bucket B, INFO, open

Claim: The new frontmatter keys go through `app/sanitize.py` `build_frontmatter` (yaml.safe_dump of an int `pages` and a URL of up to 2,048 bytes), and that function is not in the touch-point list.
Impact: None observed. The keys keep their type and order: safe_dump with sort_keys=False, re-read with safe_load in frontmatter.parse, and ensure_id/compose keep the insertion order. A change to build_frontmatter would now alter the record of multi-page clips without this spec being named.
Evidence: addons/knowledge/app/main.py:83-87 builds the dict and calls build_frontmatter. addons/knowledge/app/sanitize.py:22-29 calls yaml.safe_dump(clean, allow_unicode=True, sort_keys=False). addons/knowledge/app/services/frontmatter.py:44-67 (ensure_id keeps the order after `id`) and :136 (safe_load).
Repro: not_reproduced (read-only dependency, no defect)
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:F3 — bucket B, INFO, open

Claim: The locale I5b relies on depends on the core's addon proxy forwarding the `Cookie` and `Accept-Language` headers to the addon, and `backend/app/routers/addon_proxy.py` is not in the touch-point list.
Impact: None today: `_filter_request_headers` forwards every header except the hop-by-hop, X-Forwarded and viewer headers. If a later core change drops Cookie or Accept-Language, every note becomes `en`, the addon logs nothing, and the addon tests still pass, because they call the addon directly.
Evidence: addons/knowledge/app/routers/clips.py:89-97 reads `request.cookies['NEXT_LOCALE']` and `accept-language`. backend/app/routers/addon_proxy.py:175-189 (strip list) and :237-262 (`_filter_request_headers` copies all other headers).
Repro: not_reproduced (cross-service dependency, no defect today)
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:F4 — bucket B, INFO, open

Claim: The MCP `clip_url` tool's notes are `en` only because the MCP server's HTTP client sends no NEXT_LOCALE cookie and no Japanese Accept-Language; `mcp-server/src/tools/write.ts` is named in the spec's effects section but not in the touch-point list.
Impact: None today. If the MCP client ever forwards the caller's Accept-Language, MCP clips start writing `ja` notes, contrary to the spec's statement that MCP notes are `en`.
Evidence: mcp-server/src/tools/write.ts:417-418 POSTs /api/addons/knowledge/clips with only an X-Lit-Drive header. No cookie or accept-language appears anywhere in mcp-server/src outside its tests. clips.py:93-97 then falls back to the client's default Accept-Language.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

## Not verified

- claude-read: Nothing was executed: no tests run and no mutants run. Every repro and mutant result is traced by reading.
- claude-read: How urljoin/urlsplit and lxml.document_fromstring behave on malformed hrefs and unusual documents.
- claude-read: The iOS share extension's actual Accept-Language header, and the MCP client's default headers at runtime.
- claude-read: Behaviour against live sites, including percent-encoding of final URLs from real redirects.
- claude-read: Whether the existing worker tests still pass with _follow_pages in the path.
- claude-read: The Next.js frontend's request path to the core (cookie forwarding for NEXT_LOCALE).
- claude-verify: No tests or mutants were executed: whether the F5 and F6 mutants survive was established by reading the tests only.
- claude-verify: The default Accept-Language that Node fetch sends from the MCP server was not observed.
- claude-verify: The yaml.safe_dump output for a 2,048-byte URL in pages_missing_from was not observed.
- claude-verify: The frontend path that sets the NEXT_LOCALE cookie, and the iOS share extension's Accept-Language, were not checked.

TOTAL: 6 findings
