/**
 * SPEC-CORE-202 steps 2–9: the shell media host. One headless host per session
 * owns the channel, the controller, progress and the load state; the native
 * box is the app's view, so the page sends a box and draws nothing there.
 */

import { useEffect, type ReactNode } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  getBottomChrome,
  setInspectorSheetState,
  setSelectionBarHeight,
  setSelectionBarShown,
} from "@/lib/bottomChrome";
import { playerKeysHeld } from "@/lib/playerKeyGate";
import { SHEET_PEEK_PX } from "@/lib/sheetSnap";
import { installShellStub } from "@/test/shellStub";

import { PlayerLayerProvider, PlayerSlot } from "..";
import { usePlayerLayerStore, type PlayerLayerStore } from "../PlayerLayerContext";

const FILE = "shellvid0001";
const ROUTE = { pathname: "/drive/fixture", query: `file=${FILE}` };
const OTHER = "shellvid0002";

const mockGetWatchProgress = vi.fn().mockResolvedValue({ position: 0, duration: 0 });
const mockSaveWatchProgress = vi.fn().mockResolvedValue(undefined);
const mockGetPlayedSegments = vi.fn().mockResolvedValue([]);
const mockSendPlayedRanges = vi.fn().mockResolvedValue(200);

vi.mock("@/lib/api", () => ({
  getStreamUrl: (id: string) => `/api/files/${id}/stream`,
  getThumbnailUrl: (id: string) => `/api/files/${id}/thumbnail`,
  getWatchProgress: (...args: unknown[]) => mockGetWatchProgress(...args),
  saveWatchProgress: (...args: unknown[]) => mockSaveWatchProgress(...args),
  deleteWatchProgress: vi.fn().mockResolvedValue(undefined),
  getPlayedSegments: (...args: unknown[]) => mockGetPlayedSegments(...args),
  sendPlayedRanges: (...args: unknown[]) => mockSendPlayedRanges(...args),
}));

vi.mock("@/components/ProfileProvider", () => ({
  useProfile: () => ({
    nickname: "Tester",
    setNickname: vi.fn(),
    clearNickname: vi.fn(),
  }),
}));

type ShellWindow = Window & { __litloft?: { receive(payload: unknown): void } };
const shellWindow = () => window as ShellWindow;

const navigate = vi.fn();
const events: string[] = [];
let shell: ReturnType<typeof installShellStub> | null = null;
let posted: Record<string, unknown>[] = [];

/** A view that is not the shell player: the host must not depend on it. */
function View(_props: {
  testId?: string;
  title?: string;
  subtitleText?: string;
  initialTime?: number;
  onMediaController?: unknown;
  onEnded?: unknown;
}): ReactNode {
  return <div data-testid={_props.testId ?? "view"} />;
}

function StoreProbe({ storeRef }: { storeRef: { current: PlayerLayerStore | null } }) {
  const store = usePlayerLayerStore();
  useEffect(() => {
    storeRef.current = store;
  }, [store, storeRef]);
  return null;
}

function tree({
  show = true,
  showOther = false,
  storeRef,
  route = ROUTE,
  initialTime,
  kind = "video",
}: {
  show?: boolean;
  showOther?: boolean;
  storeRef: { current: PlayerLayerStore | null };
  route?: { pathname: string; query: string };
  initialTime?: number;
  kind?: "video" | "loft" | "audio";
}): ReactNode {
  return (
    <PlayerLayerProvider enabled route={route} navigate={navigate} minimizeHref="/drive/fixture">
      {show && (
        <PlayerSlot fileId={FILE} kind={kind} drive="fixture" folderPath="">
          <View title="A recording" subtitleText="Someone" initialTime={initialTime} />
        </PlayerSlot>
      )}
      {showOther && (
        <PlayerSlot fileId={OTHER} kind="video" drive="fixture" folderPath="">
          <View testId="other-view" />
        </PlayerSlot>
      )}
      <StoreProbe storeRef={storeRef} />
    </PlayerLayerProvider>
  );
}

function setup(options: Omit<Parameters<typeof tree>[0], "storeRef"> = {}) {
  const storeRef: { current: PlayerLayerStore | null } = { current: null };
  const utils = render(tree({ storeRef, ...options }));
  return { ...utils, storeRef, store: () => storeRef.current! };
}

type Setup = ReturnType<typeof setup>;

const loads = () => posted.filter((m) => m.type === "media.load");
const boxes = () => posted.filter((m) => m.type === "media.box");
const unloads = () => posted.filter((m) => m.type === "media.unload");

