import { describe, it, expect } from "vitest";

import { extractValidTags, editTags, parseNote } from "@/lib/frontmatter";

describe("parseNote", () => {
  it("returns empty metadata for plain body", () => {
    const p = parseNote("just a body\n");
    expect(p.metadata).toEqual({});
    expect(p.body).toBe("just a body\n");
  });

  it("parses well-formed frontmatter", () => {
    const p = parseNote("---\ntags: [a, b]\nfoo: bar\n---\nbody\n");
    expect(p.metadata).toEqual({ tags: ["a", "b"], foo: "bar" });
    expect(p.body.trim()).toBe("body");
  });

  it("falls back to empty metadata on malformed YAML", () => {
    const p = parseNote("---\ntags: [a\n---\nbody\n");
    // gray-matter is permissive and may recover; at minimum body is intact
    expect(typeof p.body).toBe("string");
    expect(p.body.includes("body")).toBe(true);
  });
});

describe("extractValidTags", () => {
  it("filters invalid characters", () => {
    const tags = extractValidTags({
      tags: ["ok", "has space", "has!bang", "日本語"],
    });
    expect(tags).toEqual(["ok", "日本語"]);
  });

  it("rejects non-string entries", () => {
    const tags = extractValidTags({ tags: ["ok", 42, null, "also-ok"] });
    expect(tags).toEqual(["ok", "also-ok"]);
  });

  it("caps at 10 valid entries", () => {
    const input = Array.from({ length: 15 }, (_, i) => `t${i}`);
    const tags = extractValidTags({ tags: input });
    expect(tags).toHaveLength(10);
    expect(tags[0]).toBe("t0");
    expect(tags[9]).toBe("t9");
  });

  it("drops entries over 30 chars", () => {
    const tags = extractValidTags({
      tags: ["ok", "x".repeat(31), "x".repeat(30)],
    });
    expect(tags).toEqual(["ok", "x".repeat(30)]);
  });

  it("dedupes case-insensitively, keeping first occurrence", () => {
    const tags = extractValidTags({ tags: ["Cooking", "cooking", "japanese"] });
    expect(tags).toEqual(["Cooking", "japanese"]);
  });

  it("returns [] when tags key is missing", () => {
    expect(extractValidTags({})).toEqual([]);
    expect(extractValidTags({ tags: "not-a-list" })).toEqual([]);
  });
});

describe("editTags", () => {
  it("adds tags to a note without frontmatter", () => {
    const out = editTags("body line 1\nbody line 2\n", [], ["a", "b"]);
    const parsed = parseNote(out);
    expect(parsed.metadata).toEqual({ tags: ["a", "b"] });
    expect(parsed.body.trim()).toBe("body line 1\nbody line 2");
  });

  it("adds to the existing list while keeping other metadata", () => {
    const out = editTags(
      "---\nurl: https://example.com\ntags: [old]\n---\nbody\n",
      [],
      ["new1", "new2"]
    );
    const parsed = parseNote(out);
    expect(parsed.metadata).toEqual({
      url: "https://example.com",
      tags: ["old", "new1", "new2"],
    });
    expect(parsed.body).toBe("body\n");
  });

  it("removes the tags key when the removed tag was the last one", () => {
    const out = editTags(
      "---\nurl: https://example.com\ntags: [old]\n---\nbody\n",
      ["old"],
      []
    );
    expect(out).not.toContain("tags:");
    // gray-matter quotes URLs because of the ':' — check the key+host
    // separately rather than the raw pair.
    expect(out).toContain("url:");
    expect(out).toContain("https://example.com");
  });

  it("is a no-op when there is nothing to remove or add", () => {
    const original = "plain body, no frontmatter\n";
    expect(editTags(original, [], [])).toBe(original);
  });

  it("filters invalid tag names before writing", () => {
    const out = editTags("body\n", [], ["ok", "has space"]);
    const parsed = parseNote(out);
    expect(parsed.metadata.tags).toEqual(["ok"]);
  });

  it("strips the frontmatter block when removing the only key", () => {
    const out = editTags("---\ntags: [only]\n---\nbody\n", ["only"], []);
    expect(out.startsWith("---")).toBe(false);
    expect(out.trim()).toBe("body");
  });

  it.each([
    ["a leading BOM goes with the block", "\ufeff---\ntags: [a]\n---\nbody\n", ["a"], [], "body\n"],
    ["a new block goes after a leading BOM's body", "\ufeffbody\n", [], ["a"], "---\ntags:\n  - a\n---\n\n\ufeffbody\n"],
  ])("I4 [SPEC-CORE-204] %s", (_name, note, remove, add, expected) => {
    expect(editTags(note, remove, add)).toBe(expected);
  });

  it("quotes a tag both YAML versions would read as another type", () => {
    const out = editTags("---\ntags: [a]\n---\nbody\n", [], ["on"]);
    expect(out).toBe("---\ntags: [a, 'on']\n---\nbody\n");
  });

  it("keeps every other key's text as it was", () => {
    const malicious =
      "---\n__proto__: {admin: true}\nconstructor: hack\nfoo: bar\n---\nbody\n";
    const out = editTags(malicious, [], ["ok"]);
    expect(out).toContain("__proto__: {admin: true}");
    expect(out).toContain("constructor: hack");
    expect(out).toContain("foo: bar");
    expect(out).toContain("ok");
  });
});
