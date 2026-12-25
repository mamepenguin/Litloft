spec: docs/specs/test-scope.md

ran_in_app: not-applicable
at: da411fb68
by: agent
evidence: The change touches CI, the local gate and developer documentation; nothing a Litloft user can observe changes. Exercised outside the app: the real gate on this branch chose 137 of 1085 test files, all passed, and took 98 s with tsc and eslint (480 s for vitest alone before). For four single-file changes (format.ts, api.ts, FileCard.tsx, FolderToolbar.tsx) the selector chose every file `vitest list --changed` chose. Pending until the branch is pushed: how GitHub reports the skipped backend job and the addon backend checks, checked with a throwaway docs-only pull request against this branch before the merge.

decision:
