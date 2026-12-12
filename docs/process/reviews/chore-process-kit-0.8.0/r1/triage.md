# Triage: r1

## Trajectory

This run:
- none

Earlier runs:
- none

C findings so far: 0

## Verdict

Verdict: HUMAN_REVIEW_REQUIRED

Reasons:
- protected_path

## Read coverage

Scope: full (ordinal 1)

Product files:
- .process-kit.lock — full: Read the whole file (35 lines). I did not recompute the hashes.; full: The changed hunks (version line and four hash lines) were read in the diff. They are hash records with no logic.
- process/process.conf — full: Read the whole file (44 lines), including the new later_review_scope row.; full: Read the whole file (44 lines).
- scripts/process/render-triage.sh — full: Read the whole file (287 lines), including the scope.txt parsing and the Scope line in the jq program.; full: Read the whole file (287 lines).
- scripts/process/review.sh — full: Read the whole file (1-1001), including every changed function: working_files, sub_changed_files, changed_review_files, write_prompt_lists, file_lists, parse_process_conf, valid_reader, complete_read, filter_list, later_scope, anchor_diff, build_context, render_template, brief_for and main.; full: Read the whole file (1001 lines): the new working_files, write_prompt_lists, valid_reader, complete_read, filter_list, later_scope, anchor_diff, the parser row, the brief_for and render_template changes, and the run-directory writes.

Test files:
- none

## Needs a human

### protected_path

Note: the change touches a protected path
Paths:
- .process-kit.lock
- docs/process/review.md
- process/process.conf
- scripts/process/prompts/read.md
- scripts/process/render-triage.sh
- scripts/process/review.sh

## Unspecified behavior, recorded

