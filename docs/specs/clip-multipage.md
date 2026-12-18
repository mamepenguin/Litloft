# Web Clip of an article split across pages: every page, joined

SPEC-ID: SPEC-ADDON-216
SPEC-ID: SPEC-ADDON-217

Approval:

## Summary

A news article is often split across pages (`/page2`, `?page=2`, `_2.html`, `/2`), and a
Web Clip today saves only the first one. This change makes the Knowledge addon's clip
worker follow an article's next pages and save the whole article as one clip, without a
site-specific extractor. A next page is recognised only by the shape of its URL relative
to page 1, never by the words of the link (SPEC-ADDON-216: steps 3 to 7, invariants I1 to
I4, I7, I8 and I9). When a page cannot be obtained, the clip keeps the pages it has and
says, in its frontmatter and in its last paragraph, where the article continues
(SPEC-ADDON-217: step 8, invariants I5, I6 and I10). It is for the owner, who clips news
articles from sites such as Forbes JAPAN, PRESIDENT Online, Diamond Online, Gendai
Business, Bunshun, Toyo Keizai and ITmedia.

Measured on 2026-12-18 with a prototype of this detection running the addon's own
`fetch_html`, `decode_body` and `extract_article`:

- 13 split articles on those sites (2 to 4 pages; query, segment and file-name shapes)
  were all followed to their last page.
- On 12 of them every later page added between 1,418 and 8,189 bytes not seen on earlier
  pages. On the 13th (ITmedia AI+), page 2's article body is drawn by JavaScript and its
  HTML added 142 bytes, all of them sidebar; that page is what the 500-byte threshold of
  step 6 turns into a recorded missing page.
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
   URL, the URL `extract_article` receives, nothing more is fetched and the clip is
   published as today. Likewise when page 1's extracted Markdown plus the longest
   possible note of step 8 would exceed `CLIP_MAX_BODY_BYTES`. Otherwise the worker looks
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
     against that page's final URL, with its fragment removed.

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
   given that page's URL, so the generic pipeline handles it. Before each request the
   worker waits until 2 s have passed since its last request to the job's host, the same
   key and wait it uses for page 1 today. The host lock taken for page 1 is held until
   the last page of the clip is fetched.
6. Following stops at the first of these, checked in this order for page *k*:
   - no candidate is page *k*: the article is **complete**;
   - the URL of page *k* was already requested for this clip: **complete**;
   - *k* is 11 (10 pages, page 1 included, at most): **incomplete**;
   - more than `CLIP_FOLLOW_DEADLINE_SEC` (300 s) have passed since page 1 was requested:
     **incomplete**;
   - `fetch_html` raises for page *k* (`FetchError`, `BlockedURL` or any other
     exception): **incomplete**;
   - page *k*'s final URL equals a URL already requested or obtained for this clip:
     **complete**;
   - page *k*'s final URL is not on page 1's host: **incomplete**;
   - `extract_article` raises for page *k* (for example on a body over the size
     ceiling): **incomplete**;
   - the paragraphs page *k* would add under step 7 total less than
     `CLIP_MIN_PAGE_NEW_BYTES` (500) bytes in UTF-8: **incomplete**;
   - adding them would make the joined body plus the longest possible note of step 8
     exceed `CLIP_MAX_BODY_BYTES`: **incomplete**.

   Otherwise page *k* is obtained and the walk continues with *k* + 1. For an incomplete
   article, *the missing page* is page *k*'s URL as found in step 4 (before redirects),
   and page *k* contributes nothing to the clip.
