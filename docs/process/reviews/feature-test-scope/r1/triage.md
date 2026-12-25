# Triage: r1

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
- open finding claude-read:F3 is bucket A or BLOCKER
- open finding claude-deep:F1 is bucket A or BLOCKER
- open finding claude-deep:F2 is bucket A or BLOCKER
- open finding claude-deep:F3 is bucket A or BLOCKER

## Read coverage

Scope: full (ordinal 1)

Product files:
- .github/scripts/test-scope.sh — full: Read the whole file.
- .github/workflows/ci.yml — full: Read the whole file.
- scripts/process-gates/frontend.sh — full: Read the whole file.
- scripts/process-gates/select-tests.mjs — full: Read the whole file and compared the graph walk with vitest 3.2.4's own.; full: Read the whole file.

Test files:
- frontend/src/__tests__/gateTestSelection.test.ts — full: Read the whole file.
- tests/test_ci_test_scope.py — full: Read the whole file.
- tests/test_frontend_gate.py — full: Read the whole file.

## Needs a human

### unspecified_behavior

Note: When the pre-push hook runs in a linked worktree with GIT_DIR exported, the gate treats every addon commit as unavailable and runs the whole suite, even with no frontend change.
- claude-deep: When the pre-push hook runs in a linked worktree with GIT_DIR exported, the gate treats every addon commit as unavailable and runs the whole suite, even with no frontend change.
  - F5 × I3 = 15, claude-deep: Triggered by pushing from a linked worktree; the developer waits for the full vitest run (about 480 s) instead of a skip or a narrowed run. This is predicted from the code and git's hook environment, not observed.
  - F5 × I3 = 15, claude-verify: Each push from a linked worktree, which this project uses, runs the whole suite for about eight minutes even with no frontend change, but gives no wrong result.

### protected_path

Note: the change touches a protected path
Paths:
- scripts/process-gates/frontend.sh
- scripts/process-gates/select-tests.mjs

## Unspecified behavior, recorded

- claude-read: The gate writes two temporary files, the change list and the vitest JSON report, under TMPDIR and removes them on exit.
  - F5 × I1 = 5, claude-read: Triggered by each gate run; the developer sees nothing because the files are removed.
  - F5 × I1 = 5, claude-verify: Every gate run creates one or two small files in TMPDIR and an EXIT trap removes them, so the developer sees nothing.
- claude-read: When the selector returns an empty list of files, the gate runs the whole suite.
  - F0 × I1 = 0, claude-read: It needs a tree with no disk-reading test, which this repository never is, and would only cost time.
  - F0 × I2 = 0, claude-verify: The disk-reading tests are always chosen, so an empty list has no ordinary trigger, and the result would only be a slower full run.
- claude-read: Vitest treats the chosen paths as substring filters, so test files that were not chosen can also run and the printed count can be lower than the number that ran.
  - F1 × I1 = 1, claude-read: Triggered when one test path is contained in another; the developer sees a slightly longer run.
  - F1 × I1 = 1, claude-verify: It needs a chosen path that is a substring of another test's path, such as x.test.ts beside x.test.tsx, and only runs an extra test.
- claude-deep: A branch that only removes an addon submodule is reported as skipped by the frontend gate.
  - F0 × I4 = 0, claude-deep: Triggered by dropping an addon, which happens less than a few times a year; the developer sees a passing push and then a CI failure in core tests that import the addon.
  - F1 × I5 = 5, claude-verify: Removing an addon submodule is rare; the gate then reports skipped although core tests or types may be broken, and the pull request's full CI finds it before merge.
- claude-deep: When the selector returns an empty list, the gate runs the whole suite instead of running no tests.
  - F0 × I1 = 0, claude-deep: It needs a repository with no disk-reading test, which is not the case here; the only effect would be a longer run.
  - F0 × I2 = 0, claude-verify: The disk-reading tests are always chosen, so an empty list has no ordinary trigger, and the result would only be a slower full run.

## Findings

A: 5
B: 5
C: 0

### claude-deep:F1 — bucket A, LOW, open

