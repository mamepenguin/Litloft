# Triage: r7

## Trajectory

This run:
- claude-read: Yes, the design is being patched around shutdown. The first fix round added a module-level _closed flag with reset() and shutdown(), a pause() of the index queue in the lifespan, clearing of dependencies._index_manager, and an autouse test fixture to reopen the module. The next round added two more pieces of state on the child (watched_reply_id and watched_reply) with a new branch in both the reader and the shutdown loop. Neither round removed a state or a branch. 'Closed' is now tracked by the module as well as the manager, and the borrowed pause() from the first round has its own side effect (F1). The load-failure exit in the helper and the exit-code logging changes are local fixes and do not add to this pattern.

Earlier runs:
- none

C findings so far: 0

## Verdict

Verdict: PASS

Reasons:
- none

## Read coverage

Scope: full (ordinal 2)

Product files:
- addons/intelligence/app/config.py — full: The changed hunk and the whole MemoryConfig class.
- addons/intelligence/app/helpers/__init__.py — full: Whole file.
- addons/intelligence/app/helpers/blip.py — full: Whole file.
- addons/intelligence/app/helpers/blip_model.py — full: Whole file.
- addons/intelligence/app/helpers/manager.py — full: Whole file.
- addons/intelligence/app/main.py — full: The whole lifespan function that encloses the changed hunks.
- addons/intelligence/app/workers/blip.py — full: Whole file.
- addons/intelligence/search-config.yml.example — full: The changed hunk with its enclosing memory section.

Test files:
- addons/intelligence/tests/blip_fake_backend.py — full: Whole new file, read in the supplied diff.
- addons/intelligence/tests/blip_fake_helper.py — full: Whole new file, read in the supplied diff.
- addons/intelligence/tests/blip_helper_doubles.py — full: Whole new file, read in the supplied diff.
- addons/intelligence/tests/blip_server_driver.py — full: Whole new file, read in the supplied diff.
- addons/intelligence/tests/conftest.py — full: The changed hunk with the whole added fixture.
- addons/intelligence/tests/test_blip_idle_unload.py — full: Whole rewritten file, read in the supplied diff.
- addons/intelligence/tests/test_spec_addon_228_caption.py — full: Whole new file, read in the supplied diff.
- addons/intelligence/tests/test_spec_addon_229_command_and_env.py — full: Whole new file, read in the supplied diff.
- addons/intelligence/tests/test_spec_addon_229_entry_point.py — full: Whole new file, read in the supplied diff.
- addons/intelligence/tests/test_spec_addon_229_failures.py — full: Whole new file, read in the supplied diff.
- addons/intelligence/tests/test_spec_addon_229_import_hygiene.py — full: Whole new file, read in the supplied diff.
- addons/intelligence/tests/test_spec_addon_229_lifecycle.py — full: Whole new file, read in the supplied diff.
- addons/intelligence/tests/test_spec_addon_229_protocol.py — full: Whole new file, read in the supplied diff.
- addons/intelligence/tests/test_spec_addon_229_r5_round2.py — full: Whole new file, read in the supplied diff.
- addons/intelligence/tests/test_spec_addon_229_review_fixes.py — full: Whole new file, read in the supplied diff.
- addons/intelligence/tests/test_spec_addon_229_shutdown.py — full: Whole new file, read in the supplied diff.

## Unspecified behavior, recorded

- claude-read: Shutting the server down now marks the index queue paused, so in-flight OCR, frame scan and .loft work stops making progress instead of finishing during the shutdown.
  - F2 × I4 = 8, claude-read: A restart while one of those jobs runs discards its partial work, which is redone later, and can make the stop take the full grace period.
  - F2 × I3 = 6, claude-verify: Restarting while a page OCR, frame OCR, frame scan or .loft job is mid-file leaves it paused, so the stop can last until the container is killed and the unfinished work is redone after the restart.
