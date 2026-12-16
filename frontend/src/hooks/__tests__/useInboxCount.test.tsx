import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";

type Answer = (drive: string) => Promise<number>;

let answer: Answer;
const refreshes: (() => void)[] = [];

vi.mock("@/hooks/useWebSocketRefresh", () => ({
  useWebSocketRefresh: (_events: unknown, onMatch: () => void) => {
    refreshes.push(onMatch);
  },
}));

vi.mock("@/lib/api", () => ({
  getInboxCount: (drive: string) => answer(drive),
}));

import { useInboxCount, useInboxCountState } from "@/hooks/useInboxCount";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  refreshes.length = 0;
  answer = () => new Promise<number>(() => {});
});

describe("useInboxCountState", () => {
  it("reports loading until the first answer, then answered with the count", async () => {
    const first = deferred<number>();
    answer = () => first.promise;
    const { result } = renderHook(() => useInboxCountState("media"));

    expect(result.current).toMatchObject({
      drive: "media",
      count: 0,
      answered: false,
      failed: false,
      succeeded: false,
    });

    await act(async () => first.resolve(3));
    expect(result.current).toMatchObject({
      drive: "media",
      count: 3,
      answered: true,
      failed: false,
      succeeded: true,
    });
  });

  it("reports a first failure as answered and failed, with the sidebar count still 0", async () => {
    const first = deferred<number>();
    answer = () => first.promise;
    const { result } = renderHook(() => ({
      state: useInboxCountState("media"),
      count: useInboxCount("media"),
    }));

    await act(async () => first.reject(new Error("down")));
    expect(result.current.count).toBe(0);
    expect(result.current.state).toMatchObject({
      drive: "media",
      count: 0,
      answered: true,
      failed: true,
      succeeded: false,
    });
  });

  it("keeps the last count while a refetch is in flight and after it fails", async () => {
    const first = deferred<number>();
    const second = deferred<number>();
    let call = 0;
    answer = () => (call++ === 0 ? first.promise : second.promise);
    const { result } = renderHook(() => useInboxCountState("media"));

    await act(async () => first.resolve(4));
    expect(result.current.count).toBe(4);
    const refresh = refreshes.at(-1)!;
    act(() => refresh());
    expect(result.current.count).toBe(4);
    expect(result.current.answered).toBe(true);

    await act(async () => second.reject(new Error("down")));
    expect(result.current).toMatchObject({
      count: 4,
      answered: true,
      failed: true,
      succeeded: true,
    });
  });

  it("reports a new drive as loading with count 0 until it answers", async () => {
    const first = deferred<number>();
    const second = deferred<number>();
    answer = (drive) => (drive === "media" ? first.promise : second.promise);
    const { result, rerender } = renderHook(({ drive }) => useInboxCountState(drive), {
      initialProps: { drive: "media" },
    });
    await act(async () => first.resolve(2));
    expect(result.current.count).toBe(2);

    rerender({ drive: "archive" });
    await waitFor(() => expect(result.current.drive).toBe("archive"));
    expect(result.current).toMatchObject({
      count: 0,
      answered: false,
      failed: false,
      succeeded: false,
    });

    await act(async () => second.resolve(6));
    expect(result.current).toMatchObject({
      count: 6,
      answered: true,
      failed: false,
      succeeded: true,
    });
  });
});
