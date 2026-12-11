import matter from "gray-matter";
import { dump, load } from "js-yaml";

// Mirrors core's backend/app/schemas.py::TagUpdate.validate_tags and
// knowledge's _normalise_tags. Python's `re.UNICODE` makes ``\w``
// match CJK letters; JS ``\w`` stays ASCII-only even under the ``u``
// flag, so we spell the Unicode classes explicitly here
// (``\p{L}\p{N}_-``). Drift here means a tag that looks OK in the UI
// gets silently dropped server-side.
const TAG_RE = /^[\p{L}\p{N}_-]+$/u;
const MAX_TAGS = 10;
const MAX_TAG_LEN = 30;

const BLOCK_DELIM = "---";

export interface ParsedNote {
  metadata: Record<string, unknown>;
  body: string;
}

export function parseNote(content: string): ParsedNote {
  try {
    const parsed = matter(content);
    return {
      metadata: (parsed.data ?? {}) as Record<string, unknown>,
      body: parsed.content ?? "",
    };
  } catch {
    return { metadata: {}, body: content };
  }
}

export function extractValidTags(metadata: Record<string, unknown>): string[] {
  const raw = metadata["tags"];
  if (!Array.isArray(raw)) return [];
  const capped = raw.slice(0, MAX_TAGS * 10);
  const seen = new Map<string, string>();
  for (const item of capped) {
    if (typeof item !== "string") continue;
    const name = item.trim();
    if (!name || name.length > MAX_TAG_LEN) continue;
    if (!TAG_RE.test(name)) continue;
    const key = name.toLowerCase();
    if (!seen.has(key)) seen.set(key, name);
    if (seen.size >= MAX_TAGS) break;
  }
  return Array.from(seen.values());
}

export class TagEditRefusedError extends Error {
  constructor() {
    super("The note's frontmatter cannot be read");
    this.name = "TagEditRefusedError";
  }
}

type Block =
  | { kind: "none" }
  | { kind: "unreadable" }
  | {
      kind: "block";
      bom: string;
      lines: string[];
      close: number;
      metadata: Record<string, unknown>;
    };

function splitBlock(content: string): Block {
  const bom = content.startsWith("\ufeff") ? "\ufeff" : "";
  const rest = content.slice(bom.length);
  const firstLine = rest.split("\n")[0].replace(/\r$/, "");
  if (firstLine !== BLOCK_DELIM) return { kind: "none" };
  if (!rest.startsWith(`${BLOCK_DELIM}\n`)) return { kind: "unreadable" };

  const lines = rest.slice(BLOCK_DELIM.length + 1).split("\n");
  const close = lines.findIndex((line) => line.trim() === BLOCK_DELIM);
  if (close === -1) return { kind: "unreadable" };

  let loaded: unknown;
  try {
    loaded = load(lines.slice(0, close).join("\n"), { json: true });
  } catch {
    return { kind: "unreadable" };
  }
  if (loaded === null || loaded === undefined) loaded = {};
  if (typeof loaded !== "object" || Array.isArray(loaded) || loaded instanceof Date) {
    return { kind: "unreadable" };
  }
  return {
    kind: "block",
    bom,
    lines,
    close,
    metadata: loaded as Record<string, unknown>,
  };
}

function isBlank(line: string): boolean {
  return line.trim() === "";
}

function spanEndFor(lines: string[], start: number, close: number): number {
  let end = start + 1;
  for (let i = start + 1; i < close; i++) {
    const line = lines[i];
    const first = line[0];
    // A column-0 line that is neither blank nor a sequence item closes the
    // span; a blank line joins it only when a later span line follows.
    if (line !== "" && first !== "-" && first !== " " && first !== "\t") break;
    if (!isBlank(line)) end = i + 1;
  }
  return end;
}

interface ItemRange {
  start: number;
  end: number;
}

function blockItems(lines: string[], tagsLine: number, end: number): ItemRange[] {
  let indent: number | null = null;
  const starts: number[] = [];
  for (let i = tagsLine + 1; i < end; i++) {
    const match = /^([ \t]*)-(?:[ \t]|$)/.exec(lines[i]);
    if (!match) continue;
    if (indent === null) indent = match[1].length;
    if (match[1].length === indent) starts.push(i);
  }
  return starts.map((start, index) => ({
    start,
    end: index + 1 < starts.length ? starts[index + 1] : end,
  }));
}

function entryText(value: unknown): string | null {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number") return String(value).trim();
  return null;
}

function matches(value: unknown, tag: string): boolean {
  const text = entryText(value);
  return text !== null && text.toLowerCase() === tag.toLowerCase();
}

