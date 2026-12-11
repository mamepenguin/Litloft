/**
 * SPEC-CORE-204: the browser's tags edit, driven through `saveFileTags` with a
 * base, against the table core's parser also reads
 * (backend/tests/test_tag_edit_parity.py).
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { parseNote } from "@/lib/frontmatter";
import { ConflictError, saveFileTags } from "@/lib/tags";

interface Case {
  name: string;
  note: string;
  remove: string[];
  add: string[];
  expected?: string;
  expected_block_form?: boolean;
  core_tags?: unknown[];
  refused?: "unreadable" | "non_list" | "duplicate_tags" | "check";
}

const fixturePath = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../../backend/tests/fixtures/tag_edit_cases.json",
);

const cases: Case[] = JSON.parse(readFileSync(fixturePath, "utf8"));

const mdFile = { id: "fMd000000001", mime_type: "text/markdown", filename: "note.md" };

function stubServer(note: string) {
  const puts: string[] = [];
  const fetchSpy = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    if (method === "GET" && url.includes(`/api/files/${mdFile.id}/stream`)) {
      return new Response(note, { status: 200, headers: { etag: '"v1"' } });
    }
    if (method === "PUT" && url.includes(`/api/files/${mdFile.id}/content`)) {
      puts.push(String(init?.body));
      return new Response("", { status: 200, headers: { etag: '"v2"' } });
    }
    return new Response("unexpected", { status: 500 });
  });
  vi.stubGlobal("fetch", fetchSpy);
  return { puts, fetchSpy };
}

function withoutTagsSpan(text: string): string {
  const lines = text.split("\n");
  const start = lines.findIndex((l) => l.startsWith("tags:"));
  let end = start + 1;
  while (end < lines.length && lines[end] !== "---" && /^[\s-]/.test(lines[end])) end += 1;
  return [...lines.slice(0, start), ...lines.slice(end)].join("\n");
}

// The saver hands `saveFileTags` the chips on screen and the base; with the
// removed tags as the base and the added tags as the screen, the edit's
// removals and additions are exactly the case's lists.
function runEdit(c: Case) {
  return saveFileTags(mdFile, c.add, c.remove);
}

describe("SPEC-CORE-204 tags edit against the shared table", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reads a table holding edits, no-ops and refusals", () => {
    expect(cases.some((c) => c.refused)).toBe(true);
    expect(cases.some((c) => c.expected !== undefined && c.expected !== c.note)).toBe(true);
    expect(cases.some((c) => c.expected === c.note)).toBe(true);
  });

  const edited = cases.filter((c) => c.expected !== undefined && c.expected !== c.note);
  it.each(edited.map((c) => [c.name, c] as const))(
    "I1 I2 I3 I4 [SPEC-CORE-204] %s",
    async (_name, c) => {
      const { puts } = stubServer(c.note);
      await runEdit(c);
      expect(puts).toEqual([c.expected]);
    },
  );

  const unchanged = cases.filter((c) => c.expected !== undefined && c.expected === c.note);
  it.each(unchanged.map((c) => [c.name, c] as const))(
    "I6 [SPEC-CORE-204] %s: no PUT is sent",
    async (_name, c) => {
      const { puts, fetchSpy } = stubServer(c.note);
      await runEdit(c);
      expect(fetchSpy).toHaveBeenCalled();
      expect(puts).toEqual([]);
    },
  );

  const reshaped = cases.filter((c) => c.expected_block_form);
  it.each(reshaped.map((c) => [c.name, c] as const))(
    "I1 I3 [SPEC-CORE-204] %s",
    async (_name, c) => {
      const { puts } = stubServer(c.note);
      await runEdit(c);
      expect(puts).toHaveLength(1);
      const out = puts[0];
      const before = parseNote(c.note);
      const after = parseNote(out);
      expect(after.metadata.tags).toEqual(c.core_tags);
      const { tags: _a, ...restAfter } = after.metadata;
      const { tags: _b, ...restBefore } = before.metadata;
      expect(restAfter).toEqual(restBefore);
      expect(withoutTagsSpan(out)).toBe(withoutTagsSpan(c.note));

      const lines = out.split("\n");
      const start = lines.indexOf("tags:");
      expect(start).toBeGreaterThan(0);
      const items = lines.slice(start + 1, start + 1 + (c.core_tags ?? []).length);
      for (const line of items) expect(line).toMatch(/^\s*- \S/);
    },
  );

  const refused = cases.filter((c) => c.refused);
  it.each(refused.map((c) => [c.name, c] as const))(
    "I5 [SPEC-CORE-204] %s",
    async (_name, c) => {
      const { puts } = stubServer(c.note);
      let error: unknown = null;
      try {
        await runEdit(c);
      } catch (e) {
        error = e;
      }
      expect(error).toBeInstanceOf(Error);
      expect(error).not.toBeInstanceOf(ConflictError);
      expect(puts).toEqual([]);
    },
  );
});
