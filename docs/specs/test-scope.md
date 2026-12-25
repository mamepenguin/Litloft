# Run only the tests a change can affect

SPEC-ID: SPEC-CORE-221
SPEC-ID: SPEC-CORE-222

Approval: sha256:7d52256a158dc7be870379dafb4cbdebc0bc83963f09e416e03236c3fff255a6 Yuichi Senga 2026-12-25

## Summary

For the developer and the agents working on Litloft. SPEC-CORE-221: on a pull request, CI
skips the backend pytest job and the two addon backend jobs when every changed path is one
that cannot reach them. SPEC-CORE-222: the local frontend gate runs the vitest files the
change can affect instead of all of them. CI still runs the whole vitest suite on every pull request, and everything on
every push to `develop` and `main`.

Measured at design time: the backend job is the slowest in CI (720 to 1106 s; the next
slowest job takes 562 to 750 s), and 40 of the last 60 merged pull requests touched only
paths that cannot reach it. The local gate's vitest run takes 480 s on the developer's Mac
and runs before every push that
touches the frontend.

## Required items

### 1. Normal flow

**CI (SPEC-CORE-221)**

1. A new job, id `scope`, name `test scope`, runs first. On `pull_request` it checks out
   the merge commit with `fetch-depth: 2` and lists the paths that differ between
   `HEAD^1` (the base) and `HEAD`, with renames shown as a delete and an add. The list goes
   to a file; if git fails, the job prints `run` for both values and does not judge a
   partial list.
2. It passes the list to `.github/scripts/test-scope.sh`, which reads paths on stdin, one
   per line, and prints two lines for `$GITHUB_OUTPUT`: `backend=run|skip` and
   `addon_backends=run|skip`. A value is `skip` only when the list is not empty and every
   path is in that value's unreachable list:

   | Path | `backend` | `addon_backends` |
   |---|---|---|
   | under `frontend/`, `docs/`, `mcp-server/`, `ios/` | unreachable | unreachable |
   | `addons/intelligence`, `addons/knowledge` (and paths under them) | unreachable | unreachable |
   | any other path at or under `addons/` | unreachable | reachable |
   | anything else, `.github/` included | reachable | reachable |

3. The `backend` job has `needs: scope` and
   `if: ${{ !cancelled() && !(needs.scope.result == 'success' && needs.scope.outputs.backend == 'skip') }}`.
   A job skipped by its own `if` reports success to a required check.
4. The `addon-backends` job has `needs: scope` and `if: ${{ !cancelled() }}`, and each of
   its steps has
   `if: ${{ !(needs.scope.result == 'success' && needs.scope.outputs.addon_backends == 'skip') }}`,
   which still stops after a failed step. It is a matrix:
   a matrix job skipped as a whole does not report its expanded names, and the required
   checks `addon backend (cloud-sync)` and `addon backend (media_import)` would wait forever.
5. On `push` and `workflow_dispatch` the `scope` job prints `run` for both without reading
   a diff.
6. Every other job is unchanged and has no dependency on `scope`.

**Local gate (SPEC-CORE-222)**, `scripts/process-gates/frontend.sh`:

1. The changed paths are those since the merge base with `base_ref`, plus uncommitted and
   untracked files, as today. For each addon whose pointer moved or whose working tree is
   dirty, the changed files under that addon's `frontend/` are added, as
   `frontend/src/addons/<name>/…`.
2. With no changed path under `frontend/` and none from an addon's `frontend/`, the gate
   prints `frontend-gate: skipped, no change …` and exits 0, as today. This comes before
   every trigger of step 4, so a change to `setup-addons.sh` alone is skipped. The
   exception is an unresolved merge base or an unavailable addon commit, which runs the
   whole suite.
3. Otherwise it links the addons and merges the translations, as today, and chooses test
   files. A test file is one vitest collects under `frontend/vitest.config.ts`; a
   Playwright spec is not one. It chooses:
   - every changed test file that still exists;
   - every test file that imports a changed file, directly or through other modules, as
     vitest's module graph shows from the test file; a change under `messages-core/` or an
     addon's `messages/` also counts as a change to the generated `src/messages/*.json`;
   - every test file, core or addon, whose own text names `readFileSync`, `readdirSync`,
     `readFile(`, `execSync`, `execFileSync` or `spawnSync`, because imports do not show
     what those depend on. There are 136 at design time.
