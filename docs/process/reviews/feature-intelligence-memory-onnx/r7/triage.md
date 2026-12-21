# Triage: r7

## Trajectory

This run:
- claude-read: The record holds one earlier round (r6), so there is no run of rounds to compare. In this round, the R3 fix removed code: the `lowered` variable and the case-insensitive branch are gone, and the parse now matches I9b exactly. The R4 fix added code. It adds `_onnx_artifact_taken_over()`, a new "returns None" outcome for `_ensure_loaded`, a recursive `embed_texts` call, and a third place that reads `_encoder_state` (the fast path, `_get_onnx_encoder` and now this check). The recursion ends only if `_get_onnx_encoder` changes the state or returns a session. Nothing enforces that, and F1 is the one state where it does not hold. This is the start of a patch pattern: the text encoder's path choice is now spread over three reads of one dict plus a recursion, where a single decision made under `_encoder_lock` would do. It is not yet a design that is being patched round after round.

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
- addons/intelligence/.coveragerc — full: The two-line change was read in the diff.
- addons/intelligence/app/config.py — partial: On disk, lines 1-70 (the whole ModelConfig and __post_init__) and the ModelConfig construction site at 1265-1275. The rest of the file is unchanged by this change.
- addons/intelligence/app/encoders/__init__.py — full: One-line docstring file, read in the diff.
- addons/intelligence/app/encoders/_real.py — full: The new file was read in full in the diff.
- addons/intelligence/app/encoders/build.py — full: The new file was read in full in the diff.
- addons/intelligence/app/encoders/probes.py — full: The new file was read in full in the diff.
- addons/intelligence/app/encoders/runner.py — full: The new file was read in full in the diff, and lines 300-528 were read on disk.
- addons/intelligence/app/encoders/store.py — full: The new file was read in full in the diff.
- addons/intelligence/app/encoders/text.py — full: The new file was read in full in the diff.
- addons/intelligence/app/main.py — partial: The two hunks (task start and cancel at shutdown) were read in the diff, and the start site by grep on disk. The rest of lifespan was not read.
- addons/intelligence/app/workers/embedder.py — full: The whole file (lines 1-318) was read on disk.
- addons/intelligence/requirements.txt — full: The pin changes were read in the diff.
- addons/intelligence/scripts/check-coverage-population.py — partial: Only the changed NOT_MEASURED hunk was read in the diff.
- addons/intelligence/search-config.yml.example — full: The changed hunk was read in the diff.

Test files:
- addons/intelligence/tests/conftest.py — partial: Only the stub-list hunk was read in the diff, plus a grep for encoder state on disk.
- addons/intelligence/tests/onnx_encoder_doubles.py — partial: Read in the diff. I read the fakes and the world fixture's snapshot and restore logic and did not trace every helper.
- addons/intelligence/tests/test_listing_call_inventory.py — full: The one-line hunk was read in the diff.
- addons/intelligence/tests/test_spec_addon_221_config.py — full: The whole file was read in the diff, including the new mixed-case parameters.
- addons/intelligence/tests/test_spec_addon_221_encode.py — partial: Read in the diff; the new R4 test at the end was read closely and the other tests skimmed.
- addons/intelligence/tests/test_spec_addon_221_import_hygiene.py — full: The whole file was read in the diff, including the new isolated environment.
- addons/intelligence/tests/test_spec_addon_221_padded_tokenizer.py — full: The whole file was read in the diff.
- addons/intelligence/tests/test_spec_addon_221_runner.py — partial: Read in the diff; I read the test names and the gate, no-retry and shutdown cases and did not read every body.

## Unspecified behavior, recorded

- claude-read: `embed_texts` retries itself recursively when `_ensure_loaded` returns None, with no depth guard.
  - F0 × I5 = 0, claude-read: It is reachable only if the configured text model changes after an ONNX session for another model was created, which frozen settings prevent; the user would see a RecursionError on an embedding call.
  - F0 × I6 = 0, claude-verify: Needs the text model to change inside a running process (A to B to A); the override takes effect only after a restart, so the user would see a RecursionError on an embed call only in a hypothetical case outside normal use.
