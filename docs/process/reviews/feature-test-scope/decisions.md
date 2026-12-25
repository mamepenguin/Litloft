spec: docs/specs/test-scope.md

ran_in_app: not-applicable
at: da411fb68
by: agent
evidence: The change touches CI, the local gate and developer documentation; nothing a Litloft user can observe changes. Exercised outside the app: the real gate on this branch chose 137 of 1085 test files, all passed, and took 98 s with tsc and eslint (480 s for vitest alone before). For four single-file changes (format.ts, api.ts, FileCard.tsx, FolderToolbar.tsx) the selector chose every file `vitest list --changed` chose. Pending until the branch is pushed: how GitHub reports the skipped backend job and the addon backend checks, checked with a throwaway docs-only pull request against this branch before the merge.

Protected paths: `scripts/process-gates/frontend.sh` and `scripts/process-gates/select-tests.mjs` are named in the approved spec's Touch points; the human approved the spec, that edit included, on 2026-12-25.

author_resolutions:
- claude-read:F1 / claude-deep:F4 fix: reproduced (with GIT_DIR exported, the pinned addon commit is not found in this worktree); the gate clears git's repository variables, and a run with GIT_DIR exported now chooses 137 files.
- claude-read:F2 / claude-deep:F2 fix: reproduced by a new gate test; a removed addon runs everything.
- claude-read:F3 / claude-deep:F1 fix: reproduced by a new row; a missing `@/` import runs everything.
- claude-read:F4 fix: new command-form case; it fails when the selector ignores `D`.
- claude-read:F5 / claude-deep:F3 fix: the failing-tool test also covers the whole-suite run; it fails when that branch ignores vitest's exit code.
- claude-deep:F5 fix: testing.md says the gate's tests need `node`; the CI runner image ships it.
- claude-read:1 accept: temporary files are removed on exit.
- claude-read:2 / claude-deep:3 accept: an empty selection cannot arise while disk-reading tests exist, and running everything is the safe side.
- claude-read:3 accept: an extra test file may run; none is left out.

- r2 claude-deep:F1 accept: the code is correct; removing an addon is rare and the pull request's full run is the second guard.
- r2 claude-read:F1 accept: `tsc` in the same gate run normally reports a missing package.
- r2 unspecified behavior accept: each entry only costs a longer run, or is reported by `tsc`.

decision: ship. On 2026-12-26 the human answered "進めて" to the question whether to accept the two remaining findings and ship this branch, the two protected files included, after a throwaway docs-only pull request shows the required checks report.
