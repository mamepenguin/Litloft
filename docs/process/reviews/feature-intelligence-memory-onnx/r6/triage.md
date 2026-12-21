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
- open finding claude-read:R3 is bucket A or BLOCKER
- open finding claude-read:R4 is bucket A or BLOCKER

## Read coverage

Scope: full (ordinal 1)

Product files:
- addons/intelligence/.coveragerc — full: The whole change (two omit lines) was read in the diff.
- addons/intelligence/app/config.py — full: I read the ModelConfig hunk and its enclosing dataclass on disk (lines 1-70), plus the load_settings data-dir lines (1200-1220).
- addons/intelligence/app/encoders/__init__.py — full: One-line docstring file, read in the diff.
- addons/intelligence/app/encoders/_real.py — full: The new file was read in full in the diff.
- addons/intelligence/app/encoders/build.py — full: The new file was read in full in the diff.
- addons/intelligence/app/encoders/probes.py — full: The new file was read in full in the diff.
- addons/intelligence/app/encoders/runner.py — full: The new file was read in full in the diff, and lines 300-528 were opened on disk.
- addons/intelligence/app/encoders/store.py — full: The new file was read in full in the diff, and lines 150-260 were opened on disk.
- addons/intelligence/app/encoders/text.py — full: The new file was read in full in the diff.
- addons/intelligence/app/main.py — full: I read both hunks (task creation and cancel at shutdown) and the surrounding lifespan structure (lines 90-150 and the grep of yield/finally).
- addons/intelligence/app/workers/embedder.py — full: I opened lines 1-300 on disk, which cover every changed hunk and the whole module.
- addons/intelligence/requirements.txt — full: The change (onnx and ml_dtypes pins) was read in the diff.
- addons/intelligence/scripts/check-coverage-population.py — partial: I read only the changed NOT_MEASURED hunk in the diff.
- addons/intelligence/search-config.yml.example — full: The changed hunk was read in the diff. The two tests that read this file were also grepped.

Test files:
- addons/intelligence/tests/conftest.py — partial: I read only the stub-list hunk in the diff.
- addons/intelligence/tests/onnx_encoder_doubles.py — partial: Read in the diff. I skimmed the fakes and the world fixture and did not trace every helper.
- addons/intelligence/tests/test_listing_call_inventory.py — full: The one-line hunk was read in the diff.
- addons/intelligence/tests/test_spec_addon_221_config.py — full: The new file was read in full in the diff.
- addons/intelligence/tests/test_spec_addon_221_encode.py — partial: Read in the diff. I skimmed the batching, validity and concurrency tests.
- addons/intelligence/tests/test_spec_addon_221_import_hygiene.py — full: The new file was read in full in the diff.
- addons/intelligence/tests/test_spec_addon_221_padded_tokenizer.py — full: The new file was read in full in the diff.
- addons/intelligence/tests/test_spec_addon_221_runner.py — partial: Read in the diff. I skimmed the test names and the gate, no-retry and shutdown cases and did not read every body.

## Unspecified behavior, recorded

- claude-read: The build child boots the server's whole settings loader (`app.config`) and imports `app.workers.embedder`, only to obtain the configured prefixes and the model cache directory.
  - F1 × I2 = 2, claude-read: At each build, a broken search-config.yml can make the child fail at import time and write a failed status with an unclear reason.
  - F1 × I1 = 1, claude-verify: Only on a build run (first start or after a library version change), the child loads the whole settings loader, which costs some startup time and the user sees nothing.
- claude-read: A string such as "True" or "FALSE" for `models.onnx_encoders` is accepted as a bool without a warning (case-insensitive parse).
  - F1 × I3 = 3, claude-read: A user who writes a quoted, capitalised false silently disables ONNX; I9b says warn and use true.
  - F1 × I1 = 1, claude-verify: Only when the user quotes a mixed-case string such as "True" in the YAML; the value is read as the intended bool, so the user sees no problem.
- claude-read: An installed artifact whose child-reported dim differs from the static table is deleted and rebuilt at every start, because its status file was already removed.
  - F0 × I3 = 0, claude-read: It needs an upstream model dimension change. The user then sees repeated 10 s builds and the torch path.
  - F0 × I4 = 0, claude-verify: It needs the model's real dimension to differ from the static allowlist, which does not happen for the five fixed models; the user would see a rebuild at every start.

## Findings

A: 2
B: 5
C: 0

### claude-read:R3 — bucket A, LOW, open

Claim: `ModelConfig.__post_init__` lowercases a string before comparing, so `"True"`, `"FALSE"` and `"False"` are accepted as bools without a warning. I9b allows only the exact strings `true` and `false` and says any other value gives a WARNING and true.
Impact: A user who quotes `onnx_encoders: "False"` silently turns ONNX off, where the invariant says it should warn and stay on. The tests pin only the lowercase strings and `yes`, `maybe`, `0`, `5`, so a mixed-case value is not covered.
Evidence: app/config.py:51-55 `lowered = value.lower(); if lowered in ("true","false")`. tests/test_spec_addon_221_config.py has no mixed-case parameter.
Repro: Set `models:\n  onnx_encoders: "False"`. load_settings returns False and logs no warning. Spec I9b expects True with one WARNING.
Introduced: introduced
Reviewer bucket: A | Author bucket: 

### claude-read:R4 — bucket A, LOW, open

Claim: The torch path does not recheck the encoder state after `_get_onnx_encoder` returns None. A thread that has chosen torch can enter `_ensure_loaded` after another thread has switched to ONNX and dropped `_model`, and it then loads the torch model again and keeps it.
Impact: The torch model stays resident next to the ONNX session, which breaks the no-torch-model-after-switch rule. The window is microseconds, between the `not_ready` decision and taking `_encoder_lock`, and it needs a build to finish at that moment.
Evidence: app/workers/embedder.py:243-256 `embed_texts` decides on `_get_onnx_encoder(...) is None`, then calls `_ensure_loaded()`; `_ensure_loaded` (186-228) checks only `_loaded and _model is not None`, not `_encoder_state`.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: A | Author bucket: 

