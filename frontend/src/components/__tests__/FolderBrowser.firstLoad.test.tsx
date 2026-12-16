/**
 * SPEC-CORE-208: a folder, view or tag listing draws nothing in its content
 * area until it can draw its folders and first page together, with the
 * toolbar complete from the start.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Profiler, type ReactNode } from "react";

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
} from "@/__tests__/helpers/listingHarness";

const server = vi.hoisted(() => ({ current: null as null | ReturnType<typeof createListingServer> }));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getDriveFiles: (drive: string, params: Record<string, unknown>) =>
    server.current!.getDriveFiles(drive, params),
  getFolders: (drive: string, path?: string) => server.current!.getFolders(drive, path),
  getWatchHistory: vi.fn().mockResolvedValue([]),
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
vi.mock("@/lib/recentlyPlayed", () => ({ getRecentFileIds: () => [] }));
vi.mock("@/hooks/useIsInternalDragging", () => ({ useIsInternalDragging: () => false }));
vi.mock("@/components/Breadcrumb", () => ({ Breadcrumb: () => <nav aria-label="Breadcrumb">trail</nav> }));
vi.mock("@/components/TreeToggle", () => ({ TreeToggle: () => null }));
vi.mock("@/components/SelectionBar", () => ({ SelectionBar: () => null }));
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

const FOLDER = "photos";

/** Everything the content area could draw, read off the DOM at once. */
const contentArea = () => ({
  files: drawnFileTitles(),
  folders: ["Trips", "Work"].filter(isDrawn),
  spinners: spinnerCount(),
  empty: emptyStateCount(),
});

const NOTHING = { files: [], folders: [], spinners: 0, empty: 0 };

const toolbarControls = () => ({
  view: screen.queryAllByRole("button", { name: /^View/ }).length > 0,
  sort: screen.queryAllByRole("button", { name: /^Sort/ }).length > 0,
  filter: screen.queryAllByRole("button", { name: /^Filter/ }).length > 0,
});

function mount(props: Partial<Parameters<typeof FolderBrowser>[0]> = {}) {
  const recorder = frameRecorder(contentArea);
  const view = render(
    <Profiler id="listing" onRender={recorder.onRender}>
      <FolderBrowser driveName="main" folderPath={FOLDER} {...props} />
    </Profiler>,
  );
  return { ...view, frames: recorder.frames };
}

function makeScroller(): HTMLElement {
  const el = document.createElement("div");
  el.scrollTo = ((x: number | ScrollToOptions, y?: number) => {
    el.scrollTop = typeof x === "number" ? (y ?? 0) : (x.top ?? el.scrollTop);
  }) as typeof el.scrollTo;
  return el;
}

beforeEach(() => {
  server.current = createListingServer();
  scroller.current = makeScroller();
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  window.sessionStorage.clear();
  window.localStorage.clear();
});

describe("SPEC-CORE-208 I4 the content area while the first page loads", () => {
  it("SPEC-CORE-208 I4 draws nothing until both answers are in, then folders and files in one frame", async () => {
    const { frames } = mount();
    await flush();

    expect(contentArea()).toEqual(NOTHING);
    expect(headerCount()).toBeNull();

    await answer(server.current!.files[0].answer, page([makeFile("a"), makeFile("b")]));
    expect(contentArea()).toEqual(NOTHING);
    expect(headerCount()).toBeNull();

    await answer(server.current!.folders[0].answer, [makeFolder("Trips", FOLDER), makeFolder("Work", FOLDER)]);
    expect(contentArea()).toEqual({ files: ["Title a", "Title b"], folders: ["Trips", "Work"], spinners: 0, empty: 0 });
    expect(headerCount()).toMatch(/2 items/);

    // No commit ever drew only part of the answer, or anything at all before it.
    expect(frames.some((f) => f.files.length > 0)).toBe(true);
    for (const frame of frames) {
      const drawn = frame.files.length + frame.folders.length;
      expect(frame.spinners).toBe(0);
      expect(frame.empty).toBe(0);
      if (drawn > 0) {
        expect(frame.files).toEqual(["Title a", "Title b"]);
        expect(frame.folders).toEqual(["Trips", "Work"]);
      }
    }
  });

  it("SPEC-CORE-208 I4 waits for the files when the folder list answers first", async () => {
    mount();
    await flush();

    await answer(server.current!.folders[0].answer, [makeFolder("Trips", FOLDER)]);
    expect(contentArea()).toEqual(NOTHING);

    await answer(server.current!.files[0].answer, page([makeFile("a")]));
    expect(contentArea()).toEqual({ files: ["Title a"], folders: ["Trips"], spinners: 0, empty: 0 });
  });

  it("SPEC-CORE-208 I4 draws the folders alone, and only then, when the first page fails", async () => {
    mount();
    await flush();

    await fail(server.current!.files[0].answer);
    expect(contentArea()).toEqual(NOTHING);

    await answer(server.current!.folders[0].answer, [makeFolder("Trips", FOLDER)]);
    expect(contentArea()).toEqual({ files: [], folders: ["Trips"], spinners: 0, empty: 0 });
  });

  it("SPEC-CORE-208 I4 draws the empty state, and only then, when the first page fails in a folder with no subfolders", async () => {
    mount();
    await flush();

    await fail(server.current!.files[0].answer);
    expect(contentArea()).toEqual(NOTHING);

    await answer(server.current!.folders[0].answer, []);
    expect(contentArea()).toEqual({ files: [], folders: [], spinners: 0, empty: 1 });
  });

  it("SPEC-CORE-208 I4 takes the folders as none when the folder list fails, and draws the files", async () => {
    mount();
    await flush();

    await answer(server.current!.files[0].answer, page([makeFile("a")]));
    expect(contentArea()).toEqual(NOTHING);

    await fail(server.current!.folders[0].answer);
    expect(contentArea()).toEqual({ files: ["Title a"], folders: [], spinners: 0, empty: 0 });
  });

  it("SPEC-CORE-208 I4 draws the empty state only once an empty folder has answered", async () => {
    mount();
    await flush();
    expect(contentArea()).toEqual(NOTHING);

    await answer(server.current!.files[0].answer, page([]));
    expect(contentArea()).toEqual(NOTHING);

    await answer(server.current!.folders[0].answer, []);
    expect(contentArea()).toEqual({ files: [], folders: [], spinners: 0, empty: 1 });
  });

  it("SPEC-CORE-208 I4 a view with no folder list draws its first page as soon as it answers, with no spinner before", async () => {
    mount({ folderPath: undefined, view: "favorites" });
    await flush();
    expect(contentArea()).toEqual(NOTHING);

    await answer(server.current!.files[0].answer, page([makeFile("a")]));
    expect(contentArea().files).toEqual(["Title a"]);
  });
});

