spec: docs/specs/x-bot-fetch.md

## Revisions

I9. (owner, 2026-12-21, from the acceptance tests) A page whose scripts embed a GraphQL results document that carries the post (a post object whose id is the URL's) is read by the SPEC-ADDON-205 reader and yields the body and title it yielded before this change, an article, a post without an author and a not-found page included; the stream is read only when no GraphQL results document carries the post, and then no photo page is requested for a page the earlier reader read. This replaces "a page with both uses the stream" in step 2 and I9.
I6. (owner, 2026-12-21, from the acceptance tests) A photo page whose `selectedMedia` of type `photo` has a `media_url_https` that is not under `https://pbs.twimg.com/media/` fails the checks of step 7, so the job is a failed fetch retried like any fetch failure, and I5 holds: no image outside `https://pbs.twimg.com/media/` is written.
