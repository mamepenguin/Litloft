// @vitest-environment node
/** SPEC-CORE-222: which test files the local gate runs for a set of changed paths. */
import { afterAll, describe, expect, it } from "vitest";
import { spawn } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

type Change = { path: string; deleted: boolean };
type Selection = { files: string[] } | { everything: string };

const REPO_ROOT = resolve(__dirname, "../../..");
const SELECTOR = "scripts/process-gates/select-tests.mjs";
const GRAPH_TIMEOUT = 300_000;

const present = (path: string): Change => ({ path, deleted: false });
const deleted = (path: string): Change => ({ path, deleted: true });

async function select(root: string, changes: Change[]): Promise<Selection> {
  const url = pathToFileURL(join(root, SELECTOR)).href;
  const selector = await import(/* @vite-ignore */ url);
  return selector.selectTests(changes);
}

function filesOf(selection: Selection): string[] {
  if (!("files" in selection)) throw new Error(`not narrowed: ${selection.everything}`);
  return selection.files;
}

const trees: string[] = [];
afterAll(() => {
  for (const tree of trees) rmSync(tree, { recursive: true, force: true });
});

/** A repository small enough to break, with this one's vitest and its configuration. */
function makeTree(files: Record<string, string>): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "gate-selection-")));
  trees.push(root);
  const all = { "frontend/package.json": '{"private": true}', "frontend/src/test/setup.ts": "", ...files };
  for (const [path, text] of Object.entries(all)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  mkdirSync(dirname(join(root, SELECTOR)), { recursive: true });
  cpSync(join(REPO_ROOT, SELECTOR), join(root, SELECTOR));
  for (const name of ["vitest.config.ts", "tsconfig.json"]) {
    cpSync(join(REPO_ROOT, "frontend", name), join(root, "frontend", name));
  }
  symlinkSync(realpathSync(join(REPO_ROOT, "frontend/node_modules")), join(root, "frontend/node_modules"));
  return root;
}

// Joined here so that this file does not itself name a disk-reading function.
const DISK_READING = {
  readSync: "readFile" + "Sync",
  listSync: "readdir" + "Sync",
  readAsync: "readFile" + "(",
  shell: "exec" + "Sync",
  program: "execFile" + "Sync",
  child: "spawn" + "Sync",
};

const HEALTHY: Record<string, string> = {
  "frontend/src/lib/leaf.ts": "export const leaf = 1;\n",
  "frontend/src/lib/branch.ts": 'import { leaf } from "@/lib/leaf";\nexport const branch = leaf;\n',
  "frontend/src/messages/en.json": "{}",
  "frontend/src/messages-core/en.json": "{}",
  "frontend/src/addons/alpha/messages/en.json": "{}",
  "frontend/src/direct.test.ts": 'import { leaf } from "./lib/leaf";\nit("t", () => void leaf);\n',
  "frontend/src/addons/alpha/through.test.ts":
    'import { branch } from "@/lib/branch";\nit("t", () => void branch);\n',
  "frontend/src/message.test.ts": 'import en from "./messages/en.json";\nit("t", () => void en);\n',
  "frontend/src/unrelated.test.ts": 'it("t", () => {});\n',
  "frontend/e2e-layout/page.spec.ts": `// ${DISK_READING.readSync}\n`,
  ...Object.fromEntries(
    Object.entries(DISK_READING).map(([key, name]) => [`frontend/src/disk/${key}.test.ts`, `// ${name}\n`]),
  ),
};
const HEALTHY_CHANGES = [
  present("frontend/src/lib/leaf.ts"),
  present("frontend/src/addons/alpha/messages/en.json"),
  deleted("frontend/src/gone.test.ts"),
];
const HEALTHY_FILES = [
  "src/addons/alpha/through.test.ts",
  "src/direct.test.ts",
  ...Object.keys(DISK_READING).map((key) => `src/disk/${key}.test.ts`),
  "src/message.test.ts",
].sort();

/**
 * Every change here is one that narrows, next to a trigger it resembles. They
 * share one call because each call builds the whole module graph.
 */
const NARROWING = [
  present("frontend/src/lib/pageJump.ts"),
  present("frontend/src/addons/knowledge/graph/forceLayout.ts"),
  present("frontend/src/messages-core/ja.json"),
  present("frontend/src/app/globals.css"),
  present("frontend/src/lib/__tests__/format.test.ts"),
  present("frontend/e2e-layout/sidebar-shell.spec.ts"),
  present("frontend/README.md"),
  present("frontend/eslint.config.mjs"),
  present("frontend/playwright-layout.config.ts"),
  present("frontend/scripts/check-coverage-denominator.mjs"),
  present("mcp-server/package.json"),
  present("mcp-server/pnpm-lock.yaml"),
  present("mcp-server/tsconfig.json"),
  deleted("frontend/src/lib/__tests__/gone.test.ts"),
  deleted("frontend/src/addons/knowledge/__tests__/gone.test.tsx"),
  deleted("backend/app/gone.py"),
];
let narrowing: Promise<Selection> | undefined;
const narrowed = async () => filesOf(await (narrowing ??= select(REPO_ROOT, NARROWING)));

