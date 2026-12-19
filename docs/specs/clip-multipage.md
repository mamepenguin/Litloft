# Web Clip of an article split across pages: every page, joined

SPEC-ID: SPEC-ADDON-216
SPEC-ID: SPEC-ADDON-217

Approval: sha256:9a6914d090b5bbe7449f855f53ee76224a20ff3b7f12becb8ca3d6154f63135b Yuichi Senga 2026-12-19

## Summary

A news article is often split across pages (`/page2`, `?page=2`, `_2.html`, `/2`), and a
Web Clip today saves only the first one. This change makes the Knowledge addon's clip
worker follow an article's next pages and save the whole article as one clip, without a
site-specific extractor. A next page is recognised only by the shape of its URL relative
to page 1, never by the words of the link (SPEC-ADDON-216: steps 2 to 7, invariants I1 to
I4, I7, I8 and I9). When a page cannot be obtained, the clip keeps the pages it has and
says, in its frontmatter and in its last paragraph, where the article continues
(SPEC-ADDON-217: steps 1 and 8, invariants I5, I5b, I6 and I10). It is for the owner, who clips news
articles from sites such as Forbes JAPAN, PRESIDENT Online, Diamond Online, Gendai
Business, Bunshun, Toyo Keizai and ITmedia.

Measured on 2026-12-18 with a prototype of this detection running the addon's own
`fetch_html`, `decode_body` and `extract_article`:

- 13 split articles on those sites (2 to 4 pages; query, segment and file-name shapes)
  were followed as far as their pages link. Twelve reached their last page. Toyo
  Keizai's page 2 is a members-only teaser with no link onward (see Checked).
- Measured as step 6 measures it (the paragraphs of a later page that the step-7 join
  keeps), every later page of the 12 that is part of the article had between
  1,493 and 8,189 bytes. ITmedia AI+'s page 2, whose article body is drawn by
  JavaScript, had 50 bytes, all of them sidebar; the 500-byte threshold of step 6
  turns it into a recorded missing page.
- With the step-7 join, the date line and byline above the article stay on the
  ITmedia, @IT and MONOist clips, and the related lists and copyright lines go.
- 29 single-page URLs taken from the owner's existing clips (Zenn, Qiita, note,
  GIGAZINE, GitHub, Hugging Face, company blogs, a shop page, a recipe) followed nothing.

## Required items

### 1. Normal flow

1. A Web Clip from a URL (`POST /api/addons/knowledge/clips`) queues a job as today. The
   handler also gives the job a locale, used only by step 8: `ja` when the request's
   `NEXT_LOCALE` cookie is `ja`; else `ja` when the cookie is absent and the first
   language of the `Accept-Language` header has the primary subtag `ja` (the iOS share
   extension sends the device's language this way); else `en`.
2. The worker fetches page 1 with `fetch_html`, decodes it with `decode_body` and extracts
   it with `extract_article`, exactly as today, including the empty-body check.
3. When a site extractor of `extractors.REGISTRY` (cookien, Zenn, X) matches the job's
   URL (the URL `extract_article` receives for page 1) or page 1's final URL, nothing
   more is fetched and the clip is published as today. Likewise when page 1's extracted
   Markdown with the longest possible note appended (step 8) would exceed
   `CLIP_MAX_BODY_BYTES`. *The longest possible note* is the longer, in UTF-8 bytes, of
   the two locales' notes with `{n}` = 10 and a URL of 2,048 bytes; a body *with a note
   appended* is the body, two newlines, and the note. Otherwise the worker looks
   in page 1's HTML for the link to page 2, and while it finds one, fetches that page,
   extracts it, and looks in that page's HTML for the link to the following page. Page
   numbers go 2, 3, … in order.
4. **Next-page link (SPEC-ADDON-216).** Terms:
   - *Page 1's host* is the host of page 1's final URL (after redirects), compared
     case-insensitively. The scheme is not compared.
   - *The bases* are page 1's final URL and, when it is on page 1's host, the URL of page
     1's first `<link rel="canonical">`.
   - *The candidates* of a page are the `href` of every `<a>` element and of every
     `<link>` element whose `rel` contains `next`, in document order, each resolved
     against that page's final URL, with its fragment removed. A resolved URL longer
     than 2,048 bytes in UTF-8 is not a candidate.
   - *Two URLs are the same* when their hosts are equal case-insensitively, their paths
     are equal with a trailing `/` ignored, and their queries are equal as multisets of
     name–value pairs; the scheme and the fragment are not compared.
   - A page's candidates are read from its decoded HTML (`decode_body`) with a leading
     XML declaration (`<?xml … ?>`, which `lxml` refuses in a string) removed, parsed by
     `lxml.html.document_fromstring`. If reading a page's candidates raises anyway, that
     page has no candidate, and a warning with its URL is logged.

   A candidate is *page k* when its host is page 1's host and, for at least one base,
   one of these shapes holds, with *k* written in decimal without leading zeros:
   - **query:** the path equals the base's path (a trailing `/` ignored), and the query,
     as a multiset of name–value pairs in any order, is the base's query with exactly
     one pair added or exactly one pair's value changed, the new value being *k* (for
     example `?page=2`, or `?read_more=1&page=2` from `?read_more=1`);
   - **segment:** the query is empty or equal to the base's, and the path is the base's
     path (trailing `/` removed), then `/`, then one segment made of at most 8 ASCII
     letters, `_` or `-`, then *k*, then optionally `.html` or `.htm`, then optionally `/`
     (for example `/page2`, `/2`, `/p2/`);
   - **file name:** the query is empty or equal to the base's, the base's path ends in an
     extension of 2 to 5 ASCII letters or digits, and the path is the same with `_` or
     `-`, an optional `p`, and *k* inserted before the extension (for example
     `news041.html` → `news041_2.html`).

   The page wanted next has *k* equal to the number of the last page obtained plus one;
   the first candidate in document order that is that page is followed. Shapes are
   tested against page 1's bases on every page, so page 3 may be found by a different
   shape than page 2. A candidate with any other *k* (the previous page, page 1, the last
   page of a pager) is not followed. The link's text, `class`, `id` and `rel` are not
   read to decide; a `rel` of `next` whose URL does not have one of the shapes is not
   followed.
