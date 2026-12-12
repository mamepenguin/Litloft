import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useFullscreen } from "../useFullscreen";
import { ShortcutsProvider } from "@/components/ShortcutsProvider";

interface FakeMediaQuery {
  matches: boolean;
  listeners: Set<(e: MediaQueryListEvent) => void>;
}

const mediaQueries = new Map<string, FakeMediaQuery>();

function installMatchMedia(initial: Record<string, boolean>) {
  mediaQueries.clear();
  for (const [query, matches] of Object.entries(initial)) {
    mediaQueries.set(query, { matches, listeners: new Set() });
  }
  window.matchMedia = vi.fn().mockImplementation((query: string) => {
    const entry = mediaQueries.get(query) ?? { matches: false, listeners: new Set() };
    mediaQueries.set(query, entry);
    return {
      get matches() {
        return entry.matches;
      },
      media: query,
      addEventListener: (_: string, cb: (e: MediaQueryListEvent) => void) =>
        entry.listeners.add(cb),
      removeEventListener: (_: string, cb: (e: MediaQueryListEvent) => void) =>
        entry.listeners.delete(cb),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    };
  }) as unknown as typeof window.matchMedia;
}

function setMedia(query: string, matches: boolean) {
  const entry = mediaQueries.get(query);
  if (!entry) throw new Error(`query not installed: ${query}`);
  entry.matches = matches;
  act(() => {
    for (const cb of entry.listeners) {
      cb({ matches } as MediaQueryListEvent);
    }
  });
}

const COARSE = "(pointer: coarse)";
const LANDSCAPE = "(orientation: landscape)";

let fullscreenElement: Element | null = null;
let frame: HTMLDivElement;
let requestFullscreen: ReturnType<typeof vi.fn> | null;
// The implementation is (re)installed in beforeEach: restoreAllMocks
// strips it, and a bare vi.fn() returns undefined, which blows up on
// the `.catch()` the hook chains onto it.
const exitFullscreen = vi.fn();

// jsdom has no scrollTo; the hook calls it whenever it unlocks the
// background, so stub it globally rather than per test.
const scrollTo = vi.fn();

function setNativeSupport(mode: "ok" | "reject" | "absent") {
  if (mode === "absent") {
    requestFullscreen = null;
    Object.defineProperty(frame, "requestFullscreen", {
      configurable: true,
      value: undefined,
    });
    return;
  }
  requestFullscreen = vi.fn().mockImplementation(() => {
    if (mode === "reject") return Promise.reject(new Error("denied"));
    fullscreenElement = frame;
    return Promise.resolve();
  });
  Object.defineProperty(frame, "requestFullscreen", {
    configurable: true,
    value: requestFullscreen,
  });
}

function renderFullscreen(autoRotateEnabled = true) {
  // Escape leaves pseudo-fullscreen through the shortcut stack, so the
  // hook is rendered under the provider the app mounts around everything.
  return renderHook(
    () => useFullscreen({ frameRef: { current: frame }, autoRotateEnabled }),
    { wrapper: ShortcutsProvider },
  );
}

beforeEach(() => {
  fullscreenElement = null;
  exitFullscreen.mockReset().mockImplementation(() => {
    fullscreenElement = null;
    return Promise.resolve();
  });
  scrollTo.mockReset();
  window.scrollTo = scrollTo as unknown as typeof window.scrollTo;
  frame = document.createElement("div");
  document.body.appendChild(frame);
  installMatchMedia({ [COARSE]: true, [LANDSCAPE]: false });
  Object.defineProperty(document, "fullscreenElement", {
    configurable: true,
    get: () => fullscreenElement,
  });
  Object.defineProperty(document, "exitFullscreen", {
    configurable: true,
    value: exitFullscreen,
  });
  setNativeSupport("absent");
  window.history.replaceState(null, "");
  document.body.style.cssText = "";
  delete document.documentElement.dataset.playerFullscreen;
});

afterEach(() => {
  frame.remove();
  vi.restoreAllMocks();
});