// SPEC-CORE-222 I7
describe("SPEC-CORE-222 selection in this repository", () => {
  it.each([
    ["a direct importer", "src/lib/__tests__/pageJump.inbox.test.ts"],
    ["an importer through another module", "src/lib/__tests__/folderBrowse.test.ts"],
    ["an addon file's importer", "src/addons/knowledge/__tests__/forceLayout.test.ts"],
    ["an importer of the generated messages", "src/components/loft/__tests__/LoftPlayer.readFailure.ja.test.tsx"],
    ["a test that reads the stylesheet from disk", "src/__tests__/design-tokens.test.ts"],
    ["a changed test file", "src/lib/__tests__/format.test.ts"],
  ])("chooses %s", async (_what, file) => {
    expect(await narrowed()).toContain(file);
  }, GRAPH_TIMEOUT);

  it("leaves out unaffected tests, deleted tests and Playwright specs", async () => {
    const files = await narrowed();
    expect(files).not.toContain("src/lib/__tests__/epubToc.test.ts");
    expect(files.filter((f) => f.includes("gone.test") || f.startsWith("e2e-"))).toEqual([]);
    expect(files).toEqual([...new Set(files)].sort());
  }, GRAPH_TIMEOUT);
});

// SPEC-CORE-222 I11, item 1 step 4
describe("SPEC-CORE-222 changes that run everything", () => {
  it.each<[string, Change[]]>([
    ["package.json", [present("frontend/package.json")]],
    ["the lockfile", [present("frontend/pnpm-lock.yaml")]],
    ["the workspace file", [present("frontend/pnpm-workspace.yaml")]],
    ["tsconfig.json", [present("frontend/tsconfig.json")]],
    ["another tsconfig", [present("frontend/tsconfig.build.json")]],
    ["the vitest configuration", [present("frontend/vitest.config.ts")]],
    ["the message merge script", [present("frontend/scripts/merge-addon-messages.mjs")]],
    ["setup-addons.sh", [present("setup-addons.sh")]],
    ["a dependency patch", [present("frontend/patches/vaul@1.1.2.patch")]],
    ["the test setup", [present("frontend/src/test/setup.ts")]],
    ["a deleted module", [deleted("frontend/src/lib/gone.ts")]],
    ["a deleted addon module", [deleted("frontend/src/addons/knowledge/gone.ts")]],
    ["a deleted Playwright spec", [deleted("frontend/e2e-layout/gone.spec.ts")]],
    ["a renamed module", [deleted("frontend/src/lib/gone.ts"), present("frontend/src/lib/pageJump.ts")]],
  ])("runs everything for %s, and not for its look-alikes", async (_what, trigger) => {
    const alone = await select(REPO_ROOT, trigger);
    expect(alone).toEqual({ everything: expect.stringMatching(/\S/) });
    expect((await narrowed()).length).toBeGreaterThan(0);
  }, GRAPH_TIMEOUT);

  it("runs everything for a trigger listed after other changes", async () => {
    const selection = await select(REPO_ROOT, [...NARROWING, present("frontend/package.json")]);
    expect(selection).toEqual({ everything: expect.stringMatching(/\S/) });
  }, GRAPH_TIMEOUT);
});

function runCommand(root: string, input: string): Promise<{ code: number | null; stdout: string }> {
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, [SELECTOR], { cwd: root, stdio: ["pipe", "pipe", "inherit"] });
    let stdout = "";
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.on("error", fail);
    child.on("close", (code) => done({ code, stdout }));
    child.stdin.end(input);
  });
}

describe("SPEC-CORE-222 selection in a small tree", () => {
  // SPEC-CORE-222 I7: each disk-reading name, an alias, an addon test and an addon's messages
  it("chooses exactly the affected and the disk-reading tests", async () => {
    expect(await select(makeTree(HEALTHY), HEALTHY_CHANGES)).toEqual({ files: HEALTHY_FILES });
  }, GRAPH_TIMEOUT);

  // SPEC-CORE-222 I7: the form the gate calls
  it("gives the same answer as a command", async () => {
    const input = HEALTHY_CHANGES.map((c) => `${c.deleted ? "D" : "M"}\t${c.path}\n`).join("");
    const { code, stdout } = await runCommand(makeTree(HEALTHY), input);
    expect(code).toBe(0);
    expect(JSON.parse(stdout)).toEqual({ files: HEALTHY_FILES });
  }, GRAPH_TIMEOUT);

  // SPEC-CORE-222 I11: the form the gate calls
  it("runs everything for a deleted module given to the command", async () => {
    const { stdout } = await runCommand(makeTree(HEALTHY), "D\tfrontend/src/lib/gone.ts\n");
    expect(JSON.parse(stdout)).toEqual({ everything: expect.stringMatching(/\S/) });
  }, GRAPH_TIMEOUT);

  // SPEC-CORE-222 I9
  it.each([
    ["a syntax error", "export const = ;\n"],
    ["an import that does not resolve", 'import "./missing";\n'],
    ["an aliased import that does not resolve", 'import "@/missing";\n'],
  ])("runs everything when a module elsewhere has %s", async (_what, text) => {
    const root = makeTree({
      ...HEALTHY,
      "frontend/src/broken.ts": text,
      "frontend/src/broken.test.ts": 'import "./broken";\n',
    });
    expect(await select(root, HEALTHY_CHANGES)).toEqual({ everything: expect.stringMatching(/\S/) });
  }, GRAPH_TIMEOUT);
});
