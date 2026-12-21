# Triage: r7

## Trajectory

This run:
- claude-read: The record shows one fix round (8376da7 to 267fd94), which answered the three earlier findings. It added one branch in probes.cosine (a non-finite value returns the sentinel -1.0), one branch in check_idle_unload (a failed non-blocking acquire skips the tick, which adds the state 'the tick did not run'), one test module, and a test that ties the two id lists together. It removed nothing, but each addition is local, replaces a gap and does not rest on a branch from an earlier round. The sentinel -1.0 mixes an error value with a measurement, which is a small patch and not a design change. The non-blocking fix covers the image lock but not the _lock call in unload_full_model (F1), which shows the fix followed the earlier finding's wording and did not check the tick end to end. I see no sign that the design is being patched round after round; with only one round on record I cannot judge a longer trend.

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
- addons/intelligence/app/encoders/build.py — full: Read lines 1-270 from disk; the remaining new SigLIP export, build and main hunks were read in the diff in the prompt.
- addons/intelligence/app/encoders/probes.py — full: Read the whole file from disk.
- addons/intelligence/app/encoders/runner.py — full: Read the whole file from disk (lines 1-711).
- addons/intelligence/app/encoders/siglip.py — full: Read the whole file from disk.
- addons/intelligence/app/encoders/store.py — full: Read the whole file from disk.
- addons/intelligence/app/workers/clip.py — partial: Read lines 55-815 from disk, covering every changed hunk and its enclosing functions; the unchanged frame-extraction code after line 765 was not read.
- addons/intelligence/search-config.yml.example — partial: Read the changed memory comment hunk in the diff and the onnx_encoders and clip_image_idle_unload keys by grep; the rest of the file is unchanged.

Test files:
- addons/intelligence/tests/onnx_encoder_doubles.py — partial: Only the changed hunks (UNSUPPORTED_CLIP and the configure default), read in the diff in the prompt.
- addons/intelligence/tests/onnx_siglip_doubles.py — full: New file, read in full in the diff in the prompt.
- addons/intelligence/tests/test_clip_image_idle_unload.py — partial: Only the changed hunk (onnx_encoders=False in _settings), from the diff in the prompt.
- addons/intelligence/tests/test_spec_addon_221_import_hygiene.py — partial: Only the changed parametrize hunk, from the diff in the prompt.
- addons/intelligence/tests/test_spec_addon_222_image_encoder.py — full: New file, read in full in the diff in the prompt.
- addons/intelligence/tests/test_spec_addon_222_import_hygiene.py — full: New file, read in full in the diff in the prompt.
- addons/intelligence/tests/test_spec_addon_222_real_model_contract.py — full: New file, read in full in the diff in the prompt.
- addons/intelligence/tests/test_spec_addon_222_review_findings.py — full: Not in the fixed list above but added by the fix commit; read in full in the diff in the prompt.
- addons/intelligence/tests/test_spec_addon_222_revises.py — full: New file, read in full in the diff in the prompt.
- addons/intelligence/tests/test_spec_addon_222_runner.py — full: New file, read in full in the diff in the prompt.
- addons/intelligence/tests/test_spec_addon_222_text_encoder.py — full: New file, read in full in the diff in the prompt.

## Unspecified behavior, recorded

- claude-read: The idle tick silently skips a pass when the image-encoder lock is held, so the vision session or torch full model is released up to one tick (60 s) later than the timeout.
  - F1 × I1 = 1, claude-read: A tick that lands while an image call is taking the lock or a model is loading is skipped, and the user sees RAM held for one more minute.
  - F1 × I1 = 1, claude-verify: The tick lands while a vision session load holds the image lock (a few seconds), so the idle release comes at most about 60 s later and the user sees nothing.
- claude-read: A rejected status caused by a non-finite vector records lowest_cosine -1.0, which a reader takes for opposite vectors.
  - F0 × I2 = 0, claude-read: It needs a broken export that returns NaN or inf, and the user sees an unusual cosine in the status file and log.
  - F0 × I2 = 0, claude-verify: A build whose ONNX output contains NaN or inf is rejected, and the user reading the status file or log sees lowest_cosine -1.0 and may take it for opposite vectors; this needs a broken export and has no ordinary trigger.
