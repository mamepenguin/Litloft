"""SPEC-CORE-221: a pull request that cannot affect the backend skips its tests.

Runs .github/scripts/test-scope.sh, runs the `scope` job's shell steps in a
throwaway repository, and reads .github/workflows/ci.yml.
"""
from __future__ import annotations

import os
import re
import shutil
import subprocess
from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).resolve().parent.parent
CI = ROOT / ".github" / "workflows" / "ci.yml"
SCRIPT = ROOT / ".github" / "scripts" / "test-scope.sh"
DOCKERFILE = ROOT / "backend" / "Dockerfile.test"

RUN_BOTH = {"backend": "run", "addon_backends": "run"}
SKIP_BOTH = {"backend": "skip", "addon_backends": "skip"}
SKIP_BACKEND = {"backend": "skip", "addon_backends": "run"}

BACKEND_IF = (
    "${{ !cancelled() && !(needs.scope.result == 'success'"
    " && needs.scope.outputs.backend == 'skip') }}"
)
ADDON_STEP_IF = (
    "${{ !(needs.scope.result == 'success'"
    " && needs.scope.outputs.addon_backends == 'skip') }}"
)

REQUIRED_CHECKS = {
    "frontend (vitest 1/4)",
    "frontend (vitest 2/4)",
    "frontend (vitest 3/4)",
    "frontend (vitest 4/4)",
    "frontend (coverage floor and denominator)",
    "frontend (tsc / eslint)",
    "frontend (shuffled order)",
    "frontend (browser components 1/2)",
    "frontend (browser components 2/2)",
    "frontend (layout invariants and EPUB reader in a browser)",
    "mcp-server (vitest / tsc)",
    "backend (pytest in the test image)",
    "bootstrap (configure.py)",
    "addon backend (cloud-sync)",
    "addon backend (media_import)",
    "production images",
}


def _norm(text: object) -> str:
    return " ".join(str(text).split())


def _judge(stdin: str) -> dict[str, str]:
    assert SCRIPT.is_file(), f"{SCRIPT.relative_to(ROOT)} does not exist"
    result = subprocess.run(
        ["bash", str(SCRIPT)], input=stdin.encode(), capture_output=True, check=False
    )
    assert result.returncode == 0, result.stderr.decode()
    lines = result.stdout.decode().splitlines()
    assert len(lines) == 2, lines
    return dict(line.split("=", 1) for line in lines)


def _workflow() -> dict:
    return yaml.safe_load(CI.read_text())


def _job(job_id: str) -> dict:
    jobs = _workflow()["jobs"]
    assert job_id in jobs, f"ci.yml has no job {job_id!r}"
    return jobs[job_id]


def _needs(job: dict) -> list[str]:
    needs = job.get("needs", [])
    return [needs] if isinstance(needs, str) else list(needs)


# SPEC-CORE-221 item 1 step 2 (the table)
@pytest.mark.parametrize(
    ("path", "expected"),
    [
        ("frontend/src/lib/api.ts", SKIP_BOTH),
        ("docs/README.md", SKIP_BOTH),
        ("mcp-server/src/index.ts", SKIP_BOTH),
        ("ios/Litloft/App.swift", SKIP_BOTH),
        ("addons/intelligence", SKIP_BOTH),
        ("addons/intelligence/app/main.py", SKIP_BOTH),
        ("addons/knowledge", SKIP_BOTH),
        ("addons/knowledge/frontend/Page.tsx", SKIP_BOTH),
        ("addons/cloud-sync", SKIP_BACKEND),
        ("addons/media_import", SKIP_BACKEND),
        ("addons/media_import/backend/router.py", SKIP_BACKEND),
        ("addons/not_yet_known", SKIP_BACKEND),
        ("addons/intelligence_two/app/main.py", SKIP_BACKEND),
        ("addons/knowledge-base", SKIP_BACKEND),
        ("backend/app/main.py", RUN_BOTH),
        ("backend/docs/notes.md", RUN_BOTH),
        ("configure.py", RUN_BOTH),
        (".gitmodules", RUN_BOTH),
        (".github/workflows/ci.yml", RUN_BOTH),
        (".github/scripts/test-scope.sh", RUN_BOTH),
        ("tests/test_configure.py", RUN_BOTH),
        ("README.md", RUN_BOTH),
        ("docs.md", RUN_BOTH),
        ("frontend-next/a.ts", RUN_BOTH),
        ("addons-extra/a.py", RUN_BOTH),
        ("docs/設計 メモ.md", SKIP_BOTH),
        ('"docs/\\350\\250\\255.md"', RUN_BOTH),
    ],
)
def test_one_changed_path(path: str, expected: dict[str, str]) -> None:
    assert _judge(f"{path}\n") == expected