// PyYAML resolves these plain scalars to a non-string type, so writing one
// unquoted would change its value for core even when js-yaml keeps the text.
const YAML11_NON_STRING: RegExp[] = [
  /^(?:yes|Yes|YES|no|No|NO|true|True|TRUE|false|False|FALSE|on|On|ON|off|Off|OFF)$/,
  /^(?:~|null|Null|NULL|)$/,
  /^(?:[-+]?(?:[0-9][0-9_]*)\.[0-9_]*(?:[eE][-+][0-9]+)?|\.[0-9][0-9_]*(?:[eE][-+][0-9]+)?|[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+\.[0-9_]*|[-+]?\.(?:inf|Inf|INF)|\.(?:nan|NaN|NAN))$/,
  /^(?:[-+]?0b[0-1_]+|[-+]?0[0-7_]+|[-+]?(?:0|[1-9][0-9_]*)|[-+]?0x[0-9a-fA-F_]+|[-+]?[1-9][0-9_]*(?::[0-5]?[0-9])+)$/,
  /^(?:[0-9]{4}-[0-9]{2}-[0-9]{2}|[0-9]{4}-[0-9]{1,2}-[0-9]{1,2}(?:[Tt]|[ \t]+)[0-9]{1,2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]*)?(?:[ \t]*(?:Z|[-+][0-9]{1,2}(?::[0-9]{2})?))?)$/,
  /^(?:<<)$/,
  /^(?:=)$/,
  /^(?:!|&|\*)$/,
];

type ScalarContext = "flow" | "block";

function readsAsString(text: string, context: ScalarContext): boolean {
  try {
    if (context === "flow") {
      const loaded = load(`[${text}]`, { json: true });
      return Array.isArray(loaded) && loaded.length === 1 && loaded[0] === text;
    }
    const loaded = load(`- ${text}`, { json: true });
    return Array.isArray(loaded) && loaded.length === 1 && loaded[0] === text;
  } catch {
    return false;
  }
}

function quote(text: string): string {
  // A single-quoted YAML scalar folds a literal line break to a space, so
  // values carrying one need js-yaml's escaped double-quoted form.
  if (/[\n\r]/.test(text)) return dump(text).trim();
  return `'${text.replace(/'/g, "''")}'`;
}

function writeScalar(text: string, context: ScalarContext): string {
  const plain =
    text.length > 0 &&
    !YAML11_NON_STRING.some((pattern) => pattern.test(text)) &&
    readsAsString(text, context);
  return plain ? text : quote(text);
}

function writeValue(value: unknown, context: ScalarContext): string {
  if (typeof value === "string") return writeScalar(value, context);
  return dump(value, { flowLevel: 0, lineWidth: -1, noRefs: true })
    .trim()
    .replace(/\n\s*/g, " ");
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, index) => deepEqual(item, b[index]));
  }
  if (typeof a === "object" && a !== null && typeof b === "object" && b !== null) {
    const aKeys = Object.keys(a);
    const bKeys = Object.keys(b);
    if (aKeys.length !== bKeys.length) return false;
    return aKeys.every(
      (key) =>
        Object.prototype.hasOwnProperty.call(b, key) &&
        deepEqual(
          (a as Record<string, unknown>)[key],
          (b as Record<string, unknown>)[key],
        ),
    );
  }
  return false;
}

function sameOtherKeys(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): boolean {
  const withoutTags = (source: Record<string, unknown>) => {
    const copy = { ...source };
    delete copy["tags"];
    return copy;
  };
  return deepEqual(withoutTags(before), withoutTags(after));
}

function blockCheckPasses(
  lines: string[],
  close: number,
  before: Record<string, unknown>,
  intended: unknown[],
): boolean {
  let loaded: unknown;
  try {
    loaded = load(lines.slice(0, close).join("\n"), { json: true });
  } catch {
    return false;
  }
  if (loaded === null || loaded === undefined) loaded = {};
  if (typeof loaded !== "object" || Array.isArray(loaded) || loaded instanceof Date) {
    return false;
  }
  const after = loaded as Record<string, unknown>;
  if (!sameOtherKeys(before, after)) return false;
  if (intended.length === 0) return after["tags"] === undefined || after["tags"] === null;
  return Array.isArray(after["tags"]) && deepEqual(after["tags"], intended);
}

/**
 * Apply removals and additions to a note's frontmatter ``tags:`` list in
 * text: every byte outside the list's span is kept.
 *
 * Throws ``TagEditRefusedError`` when the block cannot be read, ``tags`` is
 * not a list, more than one ``tags:`` line sits at column 0, or the edited
 * block no longer reads as the intended metadata.
 */
