import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  batchDelete,
  batchMove,
  batchRename,
  batchRestore,
  createComment,
  deleteCollection,
  deleteFile,
  deleteFolder,
  deleteSmartFolder,
  deleteWatchProgress,
  dismissContinueItem,
  addPin,
  moveFile,
  moveFolder,
  removePin,
  renameFile,
  renameFolder,
  restoreFile,
  saveWatchProgress,
  toggleFavorite,
  updateCollection,
  updateFile,
  updateSmartFolder,
} from "@/lib/api";
import {
  clearAll,
  readShelfSnapshot,
  shelfMemoryGeneration,
  writeShelfSnapshot,
} from "@/lib/shelfSnapshot";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

function seed() {
  writeShelfSnapshot("home", "media|Alice", { marker: "home" }, shelfMemoryGeneration());
  writeShelfSnapshot("discover:video", "key", { marker: "discover" }, shelfMemoryGeneration());
}

function saved(): boolean {
  return (
    readShelfSnapshot("home", "media|Alice") !== undefined ||
    readShelfSnapshot("discover:video", "key") !== undefined
  );
}

beforeEach(() => {
  clearAll();
  vi.stubGlobal("fetch", vi.fn(async () => json({})));
});

afterEach(() => {
  clearAll();
  vi.unstubAllGlobals();
});

const CLEARING: [string, () => Promise<unknown>][] = [
  ["deleteFile", () => deleteFile("f1")],
  ["batchDelete", () => batchDelete(["f1"])],
  ["deleteFolder", () => deleteFolder("media", "shows")],
  ["restoreFile", () => restoreFile("f1")],
  ["batchRestore", () => batchRestore(["f1"])],
  ["renameFile", () => renameFile("f1", "new.mp4")],
  ["moveFile", () => moveFile("f1", "elsewhere")],
  ["batchRename", () => batchRename({ ids: ["f1"], mode: "template", template: "{name}" })],
  ["batchMove", () => batchMove(["f1"], "elsewhere")],
  ["renameFolder", () => renameFolder("media", "shows", "renamed")],
  ["moveFolder", () => moveFolder("media", "shows", "elsewhere")],
  ["dismissContinueItem", () => dismissContinueItem("f1")],
  ["deleteWatchProgress", () => deleteWatchProgress("f1")],
  ["deleteSmartFolder", () => deleteSmartFolder("media", "sf1")],
  ["updateSmartFolder", () => updateSmartFolder("media", "sf1", { name: "Renamed" })],
  ["deleteCollection", () => deleteCollection("media", "c1")],
  ["updateCollection", () => updateCollection("media", "c1", { name: "Renamed" })],
  ["addPin", () => addPin("media", "shows")],
  ["removePin", () => removePin("media", "shows")],
];

describe("keeping shelf memory current", () => {
  it.each(CLEARING)("%s clears every surface after a successful response", async (_name, mutate) => {
    seed();
    await mutate();
    expect(saved()).toBe(false);
  });

  it.each(CLEARING)("%s clears nothing when the server refuses", async (_name, mutate) => {
    seed();
    vi.stubGlobal("fetch", vi.fn(async () => json({ detail: "no" }, 500)));
    await expect(mutate()).rejects.toThrow();
    expect(saved()).toBe(true);
  });

  const KEEPING: [string, () => Promise<unknown>][] = [
    ["a playback progress save", () => saveWatchProgress("f1", 30, 120)],
    ["a tag edit", () => updateFile("f1", { tags: ["trip"] } as never)],
    ["a favourite toggle", () => toggleFavorite("f1")],
    ["a comment", () => createComment("f1", "hello")],
  ];

  it.each(KEEPING)("%s leaves every surface in place", async (_name, mutate) => {
    seed();
    await mutate();
    expect(saved()).toBe(true);
  });
});
