/**
 * The looks of every input the video app decides on while it is loading,
 * refetching or has failed: the profile, each shelf, the Library's pages, the
 * smart folder list and the count in the header.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { cleanup, render, screen, waitFor, fireEvent, act } from "@testing-library/react";

import { readAppPrefs, readTargetView, writeAppPrefs, writeTargetView } from "@/lib/appPrefs";
import { VideoApp } from "../VideoApp";

const { DRIVE } = vi.hoisted(() => ({ DRIVE: "main" }));

let nickname: string | null = "alice";
const profile = {
  get nickname() {
    return nickname;
  },
  setNickname: vi.fn(),
  clearNickname: vi.fn(),
};

vi.mock("next/navigation", () => ({
  usePathname: () => "/drive/main/apps/video",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));

vi.mock("@/components/ProfileProvider", () => ({ useProfile: () => profile }));

vi.mock("@/components/AddonSlotsProvider", () => ({
  useAddonSlots: () => ({
    addons: {},
    catalogueDrive: DRIVE,
    slots: {},
    loading: false,
    getSlotEntries: () => [],
    hasSlot: () => false,
  }),
  useAddonStatus: () => ({ features: {} }),
}));

const getShelves = vi.fn();
const getDriveFiles = vi.fn();
const getSmartFolders = vi.fn();
const getCollections = vi.fn();

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getShelves: (...args: unknown[]) => getShelves(...args),
  getDriveFiles: (...args: unknown[]) => getDriveFiles(...args),
  getSmartFolders: (...args: unknown[]) => getSmartFolders(...args),
  getCollections: (...args: unknown[]) => getCollections(...args),
}));

type Params = Record<string, unknown>;

function item(id: string, title: string) {
  return {
    id,
    filename: `${title}.mp4`,
    title,
    description: "",
    drive: DRIVE,
    folder_path: "",
    file_type: "video",
    mime_type: "video/mp4",
    thumbnail_url: "",
    has_thumbnail: true,
    file_size: 1,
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
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };
}

const oneShelf = (key: string, items: unknown[]) => ({
  by: "watch",
  total_shelves: 1,
  shelves: [{ key, label: "", count: items.length, items }],
});

function defaultShelves(_d: string, p: Params) {
  if (p.by === "watch" && p.key === "continue") return oneShelf("continue", [item("c1", "Resume me")]);
  if (p.by === "watch" && p.key === "unwatched") return oneShelf("unwatched", [item("r1", "Pick me")]);
  const names = Array.from({ length: p.offset ? 3 : 12 }, (_, i) => `Shelf ${(Number(p.offset) || 0) + i}`);
  return {
    by: p.by,
    total_shelves: 15,
    shelves: names.map((name) => ({ key: name, label: name, count: 1, items: [item(name, `${name} video`)] })),
  };
}

const defaultFiles = (_d: string, p: Params) => ({
  data: [item("n1", p.sort === "random" ? "Random pick" : "Newest one")],
  meta: { total: 42, page: 1, limit: 12 },
});

const never = () => new Promise<never>(() => {});

/** The observer is created in a passive effect, which may land after the text of the same commit. */
async function liveSentinel() {
  await waitFor(() => expect(FakeObserver.instances.some((o) => o.live)).toBe(true));
  return FakeObserver.instances.filter((o) => o.live).at(-1)!;
}

class FakeObserver {
  static instances: FakeObserver[] = [];
  constructor(private callback: IntersectionObserverCallback) {
    FakeObserver.instances.push(this);
  }
  live = true;
  observe() {}
  disconnect() {
    this.live = false;
  }
  unobserve() {}
  takeRecords() {
    return [];
  }
  trigger() {
    this.callback([{ isIntersecting: true } as IntersectionObserverEntry], this as never);
  }
}

