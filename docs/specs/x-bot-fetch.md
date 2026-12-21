# Web Clip of an X post: fetch the page X serves to link-preview crawlers, with every photo

SPEC-ID: SPEC-ADDON-223
SPEC-ID: SPEC-ADDON-224
SPEC-ID: SPEC-ADDON-225

Approval: sha256:0c777c5783bd979b82dd9d0a29a84919e7cbabed14fb2087b8ba93aff1f94ded Yuichi Senga 2026-12-21

## Summary

Clipping an X post through Web Clip currently saves X's "We've detected that JavaScript is
disabled in this browser" notice, not the post. Since SPEC-ADDON-205 was measured (2026-12-11),
X answers a browser user agent (the addon's default Chrome string, Safari, curl) with the same
15 KB shell and no post data, from the development machine and from the production host alike.
The X extractor never sees a post, returns `None`, and the generic pipeline writes the shell's
text.

X still answers link-preview crawlers (`Twitterbot/1.0` and the like) with a server-rendered
page that carries the post. This change fetches X status URLs as `Twitterbot/1.0`, reads the
post's text, author and first photo from that page, and fetches `/photo/2` to `/photo/4` of the
same post for the other photos (the crawler page carries only the first). When a fetched X page
holds no readable post, the clip fails instead of saving X's own page. The reader for the earlier
GraphQL-in-scripts format (SPEC-ADDON-205) stays, so a page in that format is read as before. It is
for the owner, who clips X posts from the iOS share sheet and the Web Clip box.

Measured on 2026-12-21 (the files are in the session scratchpad `xmeasure/`; fixtures are
pruned from these pages):

- Browser user agents get 200 / 15,120 bytes, `JavaScript is disabled`, no `og:*`, no post. The
  production host (`ssh MacMini`) gets the same for the browser string and the stream page for
  `Twitterbot/1.0`.
- `Twitterbot/1.0`, `facebookexternalhit`, `Slackbot`, `Discordbot`, `TelegramBot`, `LinkedInBot`
  and `WhatsApp` get 57 to 61 KB. `Googlebot` gets 403. A browser string that merely contains
  `Twitterbot` gets the shell.
- The status page of `x.com/<user>/status/<id>` and of the same URL on `twitter.com`,
  `mobile.twitter.com` (redirected to `mobile.x.com`), `x.com/i/web/status/<id>`,
  `x.com/i/status/<id>`, and with a query string (`?s=20&t=…`) all answer the stream page (200).
  `x.com/mtmtharb/status/1` (no such post) answers 404 with no stream.
- The page's script `(self.$R=self.$R||{})["tsr"]=[]; $_TSR.router=…` holds a JavaScript object
  literal (unquoted keys, `!0`/`!1`, `void 0`, `$R[n]=` references; string values are
  JSON-escaped) with, for the post in the URL: `focalTweetId`, `metadata.authorName`,
  `metadata.screenName`, `metadata.text`, `metadata.headMetadata.description`,
  `metadata.headMetadata.image.url`, `isQuoteOrReply`, `hasArticle`, `status`.
  - `text` is the whole text: the post `x.com/mtmtharb/status/2111436901140004968` (195
    characters, which SPEC-ADDON-205's fixture carries as a `note_tweet`, X's long-post form)
    is complete. `t.co` links are unexpanded and a reply keeps its leading `@name`. The field
    carries raw characters: two posts whose text contains `&` (`x.com/statusisdown/status/2133393988560269414`,
    `x.com/ATT/status/2110017738999513205`) carry `&`, not `&amp;`.
  - `description` equals `text` except that X drops the `t.co` link it appends for attached
    media (4 of 7 posts measured). For a post that is only a link card it is the card's title.
  - `image.url` is one image, `https://pbs.twimg.com/media/<id>?format=webp&name=large`, also
    for a post with two photos. For a post without photos (the reply, the article and the two
    AT&T posts measured) it is the author's avatar, `https://pbs.twimg.com/profile_images/…`.
    Unmeasured: a post whose only media is sensitive, a quote post, a photo-only post.
- `<screen_name URL>/photo/N` (`x.com/<screenName>/status/<id>/photo/N`) carries
  `canonicalPath:"/<screenName>/status/<id>"`, `selectedIndex:N-1` and either
  `selectedMedia:{media_url_https:"https://pbs.twimg.com/media/<id>.jpg",type:"photo",…}` or
  `selectedMedia:null`. On the 2-photo post `/photo/1` and `/photo/2` carry one each and
  `/photo/3` carries `null`; on the 1-photo post `/photo/1` carries one and `/photo/2` and
  `/photo/9` carry `null` (all 200). `x.com/i/status/<id>/photo/N` answers 404, so the photo
  pages need the screen name. `https://pbs.twimg.com/media/<id>.jpg` is served as `image/jpeg`.
- Not usable: `cdn.syndication.twimg.com/tweet-result` (403), `publish.twitter.com/oembed` (301),
  `jf.x.com/images/media-preview/<id>` (a 1200x600 composite, not the photos). A `t.co` link
  answers a crawler with a 301 and its destination in `Location`.
- An X article (`hasArticle:!0`, `articleDocument:null`) has only its title as `description`; its
  body is in neither the crawler page nor the browser shell.
- A video or GIF post, a quote post and a thread were not measured.

## Required items

### 1. Normal flow

SPEC-ADDON-223 (fetch, text, title):

1. A clip job for a URL the X extractor matches (hosts `x.com` and `twitter.com` and their
   subdomains; paths `/<user>/status/<id>`, `/i/status/<id>`, `/i/web/status/<id>`, each
   optionally with `/photo/<n>` or `/video/<n>`, as SPEC-ADDON-205 step 2) fetches the same URL
   with the `/photo|/video` suffix removed, query string kept, with the user agent
   `Twitterbot/1.0`. The fetch is the existing `fetch_html` (scheme and host checks, DNS and
   redirect re-validation, size cap, content-type check), under the host lock and per-host wait
   the worker applies to the job's URL host. No other URL's request changes, including an X URL
   that is not a status URL (a profile, an article path), which keeps the default user agent.
2. The extractor finds the script that holds `$_TSR.router=` and reads the focal post: the
   innermost object literal that holds `focalTweetId:"<id>"` (`<id>` of the URL) and a
   `metadata` object, called the entry; with two such entries, the first in document order. Fields
   outside the entry (another route's, the author's bio) are never used. Each field it needs (`focalTweetId`, `authorName`, `screenName`, `text`,
   `status`, `hasArticle`) must be an inline literal of the entry, a string decoded as a JSON
   string and a flag as `!0`/`!1`; a missing field, a value that does not decode, or a `$R[n]`
   reference where a literal belongs makes the page unreadable (step 9). `description`,
   `isQuoteOrReply` and `image.url` are optional: absent, they count as absent, false and no
   image. When a page carries both the stream and a GraphQL results document, the stream is
   used. On a fetched X status page an exception of the extractor, whatever its cause (a parse
   error, the body ceiling), is step 9 and never the generic pipeline.
3. Title: `<authorName> (@<screenName>) on X`, as SPEC-ADDON-205 step 7.
4. Text, in this order:
   a. Start from `metadata.text`, used as given: the field carries raw characters, so the
      `&amp;`/`&lt;`/`&gt;` decoding step of SPEC-ADDON-205's renderer is not applied to it (it
      stays for the earlier format).
   b. If, ignoring trailing whitespace, it ends with a `t.co` link and `headMetadata.description`
      (trailing whitespace ignored) equals the text with that link and the whitespace before it
      removed, use the description (X's own cut of the link it appends for attached media).
      Otherwise keep the text whole: a `t.co` link that `description` keeps is part of the post.
   c. If `isQuoteOrReply` is true and the text starts with one or more `@name` tokens, separated
      and followed by whitespace of any kind (spaces, tabs, line breaks), and something else
      follows, drop those tokens and the whitespace (X shows them as "Replying to";
      SPEC-ADDON-205 made the same choice).
   c2. If photo 1 exists (step 5) and what is left is only whitespace or one `t.co` link, the
      text is empty (a photo-only post: the link is the media link).
   d. `t.co` links are written as autolinks `<https://t.co/…>`, unexpanded: the crawler page
      carries no entities to expand them with.
   e. The result is rendered with the same neutralisation as SPEC-ADDON-205 step 5 (backslash
      escapes of every construct the preview would interpret, leading spaces as no-break
      spaces, every single line break a hard break).
5. Photo 1 is the page's `headMetadata.image.url` only when it is under
   `https://pbs.twimg.com/media/`; it is written as `![](https://pbs.twimg.com/media/<id>.jpg)`,
   `<id>` being the path segment after `/media/` up to its first `.` or `?`. Any other image URL
   (an avatar, a video's or card's thumbnail) is never written. Image lines follow the text
   after one blank line, adjacent, no blank line between them (SPEC-ADDON-205 step 6). A post
   without text keeps only the image lines.
6. The article is returned as vouched for (SPEC-ADDON-205 step 8).

SPEC-ADDON-224 (the other photos):

7. When photo 1 exists, the extractor names the next URL to fetch from the pages fetched so far,
   and the worker fetches it: `https://x.com/<screenName>/status/<id>/photo/2`, then `/photo/3`,
   then `/photo/4`, each with `Twitterbot/1.0`, the same host lock, per-host wait, `fetch_html`
   and failure handling as step 1. A photo page counts only when it has the stream and, as inline literals under the rule of
   step 2, `canonicalPath` equal to `/<screenName>/status/<id>`, `selectedIndex` equal to `N-1`
   and `selectedMedia` (an object or `null`). A `selectedMedia` of type `photo` whose
   `media_url_https` is `http(s)` and not already written adds that URL as the next image line;
   one whose URL is not `http(s)` makes the page fail the checks. `selectedMedia:null`, a media of
   another type, a URL already written, or the page after `/photo/4` ends the walk. A post
   therefore costs at most four `fetch_html` calls per attempt.
8. The status page is read before any photo page is requested: a page that holds no readable
   post fails the job (step 9) with no photo request. The body is then built once, after the
   walk, from the status page and the photo pages in order; the extractor stays a function of
   the documents it is given.

SPEC-ADDON-225 (a page that holds no post):

9. When the fetched X status page holds no readable post, the extractor says so, the dispatcher
   returns an empty article without running the generic pipeline, and the worker fails the job
   permanently with its existing empty-body failure. The worker's call marks the page as
   fetched; the pasted-HTML route's call does not, and for an X URL it reaches the generic
   pipeline as today.

### 2. Failure cases

- Browser shell, login wall, an error page that answers 200, `status` other than `available`,
  neither the stream nor any GraphQL results document, a focal id that is not the URL's, no
  author, a field that is missing or does not decode, or neither text nor image: step 9.
- `hasArticle:!0` on a stream page (an X article): step 9. The crawler page has only the title.
- A page in the earlier GraphQL format (its scripts embed at least one GraphQL results document
  and no stream): read by the SPEC-ADDON-205 code, unchanged, including its `article` → generic
  path and its not-found → generic path.
- The status page answers non-200 (a deleted post answers 404): a failed fetch, handled as for
  any site (`_retry_or_fail`, up to its three attempts).
- A photo page that fails to fetch, answers non-200, answers 200 without the stream, or fails
  the checks of step 7: a failed fetch of the clip, handled as above. The clip is not published
  with fewer photos than the post has. Only `selectedMedia:null` and the other stops of step 7
  end the walk.
- A request is blocked by the URL checks (`BlockedURL`): the job fails permanently as today.
- The body passes `CLIP_MAX_BODY_BYTES`: on a fetched X status page, step 9.

### 3. States

None new. A clip job keeps queued → fetching → ready / failed, and its retry count. The fetching
state spans up to four requests. A retry runs the whole job again, the walk included. What
changes is which jobs end in `failed` (an unreadable X page) and which body a `ready` job holds.

### 4. Data read and written

- Reads: up to four fetched pages. No table, column or cache change.
- Writes: the clip's `.md` through the existing publish path; its frontmatter is unchanged (`url`
  stays the URL the job was given). A failed job publishes no body: the placeholder note
  created when the clip was requested stays as for any failed clip, and the existing
  `knowledge.clip.failed` event is emitted.
