/**
 * SPEC-CORE-209 I10: the search page keeps its own loading and never reads,
 * writes or removes the listing memory or the sessionStorage slot.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render } from "@testing-library/react";
import { useState, type ReactNode } from "react";

import { WebSocketContext } from "@/components/WebSocketProvider";
import type { WebSocketEvent } from "@/types";
import {
  answer,
  createListingServer,
  drawnFileTitles,
  flush,
  makeFile,
  makeFolder,
  page,
  structureEvent,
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
const search = vi.hoisted(() => ({ params: new URLSearchParams() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/drive/main/search",
  useParams: () => ({ name: "main" }),
  useSearchParams: () => search.params,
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

vi.mock("@/lib/semanticSearch", () => ({
  fetchSemanticHits: vi.fn().mockResolvedValue({ ok: true, results: [] }),
  isSemanticSearchAvailable: vi.fn().mockResolvedValue(false),
}));

import { FolderBrowser } from "../FolderBrowser";
import SearchPage from "@/app/drive/[name]/search/page";

const SLOT = "hv_list_snapshot";

const pushEvent = vi.hoisted(() => ({ current: (_e: WebSocketEvent) => {} }));

function Socket({ children }: { children: ReactNode }) {
  const [lastEvent, setLastEvent] = useState<WebSocketEvent | null>(null);
  pushEvent.current = setLastEvent;
  return <WebSocketContext.Provider value={{ lastEvent, connected: true }}>{children}</WebSocketContext.Provider>;
}

/** Open the drive root, let it answer, and leave it, so the slot and memory hold it. */
async function visitDriveRoot() {
  const view = render(
    <Socket>
      <FolderBrowser driveName="main" folderPath="" />
    </Socket>,
  );
  await flush();
  await answer(server.current!.files.at(-1)!.answer, page([makeFile("root-1"), makeFile("root-2")]));
  await answer(server.current!.folders.at(-1)!.answer, [makeFolder("Trips")]);
  await flush();
  view.unmount();
}

beforeEach(() => {
  server.current = createListingServer();
  scroller.current = document.createElement("div");
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  window.sessionStorage.clear();
  window.localStorage.clear();
  search.params = new URLSearchParams();
});

describe("SPEC-CORE-209 I10 the search page and the listing memory", () => {
  it("SPEC-CORE-209 I10 a blank query loads page 1 instead of drawing the drive root's saved rows", async () => {
    await visitDriveRoot();
    const slotBefore = window.sessionStorage.getItem(SLOT);
    expect(slotBefore).not.toBeNull();
    const sent = server.current!.files.length;

    search.params = new URLSearchParams("q=");
    const view = render(
      <Socket>
        <SearchPage />
      </Socket>,
    );

    expect(drawnFileTitles()).toEqual([]);
    await flush();
    expect(server.current!.files.length).toBeGreaterThan(sent);

    await answer(server.current!.files.at(-1)!.answer, page([makeFile("hit-1")]));
    await flush();
    expect(drawnFileTitles()).toEqual(["Title hit-1"]);
    view.unmount();

    expect(window.sessionStorage.getItem(SLOT)).toBe(slotBefore);
  });

  it("SPEC-CORE-209 I10 a query page leaves the slot alone through a structure event", async () => {
    await visitDriveRoot();
    const slotBefore = window.sessionStorage.getItem(SLOT);
    expect(slotBefore).not.toBeNull();

    search.params = new URLSearchParams("q=beach");
    const view = render(
      <Socket>
        <SearchPage />
      </Socket>,
    );
    await flush();
    await answer(server.current!.files.at(-1)!.answer, page([makeFile("hit-1")]));
    await flush();

    await act(async () => {
      pushEvent.current(structureEvent("main"));
    });
    await flush();
    expect(window.sessionStorage.getItem(SLOT)).toBe(slotBefore);

    view.unmount();
    expect(window.sessionStorage.getItem(SLOT)).toBe(slotBefore);
  });

  it("SPEC-CORE-209 I10 the drive root is still drawn from memory after a search page was opened and left", async () => {
    await visitDriveRoot();
    search.params = new URLSearchParams("q=");
    const searchView = render(
      <Socket>
        <SearchPage />
      </Socket>,
    );
    await flush();
    await answer(server.current!.files.at(-1)!.answer, page([makeFile("hit-1")]));
    await flush();
    searchView.unmount();

    render(
      <Socket>
        <FolderBrowser driveName="main" folderPath="" />
      </Socket>,
    );
    expect(drawnFileTitles()).toEqual(["Title root-1", "Title root-2"]);
  });
});