Claim: The selector does not notice an unresolved import written with the `@/` alias, so it returns a narrowed list from a module graph that is incomplete.
Impact: The gate reports `running <N> test files` although part of the graph is missing, and tests reachable only through the missing module are left out without a word. The gate's own `tsc --noEmit` normally still reports the broken import, and CI runs the full suite, so the lasting harm is small.
Evidence: scripts/process-gates/select-tests.mjs:97-104 throws only when the missing dependency starts with `.` or with `/` but not `/@`; otherwise it returns silently. In Vite 6 server-mode import analysis, an unresolved alias keeps the raw specifier (vite/dist/node/chunks/dep-Cohbwjf9.js:40820-40822 returns `[url, null]`; 42357-42360 sets noResolved), and vite-node transforms .ts/.tsx/.json in ssr mode (vite-node/dist/server.mjs:311-317). The dependency is therefore the literal `@/lib/missing`, which matches neither prefix. The alias form is used throughout frontend/src. The I9 test covers only a relative path: frontend/src/__tests__/gateTestSelection.test.ts:195 uses `./missing`.
Repro: By reading, not executed: in the I9 case of gateTestSelection.test.ts, change the broken module's text to import "@/missing" instead of "./missing". Expected by I9: `{everything: ...}`. Predicted from the code: `{files: HEALTHY_FILES}`.
Introduced: introduced
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> Also treat a missing dependency that starts with `@/` (the configured alias) as unresolved and throw. Add an alias row to the I9 test.

</details>

### claude-deep:F2 — bucket A, LOW, open

Claim: Removing an addon submodule deletes every file under that addon's frontend/, but the gate records none of those deletions.
Impact: A branch that only removes an addon is reported as `skipped, no change`, and a branch that also touches frontend/ gets a narrowed run, although core tests import addon modules and break. The failure first appears in CI.
Evidence: scripts/process-gates/frontend.sh:59-62 enumerates addons only from the current .gitmodules, so an addon present at the merge base but removed since is never visited. The root diff then holds only `D addons/<name>` and `M .gitmodules`, which the check at line 119 (`frontend/` prefix) does not match and select-tests.mjs:42 does not treat as a frontend deletion. A core test that depends on an addon module: frontend/src/components/videoapp/__tests__/VideoCard.compat.test.tsx:14 imports `@/addons/media_import/ChannelVideos`. No test in tests/test_frontend_gate.py removes an addon.
Repro: By reading, not executed: in the Repo fixture of tests/test_frontend_gate.py, delete the addon directory and its .gitmodules entry, commit, change frontend/src/lib/leaf.ts and run the gate. The selector's input contains no `D frontend/src/addons/alpha/Page.tsx`, so the run is narrowed.
Introduced: introduced
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> Also read the addon paths from `.gitmodules` at the merge base, and set full_reason when one of them is no longer listed.

</details>

### claude-deep:F3 — bucket A, LOW, open

Claim: No test covers a failing vitest run on the whole-suite branch of the gate.
Impact: If the exit check on that branch were lost, a red full suite would let the gate script exit 0 once tsc and eslint pass. The full-suite branch is the one used for the riskiest changes (lockfile, vitest config, test setup, deletions). The current code is correct; the gap is in the test. The expect_regex in process/gates.conf is a partial second guard.
Evidence: scripts/process-gates/frontend.sh:198 has `pnpm exec vitest run || exit 1`. The only test that makes vitest fail, tests/test_frontend_gate.py:344-349, changes an addon file with the default stub selection and so takes the narrowed branch (line 241). Every full-run test goes through _assert_ran_everything, which stubs no failure and asserts exit code 0 (tests/test_frontend_gate.py:170-180).
Repro: Mutation by reading, not executed: remove `|| exit 1` from frontend.sh:198. No test in tests/test_frontend_gate.py is predicted to fail.
Introduced: introduced
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> Parametrize test_a_failing_tool_fails_the_gate_for_an_addon_change over a narrowed run and one with FRONTEND_GATE_FULL=1.

</details>

### claude-read:F2 — bucket A, LOW, open

Claim: An addon that the change removes from .gitmodules is never examined, so the deletion of all its frontend files is not seen by the gate.
Impact: Removing or renaming an addon submodule without another frontend/ change prints `frontend-gate: skipped`. Together with a frontend/ change it runs a narrowed selection instead of the whole suite, so tests that import the removed addon's modules can fail for the first time in CI.
Evidence: scripts/process-gates/frontend.sh:60 lists addons only from the working tree's .gitmodules. For a removed addon the root diff yields only `D addons/<name>` and `M .gitmodules`, which match neither the skip grep at line 119 (`frontend/`) nor any trigger in scripts/process-gates/select-tests.mjs:29-44. Core tests import addon modules directly, for example frontend/src/components/videoapp/__tests__/VideoCard.compat.test.tsx:14. No case in tests/test_frontend_gate.py removes an addon.
Repro: not_reproduced (read only). Expected steps: `git rm addons/media_import`, commit, edit one leaf module under frontend/src/lib, run the gate; it narrows instead of printing `running everything`.
Introduced: introduced
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> Also read the addon paths from `$mb:.gitmodules`, and set full_reason when a path present there is missing from the working tree.

</details>

### claude-read:F3 — bucket A, LOW, open