5. Each page after the first is requested with `fetch_html` (which checks every redirect
   again, as today), decoded with `decode_body` and extracted with `extract_article`
   given that page's final URL. Before handing a page's
   URL to `fetch_html`, the worker waits until 2 s have passed since it last handed a URL
   on the job's host to `fetch_html`: the same key (the host of the job's URL) and wait
   it uses for page 1 today. The host lock taken for page 1 is held until the last page
   of the clip is fetched. Redirect hops inside one `fetch_html` call are that call's
   own, as for page 1 today; step 6 looks only at the final URL `fetch_html` returns.
6. Following stops at the first of these, checked in this order for page *k*:
   - no candidate is page *k*: the article is **complete**;
   - *k* is 2 and the clipped page is itself a later page of its article (below):
     **complete**, page 2 is not fetched, and the clip holds the clipped page alone;
   - the URL of page *k* is the same (step 4) as a URL handed to `fetch_html`, or a
     final URL it returned, for pages 1 to *k*−1 (the job's URL included; a page that
     redirected is obtained under both its URL and its final URL): **complete**;
   - *k* is 11 (10 pages, page 1 included, at most): **incomplete**;
   - after the wait of step 5, immediately before `fetch_html` would be called, more
     than `CLIP_FOLLOW_DEADLINE_SEC` (300 s) have passed since page 1's `fetch_html`
     call began: **incomplete**;
   - `fetch_html` raises for page *k* (`FetchError`, `BlockedURL` or any other
     exception): **incomplete**;
   - page *k*'s final URL is the same as a URL handed to `fetch_html` for pages 1 to
     *k*−1 (the job's URL included), or a final URL returned for them (a page that sends the reader back to page 1, as a
     members-only or expired page does): **incomplete**;
   - page *k*'s final URL is not on page 1's host: **incomplete**;
   - `extract_article` raises for page *k* (for example on a body over the size
     ceiling): **incomplete**;
   - joining the pages obtained and page *k* under step 7 raises: **incomplete**;
   - page *k*'s own text, the sum over its paragraphs that the step-7 join of pages 1 to
     *k* keeps of each paragraph's UTF-8 bytes as written, separators not counted,
     is less than `CLIP_MIN_PAGE_NEW_BYTES` (500) bytes in UTF-8: **incomplete**;
   - that join with the longest possible note appended (step 3) exceeds
     `CLIP_MAX_BODY_BYTES`: **incomplete**.

   *The clipped page is a later page* when either holds, so that page 1 is not the
   article's first page:
   - the page-2 candidate chosen in step 4 is page 2 against a base *B* by the query
     shape, and page 1's final URL has a pair of the name that the candidate adds or
     changes relative to *B*, whose value is a decimal integer (ASCII digits only) of 2
     or more. Examples: `/a?page=3`, no canonical, linking to `/a?page=2` (*B* is the
     final URL, `page` is changed); `/a?page=2&utm_source=x` with canonical `/a`, linking
     to `/a?page=2` (*B* is the canonical, `page` is added). Not later pages:
     `/a?id=12345` linking to `/a?id=12345&page=2`; `/a?page=1`; `/a?read_more=1`;
   - page 1's final URL, its query ignored, is page *j* for some *j* ≥ 2 of page 1's
     on-host canonical under the segment or file-name shape of step 4 (*j* in place of
     *k*, the canonical's query also ignored), with both paths percent-decoded as UTF-8
     before they are compared and a trailing slash ignored. Examples: `/articles/9/3`
     linking to `/articles/9/2`, and `/articles/9/2?utm_source=x` linking to itself
     without the query (`/articles/9/2`), both with canonical `/articles/9`;
     `/n/x_3.html` linking to `/n/x_2.html`, with canonical `/n/x.html`. Not later pages: `/amp/articles/9` or `/sp/articles/9` with
     canonical `/articles/9`, whose page 2 is still followed through the canonical.

   Otherwise page *k* is obtained, that join becomes the body, and the walk continues
   with *k* + 1. For an incomplete
   article, *the missing page* is page *k*'s URL as found in step 4 (before redirects),
   and page *k* contributes nothing to the clip.
7. **Joining (SPEC-ADDON-216).** A page's extracted Markdown is split into lines. A
   blank line is one that is empty or holds only whitespace. A fence line is one whose
   text after leading whitespace starts with ```` ``` ```` or `~~~`; it opens a fenced
   block that ends at the next line whose text after leading whitespace starts with the
   same three characters, or at the end of the page. A *paragraph* is a maximal run of
   lines that are not blank, together with every line, blank or not, of a fenced block
   that starts in it. Paragraphs are written as their lines joined by newlines,
   unchanged, and compared with surrounding whitespace stripped.
   For pages 1 to *n* with paragraph sequences P1 … Pn, *common* paragraphs are the
   texts present in every one of P1 … Pn. The join is computed afresh from all *n*
   pages each time, and is:
   - P1, without each common paragraph that comes after P1's last paragraph that is not
     common (so the date line, byline and lead image above and inside the article stay,
     and the related list and copyright line below it go); when every paragraph of P1
     is common, P1 whole; then
   - P2 to Pn in order, each without its common paragraphs and without each paragraph
     that repeats page 1's title heading.

   *Page 1's title heading* is the first paragraph of P1 that is one line whose text,
   after at most three leading spaces, is exactly one `#` followed by a space or the end
   of the line (a level-1 ATX heading; `##` and deeper are section headings and never
   count). A paragraph *repeats* it when the two, stripped, are
   equal after each maximal run of decimal digits (Unicode category Nd) in each is
   replaced by a single `0`. This removes a per-page title such as
   `# <title>（2/2 ページ）` on pages 2 onward while page 1's own heading stays as
   written. When P1 has no such heading, nothing is removed this way.

   Every other paragraph is kept, as often as it occurs and in its page's order. Apart
   from a repeat of page 1's title heading, a paragraph that appears on some pages but
   not all is never removed; one that appears on every page, furniture or not, is
   removed from pages 2 to *n*. The kept paragraphs
   are separated by one blank line (two newlines), with nothing marking where a page
   ends. With one
   page obtained, the body is page 1's extracted Markdown unchanged. The title is always
   page 1's.
8. **Record (SPEC-ADDON-217).** The clip's frontmatter gains, after `created`:
   - `pages: <n>`, the number of pages obtained, when *n* is 2 or more or the article is
     incomplete;
   - `pages_missing_from: <URL of the missing page>`, when the article is incomplete.

   When the article is incomplete, the note is appended to the body (step 3), in the
   job's locale, where `{n}` is the number of pages obtained and `<URL>` the missing page as a
   Markdown autolink:
   - `ja`: `（ここまで {n} ページ分を取得しました。続き: <URL>）`
   - `en`: `(Only {n} page(s) of this article could be fetched. It continues at <URL>.)`

   A complete article has neither `pages_missing_from` nor the note.
9. The worker publishes the clip as today: the body and frontmatter replace the
   placeholder, the file is renamed after page 1's title, the job becomes `ready`.

### 2. Failure cases

- Page 1 cannot be fetched, is refused, or extracts to an empty or short body: as today
  (retry up to three times, or `failed`, and the paste-HTML fallback). Nothing below
  runs.
- A later page fails in any way listed in step 6: the clip is published `ready` with the
  pages obtained and the record of step 8. A later page never makes the job retry or
  fail.
- An exception while reading a page's candidates: that page has no candidate (step 4).
  An exception while joining with page *k*: page *k* is the missing page (step 6). In
  both cases a warning is logged and the pages already obtained are kept.
- A job reclaimed after a restart (`reclaim_stale_jobs`) has no request, so its locale is
  `en`.

### 3. States

The job's states do not change: `fetching` → `ready` | `failed`. Following pages happens
inside `fetching`.

A published clip is in one of three content states, read from its frontmatter: single
page (no `pages` key), complete multi-page (`pages` ≥ 2, no `pages_missing_from`),
incomplete (`pages_missing_from` present). The state is set once, when the job
publishes, and the worker never changes it afterwards: a missing page is never fetched
again, and an incomplete clip never becomes complete. Clipping the URL again makes a new
clip with its own state. The owner may edit or delete the keys like any frontmatter.

### 4. Data read and written

- Read: the article's pages over HTTP(S).
- Written: the clip's `.md` file through the core's `PUT /api/files/{id}/content`, as
  today, with the new frontmatter keys and body. The rename and the WS event are as today.
- Knowledge DB (`clip_jobs`): unchanged; no column is added. The locale travels only in
  the in-memory `ClipTask`.

### 5. External services

The website of the clipped article. Each later page is one more request to the same
host, at least 2 s after the previous one. `fetch_html`'s timeouts are per operation
(connect 5 s, read 15 s) with up to five redirects, so one request has no fixed total;
the walk itself stops at `CLIP_FOLLOW_DEADLINE_SEC` (300 s) after page 1 was requested,
which keeps a clip well inside the job's 10-minute lease unless a single request hangs
past it. A page that is down, refused or redirected off the host is a missing page
(step 6). A page that answers 200 with other content than the article's continuation (a
members' wall, a teaser) is joined if it adds 500 bytes or more; see Checked.

### 6. Authorization

Unchanged. Only a viewer with a profile on the drive can clip (as today). Every page URL
passes `validate_url` and the SSRF checks of `fetch_html` on every hop. The worker hands
`fetch_html` only URLs on page 1's host. Redirect hops are followed by `fetch_html` as
for page 1 today; a page whose final URL is on another host is a missing page.

### 7. Effect on existing features

- A URL a site extractor (cookien, Zenn, X) matches clips exactly as today and its pages
  are never followed, so SPEC-ADDON-205's X-post invariants hold. SPEC-ADDON-205 I7 (an
  article from the generic pipeline below 100 bytes fails the job) concerns the job's
  own page, page 1, and still holds; a later page below this spec's threshold is a
  missing page, never a failed job.