beforeEach(() => {
  nickname = "alice";
  localStorage.clear();
  FakeObserver.instances = [];
  vi.stubGlobal("IntersectionObserver", FakeObserver);
  getShelves.mockReset().mockImplementation(async (d, p) => defaultShelves(d, p));
  getDriveFiles.mockReset().mockImplementation(async (d, p) => defaultFiles(d, p));
  getSmartFolders.mockReset().mockResolvedValue([]);
  getCollections.mockReset().mockResolvedValue([]);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a shelf while it loads, refetches and fails", () => {
  it("draws nothing, with no skeleton, no retry and no empty state, while Discover's shelves are still loading", async () => {
    getShelves.mockImplementation(never);
    getDriveFiles.mockImplementation(never);
    const { container } = render(<VideoApp drive={DRIVE} />);

    expect(await screen.findByRole("tab", { name: "Discover" })).toBeInTheDocument();
    expect(container.querySelectorAll(".animate-pulse")).toHaveLength(0);
    expect(screen.queryByText("Continue")).not.toBeInTheDocument();
    expect(screen.queryByText("Recommended")).not.toBeInTheDocument();
    expect(screen.queryByText("New")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /retry/i })).not.toBeInTheDocument();
    expect(screen.queryByText("No files")).not.toBeInTheDocument();
    expect(document.getElementById("video-app-panel")?.textContent).toBe("");
  });

  it("keeps the other shelves and offers retry when New fails, then recovers on retry", async () => {
    let failNew = true;
    getDriveFiles.mockImplementation(async (d: string, p: Params) => {
      if (p.sort === "created_at" && failNew) throw new Error("boom");
      return defaultFiles(d, p);
    });
    render(<VideoApp drive={DRIVE} />);

    expect(await screen.findByText("Resume me")).toBeInTheDocument();
    const retry = await screen.findByRole("button", { name: /retry/i });
    expect(screen.getByText("Resume me")).toBeInTheDocument();

    failNew = false;
    fireEvent.click(retry);
    expect(await screen.findByText("Newest one")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /retry/i })).not.toBeInTheDocument();
  });

  it("draws the empty state when every shelf is empty", async () => {
    getShelves.mockImplementation(async (_d, p: Params) => oneShelf(String(p.key), []));
    getDriveFiles.mockImplementation(async () => ({ data: [], meta: { total: 0, page: 1, limit: 12 } }));
    render(<VideoApp drive={DRIVE} />);

    expect(await screen.findByText("No files")).toBeInTheDocument();
  });

  it("drops the answer of a target that was replaced while it was in flight", async () => {
    getSmartFolders.mockResolvedValue([
      { id: "sf", drive: DRIVE, name: "Trips", query: "tag:Trip", file_type: null, sort_by: null, sort_order: null, created_at: "", updated_at: null },
    ]);
    let releaseOld: (value: unknown) => void = () => {};
    getDriveFiles.mockImplementation((d: string, p: Params) => {
      if (p.sort === "created_at" && p.tag === undefined) {
        return new Promise((resolve) => {
          releaseOld = () => resolve({ data: [item("old", "Stale answer")], meta: { total: 1, page: 1, limit: 12 } });
        });
      }
      return Promise.resolve(defaultFiles(d, p));
    });
    render(<VideoApp drive={DRIVE} />);
    await waitFor(() =>
      expect(
        getDriveFiles.mock.calls.some(
          ([, p]) => (p as Params).sort === "created_at" && (p as Params).tag === undefined,
        ),
      ).toBe(true),
    );

    fireEvent.click(await screen.findByRole("button", { name: /Target/ }));
    fireEvent.click(await screen.findByText("Trips"));
    await screen.findByText("Newest one");
    await act(async () => releaseOld(null));

    expect(screen.queryByText("Stale answer")).not.toBeInTheDocument();
  });
});

