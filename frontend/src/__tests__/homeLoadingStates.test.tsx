import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { useState } from "react";

import { WebSocketContext } from "@/components/WebSocketProvider";
import { clearAll } from "@/lib/shelfSnapshot";
import type { AddonMeta } from "@/lib/addons";
import type { FileItem, HomeShortcut, WatchHistoryItem, WebSocketEvent } from "@/types";

type Deferred<T> = { promise: Promise<T>; resolve: (value: T) => void; reject: (error: unknown) => void };
function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

let profile = { nickname: "Alice" as string | null, known: true };
vi.mock("@/components/ProfileProvider", () => ({
  useProfile: () => ({
    ...profile,
    setNickname: vi.fn(),
    clearNickname: vi.fn(),
  }),
  ProfileProvider: ({ children }: { children: React.ReactNode }) => children,
}));

let catalogue: {
  addons: Record<string, AddonMeta>;
  catalogueDrive: string | null | undefined;
  loading: boolean;
} = { addons: {}, catalogueDrive: "media", loading: false };
vi.mock("@/components/AddonSlotsProvider", () => ({
  useAddonSlots: () => ({
    addons: catalogue.addons,
    catalogueDrive: catalogue.catalogueDrive,
    slots: {},
    loading: catalogue.loading,
    getSlotEntries: () => [],
    hasSlot: () => false,
  }),
  useAddonStatus: () => ({ features: {} }),
}));

vi.mock("@/components/ClipboardProvider", () => ({
  useClipboard: () => ({
    clipboard: null,
    copy: vi.fn(),
    cut: vi.fn(),
    paste: vi.fn(),
    clear: vi.fn(),
    isCut: () => false,
  }),
}));
vi.mock("@/components/AddonSlot", () => ({ AddonSlot: () => null }));
vi.mock("@/components/TreeToggle", () => ({ TreeToggle: () => null }));
vi.mock("@/components/TreeRefreshContext", () => ({ useTreeRefresh: () => vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useParams: () => ({}),
  useSearchParams: () => new URLSearchParams("view=home"),
  usePathname: () => "/drive/media",
}));
vi.mock("next/link", () => ({
  default: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const mockGetDriveFiles = vi.fn();
const mockGetWatchHistory = vi.fn();
const mockGetInboxCount = vi.fn();
const mockGetHomeShortcuts = vi.fn();
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getDriveFiles: (...args: unknown[]) => mockGetDriveFiles(...args),
  getWatchHistory: (...args: unknown[]) => mockGetWatchHistory(...args),
  getInboxCount: (...args: unknown[]) => mockGetInboxCount(...args),
  getHomeShortcuts: (...args: unknown[]) => mockGetHomeShortcuts(...args),
  getThumbnailUrl: (id: string) => `/api/files/${id}/thumbnail`,
}));

import { DriveHome } from "@/components/DriveHome";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function file(id: string, drive = "media"): FileItem {
  return {
    id,
    filename: `${id}.mp4`,
    title: `Clip ${id}`,
    description: "",
    drive,
    folder_path: "",
    file_type: "video",
    mime_type: "video/mp4",
    thumbnail_url: "",
    has_thumbnail: false,
    file_size: 1024,
    duration: 120,
    image_width: null,
    image_height: null,
    liked_at: null,
    is_favorite: false,
    tags: [],
    subtitles: [],
    deleted_at: null,
    missing_since: null,
    trust_tier: "verified",
    trust_reviewed_at: null,
    created_at: "2026-01-01T00:00:00",
    updated_at: "2026-01-01T00:00:00",
    modified_at: null,
  };
}

const watched = (id: string, drive = "media"): WatchHistoryItem => ({
  ...file(id, drive),
  watch_progress: { position: 1, duration: 10 },
});

const page = (files: FileItem[]) => ({
  data: files,
  meta: { total: files.length, page: 1, limit: 12 },
});

const shortcut = (name: string): HomeShortcut => ({
  kind: "collection",
  id: "col000000001",
  name,
  query: null,
  file_type: null,
});

function addon(label: string, priority = 1): AddonMeta {
  return {
    label,
    icon: "package",
    href: "/drive/{drive}/addons/x",
    scope: "drive",
    navigation: { label, placement: "primary", priority, icon: "notebook-pen" },
  } as AddonMeta;
}

let visibilityAnswer: (drive: string) => Promise<Response> = async () =>
  json({ hidden: [] });

async function flush(rounds = 8) {
  for (let i = 0; i < rounds; i++) {
    await act(async () => {
      await new Promise((resolve) => setImmediate(resolve));
    });
  }
}

function Live({ drive }: { drive: string }) {
  const [lastEvent, setLastEvent] = useState<WebSocketEvent | null>(null);
  (globalThis as Record<string, unknown>).__emitHomeLoading = setLastEvent;
  return (
    <WebSocketContext.Provider value={{ lastEvent, connected: true }}>
      <DriveHome driveName={drive} />
    </WebSocketContext.Provider>
  );
}

function emit(event: string, drive: string) {
  act(() => {
    const send = (globalThis as Record<string, unknown>).__emitHomeLoading as (e: WebSocketEvent) => void;
    send({ event, data: { drive } } as WebSocketEvent);
  });
}