7. **Joining (SPEC-ADDON-216).** A paragraph is a block of a page's extracted Markdown
   separated from the next by one or more blank lines; a fenced code block (from a line
   starting with ```` ``` ```` or `~~~` to its closing fence) is one paragraph whatever
   it contains. Paragraphs are compared after stripping surrounding whitespace.
   *Common paragraphs* are those present on every page obtained.
   - From page 1, a common paragraph is dropped only when it comes after page 1's first
     paragraph that is not common. So the date line, byline and lead image above the
     article stay, and the related list and copyright line below it go.
   - From each later page, a paragraph is dropped when it is common or already appears
     on an earlier page obtained.
   - Nothing is removed within one page for occurring twice in it.

   With two or more pages obtained, the joined body is the kept paragraphs in page
   order, separated by one blank line, with nothing marking where a page ends. With one
   page obtained, the body is page 1's extracted Markdown unchanged. The title is always
   page 1's.
8. **Record (SPEC-ADDON-217).** The clip's frontmatter gains, after `created`:
   - `pages: <n>`, the number of pages obtained, when *n* is 2 or more or the article is
     incomplete;
   - `pages_missing_from: <URL of the missing page>`, when the article is incomplete.

   When the article is incomplete, the body ends with one more paragraph, in the job's
   locale, where `{n}` is the number of pages obtained and `<URL>` the missing page as a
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
- An exception in the joining of step 7 (a defect): the clip is published with page 1's
  extracted Markdown alone, recorded as incomplete with page 2 as the missing page, and
  a warning with the URL is logged.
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
passes `validate_url` and the SSRF checks of `fetch_html` on every hop, and only URLs on
page 1's host are requested by the worker.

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
  the furniture repeated on every page, and without page markers.
- An article that could not be read to the end says so in its last paragraph, with the
  link to where it continues, in Japanese when the clip came from the Japanese UI or a
  Japanese iPhone, otherwise in English.
- A split article takes about 2 s longer per extra page to become ready.

### 10. Non-functional

- At most 10 pages, `CLIP_FOLLOW_DEADLINE_SEC` of following, and `CLIP_MAX_BODY_BYTES`
  (500 KB) of body including the note, per clip.
- One host is never requested more often than every 2 s by the worker (unchanged rule).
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

I1. A clip whose URL a registry site extractor matches, or whose page 1 has no candidate that is page 2 under step 4, has the same body and frontmatter as before this change.
I2. Every URL the worker requests after page 1 is, for some *k*, a page *k* under step 4: on page 1's host and of the query, segment or file-name shape against page 1's final URL or canonical; a link of any other shape is never requested, whatever its text or `rel`.
I3. For one clip the worker requests pages in increasing *k* without gaps, each URL at most once, at most 10 pages including page 1, and none after `CLIP_FOLLOW_DEADLINE_SEC` from page 1's request.
I4. Every request after page 1 goes through `fetch_html`, is made while the job's host lock is held, and starts at least 2 s after the worker's previous request to the job's host.
I5. An incomplete clip ends `ready`, has `pages: <n>` with *n* the pages obtained and `pages_missing_from: <URL of page n+1 as found>` after `created`, and its last paragraph is the note of step 8 in the job's locale, containing that URL; a complete multi-page clip has `pages: <n>` and neither the key nor the note.
I6. Nothing after page 1 makes the job retry or end `failed`, and, except for an exception in the joining itself, a later page's failure never removes a page already obtained.
I7. In a joined body: no paragraph of a later page that occurs on an earlier page appears; no common paragraph appears after page 1's first non-common paragraph; every other paragraph of every page obtained appears, in page order and in its page's order; and nothing else is added between pages.
I8. The published body, note included, never exceeds `CLIP_MAX_BODY_BYTES`.
I9. The pasted-HTML clip is the same as before this change.
I10. The note and frontmatter keys follow the step-6 classification: a stop for no next link or a page already requested gives a complete clip; every other stop gives an incomplete one naming page *k*.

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
- **A real last page under 500 bytes of new text** (one closing paragraph): recorded as
  missing rather than joined. Visible, and the link opens it. None of the 12 real later
  pages measured was under 1,418 bytes.
- **A 200 answer that is not the continuation** (a members' wall, a teaser of 500 bytes
  or more): joined as if it were the next page. Telling it apart needs knowledge of the
  site; none of the sampled sites does it.
- **A paragraph repeated at the boundary of a two-page article** (the last paragraph of
  page 1 shown again at the top of page 2, after the body has started): on two pages it
  is common, so it is dropped from both. With three or more pages it is kept once.
- **Clipping from page 2 or later of an article:** page numbering starts at the clipped
  page, so the next page wanted is "page 2", which is that page itself or nothing; the
  clip holds that one page, as today, with no record of the others. Unchanged
  behaviour; the share sheet and bookmarklet send the page being read.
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
