# Triage: r2

## Trajectory

This run:
- claude-deep: There is only one round of code fixes so far (70697cb90; d1003dbd5 is titled as recording the review, and no diff for it was shown), so no round repeats an addition made by an earlier fix round. This round adds one more source of the whole-suite fallback (a removed addon), one more prefix to the selector's list of unresolved specifiers, and one reset of the git environment. It removes no branch or state. The prefix list is the one place that would look patched if another round extended it.
- claude-read: This is the first fix round, so no earlier fix round exists to repeat. Commit 70697cb90 adds two branches: a check for addons removed since the merge base, and an `@/` prefix in the selector's list of unresolved imports. It also removes a source of wrong state by clearing git's inherited variables, without a branch. The rest is tests and one sentence of documentation; d1003dbd5 only records the review. The added branches answer separate findings and do not build on each other, so the design is not being patched so far. The one place to watch is the prefix list for unresolved imports, which grows by enumeration: another prefix added there in a later round would be the repeating pattern.

Earlier runs:
- none

C findings so far: 0

## Verdict

Verdict: HUMAN_REVIEW_REQUIRED

Reasons:
- protected_path

## Read coverage

Scope: full (ordinal 2)

Product files:
- .github/scripts/test-scope.sh — full: Read the whole file.
- .github/workflows/ci.yml — full: Read the whole file.
- scripts/process-gates/frontend.sh — full: Read the whole file.
- scripts/process-gates/select-tests.mjs — full: Read the whole file.

Test files:
- frontend/src/__tests__/gateTestSelection.test.ts — full: Read the whole file.
- tests/test_ci_test_scope.py — full: Read the whole file.
- tests/test_frontend_gate.py — full: Read the whole file.

## Needs a human

### protected_path

Note: the change touches a protected path
Paths:
- scripts/process-gates/frontend.sh
- scripts/process-gates/select-tests.mjs

## Unspecified behavior, recorded

- claude-read: Removing or moving an addon in .gitmodules runs the whole suite even when that addon had no frontend/ directory.
  - F0 × I1 = 0, claude-read: Triggered by removing a backend-only addon, which is very rare; the developer only waits longer.
  - F0 × I2 = 0, claude-verify: It needs the removal or move of an addon without a frontend directory, and all four current addons have one; the developer would only see a slower full run.
- claude-read: Vitest treats the chosen paths as substring filters, so a test file that was not chosen can also run.
  - F1 × I1 = 1, claude-read: Triggered when one test path is contained in another; the developer sees a slightly longer run.
  - F1 × I1 = 1, claude-verify: It needs a chosen path that is a substring of another test's path, such as x.test.ts beside x.test.tsx, and the developer only sees an extra test run.
- claude-read: When the selector returns an empty list, the gate runs the whole suite.
  - F0 × I1 = 0, claude-read: It needs a tree with no disk-reading test, which this repository is not; it would only cost time.
  - F0 × I2 = 0, claude-verify: The disk-reading tests are always chosen, so an empty list has no ordinary trigger, and the developer would only see a slower full run.
- claude-deep: Removing or moving any addon submodule runs the whole suite, even when that addon had no frontend directory and nothing under a frontend changed.
  - F0 × I2 = 0, claude-deep: Triggered by removing or moving an addon, which is rarer than a few times a year; the developer only waits for a longer run.
  - F0 × I2 = 0, claude-verify: It needs the removal or move of an addon without a frontend directory, and all four current addons have one; the developer would only see a slower full run.
- claude-deep: An import of a package that is not installed does not trigger the whole suite; the selection is narrowed as usual.
  - F1 × I2 = 2, claude-deep: Triggered by a mistyped or uninstalled package import; the developer still sees the failure from tsc in the same gate run.
  - F1 × I3 = 3, claude-verify: Triggered when node_modules lags behind a dependency added on the base branch; tests that import the missing package may be left out of the narrowed run, but the gate's full tsc run normally reports the missing module.