- claude-read: A helper that is still starting at shutdown is sent no stop message, so the shutdown waits the full 8 seconds and then kills it, even if it becomes ready or could have stopped at once.
  - F1 × I2 = 2, claude-read: A restart just as the first picture of a batch is being captioned takes about 8 seconds longer.
  - F1 × I2 = 2, claude-verify: A restart that lands in the helper's startup window gets no stop message (manager.py:441-451), so the user only sees a stop that takes up to 8 seconds before the helper is killed.
- claude-read: After the 5 minute back-off expires the consecutive failure count stays at 3 or more, so one further failed start begins another back-off.
  - F1 × I3 = 3, claude-read: Only a persistent start failure triggers it, and pictures indexed during the back-off get no caption.
  - F1 × I2 = 2, claude-verify: Only when the model keeps failing to load, one more failure after the 5 minutes starts another pause (manager.py:674-678, reset only at 760), so captions that were already failing are skipped for another 5 minutes.
- claude-read: The server log no longer shows the BLIP model loading lines from the backend; it shows the manager's 'helper ready' and 'helper stopped' lines instead.
  - F8 × I1 = 8, claude-read: Every helper start triggers it, and the operator sees different wording with the same information apart from the model id.
  - F5 × I1 = 5, claude-verify: Every helper start drops the backend's INFO lines (blip_model.py:30 and 36) because the helper configures no logging, and the log shows the manager's ready and stopped lines instead.

## Findings

A: 0
B: 1
C: 0

### claude-read:F1 — bucket B, MEDIUM, open

Claim: The lifespan now pauses the whole index queue at shutdown and never resumes it, so a page OCR, frame OCR, frame scan or .loft worker thread that is running then waits in its pause loop forever.
Impact: A server restart during OCR or scanning can no longer finish that work inside the stop grace, and the leftover executor thread can keep the process from exiting until it is killed (in the container, or on Ctrl-C in a bare run).
Evidence: addons/intelligence/app/main.py:446-447 calls _index_manager.pause(). IndexManager.stop (indexer.py:422-428) only cancels asyncio tasks and never calls resume(), and cancelling does not stop a to_thread call. The loops with no exit other than unpausing are workers/page_ocr.py:154-155, workers/frame_ocr.py:268-269 and 390-393, workers/frame_scan.py:97-100, and workers/loft_media.py:387-388 and 737-738. All receive is_paused=self.is_paused (indexer.py:2161, 2200, 2254, 2348). Before this fix, shutdown did not pause and these threads ran on to completion.
Repro: not_reproduced (by reading). Steps: start page OCR on a scanned PDF with several pages, stop the server cleanly while a page is being read, then watch the process: the thread reaches the next is_paused() check and sleeps in a loop. A test would run the lifespan with a thread polling index_manager.is_paused and assert that the thread ends after shutdown.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Stop only the CLIP workers from taking new tasks (cancel them, or use a separate stop flag that the CLIP loop checks) instead of using the user-facing pause, whose thread loops wait for a resume.

</details>

## Not verified

- claude-read: No tests or commands were run; only Read, Glob and Grep were available.
- claude-read: F1 was not reproduced, and how CPython's default-executor join and uvicorn's signal re-raise behave at exit in the deployed container (PID 1) was not checked; the uvicorn source was not found in the tree.
- claude-read: The container stop grace of the real deployment.
- claude-read: Whether 'import transformers' in prepare() pulls in the BLIP modules or leaves that to the attribute access in load(), after the loading line (lazy loading in real transformers).
- claude-read: The real torch and transformers behaviour and the R-5 measurements (I1 and the second half of I2), including the R-5 record under docs/process/reviews/.
- claude-verify: Nothing was executed: the parked threads and the effect on process exit were not reproduced.
- claude-verify: The pre-change main.py and the diff against origin/develop were not read; that the pause is new rests on the R-5 logs.
- claude-verify: The working tree and the submodule pointer were not checked against commit 8ae203aa626e055439f5031c5a35a0d2226ea9f0.
- claude-verify: The uvicorn version and its signal handling after lifespan shutdown were not checked.
- claude-verify: The tests and the helper's acceptance suite were not reviewed.

TOTAL: 1 findings
