"""SPEC-CORE-222: what the local frontend gate runs, and when it fails.

Runs a copy of scripts/process-gates/frontend.sh in a throwaway repository.
`pnpm` and the test selector are stubs, so neither vitest, tsc nor eslint
starts and no module graph is built.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
SKIPPED = re.compile(r"^frontend-gate: skipped, no change ", re.MULTILINE)
EVERYTHING = re.compile(r"^frontend-gate: running everything, \S.*$", re.MULTILINE)
VITEST_STARTED = "stub vitest started"

GATES = ROOT / "scripts" / "process-gates"
SELECTOR = "scripts/process-gates/select-tests.mjs"
CHOSEN = ["src/addons/alpha/page.test.tsx", "src/app/drive/[name]/leaf.test.ts"]

PNPM = f"""#!{sys.executable}
import json, os, sys
args = sys.argv[1:]
with open(os.environ["STUB_LOG"], "a") as log:
    log.write(json.dumps(args) + "\\n")
if "vitest" in args:
    print("{VITEST_STARTED}")
    print(" Tests  3 passed (3)")
    omit = os.environ["STUB_OMIT"]
    ran = [a for a in args if ".test." in a and a != omit]
    for arg in args:
        if arg.startswith("--outputFile.json=") and os.environ["STUB_REPORT"] != "missing":
            with open(arg.split("=", 1)[1], "w") as report:
                if os.environ["STUB_REPORT"] == "garbage":
                    report.write("not json")
                else:
                    results = [{{"name": os.path.join(os.getcwd(), f)}} for f in ran]
                    json.dump({{"testResults": results}}, report)
fail = os.environ["STUB_FAIL"]
sys.exit(1 if fail and fail in args else 0)
"""

SELECT = """
import { readFileSync, writeFileSync } from "node:fs";
writeFileSync(process.env.STUB_CHANGES, readFileSync(0));
process.stdout.write(process.env.STUB_SELECTION);
process.exitCode = Number(process.env.STUB_SELECT_EXIT);
"""


Result = tuple[int, str, list[list[str]]]


class Repo:
    """The gate's repository, with one addon, `alpha`, as a nested repository."""

    def __init__(self, tmp_path: Path) -> None:
        self.root = tmp_path / "repo"
        self.addon = self.root / "addons" / "alpha"
        self.log = tmp_path / "pnpm.log"
        self.changes = tmp_path / "changes"
        self.bin = tmp_path / "bin"
        self.bin.mkdir()
        (self.bin / "pnpm").write_text(PNPM)
        (self.bin / "pnpm").chmod(0o755)

        self.addon.mkdir(parents=True)
        self.git("init", "-b", "develop")
        self.git("init", "-b", "main", cwd=self.addon)
        self.write("scripts/process-gates/frontend.sh", (GATES / "frontend.sh").read_text())
        self.write(SELECTOR, SELECT)
        self.write("process/process.conf", "base_ref=origin/develop\n")
        self.write("setup-addons.sh", "#!/bin/sh\nexit 0\n")
        (self.root / "setup-addons.sh").chmod(0o755)
        self.write(
            ".gitmodules",
            '[submodule "addons/alpha"]\n\tpath = addons/alpha\n\turl = ./alpha.git\n',
        )
        self.write("backend/app/main.py", "x = 1\n")
        self.write("frontend/package.json", '{"name": "frontend", "private": true}\n')
        self.write("frontend/scripts/merge-addon-messages.mjs", "")
        self.write("frontend/src/lib/leaf.ts", "export const leaf = 1;\n")
        self.write("addons/alpha/backend/router.py", "x = 1\n")
        self.write("addons/alpha/frontend/Page.tsx", "export default 1;\n")
        self.commit("addon base", cwd=self.addon)
        self.commit("base")
        self.set_base()

    def env(self, **extra: str) -> dict[str, str]:
        kept = {
            k: v
            for k, v in os.environ.items()
            if not k.startswith("GIT_") and k != "FRONTEND_GATE_FULL"
        }
        return {
            **kept,
            "GIT_CONFIG_GLOBAL": os.devnull,
            "GIT_CONFIG_NOSYSTEM": "1",
            "GIT_AUTHOR_NAME": "t",
            "GIT_AUTHOR_EMAIL": "t@example.invalid",
            "GIT_COMMITTER_NAME": "t",
            "GIT_COMMITTER_EMAIL": "t@example.invalid",
            "PATH": f"{self.bin}{os.pathsep}{os.environ['PATH']}",
            "STUB_LOG": str(self.log),
            "STUB_FAIL": "",
            "STUB_OMIT": "",
            "STUB_REPORT": "written",
            "STUB_CHANGES": str(self.changes),
            "STUB_SELECTION": json.dumps({"files": CHOSEN}),
            "STUB_SELECT_EXIT": "0",
            **extra,
        }

    def git(self, *args: str, cwd: Path | None = None) -> None:
        subprocess.run(
            ["git", *args], cwd=cwd or self.root, env=self.env(), check=True, capture_output=True
        )

    def write(self, path: str, text: str) -> None:
        target = self.root / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(text)

    def commit(self, message: str, cwd: Path | None = None) -> None:
        self.git("add", "-A", cwd=cwd)
        self.git("commit", "-m", message, cwd=cwd)

    def set_base(self) -> None:
        self.git("update-ref", "refs/remotes/origin/develop", "HEAD")

    def gate(self, **extra: str) -> Result:
        """Run the gate; return its exit code, its output and the pnpm calls."""
        self.log.write_text("")
        result = subprocess.run(
            ["bash", "scripts/process-gates/frontend.sh"],
            cwd=self.root,
            env=self.env(**extra),
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            check=False,
        )
        calls = [json.loads(line) for line in self.log.read_text().splitlines()]
        return result.returncode, result.stdout, calls