describe("useFullscreen — native vs pseudo", () => {
  it("uses the native API when the platform has one", async () => {
    setNativeSupport("ok");
    const { result } = renderFullscreen();
    await act(async () => result.current.toggle());
    expect(requestFullscreen).toHaveBeenCalledTimes(1);
    expect(result.current.isPseudo).toBe(false);
  });

  it("falls back to pseudo when the API is missing (iPhone)", async () => {
    setNativeSupport("absent");
    const { result } = renderFullscreen();
    await act(async () => result.current.toggle());
    expect(result.current.isPseudo).toBe(true);
    expect(result.current.isFullscreen).toBe(true);
  });

  it("falls back to pseudo when the API rejects", async () => {
    // Orientation change is not a user gesture, so a real
    // requestFullscreen can reject even where the API exists.
    setNativeSupport("reject");
    const { result } = renderFullscreen();
    await act(async () => result.current.toggle());
    expect(result.current.isPseudo).toBe(true);
  });

  it("does not fall back to pseudo on a fine pointer", async () => {
    // A desktop without element fullscreen effectively does not exist;
    // pseudo there would only collide with the mini player.
    setMedia(COARSE, false);
    setNativeSupport("absent");
    const { result } = renderFullscreen();
    await act(async () => result.current.toggle());
    expect(result.current.isPseudo).toBe(false);
    expect(result.current.isFullscreen).toBe(false);
  });

  it("reports native fullscreen only for its own frame", async () => {
    setNativeSupport("ok");
    const { result } = renderFullscreen();
    fullscreenElement = document.createElement("div");
    act(() => {
      document.dispatchEvent(new Event("fullscreenchange"));
    });
    expect(result.current.isFullscreen).toBe(false);
  });
});

describe("useFullscreen — exiting", () => {
  it("toggles back out of pseudo", async () => {
    const { result } = renderFullscreen();
    await act(async () => result.current.toggle());
    expect(result.current.isPseudo).toBe(true);
    await act(async () => result.current.toggle());
    expect(result.current.isPseudo).toBe(false);
  });

  it("exits native through the document API", async () => {
    setNativeSupport("ok");
    const { result } = renderFullscreen();
    await act(async () => result.current.toggle());
    act(() => {
      document.dispatchEvent(new Event("fullscreenchange"));
    });
    await act(async () => result.current.exit());
    expect(exitFullscreen).toHaveBeenCalled();
  });

  it("leaves pseudo on Escape", async () => {
    const { result } = renderFullscreen();
    await act(async () => result.current.toggle());
    act(() => {
      // Dispatched on `document`, which is where ShortcutsProvider
      // listens; an event dispatched on `window` never reaches it.
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(result.current.isPseudo).toBe(false);
  });

  it("ignores other keys", async () => {
    const { result } = renderFullscreen();
    await act(async () => result.current.toggle());
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "k" }));
    });
    expect(result.current.isPseudo).toBe(true);
  });
});

describe("useFullscreen — orientation", () => {
  it.each(["absent", "ok"] as const)(
    "SPEC-CORE-200 I10: turning to landscape while playing enters no full screen (native API %s)",
    async (native) => {
      setNativeSupport(native);
      const { result } = renderFullscreen(true);
      await act(async () => {
        setMedia(LANDSCAPE, true);
      });
      expect(result.current.isPseudo).toBe(false);
      expect(result.current.isFullscreen).toBe(false);
      expect(document.fullscreenElement).toBeNull();
      expect(requestFullscreen ?? vi.fn()).not.toHaveBeenCalled();
      expect(document.documentElement.dataset.playerFullscreen).toBeUndefined();
    },
  );

  it("stays put when playback is not running", async () => {
    const { result } = renderFullscreen(false);
    await act(async () => {
      setMedia(LANDSCAPE, true);
    });
    expect(result.current.isPseudo).toBe(false);
  });

  it("stays put on a fine pointer", async () => {
    setMedia(COARSE, false);
    const { result } = renderFullscreen(true);
    await act(async () => {
      setMedia(LANDSCAPE, true);
    });
    expect(result.current.isPseudo).toBe(false);
  });

  it("SPEC-CORE-200 I10: turning to landscape and back while playing never enters full screen on the way", async () => {
    const { result } = renderFullscreen(true);
    const seen: boolean[] = [];
    await act(async () => {
      setMedia(LANDSCAPE, true);
    });
    seen.push(result.current.isPseudo);
    await act(async () => {
      setMedia(LANDSCAPE, false);
    });
    seen.push(result.current.isPseudo);
    expect(seen).toEqual([false, false]);
    expect(window.history.state).toBeNull();
  });

  it("keeps a manually opened fullscreen when rotated to portrait", async () => {
    // Rotating back must not eject someone who asked for fullscreen
    // explicitly while holding the phone upright.
    const { result } = renderFullscreen(true);
    await act(async () => result.current.toggle());
    await act(async () => {
      setMedia(LANDSCAPE, true);
    });
    await act(async () => {
      setMedia(LANDSCAPE, false);
    });
    expect(result.current.isPseudo).toBe(true);
  });
});

