/**
 * SPEC-CORE-202: the properties the acceptance cases leave to the layer's own
 * tests — which slot may bind, when a box's removal is sent, and the one
 * played-range read a session makes.
 */

import { useEffect, type ReactNode } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { installShellStub } from "@/test/shellStub";

import { PlayerLayerProvider, PlayerSlot } from "..";
import { usePlayerLayerStore, type PlayerLayerStore } from "../PlayerLayerContext";

const FILE = "shellvid0001";
const OTHER = "shellvid0002";
const ROUTE = { pathname: "/drive/fixture", query: `file=${FILE}` };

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

let shell: ReturnType<typeof installShellStub> | null = null;
let posted: Record<string, unknown>[] = [];
const navigate = vi.fn();

function View({
  testId = "served-view",
}: {
  testId?: string;
  title?: string;
  subtitleText?: string;
}): ReactNode {
  return <div data-testid={testId} />;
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
  showSameSecond = false,
  showOther = false,
  storeRef,
}: {
  show?: boolean;
  showSameSecond?: boolean;
  showOther?: boolean;
  storeRef: { current: PlayerLayerStore | null };
}): ReactNode {
  return (
    <PlayerLayerProvider enabled route={ROUTE} navigate={navigate} minimizeHref="/drive/fixture">
      {show && (
        <PlayerSlot fileId={FILE} kind="video" drive="fixture" folderPath="">
          <View title="A recording" subtitleText="Someone" />
        </PlayerSlot>
      )}
      {showSameSecond && (
        <PlayerSlot fileId={FILE} kind="video" drive="fixture" folderPath="">
          <View testId="second-view" />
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

async function flush() {
  await act(async () => {});
}

async function leave(utils: Setup) {
  utils.rerender(tree({ storeRef: utils.storeRef, show: false }));
  await act(async () => {
    vi.advanceTimersByTime(1000);
  });
  await flush();
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  mockGetWatchProgress.mockResolvedValue({ position: 0, duration: 0 });
  mockGetPlayedSegments.mockResolvedValue([]);
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    writable: true,
    value: 1280,
  });
  shell = installShellStub(5);
  posted = shell.posted as Record<string, unknown>[];
});

afterEach(() => {
  cleanup();
  shell?.remove();
  shell = null;
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("SPEC-CORE-202 I2: the served slot", () => {
  it("SPEC-CORE-202 I2: a second slot of the file draws no player and sends nothing", async () => {
    const utils = setup();
    await flush();
    utils.rerender(
      tree({ storeRef: utils.storeRef, showSameSecond: true }),
    );
    await flush();

    expect(loads()).toHaveLength(1);
    expect(screen.queryByTestId("second-view")).not.toBeInTheDocument();
  });

  it("SPEC-CORE-202 I2: another file's slot while the session is Detached sends no bridge message", async () => {
    const utils = setup();
    report();
    await flush();
    await leave(utils);
    const before = posted.length;

    utils.rerender(
      tree({ storeRef: utils.storeRef, show: false, showOther: true }),
    );
    await flush();

    expect(utils.store().getSession()?.state).toBe("detached");
    expect(screen.queryByTestId("other-view")).not.toBeInTheDocument();
    expect(loads()).toHaveLength(1);
    expect(
      posted.slice(before).filter((m) => m.type === "media.load" || m.type === "media.surface"),
    ).toEqual([]);
  });
});

describe("SPEC-CORE-202 step 4: the box's removal", () => {
  it("SPEC-CORE-202 step 4: a session that never detached sends no box and no removal", async () => {
    const utils = setup();
    report();
    await flush();

    utils.unmount();

    expect(boxes()).toHaveLength(0);
  });

  it("SPEC-CORE-202 step 4: closing a Detached session sends its removal once, after the box", async () => {
    const utils = setup();
    report();
    await flush();
    await leave(utils);
    const id = loadId();
    expect(boxes().at(-1)).toMatchObject({ loadId: id, hidden: false });

    utils.unmount();

    expect(boxes().at(-1)).toMatchObject({ loadId: id, box: null, hidden: false });
    expect(unloads()).toHaveLength(1);
  });
});

describe("SPEC-CORE-202 I2: the played-range read", () => {
  it("SPEC-CORE-202 I2: reads the played segments once across detach and Restore", async () => {
    const utils = setup();
    report();
    await flush();
    const reads = mockGetPlayedSegments.mock.calls.length;
    expect(reads, "the host registered the file").toBeGreaterThan(0);

    await leave(utils);
    utils.rerender(tree({ storeRef: utils.storeRef }));
    await flush();

    expect(mockGetPlayedSegments.mock.calls.length).toBe(reads);
  });

  it("SPEC-CORE-202 step 5: a t link after Restore seeks through the session's channel", async () => {
    const utils = setup();
    report();
    await flush();

    await leave(utils);
    utils.rerender(
      <PlayerLayerProvider
        enabled
        route={{ pathname: "/drive/fixture", query: `file=${FILE}&t=9` }}
        navigate={navigate}
        minimizeHref="/drive/fixture"
      >
        <PlayerSlot fileId={FILE} kind="video" drive="fixture" folderPath="">
          <View title="A recording" subtitleText="Someone" />
        </PlayerSlot>
        <StoreProbe storeRef={utils.storeRef} />
      </PlayerLayerProvider>,
    );
    await flush();

    expect(posted.some((m) => m.type === "media.seek" && m.time === 9)).toBe(true);
  });
});