function loadId(): string {
  const load = loads().at(-1);
  expect(load, "the shell media host loaded the file").toBeTruthy();
  return load!.loadId as string;
}

/** What the shell reports about the loaded file. */
function report(overrides: Record<string, unknown> = {}) {
  const id = loadId();
  act(() => {
    shellWindow().__litloft?.receive({
      type: "media.state",
      loadId: id,
      status: "ready",
      seekId: null,
      time: 30,
      duration: 180,
      paused: false,
      rate: 1,
      volume: 1,
      buffered: 30,
      ended: false,
      waiting: false,
      pip: false,
      pipPossible: true,
      videoWidth: 1920,
      videoHeight: 1080,
      ...overrides,
    });
  });
}

function receive(message: Record<string, unknown>) {
  act(() => {
    shellWindow().__litloft?.receive(message);
  });
}

function setWidth(width: number) {
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    writable: true,
    value: width,
  });
  act(() => {
    window.dispatchEvent(new Event("resize"));
  });
}

async function flush() {
  await act(async () => {});
}

function install() {
  shell = installShellStub(5);
  posted = shell.posted as Record<string, unknown>[];
  const handlers = (window as unknown as {
    webkit: { messageHandlers: { litloft: { postMessage(body: unknown): void } } };
  }).webkit.messageHandlers;
  const original = handlers.litloft.postMessage;
  handlers.litloft.postMessage = (body: unknown) => {
    events.push((body as { type: string }).type);
    original(body);
  };
}

/** Leaves the file page: the slot unmounts and the session detaches. */
async function leave(utils: Setup) {
  utils.rerender(tree({ storeRef: utils.storeRef, show: false }));
  await act(async () => {
    vi.advanceTimersByTime(1000);
  });
  await flush();
}

/** Opens the file page, reports a playing file, and leaves it. */
async function boxed(options: Parameters<typeof setup>[0] = {}) {
  const utils = setup(options);
  report();
  await flush();
  await leave(utils);
  return utils;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  events.length = 0;
  mockGetWatchProgress.mockResolvedValue({ position: 0, duration: 0 });
  mockGetPlayedSegments.mockResolvedValue([]);
  setWidth(1280);
  install();
});

