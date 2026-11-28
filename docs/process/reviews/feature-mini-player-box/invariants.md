spec: docs/specs/mini-player-box.md

## Revisions
I8. (human 2026-11-28, acceptance) Close removes the box and the player, after the teardown's sends no progress or played-range send for that file follows, and `navigator.mediaSession.metadata` is null. After a video, `.loft` or audio file is opened from the box, the media session's metadata and play / pause / seek handlers are the new file's. While Attached, a same-file link with a new `t` seeks the player to it, for native video and YouTube `.loft` alike; for native video this is new (today only the `.loft` reseeks), chosen by the owner so that a `t` link seeks the same way on attach and while attached.