# SPEC-CORE-221 I1
@pytest.mark.parametrize("position", [0, 1, 2])
@pytest.mark.parametrize(
    ("reachable", "expected"),
    [("backend/app/main.py", RUN_BOTH), ("addons/cloud-sync", SKIP_BACKEND)],
)
def test_one_reachable_path_decides_wherever_it_is(
    position: int, reachable: str, expected: dict[str, str]
) -> None:
    paths = ["frontend/a.ts", "docs/b.md"]
    paths.insert(position, reachable)
    assert _judge("\n".join(paths) + "\n") == expected


# SPEC-CORE-221 I1
def test_last_path_counts_without_a_trailing_newline() -> None:
    assert _judge("docs/a.md\nbackend/app/main.py") == RUN_BOTH


# SPEC-CORE-221 item 1 step 2
def test_only_unreachable_paths_skip_both() -> None:
    assert _judge("frontend/a.ts\ndocs/b.md\nios/c.swift\naddons/knowledge\n") == SKIP_BOTH


# SPEC-CORE-221 I2
def test_empty_list_runs_both() -> None:
    assert _judge("") == RUN_BOTH


def _copied_paths() -> list[str]:
    """One changed-path example per thing the backend test image copies."""
    paths: list[str] = []
    for line in DOCKERFILE.read_text().replace("\\\n", " ").splitlines():
        match = re.match(r"\s*(?:COPY|ADD)\s+(.*)", line, re.IGNORECASE)
        if not match or "--from=" in line:
            continue
        words = re.sub(r'[\[\],"]', " ", match.group(1)).split()
        sources = [w for w in words if not w.startswith("--")][:-1]
        for source in sources:
            relative = os.path.normpath(source)
            hits = list(ROOT.iterdir()) if relative == "." else list(ROOT.glob(relative))
            assert hits, f"COPY source {source!r} matches nothing"
            for hit in hits:
                name = hit.relative_to(ROOT).as_posix()
                paths.append(f"{name}/any" if hit.is_dir() else name)
    return paths


# SPEC-CORE-221 I4
def test_nothing_the_backend_test_image_copies_is_unreachable() -> None:
    copied = _copied_paths()
    assert copied
    assert [p for p in copied if _judge(f"{p}\n")["backend"] != "run"] == []


def _git(repo: Path, *args: str) -> None:
    subprocess.run(["git", *args], cwd=repo, env=_git_env(), check=True, capture_output=True)


def _git_env() -> dict[str, str]:
    env = {k: v for k, v in os.environ.items() if not k.startswith(("GIT_", "GITHUB_"))}
    return {
        **env,
        "GIT_CONFIG_GLOBAL": os.devnull,
        "GIT_CONFIG_NOSYSTEM": "1",
        "GIT_AUTHOR_NAME": "t",
        "GIT_AUTHOR_EMAIL": "t@example.invalid",
        "GIT_COMMITTER_NAME": "t",
        "GIT_COMMITTER_EMAIL": "t@example.invalid",
    }


def _write(repo: Path, path: str, text: str) -> None:
    target = repo / path
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(text)


def _commit(repo: Path, message: str) -> None:
    _git(repo, "add", "-A")
    _git(repo, "commit", "-m", message)


def _base_repo(tmp_path: Path) -> Path:
    repo = tmp_path / "repo"
    repo.mkdir()
    _git(repo, "init", "-b", "base")
    shutil.copytree(ROOT / ".github", repo / ".github")
    _write(repo, "backend/app/old.py", "".join(f"line {i}\n" for i in range(40)))
    # Keeps the rename case from moving the whole directory, which would conflict.
    _write(repo, "backend/app/stays.py", "y = 1\n")
    _write(repo, "docs/a.md", "a\n")
    _commit(repo, "base")
    return repo


def _merge_pull_request(repo: Path) -> None:
    """Merge branch `pr` into a base that has moved, as GitHub's merge ref does."""
    _git(repo, "checkout", "base")
    _write(repo, "backend/app/moved_on.py", "x = 1\n")
    _commit(repo, "base moves on")
    _git(repo, "merge", "--no-ff", "-m", "merge", "pr")


