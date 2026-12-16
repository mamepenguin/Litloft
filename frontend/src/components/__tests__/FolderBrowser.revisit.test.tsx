/**
 * SPEC-CORE-209: a listing opened again in the tab is drawn at once from
 * memory and then updated in place, and a refresh updates the rows without
 * blanking them or going back to the top.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { Profiler, useState, type ReactNode } from "react";

import { WebSocketContext } from "@/components/WebSocketProvider";
import type { WebSocketEvent } from "@/types";
import {
  answer,
  createListingServer,
  drawnFileTitles,
  emptyStateCount,
  fail,
  flush,
  frameRecorder,
  headerCount,
  isDrawn,
  makeFile,
  makeFolder,
  page,
  spinnerCount,
  structureEvent,
  type FilesCall,
} from "@/__tests__/helpers/listingHarness";

const server = vi.hoisted(() => ({ current: null as null | ReturnType<typeof createListingServer> }));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getDriveFiles: (drive: string, params: Record<string, unknown>) =>
    server.current!.getDriveFiles(drive, params),
  getFolders: (drive: string, path?: string) => server.current!.getFolders(drive, path),
  getWatchHistory: vi.fn().mockResolvedValue([]),
  getFileShared: (...args: unknown[]) => detailApi.getFileShared(...args),
  getFile: (...args: unknown[]) => detailApi.getFileShared(...args),
  recordFileView: vi.fn().mockResolvedValue(undefined),
  renameFile: (...args: unknown[]) => detailApi.renameFile(...args),
}));

const detailApi = vi.hoisted(() => ({ getFileShared: vi.fn(), renameFile: vi.fn() }));
vi.mock("@/components/SidebarProvider", () => ({ useSidebar: () => ({ requestRefresh: vi.fn() }) }));
vi.mock("@/components/ToastProvider", () => ({
  useToast: () => ({ error: vi.fn(), success: vi.fn(), info: vi.fn() }),
}));

vi.mock("@/components/EmptyState", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/EmptyState")>()),
  EmptyState: ({ variant }: { variant?: string }) => (
    <div data-testid="empty-state" data-variant={variant ?? "custom"} />
  ),
}));

const scroller = vi.hoisted(() => {
  const el = { current: null as HTMLElement | null };
  return el;
});
vi.mock("@/lib/scrollContainer", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/scrollContainer")>()),
  useScrollContainer: () => scroller,
}));

vi.mock("@/components/ProfileProvider", () => ({
  useProfile: () => ({ nickname: "alice", setNickname: vi.fn(), clearNickname: vi.fn() }),
}));
vi.mock("@/lib/recentlyPlayed", () => ({ getRecentFileIds: () => [], addRecentlyPlayed: vi.fn() }));
vi.mock("@/hooks/useIsInternalDragging", () => ({ useIsInternalDragging: () => false }));
vi.mock("@/components/Breadcrumb", () => ({ Breadcrumb: () => <nav aria-label="Breadcrumb">trail</nav> }));
vi.mock("@/components/TreeToggle", () => ({ TreeToggle: () => null }));
vi.mock("@/components/SelectionBar", () => ({
  SelectionBar: ({ selectedIds, onSelectAll }: { selectedIds: ReadonlySet<string>; onSelectAll: () => void }) => (
    <div>
      <output aria-label="selected">{[...selectedIds].sort().join(",")}</output>
      <button onClick={onSelectAll}>Select all</button>
    </div>
  ),
}));
vi.mock("@/components/SmartFolderSaveButton", () => ({
  SmartFolderController: ({ children }: { children?: ReactNode }) => <>{children}</>,
  SmartFolderMenuItems: () => null,
  SmartFolderOverwriteButton: () => null,
}));
vi.mock("@/components/AddonSlot", () => ({ AddonSlot: () => null }));
vi.mock("@/components/UploadZone", () => ({
  UploadZone: ({ children }: { children?: ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/AddButton", () => ({ AddButton: () => <button>Add</button> }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/drive/main/photos",
  useParams: () => ({ name: "main" }),
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));
vi.mock("@/components/ClipboardProvider", () => ({
  useClipboard: () => ({ clipboard: null, clear: vi.fn(), copy: vi.fn(), cut: vi.fn(), paste: vi.fn(), isCut: () => false }),
}));
vi.mock("@/components/TreeRefreshContext", () => ({ useTreeRefresh: () => vi.fn() }));
vi.mock("@/hooks/useShortcuts", () => ({ useShortcuts: vi.fn() }));
vi.mock("@/hooks/useSelectedFile", () => ({
  useSelectedFile: () => ({ fileId: null, selectFile: vi.fn(), clearFile: vi.fn() }),
}));
vi.mock("@/hooks/useTreeEnabled", () => ({ useTreeEnabled: () => ({ enabled: false }) }));
vi.mock("@/components/folder/usePinnedFolders", () => ({
  usePinnedFolders: () => ({
    pinnedPaths: new Set<string>(),
    homePaths: new Set<string>(),
    togglePin: vi.fn(),
    handleToggleHome: vi.fn(),
  }),
}));
vi.mock("@/components/folder/useDriveScan", () => ({
  useDriveScan: () => ({ scanning: false, handleScan: vi.fn() }),
}));
vi.mock("@/components/folder/useCreateFolder", () => ({
  useCreateFolder: () => ({
    creatingFolder: false,
    newFolderName: "",
    folderError: null,
    setCreatingFolder: vi.fn(),
    setNewFolderName: vi.fn(),
    setFolderError: vi.fn(),
    handleCreateFolder: vi.fn(),
  }),
}));
vi.mock("@/hooks/useCreateFile", () => ({
  useCreateFile: () => ({ createFile: vi.fn(), isCreating: false }),
}));

import { FolderBrowser } from "../FolderBrowser";
import { useFileDetailData } from "../FileDetail/hooks/useFileDetailData";

class SentinelObserver {
  static live = new Set<SentinelObserver>();
  constructor(private readonly cb: IntersectionObserverCallback) {}
  observe() {
    SentinelObserver.live.add(this);
  }
  unobserve() {}
  disconnect() {
    SentinelObserver.live.delete(this);
  }
  takeRecords() {
    return [];
  }
  fire() {
    this.cb([{ isIntersecting: true } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
  }
}

/** Scroll the infinite-scroll sentinel into view. */
const reachSentinel = () =>
  act(() => {
    for (const o of [...SentinelObserver.live]) o.fire();
  });