export function editTags(
  content: string,
  remove: readonly string[],
  add: readonly string[],
): string {
  const block = splitBlock(content);
  if (block.kind === "unreadable") throw new TagEditRefusedError();

  const tagsLines =
    block.kind === "block"
      ? block.lines
          .slice(0, block.close)
          .map((line, index) => (line.startsWith("tags:") ? index : -1))
          .filter((index) => index !== -1)
      : [];
  if (tagsLines.length > 1) throw new TagEditRefusedError();

  const metadata = block.kind === "block" ? block.metadata : {};
  const hasTagsKey = Object.prototype.hasOwnProperty.call(metadata, "tags");
  const rawTags = metadata["tags"];
  if (hasTagsKey && !Array.isArray(rawTags) && rawTags !== null && rawTags !== "") {
    throw new TagEditRefusedError();
  }
  const original: unknown[] = Array.isArray(rawTags) ? rawTags : [];

  const removed = new Set<number>();
  for (const tag of remove) {
    original.forEach((value, index) => {
      if (matches(value, tag)) removed.add(index);
    });
  }
  const intended = original.filter((_, index) => !removed.has(index));
  const appended: string[] = [];
  for (const tag of add) {
    if (!TAG_RE.test(tag) || tag.length > MAX_TAG_LEN) continue;
    if (intended.some((value) => matches(value, tag))) continue;
    intended.push(tag);
    appended.push(tag);
  }
  if (removed.size === 0 && appended.length === 0) return content;

  if (block.kind === "none") {
    const front =
      `${BLOCK_DELIM}\ntags:\n` +
      appended.map((tag) => `  - ${writeScalar(tag, "block")}`).join("\n") +
      `\n${BLOCK_DELIM}\n\n`;
    const bom = content.startsWith("\ufeff") ? "\ufeff" : "";
    const result = bom + front + content.slice(bom.length);
    const created = splitBlock(result);
    if (
      created.kind !== "block" ||
      !blockCheckPasses(created.lines, created.close, {}, intended)
    ) {
      throw new TagEditRefusedError();
    }
    return result;
  }

  const tagsLine = tagsLines[0];
  const spanEnd =
    tagsLine === undefined
      ? tagsLine
      : spanEndFor(block.lines, tagsLine, block.close);
  const lines = [...block.lines];

  if (intended.length === 0) {
    if (spanEnd !== undefined && tagsLine !== undefined) {
      lines.splice(tagsLine, spanEnd - tagsLine);
    }
    const newClose = block.close - (spanEnd !== undefined && tagsLine !== undefined ? spanEnd - tagsLine : 0);
    const keyLines = lines.slice(0, newClose);
    const rawAfterClose = lines.slice(newClose + 1).join("\n");
    const body = rawAfterClose.startsWith("\n") ? rawAfterClose.slice(1) : rawAfterClose;
    const bodyFirstLine = body.split("\n")[0].replace(/\r$/, "");
    const onlyTags = Object.keys(metadata).every((key) => key === "tags");
    if (onlyTags && keyLines.every(isBlank) && bodyFirstLine !== BLOCK_DELIM) {
      return body;
    }
    if (!blockCheckPasses(lines, newClose, metadata, intended)) {
      throw new TagEditRefusedError();
    }
    return block.bom + `${BLOCK_DELIM}\n` + lines.join("\n");
  }

  if (tagsLine === undefined || spanEnd === undefined) {
    if (appended.length === 0) {
      if (!blockCheckPasses(lines, block.close, metadata, intended)) {
        throw new TagEditRefusedError();
      }
      return content;
    }
    lines.splice(
      block.close,
      0,
      "tags:",
      ...appended.map((tag) => `  - ${writeScalar(tag, "block")}`),
    );
    const newClose = block.close + 1 + appended.length;
    if (!blockCheckPasses(lines, newClose, metadata, intended)) {
      throw new TagEditRefusedError();
    }
    return block.bom + `${BLOCK_DELIM}\n` + lines.join("\n");
  }

  const keyAfter = block.lines[tagsLine].slice("tags:".length);
  const trimmed = keyAfter.trim();

  if (trimmed === "") {
    const items = blockItems(block.lines, tagsLine, spanEnd);
    const firstIndent = items.length
      ? (/^([ \t]*)-/.exec(block.lines[items[0].start])?.[1] ?? "  ")
      : "  ";
    const newSpan: string[] = [block.lines[tagsLine]];
    newSpan.push(...block.lines.slice(tagsLine + 1, items.length ? items[0].start : spanEnd));
    items.forEach((item, index) => {
      if (!removed.has(index)) newSpan.push(...block.lines.slice(item.start, item.end));
    });
    newSpan.push(...appended.map((tag) => `${firstIndent}- ${writeScalar(tag, "block")}`));
    lines.splice(tagsLine, spanEnd - tagsLine, ...newSpan);
    const newClose = block.close - (spanEnd - tagsLine) + newSpan.length;
    if (!blockCheckPasses(lines, newClose, metadata, intended)) {
      throw new TagEditRefusedError();
    }
    return block.bom + `${BLOCK_DELIM}\n` + lines.join("\n");
  }

  if (spanEnd === tagsLine + 1 && trimmed.startsWith("[") && trimmed.endsWith("]")) {
    lines[tagsLine] = `tags: [${intended.map((value) => writeValue(value, "flow")).join(", ")}]`;
    if (!blockCheckPasses(lines, block.close, metadata, intended)) {
      throw new TagEditRefusedError();
    }
    return block.bom + `${BLOCK_DELIM}\n` + lines.join("\n");
  }

  const replacement = [
    "tags:",
    ...intended.map((value) => `  - ${writeValue(value, "block")}`),
  ];
  lines.splice(tagsLine, spanEnd - tagsLine, ...replacement);
  const newClose = block.close - (spanEnd - tagsLine) + replacement.length;
  if (!blockCheckPasses(lines, newClose, metadata, intended)) {
    throw new TagEditRefusedError();
  }
  return block.bom + `${BLOCK_DELIM}\n` + lines.join("\n");
}