@pytest.fixture
def repo(tmp_path: Path) -> Repo:
    return Repo(tmp_path)


def _assert_skipped(result: Result) -> None:
    code, output, calls = result
    assert code == 0, output
    assert SKIPPED.search(output), output
    assert calls == []


def _vitest_calls(calls: list[list[str]]) -> list[list[str]]:
    return [c for c in calls if "vitest" in c]


def _assert_ran_everything(result: Result, reason: str = "") -> None:
    code, output, calls = result
    assert not SKIPPED.search(output), output
    lines = EVERYTHING.findall(output)
    assert len(lines) == 1, output
    assert reason in lines[0]
    assert output.index(lines[0]) < output.index(VITEST_STARTED)
    assert _vitest_calls(calls) == [["exec", "vitest", "run"]]
    assert ["exec", "tsc", "--noEmit"] in calls
    assert ["lint"] in calls
    assert code == 0, output


def _change_leaf(repo: Repo) -> None:
    repo.write("frontend/src/lib/leaf.ts", "export const leaf = 2;\n")


# SPEC-CORE-222 item 1 steps 5 and 7, I7
@pytest.mark.parametrize("chosen", [CHOSEN[:1], CHOSEN])
def test_runs_the_chosen_files(repo: Repo, chosen: list[str]) -> None:
    _change_leaf(repo)
    code, output, calls = repo.gate(STUB_SELECTION=json.dumps({"files": chosen}))
    line = f"frontend-gate: running {len(chosen)} test files"
    assert output.splitlines().count(line) == 1, output
    assert output.index(line) < output.index(VITEST_STARTED)
    assert not EVERYTHING.search(output), output

    assert len(_vitest_calls(calls)) == 1, calls
    vitest = _vitest_calls(calls)[0]
    assert vitest[:3] == ["exec", "vitest", "run"]
    assert [a for a in vitest[3:] if not a.startswith("--")] == chosen
    assert ["exec", "tsc", "--noEmit"] in calls
    assert ["lint"] in calls
    assert code == 0, output


