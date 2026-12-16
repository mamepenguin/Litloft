import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import {
  answer,
  createListingServer,
  deferred,
  flush,
  headerCount,
  makeFile,
  page,
} from "@/__tests__/helpers/listingHarness";

const server = vi.hoisted(() => ({ current: null as null | ReturnType<typeof createListingServer> }));
const watchHistory = vi.hoisted(() => ({
  resolve: [] as ReturnType<typeof makeFile>[],
  pending: null as null | Promise<ReturnType<typeof makeFile>[]>,
}));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getDriveFiles: (drive: string, params: Record<string, unknown>) =>
    server.current!.getDriveFiles(drive, params),
  getFolders: (drive: string, path?: string) => server.current!.getFolders(drive, path),
  getWatchHistory: vi.fn(() => {
    if (watchHistory.pending) {
      const pending = watchHistory.pending;
      watchHistory.pending = null;
      return pending;
    }
    return Promise.resolve(watchHistory.resolve);
  }),
}));

vi.mock("@/components/EmptyState", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/EmptyState")>()),
  EmptyState: ({ variant }: { variant?: string }) => (
    <div data-testid="empty-state" data-variant={variant ?? "custom"} />
  ),
}));

const scroller = vi.hoisted(() => ({ current: null as HTMLElement | null }));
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
  SmartFolderController: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
  SmartFolderMenuItems: () => null,
  SmartFolderOverwriteButton: () => null,
}));
vi.mock("@/components/AddonSlot", () => ({ AddonSlot: () => null }));
vi.mock("@/components/UploadZone", () => ({
  UploadZone: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/AddButton", () => ({ AddButton: () => <button>Add</button> }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/drive/main/search",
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

function makeScroller(): HTMLElement {
  const el = document.createElement("div");
  el.scrollTo = ((x: number | ScrollToOptions, y?: number) => {
    el.scrollTop = typeof x === "number" ? (y ?? 0) : (x.top ?? el.scrollTop);
  }) as typeof el.scrollTo;
  return el;
}

const chooseTrustFilter = async () => {
  fireEvent.click(screen.getByRole("button", { name: /^Filter/ }));
  fireEvent.click(screen.getByRole("menuitemradio", { name: "Verified only" }));
  await flush();
};

beforeEach(() => {
  server.current = createListingServer();
  scroller.current = makeScroller();
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
    },
  );
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  window.sessionStorage.clear();
  window.localStorage.clear();
  watchHistory.resolve = [];
  watchHistory.pending = null;
});

describe("SPEC-CORE-209 I10 out-of-scope listings keep their reset behaviour on a trust toggle", () => {
  it("SPEC-CORE-209 I10 the blank-q search page does not reset or scroll to the top", async () => {
    const view = render(
      <FolderBrowser driveName="main" searchPage searchQuery="" />,
    );
    await flush();
    await answer(server.current!.files[0].answer, page([makeFile("a"), makeFile("b")], 918));
    await answer(server.current!.folders[0].answer, []);
    expect(await screen.findByText("Title a")).toBeInTheDocument();
    expect(headerCount()).toBe("918 items");

    scroller.current!.scrollTop = 500;
    const before = server.current!.files.length;

    await chooseTrustFilter();

    expect(scroller.current!.scrollTop).toBe(500);
    expect(server.current!.files.length).toBe(before + 1);
    expect(headerCount()).toBe("918 items");
    await answer(server.current!.files.at(-1)!.answer, page([makeFile("a")], 911));
    expect(headerCount()).toBe("911 items");
    view.unmount();
  });

  it("SPEC-CORE-209 I10 the recent view does not scroll to the top and keeps its count while the answer is out", async () => {
    watchHistory.resolve = [makeFile("r1"), makeFile("r2")];
    const view = render(<FolderBrowser driveName="main" view="recent" />);
    expect(await screen.findByText("Title r1")).toBeInTheDocument();
    expect(headerCount()).toBe("2 items");

    const next = deferred<ReturnType<typeof makeFile>[]>();
    watchHistory.pending = next.promise;
    scroller.current!.scrollTop = 500;
    await chooseTrustFilter();

    expect(scroller.current!.scrollTop).toBe(500);
    expect(headerCount()).toBe("2 items");
    await answer(next, [makeFile("r1")]);
    await flush();
    expect(headerCount()).toBe("1 items");
    view.unmount();
  });
});