4. It runs the whole suite instead when `FRONTEND_GATE_FULL=1`, or when:
   - a changed path is `frontend/package.json`, `frontend/pnpm-lock.yaml`,
     `frontend/pnpm-workspace.yaml`, a `frontend/tsconfig*.json`,
     `frontend/vitest.config.ts`, `frontend/scripts/merge-addon-messages.mjs` or
     `setup-addons.sh`, or is under `frontend/patches/` or `frontend/src/test/`;
   - a file other than a test was deleted or renamed under `frontend/` or an addon's
     `frontend/`: the module graph holds only files that exist.
5. Before vitest starts it prints one line: `frontend-gate: running <N> test files` or
   `frontend-gate: running everything, <reason>`.
6. After vitest it compares the test files that ran with the ones it chose. If a chosen
   file did not run, the gate fails and names it.
7. `tsc --noEmit` and `pnpm lint` run over the whole frontend, as today.

`FRONTEND_GATE_FULL=1` does not override step 2.

### 2. Failure cases

- **The `scope` job fails, even after writing `skip`, or prints nothing.** The conditions
  need both a successful job and the value `skip`, so the backend tests run.
- **The diff cannot be read** (no `HEAD^1`, a git error). The job prints `run` for both.
- **A changed path has an unusual name** (non-ASCII, a space). Paths are listed unquoted;
  a name that matches no row means `run`.
- **A later edit makes the backend image copy a path listed as unreachable.** A test
  compares the `COPY` sources of `backend/Dockerfile.test` with the list and fails.
- **The merge base cannot be resolved, or an addon's old commit is not available
  locally.** The gate runs the whole suite.
- **The module graph cannot be built, in whole or in part** (a syntax error, an import that
  does not resolve). The gate runs the whole suite.
- **A test is affected in a way step 3 does not see.** Known cases: a change to a message
  or module that only `src/test/setup.ts` imports (it runs before every test); a test whose
  helper reads the file for it; an addon slot loaded through a templated `import()`. The
  local gate misses these, and the pull request's full vitest run finds them before merge.
- **An addon starts copying another unreachable path into its test image.** Later pull
  requests touching only that path skip the addon backend jobs wrongly; the push to
  `develop` runs them.

### 3. States

None. Neither CI nor the gate keeps anything between runs.

### 4. Data read and written

- CI reads the checkout; it writes `$GITHUB_OUTPUT` only.
- The gate reads the repository and the addon checkouts, and writes what it writes today:
  the link tree and the generated messages.
- No application data is touched.

### 5. External services

GitHub Actions, as today. No new call.

### 6. Authorization

None changes. `permissions: contents: read` stays. The required checks on `develop` stay
the same 16 names; `test scope` is not added, because its failure runs the tests.

### 7. Effect on existing features

- The backend and addon backend jobs start after `scope`, so a run that does not skip them
  ends later by that job's duration.
- The pre-push hook runs the gate through `precheck.sh`, unchanged. `/review` does not
  run it.
- `process/gates.conf` is unchanged: the skip line matches `^frontend-gate: skipped`, and
  a narrowed run always holds the disk-reading tests, so vitest prints a passed count.
- The addon repositories' CI runs core's vitest suite, so it runs the new
  `gateTestSelection.test.ts` too. It uses neither the gate nor `test-scope.sh`.

### 8. Error behavior

A failing test, type error or lint error fails the gate and the job as today. The `scope`
job's log lists the changed paths and the two values.

### 9. User-visible behavior

None for a Litloft user. The developer sees `backend (pytest in the test image)` as
skipped on most pull requests and green addon backend jobs with skipped steps. The local
gate's line naming what it ran shows when `frontend.sh` is run directly or the gate fails;
on a passing push, `precheck.sh` prints only `PASS frontend`, as today.

### 10. Non-functional

- The `scope` job installs nothing and is expected to finish in under 30 s.
- The local gate keeps vitest's `maxWorkers: 4`; nothing new runs in parallel on the
  developer's machine.
- No CI job is split further. Splitting costs 20 to 45 s of repeated setup per part, one
  more required check name each, and a place in the account's limit on concurrent jobs.

## Touch points

- `.github/workflows/ci.yml`: the new `scope` job; `needs` and `if` on `backend` and
  `addon-backends` (risk zone CRITICAL).
- `.github/scripts/test-scope.sh` (new; risk zone CRITICAL).
- `scripts/process-gates/frontend.sh` (protected; risk zone CRITICAL).
- `scripts/process-gates/select-tests.mjs` (new; protected; risk zone CRITICAL): given the
  changed paths, returns the test files to run, or the reason to run everything.