const pushEvent = vi.hoisted(() => ({ current: (_e: WebSocketEvent) => {} }));

function Socket({ children }: { children: ReactNode }) {
  const [lastEvent, setLastEvent] = useState<WebSocketEvent | null>(null);
  pushEvent.current = setLastEvent;
  return <WebSocketContext.Provider value={{ lastEvent, connected: true }}>{children}</WebSocketContext.Provider>;
}

/** A structure event in the listing's drive, as a scan or an upload sends it. */
const emitStructureEvent = async () => {
  await act(async () => {
    pushEvent.current(structureEvent("main"));
  });
  await flush();
};

const FOLDER_NAMES = ["Trips", "Work", "Archive", "Empty"];

const contentArea = () => ({
  files: drawnFileTitles(),
  folders: FOLDER_NAMES.filter(isDrawn),
  spinners: spinnerCount(),
  empty: emptyStateCount(),
});

const NOTHING = { files: [], folders: [], spinners: 0, empty: 0 };

/** Rows of either kind, which is what a listing drawn from memory shows. */
const drawnRows = () => [...contentArea().folders, ...contentArea().files];

function makeScroller(): HTMLElement {
  const el = document.createElement("div");
  el.scrollTo = ((x: number | ScrollToOptions, y?: number) => {
    el.scrollTop = typeof x === "number" ? (y ?? 0) : (x.top ?? el.scrollTop);
  }) as typeof el.scrollTo;
  return el;
}

function mount(folderPath: string, props: Partial<Parameters<typeof FolderBrowser>[0]> = {}) {
  const recorder = frameRecorder(contentArea);
  const view = render(
    <Socket>
      <Profiler id="listing" onRender={recorder.onRender}>
        <FolderBrowser driveName="main" folderPath={folderPath} {...props} />
      </Profiler>
    </Socket>,
  );
  return { ...view, frames: recorder.frames };
}

const lastFiles = (): FilesCall => server.current!.files.at(-1)!;
const lastFolders = () => server.current!.folders.at(-1)!;
const filesSent = () => server.current!.files.length;

