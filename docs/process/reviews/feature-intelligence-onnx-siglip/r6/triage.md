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
- open finding claude-read:F2 is bucket A or BLOCKER

## Read coverage

Scope: full (ordinal 1)

Product files:
- addons/intelligence/app/encoders/build.py — full: Read the whole file from disk, including the unchanged text build for context.
- addons/intelligence/app/encoders/probes.py — full: Read the whole file from disk (lines 1-104).
- addons/intelligence/app/encoders/runner.py — full: Read lines 1-711 from disk in several ranges, including _install_siglip and _process_siglip_model.
- addons/intelligence/app/encoders/siglip.py — full: Read the whole new file from disk.
- addons/intelligence/app/encoders/store.py — full: Read the whole file from disk.
- addons/intelligence/app/workers/clip.py — full: Read lines 60-554 and 560-780 from disk, covering every changed hunk and its enclosing functions; the unchanged open_clip and frame code was not read.
- addons/intelligence/search-config.yml.example — partial: Read lines 628-655 (the changed memory comment hunk) and the onnx_encoders key with context by grep; the rest of the file is unchanged.

Test files:
- addons/intelligence/tests/onnx_encoder_doubles.py — partial: Only the changed hunks (UNSUPPORTED_CLIP and the configure default), read in the prompt's diff.
- addons/intelligence/tests/onnx_siglip_doubles.py — full: New file, read in full in the prompt's diff, not from disk.
- addons/intelligence/tests/test_clip_image_idle_unload.py — partial: Only the changed hunk (onnx_encoders=False in _settings), from the prompt's diff.
- addons/intelligence/tests/test_spec_addon_221_import_hygiene.py — partial: Only the changed parametrize hunk, from the prompt's diff.
- addons/intelligence/tests/test_spec_addon_222_image_encoder.py — full: New file, read in the prompt's diff, not from disk.
- addons/intelligence/tests/test_spec_addon_222_import_hygiene.py — full: New file, read in the prompt's diff, not from disk.
- addons/intelligence/tests/test_spec_addon_222_real_model_contract.py — full: New file, read in the prompt's diff, not from disk.
- addons/intelligence/tests/test_spec_addon_222_revises.py — full: New file, read in the prompt's diff, not from disk.
- addons/intelligence/tests/test_spec_addon_222_runner.py — full: New file, read in the prompt's diff, not from disk.
- addons/intelligence/tests/test_spec_addon_222_text_encoder.py — full: New file, read in the prompt's diff, not from disk.

## Unspecified behavior, recorded

- claude-read: The idle-unload tick can block the event loop for the length of a torch full-model load or an ONNX vision-session creation, with onnx_encoders on or off.
  - F2 × I3 = 6, claude-read: A 60 s tick landing during the first picture's model load after a restart or an idle release stalls /health and requests for seconds; this is F1.
  - F2 × I3 = 6, claude-verify: When the 60-second idle tick lands during a torch full-model load or a vision-session creation, the event loop stalls for seconds and the UI or API answers late; it needs the tick to coincide with a load, so it happens only a few times a year.
- claude-read: The ONNX embed_image converts any PIL mode to RGB, while the torch path raised on RGBA, palette, grayscale, CMYK and 1-bit images.
  - F0 × I1 = 0, claude-read: The callers already convert to RGB (R-5 read them), so a user sees no difference.
  - F2 × I1 = 2, claude-verify: An RGBA, palette, grayscale or CMYK image is now embedded where the torch path raised, which only widens what works; the user sees no difference unless such an image is indexed.
- claude-read: meta.json records the snapshot name of the siglip-text child only, although the siglip-vision child reads refs/main again as a separate process.
  - F1 × I3 = 3, claude-read: If refs/main moves between the two children, the vision weights come from another snapshot than the one recorded. The artifact is then judged not valid at the next check and rebuilt at the next start, so the user sees a wasted build.
  - F0 × I2 = 0, claude-verify: The recorded snapshot name could differ from the vision child's only if the Hugging Face refs/main changed between the two child runs, which a single-user home setup almost never does; the effect is a misleading field in meta.json.
- claude-read: After an idle release the vision session is created again from the directory without re-running the item 4 validity check, and without a torch fallback if creation fails (the error reaches the caller).
  - F0 × I2 = 0, claude-read: It needs the directory to change under a running process; the spec fixes the no-fallback rule.
  - F1 × I4 = 4, claude-verify: If vision.onnx is deleted or damaged after a build, the next embed_image after an idle release raises, with no torch fallback, and indexing of images fails until the user repairs the cache; that needs hand-damaged files.
- claude-read: embed_image, load_image_model and embed_text_clip raise RuntimeError('... unavailable') after two loop passes.
  - F0 × I2 = 0, claude-read: Reading the state machine, I could not find a normal path to it; it is a defensive branch.
  - F0 × I5 = 0, claude-verify: Only a race in which the encoder state changes between the two loop passes (for example mark_onnx_ready while a call is running) gives the RuntimeError 'unavailable', so one embed or search call fails.

## Findings

A: 1
B: 2
C: 0

### claude-read:F2 — bucket A, LOW, open