Claim: The selector ignores an import that does not resolve when it is written with the `@/` alias, and narrows from an incomplete module graph.
Impact: The gate reports a narrowed run although part of the graph could not be built, so a test broken by such an import may not be chosen. In most cases `tsc --noEmit` still fails the gate for the same import, which limits what gets through.
Evidence: scripts/process-gates/select-tests.mjs:97-104 throws only when the dependency starts with `.` or with `/` but not `/@`; any other missing dependency returns silently. In SSR, Vite's import analysis returns the original specifier for an unresolved alias (`if (!resolved || resolved.meta?.["vite:alias"]?.noResolved) { if (ssr) return [url, null]`, frontend/node_modules/vite/dist/node/chunks/dep-D4NMHUTW.js:40498-40501), so `@/lib/missing` stays `@/lib/missing` and takes the silent path. frontend/src/__tests__/gateTestSelection.test.ts:195 covers only `./missing`.
Repro: not_reproduced (read only). Expected steps: in the test's small tree, set broken.ts to `import "@/missing";`; selectTests returns `files` instead of `everything`.
Introduced: introduced
Reviewer bucket: A | Author bucket: 

<details><summary>Proposed fix</summary>

> Treat a missing dependency that starts with `@/` as unresolved too, and add that case to the I9 test table.

</details>

### claude-deep:F4 — bucket B, MEDIUM, open

Claim: The gate probes addon repositories with `git -C` without clearing the repository-local git environment, so when GIT_DIR is exported to the pre-push hook the probes read the superproject instead of the addon.
Impact: Git exports GIT_DIR to hooks when the push comes from a linked worktree, which is how this checkout is set up. Every addon's pinned commit then looks unavailable and each push from a worktree runs the whole vitest suite, including pushes that touch no frontend file and were skipped before this change. The gate errs toward running tests, so no failure is hidden, but the saving is lost in the gate's main use.
Evidence: scripts/process-gates/frontend.sh:69 runs `git -C "$addon_path" cat-file -e "$old^{commit}"`, and a failure sets full_reason at line 70; the skip at line 118 requires full_reason to be empty. The hook reaches it through .githooks/pre-push:42 and scripts/process/precheck.sh:159, and no script under scripts/ or .githooks/ mentions GIT_DIR or unsets GIT_ variables. This checkout's .git is a file pointing at .git/worktrees/video_share-test-scope, and the main repository sets hooksPath = .githooks. tests/test_frontend_gate.py:97-101 strips every GIT_ variable, so the tests cannot see this; decisions.md records a run of the gate but not one through the hook.
Repro: Not executed. From a linked worktree with initialised addons and no frontend change, run `GIT_DIR="$(git rev-parse --absolute-git-dir)" bash scripts/process-gates/frontend.sh`. Predicted: `frontend-gate: running everything, addon intelligence commit ... is not available` instead of the skip line.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Near the top of frontend.sh, after `cd "$root"`, run `unset $(git rev-parse --local-env-vars)`, and add a gate test that sets GIT_DIR.

</details>

### claude-read:F1 — bucket B, MEDIUM, open

