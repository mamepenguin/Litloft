# Triage: r7

## Trajectory

This run:
- claude-read: No. There is one earlier review (r6) and one round of fixes since it. Commit c099cc31f moves the addon pin from 9252b66d to 8c1ebdf9, and that addon commit adds two tests to test_spec_addon_232_clip_release.py, one for each of the two bucket A gaps r6 reported. Commit 957d63aca is described as recording the review. No product code changed, so no branch, state or prediction was added and none was removed. The design is not being patched.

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
- addons/intelligence/app/utils/memory.py — full: Read the whole file.
- addons/intelligence/app/workers/clip.py — full: Read lines 1-900, which contain every changed hunk with its enclosing function (the import, unload_full_model, check_idle_unload) and the loaders that share their state; the rest of the file was only searched.
- addons/intelligence/app/workers/ocr.py — full: Read the whole file.

Test files:
- addons/intelligence/tests/spec_addon_232_doubles.py — full: Read the whole file.
- addons/intelligence/tests/test_spec_addon_232_clip_release.py — full: Read the whole file, including the two tests added since r6.
- addons/intelligence/tests/test_spec_addon_232_memory.py — full: Read the whole file.
- addons/intelligence/tests/test_spec_addon_232_ocr_release.py — full: Read the whole file.

## Unspecified behavior, recorded

- claude-read: On the torch path the line 'Releasing SigLIP full model (idle timeout)' is logged after the collect and trim have finished, while the OCR and ONNX lines are logged before them.
  - F1 × I1 = 1, claude-read: It is triggered by an idle release of the torch full model, which needs the ONNX encoder off, not ready or failed; an operator sees a log timestamp later by the length of the collect and trim.
  - F1 × I1 = 1, claude-verify: An idle release of the torch SigLIP model, which happens only when the non-default torch backend is in use (ONNX encoders are on by default), writes its log line just after the collect and trim (clip.py:619 then 654) instead of just before, so an operator sees only a slightly later timestamp.

## Findings

A: 0
B: 2
C: 0

### claude-read:ocr-tick-false-release-line-untested — bucket B, LOW, open

Claim: No test holds that an OCR idle tick with no engine loaded logs nothing.
Impact: The shipped code is correct, so an operator hits nothing today. If the 'engine is None' half of the tick's early return were lost, the log would carry 'Releasing OCR engine (idle timeout)' every 60 seconds for as long as no engine is loaded, while nothing is released, and every test would still pass.
Evidence: addons/intelligence/app/workers/ocr.py:124 returns when _engine is None, and ocr.py:127 logs before unload_engine() decides whether anything was loaded. The tests that tick with no engine (tests/test_spec_addon_232_ocr_release.py:193-206, 209-223, 282-284) assert only on the gc/trim trace, _engine and _engine_failed, not on log records. The two log tests in that file (167-176, 179-187) both start with an engine loaded. A grep of the addon's tests finds no other test that calls the OCR check_idle_unload directly.
Repro: Mutation, traced by reading and not executed: change ocr.py:124 to `if idle_timeout <= 0:`. With _engine None and a stale _last_used the tick logs the line, then unload_engine() finds nothing loaded and does not collect or trim, so the trace stays empty and the listed tests pass. Expected result: survived.
Introduced: pre-existing
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> In the existing nothing-loaded test, also take caplog and assert that no app log record is emitted by the ticks that find no engine.

</details>

### claude-read:torch-idle-clock-not-started-on-load — bucket B, LOW, open

Claim: _ensure_siglip_full_loaded assigns _siglip_full_last_used without declaring it global, so loading the torch full model does not start its idle clock.
Impact: Already recorded in r6 and unchanged at this commit. On the torch path only (ONNX encoders off, not ready or failed), a model loaded through load_image_model can be released by the next idle tick before its first use, because the clock still holds 0.0 or an old time. The model is then loaded again for the first picture, so indexing is slower and the log shows an idle release of a model that was not idle. No wrong vector results.
Evidence: addons/intelligence/app/workers/clip.py:520 declares only `global _siglip_full_model, _siglip_full_loaded`; clip.py:553 assigns _siglip_full_last_used, which binds a local. The module value is written only at clip.py:602 and 608, in _embed_image_siglip_torch. load_image_model (clip.py:675) reaches the loader without that function.
Repro: Traced by reading, not executed: with onnx_encoders false and _siglip_full_last_used at 0.0, call load_image_model() and then check_idle_unload(); time.monotonic() - 0.0 exceeds the 600 second timeout on a host that has been up for more than ten minutes, so the model is released at once.
Introduced: pre-existing
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Add _siglip_full_last_used to the global statement in _ensure_siglip_full_loaded, in a separate change.

</details>

## Not verified

- claude-read: No test was run and no mutation was executed; every mutation result is traced by reading.
- claude-read: docs/process/reviews/feature-idle-unload-trim/decisions.md was seen in the file list and deliberately not opened, because the brief gives this reviewer the record and not the author's reasoning. So how the author resolved the r6 findings, and whether the r6 bucket B finding was closed there, is not known here.
- claude-read: The addon commit 8c1ebdf9 is on the addon's local feature branch, and the locally recorded origin/main of the addon is still 79e58111. Whether it is merged there before the core PR, as CLAUDE.md asks, was not checked.
- claude-read: Whether the SPEC-ADDON-232 row in docs/specs/INDEX.md should read implemented at this stage; it reads approved, and PROJECT.md says a row becomes implemented with the pointer bump.
- claude-read: The diff of commit 957d63aca was not shown in the brief; it is described as recording review r6.
- claude-read: The R-5 raw data; only r5/out/summary.txt was read.
- claude-read: tests/onnx_encoder_doubles.py, which provides the world fixture behind the SigLIP fixtures.
- claude-read: addons/intelligence/app/workers/clip.py after line 900, which has no changed hunk.
- claude-read: Whether any library code calls the patched gc.collect during a trace test and adds an extra event.
- claude-read: The memory actually returned by malloc_trim in a running container.
- claude-verify: No test was executed; the surviving mutant and the torch clock trace were established by reading only.
- claude-verify: The diff against origin/develop was not available, so whether clip.py:520 and 553 predate this change, and whether the 'not changed' touch points are unchanged, was not checked.
- claude-verify: The addons/intelligence checkout was not confirmed to match the submodule commit pinned at 957d63aca.
- claude-verify: The R-5 measurement outputs and the pass line were not examined.
- claude-verify: whisper.py, aligner.py and haas_local.py were seen only as search excerpts around their collect and trim calls.

TOTAL: 2 findings