describe("Discover waits for each input", () => {
  const countShown = (n: number) => new RegExp(`· ${n}\\b`).test(document.body.textContent ?? "");
  const panelText = () => document.getElementById("video-app-panel")?.textContent ?? "";

  it("draws nothing and hides the count while New loads, then draws the shelves and count together", async () => {
    let releaseNew: ((value: unknown) => void) | null = null;
    getDriveFiles.mockImplementation((_d: string, p: Params) => {
      if (p.limit === 1) return Promise.resolve({ data: [], meta: { total: 37, page: 1, limit: 1 } });
      if (p.sort === "created_at") {
        return new Promise((resolve) => {
          releaseNew = resolve;
        });
      }
      return Promise.resolve(defaultFiles(_d, p));
    });
    const { container } = render(<VideoApp drive={DRIVE} />);
    await waitFor(() =>
      expect(getDriveFiles.mock.calls.some(([, p]) => (p as Params).sort === "created_at")).toBe(true),
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });

    expect(panelText()).toBe("");
    expect(container.querySelectorAll(".animate-pulse")).toHaveLength(0);
    expect(screen.queryByText("Resume me")).not.toBeInTheDocument();
    expect(countShown(37)).toBe(false);

    await act(async () => {
      releaseNew?.({ data: [item("n1", "Newest one")], meta: { total: 1, page: 1, limit: 12 } });
    });
    expect(await screen.findByText("Resume me")).toBeInTheDocument();
    expect(screen.getByText("Newest one")).toBeInTheDocument();
    expect(countShown(37)).toBe(true);
  });

  it("draws the shelves without the count while the count is loading, then shows the count when it answers", async () => {
    let releaseCount: ((value: unknown) => void) | null = null;
    getDriveFiles.mockImplementation((_d: string, p: Params) => {
      if (p.limit === 1) {
        return new Promise((resolve) => {
          releaseCount = resolve;
        });
      }
      return Promise.resolve(defaultFiles(_d, p));
    });
    render(<VideoApp drive={DRIVE} />);
    expect(await screen.findByText("Newest one")).toBeInTheDocument();
    expect(screen.getByText("Resume me")).toBeInTheDocument();
    expect(countShown(37)).toBe(false);

    await act(async () => {
      releaseCount?.({ data: [], meta: { total: 37, page: 1, limit: 1 } });
    });
    await waitFor(() => expect(countShown(37)).toBe(true));
  });

  it("hides the old shelves and count while a target change refetches, then draws the new target and count in one frame", async () => {
    getSmartFolders.mockResolvedValue([
      { id: "sf-trips", drive: DRIVE, name: "Trips", query: "tag:Trip", file_type: null, sort_by: null, sort_order: null, created_at: "", updated_at: null },
    ]);
    let releaseNew: ((value: unknown) => void) | null = null;
    let releaseCount: ((value: unknown) => void) | null = null;
    getDriveFiles.mockImplementation((_d: string, p: Params) => {
      if (p.tag !== undefined && p.limit === 1) {
        return new Promise((resolve) => {
          releaseCount = resolve;
        });
      }
      if (p.tag !== undefined && p.sort === "created_at") {
        return new Promise((resolve) => {
          releaseNew = resolve;
        });
      }
      return Promise.resolve(defaultFiles(_d, p));
    });
    render(<VideoApp drive={DRIVE} />);
    expect(await screen.findByText("Newest one")).toBeInTheDocument();
    expect(countShown(42)).toBe(true);

    fireEvent.click(await screen.findByRole("button", { name: /Target/ }));
    fireEvent.click(await screen.findByText("Trips"));
    await waitFor(() => expect(releaseNew).not.toBeNull());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });

    expect(screen.queryByText("Resume me")).not.toBeInTheDocument();
    expect(screen.queryByText("Newest one")).not.toBeInTheDocument();
    expect(countShown(42)).toBe(false);
    expect(panelText()).toBe("");

    await act(async () => {
      releaseNew?.({ data: [item("n2", "Trip newest")], meta: { total: 1, page: 1, limit: 12 } });
      releaseCount?.({ data: [], meta: { total: 9, page: 1, limit: 1 } });
    });
    expect(await screen.findByText("Trip newest")).toBeInTheDocument();
    expect(screen.getByText("Resume me")).toBeInTheDocument();
    expect(countShown(9)).toBe(true);
  });

  it("leaves the count off when it fails, and keeps the saved count when a memory visit's fresh count fails", async () => {
    const first = render(<VideoApp drive={DRIVE} />);
    expect(await screen.findByText("Newest one")).toBeInTheDocument();
    expect(countShown(42)).toBe(true);
    first.unmount();

    getDriveFiles.mockImplementation((_d: string, p: Params) => {
      if (p.limit === 1) return Promise.reject(new Error("boom"));
      return Promise.resolve(defaultFiles(_d, p));
    });
    render(<VideoApp drive={DRIVE} />);
    expect(await screen.findByText("Newest one")).toBeInTheDocument();
    expect(countShown(42)).toBe(true);

    cleanup();
    render(<VideoApp drive="other" />);
    expect(await screen.findByText("Newest one")).toBeInTheDocument();
    expect(countShown(42)).toBe(false);
    expect(/· \d/.test(document.body.textContent ?? "")).toBe(false);
  });
});

