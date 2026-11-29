# Decisions

decision:
ran_in_app: yes
at: 0383c65baa0fb542cd42f9fe9ba7d909f00d5bb4
by: owner
evidence: |
  The owner used the fix in Safari and judged it working ("見たところ正しく動いているので
  もうR-5は十分だと思います", 2026-11-30); the agent's R-5 run was stopped at their request.
  Before that, real Safari driven through WebDriver (safaridriver) against a stack of this
  branch on :3992: a YouTube .loft playing on its page, `i` to the box, `i` back. The
  player's postMessage infoDelivery showed no state change after the restore, where develop
  showed playerState 3 (buffering) for about 0.6 s on every restore.
pending: none

author_resolutions:
- r1 unspecified 1 (a same-file t link under 0.5 s from the playhead does not seek) accept: the difference is under half a second and playback continues from that point.