describe("useFullscreen — history", () => {
  it("pushes an entry so the back gesture has something to consume", async () => {
    const push = vi.spyOn(window.history, "pushState");
    const { result } = renderFullscreen();
    await act(async () => result.current.toggle());
    expect(push).toHaveBeenCalledTimes(1);
    expect(push.mock.calls[0][0]).toMatchObject({ litloftFullscreen: true });
  });

  it("leaves fullscreen on a back navigation instead of leaving the page", async () => {
    const { result } = renderFullscreen();
    await act(async () => result.current.toggle());
    window.history.replaceState(null, "");
    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate", { state: null }));
    });
    expect(result.current.isPseudo).toBe(false);
  });

  it("ignores a popstate that lands back on our own entry", async () => {
    // Something else pushed on top of us and was popped; we are still
    // the current entry, so fullscreen should survive.
    const { result } = renderFullscreen();
    await act(async () => result.current.toggle());
    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate", { state: null }));
    });
    // history.state is still our marker because nothing actually moved.
    expect(result.current.isPseudo).toBe(true);
  });

  it("unwinds its own entry when closed from the UI", async () => {
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    const { result } = renderFullscreen();
    await act(async () => result.current.toggle());
    await act(async () => result.current.exit());
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("unwinds an explicit exit even when its owner unmounts immediately", async () => {
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    const { result, unmount } = renderFullscreen();
    await act(async () => result.current.toggle());
    act(() => {
      result.current.exit();
      unmount();
    });
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("does not unwind after the entry was already consumed by a back navigation", async () => {
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    const { result } = renderFullscreen();
    await act(async () => result.current.toggle());
    window.history.replaceState(null, "");
    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate", { state: null }));
    });
    expect(result.current.isPseudo).toBe(false);
    expect(back).not.toHaveBeenCalled();
  });

  it("does not navigate when the component unmounts", async () => {
    // Unwinding here could cancel whatever navigation unmounted us.
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    const { result, unmount } = renderFullscreen();
    await act(async () => result.current.toggle());
    unmount();
    expect(back).not.toHaveBeenCalled();
  });
});

