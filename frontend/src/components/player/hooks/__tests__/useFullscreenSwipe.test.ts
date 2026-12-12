import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useFullscreen } from "../useFullscreen";

// jsdom does not construct TouchEvent, so build the minimal shape the
// hook reads and dispatch it as a plain bubbling Event.
function touchEvent(
  type: "touchstart" | "touchmove" | "touchend" | "touchcancel",
  points: Array<{ x: number; y: number }>,
): Event {
  const event = new Event(type, { bubbles: true });
  const list = points.map(({ x, y }) => ({ clientX: x, clientY: y }));
  // `touches` is what is still down; by touchend that is nothing.
  Object.defineProperty(event, "touches", {
    value: type === "touchstart" || type === "touchmove" ? list : [],
  });
  Object.defineProperty(event, "changedTouches", { value: list });
  return event;
}

/** A two-finger gesture that opens or closes by the given distances. */
async function pinch(from: number, to: number, origin: Element) {
  await act(async () => {
    origin.dispatchEvent(
      touchEvent("touchstart", [
        { x: 200 - from / 2, y: 200 },
        { x: 200 + from / 2, y: 200 },
      ]),
    );
    origin.dispatchEvent(
      touchEvent("touchmove", [
        { x: 200 - to / 2, y: 200 },
        { x: 200 + to / 2, y: 200 },
      ]),
    );
    origin.dispatchEvent(touchEvent("touchend", [{ x: 200 - to / 2, y: 200 }]));
  });
}

/** Like `swipe`, but awaits the async path into fullscreen. */
async function swipeAsync(
  from: { x: number; y: number },
  to: { x: number; y: number },
  origin: Element,
) {
  await act(async () => {
    origin.dispatchEvent(touchEvent("touchstart", [from]));
    origin.dispatchEvent(touchEvent("touchend", [to]));
  });
}

function swipe(
  from: { x: number; y: number },
  to: { x: number; y: number },
  origin: Element,
) {
  act(() => {
    origin.dispatchEvent(touchEvent("touchstart", [from]));
    origin.dispatchEvent(touchEvent("touchend", [to]));
  });
}

let frame: HTMLDivElement;
let controlBar: HTMLDivElement;
let videoArea: HTMLDivElement;

const COARSE = "(pointer: coarse)";

