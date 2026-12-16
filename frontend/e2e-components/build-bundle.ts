/**
 * Bundle the fixture — with the real components in it — before the run.
 */

import { build } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import buildFixtureCss from "../e2e-layout/build-fixture-css";

export const FIXTURE_DIR = join(__dirname, "fixtures");
export const OUT_DIR = join(__dirname, ".build");
export const PAGE = join(OUT_DIR, "index.html");

export default async function buildComponentFixture(): Promise<void> {
  buildFixtureCss();

  await build({
    root: FIXTURE_DIR,
    base: "./",
    logLevel: "warn",
    plugins: [
      react(),
      {
        // An addon file sits outside `frontend/`, so its own packages do not
        // resolve from there; the fixture supplies them from `frontend/`.
        name: "addon-packages-from-frontend",
        async resolveId(id, importer, options) {
          if (!importer || !importer.includes("/addons/knowledge/")) return null;
          if (!/^(gray-matter|@codemirror\/[a-z-]+)$/.test(id)) return null;
          return this.resolve(id, join(__dirname, "..", "package.json"), {
            ...options,
            skipSelf: true,
          });
        },
      },
    ],
    resolve: {
      // No `preserveSymlinks`: under pnpm keeping the symlink path stops a
      // dependency's own dependency from resolving (`next-intl` →
      // `use-intl`).
      // Addon slot modules are not part of the fixture: bundling them would
      // assert about whichever addon commits core points at, and they resolve
      // their packages from outside `frontend/`. The Ask-thread case and the
      // Knowledge measurements import addon files by path on purpose, so the
      // package aliases below let those files' bare imports resolve to the
      // fixture's copies.
      alias: [
        { find: /^@\/lib\/addons$/, replacement: resolve(__dirname, "stubs", "addons.ts") },
        { find: /^mermaid$/, replacement: resolve(__dirname, "stubs", "mermaid.ts") },
        // Knowledge's page and rows are drawn in the fixture so their layout
        // can be measured; only its slot module stays a stub.
        {
          find: /^@\/addons\/knowledge\/(.*)$/,
          replacement: resolve(__dirname, "..", "src", "addons", "knowledge", "$1"),
        },
        { find: /^@\/addons\/.*$/, replacement: resolve(__dirname, "stubs", "addon-slots.ts") },
        { find: "@", replacement: resolve(__dirname, "..", "src") },
        {
          find: /^next\/link$/,
          replacement: resolve(__dirname, "..", "node_modules", "next", "link.js"),
        },
        { find: "next/navigation", replacement: resolve(__dirname, "stubs", "next-navigation.ts") },
        { find: /^react$/, replacement: resolve(__dirname, "..", "node_modules", "react") },
        { find: /^react-dom$/, replacement: resolve(__dirname, "..", "node_modules", "react-dom") },
        { find: /^react\/jsx-runtime$/, replacement: resolve(__dirname, "..", "node_modules", "react", "jsx-runtime.js") },
        { find: /^react\/jsx-dev-runtime$/, replacement: resolve(__dirname, "..", "node_modules", "react", "jsx-dev-runtime.js") },
        { find: /^next-intl$/, replacement: resolve(__dirname, "..", "node_modules", "next-intl") },
        { find: /^lucide-react$/, replacement: resolve(__dirname, "..", "node_modules", "lucide-react") },
        { find: /^markdown-it$/, replacement: resolve(__dirname, "..", "node_modules", "markdown-it") },
      ],
    },
    build: {
      outDir: OUT_DIR,
      emptyOutDir: true,
      // A classic script, so the run needs no server: a `type="module"`
      // script is refused by Chrome over `file://` (CORS on a `null`
      // origin).
      rollupOptions: { output: { format: "iife", inlineDynamicImports: true } },
      modulePreload: false,
      target: "es2020",
    },
  });

  // Vite writes the entry as a module script whatever the output format.
  // `defer`, not nothing: vite puts the tag in the `<head>`, and a classic
  // script there runs before `#root` exists.
  const html = readFileSync(PAGE, "utf8");
  const classic = html
    .replace(/\s+type="module"/g, " defer")
    .replace(/\s+crossorigin/g, "");
  if (classic === html) {
    throw new Error(
      `${PAGE} has no module script to rewrite — vite's html output changed ` +
        `shape, and the page would load nothing while every case here waits ` +
        `for a body that never becomes ready.`,
    );
  }
  writeFileSync(PAGE, classic);
}