- Images stay remote references to `pbs.twimg.com`, as SPEC-ADDON-205.

### 5. External services

- `x.com` / `twitter.com`: one status page and up to three photo pages per attempt, as
  `Twitterbot/1.0`. Slow or down: the existing timeout and retry. Wrong (a shell, a wall, a
  changed format): step 9 for the status page, a failed fetch for a photo page, with nothing
  published. X changed what it serves browsers within ten days of the last measurement, and may
  change what it serves crawlers; the clip then fails visibly instead of saving the wall.
- The user agent names a crawler the owner does not run. It is the only measured way to get the
  post without a login, and is what Slack and Discord send for the same URL. The owner decides
  whether to accept it (question in the approval message).
- `pbs.twimg.com` images are loaded by the viewer's browser, as before.

### 6. Authorization

None new. Web Clip's drive and caller checks apply; the URL checks of `fetch_html` apply to
every page.

### 7. Effect on existing features

- Every other host, and an X URL that is not a status URL: unchanged request and extraction,
  user agent included. `CLIP_DEFAULT_USER_AGENT` is not changed.
- Page following (SPEC-ADDON-216/217) skips a URL a site extractor matches and stays so; the
  photo walk is separate from it, and the follow-up pages it fetches are not "page k" pages.
- The paste-HTML route (`create_clip_from_html`, which calls `extract_article(safe_html, url)`
  with the clip's URL) holds sanitized HTML with no script: the X extractor finds no stream and
  no results, and today's behavior (generic) is unchanged there. Step 9 applies to fetched pages
  only, so the recovery a failure offers keeps working for X URLs.
- Clips already saved from X are not rewritten; a user can re-clip.
- iOS share routing (SPEC-IOS-005/006, SPEC-ADDON-201) is unchanged: a video post still goes to
  Media Import, the rest to Web Clip. A video post clipped through the Web Clip box gets its
  text and no image.
- Clip covers read the first image within 4096 bytes of the file: a post with photos gets a
  cover when its frontmatter and text leave the first image line inside those bytes (a long
  post may not, as in SPEC-ADDON-205); a text-only post gets none, as before.
- `docs/addons/knowledge.md` line "An X article is clipped like any other page" becomes false,
  and the `KNOWLEDGE_USER_AGENT` entries of `docs/addons/knowledge.md` and
  `docs/reference/env-variables.md` no longer apply to X status URLs (Touch points).

### 8. Error behavior

- The extractor logs at warning, with the URL and the reason, when a fetched page of an X status
  URL holds no readable post; the job's error string is the existing `extract: empty article
  body`. A failed photo page logs at warning with its URL.
- The owner sees a failed clip, as for any page that cannot be read, with the paste-HTML recovery
  the Clips page offers. The paste of an X page runs the generic pipeline; its result on an X
  page is not promised.

### 9. User-visible behavior

In the clipped note of an X post: the post's text as X shows it, with its line breaks and `t.co`
links as `t.co` links; no notice, login text, timestamp, counts or script; every photo of the post
(up to four) after the text, in the post's order, side by side; the title and filename as before;
no avatar. An X article, a deleted post, or a page X refuses fails; the user guide says an X
article cannot be clipped from its URL.

### 10. Non-functional

- At most 4 `fetch_html` calls to X per attempt (a call may follow redirect hops, as every
  fetch), one at a time, each after the per-host wait (2 s), so a four-call attempt spends at
  least 6 s waiting. Retries repeat the attempt (at most 3
  attempts, as every fetch failure).
- Privacy: X receives the status URL and the photo URLs of the post the owner chose, and the
  string `Twitterbot/1.0`. Nothing about the drive, the viewer or Litloft is sent.
- The existing body ceiling applies. Fixtures are pruned to the scripts and `<title>` the
  extractor reads, and are real pages measured on 2026-12-21; they pin what was measured, not
  what X serves later.
- Verification on live X is the `r5-runner`'s through the running stack (outbound requests to
  `x.com` are allowed): a text-only post, a one-photo post, a two-photo post, a photo-only post, a reply, a long post
  and one whose text contains `&`, plus a failing X article. After deployment the owner clips one
  post on production.

## Touch points

- `addons/knowledge/app/services/extractors/sites/x.py` (the crawler-page reader, the photo-page
  reader, the user agent, fetch URL and next-URL declarations, the "no readable post" outcome;
  the GraphQL reader and the text renderer stay)
- `addons/knowledge/app/services/extractors/base.py` (`SiteExtractor` contract: optional user
  agent, fetch URL, next URL from the pages fetched, outcome "recognised, no body")
- `addons/knowledge/app/services/extractors/__init__.py` (`REGISTRY`, read)
- `addons/knowledge/app/services/extractor.py` (`extract_article`: the pages argument; the
  "no readable post" outcome ends the dispatch for a fetched page and not for a pasted one)
- `addons/knowledge/app/routers/clips.py` (`create_clip_from_html`, read: its call of
  `extract_article` keeps today's result for an X URL)
- `addons/knowledge/app/services/worker.py` (`_process`: the fetch user agent and URL, the walk
  under the host lock, the failure path)
- `addons/knowledge/app/services/fetcher.py` (`fetch_html` `user_agent`, read; not changed)
- `addons/knowledge/app/config.py` (read; `CLIP_DEFAULT_USER_AGENT` not changed)
- `addons/knowledge/tests/test_x_extractor.py`, `addons/knowledge/tests/test_worker.py`
- `addons/knowledge/tests/fixtures/` (new crawler-page and photo-page fixtures with goldens; the
  existing `x_*` fixtures stay)
- `docs/addons/knowledge.md` (Web Clip: X posts, X articles; the `KNOWLEDGE_USER_AGENT` entry)
- `docs/reference/env-variables.md` (`KNOWLEDGE_USER_AGENT` does not apply to X status URLs)
- `docs/user-guide/ios-app.md` and `docs/user-guide/notes.md` (an X article cannot be clipped
  from its URL)
- The core gitlink `addons/knowledge`

## Invariants

I1. A fetch of an X status page and of each of its photo pages is sent with the user agent `Twitterbot/1.0`.
I2. A clip of an X post whose crawler page carries the post writes the title `<authorName> (@<screenName>) on X` and a body of the post's text and photos, and the body contains no text of X's own page (the JavaScript notice, login or sign-up prompts, "Relevant people", terms).
I3. The text and the photos written are those of the post whose id is in the URL: the router entry whose `focalTweetId` equals that id, never another entry the page carries.
I4. The images written are, in order, the `.jpg` of the status page's `pbs.twimg.com/media/` photo, then the `selectedMedia` of `/photo/2`, `/photo/3` and `/photo/4` for as long as each page counts under step 7; they are never more than four, never the same URL twice, and they are adjacent image lines; a post whose text is empty keeps only them.
I5. No image other than a `pbs.twimg.com/media/` photo is written (an avatar, a card or video thumbnail never is), and a status page whose image is not such a photo causes no photo-page request.
I6. A photo page that fails to fetch, answers non-200, answers without the stream, or fails the checks of step 7 makes the job a failed fetch, which is retried like any fetch failure, and is never read as the end of the photos.
I7. In the text, a leading run of `@name` tokens is dropped only when `isQuoteOrReply` is true and something follows it, a trailing `t.co` link is dropped only when `headMetadata.description` equals the text without it, every other `t.co` link is written as `<https://t.co/…>`, a photo-only post's text is empty, and nothing else of the post's text is dropped or decoded (a literal `&amp;` of the post stays `&amp;`).
I8. A fetched X status page that holds no readable post (the browser shell, a wall, `status` other than `available`, an X article, no author, neither text nor image, a missing or undecodable field) fails the job with the existing empty-body failure, the generic pipeline does not run on it, no body is published, an exception of the extractor on such a page ends the same way, and the failed clip's placeholder and `knowledge.clip.failed` event are those of any failed clip; the pasted-HTML route is not affected, and for an X URL it still yields the generic extraction of the pasted HTML.
I9. A page whose scripts embed at least one GraphQL results document and no stream (the earlier format) is read by the SPEC-ADDON-205 reader and yields the body and title it yielded before this change, an article and a not-found page included; a page with both uses the stream.
I10. Every URL written into the body by the X extractor is `http` or `https`.
I11. A job makes at most four `fetch_html` calls to X per attempt, one after the other, under the worker's host lock and per-host wait, and a page that holds no readable post causes no call after the first.
I12. A clip of a URL the X extractor does not match, an X URL that is not a status URL included, has the same requests (user agent included), body and frontmatter as before this change.
I13. The clip's frontmatter `url` is the URL the job was given, and the status page is fetched at that URL with any `/photo/<n>` or `/video/<n>` suffix removed.
I14. A failed fetch of the status page or of a photo page is retried as any fetch failure, and a fetched status page that holds no readable post is not retried.

## Revises

SPEC-ADDON-205 I2. On a crawler page, the images of the post are those of SPEC-ADDON-223/224 I4 and I5, adjacent and in the post's order; on a page in the earlier format, every `media_url_https` of the post's media entries that is `http(s)` appears as an image line in the post's order, adjacent, as before.
SPEC-ADDON-205 I4. On a crawler page, a `t.co` link of the text is written as `<https://t.co/…>` unexpanded and only the leading reply mentions and the media link X appends are dropped, as I7 here states; on a page in the earlier format, every `t.co` link listed in the URL entities is replaced by its `http(s)` expanded URL, as before.
SPEC-ADDON-205 I5. An X article on a page in the earlier format produces the same body as before this change; on a crawler page it fails the job (I8 here).
SPEC-ADDON-205 I6. A fetched X page in the earlier format whose post cannot be found produces the same body as before this change; a fetched page with neither the stream nor results, and a crawler page whose post cannot be read, fail the job and produce no body (I8 here).
SPEC-ADDON-205 I10. An X clip's title is `<name> (@<screen_name>) on X` from the clipped post's author; a post found without an author in the earlier format produces the same body and title as before this change, and one on a crawler page fails the job.
SPEC-ADDON-216 I2. Every URL the worker hands to `fetch_html` after page 1 of a clip that no registry site extractor matches is, for some *k*, a page *k* under step 4; the photo pages of an X post are handed over by the X extractor and are not page *k*.
SPEC-ADDON-216 I3. For a clip that no registry site extractor matches, the worker hands `fetch_html` pages in increasing *k* without gaps, no two the same under step 4, at most 10 including page 1, and none later than `CLIP_FOLLOW_DEADLINE_SEC` after page 1's `fetch_html` call began; the photo walk of an X post has no deadline of its own and is bounded by its four requests.

## Checked, no action

- Owner decisions the approval message asks: the `Twitterbot/1.0` user agent (I1), `t.co` links
  left unexpanded (I7) and an X article failing (I8). They are settled in the invariants as the
  recommended choice, and change here if the owner chooses otherwise.
- Resolving `t.co` links (one request per link to a third host, destination in `Location`;
  measured to work for a crawler user agent): needs a new fetcher function and a request per
  link. The unexpanded link still opens the destination.
- Keeping an X article as a stub of its title and cover: the clip would look complete and carry no
  article. Failing offers the paste-HTML recovery, where the owner's own logged-in page holds the
  body. How well the generic pipeline reads a pasted X page is not measured and not promised.
- X URLs that are not status URLs (a profile, `x.com/i/article/<id>`): they keep the default user
  agent and today's result, which for a profile is the shell. The request is about posts.
- Removing the SPEC-ADDON-205 GraphQL reader: X served that format to the Chrome user agent ten
  days ago and may serve it again, to this host or another. It costs nothing to keep and its
  fixtures still pin the text renderer.
- Fetching `/photo/1` too, for a uniform URL: the status page's photo id gives the same `.jpg`
  form without a request. A photo that X stores as PNG or GIF was not measured; R-5 does not
  promise one either.
- Video and GIF posts: the iOS share sheet sends them to Media Import; through the Web Clip box
  they give text and no image, and their crawler page shape was not measured. Quote posts and
  threads: the focal post's own text and photos only. A quote post whose text starts with
  `@name` loses those tokens, because `isQuoteOrReply` does not tell a reply from a quote.
- Other crawler user agents answer the same page; `Twitterbot/1.0` is used because the page is
  the one X publishes for its own crawler.
- A second fetch with a browser user agent as a fallback: the shell is the measured answer for
  every browser string, and a second request that always fails adds a request per clip.
- A deadline for the walk: four requests, each bounded by the fetcher's timeout and the 2 s
  wait, are bounded already; `CLIP_FOLLOW_DEADLINE_SEC` belongs to generic page following.
- Retries repeat the walk: up to 3 attempts of 4 requests for a persistent photo-page failure,
  the cost of failing visibly rather than saving fewer photos.
- SPEC-ADDON-216 I1 compares a clip with the same clip before that change; it is not revised.
  SPEC-ADDON-216 I4's lock and 2 s spacing are met by I11 here and not revised. SPEC-ADDON-216
  I6 and I9 concern page following and the pasted route and are not contradicted (I8 here keeps
  the pasted route as it is).
- The host lock's key: the worker keys it on the job URL's host (`twitter.com` for a `twitter.com`
  job) while photo pages are on `x.com`, so a `twitter.com` job and an `x.com` job could overlap
  their requests to X. One owner clips one post at a time in normal use; no second key is added.
- A job URL that is not an X status URL but lands on one (a `t.co` or other short link): fetched
  with the default user agent as before and out of scope; the share sheet and the Web Clip box
  hand over the `x.com` URL.
- Photo 1 is taken from the status page without its own `/photo/1` check (one request saved per
  clip). Unmeasured cases (a quote post's image, a sensitive photo, a photo-only post) could give
  a wrong or missing first photo without a signal; R-5 covers a photo-only post, and a failure
  seen there reopens this.
- A link X shows as a card and also drops from `description`: dropped only when the text ends
  with it and `description` equals the text without it (I7); a card link `description` keeps
  stays, as measured on `2111437355303551260`.
- Rewriting already-saved X clips: not requested.