describe("the profile as an input", () => {
  it("shows Continue once a profile is set, without a reload", async () => {
    nickname = null;
    const view = render(<VideoApp drive={DRIVE} />);
    expect(await screen.findByText("Newest one")).toBeInTheDocument();
    expect(screen.queryByText("Continue")).not.toBeInTheDocument();

    nickname = "alice";
    view.rerender(<VideoApp drive={DRIVE} />);

    expect(await screen.findByText("Resume me")).toBeInTheDocument();
    expect(screen.queryByText("Pick me")).not.toBeInTheDocument();
  });

  it("SPEC-CORE-147 I7 a stored Watch State shows Folder before and after the profile is cleared, and stays stored", async () => {
    writeAppPrefs(DRIVE, { face: "library" });
    writeTargetView("video", DRIVE, "default", { group: "watch" });
    const view = render(<VideoApp drive={DRIVE} />);
    await waitFor(() => expect(getShelves.mock.calls.some(([, p]) => p.by === "folder")).toBe(true));
    expect(getShelves.mock.calls.some(([, p]) => p.by === "watch" && p.key === undefined)).toBe(false);

    nickname = null;
    view.rerender(<VideoApp drive={DRIVE} />);

    await waitFor(() => expect(getShelves.mock.calls.at(-1)![1]).toMatchObject({ by: "folder" }));
    expect(readTargetView("video", DRIVE, "default").group).toBe("watch");
  });

  it("SPEC-CORE-147 I7 keeps a chosen sort and Folder when the profile returns over a stored Watch State", async () => {
    nickname = null;
    writeAppPrefs(DRIVE, { face: "library" });
    writeTargetView("video", DRIVE, "default", { group: "watch" });
    const view = render(<VideoApp drive={DRIVE} />);
    await waitFor(() =>
      expect(
        getShelves.mock.calls.some(
          ([, p]) => (p as Params).by === "folder" && (p as Params).sort === "created_at",
        ),
      ).toBe(true),
    );

    fireEvent.click(screen.getByRole("button", { name: /Sort By/ }));
    fireEvent.click(await screen.findByRole("menuitemradio", { name: "Size" }));
    await waitFor(() =>
      expect(
        getShelves.mock.calls.some(
          ([, p]) => (p as Params).by === "folder" && (p as Params).sort === "file_size",
        ),
      ).toBe(true),
    );

    const before = getShelves.mock.calls.length;
    nickname = "alice";
    view.rerender(<VideoApp drive={DRIVE} />);

    await act(async () => {});
    const after = getShelves.mock.calls.slice(before).map(([, p]) => p as Params);
    expect(after.filter((p) => p.by === "watch" && p.key === undefined)).toEqual([]);
    const library = getShelves.mock.calls
      .map(([, p]) => p as Params)
      .filter((p) => p.by !== "watch");
    expect(library.at(-1)).toMatchObject({ by: "folder", sort: "file_size" });
    expect(screen.getByRole("button", { name: /Group By/ })).toHaveTextContent("Folder");
    expect(readTargetView("video", DRIVE, "default").group).toBe("watch");
  });

  it("falls back to Folder in the Library when the server turns the viewer away", async () => {
    const { ApiStatusError } = await import("@/lib/api");
    writeAppPrefs(DRIVE, { face: "library" });
    writeTargetView("video", DRIVE, "default", { group: "watch" });
    getShelves.mockImplementation(async (d, p: Params) => {
      if (p.by === "watch") throw Object.assign(new ApiStatusError(400, "x"), { detail: "viewer_required" });
      return defaultShelves(d, p);
    });
    render(<VideoApp drive={DRIVE} />);

    expect(await screen.findByRole("heading", { name: "Shelf 0" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /retry/i })).not.toBeInTheDocument();
  });
});