## Findings

A: 0
B: 2
C: 0

### claude-deep:F1 — bucket B, LOW, open

Claim: The removed-addon test only removes the repository's sole addon, so no test fails if the gate stops comparing individual addon paths and only notices when no addon is left.
Impact: A later edit to that comparison could let the removal of one addon out of several be skipped or narrowed locally, while the test stays green. The current code is correct, and the pull request's full CI run is a second guard.
Evidence: scripts/process-gates/frontend.sh:65 compares each addon path from the merge base with the current list using `grep -qxF "$addon_path"`. tests/test_frontend_gate.py:343-347 empties .gitmodules completely, and the fixture (lines 82-85) has only the addon `alpha`. The real .gitmodules lists four addons, so a real removal leaves others behind.
Repro: Mutation by reading, not executed: replace `grep -qxF "$addon_path"` with `grep -q .` at frontend.sh:65. With .gitmodules empty the pipeline still fails, so the test still passes; with one of two addons removed the removal would go unnoticed.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Give that test a second addon entry in .gitmodules that stays after `alpha` is removed.

</details>

### claude-read:F1 — bucket B, INFO, open

Claim: The selector still ignores an unresolved import written as a bare specifier, such as a package that is not installed, and returns a narrowed list.
Impact: With stale node_modules or a misspelled package name, the gate prints a narrowed run instead of `running everything`. Little is lost: a missing package leads to no module of this repository, so no path to a changed file disappears, and `tsc --noEmit` normally reports the same import.
Evidence: scripts/process-gates/select-tests.mjs:97-105 throws only when the missing dependency starts with `.`, `@/`, or `/` without `/@`; any other missing dependency returns silently. The r1 review showed that Vite's SSR import analysis keeps an unresolved specifier as written. The rows at frontend/src/__tests__/gateTestSelection.test.ts:199-203 cover a syntax error, `./missing` and `@/missing`, not a bare name.
Repro: not_reproduced (read only). Expected steps: add a row whose broken.ts is `import "missing-package";`; selectTests is predicted to return `files` instead of `everything`.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> None needed. If strictness is wanted, treat a missing dependency that is neither a Node builtin nor a virtual id as unresolved.

</details>

## Not verified

- claude-deep: Nothing was executed: no test, mutation, gate, hook or CI run. All results are predictions from reading.
- claude-deep: The gate through a real pre-push from a linked worktree was not observed.
- claude-deep: How GitHub reports the skipped backend job and the addon jobs with skipped steps to branch protection; decisions.md records it as pending.
- claude-deep: The live required checks on develop.
- claude-deep: That the narrowed selection in this repository still succeeds with the new `@/` rule and all addons checked out; the existing real-graph test would show it.
- claude-deep: The duration of the module-graph tests on CI runners and in the addon repositories.
- claude-deep: The .claude/rules files and workflow.md were not read.
- claude-read: No command was run: no test, gate, selector or mutation was executed, and every predicted test result comes from reading.
- claude-read: The real pre-push hook was not observed in this linked worktree.
- claude-read: This worktree has no frontend/node_modules, so the Vite and vite-node behavior behind F1 and the alias fix is taken from the r1 record.
- claude-read: How GitHub reports the skipped backend job and the addon backend checks to branch protection; decisions.md records this as pending.
- claude-read: Whether the module graph build fits the 300 s timeout on CI runners and in the addon repositories' CI.
- claude-read: The required checks actually configured on develop.
- claude-verify: No command was run: both confirmations are code traces, and no test, mutant or gate run was executed.
- claude-verify: The vitest plugin layer was not read for a resolver that would change how a bare specifier is handled.
- claude-verify: The checked-out files were assumed to match commit d1003dbd5, as the git status snapshot shows only untracked review files.
- claude-verify: How GitHub reports the skipped backend job and the addon backend checks on a real pull request (I5).
- claude-verify: The live required checks configured on develop.

TOTAL: 2 findings
