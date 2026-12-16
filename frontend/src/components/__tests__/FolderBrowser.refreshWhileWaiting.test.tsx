import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";
import { useState, type ReactNode } from "react";

import { WebSocketContext } from "@/components/WebSocketProvider";
import type { WebSocketEvent } from "@/types";
import {
  answer,
  createListingServer,
  drawnFileTitles,
  flush,
  isDrawn,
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
  usePathname: () => "/drive/main/alpha",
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

const pushEvent = vi.hoisted(() => ({ current: (_e: WebSocketEvent) => {} }));

function Socket({ children }: { children: ReactNode }) {
  const [lastEvent, setLastEvent] = useState<WebSocketEvent | null>(null);
  pushEvent.current = setLastEvent;
  return <WebSocketContext.Provider value={{ lastEvent, connected: true }}>{children}</WebSocketContext.Provider>;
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

describe("SPEC-CORE-209 I9 a refresh while waiting restarts the first load", () => {
  it("draws the restarted first page and drops the answer from before the event", async () => {
    const serverNow = () => server.current!;
    const view = render(
      <Socket>
        <FolderBrowser driveName="main" folderPath="alpha" />
      </Socket>,
    );
    await flush();
    expect(serverNow().files).toHaveLength(1);
    expect(serverNow().folders).toHaveLength(1);
    const firstFiles = serverNow().files[0];
    const firstFolders = serverNow().folders[0];

    await act(async () => {
      pushEvent.current(structureEvent("main"));
    });
    await flush();

    expect(serverNow().files).toHaveLength(2);
    expect(serverNow().folders).toHaveLength(2);
    const restartedFiles = serverNow().files[1];
    const restartedFolders = serverNow().folders[1];

    await answer(firstFiles.answer, page([makeFile("stale")]));
    await answer(firstFolders.answer, [makeFolder("Stale", "alpha")]);
    expect(drawnFileTitles()).toEqual([]);
    expect(isDrawn("Stale")).toBe(false);

    await answer(restartedFiles.answer, page([makeFile("fresh")]));
    await answer(restartedFolders.answer, [makeFolder("Fresh", "alpha")]);
    expect(drawnFileTitles()).toEqual(["Title fresh"]);
    expect(isDrawn("Fresh")).toBe(true);
    view.unmount();
  });
});
