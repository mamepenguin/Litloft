#!/usr/bin/env bash
# Frontend gate for scripts/process/precheck.sh: vitest, tsc and eslint in frontend/,
# run only when the change touches frontend/ or an addon's frontend/.
#
# The change is everything since the merge base with base_ref (process/process.conf,
# default origin/develop), plus uncommitted and untracked files.
set -uo pipefail

root="$(git rev-parse --show-toplevel)" || exit 1
cd "$root" || exit 1

# Git exports GIT_DIR to a hook in a linked worktree, and `git -C <addon>` would then read
# the core repository.
unset $(git rev-parse --local-env-vars)

base="$(sed -n 's/^[[:space:]]*base_ref[[:space:]]*=[[:space:]]*//p' process/process.conf 2>/dev/null | tail -n 1)"
base="${base:-origin/develop}"

tmp_dir="${TMPDIR:-/tmp}"
tmp_dir="${tmp_dir%/}"
changes_file="$(mktemp "$tmp_dir/frontend-gate-changes.XXXXXX")" || exit 1
report_file=""
cleanup() {
  [ -n "$changes_file" ] && rm -f "$changes_file"
  [ -n "$report_file" ] && rm -f "$report_file"
}
trap cleanup EXIT

full_reason=""
selected=()
selected_count=0

if mb="$(git merge-base "$base" HEAD 2>/dev/null)"; then
  if root_diff="$(git -c core.quotePath=false diff --no-renames --name-status "$mb" 2>/dev/null)"; then
    if [ -n "$root_diff" ]; then
      while IFS= read -r line; do
        [ -n "$line" ] || continue
        status="${line%%$'\t'*}"
        path="${line#*$'\t'}"
        case "$status" in
          A*) s=A ;;
          D*) s=D ;;
          *) s=M ;;
        esac
        printf '%s\t%s\n' "$s" "$path" >> "$changes_file"
      done <<< "$root_diff"
    fi
  else
    full_reason="cannot list changed files"
  fi

  if untracked="$(git -c core.quotePath=false ls-files --others --exclude-standard 2>/dev/null)"; then
    if [ -n "$untracked" ]; then
      while IFS= read -r path; do
        [ -n "$path" ] || continue
        printf 'A\t%s\n' "$path" >> "$changes_file"
      done <<< "$untracked"
    fi
  else
    [ -n "$full_reason" ] || full_reason="cannot list untracked files"
  fi

  while read -r _ addon_path; do
    [ -n "${addon_path:-}" ] || continue
    if ! git config -f .gitmodules --get-regexp '\.path$' 2>/dev/null | cut -d' ' -f2- | grep -qxF "$addon_path"; then
      [ -n "$full_reason" ] || full_reason="addon ${addon_path##*/} was removed"
    fi
  done <<< "$(git config --blob "$mb:.gitmodules" --get-regexp '\.path$' 2>/dev/null)"

  if [ -f .gitmodules ]; then
    addon_paths="$(git config -f .gitmodules --get-regexp '\.path$' 2>/dev/null || true)"
    if [ -n "$addon_paths" ]; then
      while read -r key addon_path; do
        [ -n "$key" ] || continue
        [ -n "${addon_path:-}" ] || continue
        name="${addon_path##*/}"
        old="$(git rev-parse --verify --quiet "$mb:$addon_path" 2>/dev/null || true)"
        if [ -z "$old" ]; then
          old="4b825dc642cb6eb9a060e54bf8d69288fbee4904"
        elif [ ! -d "$addon_path" ] || ! git -C "$addon_path" cat-file -e "$old^{commit}" 2>/dev/null; then
          [ -n "$full_reason" ] || full_reason="addon $name commit $old is not available"
          continue
        fi
        if [ ! -d "$addon_path" ]; then
          continue
        fi
        if addon_diff="$(git -C "$addon_path" -c core.quotePath=false diff --no-renames --name-status "$old" 2>/dev/null)"; then
          if [ -n "$addon_diff" ]; then
            while IFS= read -r line; do
              [ -n "$line" ] || continue
              status="${line%%$'\t'*}"
              file="${line#*$'\t'}"
              case "$status" in
                A*) s=A ;;
                D*) s=D ;;
                *) s=M ;;
              esac
              case "$file" in
                frontend/*)
                  printf '%s\tfrontend/src/addons/%s/%s\n' "$s" "$name" "${file#frontend/}" >> "$changes_file"
                  ;;
              esac
            done <<< "$addon_diff"
          fi
        else
          [ -n "$full_reason" ] || full_reason="cannot list changes in addon $name"
        fi
        if addon_untracked="$(git -C "$addon_path" -c core.quotePath=false ls-files --others --exclude-standard 2>/dev/null)"; then
          if [ -n "$addon_untracked" ]; then
            while IFS= read -r file; do
              [ -n "$file" ] || continue
              case "$file" in
                frontend/*)
                  printf 'A\tfrontend/src/addons/%s/%s\n' "$name" "${file#frontend/}" >> "$changes_file"
                  ;;
              esac
            done <<< "$addon_untracked"
          fi
        else
          [ -n "$full_reason" ] || full_reason="cannot list untracked files in addon $name"
        fi
      done <<< "$addon_paths"
    fi
  fi
else
  full_reason="cannot resolve $base"
fi

if [ -z "$full_reason" ]; then
  if ! grep -q $'^[AMD]\tfrontend/' "$changes_file"; then
    echo "frontend-gate: skipped, no change under frontend/ or addons/*/frontend/ since $base"
    exit 0
  fi