- claude-read: A run whose verdict is FAIL for a reason other than coverage (for example the fingerprint changed during the run, or a verifier's artifact was invalid) still counts as a complete read, and the next review can use it as its anchor.
  - F1 × I3 = 3, claude-read: complete_read (review.sh:482-495) checks only for a valid read artifact and the absence of incomplete_read, so after a FAIL re-run at a new head the lists are narrowed against the failed run's coverage claims. The user sees a narrowed list where they might expect a full one.
  - F1 × I3 = 3, claude-verify: complete_read (review.sh:482-495) rejects only an incomplete_read entry in needs_human, so a run that failed because the fingerprint changed or a verifier's artifact was invalid can still be an anchor. That happens rarely, and when it does, the later brief silently leaves out files whose reads may have been taken against a moving tree.
- claude-read: The cumulative anchor diff can include hunks of files outside the narrowed lists whose paths end with a listed path.
  - F1 × I1 = 1, claude-read: Triggered when two changed files share a path suffix; the reader sees extra diff context in the brief.
  - F1 × I2 = 2, claude-verify: The match only fires when an unlisted path ends in `a/` followed by a listed path (for example `data/foo.sh` alongside `foo.sh`), so it is rare. The user sees an extra block in the cumulative diff, which is context only and uses up its cap; the lists are not affected.
- claude-deep: The cumulative anchor diff can include a diff block for a file outside the narrowed lists when that file's path ends in `a/` followed by a listed path.
  - F1 × I1 = 1, claude-deep: It only appears when the anchor-to-HEAD diff touches two such paths. The reader sees an extra diff block in the brief, and the lists and verdict do not change.
  - F1 × I2 = 2, claude-verify: It needs an unlisted file whose path is `...a/<listed path>` to have changed since the anchor, which is rare. The result is an extra, harmless block in anchor.diff that can only push the cap toward truncating other context.
- claude-deep: A complete read whose verdict is FAIL or HUMAN_REVIEW_REQUIRED for reasons other than incomplete_read (for example open findings) still serves as an anchor, so files its readers marked `full` drop out of later lists.
  - F3 × I2 = 6, claude-deep: This happens in ordinary fix loops. docs/process/review.md defines a complete read only by artifact validity and the absence of incomplete_read, so it is documented and intended.
  - F5 × I2 = 10, claude-verify: Any review that ends FAIL because findings are open is the normal start of a fix cycle, and it becomes the anchor for the next run, so the files its readers marked full drop out unless they changed. This matches the stated purpose of narrowing to the fixes, so the user sees an intentionally narrower brief rather than a wrong result.

## Findings

A: 0
B: 2
C: 0

### claude-deep:CD-1 — bucket B, INFO, open

Claim: anchor_diff selects diff blocks by substring, so a block for an unlisted path whose directory name ends in 'a' followed by a listed path (for example the listed `foo.sh` and an unlisted `data/foo.sh`) is copied into the cumulative diff.
Impact: A narrowed brief can include a diff block for a file outside the narrowed lists. The block is context only and never changes the lists or the verdict, so the cost is a little noise for the reader.
Evidence: scripts/process/review.sh:629 `if (index(line, "a/" p " b/") > 0) return 1` matches anywhere in the `diff --git` line, so for p=`foo.sh` the line `diff --git a/data/foo.sh b/data/foo.sh` contains `a/foo.sh b/`. The exact match on line 627 and the tail match on lines 630-631 are anchored; this one is not.
Repro: not_reproduced (reasoned from the awk; for listed path `foo.sh` and a changed, unlisted `data/foo.sh`, the substring test at line 629 returns 1).
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Anchor the test to the start of the paths, e.g. `index(line, "diff --git a/" p " b/") == 1`, and keep the tail test for renames.

</details>

### claude-read:F1 — bucket B, INFO, open

Claim: anchor_diff matches a listed path with a substring test, so the diff of a different file whose path ends in the listed path is also attached to a narrowed brief.
Impact: The cumulative diff in a narrowed brief can carry hunks of a file that is not in the lists. For example, listed `foo.sh` also pulls in `data/foo.sh`, because `a/data/foo.sh b/` contains `a/foo.sh b/`. This only adds context. The lists and coverage checking are unaffected, and no file is dropped.
Evidence: scripts/process/review.sh:629 `if (index(line, "a/" p " b/") > 0) return 1` is an unanchored substring test on the `diff --git` header. The exact-match table at :635 already handles the normal case.
Repro: not_reproduced. By reading: with product-files `x.sh` and a diff header `diff --git a/lib/x.sh b/lib/x.sh`, index() finds `a/x.sh b/` inside `lib/x.sh b/`, so on=1.
Introduced: introduced
Reviewer bucket: B | Author bucket: 

<details><summary>Proposed fix</summary>

> Anchor the rename/copy match on the header boundary, e.g. require the match to start right after `diff --git ` (`index(line, "diff --git a/" p " b/") == 1`).

</details>

## Not verified

- claude-deep: I did not run review.sh, render-triage.sh or any test. Every conclusion comes from reading the code.
- claude-deep: I did not recompute the sha256 values in .process-kit.lock against the files they name.
- claude-deep: I did not check the behavior with submodules present. The repository may have none, so HAS_SUB=1 paths such as sub_moves inside anchor_diff were only reasoned about.
- claude-deep: I did not check how validate-artifact.sh treats coverage paths that differ textually (for example a leading ./) from the listed paths. A mismatch would only re-list a file, which is conservative.
- claude-deep: I did not read docs/process/review.md or scripts/process/prompts/read.md beyond the diff hunks. They are not in the product list.
- claude-read: I did not run review.sh, render-triage.sh or any test. All behaviour above is from reading the code.
- claude-read: I did not check whether tests for the kit's scripts exist elsewhere in the repository (for example in the upstream process kit) that cover later_scope.
- claude-read: I did not verify the sha256 values in .process-kit.lock against the file contents.
- claude-read: I did not verify how validate-artifact.sh treats coverage in a narrowed run.
- claude-verify: I did not run review.sh or any test; the verification is by reading the code only.
- claude-verify: I did not check the purpose of the unanchored test at :629 (for example, matching the old side of a rename) against real git rename headers.
- claude-verify: I did not read cap_file to confirm how truncation orders or drops blocks.

TOTAL: 2 findings
