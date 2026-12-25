import { existsSync, readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const FRONTEND = join(ROOT, "frontend");
const FRONTEND_PREFIX = "frontend/";
const DISK_READING = [
  "readFileSync",
  "readdirSync",
  "readFile(",
  "execSync",
  "execFileSync",
  "spawnSync",
];

function isVitestTest(path) {
  if (!path.startsWith(FRONTEND_PREFIX)) return false;
  const rel = path.slice(FRONTEND_PREFIX.length);
  for (const dir of ["e2e-layout", "e2e-components", "e2e-epub", "node_modules"]) {
    if (rel === dir || rel.startsWith(`${dir}/`)) return false;
  }
  return /\.(test|spec)\.[cm]?[jt]sx?$/.test(rel);
}

function everythingTrigger(changes) {
  for (const { path, deleted } of changes) {
    if (
      path === "setup-addons.sh" ||
      path === "frontend/package.json" ||
      path === "frontend/pnpm-lock.yaml" ||
      path === "frontend/pnpm-workspace.yaml" ||
      path === "frontend/vitest.config.ts" ||
      path === "frontend/scripts/merge-addon-messages.mjs" ||
      /^frontend\/tsconfig[^/]*\.json$/.test(path) ||
      path.startsWith("frontend/patches/") ||
      path.startsWith("frontend/src/test/")
    ) {
      return `changed path ${path} can affect every test file`;
    }
    if (deleted && path.startsWith(FRONTEND_PREFIX) && !isVitestTest(path)) {
      return `deleted file ${path} may be imported by any test`;
    }
  }
  return null;
}

function generatedMessages() {
  const dir = join(FRONTEND, "src", "messages");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .map((name) => resolve(dir, name));
}

function changedPaths(changes) {
  const changed = new Set();
  let messagesChanged = false;
  for (const { path } of changes) {
    if (!path.startsWith(FRONTEND_PREFIX)) continue;
    const rel = path.slice(FRONTEND_PREFIX.length);
    changed.add(resolve(FRONTEND, rel));
    if (
      rel.startsWith("src/messages-core/") ||
      /^src\/addons\/[^/]+\/messages\//.test(rel)
    ) {
      messagesChanged = true;
    }
  }
  if (messagesChanged) {
    for (const file of generatedMessages()) changed.add(file);
  }
  return changed;
}

async function getTestDependencies(project, specPath) {
  const deps = new Set();
  const addImports = async (filepath) => {
    if (deps.has(filepath)) return;
    deps.add(filepath);
    const mod = project.vite.moduleGraph.getModuleById(filepath);
    const transformed =
      mod?.ssrTransformResult || (await project.vitenode.transformRequest(filepath));
    if (!transformed) return;
    const dependencies = [
      ...(transformed.deps || []),
      ...(transformed.dynamicDeps || []),
    ];
    await Promise.all(
      dependencies.map(async (dep) => {
        const raw = dep.startsWith("/@fs/")
          ? dep.slice(process.platform === "win32" ? 5 : 4)
          : join(project.config.root, dep);
        const fsPath = resolve(raw.split("?")[0].split("#")[0]);
        if (fsPath.includes("node_modules")) return;
        if (!existsSync(fsPath)) {
          const unresolved =
            dep.startsWith(".") ||
            dep.startsWith("@/") ||
            (dep.startsWith("/") && !dep.startsWith("/@"));
          if (unresolved) {
            throw new Error(`cannot resolve ${dep} imported by ${filepath}`);
          }
          return;
        }
        if (!deps.has(fsPath)) await addImports(fsPath);
      }),
    );
  };
  await addImports(specPath);
  deps.delete(specPath);
  return deps;
}

async function choose(changes) {
  const trigger = everythingTrigger(changes);
  if (trigger) return { everything: trigger };

  const changed = changedPaths(changes);
  const require = createRequire(join(FRONTEND, "package.json"));
  const { createVitest } = await import(
    pathToFileURL(require.resolve("vitest/node")).href
  );
  const vitest = await createVitest("test", {
    run: true,
    watch: false,
    root: FRONTEND,
    logLevel: "silent",
  });
  try {
    const project = vitest.projects[0] ?? vitest.getRootProject();
    const { testFiles } = await project.globTestFiles();
    const tests = [...new Set(testFiles.map((file) => resolve(file)))].sort();
    const chosen = new Set();

    for (const test of tests) {
      const text = readFileSync(test, "utf8");
      if (DISK_READING.some((name) => text.includes(name))) chosen.add(test);
      if (changed.has(test)) chosen.add(test);
    }

    for (const test of tests) {
      const deps = await getTestDependencies(project, test);
      if (chosen.has(test)) continue;
      for (const dep of deps) {
        if (changed.has(dep)) {
          chosen.add(test);
          break;
        }
      }
    }

    const files = [...chosen]
      .map((file) => relative(FRONTEND, file).split(sep).join("/"))
      .filter((file) => !file.startsWith("../"))
      .sort();
    return { files };
  } finally {
    await vitest.close();
  }
}

export async function selectTests(changes) {
  try {
    return await choose(changes);
  } catch (error) {
    return { everything: error instanceof Error ? error.message : String(error) };
  }
}

async function main() {
  let input = "";
  process.stdin.setEncoding("utf8");
  for await (const chunk of process.stdin) input += chunk;
  const changes = [];
  for (const line of input.split("\n")) {
    if (!line) continue;
    const tab = line.indexOf("\t");
    if (tab === -1) {
      changes.push({ path: line, deleted: false });
    } else {
      changes.push({
        path: line.slice(tab + 1),
        deleted: line.slice(0, tab) === "D",
      });
    }
  }
  process.stdout.write(JSON.stringify(await selectTests(changes)) + "\n");
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  main().catch((error) => {
    process.stdout.write(
      JSON.stringify({
        everything: error instanceof Error ? error.message : String(error),
      }) + "\n",
    );
  });
}