function assertWaiting() {
  expect(screen.getByRole("heading", { level: 1, name: "Home" })).toBeInTheDocument();
  expect(screen.queryByRole("navigation", { name: "Apps" })).toBeNull();
  expect(screen.queryAllByRole("heading", { level: 2 })).toEqual([]);
  expect(document.querySelector(".animate-pulse")).toBeNull();
}

function navText() {
  const nav = screen.getByRole("navigation", { name: "Apps" });
  return within(nav)
    .getAllByRole("link")
    .map((link) => (link.textContent ?? "").replace(/\s+/g, ""));
}

function holdFileRows() {
  const recent = deferred<unknown>();
  const favorites = deferred<unknown>();
  mockGetDriveFiles.mockImplementation((_drive: string, params: Record<string, unknown>) =>
    params.favorite ? favorites.promise : recent.promise,
  );
  return {
    resolve(recentFiles = [file("recent")], favoriteFiles = [file("favorite")]) {
      recent.resolve(page(recentFiles));
      favorites.resolve(page(favoriteFiles));
    },
  };
}

function holdWatchRows() {
  const continueRow = deferred<WatchHistoryItem[]>();
  const recentlyViewed = deferred<WatchHistoryItem[]>();
  mockGetWatchHistory.mockImplementation((_drive: string, _limit: number, kind: string) =>
    kind === "continue" ? continueRow.promise : recentlyViewed.promise,
  );
  return {
    resolve(continueItems = [watched("cont")], recentItems = [watched("seen")]) {
      continueRow.resolve(continueItems);
      recentlyViewed.resolve(recentItems);
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  clearAll();
  profile = { nickname: "Alice", known: true };
  catalogue = { addons: {}, catalogueDrive: "media", loading: false };
  visibilityAnswer = async () => json({ hidden: [] });
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const match = /\/drives\/([^/]+)\/entry-visibility/.exec(url);
      if (!match) return Promise.reject(new TypeError(`unexpected fetch ${url}`));
      return visibilityAnswer(decodeURIComponent(match[1]));
    }),
  );
  mockGetDriveFiles.mockImplementation((_drive: string, params: Record<string, unknown>) =>
    Promise.resolve(page([file(params.favorite ? "favorite" : "recent")])),
  );
  mockGetWatchHistory.mockResolvedValue([watched("cont")]);
  mockGetInboxCount.mockResolvedValue(0);
  mockGetHomeShortcuts.mockResolvedValue([]);
});

afterEach(() => {
  cleanup();
  clearAll();
  vi.unstubAllGlobals();
});