describe("SPEC-CORE-208 I5 the toolbar while the first page loads", () => {
  it("SPEC-CORE-208 I5 shows View, Sort and Filter while waiting, and hides them once the folder answers empty", async () => {
    mount();
    await flush();

    expect(toolbarControls()).toEqual({ view: true, sort: true, filter: true });

    await answer(server.current!.files[0].answer, page([]));
    await answer(server.current!.folders[0].answer, []);

    expect(toolbarControls()).toEqual({ view: false, sort: false, filter: false });
  });

  it("SPEC-CORE-208 I5 keeps View, Sort and Filter when the folder answers with rows", async () => {
    mount();
    await flush();
    expect(toolbarControls()).toEqual({ view: true, sort: true, filter: true });

    await answer(server.current!.files[0].answer, page([makeFile("a")]));
    await answer(server.current!.folders[0].answer, []);
    expect(toolbarControls()).toEqual({ view: true, sort: true, filter: true });
  });

  it("SPEC-CORE-208 I5 Play is not offered while waiting and arrives with playable rows", async () => {
    mount();
    await flush();
    expect(toolbarControls().sort).toBe(true);
    expect(screen.queryByRole("button", { name: "Play" })).toBeNull();

    await answer(server.current!.files[0].answer, page([makeFile("a")]));
    await answer(server.current!.folders[0].answer, []);
    expect(screen.getByRole("button", { name: "Play" })).toBeInTheDocument();
  });
});

describe("SPEC-CORE-208 step 6 a change of arrangement", () => {
  async function loaded() {
    const view = mount();
    await flush();
    await answer(server.current!.files[0].answer, page([makeFile("a"), makeFile("b")], 2));
    await answer(server.current!.folders[0].answer, [makeFolder("Trips", FOLDER)]);
    expect(contentArea().files).toEqual(["Title a", "Title b"]);
    scroller.current!.scrollTop = 900;
    return view;
  }

  const pickSort = async (label: RegExp) => {
    fireEvent.click(screen.getByRole("button", { name: /^Sort/ }));
    fireEvent.click(screen.getAllByRole("menuitemradio", { name: label })[0]);
    await flush();
  };

  it("SPEC-CORE-208 I4 a sort change empties the area at once, scrolls to the top, then draws the new order", async () => {
    await loaded();
    const before = server.current!.files.length;

    await pickSort(/size/i);

    expect(server.current!.files.length).toBeGreaterThan(before);
    expect(contentArea()).toEqual(NOTHING);
    expect(scroller.current!.scrollTop).toBe(0);

    await answer(server.current!.files.at(-1)!.answer, page([makeFile("b"), makeFile("a")], 2));
    if (server.current!.folders.length > 1) {
      await answer(server.current!.folders.at(-1)!.answer, [makeFolder("Trips", FOLDER)]);
    }
    expect(contentArea().files).toEqual(["Title b", "Title a"]);
  });

  it("SPEC-CORE-208 I4 a type filter change empties the area at once and scrolls to the top", async () => {
    await loaded();

    fireEvent.click(screen.getByRole("button", { name: /^Filter/ }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Video" }));
    await flush();

    expect(contentArea()).toEqual(NOTHING);
    expect(scroller.current!.scrollTop).toBe(0);
  });

  it("SPEC-CORE-208 I4 a trust filter change empties the area, scrolls to the top and hides the count", async () => {
    await loaded();
    expect(headerCount()).toMatch(/2 items/);

    fireEvent.click(screen.getByRole("button", { name: /^Filter/ }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Verified only" }));
    await flush();

    expect(contentArea()).toEqual(NOTHING);
    expect(scroller.current!.scrollTop).toBe(0);
    expect(headerCount()).toBeNull();
  });
});
