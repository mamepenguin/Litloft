# Triage: r6

## Trajectory

This run:
- none

Earlier runs:
- none

C findings so far: 0

## Verdict

Verdict: FAIL

Reasons:
- open finding claude-read:R1 is bucket A or BLOCKER

## Read coverage

Scope: full (ordinal 1)

Product files:
- addons/intelligence/app/config.py — full: The changed hunk and the whole MemoryConfig class.
- addons/intelligence/app/helpers/__init__.py — full: Whole file.
- addons/intelligence/app/helpers/blip.py — full: Whole file.
- addons/intelligence/app/helpers/blip_model.py — full: Whole file.
- addons/intelligence/app/helpers/manager.py — full: Whole file.
- addons/intelligence/app/main.py — full: The whole lifespan function that encloses the changed hunk.
- addons/intelligence/app/workers/blip.py — full: Whole file.
- addons/intelligence/search-config.yml.example — full: The changed hunk with its enclosing memory section lines.

Test files:
- addons/intelligence/tests/blip_fake_backend.py — full: Whole new file, read in the supplied diff.
- addons/intelligence/tests/blip_fake_helper.py — full: Whole new file, read in the supplied diff.
- addons/intelligence/tests/blip_helper_doubles.py — full: Whole new file, read in the supplied diff.
- addons/intelligence/tests/blip_server_driver.py — full: Whole new file, read in the supplied diff.
- addons/intelligence/tests/test_blip_idle_unload.py — full: Whole rewritten file, read in the supplied diff.
- addons/intelligence/tests/test_spec_addon_228_caption.py — full: Whole new file, read in the supplied diff.
- addons/intelligence/tests/test_spec_addon_229_command_and_env.py — full: Whole new file, read in the supplied diff.
- addons/intelligence/tests/test_spec_addon_229_entry_point.py — full: Whole new file, read in the supplied diff.
- addons/intelligence/tests/test_spec_addon_229_failures.py — full: Whole new file, read in the supplied diff.
- addons/intelligence/tests/test_spec_addon_229_import_hygiene.py — full: Whole new file, read in the supplied diff.
- addons/intelligence/tests/test_spec_addon_229_lifecycle.py — full: Whole new file, read in the supplied diff.
- addons/intelligence/tests/test_spec_addon_229_protocol.py — full: Whole new file, read in the supplied diff.
- addons/intelligence/tests/test_spec_addon_229_shutdown.py — full: Whole new file, read in the supplied diff.

## Needs a human

### unspecified_behavior

Note: The 'Loading BLIP model' and 'BLIP model loaded successfully' lines no longer appear in the server log, because the helper configures no logging and drops INFO records, and no helper-start line replaces them.
- claude-read: The 'Loading BLIP model' and 'BLIP model loaded successfully' lines no longer appear in the server log, because the helper configures no logging and drops INFO records, and no helper-start line replaces them.
  - F8 × I2 = 16, claude-read: Every helper start triggers it, and an operator reading the log cannot see when BLIP was loaded.
  - F6 × I2 = 12, claude-verify: Every helper start drops the two INFO load lines (blip_model.py:14 and :20, with no logging set up in the helper), so someone reading the server log sees no sign that BLIP loaded, while captions are unaffected.

## Unspecified behavior, recorded

- claude-read: Pictures that the CLIP workers finish after the manager closes and before the workers are cancelled are all marked indexed without a caption, beyond the one or two in-flight losses the spec accepts.
  - F2 × I6 = 12, claude-read: A restart during picture indexing triggers it, and the user silently gets pictures with no caption until they are reindexed.
  - F1 × I7 = 7, claude-verify: A restart while a batch of pictures is being indexed with BLIP on leaves several of them marked indexed with no caption, silently, until each is reindexed.
- claude-read: After the 5 minute back-off expires, the failure count is still 3 or more, so a single further failed start begins another 5 minute back-off.
  - F0 × I3 = 0, claude-read: It needs a helper that keeps failing to start, after which captions are skipped for another 5 minutes.
  - F1 × I3 = 3, claude-verify: Only after a persistent start failure that outlasts the first 5 minute back-off does one further failure restart the back-off (manager.py:645-648, reset only at 726-727), so pictures indexed in that time get no caption.

## Findings

A: 1
B: 3
C: 0

### claude-read:R1 — bucket A, MEDIUM, open

