import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ConflictError, saveFileTags } from "@/lib/tags";

const FILE_ID = "fMd000000002";

function mdFile(tags?: string[]) {
  return {
    id: FILE_ID,
    mime_type: "text/markdown",
    filename: "note.md",
    ...(tags === undefined ? {} : { tags }),
  };
}

function stubServer(note: string) {
  const puts: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      if (method === "GET" && url.includes(`/api/files/${FILE_ID}/stream`)) {
        return new Response(note, { status: 200, headers: { etag: '"v1"' } });
      }
      if (method === "PUT" && url.includes(`/api/files/${FILE_ID}/content`)) {
        puts.push(String(init?.body));
        return new Response("", { status: 200, headers: { etag: '"v2"' } });
      }
      return new Response("unexpected", { status: 500 });
    }),
  );
  return puts;
}

describe("SPEC-CORE-204 saveFileTags with two arguments (auto-tag Approve)", () => {
  beforeEach(() => vi.unstubAllGlobals());
  afterEach(() => vi.unstubAllGlobals());

  it("I7 [SPEC-CORE-204] appends only the approved tag and keeps tags file.tags never saw", async () => {
    const puts = stubServer("---\ntags:\n  - a\n  - unseen\n---\nbody\n");
    await saveFileTags(mdFile(["a"]), ["a", "approved"]);
    expect(puts).toEqual(["---\ntags:\n  - a\n  - unseen\n  - approved\n---\nbody\n"]);
  });

  it("I7 [SPEC-CORE-204] removes no entry the list leaves out", async () => {
    const puts = stubServer("---\ntags:\n  - a\n  - b\n---\nbody\n");
    await saveFileTags(mdFile(["a", "b"]), ["b", "c"]);
    expect(puts).toEqual(["---\ntags:\n  - a\n  - b\n  - c\n---\nbody\n"]);
  });

  it("I7 [SPEC-CORE-204] does not write back a tag the stale file.tags lists, ignoring case", async () => {
    const puts = stubServer("---\ntags: [a]\n---\nbody\n");
    await saveFileTags(mdFile(["Stale"]), ["stale", "x"]);
    expect(puts).toEqual(["---\ntags: [a, x]\n---\nbody\n"]);
  });

  it("I7 [SPEC-CORE-204] a refused note sends nothing and throws an error that is not ConflictError", async () => {
    const puts = stubServer("---\r\ntags: [a]\r\n---\r\nbody\r\n");
    let error: unknown = null;
    try {
      await saveFileTags(mdFile(["a"]), ["a", "b"]);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(ConflictError);
    expect(puts).toEqual([]);
  });
});