afterEach(() => {
  cleanup();
  shell?.remove();
  shell = null;
  setInspectorSheetState("none");
  setSelectionBarShown(false);
  setSelectionBarHeight(0);
  delete document.documentElement.dataset.playerFullscreen;
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("SPEC-CORE-202 step 2: the host's load", () => {
  it("SPEC-CORE-202 step 2: loads the slot's file once, with its kind and the player's lock-screen props", async () => {
    setup({ initialTime: 7 });
    await flush();

    expect(loads()).toHaveLength(1);
    expect(loads()[0]).toMatchObject({
      type: "media.load",
      kind: "video",
      title: "A recording",
      artist: "Someone",
      loadId: expect.any(String),
    });
    expect(String(loads()[0].url)).toContain(`/api/files/${FILE}/stream`);
  });

  it("SPEC-CORE-202 step 2: builds the session's controller in the host, so the page gets one without the view passing it on", async () => {
    const { store } = setup();
    await flush();

    expect(store().getSession()?.api.controller).not.toBeNull();
  });
});

describe("SPEC-CORE-202 I1: leaving the page", () => {
  it("SPEC-CORE-202 I1: keeps one load and one loadId, sends no unload, and asks the app for the box once", async () => {
    const utils = setup();
    report();
    await flush();
    const id = loadId();
    const writesBefore = mockSaveWatchProgress.mock.calls.length;

    await leave(utils);

    expect(utils.store().getSession()?.state).toBe("detached");
    expect(loads()).toHaveLength(1);
    expect(loadId()).toBe(id);
    expect(unloads()).toHaveLength(0);
    expect(mockSaveWatchProgress.mock.calls.length, "no progress write on leaving").toBe(
      writesBefore,
    );
    expect(boxes()).toHaveLength(1);
    expect(boxes()[0]).toMatchObject({ type: "media.box", loadId: id, hidden: false });
  });

  it("SPEC-CORE-202 I1: draws nothing at the box's place: no layer box and no page mini player", async () => {
    const utils = await boxed();

    expect(utils.container.querySelector("[data-player-layer]")).toBeNull();
    expect(utils.container.querySelector("[data-mini-player-box]")).toBeNull();
  });

  it("SPEC-CORE-202 step 3: holds the player's keys back while Pending or Detached", async () => {
    const utils = setup();
    report();
    await flush();
    expect(playerKeysHeld(), "attached").toBe(false);

    utils.rerender(tree({ storeRef: utils.storeRef, show: false }));
    await act(async () => {});
    expect(playerKeysHeld(), "Pending").toBe(true);

    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(playerKeysHeld(), "Detached").toBe(true);
  });

  it("SPEC-CORE-202 I1: the upload drawer and the bottom chrome know the box, at its size", async () => {
    await boxed();

    const chrome = getBottomChrome();
    expect(chrome.miniPlayer).toBe(true);
    expect(chrome.miniPlayerHeight).toBe(180);

    setWidth(400);
    await flush();
    expect(getBottomChrome().miniPlayerHeight).toBe(108);
  });

  it("SPEC-CORE-202 step 3: the player is drawn in its slot, not in the layer's frame", async () => {
    const { container } = setup();
    await flush();

    const slot = container.querySelector("[data-player-slot]");
    expect(slot).not.toBeNull();
    expect(slot!.contains(screen.getByTestId("view"))).toBe(true);
    expect(container.querySelector("[data-player-layer]")).toBeNull();
    expect(container.querySelector("[data-mini-player-box]")).toBeNull();
  });
});

describe("SPEC-CORE-202 step 4: the box's values", () => {
  it.each([
    ["below 768px", 767, { width: 192, height: 108, right: 16, bottom: 16 }],
    ["at 768px", 768, { width: 320, height: 180, right: 16, bottom: 16 }],
    ["above 768px", 1280, { width: 320, height: 180, right: 16, bottom: 16 }],
  ])("SPEC-CORE-202 step 4: the box is %s", async (_name, width, expected) => {
    setWidth(width);
    await boxed();

    expect(boxes().at(-1)).toMatchObject({ box: expected });
  });

  it("SPEC-CORE-202 step 4: the box sits above the selection bar", async () => {
    const utils = setup();
    report();
    await flush();
    act(() => {
      setSelectionBarShown(true);
      setSelectionBarHeight(48);
    });

    await leave(utils);

    expect(boxes().at(-1)).toMatchObject({ box: { bottom: 16 + 48 } });
  });

  it("SPEC-CORE-202 step 4 / I5: the box's bottom is above the safe area, which the app adds back once", async () => {
    const INSET = 34;
    const BAR = 80;
    // The inset probe is the fixed, hidden box the page appends to measure
    // `env(safe-area-inset-bottom)`; jsdom resolves neither the env() height
    // nor the rect, so the test stands in for the browser here.
    const rect = vi
      .spyOn(Element.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: Element) {
        const el = this as HTMLElement;
        const probe =
          el.parentElement === document.body &&
          el.style.position === "fixed" &&
          el.style.visibility === "hidden";
        return new DOMRect(0, 0, 0, probe ? INSET : 0);
      });

    try {
      const utils = setup();
      report();
      await flush();
      act(() => {
        setSelectionBarShown(true);
        setSelectionBarHeight(BAR);
      });

      await leave(utils);

      // The bar's measured height includes the inset; the box must measure
      // from above it, so the app's own inset only lands once.
      expect(boxes().at(-1)).toMatchObject({ box: { bottom: 16 + BAR - INSET } });
    } finally {
      rect.mockRestore();
    }
  });

  it("SPEC-CORE-202 step 4: the box sits above the inspector sheet's peek strip", async () => {
    const utils = setup();
    report();
    await flush();
    act(() => setInspectorSheetState("peek"));

    await leave(utils);

    expect(boxes().at(-1)).toMatchObject({ box: { bottom: 16 + SHEET_PEEK_PX } });
  });

  it("SPEC-CORE-202 step 4: a session that never detached asks for no box", async () => {
    setup();
    report();
    await flush();

    expect(boxes()).toHaveLength(0);
  });
});

describe("SPEC-CORE-202 I6: when the box is sent", () => {
  it("SPEC-CORE-202 I6: once on detaching, then only when a value changes, and never while nothing changes", async () => {
    await boxed();
    expect(boxes()).toHaveLength(1);

    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    await flush();
    expect(boxes(), "no change, no box").toHaveLength(1);

    setWidth(400);
    await flush();
    expect(boxes()).toHaveLength(2);
    expect(boxes().at(-1)).toMatchObject({ box: { width: 192, height: 108 } });

    setWidth(400);
    await flush();
    expect(boxes(), "the same width again").toHaveLength(2);

    setWidth(800);
    await flush();
    expect(boxes()).toHaveLength(3);
    expect(boxes().at(-1)).toMatchObject({ box: { width: 320, height: 180 } });
  });
});

describe("SPEC-CORE-202 step 6 / I4: overlays", () => {
  const overlays: [string, () => HTMLElement | null][] = [
    [
      "the overlay sidebar",
      () => {
        const el = document.createElement("aside");
        el.setAttribute("data-app-sidebar", "");
        el.setAttribute("aria-modal", "true");
        return el;
      },
    ],
    [
      "a menu's dismiss scrim",
      () => {
        const el = document.createElement("div");
        el.setAttribute("data-dismiss-scrim", "");
        return el;
      },
    ],
    [
      "a bottom menu",
      () => {
        const el = document.createElement("div");
        el.setAttribute("role", "menu");
        return el;
      },
    ],
    [
      "an aria-modal element",
      () => {
        const el = document.createElement("div");
        el.setAttribute("aria-modal", "true");
        return el;
      },
    ],
    [
      "the inspector sheet at half",
      () => {
        setInspectorSheetState("half");
        return null;
      },
    ],
    [
      "the inspector sheet at full",
      () => {
        setInspectorSheetState("full");
        return null;
      },
    ],
    [
      "EPUB pseudo full screen",
      () => {
        document.documentElement.dataset.playerFullscreen = "true";
        return null;
      },
    ],
  ];

  it.each(overlays)("SPEC-CORE-202 step 6: %s hides the box and keeps it", async (_name, make) => {
    await boxed();
    expect(boxes().at(-1)).toMatchObject({ hidden: false });
    const before = boxes().length;

    const el = make();
    if (el) document.body.append(el);
    await flush();

    expect(boxes().length, "one more box").toBe(before + 1);
    expect(boxes().at(-1)).toMatchObject({ hidden: true });
    expect(unloads()).toHaveLength(0);

    if (el) el.remove();
    delete document.documentElement.dataset.playerFullscreen;
    act(() => setInspectorSheetState("none"));
    await flush();

    expect(boxes().at(-1)).toMatchObject({ hidden: false });
  });

  it("SPEC-CORE-202 I4: a session that detaches under an open overlay asks for a hidden box first", async () => {
    const utils = setup();
    report();
    await flush();
    const overlay = document.createElement("div");
    overlay.setAttribute("data-dismiss-scrim", "");
    document.body.append(overlay);

    await leave(utils);

    expect(boxes()).toHaveLength(1);
    expect(boxes()[0]).toMatchObject({ hidden: true });
    overlay.remove();
  });
});

describe("SPEC-CORE-202 step 5 / I2: Restore", () => {
  it("SPEC-CORE-202 I2: reads the played segments once for the file and viewer, and not again on Restore", async () => {
    const utils = setup();
    await flush();
    const reads = mockGetPlayedSegments.mock.calls.length;
    expect(reads, "the host registered the file").toBeGreaterThan(0);

    await leave(utils);
    utils.rerender(tree({ storeRef: utils.storeRef, route: ROUTE }));
    await flush();

    expect(mockGetPlayedSegments.mock.calls.length).toBe(reads);
  });

  it("SPEC-CORE-202 step 5: a slot binding again keeps the host, the load and the controller, and clears the box", async () => {
    const utils = setup();
    report();
    await flush();
    const id = loadId();
    const controller = utils.store().getSession()?.api.controller;
    const key = utils.store().getSession()?.key;

    await leave(utils);
    const boxesBefore = boxes().length;
    const readsBefore = mockGetWatchProgress.mock.calls.length;

    utils.rerender(tree({ storeRef: utils.storeRef, route: ROUTE }));
    await flush();

    expect(utils.store().getSession()?.state).toBe("attached");
    expect(utils.store().getSession()?.key).toBe(key);
    expect(utils.store().getSession()?.api.controller).toBe(controller);
    expect(loads()).toHaveLength(1);
    expect(loadId()).toBe(id);
    expect(mockGetWatchProgress.mock.calls.length, "no resume read on Restore").toBe(readsBefore);
    expect(boxes().length).toBe(boxesBefore + 1);
    expect(boxes().at(-1)).toMatchObject({ loadId: id, box: null, hidden: false });
  });

  it("SPEC-CORE-202 step 5: a link with t after Restore seeks the session's controller", async () => {
    const utils = setup();
    report();
    await flush();
    const controller = utils.store().getSession()?.api.controller;

    await leave(utils);
    utils.rerender(
      tree({
        storeRef: utils.storeRef,
        route: { pathname: "/drive/fixture", query: `file=${FILE}&t=9` },
      }),
    );
    await flush();

    expect(controller).toBeTruthy();
    expect(posted.filter((m) => m.type === "media.seek").at(-1)).toMatchObject({ time: 9 });
  });
});

describe("SPEC-CORE-202 step 9: the app's box messages", () => {
  it("SPEC-CORE-202 step 9: box.tap restores to the last URL without t and find", async () => {
    const utils = setup({
      route: { pathname: "/drive/fixture", query: `file=${FILE}&t=4&find=clip` },
    });
    report();
    await flush();
    await leave(utils);
    navigate.mockClear();

    receive({ type: "box.tap", loadId: loadId() });

    expect(navigate).toHaveBeenCalledWith(`/drive/fixture?file=${FILE}`);
    expect(unloads()).toHaveLength(0);
  });

  it("SPEC-CORE-202 step 9: box.close ends the session, sends the box's removal, then unloads", async () => {
    await boxed();
    const id = loadId();

    receive({ type: "box.close", loadId: id });

    expect(boxes().at(-1)).toMatchObject({ loadId: id, box: null });
    expect(unloads()).toHaveLength(1);
    expect(unloads()[0]).toMatchObject({ type: "media.unload", loadId: id });
  });

  it("SPEC-CORE-202 §2: a box message with another loadId changes nothing", async () => {
    const utils = await boxed();
    const before = posted.length;
    const session = utils.store().getSession();

    receive({ type: "box.tap", loadId: "someone-else" });
    receive({ type: "box.close", loadId: "someone-else" });

    expect(navigate).not.toHaveBeenCalled();
    expect(posted.length).toBe(before);
    expect(utils.store().getSession()).toBe(session);
  });
});

describe("SPEC-CORE-202 step 2 / I10: the teardown write", () => {
  it("SPEC-CORE-202 step 2: Close writes the last position before media.unload", async () => {
    await boxed();
    const id = loadId();
    report({ time: 42, duration: 180 });
    await flush();
    events.length = 0;
    mockSaveWatchProgress.mockImplementation(() => {
      events.push("progress-write");
      return Promise.resolve();
    });

    receive({ type: "box.close", loadId: id });

    expect(events).toContain("progress-write");
    expect(events).toContain("media.unload");
    expect(events.indexOf("progress-write")).toBeLessThan(events.indexOf("media.unload"));
    expect(mockSaveWatchProgress).toHaveBeenCalledWith(FILE, 42, 180);
  });
});

describe("SPEC-CORE-202 step 2 / I3: the file's end", () => {
  it("SPEC-CORE-202 I3: a file ending while boxed writes its position and duration, and changes no URL", async () => {
    await boxed();
    navigate.mockClear();

    report({ time: 180, duration: 180, ended: true, paused: true });

    expect(mockSaveWatchProgress).toHaveBeenCalledWith(FILE, 180, 180);
    expect(navigate).not.toHaveBeenCalled();
    expect(unloads()).toHaveLength(0);
  });
});

describe("SPEC-CORE-202 I9: web players", () => {
  it("SPEC-CORE-202 I9: a web player in a version-5 shell is boxed by the web layer and sends no media.box", async () => {
    setWidth(400);
    const utils = setup({ kind: "loft" });
    await flush();
    expect(loads(), "no native load for a web player").toHaveLength(0);
    act(() => {
      utils.store().getSession()!.api.onMediaController({
        seek: vi.fn(),
        play: vi.fn(),
        pause: vi.fn(),
        togglePlay: vi.fn(),
        toggleMute: vi.fn(),
        toggleFullscreen: vi.fn(),
        getCurrentTime: () => 5,
        getDuration: () => 100,
        isPaused: () => false,
        isMuted: () => false,
        getVolume: () => 1,
        setVolume: vi.fn(),
        getPlaybackRate: () => 1,
        setPlaybackRate: vi.fn(),
        getBufferedFraction: () => 0,
      });
    });

    await leave(utils);

    expect(utils.store().getSession()?.state).toBe("detached");
    expect(utils.container.querySelector("[data-mini-player-box]")).not.toBeNull();
    expect(boxes()).toHaveLength(0);
  });
});

describe("SPEC-CORE-202 I2: slots other than the served one", () => {
  it("SPEC-CORE-202 I2: a second slot's file loads nothing and draws no player", async () => {
    setup({ showOther: true });
    await flush();

    expect(loads()).toHaveLength(1);
    expect(String(loads()[0].url)).toContain(`/api/files/${FILE}/stream`);
    expect(screen.queryByTestId("other-view")).not.toBeInTheDocument();
  });
});
