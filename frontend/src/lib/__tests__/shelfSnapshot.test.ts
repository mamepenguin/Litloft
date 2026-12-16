import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  clearAll,
  readShelfSnapshot,
  shelfMemoryGeneration,
  writeShelfSnapshot,
} from "@/lib/shelfSnapshot";

const HOUR = 60 * 60 * 1000;
const T0 = new Date("2026-12-16T09:00:00Z").getTime();

beforeEach(() => {
  clearAll();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T0);
});

afterEach(() => {
  clearAll();
  vi.useRealTimers();
});

describe("shelfSnapshot", () => {
  it("keeps the 8 most recently saved entries per surface and drops the least recently saved", () => {
    for (let i = 0; i < 9; i++) {
      writeShelfSnapshot("home", `key-${i}`, i, shelfMemoryGeneration());
    }
    expect(readShelfSnapshot("home", "key-0")).toBeUndefined();
    for (let i = 1; i < 9; i++) {
      expect(readShelfSnapshot<number>("home", `key-${i}`)).toBe(i);
    }

    // Re-saving key-1 makes it the most recent, so key-2 is dropped instead.
    writeShelfSnapshot("home", "key-1", 100, shelfMemoryGeneration());
    writeShelfSnapshot("home", "key-9", 9, shelfMemoryGeneration());
    expect(readShelfSnapshot("home", "key-2")).toBeUndefined();
    expect(readShelfSnapshot("home", "key-1")).toBe(100);
    expect(readShelfSnapshot("home", "key-9")).toBe(9);
  });

  it("limits each surface separately", () => {
    for (let i = 0; i < 8; i++) {
      writeShelfSnapshot("home", `k${i}`, i, shelfMemoryGeneration());
      writeShelfSnapshot("discover", `k${i}`, i, shelfMemoryGeneration());
    }
    writeShelfSnapshot("home", "new", 8, shelfMemoryGeneration());
    expect(readShelfSnapshot("discover", "k0")).toBe(0);
    expect(readShelfSnapshot("home", "k0")).toBeUndefined();
  });

  it("draws an entry saved exactly 2 hours ago and expires it one millisecond later", () => {
    writeShelfSnapshot("home", "key", { value: 1 }, shelfMemoryGeneration());
    vi.setSystemTime(T0 + 2 * HOUR);
    expect(readShelfSnapshot("home", "key")).toEqual({ value: 1 });

    vi.setSystemTime(T0 + 2 * HOUR + 1);
    expect(readShelfSnapshot("home", "key")).toBeUndefined();
  });

  it("does not extend an entry's age when it is read", () => {
    writeShelfSnapshot("home", "key", 1, shelfMemoryGeneration());
    vi.setSystemTime(T0 + HOUR);
    expect(readShelfSnapshot("home", "key")).toBe(1);
    vi.setSystemTime(T0 + 2 * HOUR + 1);
    expect(readShelfSnapshot("home", "key")).toBeUndefined();
  });

  it("clearAll removes every surface's entries", () => {
    writeShelfSnapshot("home", "a", 1, shelfMemoryGeneration());
    writeShelfSnapshot("discover:video", "b", 2, shelfMemoryGeneration());
    clearAll();
    expect(readShelfSnapshot("home", "a")).toBeUndefined();
    expect(readShelfSnapshot("discover:video", "b")).toBeUndefined();
  });

  it.each<[string, boolean, boolean]>([
    ["a write carrying a generation from before clearAll stores nothing", false, false],
    ["a write carrying the current generation is stored", true, true],
  ])("%s", (_name, useCurrentGeneration, stored) => {
    const before = shelfMemoryGeneration();
    clearAll();
    writeShelfSnapshot(
      "home",
      "key",
      1,
      useCurrentGeneration ? shelfMemoryGeneration() : before,
    );
    expect(readShelfSnapshot("home", "key")).toBe(stored ? 1 : undefined);
  });
});
