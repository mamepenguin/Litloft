/**
 * The Reading app's Discover face: the three shelves, their destinations,
 * the profile's effect, and the empty states.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import { writeAppPrefs } from "@/lib/appPrefs";
import { ReadingApp } from "../ReadingApp";

const DRIVE = "main";
let nickname: string | null = "alice";

vi.mock("next/navigation", () => ({
  usePathname: () => "/drive/main/apps/reading",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));

vi.mock("@/components/ProfileProvider", () => ({
  useProfile: () => ({ nickname, setNickname: vi.fn(), clearNickname: vi.fn() }),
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

function book(id: string, title: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    filename: `${title}.pdf`,
    title,
    description: "",
    drive: DRIVE,
    folder_path: "Books",
    file_type: "document",
    mime_type: "application/pdf",
    thumbnail_url: "",
    has_thumbnail: true,
    file_size: 1,
    duration: null,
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
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...extra,
  };
}

function oneShelf(key: string, items: unknown[]) {
  return {
    by: "watch",
    total_shelves: 1,
    shelves: [{ key, label: "", count: items.length, items }],
  };
}

function smartFolder(id: string, name: string, query: string) {
  return {
    id,
    drive: DRIVE,
    name,
    query,
    file_type: null,
    sort_by: null,
    sort_order: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: null,
  };
}

function defaultShelves(_drive: string, params: Params) {
  if (params.by === "watch" && params.key === "continue") {
    return oneShelf("continue", [
      book("c1", "Resume me", { watch_progress: { position: 30, duration: 120 } }),
    ]);
  }
  if (params.by === "watch" && params.key === "unwatched") {
    return oneShelf("unwatched", [book("r1", "Pick me")]);
  }
  if (params.by === "all") {
    return {
      by: "all",
      total_shelves: 1,
      shelves: [{ key: "all", label: "", count: 3, items: [] }],
    };
  }
  if (params.by === "folder") {
    return {
      by: "folder",
      base: "Books",
      total_shelves: 1,
      shelves: [{ key: "Books/Novels", label: "Novels", count: 3, items: [] }],
    };
  }
  return { by: params.by, total_shelves: 0, shelves: [] };
}

function defaultFiles(_drive: string, params: Params) {
  const title = params.sort === "random" ? "Random pick" : "Newest one";
  return {
    data: [book("n1", title)],
    meta: { total: 1, page: 1, limit: Number(params.limit) || 12 },
  };
}

function shelfCalls(match: Params) {
  return getShelves.mock.calls.filter(([, params]) =>
    Object.entries(match).every(([key, value]) => (params as Params)[key] === value),
  );
}

beforeEach(() => {
  nickname = "alice";
  localStorage.clear();
  getShelves.mockReset().mockImplementation(async (d, p) => defaultShelves(d, p));
  getDriveFiles.mockReset().mockImplementation(async (d, p) => defaultFiles(d, p));
  getSmartFolders.mockReset().mockResolvedValue([]);
  getCollections.mockReset().mockResolvedValue([]);
});

describe("SPEC-CORE-061 I17 Discover's three shelves", () => {
  it("asks for Continue, Not read yet and New under the book target, with no path", async () => {
    render(<ReadingApp drive={DRIVE} />);
    await screen.findByText("Resume me");

    const continueCall = shelfCalls({ by: "watch", key: "continue" })[0][1] as Params;
    expect(continueCall).toMatchObject({
      sort: "last_played",
      per_shelf: 12,
      type: ["pdf", "epub", "archive"],
    });
    expect(continueCall).not.toHaveProperty("path");

    const notRead = shelfCalls({ by: "watch", key: "unwatched" })[0][1] as Params;
    expect(notRead).toMatchObject({
      sort: "random",
      per_shelf: 12,
      type: ["pdf", "epub", "archive"],
    });
    expect(notRead).not.toHaveProperty("path");

    const fresh = getDriveFiles.mock.calls
      .map(([, params]) => params as Params)
      .find((params) => params.sort === "created_at");
    expect(fresh).toMatchObject({
      order: "desc",
      limit: 12,
      type: ["pdf", "epub", "archive"],
    });
    expect(fresh).not.toHaveProperty("path");
  });

  it("draws the three shelves and a progress bar on Continue alone", async () => {
    render(<ReadingApp drive={DRIVE} />);
    await screen.findByText("Resume me");

    for (const heading of ["Continue reading", "Not read yet", "New"]) {
      expect(screen.getByText(heading)).toBeInTheDocument();
    }
    const bars = screen.getAllByTestId("progress-fill");
    expect(bars).toHaveLength(1);
    expect(bars[0]).toHaveStyle({ width: "25%" });
  });

  it("does not draw a shelf with no books", async () => {
    getShelves.mockImplementation(async (d, params: Params) =>
      params.by === "watch" && params.key === "continue"
        ? oneShelf("continue", [])
        : defaultShelves(d, params),
    );
    render(<ReadingApp drive={DRIVE} />);
    await screen.findByText("Pick me");

    expect(screen.queryByText("Continue reading")).not.toBeInTheDocument();
    expect(screen.getByText("Not read yet")).toBeInTheDocument();
  });

  it("draws no Continue and no watch request without a profile", async () => {
    nickname = null;
    render(<ReadingApp drive={DRIVE} />);
    await screen.findByText("Random pick");

    expect(shelfCalls({ by: "watch" })).toHaveLength(0);
    expect(screen.queryByText("Continue reading")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "See all: Not read yet" })).not.toBeInTheDocument();
  });

  it("sends the listing's random sample without a profile", async () => {
    nickname = null;
    render(<ReadingApp drive={DRIVE} />);
    await screen.findByText("Random pick");

    const random = getDriveFiles.mock.calls
      .map(([, params]) => params as Params)
      .find((params) => params.sort === "random");
    expect(random).toMatchObject({ limit: 12, type: ["pdf", "epub", "archive"] });
    expect(random).not.toHaveProperty("path");
    expect(screen.getByRole("link", { name: "See all: New" })).toBeInTheDocument();
  });
});

describe("Discover's See all destinations", () => {
  it("links each shelf to its page", async () => {
    render(<ReadingApp drive={DRIVE} />);
    await screen.findByText("Resume me");

    expect(screen.getByRole("link", { name: "See all: Continue reading" })).toHaveAttribute(
      "href",
      `/drive/${DRIVE}/apps/reading/shelf?by=watch&key=continue&from=discover`,
    );
    expect(screen.getByRole("link", { name: "See all: Not read yet" })).toHaveAttribute(
      "href",
      `/drive/${DRIVE}/apps/reading/shelf?by=watch&key=unwatched&from=discover`,
    );
    expect(screen.getByRole("link", { name: "See all: New" })).toHaveAttribute(
      "href",
      `/drive/${DRIVE}/apps/reading/shelf?by=all&key=all&from=discover`,
    );
  });
});

describe("Discover's empty states", () => {
  it("says No books when every shelf is empty", async () => {
    getShelves.mockImplementation(async (_d, params: Params) =>
      oneShelf(String(params.key), []),
    );
    getDriveFiles.mockImplementation(async () => ({
      data: [],
      meta: { total: 0, page: 1, limit: 12 },
    }));
    render(<ReadingApp drive={DRIVE} />);

    expect(await screen.findByText("No books")).toBeInTheDocument();
  });

  it("says the target cannot be used and sends no request when the kinds miss", async () => {
    writeAppPrefs(DRIVE, { target: "sf-image" }, "reading");
    getSmartFolders.mockResolvedValue([smartFolder("sf-image", "Pictures", "type:image")]);
    render(<ReadingApp drive={DRIVE} />);

    expect(await screen.findByText("This target cannot be used")).toBeInTheDocument();
    expect(getShelves).not.toHaveBeenCalled();
    expect(getDriveFiles).not.toHaveBeenCalled();
  });
});

describe("Discover waits for each input", () => {
  type Kind = "cont" | "unread" | "fresh";
  const deferred = <T,>() => {
    let resolve!: (value: T) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  };
  const countShown = (n: number) => new RegExp(`· ${n}\\b`).test(document.body.textContent ?? "");
  const panelText = () => document.getElementById("reading-app-panel")?.textContent ?? "";

  it.each<[Kind, string]>([
    ["cont", "Continue reading"],
    ["unread", "Not read yet"],
    ["fresh", "New"],
  ])("Retry on a failed %s shelf puts only that shelf into its loading block", async (kind, heading) => {
    const pending = deferred<unknown>();
    let calls = 0;
    getShelves.mockImplementation(async (d, p: Params) => {
      const watched =
        (kind === "cont" && p.by === "watch" && p.key === "continue") ||
        (kind === "unread" && p.by === "watch" && p.key === "unwatched");
      if (watched) {
        calls += 1;
        if (calls === 1) throw new Error("boom");
        return pending.promise;
      }
      return defaultShelves(d, p);
    });
    getDriveFiles.mockImplementation(async (d, p: Params) => {
      if (kind === "fresh" && p.sort === "created_at") {
        calls += 1;
        if (calls === 1) throw new Error("boom");
        return pending.promise;
      }
      return defaultFiles(d, p);
    });
    render(<ReadingApp drive={DRIVE} />);
    const retry = await screen.findByRole("button", { name: /retry/i });
    expect(screen.getByText("Continue reading")).toBeInTheDocument();
    expect(screen.getByText("Not read yet")).toBeInTheDocument();
    expect(screen.getByText("New")).toBeInTheDocument();
    expect(countShown(3)).toBe(true);

    fireEvent.click(retry);
    await act(async () => {
      await new Promise((r) => setImmediate(r));
    });
    const loading = [...document.querySelectorAll("section")].filter(
      (section) => section.querySelector(".animate-pulse") !== null,
    );
    expect(loading).toHaveLength(1);
    expect(loading[0].querySelector("h1, h2, h3, h4, h5, h6")?.textContent).toBe(heading);
    expect(countShown(3)).toBe(true);
    if (kind !== "cont") expect(screen.getByText("Resume me")).toBeInTheDocument();
    if (kind !== "unread") expect(screen.getByText("Pick me")).toBeInTheDocument();
    if (kind !== "fresh") expect(screen.getByText("Newest one")).toBeInTheDocument();

    await act(async () => {
      pending.resolve(
        kind === "cont"
          ? oneShelf("continue", [book("c1", "Resume me", { watch_progress: { position: 30, duration: 120 } })])
          : kind === "unread"
            ? oneShelf("unwatched", [book("r1", "Pick me")])
            : { data: [book("n1", "Newest one")], meta: { total: 1, page: 1, limit: 12 } },
      );
    });
    await waitFor(() =>
      expect(document.querySelectorAll("section .animate-pulse")).toHaveLength(0),
    );
    expect(screen.getByText("Resume me")).toBeInTheDocument();
    expect(screen.getByText("Pick me")).toBeInTheDocument();
    expect(screen.getByText("Newest one")).toBeInTheDocument();
  });

  it("draws the shelves without the count while it loads, then shows the count when it answers", async () => {
    const count = deferred<unknown>();
    getShelves.mockImplementation((d, p: Params) =>
      p.by === "all" ? count.promise : Promise.resolve(defaultShelves(d, p)),
    );
    render(<ReadingApp drive={DRIVE} />);
    expect(await screen.findByText("Resume me")).toBeInTheDocument();
    expect(screen.getByText("Newest one")).toBeInTheDocument();
    expect(countShown(23)).toBe(false);

    await act(async () => {
      count.resolve({
        by: "all",
        total_shelves: 1,
        shelves: [{ key: "all", label: "", count: 23, items: [] }],
      });
    });
    await waitFor(() => expect(countShown(23)).toBe(true));
  });

  it("hides the old shelves and count while a target change refetches, then draws the new target and count", async () => {
    getSmartFolders.mockResolvedValue([
      {
        id: "sf-trips",
        drive: DRIVE,
        name: "Trips",
        query: "tag:Trip",
        file_type: null,
        sort_by: null,
        sort_order: null,
        created_at: "2026-01-01T00:00:00Z",
        updated_at: null,
      },
    ]);
    const tripContinue = deferred<unknown>();
    getShelves.mockImplementation((d, p: Params) =>
      p.by === "watch" && p.key === "continue" && p.tag !== undefined
        ? tripContinue.promise
        : Promise.resolve(defaultShelves(d, p)),
    );
    render(<ReadingApp drive={DRIVE} />);
    expect(await screen.findByText("Resume me")).toBeInTheDocument();
    expect(countShown(3)).toBe(true);

    fireEvent.click(await screen.findByRole("button", { name: /Target/ }));
    fireEvent.click(await screen.findByText("Trips"));
    await act(async () => {
      await new Promise((r) => setImmediate(r));
    });

    expect(screen.queryByText("Resume me")).not.toBeInTheDocument();
    expect(screen.queryByText("Pick me")).not.toBeInTheDocument();
    expect(screen.queryByText("Newest one")).not.toBeInTheDocument();
    expect(panelText()).toBe("");
    expect(countShown(3)).toBe(false);

    await act(async () => {
      tripContinue.resolve(oneShelf("continue", [book("c2", "Resume me", { watch_progress: { position: 30, duration: 120 } })]));
    });
    expect(await screen.findByText("Resume me")).toBeInTheDocument();
    expect(screen.getByText("Pick me")).toBeInTheDocument();
    expect(countShown(3)).toBe(true);
  });

  it("leaves the count off when it fails, and keeps the saved count when a memory visit's fresh count fails", async () => {
    const first = render(<ReadingApp drive={DRIVE} />);
    expect(await screen.findByText("Resume me")).toBeInTheDocument();
    expect(countShown(3)).toBe(true);
    first.unmount();

    getShelves.mockImplementation((d, p: Params) =>
      p.by === "all" ? Promise.reject(new Error("boom")) : Promise.resolve(defaultShelves(d, p)),
    );
    render(<ReadingApp drive={DRIVE} />);
    expect(await screen.findByText("Resume me")).toBeInTheDocument();
    expect(countShown(3)).toBe(true);

    cleanup();
    render(<ReadingApp drive="other" />);
    expect(await screen.findByText("Resume me")).toBeInTheDocument();
    expect(/· \d/.test(document.body.textContent ?? "")).toBe(false);
  });
});

describe("I12b an unusable smart folder", () => {
  it("is listed disabled and cannot be chosen", async () => {
    getSmartFolders.mockResolvedValue([smartFolder("sf-length", "Long books", "duration:>1h")]);
    render(<ReadingApp drive={DRIVE} />);
    await screen.findByText("Resume me");

    fireEvent.click(screen.getByRole("button", { name: /Target/ }));
    const row = await screen.findByRole("menuitemradio", { name: "Long books" });
    expect(row).toBeDisabled();
  });
});