describe("useFullscreen — document side effects", () => {
  it("leaves the document unmarked in native fullscreen", async () => {
    setNativeSupport("ok");
    const { result } = renderFullscreen();
    await act(async () => result.current.toggle());
    expect(requestFullscreen).toHaveBeenCalledTimes(1);
    fullscreenElement = frame;
    act(() => {
      document.dispatchEvent(new Event("fullscreenchange"));
    });
    expect(result.current.isFullscreen).toBe(true);
    expect(document.documentElement.dataset.playerFullscreen).toBeUndefined();
  });

  it("marks the document while the frame is pinned", async () => {
    const { result } = renderFullscreen();
    await act(async () => result.current.toggle());
    expect(document.documentElement.dataset.playerFullscreen).toBe("true");
    await act(async () => result.current.exit());
    expect(document.documentElement.dataset.playerFullscreen).toBeUndefined();
  });

  it("marks the frame itself while it is pinned", async () => {
    const { result } = renderFullscreen();
    await act(async () => result.current.toggle());
    expect(frame.dataset.pseudoFullscreen).toBe("true");
    await act(async () => result.current.exit());
    expect(frame.dataset.pseudoFullscreen).toBeUndefined();
  });

  it("leaves no mark on the frame in native fullscreen", async () => {
    setNativeSupport("ok");
    const { result } = renderFullscreen();
    await act(async () => result.current.toggle());
    fullscreenElement = frame;
    act(() => {
      document.dispatchEvent(new Event("fullscreenchange"));
    });
    expect(result.current.isFullscreen).toBe(true);
    expect(frame.dataset.pseudoFullscreen).toBeUndefined();
  });

  it("takes the frame's mark away when it unmounts still pinned", async () => {
    const { result, unmount } = renderFullscreen();
    await act(async () => result.current.toggle());
    expect(frame.dataset.pseudoFullscreen).toBe("true");
    unmount();
    expect(frame.dataset.pseudoFullscreen).toBeUndefined();
  });

  it("locks the background and restores the scroll position", async () => {
    Object.defineProperty(window, "scrollY", { configurable: true, value: 420 });
    const { result } = renderFullscreen();
    await act(async () => result.current.toggle());
    expect(document.body.style.overflow).toBe("hidden");
    // overflow:hidden alone still scrolls the background on iOS.
    expect(document.body.style.position).toBe("fixed");
    expect(document.body.style.top).toBe("-420px");
    await act(async () => result.current.exit());
    expect(document.body.style.position).toBe("");
    expect(scrollTo).toHaveBeenCalledWith(0, 420);
  });

  it("cleans up everything on unmount", async () => {
    const { result, unmount } = renderFullscreen();
    await act(async () => result.current.toggle());
    unmount();
    expect(document.documentElement.dataset.playerFullscreen).toBeUndefined();
    expect(document.body.style.overflow).toBe("");
    expect(document.body.style.position).toBe("");
  });
});