Claim: The SigLIP probe gates compare with `if value < lowest`, so a NaN cosine never lowers `lowest`; an ONNX encoder that returns NaN for every probe leaves lowest at 1.0 and the part reports outcome ok.
Impact: A broken export that produces NaN or inf vectors would pass the I1 gate, be installed, and then serve NaN query and image vectors. The user would see a silent wrong result. It needs a broken export, which was not seen in R-5.
Evidence: build.py:374-389 (siglip-text loop) and 462-476 (siglip-vision loop): `if value < lowest`. probes.py:14-20: cosine returns nan when a norm is nan, since only `denominator == 0.0` is guarded. siglip.py:29-34: normalize_vector leaves a NaN vector as is, because `norm > 0.0` is False for NaN. runner.py:631-637 trusts `lowest_cosine` from the child as reported. build.py:213-222 (text part) has the same pattern and is pre-existing.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> Treat a non-finite cosine as a miss (for example `if not value >= lowest_so_far_or_threshold`, or reject on `not np.isfinite(value)`), in probes.cosine or in the loops.

</details>

### claude-read:F1 — bucket B, LOW, open

Claim: check_idle_unload now takes _clip_image_encoder_lock on every tick whenever clip_image_idle_unload > 0, and that lock is held for the whole torch AutoModel load and for vision-session creation, while the caller is a synchronous call on the asyncio event loop (indexer._idle_unload_worker).
Impact: The event loop is a place the diff reaches that is not in the touch-point list. A 60 s idle tick that lands during a torch full-model load (about 10 to 17 s measured in R-5) freezes /health and every request until the load ends. This also happens with models.onnx_encoders false, and for 1 to 2 s during ONNX vision-session creation. The old code returned without any lock while _siglip_full_model was None.
Evidence: clip.py:621-642: check_idle_unload takes the lock at 627 before it looks at _siglip_full_model. clip.py:529-554: _ensure_siglip_full_loaded holds _clip_image_encoder_lock across the processor load and AutoModel.from_pretrained. clip.py:454-463 and 659-660: session creation under the same lock. indexer.py:2569-2589: async worker, sync call at 2585, no to_thread. The only test of the idle check against a held lock is item12_the_idle_check_finds_the_image_encoder_lock_free_while_the_text_session_is_created. It gates the text session, which uses a different lock; the vision-creation and torch-full-load cases are untested.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Make the idle check not wait: use a non-blocking acquire (acquire(blocking=False), skip the tick if held), or run it through asyncio.to_thread.

</details>

### claude-read:F3 — bucket B, INFO, open

Claim: Sub-file places the diff reaches that the touch-point list does not name: the new clip.mark_onnx_ready called from runner.py:404; store.SIGLIP_MODEL_DIMS, a second copy of the support list that the touch points place in _CLIP_DIMS; the comment-only edit of the `memory:` block in search-config.yml.example; and the changed World.configure default clip model in tests/onnx_encoder_doubles.py, shared by every 221 test.
Impact: No user-visible effect. The runner decides builds from store.SIGLIP_MODEL_DIMS while clip.py decides loaders from _CLIP_DIMS, so adding an id to only one list leaves that model silently on torch (the build logs an INFO skip). The runner test SIGLIP_IDS only checks _CLIP_DIMS ids against the runner's list, not the reverse. The shared-double change means the 221 tests now skip models.clip by name instead of building it.
Evidence: runner.py:402-404 (runner imports app.workers.clip and calls mark_onnx_ready, mirroring 221's embedder.mark_onnx_ready at runner.py:342-344). store.py:40-45 against clip.py:93-103. search-config.yml.example:637-643 (comment only). onnx_encoder_doubles.py hunk: `configure(..., clip=UNSUPPORTED_CLIP)`. test_spec_addon_222_runner.py:62-63 (SIGLIP_IDS).
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Name mark_onnx_ready and the second dimension table in the touch-point list, or derive store.SIGLIP_MODEL_DIMS from _CLIP_DIMS.

</details>

## Not verified

- claude-read: I ran nothing: no tests, no mutations, no real onnxruntime, torch, transformers or tokenizers. The F1 stall and F2 NaN pass are from reading the code only.
- claude-read: I did not check a SigLIP id other than llm-jp/waon-siglip2-base-patch16-256, and I did not check the real HF processors' behavior (attention_mask return, fast image processors) beyond what R-5's decisions.md reports.
- claude-read: build.py's siglip functions and _real.py cannot be reached by CI (omitted in .coveragerc); I read build.py in full, but their numeric behavior rests on R-5's report.
- claude-read: I did not check conftest.py stubs, test_listing_call_inventory.py, config.py's bool parse, main.py's lifespan wiring, text.py, or requirements.txt; they are not in this commit's product list. I did not check the docs/addons/intelligence.md and installation.md wording against behavior.
- claude-read: Of the test files, I read the new ones only through the diff in the prompt, not from disk. For the three modified test files I saw only the changed hunks.
- claude-verify: The test files: whether the idle-check test the reader names exists, and whether any test feeds NaN to the probe gates.
- claude-verify: _real.py: session options (arena, memory pattern, 2 threads), the exporter calls, and the I10 import hygiene.
- claude-verify: The torch path's behavior on non-RGB images, which decides unspecified entry 1.
- claude-verify: Whether clip_image_idle_unload is above 0 by default, and how long a real torch load takes.
- claude-verify: The core docs, the submodule pointer, the Dockerfiles and the coverage floor.
- claude-verify: I could not run anything, so there is no dynamic reproduction of any finding.

TOTAL: 3 findings