# SPEC-CORE-222 I8
@pytest.mark.parametrize("omitted", CHOSEN)
def test_a_chosen_file_that_did_not_run_fails_the_gate(repo: Repo, omitted: str) -> None:
    _change_leaf(repo)
    code, output, _ = repo.gate(STUB_OMIT=omitted)
    assert VITEST_STARTED in output
    assert code != 0, output
    assert omitted in output
    assert next(f for f in CHOSEN if f != omitted) not in output


# SPEC-CORE-222 I8
@pytest.mark.parametrize("report", ["missing", "garbage"])
def test_an_unreadable_report_fails_the_gate(repo: Repo, report: str) -> None:
    _change_leaf(repo)
    code, output, _ = repo.gate(STUB_REPORT=report)
    assert VITEST_STARTED in output
    assert code != 0, output
    for file in CHOSEN:
        assert file in output


# SPEC-CORE-222 I9, item 1 step 5
@pytest.mark.parametrize(
    ("stub", "reason"),
    [
        ({"STUB_SELECTION": '{"everything": "the reason given"}'}, "the reason given"),
        ({"STUB_SELECT_EXIT": "1"}, ""),
        ({"STUB_SELECTION": "not json"}, ""),
        ({"STUB_SELECTION": ""}, ""),
    ],
    ids=["told-to", "selector-fails", "garbage", "no-output"],
)
def test_runs_everything_without_a_selection(repo: Repo, stub: dict, reason: str) -> None:
    _change_leaf(repo)
    _assert_ran_everything(repo.gate(**stub), reason)


# SPEC-CORE-222 item 1 steps 1 and 4, I7, I11
def test_the_selector_is_given_every_change(repo: Repo) -> None:
    body = "".join(f"export const v{i} = {i};\n" for i in range(40))
    for name in ("deleted.ts", "removed.ts", "old.ts"):
        repo.write(f"frontend/src/lib/{name}", f"// {name}\n{body}")
        repo.write(f"addons/alpha/frontend/{name}", f"// {name}\n{body}")
    repo.commit("addon files", cwd=repo.addon)
    repo.commit("files")
    repo.set_base()

    for top, cwd in (("frontend/src/lib", repo.root), ("addons/alpha/frontend", repo.addon)):
        repo.git("rm", "deleted.ts", cwd=repo.root / top)
        repo.git("mv", "old.ts", "new.ts", cwd=repo.root / top)
        repo.write(f"{top}/committed.ts", "export {};\n")
        repo.commit("change", cwd=cwd)
    repo.write("addons/alpha/backend/router.py", "x = 2\n")
    repo.commit("backend change", cwd=repo.addon)
    repo.write("setup-addons.sh", "#!/bin/sh\n# changed\nexit 0\n")
    repo.commit("move the pointer")

    for top in ("frontend/src/lib", "addons/alpha/frontend"):
        (repo.root / top / "removed.ts").unlink()
        repo.write(f"{top}/設計 メモ.ts", "export {};\n")
    _change_leaf(repo)
    repo.write("addons/alpha/frontend/Page.tsx", "export default 2;\n")

    repo.gate()
    assert repo.changes.is_file(), "the gate did not run the selector"
    lines = [line.split("\t") for line in repo.changes.read_text().splitlines()]
    assert all(len(line) == 2 and line[0] in {"A", "M", "D"} for line in lines), lines
    given = {(path, status == "D") for status, path in lines}

    expected = {("frontend/src/lib/leaf.ts", False), ("frontend/src/addons/alpha/Page.tsx", False)}
    for top in ("frontend/src/lib", "frontend/src/addons/alpha"):
        expected |= {(f"{top}/{n}", True) for n in ("deleted.ts", "removed.ts", "old.ts")}
        expected |= {(f"{top}/{n}", False) for n in ("new.ts", "committed.ts", "設計 メモ.ts")}
    assert {change for change in given if change[0].startswith("frontend/")} == expected
    assert ("setup-addons.sh", False) in given