describe("the Library while it pages and fails", () => {
  beforeEach(() => {
    writeAppPrefs(DRIVE, { face: "library" });
  });

  it("draws skeletons while the first page loads, with no empty state", async () => {
    getShelves.mockImplementation(never);
    const { container } = render(<VideoApp drive={DRIVE} />);

    await screen.findByRole("button", { name: /Group By/ });
    await waitFor(() => expect(container.querySelectorAll(".animate-pulse").length).toBeGreaterThan(0));
    expect(screen.queryByText("No files")).not.toBeInTheDocument();
  });

  it("offers retry when the first page fails and shows the shelves after it", async () => {
    let fail = true;
    getShelves.mockImplementation(async (d, p: Params) => {
      if (fail) throw new Error("boom");
      return defaultShelves(d, p);
    });
    render(<VideoApp drive={DRIVE} />);

    const retries = await screen.findAllByRole("button", { name: /retry/i });
    fail = false;
    fireEvent.click(retries.at(-1)!);

    expect(await screen.findByRole("heading", { name: "Shelf 0" })).toBeInTheDocument();
  });

  it("loads the next 12 shelves from the offset when the end comes into view", async () => {
    render(<VideoApp drive={DRIVE} />);
    await screen.findByRole("heading", { name: "Shelf 0" });

    const sentinel = await liveSentinel();
    act(() => sentinel.trigger());

    expect(await screen.findByRole("heading", { name: "Shelf 12" })).toBeInTheDocument();
    expect(getShelves.mock.calls.at(-1)![1]).toMatchObject({ offset: 12, shelf_limit: 12 });
    expect(screen.getByRole("heading", { name: "Shelf 0" })).toBeInTheDocument();
  });

  it("keeps the shelves it has and offers retry when a later page fails", async () => {
    render(<VideoApp drive={DRIVE} />);
    await screen.findByRole("heading", { name: "Shelf 0" });
    getShelves.mockImplementation(async () => {
      throw new Error("boom");
    });

    const sentinel = await liveSentinel();
    act(() => sentinel.trigger());

    expect(await screen.findByRole("button", { name: /retry/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Shelf 0" })).toBeInTheDocument();
  });

  it("asks for the order the sort menu names", async () => {
    render(<VideoApp drive={DRIVE} />);
    await screen.findByRole("heading", { name: "Shelf 0" });

    fireEvent.click(screen.getByRole("button", { name: /Sort/ }));
    expect(screen.queryByText("Random")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Size"));

    await waitFor(() =>
      expect(getShelves.mock.calls.at(-1)![1]).toMatchObject({ sort: "file_size", order: "desc" }),
    );
  });
});

describe("the smart folder list as an input", () => {
  const trips = { id: "sf", drive: DRIVE, name: "Trips", query: "tag:Trip", file_type: null, sort_by: null, sort_order: null, created_at: "", updated_at: null };

  it("sends nothing while the saved folder is being looked up, draws nothing in the panel, then asks under it", async () => {
    let release: (list: unknown[]) => void = () => {};
    getSmartFolders.mockImplementation(() => new Promise((resolve) => (release = resolve)));
    writeAppPrefs(DRIVE, { target: "sf" });
    const { container } = render(<VideoApp drive={DRIVE} />);

    await screen.findByRole("button", { name: /Target/ });
    expect(getShelves).not.toHaveBeenCalled();
    expect(getDriveFiles).not.toHaveBeenCalled();
    expect(container.querySelectorAll(".animate-pulse")).toHaveLength(0);
    expect(document.getElementById("video-app-panel")?.textContent).toBe("");
    expect(readAppPrefs(DRIVE).target).toBe("sf");

    await act(async () => release([trips]));

    await waitFor(() =>
      expect(getShelves.mock.calls.some(([, p]) => [p.tag].flat().includes("Trip"))).toBe(true),
    );
  });

  it("keeps the saved folder when the list fails, and uses the default meanwhile", async () => {
    getSmartFolders.mockRejectedValue(new Error("boom"));
    writeAppPrefs(DRIVE, { target: "sf" });
    render(<VideoApp drive={DRIVE} />);

    expect(await screen.findByText("Resume me")).toBeInTheDocument();
    expect(readAppPrefs(DRIVE).target).toBe("sf");
    expect(getShelves.mock.calls.every(([, p]) => p.tag === undefined)).toBe(true);
  });
});

describe("the count in the header", () => {
  it("shows the drive alone while the count loads, and when it fails", async () => {
    getDriveFiles.mockImplementation(async (d: string, p: Params) => {
      if (p.limit === 1) throw new Error("boom");
      return defaultFiles(d, p);
    });
    render(<VideoApp drive={DRIVE} />);

    await screen.findByText("Newest one");
    expect(screen.getByText(DRIVE)).toBeInTheDocument();
  });

  it("reads zero for a target with no videos and asks nothing", async () => {
    getSmartFolders.mockResolvedValue([
      { id: "pics", drive: DRIVE, name: "Pictures", query: "", file_type: "image", sort_by: null, sort_order: null, created_at: "", updated_at: null },
    ]);
    writeAppPrefs(DRIVE, { target: "pics" });
    render(<VideoApp drive={DRIVE} />);

    const drive = await screen.findByText(DRIVE);
    await waitFor(() => expect(drive.parentElement?.textContent).toContain("main · 0"));
    expect(getShelves).not.toHaveBeenCalled();
    expect(getDriveFiles).not.toHaveBeenCalled();
    expect(await screen.findByText("No files")).toBeInTheDocument();
  });
});