/** Open `folderPath`, let it answer, scroll it, and leave it. */
async function visit(
  folderPath: string,
  files = [makeFile(`${folderPath}-1`), makeFile(`${folderPath}-2`)],
  folders = [makeFolder("Trips", folderPath)],
  scrollTop = 0,
  driveName = "main",
) {
  const view = mount(folderPath, { driveName });
  await flush();
  await answer(lastFiles().answer, page(files));
  await answer(lastFolders().answer, folders);
  if (scrollTop) {
    act(() => {
      scroller.current!.scrollTop = scrollTop;
      scroller.current!.dispatchEvent(new Event("scroll"));
    });
  }
  await flush();
  view.unmount();
}

beforeEach(() => {
  server.current = createListingServer();
  scroller.current = makeScroller();
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  window.sessionStorage.clear();
  window.localStorage.clear();
  SentinelObserver.live.clear();
  vi.stubGlobal("IntersectionObserver", SentinelObserver);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("SPEC-CORE-209 I6 a listing opened again is drawn from memory on the first frame", () => {
  it("SPEC-CORE-209 I6 draws the rows, folders, count and scroll position before any answer, then revalidates in place", async () => {
    await visit("alpha", undefined, [makeFolder("Trips", "alpha")], 640);
    await visit("beta");
    scroller.current!.scrollTop = 0;
    const sentBefore = filesSent();

    const { frames } = mount("alpha");

    expect(contentArea()).toEqual({ files: ["Title alpha-1", "Title alpha-2"], folders: ["Trips"], spinners: 0, empty: 0 });
    expect(headerCount()).toMatch(/2 items/);
    expect(scroller.current!.scrollTop).toBe(640);

    await flush();
    expect(filesSent()).toBe(sentBefore + 1);
    expect(lastFiles().params).toEqual(expect.objectContaining({ page: 1, limit: 30 }));
    expect(contentArea().files).toEqual(["Title alpha-1", "Title alpha-2"]);

    await answer(lastFiles().answer, page([makeFile("alpha-1"), makeFile("alpha-3")]));
    await answer(lastFolders().answer, [makeFolder("Work", "alpha")]);

    expect(contentArea()).toEqual({ files: ["Title alpha-1", "Title alpha-3"], folders: ["Work"], spinners: 0, empty: 0 });
    expect(scroller.current!.scrollTop).toBe(640);
    expect(frames.length).toBeGreaterThan(0);
    for (const frame of frames) {
      expect(frame.files.length).toBeGreaterThan(0);
      expect(frame.spinners).toBe(0);
    }
  });

  it("SPEC-CORE-209 I7 saves a listing with folders and no files", async () => {
    await visit("alpha", [], [makeFolder("Trips", "alpha"), makeFolder("Work", "alpha")]);
    await visit("beta");

    mount("alpha");

    expect(contentArea()).toEqual({ files: [], folders: ["Trips", "Work"], spinners: 0, empty: 0 });
  });

  it("SPEC-CORE-209 I7 holds the 8 most recently saved keys and drops the least recently saved", async () => {
    const keys = ["k1", "k2", "k3", "k4", "k5", "k6", "k7", "k8", "k9"];
    for (const key of keys) await visit(key);

    for (const key of keys.slice(1)) {
      const view = mount(key);
      expect(contentArea().files).toEqual([`Title ${key}-1`, `Title ${key}-2`]);
      view.unmount();
    }

    mount("k1");
    expect(drawnRows()).toEqual([]);
  });

  it("SPEC-CORE-209 I7 saving a key again makes it the most recent", async () => {
    const keys = ["k1", "k2", "k3", "k4", "k5", "k6", "k7", "k8"];
    for (const key of keys) await visit(key);
    await visit("k1");
    await visit("k9");

    const kept = mount("k1");
    expect(contentArea().files).toEqual(["Title k1-1", "Title k1-2"]);
    kept.unmount();

    mount("k2");
    expect(drawnRows()).toEqual([]);
  });

  it("SPEC-CORE-209 I6 draws an entry saved exactly 2 hours ago and never one saved longer ago", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const t0 = new Date("2026-12-16T09:00:00Z").getTime();
    vi.setSystemTime(t0);
    await visit("alpha");
    await visit("gamma");
    await visit("beta");

    vi.setSystemTime(t0 + 2 * 60 * 60 * 1000);
    const fresh = mount("alpha");
    expect(contentArea().files).toEqual(["Title alpha-1", "Title alpha-2"]);
    fresh.unmount();

    vi.setSystemTime(t0 + 2 * 60 * 60 * 1000 + 1);
    mount("gamma");
    expect(drawnRows()).toEqual([]);
  });

  it("SPEC-CORE-209 I7 a refresh that answers with neither files nor folders removes the entry", async () => {
    await visit("alpha");
    await visit("beta");

    const again = mount("alpha");
    expect(contentArea().files).toEqual(["Title alpha-1", "Title alpha-2"]);
    await flush();
    await answer(lastFiles().answer, page([]));
    await answer(lastFolders().answer, []);
    expect(contentArea()).toEqual({ files: [], folders: [], spinners: 0, empty: 1 });
    again.unmount();
    await visit("beta");

    mount("alpha");
    expect(drawnRows()).toEqual([]);
  });

  it("SPEC-CORE-209 I7 a refresh that answers with rows keeps the entry and saves what it answered", async () => {
    const view = mount("alpha");
    await flush();
    await answer(lastFiles().answer, page([makeFile("alpha-1"), makeFile("alpha-2")]));
    await answer(lastFolders().answer, [makeFolder("Trips", "alpha")]);
    await emitStructureEvent();
    await answer(lastFiles().answer, page([makeFile("alpha-1"), makeFile("alpha-3")]));
    await answer(lastFolders().answer, [makeFolder("Trips", "alpha")]);
    view.unmount();
    await visit("beta");

    mount("alpha");
    expect(contentArea().files).toEqual(["Title alpha-1", "Title alpha-3"]);
  });

  it("SPEC-CORE-209 I10 a trust-filtered answer is never saved over the listing's entry", async () => {
    await visit("alpha");
    const view = mount("alpha");
    await flush();
    await answer(lastFiles().answer, page([makeFile("alpha-1"), makeFile("alpha-2")]));
    await answer(lastFolders().answer, [makeFolder("Trips", "alpha")]);

    fireEvent.click(screen.getByRole("button", { name: /^Filter/ }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Verified only" }));
    await flush();
    await answer(lastFiles().answer, page([makeFile("alpha-1")]));
    await answer(lastFolders().answer, [makeFolder("Trips", "alpha")]);
    expect(contentArea().files).toEqual(["Title alpha-1"]);
    view.unmount();
    await visit("beta");

    mount("alpha");
    expect(contentArea().files).toEqual(["Title alpha-1", "Title alpha-2"]);
  });
});

describe("SPEC-CORE-209 I8 a refresh updates the listing in place", () => {
  async function loaded(files = [makeFile("a1"), makeFile("a2")], total = files.length) {
    const view = mount("alpha");
    await flush();
    await answer(lastFiles().answer, page(files, total));
    await answer(lastFolders().answer, [makeFolder("Trips", "alpha")]);
    act(() => {
      scroller.current!.scrollTop = 600;
      scroller.current!.dispatchEvent(new Event("scroll"));
    });
    return view;
  }

  it("SPEC-CORE-209 I8 keeps everything on screen until both answers are in, then replaces folders and files in one frame", async () => {
    const view = await loaded();
    const recorder = frameRecorder(contentArea);
    view.rerender(
      <Socket>
        <Profiler id="listing" onRender={recorder.onRender}>
          <FolderBrowser driveName="main" folderPath="alpha" />
        </Profiler>
      </Socket>,
    );
    const filesBefore = filesSent();
    const foldersBefore = server.current!.folders.length;

    await emitStructureEvent();

    expect(filesSent()).toBe(filesBefore + 1);
    expect(server.current!.folders.length).toBe(foldersBefore + 1);
    expect(lastFiles().params).toEqual(expect.objectContaining({ page: 1, limit: 30 }));
    expect(contentArea()).toEqual({ files: ["Title a1", "Title a2"], folders: ["Trips"], spinners: 0, empty: 0 });
    expect(headerCount()).toMatch(/2 items/);
    expect(scroller.current!.scrollTop).toBe(600);

    await answer(lastFiles().answer, page([makeFile("a1"), makeFile("a3"), makeFile("a4")]));
    expect(contentArea()).toEqual({ files: ["Title a1", "Title a2"], folders: ["Trips"], spinners: 0, empty: 0 });

    await answer(lastFolders().answer, [makeFolder("Work", "alpha")]);
    expect(contentArea()).toEqual({ files: ["Title a1", "Title a3", "Title a4"], folders: ["Work"], spinners: 0, empty: 0 });
    expect(headerCount()).toMatch(/3 items/);
    expect(scroller.current!.scrollTop).toBe(600);

    expect(recorder.frames.some((f) => f.files.includes("Title a3"))).toBe(true);
    for (const frame of recorder.frames) {
      const old = frame.files.includes("Title a2") && frame.folders.includes("Trips");
      const fresh = frame.files.includes("Title a3") && frame.folders.includes("Work");
      expect(old || fresh).toBe(true);
      expect(frame.spinners).toBe(0);
    }
  });

  it("SPEC-CORE-209 I8 reloads the loaded depth in one request and keeps it", async () => {
    const first = Array.from({ length: 30 }, (_, i) => makeFile(`p1-${i}`));
    const second = Array.from({ length: 30 }, (_, i) => makeFile(`p2-${i}`));
    await loaded(first, 90);

    reachSentinel();
    await flush();
    expect(lastFiles().params).toEqual(expect.objectContaining({ page: 2 }));
    await answer(lastFiles().answer, { data: second, meta: { total: 90, page: 2, limit: 30 } });
    expect(drawnFileTitles()).toHaveLength(60);

    await emitStructureEvent();

    expect(lastFiles().params).toEqual(expect.objectContaining({ page: 1, limit: 60 }));
    await answer(lastFiles().answer, { data: [...first, ...second], meta: { total: 90, page: 1, limit: 60 } });
    await answer(lastFolders().answer, [makeFolder("Trips", "alpha")]);
    expect(drawnFileTitles()).toHaveLength(60);
    expect(scroller.current!.scrollTop).toBe(600);
  });

  it.each([
    ["the files", "files"],
    ["the folder list", "folders"],
  ] as const)("SPEC-CORE-209 I8 changes nothing on screen when %s fails, and tries again on the next event", async (_label, failing) => {
    await loaded();
    await emitStructureEvent();
    const sent = filesSent();

    if (failing === "files") {
      await fail(lastFiles().answer);
      await answer(lastFolders().answer, [makeFolder("Work", "alpha")]);
    } else {
      await answer(lastFiles().answer, page([makeFile("a9")]));
      await fail(lastFolders().answer);
    }
    await flush();

    expect(contentArea()).toEqual({ files: ["Title a1", "Title a2"], folders: ["Trips"], spinners: 0, empty: 0 });
    expect(scroller.current!.scrollTop).toBe(600);
    expect(filesSent()).toBe(sent);

    await emitStructureEvent();
    expect(filesSent()).toBe(sent + 1);
  });

  it("SPEC-CORE-209 I8 keeps selected only the ids still listed", async () => {
    await loaded([makeFile("a1"), makeFile("a2"), makeFile("a3")]);
    fireEvent.click(screen.getByLabelText("More actions"));
    fireEvent.click(screen.getByText("Selection mode"));
    fireEvent.click(screen.getByRole("button", { name: "Select all" }));
    expect(screen.getByLabelText("selected")).toHaveTextContent("a1,a2,a3");

    await emitStructureEvent();
    await answer(lastFiles().answer, page([makeFile("a1"), makeFile("a3")]));
    await answer(lastFolders().answer, [makeFolder("Trips", "alpha")]);

    expect(contentArea().files).toEqual(["Title a1", "Title a3"]);
    expect(screen.getByLabelText("selected")).toHaveTextContent(/^a1,a3$/);
  });
});

describe("SPEC-CORE-209 I9 reload rules", () => {
  async function loaded(total = 2) {
    const files = total > 30 ? Array.from({ length: 30 }, (_, i) => makeFile(`p1-${i}`)) : [makeFile("a1"), makeFile("a2")];
    const view = mount("alpha");
    await flush();
    await answer(lastFiles().answer, page(files, total));
    await answer(lastFolders().answer, [makeFolder("Trips", "alpha")]);
    return view;
  }

  it("SPEC-CORE-209 I9 a burst of events during a reload ends in exactly one more reload", async () => {
    await loaded();
    await emitStructureEvent();
    const afterFirst = filesSent();

    await emitStructureEvent();
    await emitStructureEvent();
    await emitStructureEvent();
    expect(filesSent()).toBe(afterFirst);

    await answer(lastFiles().answer, page([makeFile("a1"), makeFile("a2")]));
    await answer(lastFolders().answer, [makeFolder("Trips", "alpha")]);
    await flush();
    expect(filesSent()).toBe(afterFirst + 1);

    await answer(lastFiles().answer, page([makeFile("a1"), makeFile("a2"), makeFile("a5")]));
    await answer(lastFolders().answer, [makeFolder("Trips", "alpha")]);
    await flush();
    expect(filesSent()).toBe(afterFirst + 1);
    expect(contentArea().files).toEqual(["Title a1", "Title a2", "Title a5"]);
  });

  it("SPEC-CORE-209 I9 no page append starts during a reload, and the sentinel resumes after it", async () => {
    await loaded(90);
    await emitStructureEvent();
    const sent = filesSent();
    expect(drawnFileTitles()).toHaveLength(30);

    reachSentinel();
    await flush();
    expect(filesSent()).toBe(sent);

    await answer(lastFiles().answer, page(Array.from({ length: 30 }, (_, i) => makeFile(`p1-${i}`)), 90));
    await answer(lastFolders().answer, [makeFolder("Trips", "alpha")]);
    reachSentinel();
    await flush();
    expect(filesSent()).toBe(sent + 1);
    expect(lastFiles().params).toEqual(expect.objectContaining({ page: 2 }));
  });

  it("SPEC-CORE-209 I9 an append in flight when a reload starts is not applied", async () => {
    await loaded(90);
    reachSentinel();
    await flush();
    const append = lastFiles();
    expect(append.params).toEqual(expect.objectContaining({ page: 2 }));

    await emitStructureEvent();
    const reload = lastFiles();
    expect(reload).not.toBe(append);
    expect(drawnFileTitles()).toHaveLength(30);

    await answer(append.answer, { data: [makeFile("late-append")], meta: { total: 90, page: 2, limit: 30 } });
    await answer(reload.answer, page([makeFile("r1"), makeFile("r2")], 2));
    await answer(lastFolders().answer, [makeFolder("Trips", "alpha")]);

    expect(contentArea().files).toEqual(["Title r1", "Title r2"]);
  });

  it("SPEC-CORE-209 I9 a sort change drops the reload in flight and anything it marked stale", async () => {
    await loaded();
    await emitStructureEvent();
    const reload = lastFiles();
    await emitStructureEvent();

    fireEvent.click(screen.getByRole("button", { name: /^Sort/ }));
    fireEvent.click(screen.getAllByRole("menuitemradio", { name: /size/i })[0]);
    await flush();
    const sorted = lastFiles();
    expect(sorted).not.toBe(reload);
    expect(contentArea()).toEqual(NOTHING);

    await answer(reload.answer, page([makeFile("stale-1")]));
    for (const f of server.current!.folders) await answer(f.answer, [makeFolder("Trips", "alpha")]);
    expect(contentArea()).toEqual(NOTHING);

    await answer(sorted.answer, page([makeFile("a2"), makeFile("a1")]));
    await flush();
    expect(contentArea().files).toEqual(["Title a2", "Title a1"]);
    expect(lastFiles()).toBe(sorted);
  });
});

describe("SPEC-CORE-209 I7 and I10 what a change of arrangement leaves in memory", () => {
  it("SPEC-CORE-209 I10 leaving during the wait after a type filter change keeps the previous entry as it was", async () => {
    await visit("alpha");
    await visit("beta");

    const again = mount("alpha");
    expect(contentArea().files).toEqual(["Title alpha-1", "Title alpha-2"]);
    fireEvent.click(screen.getByRole("button", { name: /^Filter/ }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Video" }));
    await flush();
    again.unmount();

    mount("alpha");
    expect(contentArea().files).toEqual(["Title alpha-1", "Title alpha-2"]);
    expect(screen.queryByRole("button", { name: "Filter: Video" })).toBeNull();
  });
});

describe("SPEC-CORE-209 I7 a rename in file detail", () => {
  it("SPEC-CORE-209 I7 removes every memory entry of the file's drive and no other", async () => {
    await visit("x", undefined, undefined, 0, "other");
    await visit("alpha");
    await visit("beta");

    const renamed = makeFile("alpha-1", { drive: "main", folder_path: "alpha" });
    detailApi.getFileShared.mockResolvedValue(renamed);
    detailApi.renameFile.mockResolvedValue({ ...renamed, filename: "renamed.mp4", title: "renamed" });
    const detail = renderHook(() => useFileDetailData("alpha-1"));
    await act(async () => {
      for (let i = 0; i < 5; i++) await Promise.resolve();
    });
    await act(async () => {
      await detail.result.current.rename("renamed.mp4");
    });
    expect(detailApi.renameFile).toHaveBeenCalled();
    detail.unmount();

    const otherDrive = mount("x", { driveName: "other" });
    expect(contentArea().files).toEqual(["Title x-1", "Title x-2"]);
    otherDrive.unmount();

    const alpha = mount("alpha");
    expect(drawnRows()).toEqual([]);
    alpha.unmount();

    mount("beta");
    expect(drawnRows()).toEqual([]);
  });
});

describe("SPEC-CORE-209 step 7 where a refresh still resets", () => {
  it("SPEC-CORE-209 I4 a refresh of a random-sorted listing empties the area and goes to the top", async () => {
    mount("alpha");
    await flush();
    await answer(lastFiles().answer, page([makeFile("a1"), makeFile("a2")]));
    await answer(lastFolders().answer, [makeFolder("Trips", "alpha")]);
    fireEvent.click(screen.getByRole("button", { name: /^Sort/ }));
    fireEvent.click(screen.getAllByRole("menuitemradio", { name: /random/i })[0]);
    await flush();
    await answer(lastFiles().answer, page([makeFile("a2"), makeFile("a1")]));
    for (const f of server.current!.folders) await answer(f.answer, [makeFolder("Trips", "alpha")]);
    expect(contentArea().files.length).toBe(2);
    scroller.current!.scrollTop = 500;
    const sent = filesSent();

    await emitStructureEvent();

    expect(filesSent()).toBe(sent + 1);
    expect(lastFiles().params).toEqual(expect.objectContaining({ page: 1, limit: 30 }));
    expect(contentArea()).toEqual(NOTHING);
    expect(scroller.current!.scrollTop).toBe(0);
  });

  it("SPEC-CORE-209 I4 a reshuffle empties the area, goes to the top and draws the new order", async () => {
    mount("alpha");
    await flush();
    await answer(lastFiles().answer, page([makeFile("a1"), makeFile("a2")]));
    await answer(lastFolders().answer, [makeFolder("Trips", "alpha")]);
    fireEvent.click(screen.getByRole("button", { name: /^Sort/ }));
    fireEvent.click(screen.getAllByRole("menuitemradio", { name: /random/i })[0]);
    await flush();
    await answer(lastFiles().answer, page([makeFile("a2"), makeFile("a1")]));
    for (const f of server.current!.folders) await answer(f.answer, [makeFolder("Trips", "alpha")]);
    scroller.current!.scrollTop = 500;
    const sent = filesSent();

    fireEvent.click(screen.getByRole("button", { name: /^Sort/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Reshuffle" }));
    await flush();

    expect(filesSent()).toBeGreaterThan(sent);
    expect(contentArea()).toEqual(NOTHING);
    expect(scroller.current!.scrollTop).toBe(0);

    await answer(lastFiles().answer, page([makeFile("a1"), makeFile("a2")]));
    for (const f of server.current!.folders) await answer(f.answer, [makeFolder("Trips", "alpha")]);
    expect(contentArea().files).toEqual(["Title a1", "Title a2"]);
  });

  it("SPEC-CORE-209 I6 a listing saved more than 16 pages deep is drawn but not revalidated, and its next refresh resets", async () => {
    await visit("probe");
    const probe = JSON.parse(window.sessionStorage.getItem("hv_list_snapshot") ?? "null");
    expect(probe?.filters).toBeTruthy();

    const items = Array.from({ length: 510 }, (_, i) => makeFile(`deep-${i}`));
    const { saveListSnapshot, buildListSnapshotKey } = await import("@/lib/listSnapshot");
    saveListSnapshot({
      key: buildListSnapshotKey({ driveName: "main", folderPath: "deep" }),
      scrollY: 12000,
      pagesLoaded: 17,
      items,
      total: 900,
      folders: [],
      filters: probe.filters,
    });
    const sent = filesSent();

    mount("deep");
    expect(drawnFileTitles()).toHaveLength(510);
    await flush();
    expect(filesSent()).toBe(sent);

    await emitStructureEvent();
    expect(filesSent()).toBe(sent + 1);
    expect(lastFiles().params).toEqual(expect.objectContaining({ page: 1, limit: 30 }));
    expect(contentArea()).toEqual(NOTHING);
    expect(scroller.current!.scrollTop).toBe(0);
  });
});