Claim: If no caption has been requested yet in this process, the lifespan shutdown closes nothing, so a caption requested after shutdown began builds a new, open manager and starts a helper.
Impact: Restarting the server while the process's first picture is still in CLIP embedding (for example, just after an upload that follows a restart) starts a BLIP helper during shutdown. The caption then runs instead of returning None, and the worker thread can keep the process from exiting until the container is killed (the exit hang is inferred, not run).
Evidence: addons/intelligence/app/main.py:444-446 calls shutdown() only when blip._manager is not None, and nothing else records that shutdown began. addons/intelligence/app/workers/blip.py:49-56 (_get_manager) then constructs a fresh HelperManager in state 'absent' on the next generate_caption. CLIP worker threads run until _index_manager.stop() at main.py:511, and a to_thread call is not interrupted by task cancellation.
Repro: not_reproduced (by reading). Steps: leave blip._manager as None, enter the lifespan, begin shutdown, then call blip.generate_caption: a helper is spawned. No test would fail: test_spec_addon_229_i13_* and the other lifespan tests in test_spec_addon_229_shutdown.py all install a manager with env.start_blip() before the shutdown.
Introduced: introduced
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> Give app/workers/blip.py a shutdown() that, under _manager_lock, sets a module-level closed flag and closes any existing manager; _get_manager and generate_caption honour the flag; the lifespan always calls it. Add a lifespan test that starts with _manager = None.

</details>

### claude-read:R2 — bucket B, MEDIUM, open

Claim: The manager is closed while the CLIP workers keep taking files, so every picture they finish between the close and their own stop is marked indexed with no caption.
Impact: A restart during picture indexing can permanently leave several pictures without a BLIP caption (and so with weaker auto-tags and RAG text) until each is reindexed. The count is not limited to the file in flight, because later captions return None at once.
Evidence: addons/intelligence/app/main.py:446 closes the manager first; the CLIP workers are cancelled only at main.py:511, after followup_worker.stop() and about a dozen task cancellations. With a busy helper, manager.py:431-441 waits the full 8 s, during which the aborted caller returns and its worker takes the next file (indexer.py:2431-2445). workers/clip.py:1642-1659 commits clip_thumbnail_indexed and clip_indexed before captioning, and no pass looks for missing captions.
Repro: not_reproduced. Steps: queue many pictures with BLIP on, stop the server while a caption is in flight, then count indexed pictures that have no blip_caption row.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Stop or pause the CLIP queue before closing the manager, without awaiting the worker threads, or have the caption path signal 'shutting down' so clip.py leaves the file open for another attempt. A person should decide whether the loss is accepted.

</details>

### claude-read:R3 — bucket B, LOW, open

Claim: With a caption in flight, the new first shutdown step spends 8 seconds before any other shutdown step, including cancellation of the ONNX build task, which is a place the touch-point list does not name.
Impact: Under Docker's default 10 s stop grace (no stop_grace_period was found in the repository's compose files), about 2 s remain for the followup worker stop, the ONNX build child cleanup and the index manager stop, so a docker stop during a caption may SIGKILL the server before that cleanup runs.
Evidence: addons/intelligence/app/main.py:446 is awaited before followup_worker.stop() (447) and onnx_task.cancel() (499-504). manager.py:431-441 sends no stop to a busy helper and waits SHUTDOWN_GRACE (8 s) before killing it.
Repro: not_reproduced. Steps: docker stop while a BLIP caption is running and an ONNX build is in progress, then check for .tmp-* directories, the lock and the status attempts.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Run the manager shutdown concurrently with the other shutdown steps (create the to_thread task first and await it before _index_manager.stop()).

</details>

### claude-verify:V1 — bucket B, LOW, open

Claim: The helper emits the `loading` line before transformers is imported, although the spec defines that line as meaning the imports are done, so the heavy imports run under the 900 s ready deadline instead of the 120 s loading deadline.
Impact: A helper that hangs while importing transformers or torch is only killed after 900 s instead of 120 s, and the CLIP worker waits that long.
Evidence: addons/intelligence/app/helpers/blip.py:90-92 imports the backend module, emits `loading`, then calls backend.load; app/helpers/blip_model.py:5 imports only logging at module level and :12 imports transformers inside load(). docs/specs/blip-caption-helper.md:110-111 says `loading` means the imports are done and the model load begins. app/helpers/manager.py:473-482 applies LOADING_TIMEOUT before the line and READY_TIMEOUT after it.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Import transformers and torch in the backend before `loading` is emitted.

</details>

## Not verified

- claude-read: No tests were run; only Read, Glob and Grep were available.
- claude-read: None of the findings was reproduced at runtime, including whether the default-executor join really holds up process exit in R1.
- claude-read: The real transformers and torch behaviour, and the R-5 measurements (I1 and the second half of I2), were not checked.
- claude-read: How the intelligence container is composed in deployment, including any stop grace set outside this repository's compose files.
- claude-read: The review record under docs/process/reviews/ (R-5 scripts and outputs) was not reviewed.
- claude-verify: Nothing was executed; all results come from reading and searching the code.
- claude-verify: The working tree was assumed to match commit cc0db8f2e; this was not checked with git.
- claude-verify: Test files other than the shutdown tests were not read in full.
- claude-verify: The container stop timeout of the real deployment, relevant to the 8 s shutdown wait.
- claude-verify: The behavior of real transformers and torch in the helper, including import time and log output.

TOTAL: 4 findings
