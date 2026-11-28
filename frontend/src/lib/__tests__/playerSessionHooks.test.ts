/**
 * SPEC-CORE-198 step 9: the five API calls tell the session which file a
 * successful answer removed — only the ids the server answered as trashed or
 * purged, and nothing at all on a failure.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  batchDelete,
  batchPurge,
  deleteFile,
  deleteFolder,
  purgeFile,
} from "../api";
import {
  subscribeSessionRemovals,
  type RemovedEvent,
} from "../playerSessionEvents";

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

let events: RemovedEvent[] = [];
let unsubscribe = () => {};

beforeEach(() => {
  events = [];
  unsubscribe = subscribeSessionRemovals((event) => events.push(event));
});

afterEach(() => {
  unsubscribe();
  vi.unstubAllGlobals();
});

describe("SPEC-CORE-198 step 9: deleteFile and purgeFile", () => {
  it("SPEC-CORE-198: a successful call names its file; a failed one names nothing", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 204 })));
    await deleteFile("a");
    expect(events).toEqual([{ kind: "file", id: "a" }]);

    events = [];
    vi.stubGlobal("fetch", vi.fn(async () => json({ detail: "boom" }, 500)));
    await expect(deleteFile("a")).rejects.toThrow();
    expect(events).toEqual([]);
  });

  it("SPEC-CORE-198: purgeFile behaves the same", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 204 })));
    await purgeFile("a");
    expect(events).toEqual([{ kind: "file", id: "a" }]);

    events = [];
    vi.stubGlobal("fetch", vi.fn(async () => json({ detail: "boom" }, 500)));
    await expect(purgeFile("a")).rejects.toThrow();
    expect(events).toEqual([]);
  });
});

describe("SPEC-CORE-198 step 9: the batch calls", () => {
  it("SPEC-CORE-198: batchDelete names only the ids it answered as trashed", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        json({ deleted: 2, errors: [{ id: "c", error: "refused" }] }),
      ),
    );
    const answer = await batchDelete(["a", "b", "c"]);
    expect(answer.deleted).toBe(2);
    expect(events).toEqual([
      { kind: "file", id: "a" },
      { kind: "file", id: "b" },
    ]);
  });

  it("SPEC-CORE-198: a failed or unconfirmed batch answer names nothing", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ detail: "boom" }, 500)));
    await expect(batchDelete(["a"])).rejects.toThrow();
    expect(events).toEqual([]);

    vi.stubGlobal("fetch", vi.fn(async () => json({ errors: [] })));
    await batchDelete(["a"]);
    expect(events).toEqual([]);
  });

  it("SPEC-CORE-198: batchPurge names only the ids it answered as purged", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({ purged: 1, errors: [{ id: "b", error: "locked" }] })),
    );
    await batchPurge(["a", "b"]);
    expect(events).toEqual([{ kind: "file", id: "a" }]);
  });
});

describe("SPEC-CORE-198 step 9: deleteFolder", () => {
  it("SPEC-CORE-198: names the drive and path it answered for", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 204 })));
    await deleteFolder("drive", "shows/2024");
    expect(events).toEqual([
      { kind: "folder", drive: "drive", path: "shows/2024" },
    ]);
  });

  it("SPEC-CORE-198: a failed call names nothing", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ detail: "boom" }, 500)));
    await expect(deleteFolder("drive", "shows")).rejects.toThrow();
    expect(events).toEqual([]);
  });
});
