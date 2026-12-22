# Triage: r8

## Trajectory

This run:
- claude-read: Mixed. This round removed two things the first fix round had added: the lifespan's borrowed pause() and the clearing of dependencies._index_manager, which also removes the parked-thread side effect reported in r7. It added one branch (the is_closed() check in the CLIP worker) and one accessor (is_closed()), so the module's _closed flag is now read by the indexer as well. This is the third round in a row to add something around the same shutdown window, but the new branch replaces the pause with a narrower gate on the only consumer of captions and reuses an existing state rather than adding a new one, so the added complexity is smaller than before.

Earlier runs:
- r7 / claude-read: Yes, the design is being patched around shutdown. The first fix round added a module-level _closed flag with reset() and shutdown(), a pause() of the index queue in the lifespan, clearing of dependencies._index_manager, and an autouse test fixture to reopen the module. The next round added two more pieces of state on the child (watched_reply_id and watched_reply) with a new branch in both the reader and the shutdown loop. Neither round removed a state or a branch. 'Closed' is now tracked by the module as well as the manager, and the borrowed pause() from the first round has its own side effect (F1). The load-failure exit in the helper and the exit-code logging changes are local fixes and do not add to this pattern.

C findings so far: 0

## Verdict

Verdict: PASS

Reasons:
- none

## Read coverage

Scope: fixes since 8ae203aa626e055439f5031c5a35a0d2226ea9f0 (ordinal 3)

Product files:
- addons/intelligence/app/indexer.py — full: Read the whole file in consecutive ranges from line 1 to the end.
- addons/intelligence/app/main.py — full: Whole file.
- addons/intelligence/app/workers/blip.py — full: Whole file.

Test files:
- addons/intelligence/tests/test_spec_addon_229_review_fixes.py — full: Whole file.

## Unspecified behavior, recorded

- claude-read: Once shutdown closes the BLIP module, CLIP workers take no new CLIP task, including when models.blip is empty, so queued files are left for the next start.
  - F3 × I1 = 3, claude-read: A restart with CLIP work still queued triggers it, and the files are queued again from their index flags after the restart with no visible difference.
  - F3 × I1 = 3, claude-verify: Any server restart while CLIP tasks are queued makes the CLIP workers stop taking tasks for the few seconds of shutdown (indexer.py:2435), and the user sees at most a delay until the next start picks the files up.
- claude-read: A helper that is still starting at shutdown is sent no stop message, so shutdown waits the full 8 seconds and then kills it.
  - F1 × I2 = 2, claude-read: A restart just as the first picture of a batch is being captioned makes the stop take up to 8 seconds longer.
  - F1 × I2 = 2, claude-verify: A restart that lands while a helper is still starting sends no stop (manager.py:421-453), so shutdown takes up to 8 extra seconds before the group is killed.
- claude-read: After the 5 minute back-off expires the consecutive failure count stays at 3 or more, so one further failed start begins another back-off.
  - F1 × I3 = 3, claude-read: Only a persistent start failure triggers it, and pictures indexed during the back-off get no caption.
  - F0 × I3 = 0, claude-verify: It needs three consecutive failed starts, a persistent fault rather than ordinary use, after which each further failure re-arms the 5 minute back-off (manager.py:674-678) and pictures captioned in that window get no caption.
- claude-read: The server log no longer shows the backend's BLIP model loading lines and shows the manager's helper ready and stopped lines instead.
  - F8 × I1 = 8, claude-read: Every helper start triggers it, and the operator sees different wording without the model id.
  - F5 × I1 = 5, claude-verify: Every helper start during picture indexing logs the manager's ready and stopped lines, while the backend's info lines are not shown because the helper configures no logging.

## Findings

A: 0
B: 0
C: 0


## Not verified

- claude-read: No tests or commands were run; only Read, Glob and Grep were available.
- claude-read: The mutation results stated under test_coverage were reasoned from the code, not executed.
- claude-read: The timing window between scheduling the shutdown thread and the _closed flag being set was not reproduced.
- claude-read: The body of the `served` lifespan fixture in tests/onnx_encoder_doubles.py was not read.
- claude-read: Product files outside this review's list (manager.py, the helper entry point and backend) were not re-read; their earlier full reads are relied on.
- claude-read: The real torch and transformers behaviour, the R-5 record and the container stop grace of the deployment were not checked.
- claude-verify: No tests were executed; this review is static reading only.
- claude-verify: The R-5 items (I1, the caption equality part of I2, the I8 timings, the memory pass line) were not measured.
- claude-verify: Nothing was compared against origin/develop, so parity with the previous in-process caption code is unchecked.
- claude-verify: That the submodule checkout matches the pointer recorded in commit 444faf9bb was not confirmed.
- claude-verify: The assertions inside the new test files were not read.
- claude-verify: The documentation paragraphs at docs/addons/intelligence.md lines 131 and 855 were not read in full.

TOTAL: 0 findings
