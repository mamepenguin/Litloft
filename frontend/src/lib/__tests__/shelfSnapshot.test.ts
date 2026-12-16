import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  clearAll,
  readShelfSnapshot,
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
      writeShelfSnapshot("home", `key-${i}`, i);
    }
    expect(readShelfSnapshot("home", "key-0")).toBeUndefined();
    for (let i = 1; i < 9; i++) {
      expect(readShelfSnapshot<number>("home", `key-${i}`)).toBe(i);
    }

    // Re-saving key-1 makes it the most recent, so key-2 is dropped instead.
    writeShelfSnapshot("home", "key-1", 100);
    writeShelfSnapshot("home", "key-9", 9);
    expect(readShelfSnapshot("home", "key-2")).toBeUndefined();
    expect(readShelfSnapshot("home", "key-1")).toBe(100);
    expect(readShelfSnapshot("home", "key-9")).toBe(9);
  });

  it("limits each surface separately", () => {
    for (let i = 0; i < 8; i++) {
      writeShelfSnapshot("home", `k${i}`, i);
      writeShelfSnapshot("discover", `k${i}`, i);
    }
    writeShelfSnapshot("home", "new", 8);
    expect(readShelfSnapshot("discover", "k0")).toBe(0);
    expect(readShelfSnapshot("home", "k0")).toBeUndefined();
  });

  it("draws an entry saved exactly 2 hours ago and expires it one millisecond later", () => {
    writeShelfSnapshot("home", "key", { value: 1 });
    vi.setSystemTime(T0 + 2 * HOUR);
    expect(readShelfSnapshot("home", "key")).toEqual({ value: 1 });

    vi.setSystemTime(T0 + 2 * HOUR + 1);
    expect(readShelfSnapshot("home", "key")).toBeUndefined();
  });

  it("does not extend an entry's age when it is read", () => {
    writeShelfSnapshot("home", "key", 1);
    vi.setSystemTime(T0 + HOUR);
    expect(readShelfSnapshot("home", "key")).toBe(1);
    vi.setSystemTime(T0 + 2 * HOUR + 1);
    expect(readShelfSnapshot("home", "key")).toBeUndefined();
  });

  it("clearAll removes every surface's entries", () => {
    writeShelfSnapshot("home", "a", 1);
    writeShelfSnapshot("discover:video", "b", 2);
    clearAll();
    expect(readShelfSnapshot("home", "a")).toBeUndefined();
    expect(readShelfSnapshot("discover:video", "b")).toBeUndefined();
  });
});