Claim: When the gate runs from the pre-push hook of a linked git worktree, the inherited GIT_DIR makes every `git -C addons/<name>` command read the core repository, so every addon commit looks unavailable and the gate runs the whole suite.
Impact: Every push from a linked worktree, including one that touches only docs or backend, runs setup-addons, the whole vitest suite (about 480 s by the spec's own measure), tsc and eslint. Before this change such a push printed `frontend-gate: skipped`, and the narrowing never takes effect for those pushes.
Evidence: scripts/process-gates/frontend.sh:69 runs `git -C "$addon_path" cat-file -e "$old^{commit}"` (and lines 76 and 97 run diff and ls-files) without clearing GIT_DIR. Neither .githooks/pre-push:42 nor scripts/process/precheck.sh:159 clears it. Git exports GIT_DIR to hooks when the git directory is not the plain `.git`, which is the case in a linked worktree; this checkout is one (its .git file holds `gitdir: /Users/libre/Sources/video_share/.git/worktrees/video_share-test-scope`). The addon's pinned commit does not exist in the core object store, so line 70 sets full_reason, and line 118 then bypasses the skip check. tests/test_frontend_gate.py:100 strips every GIT_* variable, so no test sees it.
Repro: not_reproduced (read only). Expected steps: in a linked worktree with initialized addons and a docs-only commit, run `GIT_DIR="$(git rev-parse --absolute-git-dir)" bash scripts/process-gates/frontend.sh`; it should print `running everything, addon intelligence commit ... is not available`, while the same command without GIT_DIR prints the skip line.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Unset the repository-local variables before the addon commands, for example `unset $(git rev-parse --local-env-vars)` once root is known and the script has changed to it, and add a gate test that sets GIT_DIR.

</details>

### claude-read:F4 — bucket B, MEDIUM, open

Claim: No test fails if the selector's command form stops recognizing the `D` status, which is the only way the real gate reports a deleted module.
Impact: A later edit could make the gate narrow after a module is deleted or renamed, and the suite would stay green.
Evidence: scripts/process-gates/select-tests.mjs:184 computes `deleted: line.slice(0, tab) === "D"`. The only test of the command form, frontend/src/__tests__/gateTestSelection.test.ts:185-190, sends `D` for `frontend/src/gone.test.ts`, a deleted test file, whose result is the same with deleted true or false. The deletion triggers at lines 151-154 call selectTests directly with objects, and tests/test_frontend_gate.py:245-281 replaces the selector with a stub.
Repro: Mutation reasoned by reading, not executed: change line 184 to `deleted: false`; every existing test should still pass, while `D\tfrontend/src/lib/x.ts` on stdin no longer yields `everything`.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Add a command-form case that sends `D\tfrontend/src/lib/gone.ts` and expects `everything`.

</details>

### claude-read:F5 — bucket B, MEDIUM, open

Claim: No test fails if a vitest failure in the run-everything branch stops failing the gate.
Impact: A later edit could let a red full run pass the pre-push gate whenever tsc and eslint are green. The expect_regex in process/gates.conf would not catch it when the summary has the form `Tests  N passed`, nor for a file that fails to load.
Evidence: scripts/process-gates/frontend.sh:198 holds `pnpm exec vitest run || exit 1`. tests/test_frontend_gate.py:343-349 sets STUB_FAIL only with the default narrowed selection, and every case that goes through _assert_ran_everything (lines 170-180) leaves STUB_FAIL empty and expects exit code 0.
Repro: Mutation reasoned by reading, not executed: remove `|| exit 1` from line 198; every existing test should still pass.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Parametrize the failing-tool test over a narrowed run and a FRONTEND_GATE_FULL=1 run.

</details>

### claude-deep:F5 — bucket B, INFO, open

Claim: The `bootstrap` CI job and the documented local `pytest tests` command now need Node on PATH, a place the touch-point list does not name.
Impact: Someone following the documented bare-interpreter instructions without Node sees most of tests/test_frontend_gate.py fail. In CI the job relies on the Node preinstalled on ubuntu-latest, since it has no setup-node step.
Evidence: tests/test_frontend_gate.py runs the real frontend.sh, which calls `node` at scripts/process-gates/frontend.sh:127, 134, 135 and 206. .github/workflows/ci.yml:529-546 (`bootstrap`) sets up only Python. docs/developer-guide/testing.md:81-88 says these tests run on a bare interpreter with pytest and PyYAML.
Repro: not_reproduced
Introduced: introduced
Reviewer bucket: B | Author bucket: 

## Not verified

- claude-deep: Nothing was executed: no test, mutation, gate run or CI run. Every repro is a prediction from reading.
- claude-deep: This worktree has no frontend/node_modules. Vitest, vite-node and Vite behavior was read in a sibling checkout with vitest 3.2.7, while the lockfile pins 3.2.4.
- claude-deep: That git exports GIT_DIR to a pre-push hook in a linked worktree is from knowledge of git, not observed here (F4).
- claude-deep: How GitHub reports the skipped backend job and the addon backend checks to branch protection.
- claude-deep: The live branch-protection settings on develop.
- claude-deep: The duration of the scope job and of the new vitest test in CI.
- claude-deep: The .claude/rules files and the full documentation pages were not read beyond the diff and the sections cited.
- claude-read: No command was run: neither the tests, the gate, the selector nor any mutation was executed.
- claude-read: How GitHub reports the skipped backend job and the addon matrix jobs with skipped steps to branch protection (I5); decisions.md records this as pending.
- claude-read: That git exports GIT_DIR to the pre-push hook in this worktree with the installed git version; F1 rests on git's documented behavior.
- claude-read: Whether the module graph build fits the 300 s test timeout on CI runners and in the addon repositories' CI.
- claude-read: The actual required checks configured on develop.
- claude-verify: No command was run: all confirmations are code traces, and neither the gate, the hook nor any test was executed.
- claude-verify: GIT_DIR was not observed in a real pre-push run from this worktree; the export is taken from githooks(5).
- claude-verify: The core object store was not searched for the addons' pinned commits; separate module git directories were seen and no alternates file was found.
- claude-verify: Whether the ubuntu-latest runner image currently provides Node on PATH.
- claude-verify: How GitHub reports the skipped backend job and the addon backend checks on a real pull request.
- claude-verify: The checked-out files were assumed to match the commit under review, as the git status snapshot shows only untracked review files.

TOTAL: 10 findings