- A page 1 without a link of the shapes in step 4 clips exactly as today, body and
  frontmatter.
- The pasted-HTML clip (`POST /clips/pasted`) is unchanged: it has one page and follows
  nothing.
- Clip covers (`POST /clip-covers`) read the first image of the body. Page 1's paragraphs
  before its first non-common paragraph are kept, so a lead image above the article
  stays the cover. The reading time on a card grows with the joined body.
- The duplicate-URL check (`GET /clips`) compares the URL that was clipped; unchanged.
- The core reads `origin` and `tags` from frontmatter; the new keys are opaque to it,
  and the file page's properties card shows them as plain values.
- Another clip from the same host waits behind a chain for its host lock, and a chain
  holds one of the worker's two concurrent slots, for up to 10 pages.
- The MCP `clip_url` tool sends no locale, so its notes are `en`.

### 8. Error behavior

- The user sees an incomplete clip's note as its last paragraph and the two frontmatter
  keys in the file page's properties card. No toast or dialog changes.
- The worker logs at info, once per clip that followed at least one link: the job id,
  the number of pages obtained and the step-6 reason it stopped. A later page whose
  fetch or extraction raised is logged at warning with its URL and the error.

### 9. User-visible behavior

- A split article clips as one note holding the whole article, in page order, without
  the furniture repeated on every page, and without page markers. A site that heads
  each page with the title and a page counter keeps only page 1's heading, counter
  included (`# <title>（1/2 ページ）`).
