/**
 * SPEC-CORE-202 step 3 and I10: the slot's own draw in a shell. A version-5
 * shell keeps `ShellVideoPlayer`'s frame, controls and load text in the slot
 * while the session's host owns the media; a version-4 shell mounts the two
 * together, as today, and still writes progress before it unloads.
 */

import { useEffect } from "react";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import enMessages from "@/messages-core/en.json";
import { installShellStub } from "@/test/shellStub";

import { PlayerLayerProvider, PlayerSlot } from "../layer";
import {
  usePlayerLayerStore,
  type PlayerLayerStore,
} from "../layer/PlayerLayerContext";
import { ShellVideoPlayer } from "../ShellVideoPlayer";

const { fullscreenToggle, setCaptions } = vi.hoisted(() => ({
  fullscreenToggle: vi.fn(),
  setCaptions: vi.fn(),
}));

const FILE = "shellvid0001";
const ROUTE = { pathname: "/drive/fixture", query: `file=${FILE}` };

const mockGetWatchProgress = vi.fn().mockResolvedValue({ position: 0, duration: 0 });
const mockSaveWatchProgress = vi.fn().mockResolvedValue(undefined);

vi.mock("@/lib/api", () => ({
  getStreamUrl: (id: string) => `/api/files/${id}/stream`,
  getThumbnailUrl: (id: string) => `/api/files/${id}/thumbnail`,
  getWatchProgress: (...args: unknown[]) => mockGetWatchProgress(...args),
  saveWatchProgress: (...args: unknown[]) => mockSaveWatchProgress(...args),
  deleteWatchProgress: vi.fn().mockResolvedValue(undefined),
  getPlayedSegments: vi.fn().mockResolvedValue([]),
  sendPlayedRanges: vi.fn().mockResolvedValue(200),
  getSubtitleUrl: (id: string, index: number) =>
    `/api/files/${id}/subtitles/${index}`,
}));

vi.mock("@/components/ProfileProvider", () => ({
  useProfile: () => ({
    nickname: "Tester",
    setNickname: vi.fn(),
    clearNickname: vi.fn(),
  }),
}));

vi.mock("@/components/player/MediaControls", () => ({ default: () => null }));
vi.mock("@/hooks/useShellCaptions", () => ({
  useShellCaptions: () => ({
    tracks: [],
    selected: -1,
    cues: [],
    select: vi.fn(),
    get: () => "off",
    set: (enabled: boolean) => setCaptions(enabled),
  }),
}));
vi.mock("../hooks/useFullscreen", () => ({
  useFullscreen: () => ({
    isFullscreen: false,
    isPseudo: false,
    toggle: fullscreenToggle,
    exit: vi.fn(),
  }),
  setSwipeDownHandler: vi.fn(),
  leaveAllFullscreen: vi.fn(),
}));
vi.mock("../hooks/useVideoShortcuts", () => ({ useVideoShortcuts: vi.fn() }));

type ShellWindow = Window & { __litloft?: { receive(payload: unknown): void } };
const shellWindow = () => window as ShellWindow;

const strings = enMessages.player;
const events: string[] = [];
let shell: ReturnType<typeof installShellStub> | null = null;
let posted: Record<string, unknown>[] = [];

const loads = () => posted.filter((m) => m.type === "media.load");
const unloads = () => posted.filter((m) => m.type === "media.unload");

function loadId(): string {
  const load = loads().at(-1);
  expect(load, "a player loaded the file").toBeTruthy();
  return load!.loadId as string;
}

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

function install() {
  shell = installShellStub(5);
  wrap(shell);
}

function wrap(stub: ReturnType<typeof installShellStub>) {
  posted = stub.posted as Record<string, unknown>[];
  const handlers = (window as unknown as {
    webkit: { messageHandlers: { litloft: { postMessage(body: unknown): void } } };
  }).webkit.messageHandlers;
  const original = handlers.litloft.postMessage;
  handlers.litloft.postMessage = (body: unknown) => {
    events.push((body as { type: string }).type);
    original(body);
  };
}

function StoreProbe({ storeRef }: { storeRef: { current: PlayerLayerStore | null } }) {
  const store = usePlayerLayerStore();
  useEffect(() => {
    storeRef.current = store;
  }, [store, storeRef]);
  return null;
}

function tree({
  show,
  storeRef,
}: {
  show: boolean;
  storeRef: { current: PlayerLayerStore | null };
}) {
  return (
    <PlayerLayerProvider enabled route={ROUTE}>
      {show && (
        <PlayerSlot fileId={FILE} kind="video" drive="fixture" folderPath="">
          <ShellVideoPlayer videoId={FILE} title="A recording" subtitleText="Someone" />
        </PlayerSlot>
      )}
      <StoreProbe storeRef={storeRef} />
    </PlayerLayerProvider>
  );
}