describe("Home loading states", () => {
  it("draws nothing below the header while the profile cookie has not been read", async () => {
    profile = { nickname: "Alice", known: false };
    const view = render(<Live drive="media" />);
    await flush();
    assertWaiting();

    profile = { nickname: "Alice", known: true };
    view.rerender(<Live drive="media" />);
    await flush();
    expect(navText()).toContain("Library");
    expect(screen.getByRole("heading", { level: 2, name: "Continue" })).toBeInTheDocument();
  });

  it("draws nothing below the header while the file rows are loading, then draws them and the shelves together", async () => {
    const rows = holdFileRows();
    render(<Live drive="media" />);
    await flush();
    assertWaiting();

    await act(async () => rows.resolve());
    await flush();
    expect(screen.getByText("Clip recent")).toBeInTheDocument();
    expect(screen.getByText("Clip favorite")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Recently Added" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Favorites" })).toBeInTheDocument();
  });

  it("draws nothing below the header while a profile's watch rows are loading, even after the file rows answered", async () => {
    const watch = holdWatchRows();
    render(<Live drive="media" />);
    await flush();
    assertWaiting();

    await act(async () => watch.resolve());
    await flush();
    expect(screen.getByRole("heading", { level: 2, name: "Continue" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Recently Viewed" })).toBeInTheDocument();
  });

  it("keeps the drawn file rows in place while a refetch is out, without a skeleton", async () => {
    render(<Live drive="media" />);
    await flush();
    expect(screen.getByText("Clip recent")).toBeInTheDocument();

    const refetch = holdFileRows();
    emit("drive.structure_changed", "media");
    await flush();
    expect(screen.getByText("Clip recent")).toBeInTheDocument();
    expect(screen.getByText("Clip favorite")).toBeInTheDocument();
    expect(document.querySelector(".animate-pulse")).toBeNull();

    await act(async () => refetch.resolve([file("fresh")], [file("favorite-fresh")]));
    await flush();
    expect(screen.getByText("Clip fresh")).toBeInTheDocument();
    expect(screen.queryByText("Clip recent")).toBeNull();
    expect(screen.getByText("Clip favorite-fresh")).toBeInTheDocument();
  });

  it("waits for entry visibility while it is loading, then hides its listed entries", async () => {
    const visibility = deferred<Response>();
    visibilityAnswer = () => visibility.promise;
    render(<Live drive="media" />);
    await flush();
    assertWaiting();

    await act(async () => visibility.resolve(json({ hidden: ["video"] })));
    await flush();
    expect(navText()).toContain("Library");
    expect(navText()).not.toContain("Video");
    expect(navText()).toContain("Reading");
  });

  it("waits for the addon catalogue while it is loading, then draws the catalogue's addon entries", async () => {
    catalogue = { addons: { knowledge: addon("Notes") }, catalogueDrive: "media", loading: true };
    const view = render(<Live drive="media" />);
    await flush();
    assertWaiting();

    catalogue = { addons: { knowledge: addon("Notes") }, catalogueDrive: "media", loading: false };
    view.rerender(<Live drive="media" />);
    await flush();
    expect(navText()).toContain("Notes");
  });

  it("draws saved addon tiles from memory until the catalogue for the drive is ready, then replaces them", async () => {
    catalogue = { addons: { knowledge: addon("Notes") }, catalogueDrive: "media", loading: false };
    const first = render(<Live drive="media" />);
    await flush();
    expect(navText()).toContain("Notes");
    first.unmount();

    catalogue = { addons: { knowledge: addon("Notes") }, catalogueDrive: "media", loading: true };
    const again = render(<Live drive="media" />);
    expect(navText()).toContain("Notes");
    await flush();

    catalogue = { addons: { intelligence: addon("Ask") }, catalogueDrive: "media", loading: false };
    again.rerender(<Live drive="media" />);
    await flush();
    expect(navText()).not.toContain("Notes");
    expect(navText()).toContain("Ask");
  });

  it("waits for the Inbox count while it is loading and keeps the drawn count during a refetch", async () => {
    const inbox = deferred<number>();
    mockGetInboxCount.mockImplementation(() => inbox.promise);
    render(<Live drive="media" />);
    await flush();
    assertWaiting();

    await act(async () => inbox.resolve(4));
    await flush();
    expect(navText()).toContain("Inbox4");

    const refresh = deferred<number>();
    mockGetInboxCount.mockImplementation(() => refresh.promise);
    emit("inbox.updated", "media");
    await flush();
    expect(navText()).toContain("Inbox4");
    expect(document.querySelector(".animate-pulse")).toBeNull();

    await act(async () => refresh.resolve(7));
    await flush();
    expect(navText()).toContain("Inbox7");
    expect(navText()).not.toContain("Inbox4");
  });

  it("waits for shortcuts while they are loading and replaces saved shortcuts when they answer", async () => {
    const shortcuts = deferred<HomeShortcut[]>();
    mockGetHomeShortcuts.mockImplementation(() => shortcuts.promise);
    const first = render(<Live drive="media" />);
    await flush();
    assertWaiting();

    await act(async () => shortcuts.resolve([shortcut("Trips")]));
    await flush();
    expect(navText()).toContain("Trips");
    first.unmount();

    const fresh = deferred<HomeShortcut[]>();
    mockGetHomeShortcuts.mockImplementation(() => fresh.promise);
    render(<Live drive="media" />);
    expect(navText()).toContain("Trips");
    await flush();
    expect(navText()).toContain("Trips");

    await act(async () => fresh.resolve([shortcut("New list")]));
    await flush();
    expect(navText()).toContain("Newlist");
    expect(navText()).not.toContain("Trips");
  });

  it("draws saved tile inputs on a memory revisit and replaces each as its fresh answer arrives", async () => {
    catalogue = { addons: { knowledge: addon("Notes") }, catalogueDrive: "media", loading: false };
    mockGetInboxCount.mockResolvedValue(3);
    mockGetHomeShortcuts.mockResolvedValue([shortcut("Trips")]);
    visibilityAnswer = async () => json({ hidden: [] });
    const first = render(<Live drive="media" />);
    await flush();
    expect(navText()).toEqual(["Library", "Video", "Reading", "Notes", "Trips", "Inbox3"]);
    first.unmount();

    catalogue = { addons: { knowledge: addon("Notes") }, catalogueDrive: "media", loading: true };
    const visibility = deferred<Response>();
    visibilityAnswer = () => visibility.promise;
    const inbox = deferred<number>();
    mockGetInboxCount.mockImplementation(() => inbox.promise);
    const shortcuts = deferred<HomeShortcut[]>();
    mockGetHomeShortcuts.mockImplementation(() => shortcuts.promise);

    const again = render(<Live drive="media" />);
    expect(navText()).toEqual(["Library", "Video", "Reading", "Notes", "Trips", "Inbox3"]);

    await act(async () => visibility.resolve(json({ hidden: ["video"] })));
    await flush();
    expect(navText()).not.toContain("Video");
    expect(navText()).toContain("Reading");

    await act(async () => shortcuts.resolve([shortcut("Later list")]));
    await flush();
    expect(navText()).toContain("Laterlist");
    expect(navText()).not.toContain("Trips");

    await act(async () => inbox.resolve(8));
    await flush();
    expect(navText()).toContain("Inbox8");

    catalogue = { addons: { intelligence: addon("Ask") }, catalogueDrive: "media", loading: false };
    again.rerender(<Live drive="media" />);
    await flush();
    expect(navText()).toContain("Ask");
    expect(navText()).not.toContain("Notes");
  });
});