- An article that could not be read to the end says so in its last paragraph, with the
  link to where it continues: in Japanese when the request's `NEXT_LOCALE` is `ja`, or
  when it has no `NEXT_LOCALE` and its `Accept-Language` starts with Japanese (the iOS
  share sheet on a Japanese iPhone); otherwise in English.
- A split article takes about 2 s longer per extra page to become ready.

### 10. Non-functional

- At most 10 pages, `CLIP_FOLLOW_DEADLINE_SEC` of following, and `CLIP_MAX_BODY_BYTES`
  (500 KB) of body including the note, per clip.
- The worker hands `fetch_html` a URL for the job's host (the host of the job's URL) at
  most every 2 s, as today; a site reached through two different job hosts is not
  spaced across them, as today.
- No new dependency; detection uses `lxml` and `urllib.parse`, already used by the addon.
- No language-dependent rule: the link's words are not read (`backend-conventions.md`,
  Prohibitions). The locale only chooses the language of the note.

## Touch points

- `addons/knowledge/app/services/worker.py`: `ClipTask` gains the locale; `_process`
  follows pages after page 1 under the host lock and per-host wait.
- `addons/knowledge/app/services/pagination.py` (new): next-page detection and joining.
- `addons/knowledge/app/services/extractors/base.py`: `ExtractedArticle` gains the number
  of pages and the missing page's URL, with defaults that mean "single page".
