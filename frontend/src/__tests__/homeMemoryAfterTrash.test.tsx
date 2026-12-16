import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";

import { WebSocketContext } from "@/components/WebSocketProvider";
import { ToastProvider } from "@/components/ToastProvider";
import { clearAll } from "@/lib/shelfSnapshot";
import type { AddonMeta } from "@/lib/addons";
import type { FileItem, WatchHistoryItem } from "@/types";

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

function file(id: string): FileItem {
  return {
    id,
    filename: `${id}.mp4`,
    title: `Clip ${id}`,
    description: "",
    drive: "media",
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

const watched = (id: string): WatchHistoryItem => ({
  ...file(id),
  watch_progress: { position: 1, duration: 10 },
});

const page = (files: FileItem[]) => ({
  data: files,
  meta: { total: files.length, page: 1, limit: 12 },
});

async function flush(rounds = 8) {
  for (let i = 0; i < rounds; i++) {
    await act(async () => {
      await new Promise((resolve) => setImmediate(resolve));
    });
  }
}

function Live() {
  return (
    <ToastProvider>
      <WebSocketContext.Provider value={{ lastEvent: null, connected: true }}>
        <DriveHome driveName="media" />
      </WebSocketContext.Provider>
    </ToastProvider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  clearAll();
  profile = { nickname: "Alice", known: true };
  catalogue = { addons: {}, catalogueDrive: "media", loading: false };
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if ((init?.method ?? "GET") === "DELETE" && /\/files\/[^/]+$/.test(url)) {
        return Promise.resolve(json({}));
      }
      const match = /\/drives\/([^/]+)\/entry-visibility/.exec(url);
      if (!match) return Promise.reject(new TypeError(`unexpected fetch ${url}`));
      return Promise.resolve(json({ hidden: [] }));
    }),
  );
  mockGetInboxCount.mockResolvedValue(0);
  mockGetHomeShortcuts.mockResolvedValue([]);
});

afterEach(() => {
  cleanup();
  clearAll();
  vi.unstubAllGlobals();
});

describe("Home memory after a card is trashed", () => {
  it("does not draw a file trashed from a Recently Added card from memory", async () => {
    const trashed = file("trashed");
    mockGetDriveFiles.mockImplementation((_drive: string, params: Record<string, unknown>) =>
      Promise.resolve(page(params.favorite ? [] : [trashed])),
    );
    mockGetWatchHistory.mockImplementation((_drive: string, _limit: number, kind: string) =>
      Promise.resolve(kind === "continue" ? [watched("trashed")] : []),
    );

    const first = render(<Live />);
    await flush();
    expect(screen.getAllByText("Clip trashed").length).toBeGreaterThan(0);

    mockGetDriveFiles.mockImplementation((_drive: string, params: Record<string, unknown>) =>
      Promise.resolve(page(params.favorite ? [] : [file("other")])),
    );

    const recentHeading = screen.getByRole("heading", { level: 2, name: "Recently Added" });
    const recentSection = recentHeading.closest("section") as HTMLElement;
    await act(async () => {
      fireEvent.contextMenu(within(recentSection).getByText("Clip trashed"));
    });
    const trashRow = await screen.findByRole("menuitem", { name: "Move to Trash" });
    await act(async () => {
      fireEvent.click(trashRow);
    });
    const confirm = await screen.findByRole("button", { name: "Move to Trash" });
    await act(async () => {
      fireEvent.click(confirm);
    });
    await flush();

    const continueHeading = screen.getByRole("heading", { level: 2, name: "Continue" });
    const continueSection = continueHeading.closest("section") as HTMLElement;
    expect(within(continueSection).getByText("Clip trashed")).toBeInTheDocument();
    first.unmount();

    mockGetDriveFiles.mockImplementation(() => new Promise(() => {}));
    mockGetWatchHistory.mockImplementation(() => new Promise(() => {}));
    render(<Live />);
    expect(screen.queryByText("Clip trashed")).not.toBeInTheDocument();
    await flush();
    expect(screen.queryByText("Clip trashed")).not.toBeInTheDocument();
  });
});
