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
- open finding claude-read:torch-release-under-held-encoder-lock-untested is bucket A or BLOCKER
- open finding claude-read:explicit-unload-with-call-in-flight-untested is bucket A or BLOCKER

## Read coverage

Scope: full (ordinal 1)

Product files:
- addons/intelligence/app/utils/memory.py — full: Read the whole file.
- addons/intelligence/app/workers/clip.py — full: Read lines 1-900, which contain every changed hunk with its enclosing function (the import, unload_full_model, check_idle_unload) and all the loaders that share their state; the rest of the file was only searched.
- addons/intelligence/app/workers/ocr.py — full: Read the whole file.

Test files:
- addons/intelligence/tests/spec_addon_232_doubles.py — full: Read the whole file.
- addons/intelligence/tests/test_spec_addon_232_clip_release.py — full: Read the whole file.
- addons/intelligence/tests/test_spec_addon_232_memory.py — full: Read the whole file.
- addons/intelligence/tests/test_spec_addon_232_ocr_release.py — full: Read the whole file.

## Unspecified behavior, recorded

- claude-read: On the torch path the line 'Releasing SigLIP full model (idle timeout)' is logged after the collect and trim have finished, while the OCR and ONNX lines are logged before them.
  - F1 × I1 = 1, claude-read: It is triggered by an idle release of the torch full model, which happens only when the ONNX encoder is off, not ready or failed; an operator sees a log timestamp later by the length of the collect and trim.
  - F1 × I1 = 1, claude-verify: Triggered only when the torch SigLIP full model is released on idle, which needs ONNX encoders disabled, not ready or failed (they are on by default, config.py:45); the user sees at most a log line stamped slightly later, after the collect and trim instead of before.

## Findings

A: 2
B: 1
C: 0

### claude-read:explicit-unload-with-call-in-flight-untested — bucket A, LOW, open

Claim: No test calls unload_full_model() while _siglip_image_calls is above 0, so the in-flight guard inside it, which I5 declares for an explicit unload, is not held by any test.
Impact: Nothing is wrong today, and unload_full_model has no production caller other than the tick. If the guard were lost, an embedding that starts between the tick's unlocked check and the locked drop would have its model reference dropped: the collect and trim would free nothing for it, and the next picture would load a second copy of the torch model.
Evidence: addons/intelligence/app/workers/clip.py:615 checks _siglip_image_calls under clip._lock. Every in-flight test goes through check_idle_unload, which already returns at clip.py:649-650: tests/test_spec_addon_232_clip_release.py:210-222 and 372-384, and tests/test_clip_image_idle_unload.py:60-75. The direct unload_full_model tests (test_spec_addon_232_clip_release.py:331, 351, 362, 435, 472) all run with a call count of 0.
Repro: Mutation, traced by reading and not executed: change clip.py:615 to `if _siglip_full_model is None:`. The tick tests still return at clip.py:649, and the direct tests have no call in flight. Expected result: survived.
Introduced: introduced
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> Add a case with _siglip_image_calls set to 1 that calls unload_full_model() directly and asserts a False return, trace.names == [] and the model still loaded, then sets it to 0 and asserts the release.

</details>

### claude-read:torch-release-under-held-encoder-lock-untested — bucket A, LOW, open

Claim: No test holds the I9 (r1) condition that the idle tick keeps a stale torch SigLIP full model while the image encoder lock is held.
Impact: The shipped code is correct today, so an operator hits nothing now. A later edit that lets the tick go on to the torch check when the encoder lock is busy would release (and collect and trim for) the torch model during a session load, against the revised I9, with every test still green.
Evidence: addons/intelligence/app/workers/clip.py:631-632 returns before the torch check at clip.py:647-654 when the lock is held. The only new test that holds the lock, tests/test_spec_addon_232_clip_release.py:161-172, loads the ONNX session only and asserts on _onnx_image_session. The older held-lock test, tests/test_spec_addon_222_review_findings.py:26-53, sets _siglip_full_model to None at line 38. A grep of the addon's tests finds no other use of _clip_image_encoder_lock with check_idle_unload.
Repro: Mutation, traced by reading and not executed: at clip.py:631, when acquire(blocking=False) fails, skip only the ONNX block and continue to `if _siglip_full_model is None` instead of returning. In the held-lock tests the torch model is None, so no release happens and both still pass; the torch tests never hold the encoder lock, so they pass too. Expected result: survived.
Introduced: introduced
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> Add a test with the torch_model fixture: go_stale(), tick inside held_elsewhere(clip._clip_image_encoder_lock), assert trace.names == [] and the model is still loaded, then tick again with the lock free and assert one collect and trim.

