# Web Clip of an X post: fetch the page X serves to link-preview crawlers, with every photo

SPEC-ID: SPEC-ADDON-223
SPEC-ID: SPEC-ADDON-224
SPEC-ID: SPEC-ADDON-225

Approval:

## Summary

Clipping an X post through Web Clip currently saves X's "We've detected that JavaScript is
disabled in this browser" notice, not the post. Since 2026-12-11, when SPEC-ADDON-205 was
measured, X answers a browser user agent (the addon's default Chrome string, Safari, curl)
with the same 15 KB shell and no post data, from this machine and from the production host
alike. The X extractor never sees a post, returns `None`, and the generic pipeline writes the
shell's text.

X still answers link-preview crawlers (`Twitterbot/1.0` and the like) with a server-rendered
page that carries the post. This change fetches X status URLs as `Twitterbot/1.0`, reads the
post's text, author and first photo from that page, and fetches `/photo/2` to `/photo/4` of the
same post to get the other photos (the crawler page carries only the first). When an X page
holds no readable post, the clip fails instead of saving X's furniture. The reader for the
earlier GraphQL-in-scripts format (SPEC-ADDON-205) stays, so a page in that format is read as
before. It is for the owner, who clips X posts from the iOS share sheet and the Web Clip box.

Measured on 2026-12-21 (files in the session scratchpad `xmeasure/`; the fixtures are pruned
from these pages):

- Browser user agents get 200 / 15,120 bytes, `JavaScript is disabled`, no `og:*`, no post.
  The production host (`ssh MacMini`) gets the same for the browser string, and the stream
  page for `Twitterbot/1.0`.
- `Twitterbot/1.0`, `facebookexternalhit`, `Slackbot`, `Discordbot`, `TelegramBot`,
  `LinkedInBot` and `WhatsApp` get 57 to 61 KB. `Googlebot` gets 403. A browser string that
  merely contains `Twitterbot` gets the shell.
- The crawler page's script `(self.$R=self.$R||{})["tsr"]=[]; $_TSR.router=…` holds a
  JavaScript object literal (unquoted keys, `!0`/`!1`, `void 0`, `$R[n]=` references; string
  values are JSON-escaped) with, for the post in the URL: `focalTweetId`, `metadata.authorName`,
  `metadata.screenName`, `metadata.text` (whole text, `t.co` links unexpanded, replies keep
  their leading `@name`), `metadata.headMetadata.description`, `metadata.headMetadata.image.url`
  (one image: `https://pbs.twimg.com/media/<id>?format=webp&name=large`, also for posts with
  two photos), `isQuoteOrReply`, `hasArticle`, `status`. `description` equals `text` except
  that X drops the `t.co` link it appends for attached media (4 of 7 posts measured).
- `<status URL>/photo/N` carries `selectedIndex:N-1` and
  `selectedMedia:{media_url_https:"https://pbs.twimg.com/media/<id>.jpg",type:"photo",…}`.
  On the 2-photo post `/photo/1` and `/photo/2` carry one each and `/photo/3` carries no
  `selectedMedia`. `https://pbs.twimg.com/media/<id>.jpg` is served as `image/jpeg` for both.
- Not usable: `cdn.syndication.twimg.com/tweet-result` (403), `publish.twitter.com/oembed`
  (301), `jf.x.com/images/media-preview/<id>` (a 1200x600 composite, not the photos). A `t.co`
  link answers a crawler with a 301 and its destination in `Location`.
- An X article (`hasArticle:!0`, `articleDocument:null`) has only its title as `description`;
  its body is in neither the crawler page nor the browser shell.

## Required items

### 1. Normal flow

SPEC-ADDON-223 (fetch, text, first photo, title):

1. A clip job for a URL the X extractor matches (hosts `x.com` and `twitter.com` and their
   subdomains, paths `/<user>/status/<id>`, `/i/status/<id>`, `/i/web/status/<id>`, each
   optionally with `/photo/<n>` or `/video/<n>`, as SPEC-ADDON-205 step 2) fetches
   `https://<host>/<same path without the /photo|/video suffix>` with the user agent
   `Twitterbot/1.0`. The fetch is the existing `fetch_html` (scheme and host checks, DNS and
   redirect re-validation, size cap, content-type check), under the host lock and per-host
   wait the worker already applies. No other host's request changes.
2. The extractor finds the script that holds `$_TSR.router=` and reads the focal post: the
   router entry whose `focalTweetId` equals `<id>` of the URL. A post embedded for another
   id is never used. Values are read as the literal strings they are, decoded as JSON strings;
   a value that does not decode makes the page unreadable (step 6).
3. Title: `<authorName> (@<screenName>) on X`, as SPEC-ADDON-205 step 7.
4. Text, in this order:
   a. Start from `metadata.text`.
   b. If it ends with a `t.co` link and `headMetadata.description` equals the text with that
      link and the whitespace before it removed, use the description (X's own cut of the link
      it appends for attached media). Otherwise keep the text whole: a `t.co` link that
      `description` keeps is part of the post.
   c. If `isQuoteOrReply` is true and the text starts with one or more `@name` tokens followed
      by whitespace and something else, drop those tokens and the whitespace (X shows them as
      "Replying to"; SPEC-ADDON-205 made the same choice).
   d. `t.co` links are written as autolinks `<https://t.co/…>`, unexpanded: the crawler page
      carries no entities to expand them with.
   e. The result is rendered with the same neutralisation as SPEC-ADDON-205 step 5 (backslash
      escapes of every construct the preview would interpret, leading spaces as no-break
      spaces, every single line break a hard break).
5. Photo 1 is the post's `headMetadata.image.url` when it is an `https://pbs.twimg.com/media/<id>…`
   URL, written in the form of the others: `![](https://pbs.twimg.com/media/<id>.jpg)`. When
   the image is any other URL (a video's or GIF's poster, a profile image), it is written
   as given and no photo pages are fetched (step 7). Image lines follow the text after one
   blank line, adjacent, no blank line between them (SPEC-ADDON-205 step 6). A post without
   text keeps only the image lines.
6. The article is returned as vouched for (SPEC-ADDON-205 step 8).

SPEC-ADDON-224 (the other photos):

7. When photo 1 is a `pbs.twimg.com/media/` photo, the worker fetches
   `https://x.com/<screenName>/status/<id>/photo/2`, then `/photo/3`, then `/photo/4`, each
   with the same user agent, host lock, per-host wait and `fetch_html` as step 1. A page with
   the stream and a `selectedMedia` of type `photo` adds `selectedMedia.media_url_https` as the
   next image line. A page with the stream and no `selectedMedia` ends the walk. After
   `/photo/4` the walk ends. A post therefore costs at most four requests.
8. The images are written in photo order; the extractor is given the pages fetched, so it
   stays a function of the documents it receives.

SPEC-ADDON-225 (a page that holds no post):

9. When the fetched X page holds no readable post, the extractor says so, the dispatcher
   returns an empty article without running the generic pipeline, and the worker fails the job
   permanently with its existing empty-body failure (the paste-HTML recovery is offered, as for
   any unreadable page).

### 2. Failure cases

- Browser shell, login wall, an error page, `status` other than `available`, no stream and no
  GraphQL results, a focal id that is not the URL's, no author, a value that does not decode,
  or neither text nor image: step 9. Nothing is written to the drive.
- `hasArticle:!0` on a stream page (an X article): step 9. The crawler page has only the title.
- A page in the earlier GraphQL format (its scripts embed at least one GraphQL results
  document): read by the SPEC-ADDON-205 code, unchanged, including its `article` → generic
  path and its not-found → generic path. A page with neither the stream nor any results
  document (the shell) is step 9.
- A fetch error, a non-200 answer or a disallowed content type on a photo page: handled as a
  failed fetch of the clip (`_retry_or_fail`), so the job is retried as any fetch failure and
  fails after its retries. The clip is not published with fewer photos than the post has.
- A photo page that answers 200 without the stream (the shell, a wall): the same as a failed
  fetch. It is never read as "no more photos".
- `selectedMedia` of a type other than `photo`, or with a URL that is not `http(s)`: that page
  ends the walk, and the image is not written.
- The follow-up deadline `CLIP_FOLLOW_DEADLINE_SEC` passes before the walk ends: the walk is a
  failed fetch (same as above), not a silent stop.
- A request is blocked by the URL checks (`BlockedURL`): the job fails permanently as today.
- The body passes `CLIP_MAX_BODY_BYTES`: the existing extraction failure.

### 3. States

None new. A clip job keeps queued → fetching → ready / failed. The fetching state now spans up
to four requests. What changes is which jobs end in `failed` (an unreadable X page) and which
body a `ready` job holds.

### 4. Data read and written

- Reads: up to four fetched pages. No table, column or cache change.
- Writes: the clip's `.md` through the existing publish path; the frontmatter is unchanged
  (`url` stays the URL the job was given).
- Images stay remote references to `pbs.twimg.com`, as SPEC-ADDON-205.

### 5. External services

- `x.com` / `twitter.com`: one status page and up to three photo pages, as `Twitterbot/1.0`.
  Slow or down: the existing timeout and retry. Wrong (a shell, a wall, a changed format):
  step 9, with nothing saved. X may change what it serves crawlers; the earlier measurement
  (12-11) shows it did change what it serves browsers within 10 days, and the clip then fails
  visibly instead of saving the wall.
- The user agent names a crawler the owner does not run. This is the only measured way to get
  the post without a login, and what the iOS share sheet's preview, Slack and Discord already do
  for the same URL. The owner decides whether to accept it (question in the approval message).
- `pbs.twimg.com` images are loaded by the viewer's browser, as before.

### 6. Authorization

None new. Web Clip's drive and caller checks apply; the URL checks of `fetch_html` apply to
every page.

### 7. Effect on existing features

- Every other host: unchanged, including its user agent. `CLIP_DEFAULT_USER_AGENT` is not
  changed.
- The worker's page following (SPEC-ADDON-216/217) already skips URLs a site extractor matches;
  it stays so, and the photo walk is separate from it.
- The paste-HTML route (`create_clip_from_html`, which calls `extract_article(safe_html, url)`
  with the clip's URL) holds sanitized HTML with no script: the X extractor finds no stream and
  no results, and today's behavior (generic) is unchanged there. Step 9 applies to fetched pages
  only, so the recovery this change offers on failure keeps working for X URLs.
- Clips already saved from X (the shell text) are not rewritten; a user can re-clip.
- iOS share routing (SPEC-IOS-005/006, SPEC-ADDON-201) is unchanged: a video post still goes to
  Media Import, the rest to Web Clip. A video post clipped through the Web Clip box gets its
  poster as the one image.
- Clip covers read the first image within 4096 bytes of the file: a post with photos gets a cover.

### 8. Error behavior

- Logged at warning by the extractor with the URL and the reason when a page that was
  recognised as X holds no readable post (shell, status, format); the job's error string is
  the existing `extract: empty article body`.
- A failed photo page logs at warning with its URL, as the multi-page worker does.
- The owner sees a failed clip with the paste-HTML recovery, instead of a clip that reads
  "JavaScript is disabled".

### 9. User-visible behavior

In the clipped note of an X post: the post's text as X shows it, with its line breaks and
`t.co` links as `t.co` links; no notice, login text, timestamp, counts or script; every photo
of the post (up to four) after the text, in the post's order, side by side; the title and
filename as before. An X article or any page X refuses fails and offers the paste-HTML
recovery.

### 10. Non-functional

- At most 4 requests to X per job, one at a time, each after the per-host wait. Time bounded by
  `CLIP_FOLLOW_DEADLINE_SEC`.
- Privacy: X receives the status URL and the photo URLs of the post the owner chose, and the
  string `Twitterbot/1.0`. Nothing about the drive, the viewer or Litloft is sent.
- The existing body ceiling applies. Fixtures are pruned to the scripts and `<title>` the
  extractor reads.

## Touch points

- `addons/knowledge/app/services/extractors/sites/x.py` (the crawler-page reader, the photo-page
  reader, the user agent and fetch-URL declaration, the "no readable post" outcome; the
  GraphQL reader and the text renderer stay)
- `addons/knowledge/app/services/extractors/base.py` (`SiteExtractor` contract: an optional
  user agent, an optional fetch URL and follow-up URLs, an outcome for "recognised, no body")
- `addons/knowledge/app/services/extractors/__init__.py` (`REGISTRY`, read)
- `addons/knowledge/app/services/extractor.py` (`extract_article`: pages argument; the
  "no readable post" outcome ends the dispatch for a fetched page and not for a pasted one)
- `addons/knowledge/app/routers/clips.py` (`create_clip_from_html`, read: its call of
  `extract_article` must keep today's result for an X URL)
- `addons/knowledge/app/services/worker.py` (`_process`: the fetch user agent, the photo walk
  under the host lock, the failure path)
- `addons/knowledge/app/services/fetcher.py` (`fetch_html` `user_agent`, read; not changed)
- `addons/knowledge/app/config.py` (read; `CLIP_DEFAULT_USER_AGENT` not changed)
- `addons/knowledge/tests/test_x_extractor.py`, `addons/knowledge/tests/test_worker.py`
- `addons/knowledge/tests/fixtures/` (new crawler-page and photo-page fixtures with goldens;
  the existing `x_*` fixtures stay)
- `docs/addons/knowledge.md` (Web Clip: X posts)
- The core gitlink `addons/knowledge`

## Invariants

I1. A fetch of an X status page, and of each of its photo pages, is sent with the user agent `Twitterbot/1.0`, and a fetch of any other host is sent with the user agent it was sent with before this change.
I2. A clip of an X post whose crawler page carries the post writes the title `<authorName> (@<screenName>) on X` and a body of the post's text and photos, and the body contains no text of X's own page (the JavaScript notice, login or sign-up prompts, "Relevant people", terms).
I3. The text and the photos written are those of the post whose id is in the URL: the router entry whose `focalTweetId` equals that id, never another post the page embeds.
I4. The photos written are, in order, the `.jpg` of the status page's photo, then the `selectedMedia` of `/photo/2`, `/photo/3` and `/photo/4` for as long as each answers with the stream and a photo; they are never more than four, they are adjacent image lines, and a post whose status image is not a `pbs.twimg.com/media/` photo causes no photo-page request.
I5. A photo page that fails to fetch, or answers without the stream, makes the job a failed fetch and never ends the walk; a clip is not published with fewer photos than the post has because a request failed.
I6. In the text, a leading run of `@name` tokens is dropped only when `isQuoteOrReply` is true and something follows it, a trailing `t.co` link is dropped only when `headMetadata.description` equals the text without it, every other `t.co` link is written as `<https://t.co/…>`, and nothing else of the post's text is dropped.
I7. A fetched X page that holds no readable post (the browser shell, a wall, `status` other than `available`, an X article, no author, neither text nor image, a value that does not decode) fails the job with the existing empty-body failure, the generic pipeline does not run on it, and no file is written to the drive; the pasted-HTML route is not affected, and for an X URL it still yields the generic extraction of the pasted HTML.
I8. A page whose scripts embed at least one GraphQL results document (the earlier format) is read by the SPEC-ADDON-205 reader and yields the body and title it yielded before this change, an article and a not-found page included.
I9. Every URL written into the body by the X extractor is `http` or `https`.
I10. A job makes at most four requests to X, one after the other, each through `fetch_html` under the worker's host lock and per-host wait.

## Revises

SPEC-ADDON-205 I2. On a crawler page, every photo of the post up to four appears as an image line in the post's order and adjacent, as SPEC-ADDON-223 I4 states; on a page in the earlier format, every `media_url_https` of the post's media entries does, as before.
SPEC-ADDON-205 I4. On a crawler page, a `t.co` link of the text is written as `<https://t.co/…>` unexpanded and only the leading reply mentions and the media link X appends are dropped, as SPEC-ADDON-223 I6 states; on a page in the earlier format, every `t.co` link listed in the URL entities is replaced by its `http(s)` expanded URL, as before.
SPEC-ADDON-205 I5. An X article on a page in the earlier format produces the same body as before this change; on a crawler page it fails the job (SPEC-ADDON-225 I7).
SPEC-ADDON-205 I6. A fetched X page in the earlier format whose post cannot be found produces the same body as before this change; a crawler page or a shell whose post cannot be read fails the job and does not produce a body (SPEC-ADDON-225 I7).
SPEC-ADDON-205 I10. An X clip's title is `<name> (@<screen_name>) on X` from the clipped post's author; a post found without an author in the earlier format produces the same body and title as before this change, and one on a crawler page fails the job.

## Checked, no action

- Resolving `t.co` links (one `HEAD`-style request each, destination in `Location`): measured to
  work for a crawler user agent, but it adds a request per link to a third host and a new
  fetcher function. Left as a question for the owner; the unexpanded link still opens the
  destination.
- Keeping an X article as a stub of its title and cover (both are on the crawler page): the
  clip would look complete and carry no article. Failing offers the paste-HTML recovery, where
  the owner's own logged-in page holds the body. Left as a question for the owner.
- Removing the SPEC-ADDON-205 GraphQL reader: X served that format to the Chrome user agent
  ten days ago and may serve it again, to this host or another. It costs nothing to keep and its
  fixtures and goldens still pin the text renderer.
- Fetching `/photo/1` too, for a uniform URL: the status page's photo id gives the same
  `.jpg` form without a request (`https://pbs.twimg.com/media/<id>.jpg` measured `image/jpeg` for
  two ids).
- Video and GIF posts: the iOS share sheet sends them to Media Import. Through the Web Clip box
  the poster is written as the one image; the shape of a video post's crawler page was not
  measured, and no video-specific reading is promised.
- Quote posts and threads: the focal post's own text and photos only; the quoted post is not
  inlined (as SPEC-ADDON-205). A quote post whose text starts with `@name` loses those tokens
  by I6 because `isQuoteOrReply` does not tell a reply from a quote; the cost is a mention at
  the start of a quote post.
- Other crawler user agents (`facebookexternalhit`, `Slackbot`, `Discordbot`) answer the same
  page. `Twitterbot/1.0` is used because X's own preview is the page it publishes for its own
  crawler.
- A second fetch with the browser user agent as a fallback: the shell is the measured answer for
  every browser string, and a second request that always fails adds a request per clip.
- A pasted, sanitized X page: no script, so no stream; generic as before.
- Rewriting already-saved X clips: not requested.
- Measuring a reply, a thread and a quote on the production host: the production check covers
  the browser string, `Twitterbot/1.0` and one post with two photos; R-5 clips one text-only
  post, one one-photo post, one two-photo post and one reply through the running stack.