- claude-read: An installed artifact whose child-reported `dim` differs from the static table is deleted and rebuilt at every start, because the status file is removed at install (carried over from r6 R5).
  - F0 × I3 = 0, claude-read: It needs an upstream model dimension change; the user sees repeated builds of about 10 seconds and the torch path.
  - F1 × I3 = 3, claude-verify: Only happens if the static TEXT_MODEL_DIMS entry disagrees with the dim the child reports. With the current table the dims match the models, but if one ever differs, every start rebuilds the artifact for minutes of CPU (store.py:238-240, runner.py:339, :378) and the encoder stays on torch, with only log lines to show it.
- claude-verify: _install (runner.py:297-348) does not compare the child-reported dim with the static table before os.replace. A mismatching artifact is installed, its status file is deleted, and the next start finds it invalid and rebuilds it.
  - F1 × I3 = 3, claude-verify: Needs a table entry that disagrees with the real model dimension; the user sees repeated rebuild CPU use at each start and torch fallback.
  - single-scored

## Findings

A: 0
B: 2
C: 0

### claude-read:R1 — bucket B, INFO, open

Claim: The R4 fix makes `embed_texts` and `_ensure_loaded` call each other. `_ensure_loaded` returns None whenever the state is `ready` or `onnx`, and `embed_texts` then calls itself. If `_get_onnx_encoder` returns None while the state stays `onnx` (the `_onnx_model != model_name` branch at embedder.py:121-124), the recursion never ends.
Impact: Not reachable in ordinary use. It needs `models.text_embedding` to differ from the model whose session is held, and settings are frozen after startup, so only a test or a future hot reload can get there. If reached, the call ends in RecursionError instead of falling back to torch.
Evidence: app/workers/embedder.py:121-124 returns None with the state left at `onnx`; :203-204 `_onnx_artifact_taken_over()` is true for `onnx`, so `_ensure_loaded` returns None; :273-274 `return embed_texts(texts)`.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Have `_onnx_artifact_taken_over` also require `_onnx_session is not None and _onnx_model == model_name` when the state is `onnx`, or do the retry once instead of by recursion.

</details>

### claude-read:R2 — bucket B, INFO, open

Claim: The R6 hygiene-test fix isolates the environment (data dir, db path, HF offline) for the accepted run only. That run still asserts only that three error strings are absent, so a child that crashes after argument parsing and imports still passes.
Impact: The risk that the test touches the real model cache is removed. The test is still a weak guard for the child's entry point, and the `--part text` acceptance is not pinned by an exit code or an outcome line.
Evidence: tests/test_spec_addon_221_import_hygiene.py:69-95: `isolated` env is passed to `accepted` only; the asserts are three `not in accepted.stderr` checks.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

## Not verified

- claude-read: I did not run any code or test. I did not check that the new R4 test fails on the old code except by reading it.
- claude-read: I did not check numeric agreement with real onnxruntime, tokenizers or torch (I1, I2, I3), or I10.
- claude-read: I read the tests only partly: the R4 test, the config test and the hygiene test in full, and the others from the diff text. I did not trace every helper in onnx_encoder_doubles.py.
- claude-read: I did not read app/workers/clip.py, because the SigLIP part belongs to phase 222 and is not in this diff.
- claude-read: I did not verify the sibling copies of check-coverage-population.py, or the owner approval the NOT_MEASURED comment claims.
- claude-read: I did not check how `_export_transformer` behaves across torch versions or for models near the 2 GB protobuf limit.
- claude-verify: I did not execute any code or tests, so the recursion was traced by reading, not reproduced.
- claude-verify: I did not read build.py in full (the child's dim handling after line 164) or the rest of runner.py (lines 459 onward).
- claude-verify: I did not check the concurrency (I3b) and import-hygiene (I10) invariants against the real libraries.
- claude-verify: I did not check whether any test monkeypatches the model name at runtime in a way that reaches the recursion.

TOTAL: 2 findings