</details>

### claude-read:torch-idle-clock-not-started-on-load — bucket B, LOW, open

Claim: _ensure_siglip_full_loaded assigns _siglip_full_last_used without declaring it global, so loading the torch full model does not start its idle clock.
Impact: On the torch path (ONNX encoders off, not built yet, or failed), a loft media job loads the image model first and then looks up and downloads the video. If an idle tick falls in that gap, the just-loaded model is released because the clock still holds 0.0 or an old time, and it is loaded again for the first frame. The user sees slower indexing and a 'Releasing SigLIP full model (idle timeout)' line for a model that was not idle. With this change that early release also runs a collect and a trim.
Evidence: addons/intelligence/app/workers/clip.py:520 declares only `global _siglip_full_model, _siglip_full_loaded`; clip.py:553 then assigns _siglip_full_last_used, which binds a local. load_image_model (clip.py:675) reaches it without going through _embed_image_siglip_torch, the only code that updates the module value (clip.py:602, 608). The caller is addons/intelligence/app/workers/loft_media.py:640, followed by the lookup at 656 and the download at 708. The ONNX path sets its clock on creation (clip.py:406, 441) and has a test for it (tests/test_spec_addon_222_image_encoder.py:360-372); the torch path has none.
Repro: Traced by reading, not executed: with onnx_encoders false and _siglip_full_last_used at 0.0, call load_image_model() and then check_idle_unload(). time.monotonic() - 0.0 exceeds 600 on a host that has been up for more than ten minutes, so the model is released at once.
Introduced: pre-existing
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Add _siglip_full_last_used to the global statement in _ensure_siglip_full_loaded, in a separate change.

</details>

## Not verified

- claude-read: No test was run and no mutation was executed; every mutation result above is traced by reading.
- claude-read: Whether submodule commit 9252b66d is merged on the addon's own main branch, as CLAUDE.md asks for a pointer bump.
- claude-read: Whether the SPEC-ADDON-232 ledger row should already read implemented: docs/process/PROJECT.md says a row becomes implemented with the pointer bump, and docs/specs/INDEX.md still says approved at this commit.
- claude-read: The R-5 raw data; only r5/out/summary.txt was read, and how the drops and latencies were computed was not checked.
- claude-read: tests/ocr_fixtures.py, tests/onnx_text_doubles or other base doubles behind the SigLIP fixtures, and the parts of tests/onnx_siglip_doubles.py outside lines 200-671.
- claude-read: Whether any library code calls the patched gc.collect during a trace test and adds an extra event.
- claude-read: addons/intelligence/app/workers/clip.py after line 900, which has no changed hunk.
- claude-read: The actual memory returned by malloc_trim in the running container.
- claude-verify: No test was run and no mutant was executed; every conclusion comes from reading the code and tests.
- claude-verify: That the addons/intelligence working copy is exactly the submodule commit pinned by f9aaf480f was not confirmed, since git commands were not available.
- claude-verify: The diff against origin/develop was not seen, so whether the behavior in the third finding predates this change was not established from history.
- claude-verify: The R-5 measurements (memory drops, loop stall, reindex comparison) were not checked.
- claude-verify: whisper.py, aligner.py and haas_local.py were read only around their collect and trim calls.
- claude-verify: frame_ocr.py and page_ocr.py, and most of image_query.py and indexer.py, were not read.
- claude-verify: The actual memory returned by malloc_trim on glibc was not observed.

TOTAL: 3 findings
