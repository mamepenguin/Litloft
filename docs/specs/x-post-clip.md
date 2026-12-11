# Web Clip of an X post: the post's text and images, nothing else

SPEC-ID: SPEC-ADDON-205

Approval:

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
   paths of the form `/<user>/status/<id>` or `/i/status/<id>`, optionally
   followed by `/photo/<n>` or `/video/<n>`.
3. The extractor finds, in the page's inline scripts, the serialized GraphQL
   results the page embeds, and among the post objects in them takes the one
   whose `rest_id` equals `<id>` from the URL. A reply page also embeds the
   parent post; the URL's id decides which one is clipped.
4. If that post carries an `article` key (an X article), the extractor returns
   `None` and the generic pipeline runs as today.
5. Text: `note_tweet.note_tweet_results.result.text` when present (a long
   post), otherwise `details.full_text`. In that text:
   - each `t.co` link that appears in the post's URL entities
     (`entity_set.urls` for a long post, `url_entities` otherwise) is replaced
     by its `expanded_url`;
   - a `t.co` link that is the last token of the text and is not in the URL
     entities is removed when the post has media (it is the link X appends for
     the attached media);
   - any other `t.co` link is left as written.
   The text is then written as Markdown that renders as the post reads: every
   line break of the post is a line break in the preview, blank lines stay
   paragraph breaks, and characters Markdown would interpret (`\ * _ ` [ ] < >`,
   and `#`, `-`, `+`, `>`, `1.` style markers at the start of a line) are
   escaped so the text renders literally. Expanded URLs are written bare, so
   the preview's linkify makes them links.
6. Images: for each entry of `media_entities2` in order, its `media_url_https`
   as `![](<url>)`. A photo gives the photo; a video or animated GIF gives its
   poster frame, the still X shows before playback. The image lines follow
   the text after one blank line, on adjacent lines with no blank line between
   them, so the preview lays them out side by side.
7. Title: `<name> (@<screen_name>) on X` from the post's author, the same form
   the generic path produces today, so filenames do not change shape.
8. The article is returned as definitive: the dispatcher and the worker accept
   it without the 100-byte floor, as long as the body is not empty.

### 2. Failure cases

- No embedded results, unparsable JSON, or no post with the URL's id: the
  extractor returns `None`, the generic pipeline runs, and the clip is what it
  is today (text plus furniture). Logged at warning by the dispatcher only if
  the extractor raised.
- The post has neither text nor media (cannot happen for a real post): the
  extractor returns `None`.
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
  It defaults to not vouching, so cookien, zenn, generic and the paste-HTML
  path keep the 100-byte floor exactly as today.
- Clip covers read the first image of the body, so an X clip with images now
  gets a cover; a text-only post has none, as today.
- iOS share routing (SPEC-IOS-005/006, SPEC-ADDON-201) is unchanged: it still
  sends a video post to Media Import and the rest to Web Clip.
- Already-saved X clips are not rewritten.

### 8. Error behavior

Nothing new is shown. A post the extractor cannot read falls back to today's
output silently. A post the extractor reads is never failed for being short.

### 9. User-visible behavior

In the clipped note of an X post:

- The body is the post's text, with its line breaks, its links expanded to
  their real destinations, and its hashtags and mentions as plain text.
- No timestamp, view count, "Views", "Show translation", duplicated text,
  script source or JSON follows it.
- Every image of the post follows the text, in the post's order, side by side
  (wrapping onto further rows when the width runs out).
- A post of a few words is saved instead of failing.
- The filename and title are as today.

### 10. Non-functional

- Pure parsing of HTML already in memory; no extra network request.
- The existing body ceiling (`enforce_size_ceiling`) applies.
- Fixtures are pruned to the scripts the extractor reads, with one post each.

## Touch points

- `addons/knowledge/app/services/extractors/sites/x.py` (new)
- `addons/knowledge/app/services/extractors/__init__.py` (`REGISTRY`)
- `addons/knowledge/app/services/extractors/base.py` (`ExtractedArticle`)
- `addons/knowledge/app/services/extractor.py` (`extract_article` size floor)
- `addons/knowledge/app/services/worker.py` (`_MIN_EXTRACTED_BODY_BYTES` check)
- `addons/knowledge/tests/test_extractor.py` or a new `addons/knowledge/tests/test_x_extractor.py`
- `addons/knowledge/tests/fixtures/` (new X fixtures and goldens)
- `docs/addons/knowledge.md` (Web Clip: X posts)
- The core gitlink `addons/knowledge`

## Invariants

I1. Clipping an X post URL whose page embeds that post writes a body that contains no text from outside the post: no timestamp, view count, "Show translation", script source or JSON.
I2. Every media entry of the clipped post appears in the body as an image line, in the post's order, and the image lines are adjacent with no blank line between them.
I3. On a page that embeds several posts (a reply and its parent), the clipped text and images are those of the post whose id is in the URL.
I4. Every `t.co` link listed in the post's URL entities is replaced by its `http(s)` expanded URL, and the trailing media link is removed; no other part of the post's text is dropped.
I5. An X article (a post with an `article` key) produces the same body as before this change.
I6. A page where the post cannot be found produces the same body as before this change, and the clip does not fail because of the X extractor.
I7. A post the X extractor read is published even when its body is under 100 bytes; every other extraction path still fails below 100 bytes.
I8. Each line break of the post's text renders as a line break in the Markdown preview, and Markdown syntax in the post's text renders as the literal characters.
I9. Every URL the X extractor writes into the body, as a link or an image, is `http` or `https`.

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
- X changing its embedded JSON: the extractor returns `None` and today's
  output comes back (I6); no alerting beyond the dispatcher's existing log.