def _pull_request_repo(tmp_path: Path, path: str) -> Path:
    repo = _base_repo(tmp_path)
    _git(repo, "checkout", "-b", "pr")
    _write(repo, path, "changed\n")
    _commit(repo, "change")
    _merge_pull_request(repo)
    return repo


def _step_runs(step: dict, event: str) -> bool:
    condition = _norm(step.get("if", "")).removeprefix("${{").removesuffix("}}").strip()
    if not condition:
        return True
    match = re.fullmatch(r"github\.event_name (==|!=) '(\w+)'", condition)
    if not match:
        pytest.fail(f"this test cannot evaluate the step condition {condition!r}")
    return (event == match.group(2)) == (match.group(1) == "==")


def _expand(text: object, event: str) -> str:
    expanded = re.sub(r"\$\{\{\s*github\.event_name\s*\}\}", event, str(text))
    if "${{" in expanded:
        pytest.fail(f"this test cannot evaluate an expression in {expanded!r}")
    return expanded


def _run_scope(
    repo: Path, tmp_path: Path, event: str, path_prefix: Path | None = None
) -> tuple[dict[str, str], str]:
    """Run the job's shell steps; return the job outputs and the log."""
    job = _job("scope")
    output = tmp_path / "github_output"
    output.touch()
    temp = tmp_path / "runner_temp"
    temp.mkdir()
    env = {
        **_git_env(),
        "GITHUB_EVENT_NAME": event,
        "GITHUB_OUTPUT": str(output),
        "GITHUB_WORKSPACE": str(repo),
        "RUNNER_TEMP": str(temp),
    }
    if path_prefix:
        env["PATH"] = f"{path_prefix}{os.pathsep}{env['PATH']}"
    env.update({k: _expand(v, event) for k, v in job.get("env", {}).items()})

    log = ""
    steps = [s for s in job["steps"] if "run" in s and _step_runs(s, event)]
    assert steps, "the scope job has no shell step for this event"
    for step in steps:
        flags = ["-eo", "pipefail"] if step.get("shell") == "bash" else ["-e"]
        step_env = {k: _expand(v, event) for k, v in step.get("env", {}).items()}
        result = subprocess.run(
            ["bash", *flags, "-c", _expand(step["run"], event)],
            cwd=repo,
            env={**env, **step_env},
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            check=False,
        )
        log += result.stdout.decode()
        assert result.returncode == 0, log
    values = dict(line.split("=", 1) for line in output.read_text().splitlines() if line)
    return values, log


# SPEC-CORE-221 item 1 step 1, item 8
def test_scope_judges_what_the_pull_request_changes(tmp_path: Path) -> None:
    repo = _pull_request_repo(tmp_path, "docs/changed.md")
    values, log = _run_scope(repo, tmp_path, "pull_request")
    assert values == SKIP_BOTH
    assert "docs/changed.md" in log
    assert re.search(r"\bbackend\W+skip", log)
    assert re.search(r"\baddon_backends\W+skip", log)


# SPEC-CORE-221 I1
def test_scope_runs_the_backend_tests_for_a_backend_change(tmp_path: Path) -> None:
    repo = _pull_request_repo(tmp_path, "backend/app/new.py")
    assert _run_scope(repo, tmp_path, "pull_request")[0] == RUN_BOTH


# SPEC-CORE-221 item 1 step 1, I1
def test_scope_sees_both_ends_of_a_rename(tmp_path: Path) -> None:
    repo = _base_repo(tmp_path)
    _git(repo, "checkout", "-b", "pr")
    _git(repo, "mv", "backend/app/old.py", "docs/old.py")
    _commit(repo, "rename")
    _merge_pull_request(repo)
    assert _run_scope(repo, tmp_path, "pull_request")[0] == RUN_BOTH


# SPEC-CORE-221 item 2 (unusual names)
def test_scope_lists_unusual_names_unquoted(tmp_path: Path) -> None:
    repo = _pull_request_repo(tmp_path, "docs/設計 メモ.md")
    assert _run_scope(repo, tmp_path, "pull_request")[0] == SKIP_BOTH


# SPEC-CORE-221 I2
def test_scope_runs_both_without_a_base_commit(tmp_path: Path) -> None:
    repo = _base_repo(tmp_path)
    assert _run_scope(repo, tmp_path, "pull_request")[0] == RUN_BOTH