- claude-read: A missing torch, transformers or numpy in the build child is reported as outcome not_cached ('load failed'), which is not counted as an attempt, so the build is retried at every start with a warning that talks about the cache.
  - F0 × I2 = 0, claude-read: It needs the libraries missing from the image; the text part does the same, so it is not new.
  - F0 × I3 = 0, claude-verify: The build child cannot import torch or transformers, which is unusual because the same image runs the torch path; the build is then retried at every start with a warning that talks about the cache, and the ONNX encoder never appears.

## Findings

A: 0
B: 2
C: 0

### claude-read:F1 — bucket B, INFO, open

Claim: check_idle_unload no longer waits for the image-encoder lock, but when the torch full model is loaded and idle it still calls unload_full_model(), which blocks on the module-wide _lock that a torch text-model or processor load holds for seconds, on the event loop.
Impact: The fix for the previous F1 is complete for the ONNX vision session and the torch full-model load, which both hold the image lock. A narrow stall remains: the tick reaches unload_full_model while another thread holds _lock inside a torch load, and /health and requests wait until that load ends. It needs the full model to be loaded and idle past the timeout while a torch text load or open_clip load is under way. The old code had the same blocking call.
Evidence: clip.py:641-648: the tick passes `_siglip_full_model is None`, `_siglip_image_calls > 0` and the idle test, then calls unload_full_model(). clip.py:610-618: unload_full_model does `with _lock:` (blocking). clip.py:483-507: _ensure_siglip_text_loaded holds _lock across from_pretrained. indexer.py:2585 calls the tick without to_thread. The comment at clip.py:627-628 says a held lock skips the tick, which is true only for the image lock.
Repro: not_reproduced
Introduced: pre-existing
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Use _lock.acquire(blocking=False) in the tick path of unload_full_model, or run the tick through asyncio.to_thread.

</details>

### claude-read:F2 — bucket B, INFO, open

Claim: The non-finite guard lives only in probes.cosine and returns the sentinel -1.0, and no test covers the build loops that consume it (build.py is omitted from CI coverage), so the rejection reason and status show 'lowest cosine -1.0' with nothing that says the vector was NaN or inf.
Impact: The I1 gate now rejects a NaN or inf encoder, which closes the earlier F2. The status file and log then show a cosine of -1.0, as if the vectors were opposite, and this sends a person looking for a sign error instead of a numeric overflow. The guard test calls cosine() and lowest_cosine() directly, so a later edit of the loops in _build_siglip_text, _build_siglip_vision or _build_text that bypasses probes.cosine would pass CI.
Evidence: probes.py:20-23 returns -1.0 for a non-finite value. build.py:387 and 474 (siglip loops) and 212-220 (text loops) call probes.cosine and compare with `value < lowest`. test_spec_addon_222_review_findings.py:18-24 tests only cosine and lowest_cosine. runner.py:647-651 writes the rejected status with reason 'probe N lowest cosine -1.0 below 0.99999'.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Name the non-finite case in the child's reason string (for example by checking np.isfinite on the ONNX vector in the loop), or leave it and accept the sentinel.

</details>

## Not verified

- claude-read: I ran nothing: no tests, no mutations, no real onnxruntime, torch, transformers or tokenizers. Every claim is from reading the code.
- claude-read: _real.py, config.py (bool parse), main.py (lifespan wiring), text.py, conftest.py stubs, requirements.txt and .coveragerc were not in my list and I did not open them. Session options for I9 rest on the earlier review and R-5.
- claude-read: I did not check the Hugging Face SigLIP 2 processor's behavior (fast or slow image processor, lowercasing, pad id) against the PIL preprocessing in siglip.py. That rests on R-5's real-model report.
- claude-read: I did not check the core docs wording (docs/addons/intelligence.md, installation.md) against behavior.
- claude-read: I read the test files through the prompt's diff and not from disk. For the three modified test files I saw only the changed hunks.
- claude-verify: I could not run any test or the code, so the F1 stall and the F2 reason text come from reading the code, not from reproduction.
- claude-verify: I did not check whether the pre-change check_idle_unload also took _lock in a blocking way (git history was not available to me).
- claude-verify: I did not check how the build child reports a missing numpy, or whether any test pins the not_cached outcome for a failed torch import (unspecified entry 2).
- claude-verify: I did not read the rest of app/encoders (_real.py, store.py, siglip.py, text.py) or the other callers beyond the grep results.

TOTAL: 2 findings