function renderWithStore() {
  const storeRef: { current: PlayerLayerStore | null } = { current: null };
  const utils = render(tree({ show: true, storeRef }));
  return { ...utils, storeRef, store: () => storeRef.current! };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  events.length = 0;
  mockGetWatchProgress.mockResolvedValue({ position: 0, duration: 0 });
  install();
});

afterEach(() => {
  cleanup();
  shell?.remove();
  shell = null;
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("SPEC-CORE-202 step 3: the bound view in a version-5 shell", () => {
  it("SPEC-CORE-202 step 3: draws the frame inside its slot, with one load for the session", async () => {
    const { container } = renderWithStore();
    await act(async () => {});

    const slot = container.querySelector("[data-player-slot]");
    expect(slot).not.toBeNull();
    expect(slot!.querySelector('[data-testid="player-frame"]')).not.toBeNull();
    expect(container.querySelector("[data-player-layer]")).toBeNull();
    expect(loads()).toHaveLength(1);
  });

  it("SPEC-CORE-202 step 3: shows the host's buffering and failed text in the frame", async () => {
    const { getByText, queryByText } = renderWithStore();
    await act(async () => {});

    report({ waiting: true });
    expect(getByText(strings.buffering)).toBeInTheDocument();

    report({ waiting: false, status: "failed", duration: 0, time: 0 });
    expect(getByText(strings.loadFailed)).toBeInTheDocument();
    expect(queryByText(strings.buffering)).toBeNull();
  });

  it("SPEC-CORE-202 I1: leaving the page takes the view away but not the session's load", async () => {
    const { container, rerender, storeRef } = renderWithStore();
    await act(async () => {});
    report();

    rerender(tree({ show: false, storeRef }));
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });

    expect(container.querySelector('[data-testid="player-frame"]')).toBeNull();
    expect(loads()).toHaveLength(1);
    expect(unloads()).toHaveLength(0);
  });
});

describe("SPEC-CORE-202 step 2: the controller follows the bound view", () => {
  it("SPEC-CORE-202 step 2: toggleFullscreen and captions act on the view bound now, and on nothing while none is", async () => {
    const { storeRef, rerender, unmount } = renderWithStore();
    const store = () => storeRef.current!;
    await act(async () => {});
    const controller = store().getSession()!.api.controller!;
    const toggle = fullscreenToggle;

    act(() => controller.toggleFullscreen());
    expect(toggle).toHaveBeenCalledTimes(1);
    expect(controller.getCaptions?.()).toBe("off");
    act(() => controller.setCaptions?.(true));
    expect(setCaptions).toHaveBeenCalledWith(true);

    rerender(tree({ show: false, storeRef }));
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    act(() => controller.toggleFullscreen());
    act(() => controller.setCaptions?.(false));

    expect(toggle, "not while no view is bound").toHaveBeenCalledTimes(1);
    expect(setCaptions).toHaveBeenCalledTimes(1);
    unmount();
  });
});

describe("SPEC-CORE-202 step 3: a failure that began while Detached", () => {
  it("SPEC-CORE-202 I2: is shown on the page after Restore", async () => {
    const { rerender, getByText, storeRef } = renderWithStore();
    await act(async () => {});
    report();
    rerender(tree({ show: false, storeRef }));
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });

    report({ status: "failed", duration: 0, time: 0, paused: true });

    rerender(tree({ show: true, storeRef }));
    await act(async () => {});

    expect(getByText(strings.loadFailed)).toBeInTheDocument();
  });
});

describe("SPEC-CORE-202 I10: a version-4 shell's teardown", () => {
  it("SPEC-CORE-202 I10: writes the last position before media.unload", async () => {
    shell?.remove();
    shell = installShellStub(4);
    wrap(shell);

    const { unmount } = render(
      <ShellVideoPlayer videoId={FILE} title="A recording" subtitleText="Someone" />,
    );
    await act(async () => {});
    report({ time: 33, duration: 180 });
    await act(async () => {});
    events.length = 0;
    mockSaveWatchProgress.mockImplementation(() => {
      events.push("progress-write");
      return Promise.resolve();
    });

    unmount();

    expect(events).toContain("media.unload");
    expect(events).toContain("progress-write");
    expect(events.indexOf("progress-write")).toBeLessThan(events.indexOf("media.unload"));
  });
});
