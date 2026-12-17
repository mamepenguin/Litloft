import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve, dirname, relative } from "node:path";

import { stripComments } from "./helpers/sourceScan";

/**
 * SPEC-CORE-213 I3 and SPEC-ADDON-214: a press takes the hover look, so a
 * reveal keyed on a group or peer hover would light on every press. Reveals
 * use the hover-only variants instead.
 *
 * Variant names are assembled from pieces so this file is not itself a
 * Tailwind source for the utilities it forbids.
 */

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const SELF = fileURLToPath(import.meta.url);
const SRC = resolve(REPO_ROOT, "frontend/src");
const ADDONS_DIR = resolve(REPO_ROOT, "addons");
const ADDON_LINK_DIR = resolve(SRC, "addons");

const HOVER = "hover";
const GROUP_HOVER = `group-${HOVER}`;
const PEER_HOVER = `peer-${HOVER}`;
const ONLY = "-only";

const SOURCE_ROOTS: Array<[string, string]> = [
  ["frontend/src", SRC],
  ...(existsSync(ADDONS_DIR)
    ? readdirSync(ADDONS_DIR, { withFileTypes: true })
        .filter((e) => e.isDirectory())
        .map((e): [string, string] => [
          `addons/${e.name}/frontend`,
          resolve(ADDONS_DIR, e.name, "frontend"),
        ])
    : []),
];

interface Source {
  rel: string;
  body: string;
}

function allSources(): Source[] {
  const out: Source[] = [];
  for (const [label, root] of SOURCE_ROOTS) {
    if (!existsSync(root)) continue;
    const walk = (dir: string) => {
      if (dir === ADDON_LINK_DIR) return;
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = resolve(dir, entry.name);
        if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
        if (entry.name === "__tests__") continue;
        if (!existsSync(full)) continue;
        if (statSync(full).isDirectory()) walk(full);
        else if (
          /\.(tsx?|css)$/.test(entry.name) &&
          !/\.test\.tsx?$/.test(entry.name) &&
          full !== SELF
        ) {
          const rel =
            label === "frontend/src"
              ? `frontend/src/${relative(SRC, full)}`
              : `${label}/${relative(root, full)}`;
          out.push({ rel, body: stripComments(readFileSync(full, "utf-8")) });
        }
      }
    };
    walk(root);
  }
  return out;
}

const SOURCES = allSources();

function sourceOf(rel: string): string {
  const found = SOURCES.find((s) => s.rel === rel);
  if (!found) throw new Error(`${rel} is not among the scanned sources`);
  return found.body;
}

/** Every whitespace-separated token inside any string literal of the file. */
function classTokens(body: string): string[] {
  const out: string[] = [];
  for (const m of body.matchAll(/"([^"\n]*)"|'([^'\n]*)'|`([^`]*)`/g)) {
    const text = m[1] ?? m[2] ?? m[3] ?? "";
    for (const token of text.split(/\s+/)) if (token) out.push(token);
  }
  return out;
}

/**
 * Splits a Tailwind token into its variants and its utility, keeping an
 * arbitrary value's colons inside the utility.
 */
