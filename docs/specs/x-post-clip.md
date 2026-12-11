# Web Clip of an X post: the post's text and images, nothing else

SPEC-ID: SPEC-ADDON-205

Approval: sha256:903e5245b3f86b7a697f478f99e4632049cb3c90945c0c5af45f431624839543 Yuichi Senga 2026-12-11

## Summary

Clipping an ordinary X post (text only, or text with images) through Web Clip
— which is where the iOS share sheet sends a post with no video — currently
writes the post's text followed by the page's furniture: the timestamp link,
the view count, a "Show translation" copy of the text, and the source of
inline scripts with their embedded JSON. No image is written. This change adds
an X site extractor to the knowledge addon that writes the post's own text and
every image of the post, and nothing else. X articles (long-form posts) keep
the generic path, which already clips them correctly. Short posts, which the
generic size floor currently rejects, are accepted when the X extractor found
the post.

## Required items

### 1. Normal flow

1. A Web Clip job fetches `https://x.com/<user>/status/<id>` (or `twitter.com`,
   either with any query string) as today.
2. `extract_article` tries the registry. The X extractor matches hosts `x.com`
   and `twitter.com` (subdomains included, through `host_matches`) and only
   paths of the form `/<user>/status/<id>`, `/i/status/<id>` or
   `/i/web/status/<id>`, optionally followed by `/photo/<n>` or `/video/<n>`.
   It matches on the URL the job was given; `twitter.com` and `/i/web/status`
   URLs redirect to `x.com/<user>/status/<id>`, whose page was measured to
   embed the same results.
3. The extractor reads the text of the page's `<script>` elements (parsed as
   HTML, not by searching the raw string) and finds in them the serialized
   GraphQL results the page embeds (a JSON document carried as a JS string
   literal).
   A post object is a mapping with `__typename` `Tweet`, a `rest_id` and a
   `details` mapping; a `TweetWithVisibilityResults` wrapper is unwrapped
   through its `tweet` key. Only post objects whose `rest_id` equals `<id>`
   from the URL are used. A reply page also embeds the parent post and a
   thread page the author's other posts; the URL's id decides which one is
   clipped. The same post can appear more than once: the text comes from the
   first copy that has `note_tweet` text (with that copy's `entity_set.urls`),
   else from the first copy's `full_text` (with that same copy's
   `display_text_range` and `url_entities`); the media list comes from the
   copy with the most `media_entities2` entries; the author from the first
   copy that has one.
4. If any copy of that post carries an `article` key (an X article), the
   extractor returns `None` and the generic pipeline runs as today.
