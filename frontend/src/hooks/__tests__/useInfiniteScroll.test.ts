import { renderHook, render, act, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { createElement, type RefObject } from "react";
import { useInfiniteScroll, type UseInfiniteScrollReturn } from "../useInfiniteScroll";
import { ScrollContainerContext } from "@/lib/scrollContainer";

class MockIntersectionObserver {
  private cb: IntersectionObserverCallback;
  readonly options: IntersectionObserverInit | undefined;
  static instances: MockIntersectionObserver[] = [];

  constructor(cb: IntersectionObserverCallback, options?: IntersectionObserverInit) {
    this.cb = cb;
    this.options = options;
    MockIntersectionObserver.instances.push(this);
  }
  observe() {}
  disconnect() {}
  fire(isIntersecting: boolean) {
    this.cb(
      [{ isIntersecting } as IntersectionObserverEntry],
      this as unknown as IntersectionObserver,
    );
  }
}

beforeEach(() => {
  MockIntersectionObserver.instances = [];
  vi.stubGlobal("IntersectionObserver", MockIntersectionObserver);
});

const makeItems = (ids: string[]) => ids.map((id) => ({ id }));

describe("useInfiniteScroll", () => {
  it("loads page 1 on mount and sets hasMore correctly", async () => {
    const fetchPage = vi.fn().mockResolvedValueOnce({
      data: makeItems(["a", "b"]),
      total: 2,
    });

    const { result } = renderHook(() =>
      useInfiniteScroll({ fetchPage, limit: 30 }),
    );

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.items).toHaveLength(2);
    expect(result.current.hasMore).toBe(false);
  });

  it("sets hasMore=true when more pages exist", async () => {
    const fetchPage = vi.fn().mockResolvedValueOnce({
      data: makeItems(["a", "b"]),
      total: 5,
    });

    const { result } = renderHook(() =>
      useInfiniteScroll({ fetchPage, limit: 2 }),
    );

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.hasMore).toBe(true);
  });

  it("stops loading when an empty append page is returned (reachedEnd)", async () => {
    // Hydrated with 8 items of 30 under a different page limit, so page 2
    // (offset 30) comes back empty while the server still reports 30.
    const fetchPage = vi.fn().mockResolvedValueOnce({
      data: [],
      total: 30,
    });

    // Object container prevents TypeScript 5.4+ from narrowing the closed-over
    // variable to null after await points.
    const hookRef: { current: UseInfiniteScrollReturn<{ id: string }> | null } = { current: null };

    function Wrapper() {
      const hook = useInfiniteScroll<{ id: string }>({
        fetchPage,
        limit: 30,
        initial: {
          items: makeItems(Array.from({ length: 8 }, (_, i) => `init-${i}`)),
          total: 30,
          page: 1,
        },
      });
      hookRef.current = hook;
      return createElement("div", { ref: hook.sentinelRef });
    }

    render(createElement(Wrapper));

    await waitFor(() =>
      expect(MockIntersectionObserver.instances.length).toBeGreaterThan(0),
    );

    act(() => MockIntersectionObserver.instances[0].fire(true));

    await waitFor(() => expect(hookRef.current?.loadingMore).toBe(false));

    expect(hookRef.current?.hasMore).toBe(false);
    expect(hookRef.current?.items).toHaveLength(8);
  });

  it("can revalidate initial hydration without hiding restored pages first", async () => {
    const initialItems = makeItems(Array.from({ length: 60 }, (_, i) => `init-${i}`));
    const freshItems = makeItems(Array.from({ length: 60 }, (_, i) => `fresh-${i}`));
    const fetchPage = vi.fn().mockResolvedValueOnce({
      data: freshItems,
      total: 75,
    });

    const { result } = renderHook(() =>
      useInfiniteScroll({
        fetchPage,
        limit: 30,
        initial: {
          items: initialItems,
          total: 75,
          page: 2,
        },
        revalidateInitial: true,
      }),
    );

    expect(result.current.items[0]?.id).toBe("init-0");
    expect(result.current.loading).toBe(false);

    // Wait for the swap itself, not `loading`: this revalidation never raises
    // it, so a wait on it returns before the fetch resolves.
    await waitFor(() => expect(result.current.items[0]?.id).toBe("fresh-0"));

    expect(fetchPage).toHaveBeenCalledWith(1, 60);
    expect(result.current.items).toHaveLength(60);
    expect(result.current.pagesLoaded).toBe(2);
  });

  it("preserves restored items when initial revalidation fails", async () => {
    const initialItems = makeItems(["init-a", "init-b"]);
    const fetchPage = vi.fn().mockRejectedValueOnce(new Error("network down"));

    const { result } = renderHook(() =>
      useInfiniteScroll({
        fetchPage,
        limit: 30,
        initial: {
          items: initialItems,
          total: 2,
          page: 1,
        },
        revalidateInitial: true,
      }),
    );

    await waitFor(() => expect(fetchPage).toHaveBeenCalledWith(1, 30));

    expect(result.current.loading).toBe(false);
    expect(result.current.items.map((item) => item.id)).toEqual(["init-a", "init-b"]);
    expect(result.current.total).toBe(2);
    expect(result.current.pagesLoaded).toBe(1);
  });

  it("does not start an append from an observer notified after a background reload starts", async () => {
    const fetchPage = vi.fn().mockReturnValue(new Promise(() => {}));
    function Wrapper() {
      const hook = useInfiniteScroll({
        fetchPage,
        limit: 30,
        initial: {
          items: makeItems(Array.from({ length: 30 }, (_, i) => `init-${i}`)),
          total: 90,
          page: 1,
        },
        revalidateInitial: true,
        backgroundReload: true,
      });
      return createElement("div", { ref: hook.sentinelRef });
    }
    const { unmount } = render(createElement(Wrapper));

    await waitFor(() => expect(fetchPage).toHaveBeenCalledTimes(1));
    expect(fetchPage).toHaveBeenLastCalledWith(1, 30);
    expect(MockIntersectionObserver.instances.length).toBeGreaterThan(0);

    act(() => MockIntersectionObserver.instances[0].fire(true));

    expect(fetchPage).toHaveBeenCalledTimes(1);
    unmount();
  });

  it("resets reachedEnd on reset()", async () => {
    const fetchPage = vi
      .fn()
      .mockResolvedValueOnce({ data: makeItems(["a", "b"]), total: 5 })
      .mockResolvedValueOnce({ data: makeItems(["a", "b"]), total: 5 });

    const { result } = renderHook(() =>
      useInfiniteScroll({ fetchPage, limit: 30 }),
    );

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.hasMore).toBe(true);

    act(() => result.current.reset());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.hasMore).toBe(true);
  });

  describe("SPEC-CORE-001 the observer's root", () => {
    const PREFETCH_MARGIN = "0px 0px 400px 0px";

    function mountSentinel(
      container: RefObject<HTMLElement | null> | null,
      fetchPage = vi.fn().mockResolvedValue({ data: makeItems(["more"]), total: 90 }),
    ) {
      function Sentinel() {
        const hook = useInfiniteScroll<{ id: string }>({
          fetchPage,
          limit: 30,
          initial: {
            items: makeItems(Array.from({ length: 30 }, (_, i) => `init-${i}`)),
            total: 90,
            page: 1,
          },
        });
        return createElement("div", { ref: hook.sentinelRef });
      }
      const tree =
        container === null
          ? createElement(Sentinel)
          : createElement(ScrollContainerContext.Provider, { value: container }, createElement(Sentinel));
      render(tree);
      return fetchPage;
    }

    const latest = () =>
      MockIntersectionObserver.instances[MockIntersectionObserver.instances.length - 1];

    it("SPEC-CORE-001 I10: observes inside a scroll container with that element as root and the 400px margin", async () => {
      const scroller = document.createElement("section");
      mountSentinel({ current: scroller });

      await waitFor(() => expect(MockIntersectionObserver.instances.length).toBeGreaterThan(0));
      expect(latest().options?.root).toBe(scroller);
      expect(latest().options?.rootMargin).toBe(PREFETCH_MARGIN);
    });

    it("SPEC-CORE-001 I10: observes outside any provider with the viewport as root and the same margin", async () => {
      mountSentinel(null);

      await waitFor(() => expect(MockIntersectionObserver.instances.length).toBeGreaterThan(0));
      expect(latest().options?.root ?? null).toBeNull();
      expect(latest().options?.rootMargin).toBe(PREFETCH_MARGIN);
    });

    it("SPEC-CORE-001: a container ref still null falls back to the viewport, and the next observer takes the element", async () => {
      const ref: { current: HTMLElement | null } = { current: null };
      mountSentinel(ref);

      await waitFor(() => expect(MockIntersectionObserver.instances.length).toBeGreaterThan(0));
      const first = latest();
      expect(first.options?.root ?? null).toBeNull();
      expect(first.options?.rootMargin).toBe(PREFETCH_MARGIN);

      const scroller = document.createElement("section");
      ref.current = scroller;
      act(() => first.fire(true));

      await waitFor(() => expect(latest()).not.toBe(first));
      await waitFor(() => expect(latest().options?.root).toBe(scroller));
      expect(latest().options?.rootMargin).toBe(PREFETCH_MARGIN);
    });
  });
});