- `tests/test_ci_test_scope.py` (new): the script, the workflow wiring, the Dockerfile
  comparison.
- `tests/test_frontend_gate.py` (new): the gate's choice, with vitest, tsc and eslint
  replaced by stubs.
- `frontend/src/__tests__/gateTestSelection.test.ts` (new): calls `select-tests.mjs` on
  fixed lists of changed paths (a leaf module, an addon file, a message, a stylesheet, a
  test file) with the real module graph. It starts neither the gate nor a test run, and
  needs no git history.
- `docs/developer-guide/testing.md`: the introduction, `### Core jobs`,
  `### Branch protection` (every job except `test scope`) and `## Before you push`,
  `FRONTEND_GATE_FULL=1` included.
- `docs/process/PROJECT.md`: `## How to run the gates`.
- Read, not changed: `process/gates.conf`, `process/process.conf`,
  `backend/Dockerfile.test`, `frontend/vitest.config.ts`, `setup-addons.sh`.

Protected paths edited: `scripts/process-gates/frontend.sh` and the new
`scripts/process-gates/select-tests.mjs` (`process/protected-paths.conf`,
`scripts/process-gates/**`). No other protected path is edited.

## Invariants

I1. A pull request with at least one changed path outside the unreachable list of a value gets `run` for that value, wherever the path is in the list.
I2. An empty path list, a failed git command, a failed `scope` job (whatever it wrote) or an empty output leads to the backend and addon backend tests running.
I3. A push to `develop` or `main` runs every job and every step.
I4. No path that `backend/Dockerfile.test` copies is in the `backend` unreachable list.
I5. Every required check name on `develop` reports a result on every pull request, skipped tests included.
I6. The frontend jobs, `mcp-server`, `bootstrap` and `production images` run in full on every pull request.
I7. The local gate runs every changed vitest file, every vitest file whose module graph holds a changed file, addon files included, a change under `messages-core/` or an addon's `messages/` counting as a change to the generated `src/messages/*.json`, and every vitest file whose own text names one of the disk-reading functions of item 1.
I8. A vitest file the gate chose and vitest did not run fails the gate.
I9. When the gate cannot determine what changed or which tests it affects, it runs the whole suite.
I10. A failing vitest, `tsc` or eslint run fails the gate.
I11. When step 2 does not skip the gate, it runs the whole suite if `FRONTEND_GATE_FULL=1`, if a path listed in item 1 step 4 changed, or if a file other than a test was deleted or renamed under `frontend/` or an addon's `frontend/`.

## Revises

SPEC-CORE-149 I7. After merge, the required checks on `develop` are exactly the names of the jobs `ci.yml` runs on a pull request, except `test scope`, which is not required.

## Checked, no action

- **Skipping the browser and shuffled jobs on backend-only changes.** They read nothing
  outside the frontend and the addons, but only 2 of the last 60 pull requests would have
  skipped them, and the component job is a matrix whose steps SPEC-CORE-149 keeps free of
  `if`.
- **Skipping the production images on docs-only changes.** 1 of 60.
- **Skipping the frontend vitest jobs on backend or docs changes.** Tests there read
  `backend/app/routers/drives.py`, `backend/tests/fixtures/` and `docs/`.
- **`mcp-server` and `bootstrap`.** 15 to 30 s each.
- **A workflow-level `paths` filter.** A workflow that does not start leaves its required
  checks pending, and the pull request cannot merge.
- **Handing the disk-reading tests to `vitest related` as arguments.** At design time a
  test file given that way beside a stylesheet was not selected ("No test files found"),
  which is why the gate compares what it chose with what ran (I8).
- **`vitest --changed`.** It sees neither addon files, which are in other repositories,
  nor tests that read files: a change to `globals.css` selected no test.
- **Skipping a repeated run on unchanged content.** Only the pre-push hook runs the gate,
  so repeats are few, and a record that missed an uncommitted addon edit would hide a
  failure core CI never sees.
- **Running everything when a message or another import of `src/test/setup.ts` changes.**
  Most feature branches change a message, so most would lose the saving; CI covers it.
- **Dropping vitest from the local gate.** Failures would first show after a push, about
  ten minutes later.
- **Comparing the addon test images' `COPY` lines with the list.** Those files are in the
  addon repositories, which `bootstrap` does not check out. Today both copy only
  `backend/` and their own addon.
- **Splitting the backend pytest job.** It would shorten the remaining third of the pull
  requests; it is a separate change.