- `addons/knowledge/app/services/extractors/__init__.py`: `REGISTRY` (read, not changed).
- `addons/knowledge/app/config.py`: `CLIP_MAX_PAGES` (10), `CLIP_MIN_PAGE_NEW_BYTES`
  (500), `CLIP_FOLLOW_DEADLINE_SEC` (300); `CLIP_MAX_BODY_BYTES` (read).
- `addons/knowledge/app/main.py`: `_publish_clip` writes `pages`, `pages_missing_from`
  and the note.
- `addons/knowledge/app/routers/clips.py`: `POST /clips` derives the locale from
  `NEXT_LOCALE` and `Accept-Language`.
- `addons/knowledge/app/services/fetcher.py`: `fetch_html`, `decode_body` (used, not
  changed).
- `addons/knowledge/app/services/extractor.py`: `extract_article` (used per page, not
  changed).
- `addons/knowledge/tests/` (new tests, on HTML fixtures; live sites are not reached).
- `docs/addons/knowledge.md`: Web clipping and the clipped-note frontmatter.
- `addons/knowledge` (gitlink bump in core).
- Rules passed through: `.claude/rules/backend-conventions.md` (Prohibitions: no
  language-dependent rule), `.claude/rules/design-decisions.md` (Addons: implementation
  discipline; no core-to-addon dependency).

No protected path is edited.

## Invariants

