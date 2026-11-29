/**
 * SPEC-CORE-202 step 6 / I4: the overlays a viewer opens over a page with a
 * native box hide that box. The components are the ones the page mounts, so a
 * surface that loses the marker fails here rather than only on a phone.
 */

import { useEffect, type ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { installShellStub } from "@/test/shellStub";

import { PlayerLayerProvider, PlayerSlot } from "..";
import { usePlayerLayerStore, type PlayerLayerStore } from "../PlayerLayerContext";
import { CollectionPicker } from "@/components/CollectionPicker";
import { GlobalSearch } from "@/components/GlobalSearch";
import { TwoPaneLayout } from "@/components/folder/TwoPaneLayout";
import { TreeToggle } from "@/components/TreeToggle";
import { treeEnabledStore } from "@/lib/treeEnabledStore";
import { treeNarrowOpenStore } from "@/lib/treeNarrowOpenStore";

const FILE = "shellvid0001";
const ROUTE = { pathname: "/drive/fixture", query: `file=${FILE}` };

const apiMocks = vi.hoisted(() => ({
  getWatchProgress: vi.fn(() => Promise.resolve({ position: 0, duration: 0 })),
  saveWatchProgress: vi.fn(() => Promise.resolve(undefined)),
  getPlayedSegments: vi.fn(() => Promise.resolve([])),
  sendPlayedRanges: vi.fn(() => Promise.resolve(200)),
  getCollections: vi.fn(() => Promise.resolve([])),
}));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  ...apiMocks,
}));

vi.mock("@/components/ProfileProvider", () => ({
  useProfile: () => ({
    nickname: "Tester",
    setNickname: vi.fn(),
    clearNickname: vi.fn(),
  }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/drive/fixture",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/components/folder/FolderTreePane", () => ({
  FolderTreePane: () => <div data-testid="folder-tree" />,
}));

type ShellWindow = Window & { __litloft?: { receive(payload: unknown): void } };
const shellWindow = () => window as ShellWindow;

let shell: ReturnType<typeof installShellStub> | null = null;
let posted: Record<string, unknown>[] = [];

function View(): ReactNode {
  return <div data-testid="view" />;
}

function StoreProbe({ storeRef }: { storeRef: { current: PlayerLayerStore | null } }) {
  const store = usePlayerLayerStore();
  useEffect(() => {
    storeRef.current = store;
  }, [store, storeRef]);
  return null;
}

function tree(show: boolean, storeRef: { current: PlayerLayerStore | null }): ReactNode {
  return (
    <PlayerLayerProvider enabled route={ROUTE} navigate={vi.fn()} minimizeHref="/drive/fixture">
      {show && (
        <PlayerSlot fileId={FILE} kind="video" drive="fixture" folderPath="">
          <View />
        </PlayerSlot>
      )}
      <StoreProbe storeRef={storeRef} />
    </PlayerLayerProvider>
  );
}

const loads = () => posted.filter((m) => m.type === "media.load");
const boxes = () => posted.filter((m) => m.type === "media.box");

function loadId(): string {
  const load = loads().at(-1);
  expect(load, "the shell media host loaded the file").toBeTruthy();
  return load!.loadId as string;
}

function receive(message: Record<string, unknown>) {
  act(() => {
    shellWindow().__litloft?.receive(message);
  });
}

function report() {
  receive({
    type: "media.state",
    loadId: loadId(),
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
  });
}

/** Opens the file page, reports a playing file, and leaves it. */
async function boxed(): Promise<void> {
  const storeRef: { current: PlayerLayerStore | null } = { current: null };
  const utils = render(tree(true, storeRef));
  await act(async () => {});
  report();
  await act(async () => {});
  utils.rerender(tree(false, storeRef));
  await act(async () => {
    vi.advanceTimersByTime(1000);
  });
  await act(async () => {});
  expect(boxes().at(-1), "the session is detached with a shown box").toMatchObject({
    hidden: false,
  });
}

/** The tree's header toggle and the panel it opens, as the page mounts them. */
function treePanel(): ReactNode {
  return (
    <>
      <TreeToggle drive="fixture" />
      <TwoPaneLayout drive="fixture" folderPath="">
        <div data-testid="page" />
      </TwoPaneLayout>
    </>
  );
}

/** `md` and wider, where the tree is an inline column. */
function wideViewport(): void {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query.includes("min-width: 768px"),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  treeEnabledStore.reset();
  treeNarrowOpenStore.reset();
  localStorage.removeItem("tree:enabled:fixture");
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query.includes("max-width: 639px"),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
  shell = installShellStub(5);
  posted = shell.posted as Record<string, unknown>[];
});

afterEach(() => {
  cleanup();
  shell?.remove();
  shell = null;
  vi.useRealTimers();
});

describe("SPEC-CORE-202 I4: an overlay hides the native box", () => {
  it("SPEC-CORE-202 I4: the phone search panel hides the box before it takes the box's tap", async () => {
    await boxed();
    render(<GlobalSearch />);

    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    await act(async () => {});

    expect(boxes().at(-1)).toMatchObject({ hidden: true });
  });

  it("SPEC-CORE-202 I4: the Add to collection dialog hides the box before it takes the box's tap", async () => {
    await boxed();
    render(<CollectionPicker open drive="fixture" fileIds={[FILE]} onClose={vi.fn()} />);
    await act(async () => {});

    expect(boxes().at(-1)).toMatchObject({ hidden: true });
  });

  it("SPEC-CORE-202 I4: the phone's full-screen tree panel hides the box", async () => {
    await boxed();
    render(treePanel());

    fireEvent.click(screen.getByRole("button", { name: "Show tree" }));
    await act(async () => {});

    const aside = document.querySelector("aside");
    expect(aside, "the tree pane took the phone's screen").not.toBeNull();
    expect(aside!.className).toContain("w-[100vw]");
    expect(boxes().at(-1)).toMatchObject({ hidden: true });
  });

  it("SPEC-CORE-202 I4: the wide layout's inline tree pane leaves the box drawn", async () => {
    wideViewport();
    treeEnabledStore.set("fixture", true);
    await boxed();
    render(treePanel());
    await act(async () => {});

    const aside = document.querySelector("aside");
    expect(aside, "the tree pane is beside the page").not.toBeNull();
    expect(aside!.className).toContain("md:w-[280px]");
    expect(aside).not.toHaveAttribute("aria-modal");
    expect(boxes().at(-1)).toMatchObject({ hidden: false });
  });
});