5. Text: `note_tweet.note_tweet_results.result.text` when present (a long
   post), otherwise `details.full_text` cut to `details.display_text_range`.
   - The range counts Unicode code points (measured on posts with emoji
     outside the BMP: the code-point cut lands exactly before the media link,
     a UTF-16 cut does not). What the range leaves out is, at the start, the
     reply's leading `@mention`s and, at the end, the `t.co` link X appends for
     attached media. The cut is applied only when the part before the range
     consists of `@name` tokens and whitespace, and the part after it of
     whitespace and `t.co` links none of which is in the URL entities;
     otherwise the whole `full_text` is used. So a trailing link that X lists
     as a URL entity (a quoted post's permalink, for one) is never dropped.
     A long post's `note_tweet` text carries neither and is used whole.
   - The steps run in this order: the cut above, on the text as stored; then
     the `t.co` replacement below; then a single pass that decodes `&amp;`,
     `&lt;` and `&gt;` to `&`, `<`, `>` (so a stored `&amp;lt;` becomes
     `&lt;`, not `<`); then the Markdown escaping. X's text fields have
     historically carried these entities; no measured post contained one, so
     a synthetic fixture pins the order. If the range's count disagrees with
     the stored entities, the guard fails and the whole text is used.
   - Each `t.co` link that appears in the post's URL entities
     (`entity_set.urls` for a long post, `url_entities` otherwise) is replaced
     by its `expanded_url`, written as an autolink `<url>` so the link ends
     exactly where the URL ends, even when Japanese text follows with no
     space. The URL is not escaped. Any other `t.co` link is written the same
     way, unexpanded.
   - Everything else is written as literal text: every construct the preview
     renderer (markdown-it, default preset, `html: false`, `linkify: true`,
     task lists) would interpret is neutralised with a backslash escape
     (`\`, `` ` ``, `*`, `_`, `[`, `]`, `<`, `>`, `~`, `|`, `&` before an
     entity-like sequence; and at the start of a line `#` headings, `-` `+`
     `*` list markers, `1.` / `1)` markers, `>` quotes, and lines of only
     `=`, `-`, `_` or `*` that would make a setext heading or a rule). Bare
     URLs and `@`/`#` words that are not at the start of a line are left as
     they are; linkify may still link a bare `http(s)` URL, which is the
     post's own text.
   - Leading spaces of a line are written as no-break spaces (U+00A0), so
     indentation the author typed survives and never becomes a code block.
   - Every single line break of the post is a hard break, written as two
     trailing spaces; a blank line stays a paragraph break, and a run of
     blank lines renders as one paragraph break.
6. Images: for each entry of `media_entities2` in order, its `media_url_https`
   as `![](https://…)` (no angle brackets, empty alt). A photo gives the photo; a video or animated GIF gives its
   poster frame, the still X shows before playback. The image lines follow
   the text after one blank line, on adjacent lines with no blank line between
   them, so the preview lays them out side by side.
7. Title: `<name> (@<screen_name>) on X` from the post's author
   (`core.user_results.result.core.name` and `.screen_name`), the same form
   the generic path produces today, so filenames do not change shape. A post
   without both is treated as not found (the extractor returns `None`).
8. The article is returned as vouched for: the dispatcher returns it without
   comparing it to the 100-byte floor (and does not run the generic pipeline
   after it), and the worker publishes it without its own 100-byte check, as
   long as the body is not empty.

### 2. Failure cases

- No embedded results, unparsable JSON, or no post with the URL's id: the
  extractor returns `None`, the generic pipeline runs, and the clip is what it
  is today (text plus furniture). Logged at warning by the dispatcher only if
  the extractor raised.
- The post has neither text nor media (cannot happen for a real post): the
  extractor returns `None`.
- The author is missing: the extractor returns `None` (step 7).
- An expanded URL or an image URL that is not `http(s)`: that link is left as
  its `t.co` form / that image is skipped.
- X serves a login wall or an error page: same as the first case.

### 3. States

None new. A clip job keeps its existing states (queued → ready / failed).
The only change is which body a `ready` job writes, and that a short X post
reaches `ready` instead of `failed`.

### 4. Data read and written

- Reads: the fetched HTML (unchanged fetch).
- Writes: the clip's `.md` in the drive, through the existing publish path.
  Its frontmatter is unchanged; only the body differs.
- No table, column or cache changes.

### 5. External services

- `x.com` is fetched by the existing fetcher, unchanged.
- Images are referenced by URL (`pbs.twimg.com`) and loaded by the viewer's
  browser when the note is shown, as cookien clips already do. If X removes
  an image, the note shows a broken image; the text is unaffected.

### 6. Authorization

None new. Web Clip's existing drive and caller checks apply.

### 7. Effect on existing features

- Every other host: unchanged. The registry is first-match, and the X
  hostnames are disjoint from cookien and zenn.
- `ExtractedArticle` gains a field saying the extractor vouches for the body.
  It defaults to not vouching, so cookien, zenn and generic articles meet the
  dispatcher's and the worker's 100-byte floor exactly as today.
- The paste-HTML route (`create_clip_from_html`) is unchanged: it has no floor
  of its own today, and the HTML it receives is sanitized, so it holds no
  script for the X extractor to read and the extractor returns `None`.
- Clip covers read the first image within the first 4096 bytes of the file,
  so an X clip with images now gets a cover. A long post whose frontmatter and
  text pass 4096 bytes (roughly 1,300 Japanese characters) gets none; this is
  accepted, since such posts are rare and X shows the text before the images.
  A text-only post has none, as today.
- iOS share routing (SPEC-IOS-005/006, SPEC-ADDON-201) is unchanged: it still
  sends a video post to Media Import and the rest to Web Clip.
- Already-saved X clips are not rewritten.

### 8. Error behavior

Nothing new is shown. A post the extractor cannot read falls back to today's
output silently. A post the extractor reads is never failed for being short.

### 9. User-visible behavior

In the clipped note of an X post:

- The body is the post's text as X shows it, with its line breaks, its links
  expanded to their real destinations, and its hashtags and mentions as plain
  text. A reply starts at its own words: the leading `@mention`s X shows as
  "Replying to" are not in the body.
- No timestamp, view count, "Views", "Show translation", duplicated text,
  script source or JSON follows it.
- Every image of the post follows the text, in the post's order, side by side
  (wrapping onto further rows when the width runs out).
- A post of a few words is saved instead of failing.
- The filename and title are as today.

### 10. Non-functional

- Pure parsing of HTML already in memory; no extra network request.
- The existing body ceiling (`enforce_size_ceiling`) applies.
- Fixtures are pruned to the `<script>` elements the extractor reads and the
  `<title>`/`og:title` the generic path reads, but keep every post object and
  every copy the page embeds, so the id selection (reply and parent, thread)
  and the copy rules are exercised.

## Touch points

- `addons/knowledge/app/services/extractors/sites/x.py` (new)
- `addons/knowledge/app/services/extractors/__init__.py` (`REGISTRY`)
- `addons/knowledge/app/services/extractors/base.py` (`ExtractedArticle`)
- `addons/knowledge/app/services/extractor.py` (`extract_article` size floor)
- `addons/knowledge/app/services/worker.py` (`_MIN_EXTRACTED_BODY_BYTES` check)
- `addons/knowledge/tests/test_extractor.py` or a new `addons/knowledge/tests/test_x_extractor.py`
- `addons/knowledge/tests/test_worker.py` (the worker half of I7)
- `addons/knowledge/requirements-test.txt` (`markdown-it-py`, `linkify-it-py`, `mdit-py-plugins`, test only, to render goldens for I8 with `MarkdownIt("js-default", {"html": False, "linkify": True})`, linkify enabled and the tasklists plugin, mirroring `MarkdownPreview`)
- `addons/knowledge/tests/fixtures/` (new X fixtures and goldens)
- `docs/addons/knowledge.md` (Web Clip: X posts)
- The core gitlink `addons/knowledge`

## Invariants

I1. Clipping an X post URL whose page embeds that post writes a body that contains no text from outside the post: no timestamp, view count, "Show translation", script source or JSON.
I2. Every media entry of the clipped post whose `media_url_https` is `http(s)` appears in the body as an image line, in the post's order, and the image lines are adjacent with no blank line between them.
I3. On a page that embeds several posts (a reply and its parent), the clipped text and images are those of the post whose id is in the URL.
I4. Every `t.co` link listed in the post's URL entities is replaced by its `http(s)` expanded URL, and the link ends where that URL ends; only the parts outside `display_text_range` (leading reply mentions, trailing media link) are dropped, and nothing else of the post's text.
I5. An X article (a post with an `article` key) produces the same body as before this change.
I6. A page where the post cannot be found produces the same body as before this change, and the clip does not fail because of the X extractor.
I7. A post the X extractor read is published even when its body is under 100 bytes. An article from any other extractor or from the generic pipeline is still passed over by the dispatcher and failed by the worker below 100 bytes, as today.
I8. Rendered with markdown-it-py `js-default` with `html` off, linkify on and task lists (the preview's configuration), each line break of the post's text is a line break, leading spaces survive, and every Markdown construct in the post's text renders as its literal characters.
I9. Every URL the X extractor writes into the body, as a link or an image, is `http` or `https`.
I10. An X clip's title is `<name> (@<screen_name>) on X` from the clipped post's author; a post found without an author produces the same body and title as before this change.

## Checked, no action

- Saving the images into the drive (`loft://`): clips reference remote images
  today (cookien); downloading would change the worker and upload path and is
  a separate feature.
- Quoted posts: the quoted post's URL is in the URL entities and is written as
  a link; its text and images are not inlined.
- Author line and date in the body: the title carries the author and the
  frontmatter carries the URL; the request is to remove furniture, not to add
  it.
- Alt text of images: X's `ext_alt_text` is not present in the logged-out page
  measured; images are written with empty alt.
- Image size variant (`?name=large` / `orig`): `media_url_https` as given.
- Rewriting already-saved X clips: not requested; a user can re-clip.
- A thread (several posts by the same author): only the URL's post is clipped.
- Escaping the text in the raw `.md` makes it differ slightly from the post
  (`\*`, `\_` etc.) for search and Ask. Only characters that would otherwise
  change the rendering are escaped; ordinary punctuation such as `.` and `(`
  is not.
- A run of several blank lines collapses to one paragraph break in the
  preview, as any Markdown note does; keeping the extra space would need
  filler lines in the stored text.
- The preview's own wiki-link and image-group rules have no Python
  counterpart; `[` and `]` are escaped, so no wiki link can form.
- Rendering with the real `MarkdownPreview` in a core vitest: the addon's
  tests render with `markdown-it-py` in the same configuration instead, so the
  goldens are checked in the repository that produces them.
- X changing its embedded JSON: the extractor returns `None` and today's
  output comes back (I6); no alerting beyond the dispatcher's existing log.