function installMatchMedia() {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query === COARSE,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

async function enterPseudo() {
  const view = renderHook(() =>
    useFullscreen({ frameRef: { current: frame }, autoRotateEnabled: false }),
  );
  await act(async () => view.result.current.toggle());
  expect(view.result.current.isPseudo).toBe(true);
  return view;
}

beforeEach(() => {
  installMatchMedia();
  window.scrollTo = vi.fn();
  Object.defineProperty(document, "fullscreenElement", {
    configurable: true,
    get: () => null,
  });
  frame = document.createElement("div");
  // No requestFullscreen: forces the pseudo path, like an iPhone.
  Object.defineProperty(frame, "requestFullscreen", {
    configurable: true,
    value: undefined,
  });
  videoArea = document.createElement("div");
  controlBar = document.createElement("div");
  const seekBar = document.createElement("div");
  seekBar.setAttribute("data-player-scrub", "");
  controlBar.appendChild(seekBar);
  const panel = document.createElement("div");
  panel.setAttribute("data-swipe-exempt", "");
  panel.appendChild(document.createElement("button"));
  frame.append(videoArea, controlBar, panel);
  document.body.appendChild(frame);
  window.history.replaceState(null, "");
});

afterEach(() => {
  frame.remove();
  vi.restoreAllMocks();
});

describe("useFullscreen — swipe to dismiss", () => {
  it("leaves fullscreen on a firm downward swipe", async () => {
    const { result } = await enterPseudo();
    swipe({ x: 100, y: 100 }, { x: 105, y: 220 }, videoArea);
    expect(result.current.isPseudo).toBe(false);
  });

  it("ignores a short drag", async () => {
    const { result } = await enterPseudo();
    swipe({ x: 100, y: 100 }, { x: 100, y: 150 }, videoArea);
    expect(result.current.isPseudo).toBe(true);
  });

  it("ignores an upward swipe", async () => {
    const { result } = await enterPseudo();
    swipe({ x: 100, y: 300 }, { x: 100, y: 100 }, videoArea);
    expect(result.current.isPseudo).toBe(true);
  });

  it("ignores a mostly horizontal swipe", async () => {
    const { result } = await enterPseudo();
    swipe({ x: 100, y: 100 }, { x: 400, y: 200 }, videoArea);
    expect(result.current.isPseudo).toBe(true);
  });

  it.each([
    ["the scrub bar", () => controlBar.firstElementChild!],
    ["inside a scrolling panel", () => frame.querySelector("[data-swipe-exempt] button")!],
  ])("ignores a gesture that starts on %s", async (_where, target) => {
    const { result } = await enterPseudo();
    swipe({ x: 100, y: 100 }, { x: 105, y: 260 }, target());
    expect(result.current.isPseudo).toBe(true);
  });

  it("still dismisses from elsewhere on the control bar", async () => {
    const { result } = await enterPseudo();
    swipe({ x: 100, y: 100 }, { x: 105, y: 260 }, controlBar);
    expect(result.current.isPseudo).toBe(false);
  });

  it("does not read a two-finger drag as a dismiss", async () => {
    const { result } = await enterPseudo();
    act(() => {
      videoArea.dispatchEvent(
        touchEvent("touchstart", [
          { x: 100, y: 100 },
          { x: 200, y: 100 },
        ]),
      );
      videoArea.dispatchEvent(touchEvent("touchend", [{ x: 105, y: 260 }]));
    });
    expect(result.current.isPseudo).toBe(true);
  });

  it("forgets the gesture when the system cancels it", async () => {
    const { result } = await enterPseudo();
    act(() => {
      videoArea.dispatchEvent(touchEvent("touchstart", [{ x: 100, y: 100 }]));
      videoArea.dispatchEvent(touchEvent("touchcancel", [{ x: 100, y: 100 }]));
      videoArea.dispatchEvent(touchEvent("touchend", [{ x: 105, y: 260 }]));
    });
    expect(result.current.isPseudo).toBe(true);
  });

  it("does nothing outside fullscreen", async () => {
    const view = renderHook(() =>
      useFullscreen({ frameRef: { current: frame }, autoRotateEnabled: false }),
    );
    swipe({ x: 100, y: 100 }, { x: 105, y: 260 }, videoArea);
    expect(view.result.current.isPseudo).toBe(false);
    expect(view.result.current.isFullscreen).toBe(false);
  });
});

describe("useFullscreen — suppressed swipes", () => {
  async function enterPseudoWith(suppressSwipe: boolean) {
    const view = renderHook(
      (props: { suppressSwipe: boolean }) =>
        useFullscreen({
          frameRef: { current: frame },
          autoRotateEnabled: false,
          suppressSwipe: props.suppressSwipe,
        }),
      { initialProps: { suppressSwipe } },
    );
    await act(async () => view.result.current.toggle());
    expect(view.result.current.isPseudo).toBe(true);
    return view;
  }

  it("holds the frame while a gesture owns the video", async () => {
    const { result } = await enterPseudoWith(true);
    swipe({ x: 100, y: 100 }, { x: 105, y: 260 }, videoArea);
    expect(result.current.isPseudo).toBe(true);
  });

  it("dismisses again once the gesture lets go", async () => {
    const view = await enterPseudoWith(true);
    swipe({ x: 100, y: 100 }, { x: 105, y: 260 }, videoArea);
    expect(view.result.current.isPseudo).toBe(true);
    view.rerender({ suppressSwipe: false });
    swipe({ x: 100, y: 100 }, { x: 105, y: 260 }, videoArea);
    expect(view.result.current.isPseudo).toBe(false);
  });

  it("dismisses normally when nothing is suppressing", async () => {
    const { result } = await enterPseudoWith(false);
    swipe({ x: 100, y: 100 }, { x: 105, y: 260 }, videoArea);
    expect(result.current.isPseudo).toBe(false);
  });
});

describe("useFullscreen — gestures into fullscreen", () => {
  function renderInPage() {
    return renderHook(() =>
      useFullscreen({ frameRef: { current: frame }, autoRotateEnabled: false }),
    );
  }

  it("opens on a firm upward swipe", async () => {
    const { result } = renderInPage();
    await swipeAsync({ x: 100, y: 300 }, { x: 105, y: 180 }, videoArea);
    expect(result.current.isFullscreen).toBe(true);
  });

  it("ignores a short upward drag", async () => {
    const { result } = renderInPage();
    await swipeAsync({ x: 100, y: 300 }, { x: 100, y: 260 }, videoArea);
    expect(result.current.isFullscreen).toBe(false);
  });

  it("ignores a mostly horizontal drag", async () => {
    const { result } = renderInPage();
    await swipeAsync({ x: 100, y: 300 }, { x: 400, y: 200 }, videoArea);
    expect(result.current.isFullscreen).toBe(false);
  });

  it.each([
    ["the scrub bar", () => controlBar.firstElementChild!],
    ["inside a scrolling panel", () => frame.querySelector("[data-swipe-exempt] button")!],
  ])("ignores a gesture that starts on %s", async (_where, target) => {
    const { result } = renderInPage();
    await swipeAsync({ x: 100, y: 300 }, { x: 105, y: 180 }, target());
    expect(result.current.isFullscreen).toBe(false);
  });

  it("opens from a swipe that starts on a button", async () => {
    const { result } = renderInPage();
    await swipeAsync({ x: 100, y: 300 }, { x: 105, y: 180 }, controlBar);
    expect(result.current.isFullscreen).toBe(true);
  });

  it("opens when two fingers spread apart", async () => {
    const { result } = renderInPage();
    await pinch(100, 200, videoArea);
    expect(result.current.isFullscreen).toBe(true);
  });

  it("ignores a pinch too small to be deliberate", async () => {
    const { result } = renderInPage();
    await pinch(100, 110, videoArea);
    expect(result.current.isFullscreen).toBe(false);
  });

  it("closes when two fingers come together", async () => {
    const view = await enterPseudo();
    await pinch(200, 100, videoArea);
    expect(view.result.current.isPseudo).toBe(false);
  });

  it("ignores a two-finger tap that goes nowhere", async () => {
    const { result } = renderInPage();
    await pinch(150, 150, videoArea);
    expect(result.current.isFullscreen).toBe(false);
  });

  it("stays put while a gesture already owns the video", async () => {
    const view = renderHook(
      (props: { suppressSwipe: boolean }) =>
        useFullscreen({
          frameRef: { current: frame },
          autoRotateEnabled: false,
          suppressSwipe: props.suppressSwipe,
        }),
      { initialProps: { suppressSwipe: true } },
    );
    await swipeAsync({ x: 100, y: 300 }, { x: 105, y: 180 }, videoArea);
    expect(view.result.current.isFullscreen).toBe(false);
  });
});

describe("SPEC-ADDON-206 a swipe up on the picture in fullscreen", () => {
  let gestures: HTMLDivElement;
  let gestureScrub: HTMLDivElement;

  beforeEach(() => {
    gestures = document.createElement("div");
    gestures.setAttribute("data-player-gestures", "");
    gestureScrub = document.createElement("div");
    gestureScrub.setAttribute("data-player-scrub", "");
    gestures.appendChild(gestureScrub);
    frame.appendChild(gestures);
  });

  function renderWith(onSwipeUpInFullscreen?: () => void, suppressSwipe = false) {
    return renderHook(
      (props: { onSwipeUpInFullscreen?: () => void; suppressSwipe: boolean }) =>
        useFullscreen({
          frameRef: { current: frame },
          autoRotateEnabled: false,
          suppressSwipe: props.suppressSwipe,
          onSwipeUpInFullscreen: props.onSwipeUpInFullscreen,
        }),
      { initialProps: { onSwipeUpInFullscreen, suppressSwipe } },
    );
  }

  async function enterWith(onSwipeUpInFullscreen?: () => void, suppressSwipe = false) {
    const view = renderWith(onSwipeUpInFullscreen, suppressSwipe);
    await act(async () => view.result.current.toggle());
    expect(view.result.current.isFullscreen).toBe(true);
    return view;
  }

  const UP_80 = [{ x: 100, y: 300 }, { x: 100, y: 220 }] as const;

  it("I1/I2: calls the option once and leaves fullscreen and history alone", async () => {
    const onSwipeUp = vi.fn();
    const { result } = await enterWith(onSwipeUp);
    const push = vi.spyOn(window.history, "pushState");
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    const go = vi.spyOn(window.history, "go").mockImplementation(() => {});

    swipe(UP_80[0], UP_80[1], gestures);

    expect(onSwipeUp).toHaveBeenCalledTimes(1);
    expect(result.current.isFullscreen).toBe(true);
    expect(result.current.isPseudo).toBe(true);
    expect(push).not.toHaveBeenCalled();
    expect(back).not.toHaveBeenCalled();
    expect(go).not.toHaveBeenCalled();
  });

  it("I1: fires from a child of the overlay, and in native fullscreen", async () => {
    const child = document.createElement("span");
    gestures.appendChild(child);
    Object.defineProperty(document, "fullscreenElement", {
      configurable: true,
      get: () => frame,
    });
    const onSwipeUp = vi.fn();
    const view = renderWith(onSwipeUp);
    await act(async () => {
      document.dispatchEvent(new Event("fullscreenchange"));
    });
    expect(view.result.current.isFullscreen).toBe(true);
    expect(view.result.current.isPseudo).toBe(false);

    swipe({ x: 100, y: 400 }, { x: 110, y: 200 }, child);

    expect(onSwipeUp).toHaveBeenCalledTimes(1);
    expect(view.result.current.isFullscreen).toBe(true);
  });

  it("I1b: 79 px, a sideways swipe and an equal diagonal do not fire; 80 px does", async () => {
    const onSwipeUp = vi.fn();
    await enterWith(onSwipeUp);

    swipe({ x: 100, y: 300 }, { x: 100, y: 221 }, gestures);
    swipe({ x: 100, y: 300 }, { x: 300, y: 200 }, gestures);
    swipe({ x: 100, y: 300 }, { x: 200, y: 200 }, gestures);
    expect(onSwipeUp).not.toHaveBeenCalled();

    swipe(UP_80[0], UP_80[1], gestures);
    expect(onSwipeUp).toHaveBeenCalledTimes(1);
  });

  it("I1b: two fingers and a cancelled touch do not fire", async () => {
    const onSwipeUp = vi.fn();
    await enterWith(onSwipeUp);

    act(() => {
      gestures.dispatchEvent(
        touchEvent("touchstart", [
          { x: 100, y: 300 },
          { x: 200, y: 300 },
        ]),
      );
      gestures.dispatchEvent(touchEvent("touchend", [{ x: 100, y: 100 }]));
    });
    act(() => {
      gestures.dispatchEvent(touchEvent("touchstart", [{ x: 100, y: 300 }]));
      gestures.dispatchEvent(touchEvent("touchcancel", [{ x: 100, y: 300 }]));
      gestures.dispatchEvent(touchEvent("touchend", [{ x: 100, y: 100 }]));
    });
    expect(onSwipeUp).not.toHaveBeenCalled();

    swipe(UP_80[0], UP_80[1], gestures);
    expect(onSwipeUp).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["elsewhere in the frame", () => videoArea],
    ["the control bar", () => controlBar],
    ["the control bar's scrub bar", () => controlBar.firstElementChild!],
    ["a scrub bar inside the overlay", () => gestureScrub],
    ["a scrolling panel", () => frame.querySelector("[data-swipe-exempt] button")!],
  ])("I1b: an upward swipe starting on %s does not fire and stays in fullscreen", async (_where, target) => {
    const onSwipeUp = vi.fn();
    const { result } = await enterWith(onSwipeUp);

    swipe({ x: 100, y: 400 }, { x: 100, y: 100 }, target());
    expect(onSwipeUp).not.toHaveBeenCalled();
    expect(result.current.isFullscreen).toBe(true);

    swipe(UP_80[0], UP_80[1], gestures);
    expect(onSwipeUp).toHaveBeenCalledTimes(1);
  });

  it("I4: outside fullscreen an upward swipe on the overlay enters fullscreen without firing", async () => {
    const onSwipeUp = vi.fn();
    const { result } = renderWith(onSwipeUp);

    await swipeAsync({ x: 100, y: 300 }, { x: 105, y: 180 }, gestures);
    expect(result.current.isFullscreen).toBe(true);
    expect(onSwipeUp).not.toHaveBeenCalled();

    swipe(UP_80[0], UP_80[1], gestures);
    expect(onSwipeUp).toHaveBeenCalledTimes(1);
  });

  it("I5: a spreading pinch changes nothing and does not fire", async () => {
    const onSwipeUp = vi.fn();
    const { result } = await enterWith(onSwipeUp);

    await pinch(100, 200, gestures);
    expect(result.current.isFullscreen).toBe(true);
    expect(onSwipeUp).not.toHaveBeenCalled();

    swipe(UP_80[0], UP_80[1], gestures);
    expect(onSwipeUp).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["a swipe down", () => swipe({ x: 100, y: 100 }, { x: 105, y: 260 }, gestures)],
    ["a closing pinch", () => pinch(200, 100, gestures)],
  ])("I5: %s on the overlay still leaves fullscreen without firing", async (_what, gesture) => {
    const onSwipeUp = vi.fn();
    const { result } = await enterWith(onSwipeUp);
    swipe(UP_80[0], UP_80[1], gestures);
    expect(onSwipeUp).toHaveBeenCalledTimes(1);

    await gesture();

    expect(result.current.isPseudo).toBe(false);
    expect(onSwipeUp).toHaveBeenCalledTimes(1);
  });

  it("I6: does not fire while suppressSwipe holds the picture, and fires once it lets go", async () => {
    const onSwipeUp = vi.fn();
    const view = await enterWith(onSwipeUp, true);

    swipe(UP_80[0], UP_80[1], gestures);
    expect(onSwipeUp).not.toHaveBeenCalled();
    expect(view.result.current.isFullscreen).toBe(true);

    view.rerender({ onSwipeUpInFullscreen: onSwipeUp, suppressSwipe: false });
    swipe(UP_80[0], UP_80[1], gestures);
    expect(onSwipeUp).toHaveBeenCalledTimes(1);
  });

  it("I7: without the option an upward swipe on the overlay changes nothing; with it, it fires", async () => {
    const view = await enterWith(undefined);
    const push = vi.spyOn(window.history, "pushState");
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});

    swipe(UP_80[0], UP_80[1], gestures);
    expect(view.result.current.isFullscreen).toBe(true);
    expect(view.result.current.isPseudo).toBe(true);
    expect(push).not.toHaveBeenCalled();
    expect(back).not.toHaveBeenCalled();

    const onSwipeUp = vi.fn();
    view.rerender({ onSwipeUpInFullscreen: onSwipeUp, suppressSwipe: false });
    swipe(UP_80[0], UP_80[1], gestures);
    expect(onSwipeUp).toHaveBeenCalledTimes(1);
  });

  it("SPEC-ADDON-206: reads the latest option the caller passed", async () => {
    const first = vi.fn();
    const second = vi.fn();
    const view = await enterWith(first);

    view.rerender({ onSwipeUpInFullscreen: second, suppressSwipe: false });
    swipe(UP_80[0], UP_80[1], gestures);

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });
});