# SPEC-CORE-222 item 1 step 2: FRONTEND_GATE_FULL does not override the skip
def test_full_run_is_forced_only_when_the_frontend_changed(repo: Repo) -> None:
    repo.write("setup-addons.sh", "#!/bin/sh\n# changed\nexit 0\n")
    _assert_skipped(repo.gate(FRONTEND_GATE_FULL="1"))

    _change_leaf(repo)
    _assert_ran_everything(repo.gate(FRONTEND_GATE_FULL="1"))


# SPEC-CORE-222 I9: the real selector, where vitest is not installed
def test_runs_everything_when_the_module_graph_cannot_be_built(repo: Repo) -> None:
    shutil.copy(GATES / "select-tests.mjs", repo.root / SELECTOR)
    _change_leaf(repo)
    _assert_ran_everything(repo.gate())


# SPEC-CORE-222 I9, item 1 step 2: unresolved merge base, with nothing changed
def test_runs_everything_when_the_merge_base_is_unknown(repo: Repo) -> None:
    repo.git("update-ref", "-d", "refs/remotes/origin/develop")
    _assert_ran_everything(repo.gate())


# SPEC-CORE-222 I9, item 1 step 2: the addon's old commit is not available
def test_runs_everything_when_an_addon_commit_is_unavailable(repo: Repo) -> None:
    repo.git("update-index", "--cacheinfo", f"160000,{'1' * 40},addons/alpha")
    repo.git("commit", "-m", "base pins a commit this clone does not have")
    repo.set_base()
    repo.commit("move the pointer")
    _assert_ran_everything(repo.gate())


def _move_pointer(repo: Repo) -> None:
    repo.commit("addon change", cwd=repo.addon)
    repo.commit("move the pointer")


def _leave_dirty(repo: Repo) -> None:
    """The addon's working tree stays as edited."""


# SPEC-CORE-222 item 1 steps 1 and 2
@pytest.mark.parametrize("settle", [_move_pointer, _leave_dirty])
@pytest.mark.parametrize("name", ["Page.tsx", "Added.tsx"])
def test_addon_change_runs_the_gate_only_under_its_frontend(
    repo: Repo, settle, name: str
) -> None:
    repo.write("addons/alpha/backend/router.py", "x = 2\n")
    settle(repo)
    _assert_skipped(repo.gate())

    repo.write(f"addons/alpha/frontend/{name}", "export default 2;\n")
    settle(repo)
    code, output, calls = repo.gate()
    assert not SKIPPED.search(output), output
    assert _vitest_calls(calls), output
    assert code == 0, output


# SPEC-CORE-222 I11: every file of a removed addon's frontend is deleted
def test_runs_everything_when_an_addon_was_removed(repo: Repo) -> None:
    repo.git("rm", "-r", "-f", "addons/alpha")
    repo.write(".gitmodules", "")
    repo.commit("remove the addon")
    _assert_ran_everything(repo.gate(), "alpha")


# SPEC-CORE-222 item 1 step 2: git exports GIT_DIR to a hook run in a linked worktree
def test_addons_are_read_when_a_hook_exports_git_dir(repo: Repo) -> None:
    exported = {"GIT_DIR": str(repo.root / ".git")}
    _assert_skipped(repo.gate(**exported))

    repo.write("addons/alpha/frontend/Page.tsx", "export default 2;\n")
    _, output, calls = repo.gate(**exported)
    assert not EVERYTHING.search(output), output
    assert _vitest_calls(calls), output


# SPEC-CORE-222 I10
@pytest.mark.parametrize("full", ["", "1"], ids=["narrowed", "everything"])
@pytest.mark.parametrize("tool", ["vitest", "tsc", "lint"])
def test_a_failing_tool_fails_the_gate_for_an_addon_change(
    repo: Repo, tool: str, full: str
) -> None:
    repo.write("addons/alpha/frontend/Page.tsx", "export default 2;\n")
    _move_pointer(repo)
    code, output, calls = repo.gate(STUB_FAIL=tool, FRONTEND_GATE_FULL=full)
    assert bool(EVERYTHING.search(output)) == bool(full), output
    assert any(tool in c for c in calls), output
    assert code != 0, output