### claude-read:R5 — bucket B, LOW, open

Claim: A child result with outcome ok is installed without checking `outcome["dim"]` against the static table. If it differs, the installed directory fails `valid_meta` at the next start and is deleted and rebuilt, and the status file is gone each time, so the attempt cap never applies.
Impact: This can only happen if an upstream model changes its dimension. Each start then spends about 10 s of CPU and up to about 2 GB of memory on a build, and the encoder stays on torch. I4 itself holds, because the directory is never ready.
Evidence: runner.py `_install` writes `meta["dim"] = outcome.get("dim")` and deletes the status. store.py:238-240 `valid_meta` rejects a dim other than the table entry. runner.py `_process_text_model` then deletes the directory and rebuilds.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:R6 — bucket B, LOW, open

Claim: test_spec_addon_221_import_hygiene runs the real `python -m app.encoders.build --part text --model cl-nagoya/ruri-v3-30m` with the default environment, and it asserts only that three error strings are absent. A child that crashes on import still passes. Where sentence_transformers is installed, the child would reach the real model cache and the network instead of staying inside tmp_path.
Impact: The test is weak as a guard, and on a machine with the ML libraries it can touch `/intelligence-data` and download a model. CI is unaffected, because sentence_transformers is absent there and the child reports not_cached.
Evidence: tests/test_spec_addon_221_import_hygiene.py: the accepted run asserts only `"No module named 'app" not in stderr`, `invalid choice` and `unrecognized arguments`. app/config.py:1202 defaults INTELLIGENCE_DATA_DIR to /intelligence-data. The test sets neither that variable nor HF_HUB_OFFLINE.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:R1 — bucket B, INFO, open

Claim: The allowlist `_MODEL_DIMS` is no longer defined in `app/workers/embedder.py`; it is an alias of `app.encoders.store.TEXT_MODEL_DIMS`, so the code that reads the allowlist now depends on the new module. This is outside the touch-point text, which says the allowlist stays in embedder.py.
Impact: Behaviour is unchanged today because both names are one dict object. Any later edit of the allowlist, or a test that rebinds `embedder._MODEL_DIMS`, no longer reaches the build gate (`runner._process_text_model`) or `valid_meta`. The consumers `database.py`, `embedding_overrides.py` and `routers/admin.py` are reached without being listed.
Evidence: app/workers/embedder.py:50 `_MODEL_DIMS = _encoder_store.TEXT_MODEL_DIMS`; consumers app/database.py:445-447, app/embedding_overrides.py:62-64, app/routers/admin.py:780,854-857; runner.py:373 and store.py:205 read `TEXT_MODEL_DIMS`.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:R2 — bucket B, INFO, open

Claim: The build child imports `app.config` and `app.workers.embedder` (for `_get_prefixes`), and the runner imports `app.workers.embedder` to call `mark_onnx_ready`. The touch-point list names neither coupling. The child never calls `ml_imports.import_ml_libraries()`, although the list says that module is called by the build child.
Impact: The child runs the server's full settings loader (yaml, overrides and env defaults) just to read prefixes, so a config error makes the child fail with a build outcome instead of a clear cause. The first import of transformers in the child is also unguarded by `ml_imports`.
Evidence: app/encoders/build.py main() `import app.config as config`; `_build_text` `from app.workers import embedder` and `embedder._get_prefixes()`; runner.py `_install` `from app.workers import embedder; embedder.mark_onnx_ready(model)`; `from sentence_transformers import SentenceTransformer` in build.py without ml_imports.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

### claude-read:R7 — bucket B, INFO, open

Claim: The build child's output is logged only at DEBUG, and the status `reason` carries only the exception text. An operator who sees `failed` or `exit 1` cannot see the child's traceback at the default log level.
Impact: A failed export is hard to diagnose without raising the log level. The model stays on torch, and no request is affected.
Evidence: runner.py `_log_child_output` uses `logger.debug("ONNX build child: %s", line)`. The spec item 1.4 says the last 200 lines are logged.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

## Not verified

- claude-read: I did not run any code. The numeric agreement of I1, I2 and I3 with real onnxruntime, tokenizers and torch is unchecked, and so is I10.
- claude-read: I did not open the tests (conftest.py, onnx_encoder_doubles.py, test_spec_addon_221_*.py, test_listing_call_inventory.py) from disk. I judged them from the diff text only.
- claude-read: I did not verify that the sibling copies of check-coverage-population.py exist or are expected to match, nor the owner approval claimed in the NOT_MEASURED comment.
- claude-read: I did not read app/workers/clip.py or other callers for use of `embedder._model`, `_loaded` or `EMBEDDING_DIM` beyond a grep over app/. I did not trace the export behaviour for models near the 2 GB protobuf limit.
- claude-read: The build.py `_export_transformer` behaviour across torch versions (the `dynamo` keyword) is unchecked.
- claude-verify: I did not read the tests directory beyond the import-hygiene test, so I did not check whether any test covers R4, R5 or R3.
- claude-verify: I did not read app/encoders/_real.py, text.py or the SigLIP/clip.py parts, so I did not check I1, I2, I3, I3b, I9 session options or I10 (these need real libraries).
- claude-verify: I did not check main.py shutdown wiring, the lock handling in store.py, or the I7b status restoration beyond runner.py's `_cleanup_context`.
- claude-verify: I could not run anything, so every finding is confirmed by reading code only.

TOTAL: 7 findings