I1. A clip whose job URL or page 1 final URL a registry site extractor matches, whose page 1 has no candidate that is page 2 under step 4, whose clipped page is a later page of its article (step 6), or whose page 1 Markdown with the longest possible note appended exceeds `CLIP_MAX_BODY_BYTES`, has the same body and frontmatter as before this change.
I1b. A page 1 that step 3 lets follow, that has a page-2 candidate other than a URL handed to `fetch_html` or returned for page 1, and that is not a later page under step 6 hands that candidate to `fetch_html` (unless the deadline has already passed); in particular page 1 with tracking parameters and a canonical of its own path, `?id=12345` linking to `?id=12345&page=2`, `?page=1`, `?read_more=1`, and page 1 reached at an AMP or smartphone path whose canonical is the article's path.
I2. Every URL the worker hands to `fetch_html` after page 1 is, for some *k*, a page *k* under step 4: on page 1's host and of the query, segment or file-name shape against page 1's final URL or canonical; a link of any other shape is never handed over, whatever its text or `rel`.
I3. For one clip the worker hands `fetch_html` pages in increasing *k* without gaps, no two the same under step 4, at most 10 including page 1, and none later than `CLIP_FOLLOW_DEADLINE_SEC` after page 1's `fetch_html` call began.
I4. Every `fetch_html` call after page 1 is made while the job's host lock is held, and begins at least 2 s after the worker's previous `fetch_html` call for the job's host.
I5. An incomplete clip ends `ready`, has `pages: <n>` with *n* the pages obtained and `pages_missing_from: <URL of page n+1 as found in step 4>` after `created`, and its body is the join of the pages obtained (page 1's Markdown unchanged when *n* is 1) with the note of step 8, containing that URL, appended; a complete multi-page clip has `pages: <n>` and neither the key nor the note; the title is page 1's in every case.
I5b. The note is in `ja` when the clip request's `NEXT_LOCALE` cookie is `ja`, or when it has no `NEXT_LOCALE` cookie and the first language of its `Accept-Language` has the primary subtag `ja`; otherwise, and for a job reclaimed after a restart, it is in `en`.
I6. No outcome of following (a later page's fetch, extraction or join, or reading candidates) makes the job retry or end `failed`, or removes a page already obtained; the publish step after it fails a job as it does today.
I7. With pages 1 to *n* obtained (*n* ≥ 2), the body before any note is exactly the step-7 join of their extracted Markdown: P1 without its common paragraphs after its last non-common one (P1 whole when every paragraph of it is common), then P2 … Pn without their common paragraphs and without the paragraphs that repeat page 1's title heading (equal to it once every run of decimal digits is replaced by `0`), every other paragraph as often as it occurs and in order, separated by one blank line.
I7b. A later page's own text, measured against `CLIP_MIN_PAGE_NEW_BYTES`, is the UTF-8 bytes of exactly the paragraphs of that page the step-7 join of pages 1 to *k* keeps: its common paragraphs and its repeats of page 1's level-1 title heading are not counted; page 1's heading stays in the body as written.
I8. The published body, note included, never exceeds `CLIP_MAX_BODY_BYTES`.
I9. The pasted-HTML clip is the same as before this change.
I10. Only three stops give a complete clip: no candidate is page *k*, the clipped page is a later page of its article (*k* = 2, nothing fetched after page 1), and page *k*'s URL is the same as one handed to `fetch_html` or a final URL returned for pages 1 to *k*−1; a page *k* that does not redirect, or redirects only to a URL the same as its own, is never stopped by the redirect-back rule; every other stop in step 6 gives an incomplete clip naming page *k*.

## Checked, no action

- **Reading the link's words** ("次へ", "次ページ", "NEXT", `»`), as Postlight Parser does:
  rejected. It is a language-dependent rule (`backend-conventions.md`, Prohibitions),
  and the URL shape alone found every split article in the sample.
- **Single-page or print views** (`?display=b`, `/print/`): finding them needs the words
  "print" or "all" in the URL, a language-dependent guess; and the print view of
  PRESIDENT Online is a members' feature.
- **Pages drawn by JavaScript** (ITmedia AI+ page 2): not rendered with a browser. Their
  HTML adds under 500 bytes, so they become the recorded missing page.
- **A same-path link that is not the next page** (a gallery `?photo=2`, a tab, a sort
  order) on a single-page article: followed, and since it repeats page 1 it adds under
  500 bytes, so the clip gains a note pointing at a page that is not a continuation. The
  error is visible and the clip loses nothing; none of the 29 single-page URLs had such
  a link.
- **A real last page under 500 bytes of its own text** (one closing paragraph):
  recorded as missing rather than joined. Visible, and the link opens it. No later page
  of the 12 articles measured had under 1,493 bytes.
- **A members-only continuation** (Toyo Keizai: page 2 is a teaser ending in a
  members-only notice, and no page links to page 3 or 4): the clip holds pages 1 and 2
  and looks complete, and the members-only notice, being on both pages, is removed.
  Telling it apart needs the words of the page or knowledge of the site; the owner
  accepted this limit (2026-12-18). A teaser page that answers 200 is likewise joined
  as if it were the next page.
- **Which repeats are removed.** The owner chose (2026-12-18) to remove only paragraphs
  present on every page (and, from 2026-12-19, a later page's repeat of page 1's title
  heading), not every paragraph seen on an earlier page, which would also
  drop an interview's replies and subheadings repeated on some pages. A paragraph that
  is on every page is removed from pages 2 onward even when it is article text (an
  interviewer's "――なるほど。" said on every page); the owner accepted this over
  removing only paragraphs at the edges of a page, which left related-article and PR
  blocks set between paragraphs on 2 of the 13 measured articles.
- **A per-page title with a page counter** (ITmedia's `/news/article/` and `/aiplus/article/`
  pages head each page with `# <title>（k/n ページ）`; found in R-5 on 2026-12-19). The
  counter makes it differ on every page, so it is not common. The owner chose
  (2026-12-19) to remove, from pages 2 onward, a heading equal to page 1's first heading
  once digits are ignored; the rule reads no words, so it is not tied to a language.
  Page 1's heading keeps its `（1/n ページ）`. A section heading on a later page that
  differs from the title only in its numbers would be removed too. The owner chose
  (2026-12-19) to take only a level-1 heading as the title: in the 13 measured
  articles `#` appears only as ITmedia's title, while page 1's first heading on
  PRESIDENT Online and Forbes JAPAN is a section heading (`####`, `##`), and taking any
  level would drop a later `## 第2章` that differs from a first `## 第1章` only in its
  number. A site whose title heading is `##` or deeper keeps its later pages' title
  headings.
- **A paragraph repeated at a page boundary** (the last paragraph of page 1 shown again
  at the top of page 2): on a two-page article it is common. Page 2's copy goes, and
  when only common furniture follows it on page 1, as is usual, page 1's copy goes too,
  so the paragraph is absent from the clip. With three or more pages it is not common
  and appears twice. None of the 13 measured articles repeats a paragraph this way.
- **A cover from a later page:** a page 1 with no image takes its card cover from the
  first image of a later page, since the cover is the body's first image.
- **Redirect hops inside `fetch_html`** are requests the worker does not choose; they
  pass `fetch_html`'s own checks as page 1's do. Only the final URL is examined: a page
  that ends on another host or on a URL already fetched is recorded as missing (step
  6), and one that leaves the host and comes back is joined; `FetchResult` carries only
  the final URL, and `fetcher.py` is not changed for this. The owner chose
  "missing" over "end of article" for a page that sends the reader back to page 1
  (2026-12-18): a members-only page then shows a note instead of a clip that looks
  whole.
- **The iOS share extension's `Accept-Language`** is URLSession's default; it is checked
  in the running app (R-5), not by a unit test.
- **Clipping from page 2 or later of an article:** the clip holds that one page, as
  today, with no record of the others; the share sheet and bookmarklet send the page
  being read. Page numbering starts at the clipped page, so from page 3 of a `?page=N`
  article the "page 2" found is the article's earlier page 2: review r2 (2026-12-19)
  found that this was followed and joined after page 3, out of order and without page
  1, as a complete clip. The owner chose (2026-12-19) to follow nothing from a page
  that is itself a later page (step 6) over following forward from it, which would
  need the clipped page's own number. The same rule ends a page 2 clipped with
  tracking parameters and a canonical to page 1, whose pager links to it without them,
  which otherwise was fetched again and recorded as missing. A page 3 or later served at an alias path whose canonical
  is page 1 (`/amp/articles/9/3`, canonical `/articles/9`) is not recognised and is
  joined after its earlier pages; AMP and smartphone pages point their canonical at the
  same page, so this needs a site that does not. A page is judged later by
  its own URL's page number against the canonical, not by its path differing from the
  canonical's, so a page 1 opened at an AMP, smartphone or alias path still follows;
  paths are percent-decoded first because Safari and WordPress write the escapes of a
  Japanese slug in different letter case. A site whose later pages carry no page
  number in a query pair and whose canonical is the page itself is not recognised as a
  later page; from page 3 its "page 2" is not found under the segment and file-name
  shapes, which are judged against the clipped page's own path.
- **Following from pasted HTML:** the pasted page is used when the site cannot be fetched,
  so its next pages usually cannot be either.
- **Furniture that appears on one page only** (page 1's related list on a site whose
  list differs per page): left in. Removing it needs knowledge of the site.
- **A per-page marker** in the body: the owner chose no marker (2026-12-18).
- **Storing the locale in `clip_jobs`** so a reclaimed job keeps its language: a schema
  change for a note written only when an article is incomplete and the worker restarted
  mid-fetch; `en` is used then.
- **Thumbnails from `og:image`, leftover PR blocks at the end of ITmedia articles, and the
  "Fetching…" placeholder left by a failed clip:** seen while measuring; separate issues.