function splitToken(token: string): { variants: string[]; utility: string } {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of token) {
    if (ch === "[" || ch === "(") depth++;
    if (ch === "]" || ch === ")") depth--;
    if (ch === ":" && depth === 0) {
      parts.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  return { variants: parts, utility: current.replace(/^!/, "").replace(/^-/, "") };
}

const DISPLAY =
  /^(block|inline|inline-block|flex|inline-flex|grid|inline-grid|hidden|contents|flow-root|list-item|table|inline-table|table-[a-z-]+)$/;
const VISIBILITY = /^(visible|invisible|collapse)$/;
const OPACITY = /^opacity-/;
const HEIGHT = /^(h|min-h|max-h|size)-/;
const TRANSFORM = /^(transform|transform-none|scale|scale-x|scale-y|translate|translate-x|translate-y|rotate|skew|skew-x|skew-y)(-|$)/;

function changesRevealProperty(utility: string): boolean {
  return (
    OPACITY.test(utility) ||
    VISIBILITY.test(utility) ||
    DISPLAY.test(utility) ||
    HEIGHT.test(utility) ||
    TRANSFORM.test(utility)
  );
}

const REVEAL_VARIANT = new RegExp(`^(${GROUP_HOVER}(/[\\w-]+)?|${PEER_HOVER}(/[\\w-]+)?)$`);

interface Offence {
  where: string;
  token: string;
}

function revealOffences(): Offence[] {
  const out: Offence[] = [];
  for (const { rel, body } of SOURCES) {
    for (const token of classTokens(body)) {
      const { variants, utility } = splitToken(token);
      if (variants.length === 0) continue;
      const keyedOnHover = variants.some((v) => REVEAL_VARIANT.test(v));
      if (keyedOnHover && changesRevealProperty(utility)) {
        out.push({ where: rel, token });
      }
      if (variants.includes(HOVER) && utility === "line-clamp-none") {
        out.push({ where: rel, token });
      }
    }
  }
  return out;
}

function hoverOnlyTokens(body: string): string[] {
  const variant = new RegExp(
    `^(${GROUP_HOVER}${ONLY}(/[\\w-]+)?|${PEER_HOVER}${ONLY}(/[\\w-]+)?|${HOVER}${ONLY})$`,
  );
  return classTokens(body).filter((token) =>
    splitToken(token).variants.some((v) => variant.test(v)),
  );
}

describe("SPEC-CORE-213 I3 no reveal is keyed on a group or peer hover", () => {
  it("finds no group-hover, named group-hover or peer-hover utility that sets opacity, visibility, display, height or transform, and no hover line-clamp-none, in core or a checked-out addon", () => {
    expect(splitToken(`${GROUP_HOVER}/cue:pointer-coarse:opacity-100`)).toEqual({
      variants: [`${GROUP_HOVER}/cue`, "pointer-coarse"],
      utility: "opacity-100",
    });
    expect(splitToken(`${GROUP_HOVER}:h-[calc(1px+2px)]`).utility).toBe("h-[calc(1px+2px)]");
    expect(changesRevealProperty("scale-105")).toBe(true);
    expect(changesRevealProperty("text-accent")).toBe(false);
    const roots = new Set(SOURCES.map((s) => s.rel.split("/").slice(0, 2).join("/")));
    expect(roots.has("frontend/src")).toBe(true);
    expect([...roots].some((r) => r.startsWith("addons/"))).toBe(true);

    expect(revealOffences()).toEqual([]);
  });
});

/**
 * The reveal table of SPEC-CORE-213 §1, each site in its hover-only form. A
 * file whose reveal is written some other way, or was removed, shows up here
 * instead of passing the scan above by having no reveal at all.
 */
const REVEAL_SITES: Array<{ rel: string; atLeast: number }> = [
  { rel: "frontend/src/components/MatchOverlay.tsx", atLeast: 1 },
  { rel: "frontend/src/components/rowFurniture.ts", atLeast: 1 },
  { rel: "frontend/src/components/JustifiedFileCell.tsx", atLeast: 1 },
  { rel: "frontend/src/components/FileCard.tsx", atLeast: 1 },
  { rel: "frontend/src/components/sidebar/ItemDragHandle.tsx", atLeast: 1 },
  { rel: "frontend/src/components/sidebar/SectionDragHandle.tsx", atLeast: 1 },
  { rel: "frontend/src/components/inbox/InboxRow.tsx", atLeast: 1 },
  { rel: "frontend/src/components/FileDetail/SubtitlesSection.tsx", atLeast: 1 },
  { rel: "frontend/src/components/trash/TrashFileList.tsx", atLeast: 1 },
  { rel: "frontend/src/components/trash/TrashFileGrid.tsx", atLeast: 1 },
  { rel: "frontend/src/components/missing/MissingFileList.tsx", atLeast: 1 },
  { rel: "frontend/src/components/missing/MissingFileGrid.tsx", atLeast: 1 },
  { rel: "frontend/src/components/epub/EpubPositionBar.tsx", atLeast: 1 },
  { rel: "frontend/src/components/player/layer/PlayerLayer.tsx", atLeast: 4 },
  { rel: "frontend/src/components/VideoPreview.tsx", atLeast: 1 },
  { rel: "frontend/src/components/PropertiesPanel.tsx", atLeast: 1 },
];

describe("SPEC-CORE-213 §1 every site of the reveal table uses a hover-only variant", () => {
  for (const { rel, atLeast } of REVEAL_SITES) {
    it(`${rel} reveals with at least ${atLeast} hover-only utilit${atLeast === 1 ? "y" : "ies"}`, () => {
      expect(hoverOnlyTokens(sourceOf(rel)).length).toBeGreaterThanOrEqual(atLeast);
    });
  }

  it("PropertiesPanel shows its full value with the hover-only line-clamp-none", () => {
    expect(
      classTokens(sourceOf("frontend/src/components/PropertiesPanel.tsx")).filter(
        (t) => splitToken(t).utility === "line-clamp-none" && splitToken(t).variants.includes(`${HOVER}${ONLY}`),
      ),
    ).not.toEqual([]);
  });

  it("keeps the sixteen row-action reveals, now as a hover-only opacity-100 beside opacity-0", () => {
    const pair = new RegExp(`(^|\\s)${GROUP_HOVER}${ONLY}(/[\\w-]+)?:opacity-100(\\s|$)`);
    let count = 0;
    for (const { body } of SOURCES) {
      for (const m of body.matchAll(/"([^"\n]*)"|'([^'\n]*)'|`([^`]*)`/g)) {
        const classes = m[1] ?? m[2] ?? m[3] ?? "";
        if (/(^|\s)opacity-0(\s|$)/.test(classes) && pair.test(classes)) count++;
      }
    }
    expect(count).toBe(16);
  });
});

describe("SPEC-ADDON-214 the addon reveal sites", () => {
  const TRANSCRIPT = "addons/intelligence/frontend/TranscriptSection.tsx";
  const SIMILAR = "addons/intelligence/frontend/SimilarFilesSection.tsx";

  it("intelligence TranscriptSection reveals the cue's actions with the named hover-only variant", () => {
    const tokens = hoverOnlyTokens(sourceOf(TRANSCRIPT));
    expect(tokens.some((t) => splitToken(t).variants.includes(`${GROUP_HOVER}${ONLY}/cue`))).toBe(true);
  });

  it("intelligence SimilarFilesSection scales no thumbnail on a hover of any kind", () => {
    const scales = classTokens(sourceOf(SIMILAR)).filter((t) => {
      const { variants, utility } = splitToken(t);
      return variants.some((v) => v.includes(HOVER)) && /^scale(-|$)/.test(utility);
    });
    expect(scales).toEqual([]);
  });
});