describe("useFullscreen — carrying the frame", () => {
  class FakeAnimation {
    onfinish: (() => void) | null = null;
    cancelled = false;
    finished = false;
    constructor(
      readonly keyframes: Keyframe[],
      readonly options: KeyframeAnimationOptions,
    ) {}
    cancel() {
      this.cancelled = true;
    }
    finish() {
      if (this.finished || this.cancelled) return;
      this.finished = true;
      this.onfinish?.();
    }
  }

  let animations: FakeAnimation[];
  let animate: ReturnType<typeof vi.fn>;
  let observers: Array<{ cb: ResizeObserverCallback; target: Element | null }>;
  const VIEWPORT = { width: 402, height: 714 };
  const INLINE = { left: 16, top: 56, width: 370, height: 208 };

  /** Lays the frame out as a caller's pin classes would, then lets the observer see it. */
  function reportSize(pinned: boolean, width: number, height: number) {
    frame.style.position = pinned ? "fixed" : "relative";
    Object.defineProperty(frame, "offsetWidth", { configurable: true, value: width });
    Object.defineProperty(frame, "offsetHeight", { configurable: true, value: height });
    act(() => {
      for (const o of [...observers]) {
        if (!o.target) continue;
        o.cb(
          [
            {
              target: o.target,
              borderBoxSize: [{ inlineSize: width, blockSize: height }],
              contentRect: { width, height },
            } as unknown as ResizeObserverEntry,
          ],
          {} as ResizeObserver,
        );
      }
    });
  }
  const reportPinned = () => reportSize(true, VIEWPORT.width, VIEWPORT.height);
  const reportInline = () => reportSize(false, INLINE.width, INLINE.height);

  function finishAll() {
    act(() => {
      for (const a of [...animations]) a.finish();
    });
  }

  function renderCarried(options: { animate?: boolean } = {}) {
    return renderHook(
      () =>
        useFullscreen({
          frameRef: { current: frame },
          autoRotateEnabled: true,
          animate: options.animate,
        }),
      { wrapper: ShortcutsProvider },
    );
  }

  beforeEach(() => {
    animations = [];
    observers = [];
    Object.defineProperty(window, "innerWidth", { configurable: true, value: VIEWPORT.width });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: VIEWPORT.height });
    animate = vi.fn((keyframes: Keyframe[], options: KeyframeAnimationOptions) => {
      const a = new FakeAnimation(keyframes, options);
      animations.push(a);
      return a;
    });
    Object.defineProperty(frame, "animate", { configurable: true, value: animate });
    frame.getBoundingClientRect = () =>
      ({ ...INLINE, right: INLINE.left + INLINE.width, bottom: INLINE.top + INLINE.height }) as DOMRect;
    vi.stubGlobal(
      "ResizeObserver",
      class {
        entry: { cb: ResizeObserverCallback; target: Element | null };
        constructor(cb: ResizeObserverCallback) {
          this.entry = { cb, target: null };
          observers.push(this.entry);
        }
        observe(target: Element) {
          this.entry.target = target;
        }
        disconnect() {
          observers = observers.filter((o) => o !== this.entry);
        }
      },
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("starts growing only once the frame is seen pinned", async () => {
    const { result } = renderCarried();
    await act(async () => result.current.toggle());
    expect(result.current.isPseudo).toBe(true);
    expect(animate).not.toHaveBeenCalled();
    reportInline();
    expect(animate).not.toHaveBeenCalled();
    reportPinned();
    expect(animate).toHaveBeenCalledTimes(2);
    const [transform] = animations;
    expect(transform.keyframes[0].transform).toBe(
      `translate(16px, ${56 - ((714 - 402 * (9 / 16)) / 2) * (370 / 402)}px) scale(${370 / 402})`,
    );
    expect(transform.keyframes[1].transform).toBe("translate(0px, 0px) scale(1)");
    expect(transform.options).toMatchObject({ duration: 300 });
  });

  it("marks the frame as moving until the entry finishes", async () => {
    const { result } = renderCarried();
    await act(async () => result.current.toggle());
    reportPinned();
    expect(frame.dataset.fullscreenMoving).toBe("true");
    finishAll();
    expect(frame.dataset.fullscreenMoving).toBeUndefined();
    expect(animations.every((a) => a.cancelled)).toBe(true);
  });

  it("reports out at once, but keeps the frame pinned until the shrink finishes", async () => {
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    const { result } = renderCarried();
    await act(async () => result.current.toggle());
    reportPinned();
    finishAll();
    animate.mockClear();
    act(() => result.current.exit());
    expect(result.current.isFullscreen).toBe(false);
    expect(back).toHaveBeenCalledTimes(1);
    expect(result.current.isPseudo).toBe(true);
    expect(frame.dataset.pseudoFullscreen).toBe("true");
    expect(animate).toHaveBeenCalledTimes(2);
    expect(animations[animations.length - 1].options).toMatchObject({
      duration: 200,
      fill: "forwards",
    });
    finishAll();
    expect(result.current.isPseudo).toBe(false);
    expect(frame.dataset.pseudoFullscreen).toBeUndefined();
  });

  it("holds the inline look until the frame is seen unpinned", async () => {
    const { result } = renderCarried();
    await act(async () => result.current.toggle());
    reportPinned();
    finishAll();
    act(() => result.current.exit());
    const shrink = animations.slice(-2);
    finishAll();
    expect(shrink.some((a) => a.cancelled)).toBe(false);
    expect(frame.dataset.fullscreenMoving).toBe("true");
    reportInline();
    expect(shrink.every((a) => a.cancelled)).toBe(true);
    expect(frame.dataset.fullscreenMoving).toBeUndefined();
  });

  it("turns a shrink around on a second press without calling back() again", async () => {
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    setNativeSupport("reject");
    const { result } = renderCarried();
    await act(async () => result.current.toggle());
    reportPinned();
    finishAll();
    act(() => result.current.exit());
    const shrink = animations.slice(-2);
    await act(async () => result.current.toggle());
    expect(result.current.isFullscreen).toBe(true);
    expect(shrink.every((a) => a.cancelled)).toBe(true);
    expect(shrink.some((a) => a.finished)).toBe(false);
    expect(animations.slice(-2)[0].keyframes[1].transform).toBe("translate(0px, 0px) scale(1)");
    finishAll();
    expect(result.current.isPseudo).toBe(true);
    expect(frame.dataset.pseudoFullscreen).toBe("true");
    expect(back).toHaveBeenCalledTimes(1);
    // The frame is already pinned on its way out; asking the platform
    // again would only fail again, a tick later.
    expect(requestFullscreen).toHaveBeenCalledTimes(1);
  });

  it("pushes the history entry again when a shrink is turned around, so Back still closes it", async () => {
    vi.spyOn(window.history, "back").mockImplementation(() => {});
    const push = vi.spyOn(window.history, "pushState");
    const { result } = renderCarried();
    await act(async () => result.current.toggle());
    reportPinned();
    finishAll();
    act(() => result.current.exit());
    window.history.replaceState(null, "");
    await act(async () => result.current.toggle());
    expect(push).toHaveBeenCalledTimes(2);
    expect(window.history.state).toMatchObject({ litloftFullscreen: true });
    window.history.replaceState(null, "");
    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate", { state: null }));
    });
    expect(result.current.isFullscreen).toBe(false);
  });

  it("shrinks from where the frame is drawn when an entry is cut short", async () => {
    const { result } = renderCarried();
    await act(async () => result.current.toggle());
    reportPinned();
    // Mid-entry: what the running animation draws, as the computed style reports it.
    frame.style.transform = "matrix(0.95, 0, 0, 0.95, 4, 20)";
    frame.style.clipPath = "inset(100px 0px 100px 0px round 0px)";
    act(() => result.current.exit());
    const [transform, clip] = animations.slice(-2);
    expect(transform.keyframes[0].transform).toBe("matrix(0.95, 0, 0, 0.95, 4, 20)");
    expect(clip.keyframes[0].clipPath).toBe("inset(100px 0px 100px 0px round 0px)");
  });

  it("does nothing on Escape while shrinking", async () => {
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    const { result } = renderCarried();
    await act(async () => result.current.toggle());
    reportPinned();
    finishAll();
    act(() => result.current.exit());
    const count = animations.length;
    act(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(animations.length).toBe(count);
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("measures the pinned frame itself, not innerWidth", async () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 201 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 357 });
    const { result } = renderCarried();
    await act(async () => result.current.toggle());
    reportPinned();
    expect(animate).toHaveBeenCalledTimes(2);
    const entry = animations[0].keyframes[0].transform;
    finishAll();
    act(() => result.current.exit());
    expect(animate).toHaveBeenCalledTimes(4);
    const exit = animations[2];
    expect(exit.keyframes[0].transform).toBe("translate(0px, 0px) scale(1)");
    expect(exit.keyframes[1].transform).toBe(entry);
    expect(entry).toBe(
      `translate(16px, ${56 - ((714 - 402 * (9 / 16)) / 2) * (370 / 402)}px) scale(${370 / 402})`,
    );
  });

  it("finishes a running animation when the viewport resizes", async () => {
    const { result } = renderCarried();
    await act(async () => result.current.toggle());
    reportPinned();
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(animations.every((a) => a.cancelled)).toBe(true);
    expect(frame.dataset.fullscreenMoving).toBeUndefined();
  });

  it("leaves at once when the pinned frame changed size while it was open", async () => {
    const { result } = renderCarried();
    await act(async () => result.current.toggle());
    reportPinned();
    finishAll();
    animate.mockClear();
    Object.defineProperty(frame, "offsetWidth", { configurable: true, value: 714 });
    act(() => result.current.exit());
    expect(animate).not.toHaveBeenCalled();
    expect(result.current.isPseudo).toBe(false);
  });

  it("cancels and unpins when unmounted mid-shrink", async () => {
    const { result, unmount } = renderCarried();
    await act(async () => result.current.toggle());
    reportPinned();
    finishAll();
    act(() => result.current.exit());
    const shrink = animations.slice(-2);
    unmount();
    expect(shrink.every((a) => a.cancelled)).toBe(true);
    expect(frame.dataset.fullscreenMoving).toBeUndefined();
    expect(frame.dataset.pseudoFullscreen).toBeUndefined();
    expect(document.documentElement.dataset.playerFullscreen).toBeUndefined();
    expect(document.body.style.position).toBe("");
  });

  it("ignores a swipe while the frame is moving", async () => {
    const { result } = renderCarried();
    await act(async () => result.current.toggle());
    reportPinned();
    const touch = (type: string, y: number) => {
      const event = new Event(type) as Event & {
        touches: TouchPoint[];
        changedTouches: TouchPoint[];
      };
      event.touches = type === "touchend" ? [] : [{ clientX: 100, clientY: y }];
      event.changedTouches = [{ clientX: 100, clientY: y }];
      frame.dispatchEvent(event);
    };
    act(() => {
      touch("touchstart", 100);
      touch("touchend", 300);
    });
    expect(result.current.isFullscreen).toBe(true);
  });

  it("SPEC-ADDON-206 I6: does not call onSwipeUpInFullscreen while the frame is moving", async () => {
    const gestures = document.createElement("div");
    gestures.setAttribute("data-player-gestures", "");
    frame.appendChild(gestures);
    const onSwipeUp = vi.fn();
    const { result } = renderHook(
      () =>
        useFullscreen({
          frameRef: { current: frame },
          autoRotateEnabled: true,
          onSwipeUpInFullscreen: onSwipeUp,
        }),
      { wrapper: ShortcutsProvider },
    );
    await act(async () => result.current.toggle());
    reportPinned();
    expect(frame.dataset.fullscreenMoving).toBe("true");
    const swipeUp = () => {
      for (const [type, y] of [
        ["touchstart", 300],
        ["touchend", 100],
      ] as const) {
        const event = new Event(type, { bubbles: true }) as Event & {
          touches: TouchPoint[];
          changedTouches: TouchPoint[];
        };
        event.touches = type === "touchend" ? [] : [{ clientX: 100, clientY: y }];
        event.changedTouches = [{ clientX: 100, clientY: y }];
        gestures.dispatchEvent(event);
      }
    };

    act(swipeUp);
    expect(onSwipeUp).not.toHaveBeenCalled();

    finishAll();
    expect(frame.dataset.fullscreenMoving).toBeUndefined();
    act(swipeUp);
    expect(onSwipeUp).toHaveBeenCalledTimes(1);
  });

  describe("never carries", () => {
    const cases: Array<[string, () => void, { animate?: boolean }]> = [
      ["with reduced motion", () => setMedia("(prefers-reduced-motion: reduce)", true), {}],
      ["when the caller turns it off", () => {}, { animate: false }],
      [
        "without ResizeObserver",
        () => vi.stubGlobal("ResizeObserver", undefined),
        {},
      ],
    ];
    for (const [name, arrange, options] of cases) {
      it(name, async () => {
        installMatchMedia({
          [COARSE]: true,
          [LANDSCAPE]: false,
          "(prefers-reduced-motion: reduce)": false,
        });
        arrange();
        const { result } = renderCarried(options);
        await act(async () => result.current.toggle());
        reportPinned();
        act(() => result.current.exit());
        expect(animate).not.toHaveBeenCalled();
        expect(result.current.isPseudo).toBe(false);
      });
    }

    it("while the page is pinch-zoomed", async () => {
      vi.stubGlobal("visualViewport", { scale: 2 });
      const { result } = renderCarried();
      await act(async () => result.current.toggle());
      reportPinned();
      act(() => result.current.exit());
      expect(animate).not.toHaveBeenCalled();
      expect(result.current.isPseudo).toBe(false);
    });

    it("in native fullscreen", async () => {
      setNativeSupport("ok");
      const { result } = renderCarried();
      await act(async () => result.current.toggle());
      reportPinned();
      expect(animate).not.toHaveBeenCalled();
    });
  });
});

interface TouchPoint {
  clientX: number;
  clientY: number;
}