fi

./setup-addons.sh >/dev/null || exit 1
cd frontend || exit 1
node scripts/merge-addon-messages.mjs >/dev/null || exit 1

if [ -z "$full_reason" ] && [ "${FRONTEND_GATE_FULL:-}" = "1" ]; then
  full_reason="FRONTEND_GATE_FULL=1"
fi

if [ -z "$full_reason" ]; then
  if selector_out="$(node "$root/scripts/process-gates/select-tests.mjs" < "$changes_file" 2>/dev/null)"; then
    if parsed="$(printf '%s' "$selector_out" | node -e '
const fs = require("node:fs");
let data = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", chunk => data += chunk);
process.stdin.on("end", () => {
  let result;
  try { result = JSON.parse(data); } catch (error) { process.exit(2); }
  if (!result || typeof result !== "object") process.exit(2);
  if (Array.isArray(result.files)) {
    if (result.files.some(file => typeof file !== "string" || file.length === 0)) process.exit(2);
    const files = [...new Set(result.files)].sort();
    if (files.length === 0) {
      process.stdout.write("EMPTY\n");
      return;
    }
    process.stdout.write("FILES\n" + files.join("\n") + "\n");
    return;
  }
  if (typeof result.everything === "string") {
    process.stdout.write("EVERYTHING\n" + result.everything.replace(/\s+/g, " ").trim() + "\n");
    return;
  }
  process.exit(2);
});
' 2>/dev/null)"; then
      first="${parsed%%$'\n'*}"
      case "$first" in
        FILES)
          rest="${parsed#*$'\n'}"
          if [ "$rest" != "$parsed" ]; then
            while IFS= read -r file; do
              [ -n "$file" ] || continue
              selected[$selected_count]="$file"
              selected_count=$((selected_count + 1))
            done <<< "$rest"
          fi
          if [ "$selected_count" -eq 0 ]; then
            full_reason="test selection returned no files"
          fi
          ;;
        EMPTY)
          full_reason="test selection returned no files"
          ;;
        EVERYTHING)
          rest="${parsed#*$'\n'}"
          if [ "$rest" = "$parsed" ]; then rest=""; fi
          full_reason="${rest:-test selection requires the whole suite}"
          ;;
        *)
          full_reason="test selection output is not readable"
          ;;
      esac
    else
      full_reason="test selection output is not readable"
    fi
  else
    full_reason="test selection failed"
  fi
fi

if [ -n "$full_reason" ]; then
  echo "frontend-gate: running everything, $full_reason"
  NO_COLOR=1 pnpm exec vitest run || exit 1
else
  echo "frontend-gate: running $selected_count test files"
  report_file="$(mktemp "$tmp_dir/frontend-gate-report.XXXXXX")" || exit 1
  rm -f "$report_file"
  NO_COLOR=1 pnpm exec vitest run "${selected[@]}" \
    --reporter=default --reporter=json --outputFile.json="$report_file"
  vitest_status=$?
  if missing="$(node -e '
const fs = require("node:fs");
const path = require("node:path");
const args = process.argv.slice(1);
const report = args[0];
const chosen = args.slice(1);
let names = [];
try {
  const data = JSON.parse(fs.readFileSync(report, "utf8"));
  if (data && Array.isArray(data.testResults)) {
    names = data.testResults
      .map(entry => entry && typeof entry.name === "string" ? entry.name : null)
      .filter(Boolean);
  }
} catch (error) {}
const canon = file => {
  const absolute = path.resolve(file);
  try { return fs.realpathSync(absolute); } catch (error) { return absolute; }
};
const ran = new Set(names.map(canon));
for (const file of chosen) {
  if (!ran.has(canon(file))) process.stdout.write(file + "\n");
}
' "$report_file" "${selected[@]}" 2>/dev/null)"; then
    if [ -n "$missing" ]; then
      while IFS= read -r file; do
        [ -n "$file" ] || continue
        echo "frontend-gate: chosen test did not run: $file"
      done <<< "$missing"
      exit 1
    fi
  else
    echo "frontend-gate: cannot compare test results"
    exit 1
  fi
  [ "$vitest_status" -eq 0 ] || exit 1
fi

pnpm exec tsc --noEmit || exit 1
pnpm lint || exit 1