# SPEC-CORE-221 I2, item 1 step 1
def test_scope_does_not_judge_a_partial_list(tmp_path: Path) -> None:
    repo = _pull_request_repo(tmp_path, "docs/changed.md")
    stubs = tmp_path / "stubs"
    stubs.mkdir()
    git = stubs / "git"
    git.write_text(
        "#!/bin/sh\n"
        'for arg in "$@"; do\n'
        '  case "$arg" in diff|diff-tree) echo docs/changed.md; exit 128;; esac\n'
        "done\n"
        f'exec "{shutil.which("git")}" "$@"\n'
    )
    git.chmod(0o755)
    assert _run_scope(repo, tmp_path, "pull_request", stubs)[0] == RUN_BOTH


# SPEC-CORE-221 I3, item 1 step 5
@pytest.mark.parametrize("event", ["push", "workflow_dispatch"])
def test_scope_runs_both_outside_a_pull_request(tmp_path: Path, event: str) -> None:
    repo = _pull_request_repo(tmp_path, "docs/changed.md")
    assert _run_scope(repo, tmp_path, event)[0] == RUN_BOTH


# SPEC-CORE-221 item 1 step 1, item 6, item 10
def test_scope_job_shape() -> None:
    job = _job("scope")
    assert job["name"] == "test scope"
    assert "needs" not in job
    assert "if" not in job
    assert "permissions" not in job
    assert _workflow()["permissions"] == {"contents": "read"}

    actions = [s for s in job["steps"] if "uses" in s]
    assert [s["uses"].split("@")[0] for s in actions] == ["actions/checkout"]
    assert actions[0]["with"]["fetch-depth"] == 2
    assert "ref" not in actions[0]["with"]


# SPEC-CORE-221 item 1 step 2: each output carries the value of the same name
@pytest.mark.parametrize("name", ["backend", "addon_backends"])
def test_scope_job_exposes_its_values(name: str) -> None:
    job = _job("scope")
    match = re.fullmatch(
        r"\$\{\{ ?steps\.([\w-]+)\.outputs\.(\w+) ?\}\}", _norm(job["outputs"][name])
    )
    assert match, job["outputs"][name]
    assert match.group(2) == name
    assert match.group(1) in {s.get("id") for s in job["steps"]}


# SPEC-CORE-221 item 1 step 3, I2
def test_backend_job_is_skipped_only_on_a_successful_skip() -> None:
    job = _job("backend")
    assert _needs(job) == ["scope"]
    assert _norm(job["if"]) == BACKEND_IF


# SPEC-CORE-221 item 1 step 4, I2, I5: the matrix job itself is never skipped
def test_addon_backend_job_skips_its_steps_and_not_itself() -> None:
    job = _job("addon-backends")
    assert _needs(job) == ["scope"]
    assert _norm(job["if"]) == "${{ !cancelled() }}"
    assert job["steps"]
    assert {_norm(s.get("if")) for s in job["steps"]} == {ADDON_STEP_IF}


# SPEC-CORE-221 I3, I6, item 1 step 6
def test_only_the_backend_jobs_depend_on_scope() -> None:
    workflow = _workflow()
    jobs = workflow["jobs"]
    dependent = {"backend", "addon-backends"}
    assert {name for name, job in jobs.items() if "scope" in _needs(job)} == dependent
    for name, job in jobs.items():
        if name not in dependent:
            assert "if" not in job, name
            assert "needs.scope" not in str(job), name

    # YAML 1.1 reads the bare key `on` as true.
    triggers = workflow[True]
    assert triggers["push"] == {"branches": ["develop", "main"]}
    assert not triggers["pull_request"]


def _check_names(job: dict) -> set[str]:
    names = {str(job["name"])}
    for key, values in job.get("strategy", {}).get("matrix", {}).items():
        names = {n.replace(f"${{{{ matrix.{key} }}}}", str(v)) for n in names for v in values}
    return names


# SPEC-CORE-221 I5, item 6; revises SPEC-CORE-149 I7
def test_check_names_are_the_required_ones_and_test_scope() -> None:
    jobs = _workflow()["jobs"].values()
    names = set().union(*(_check_names(job) for job in jobs))
    assert names == REQUIRED_CHECKS | {"test scope"}
