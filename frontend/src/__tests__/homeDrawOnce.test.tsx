/**
 * SPEC-CORE-210: Home's body (the tile row and every shelf) is drawn once, in one
 * frame, when it is known, and the last Homes visited in the tab are drawn from
 * memory on arrival. Every Home request is held until the test answers it.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { Profiler, useState } from "react";

import { WebSocketContext } from "@/components/WebSocketProvider";
import { ProfileProvider, useProfile } from "@/components/ProfileProvider";
import type { AddonMeta } from "@/lib/addons";
import type { FileItem, WatchHistoryItem } from "@/types";
import messages from "@/messages-core/en.json";

type Deferred<T> = { promise: Promise<T>; resolve: (v: T) => void; reject: (e: unknown) => void };
function deferred<T>(): Deferred<T> {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

type Kind = "favorites" | "recent" | "continue" | "not_continue" | "inbox" | "shortcuts" | "visibility";
type Call = { kind: Kind; drive: string; answer: Deferred<unknown>; settled: boolean };

const server = vi.hoisted(() => ({ calls: [] as Call[], held: null as null | ((kind: Kind, drive: string) => Promise<unknown>) }));

function hold(kind: Kind, drive: string): Promise<unknown> {
  const answer = deferred<unknown>();
  server.calls.push({ kind, drive, answer, settled: false });
  return answer.promise;
}

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getDriveFiles: (drive: string, params: Record<string, unknown>) =>
    server.held!(params.favorite ? "favorites" : "recent", drive),
  getWatchHistory: (drive: string, _limit: number, kind: string) =>
    server.held!(kind === "continue" ? "continue" : "not_continue", drive),
  getInboxCount: (drive: string) => server.held!("inbox", drive),
  getHomeShortcuts: (drive: string) => server.held!("shortcuts", drive),
  getThumbnailUrl: (id: string) => `/api/files/${id}/thumbnail`,
}));

const catalogue = vi.hoisted(() => ({
  addons: {} as Record<string, unknown>,
  catalogueDrive: null as string | null | undefined,
  loading: false,
}));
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
vi.mock("@/components/AddonSlot", () => ({ AddonSlot: () => null }));
vi.mock("@/components/ClipboardProvider", () => ({
  useClipboard: () => ({ clipboard: null, copy: vi.fn(), cut: vi.fn(), paste: vi.fn(), clear: vi.fn(), isCut: () => false }),
}));
vi.mock("@/components/TreeToggle", () => ({ TreeToggle: () => null }));
vi.mock("@/components/TreeRefreshContext", () => ({ useTreeRefresh: () => vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useParams: () => ({}),
  useSearchParams: () => new URLSearchParams("view=home"),
  usePathname: () => "/drive/x",
}));
vi.mock("next/link", () => ({
  default: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import { DriveHome } from "@/components/DriveHome";
import {
  addPin,
  batchDelete,
  deleteCollection,
  deleteFile,
  deleteFolder,
  deleteWatchProgress,
  dismissContinueItem,
  moveFile,
  removePin,
  renameFile,
  restoreFile,
  saveWatchProgress,
  updateCollection,
  updateFile,
} from "@/lib/api";

const EMPTY_TITLE = messages.empty.noHomeActivityTitle;
const FAILED_TITLE = messages.empty.homeUnavailableTitle;

const file = (id: string, drive: string): FileItem =>
  ({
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
  }) as FileItem;

const watched = (id: string, drive: string): WatchHistoryItem =>
  ({ ...file(id, drive), watch_progress: { position: 1, duration: 10 } }) as WatchHistoryItem;

const page = (data: FileItem[]) => ({ data, meta: { total: data.length, page: 1, limit: 12 } });

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function addon(label: string, priority: number): AddonMeta {
  return {
    label,
    icon: "package",
    href: "/drive/{drive}/addons/x",
    scope: "drive",
    navigation: { label, placement: "primary", priority, icon: "notebook-pen" },
  } as AddonMeta;
}

const NOTES = { knowledge: addon("Notes", 20) };

type HomeData = {
  favorites: FileItem[] | Error;
  recent: FileItem[] | Error;
  continue: WatchHistoryItem[] | Error;
  not_continue: WatchHistoryItem[] | Error;
  inbox: number | Error;
  shortcuts: unknown[] | Error;
  hidden: string[] | Error;
};

const shortcut = (name: string) => ({ kind: "collection", id: "col000000001", name, query: null, file_type: null });

function dataFor(drive: string, over: Partial<HomeData> = {}): HomeData {
  return {
    favorites: [file(`fav-${drive}`, drive)],
    recent: [file(`new-${drive}`, drive)],
    continue: [watched(`cont-${drive}`, drive)],
    not_continue: [watched(`seen-${drive}`, drive)],
    inbox: 3,
    shortcuts: [shortcut("Trips")],
    hidden: [],
    ...over,
  };
}

function wire(kind: Kind, value: unknown): unknown {
  if (kind === "favorites" || kind === "recent") return page(value as FileItem[]);
  if (kind === "visibility") return json({ hidden: value });
  return value;
}

/** Settles every unsettled request of `kind` for `drive`. */
async function answer(kind: Kind, drive: string, value: unknown) {
  await act(async () => {
    for (const call of server.calls) {
      if (call.kind !== kind || call.drive !== drive || call.settled) continue;
      call.settled = true;
      if (value instanceof Error) call.answer.reject(value);
      else call.answer.resolve(wire(kind, value));
    }
  });
  await flush();
}

const SHELF_KINDS: Kind[] = ["favorites", "recent", "continue", "not_continue"];
const TILE_KINDS: Kind[] = ["inbox", "shortcuts", "visibility"];

async function answerKinds(drive: string, data: HomeData, kinds: Kind[]) {
  const value: Record<Kind, unknown> = {
    favorites: data.favorites,
    recent: data.recent,
    continue: data.continue,
    not_continue: data.not_continue,
    inbox: data.inbox,
    shortcuts: data.shortcuts,
    visibility: data.hidden,
  };
  for (const kind of kinds) await answer(kind, drive, value[kind]);
}

const answerShelves = (drive: string, data = dataFor(drive)) => answerKinds(drive, data, SHELF_KINDS);
const answerTiles = (drive: string, data = dataFor(drive)) => answerKinds(drive, data, TILE_KINDS);
const answerAll = async (drive: string, data = dataFor(drive)) => {
  await answerTiles(drive, data);
  await answerShelves(drive, data);
};

const pending = (kind: Kind, drive: string) =>
  server.calls.filter((c) => c.kind === kind && c.drive === drive && !c.settled).length;

async function flush(rounds = 10) {
  for (let i = 0; i < rounds; i++) {
    await act(async () => {
      await new Promise((r) => setImmediate(r));
    });
  }
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
  await flush();
}

const compact = (el: Element) => (el.textContent ?? "").replace(/\s+/g, "");

/** What Home draws below its header. */
function body() {
  const nav = screen.queryByRole("navigation", { name: "Apps" });
  return {
    tiles: nav ? within(nav).queryAllByRole("link").map(compact) : null,
    shelves: screen
      .queryAllByRole("heading")
      .filter((h) => h.tagName !== "H1")
      .map((h) => h.textContent?.trim() ?? ""),
    cards: [...new Set(screen.queryAllByText(/^Clip /).map((el) => el.textContent ?? ""))].sort(),
    pulse: document.querySelectorAll(".animate-pulse").length,
    empty: [EMPTY_TITLE, FAILED_TITLE].filter((t) => screen.queryAllByText(t).length > 0),
  };
}
type Body = ReturnType<typeof body>;

const WAITING: Body = { tiles: null, shelves: [], cards: [], pulse: 0, empty: [] };
const isWaiting = (b: Body) => JSON.stringify(b) === JSON.stringify(WAITING);

function header() {
  return {
    title: document.querySelector("h1") !== null,
    add: screen.queryByRole("button", { name: "Add" }) !== null,
  };
}

const profileHandle = { current: null as null | ReturnType<typeof useProfile> };
function ProfileHandle() {
  profileHandle.current = useProfile();
  return null;
}

function setCookie(nickname: string | null) {
  document.cookie = "lit_viewer=; path=/; max-age=0";
  if (nickname) document.cookie = `lit_viewer=${encodeURIComponent(nickname)}; path=/`;
}

function homeAt(drive: string, onRender: () => void) {
  return (
    <Profiler id="home" onRender={onRender}>
      <WebSocketContext.Provider value={{ lastEvent: null, connected: true }}>
        <DriveHome driveName={drive} />
      </WebSocketContext.Provider>
    </Profiler>
  );
}

/** A fresh provider and Home mounted together, as on a full page load. */
function mountFresh(drive: string, nickname: string | null) {
  setCookie(nickname);
  const frames: Body[] = [];
  const onRender = () => {
    frames.push(body());
  };
  const view = render(
    <ProfileProvider>
      <ProfileHandle />
      {homeAt(drive, onRender)}
    </ProfileProvider>,
  );
  return { ...view, frames };
}

/**
 * The tab: one provider for the whole test, with Home mounted and unmounted
 * inside it as a client-side navigation does.
 */
const host = {
  show: null as null | ((drive: string | null) => void),
  bump: null as null | (() => void),
  frames: [] as Body[],
  mounted: false,
};

function Host() {
  const [drive, setDrive] = useState<string | null>(null);
  const [, setTick] = useState(0);
  host.show = setDrive;
  host.bump = () => setTick((t) => t + 1);
  return (
    <ProfileProvider>
      <ProfileHandle />
      {drive !== null && homeAt(drive, () => host.frames.push(body()))}
    </ProfileProvider>
  );
}

function ensureHost(nickname: string | null) {
  if (!host.mounted) {
    setCookie(nickname);
    render(<Host />);
    host.mounted = true;
    return;
  }
  if ((profileHandle.current?.nickname ?? null) === nickname) return;
  act(() => {
    if (nickname) profileHandle.current!.setNickname(nickname);
    else profileHandle.current!.clearNickname();
  });
}

function mount(drive: string, nickname: string | null = "Alice") {
  ensureHost(nickname);
  const from = host.frames.length;
  act(() => host.show!(drive));
  return {
    get frames() {
      return host.frames.slice(from);
    },
    unmount: () => act(() => host.show!(null)),
    switchTo: (next: string) => act(() => host.show!(next)),
    rerender: () => act(() => host.bump!()),
  };
}

/** Opens Home, lets every request answer, and leaves it. */
async function visit(drive: string, nickname: string | null = "Alice", data = dataFor(drive)) {
  const view = mount(drive, nickname);
  await flush();
  await answerAll(drive, data);
  const drawn = body();
  view.unmount();
  return drawn;
}

let drives = 0;
function freshDrive(): string {
  drives += 1;
  return `home-${drives}`;
}

beforeEach(() => {
  server.calls.length = 0;
  server.held = hold;
  catalogue.addons = NOTES;
  catalogue.catalogueDrive = undefined;
  catalogue.loading = false;
  localStorage.clear();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const m = /\/drives\/([^/]+)\/entry-visibility/.exec(url);
      if (m) return hold("visibility", decodeURIComponent(m[1])) as Promise<Response>;
      return json({});
    }),
  );
});

afterEach(() => {
  cleanup();
  host.mounted = false;
  host.frames = [];
  vi.useRealTimers();
  vi.unstubAllGlobals();
  setCookie(null);
});

/** The catalogue a drive's Home sees as ready. */
function catalogueFor(drive: string) {
  catalogue.catalogueDrive = drive;
}

describe("SPEC-CORE-210 waiting: nothing below the header", () => {
  it("SPEC-CORE-210 I1 draws the header at once and nothing below it while a file row is unanswered", async () => {
    const drive = freshDrive();
    catalogueFor(drive);
    const view = mount(drive);
    await flush();
    await answerTiles(drive);
    await answer("continue", drive, []);
    await answer("not_continue", drive, []);
    await answer("favorites", drive, [file("f1", drive)]);

    expect(pending("recent", drive)).toBeGreaterThan(0);
    expect(header()).toEqual({ title: true, add: true });
    expect(body()).toEqual(WAITING);
    for (const frame of view.frames) expect(frame.pulse).toBe(0);
  });

  it("SPEC-CORE-210 I1 with a profile, waits for both watch rows even when the file rows have answered", async () => {
    const drive = freshDrive();
    catalogueFor(drive);
    const view = mount(drive, "Alice");
    await flush();
    await answerTiles(drive);
    await answer("favorites", drive, [file("f1", drive)]);
    await answer("recent", drive, [file("n1", drive)]);
    await answer("continue", drive, [watched("c1", drive)]);

    expect(pending("not_continue", drive)).toBeGreaterThan(0);
    expect(body()).toEqual(WAITING);
    expect(view.frames.every(isWaiting)).toBe(true);
  });

  it("SPEC-CORE-210 I1 with a profile cookie, no frame draws the body without the watch rows", async () => {
    const drive = freshDrive();
    catalogueFor(drive);
    const view = mountFresh(drive, "Alice");
    await flush();
    await answerTiles(drive);
    await answer("favorites", drive, [file("f1", drive)]);
    await answer("recent", drive, [file("n1", drive)]);
    await flush();

    expect(view.frames.every(isWaiting)).toBe(true);

    await answer("continue", drive, [watched("c1", drive)]);
    await answer("not_continue", drive, [watched("v1", drive)]);
    expect(body().shelves).toEqual(["Continue", "Recently Viewed", "Favorites", "Recently Added"]);
  });

  it("SPEC-CORE-210 I1 a shelf request that never answers keeps the body waiting past the tile limit", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
    const drive = freshDrive();
    catalogueFor(drive);
    mount(drive);
    await flush();
    await answerTiles(drive);
    await answer("favorites", drive, [file("f1", drive)]);
    await answer("continue", drive, []);
    await answer("not_continue", drive, []);

    await advance(5000);

    expect(body()).toEqual(WAITING);
    expect(header().title).toBe(true);
  });
});

describe("SPEC-CORE-210 drawing the body in one frame", () => {
  it("SPEC-CORE-210 I1 draws the tile row and every shelf in the same frame, with no skeleton before or after", async () => {
    const drive = freshDrive();
    catalogueFor(drive);
    const view = mount(drive, "Alice");
    await flush();
    await answerAll(drive);

    const final = body();
    expect(final.tiles).toEqual(["Library", "Video", "Reading", "Notes", "Trips", "Inbox3"]);
    expect(final.shelves).toEqual(["Continue", "Recently Viewed", "Favorites", "Recently Added"]);
    expect(final.pulse).toBe(0);
    for (const frame of view.frames) {
      expect(isWaiting(frame) || JSON.stringify(frame) === JSON.stringify(final), JSON.stringify(frame)).toBe(true);
    }
  });

  it("SPEC-CORE-210 I1 draws every shelf at once whatever order the shelf requests answer in", async () => {
    const drive = freshDrive();
    catalogueFor(drive);
    const view = mount(drive, "Alice");
    await flush();
    await answerTiles(drive);
    const data = dataFor(drive);
    await answer("not_continue", drive, data.not_continue);
    await answer("recent", drive, data.recent);
    await answer("continue", drive, data.continue);
    expect(body()).toEqual(WAITING);
    await answer("favorites", drive, data.favorites);

    const final = body();
    expect(final.shelves).toEqual(["Continue", "Recently Viewed", "Favorites", "Recently Added"]);
    const drawn = view.frames.filter((f) => !isWaiting(f));
    expect(drawn.length).toBeGreaterThan(0);
    for (const frame of drawn) expect(frame.shelves).toEqual(final.shelves);
  });

  it("SPEC-CORE-210 item 4 leaves out a shelf with no items, and never draws a skeleton", async () => {
    const drive = freshDrive();
    catalogueFor(drive);
    const view = mount(drive, "Alice");
    await flush();
    await answerAll(drive, dataFor(drive, { favorites: [], continue: [] }));

    expect(body().shelves).toEqual(["Recently Viewed", "Recently Added"]);
    for (const frame of view.frames) {
      expect(frame.pulse).toBe(0);
      expect(frame.shelves).not.toContain("Favorites");
      expect(frame.shelves).not.toContain("Continue");
    }
  });

  it("SPEC-CORE-210 I1 a tile input that answers after the shelves, within 800 ms, is in the first drawn frame", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
    const drive = freshDrive();
    catalogueFor(drive);
    const view = mount(drive, "Alice");
    await flush();
    await answer("shortcuts", drive, []);
    await answer("visibility", drive, []);
    await answerShelves(drive);
    await advance(300);
    expect(body()).toEqual(WAITING);

    await answer("inbox", drive, 4);

    const drawn = view.frames.filter((f) => !isWaiting(f));
    expect(drawn.length).toBeGreaterThan(0);
    expect(drawn[0].tiles).toContain("Inbox4");
  });

  it("SPEC-CORE-210 I1 an unanswered tile input holds the body until 800 ms after it entered waiting, and is applied when it answers", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
    const drive = freshDrive();
    catalogueFor(drive);
    mount(drive, "Alice");
    await flush();
    await answer("shortcuts", drive, []);
    await answer("visibility", drive, []);
    await answerShelves(drive);

    await advance(799);
    expect(body()).toEqual(WAITING);

    await advance(1);
    expect(body().shelves).toEqual(["Continue", "Recently Viewed", "Favorites", "Recently Added"]);
    expect(body().tiles).not.toContain("Inbox5");

    await answer("inbox", drive, 5);
    expect(body().tiles).toContain("Inbox5");
  });

  it("SPEC-CORE-210 I1 a catalogue not ready for the drive is released by the 800 ms limit, and its tiles are added when it is ready", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
    const drive = freshDrive();
    catalogue.catalogueDrive = "another-drive";
    const view = mount(drive, "Alice");
    await flush();
    await answerAll(drive);

    expect(body()).toEqual(WAITING);
    await advance(801);
    expect(body().tiles).toEqual(["Library", "Video", "Reading", "Trips", "Inbox3"]);

    catalogueFor(drive);
    view.rerender();
    await flush();
    expect(body().tiles).toEqual(["Library", "Video", "Reading", "Notes", "Trips", "Inbox3"]);
  });
});

describe("SPEC-CORE-210 a drive switch, a nickname change and Retry", () => {
  it("SPEC-CORE-210 I1 after a drive switch, never draws the previous drive's tiles or shelves", async () => {
    const a = freshDrive();
    const b = freshDrive();
    catalogueFor(a);
    const view = mount(a, "Alice");
    await flush();
    await answerAll(a, dataFor(a, { inbox: 7, shortcuts: [shortcut("OnlyOnA")] }));
    expect(body().cards).toContain(`Clip fav-${a}`);
    const before = view.frames.length;

    catalogueFor(b);
    view.switchTo(b);
    await flush();

    const after = view.frames.slice(before);
    for (const frame of after) {
      expect(frame.cards.filter((c) => c.endsWith(a))).toEqual([]);
      expect(frame.tiles ?? []).not.toContain("Inbox7");
      expect(frame.tiles ?? []).not.toContain("OnlyOnA");
    }
    expect(body()).toEqual(WAITING);

    await answerAll(b);
    expect(body().cards).toEqual([`Clip cont-${b}`, `Clip fav-${b}`, `Clip new-${b}`, `Clip seen-${b}`]);
  });

  it("SPEC-CORE-210 I1 after a nickname change, never draws the previous profile's shelves", async () => {
    const drive = freshDrive();
    catalogueFor(drive);
    const view = mount(drive, "Alice");
    await flush();
    await answerAll(drive, dataFor(drive, { continue: [watched("alice-only", drive)] }));
    expect(body().cards).toContain("Clip alice-only");
    const before = view.frames.length;

    act(() => profileHandle.current!.setNickname("Bob"));
    await flush();

    for (const frame of view.frames.slice(before)) expect(frame.cards).not.toContain("Clip alice-only");
    expect(body()).toEqual(WAITING);

    await answerAll(drive, dataFor(drive, { continue: [watched("bob-only", drive)] }));
    expect(body().cards).toContain("Clip bob-only");
    expect(body().cards).not.toContain("Clip alice-only");
  });

  it("SPEC-CORE-210 I1 clearing the nickname enters waiting and draws the body without watch rows", async () => {
    const drive = freshDrive();
    catalogueFor(drive);
    const view = mount(drive, "Alice");
    await flush();
    await answerAll(drive);
    const before = view.frames.length;

    act(() => profileHandle.current!.clearNickname());
    await flush();

    for (const frame of view.frames.slice(before)) expect(frame.shelves).not.toContain("Continue");
    expect(body()).toEqual(WAITING);
    await answerAll(drive);
    expect(body().shelves).toEqual(["Favorites", "Recently Added"]);
  });

  it("SPEC-CORE-210 I1 the home-unavailable Retry enters waiting, then draws the answered body", async () => {
    const drive = freshDrive();
    catalogueFor(drive);
    mount(drive, "Alice");
    await flush();
    const down = new Error("down");
    await answerAll(drive, dataFor(drive, { favorites: down, recent: down, continue: down, not_continue: down }));
    expect(body().empty).toEqual([FAILED_TITLE]);

    fireEvent.click(screen.getByRole("button", { name: messages.errors.tryAgain }));
    await flush();

    expect(body()).toEqual(WAITING);
    await answerAll(drive);
    expect(body().shelves).toEqual(["Continue", "Recently Viewed", "Favorites", "Recently Added"]);
  });

  it("SPEC-CORE-210 item 2 a failed file row without memory counts as answered, and the rest is drawn in one frame", async () => {
    const drive = freshDrive();
    catalogueFor(drive);
    const view = mount(drive, "Alice");
    await flush();
    await answerAll(drive, dataFor(drive, { favorites: new Error("down") }));

    const final = body();
    expect(final.shelves).toEqual(["Continue", "Recently Viewed", "Recently Added"]);
    expect(final.empty).toEqual([]);
    for (const frame of view.frames) {
      expect(isWaiting(frame) || JSON.stringify(frame) === JSON.stringify(final), JSON.stringify(frame)).toBe(true);
    }
  });
});

describe("SPEC-CORE-210 memory: drawn on arrival, then updated in place", () => {
  it("SPEC-CORE-210 I2 a revisit draws the saved tiles and shelves before any answer", async () => {
    const drive = freshDrive();
    catalogueFor(drive);
    const saved = await visit(drive, "Alice");
    catalogue.catalogueDrive = undefined;

    const view = mount(drive, "Alice");

    expect(body()).toEqual(saved);
    expect(saved.tiles).toEqual(["Library", "Video", "Reading", "Notes", "Trips", "Inbox3"]);
    await flush();
    expect(view.frames.length).toBeGreaterThan(0);
    expect(view.frames.filter(isWaiting)).toEqual([]);
  });

  it("SPEC-CORE-210 I2 fresh answers replace what they cover in place, piece by piece, and the body never empties", async () => {
    const drive = freshDrive();
    catalogueFor(drive);
    await visit(drive, "Alice");

    const view = mount(drive, "Alice");
    await flush();
    await answer("favorites", drive, [file("fav2", drive)]);
    await answer("recent", drive, [file("new2", drive)]);
    expect(body().cards).toEqual([`Clip cont-${drive}`, "Clip fav2", "Clip new2", `Clip seen-${drive}`]);

    await answer("continue", drive, [watched("cont2", drive)]);
    await answer("not_continue", drive, [watched("seen2", drive)]);
    expect(body().cards).toEqual(["Clip cont2", "Clip fav2", "Clip new2", "Clip seen2"]);

    await answer("inbox", drive, 9);
    expect(body().tiles).toContain("Inbox9");
    expect(view.frames.some(isWaiting)).toBe(false);
  });

  it("SPEC-CORE-210 I2 a failed answer after a memory draw leaves what it would have replaced", async () => {
    const drive = freshDrive();
    catalogueFor(drive);
    const saved = await visit(drive, "Alice", dataFor(drive, { hidden: ["video"] }));
    expect(saved.tiles).not.toContain("Video");

    mount(drive, "Alice");
    await flush();
    const down = new Error("down");
    await answerAll(drive, {
      favorites: down,
      recent: down,
      continue: down,
      not_continue: down,
      inbox: down,
      shortcuts: down,
      hidden: down,
    });

    expect(body()).toEqual(saved);
  });

  it("SPEC-CORE-210 I2 no entry is drawn under another nickname or another drive", async () => {
    const drive = freshDrive();
    const other = freshDrive();
    catalogueFor(drive);
    await visit(drive, "Alice");
    const alice = mount(drive, "Alice");
    expect(body().cards).toContain(`Clip fav-${drive}`);
    alice.unmount();

    const bob = mount(drive, "Bob");
    expect(body()).toEqual(WAITING);
    bob.unmount();

    const anonymous = mount(drive, null);
    expect(body()).toEqual(WAITING);
    anonymous.unmount();

    mount(other, "Alice");
    expect(body()).toEqual(WAITING);
  });

  it("SPEC-CORE-210 I2 a drive switch to a drive in memory draws that drive's entry at once", async () => {
    const a = freshDrive();
    const b = freshDrive();
    catalogueFor(b);
    const savedB = await visit(b, "Alice");
    catalogueFor(a);
    const view = mount(a, "Alice");
    await flush();
    await answerAll(a);

    view.switchTo(b);

    expect(body().cards).toEqual(savedB.cards);
    expect(body().shelves).toEqual(savedB.shelves);
  });

  it("SPEC-CORE-210 I3 a body with a failed core request is not saved and leaves the previous entry", async () => {
    const drive = freshDrive();
    catalogueFor(drive);
    const first = await visit(drive, "Alice");
    await visit(drive, "Alice", dataFor(drive, { favorites: new Error("down"), recent: [file("other", drive)] }));

    mount(drive, "Alice");

    expect(body().cards).toEqual(first.cards);
  });

  it("SPEC-CORE-210 I3 a body with a failed core request and no earlier entry leaves nothing to draw", async () => {
    const drive = freshDrive();
    catalogueFor(drive);
    await visit(drive, "Alice", dataFor(drive, { not_continue: new Error("down") }));

    mount(drive, "Alice");

    expect(body()).toEqual(WAITING);
  });

  it("SPEC-CORE-210 I3 home-unavailable is never saved", async () => {
    const drive = freshDrive();
    catalogueFor(drive);
    const down = new Error("down");
    const drawn = await visit(drive, "Alice", dataFor(drive, { favorites: down, recent: down, continue: down, not_continue: down }));
    expect(drawn.empty).toEqual([FAILED_TITLE]);

    mount(drive, "Alice");

    expect(body()).toEqual(WAITING);
  });

  it("SPEC-CORE-210 I3 no-home-activity is saved and drawn from memory", async () => {
    const drive = freshDrive();
    catalogueFor(drive);
    await visit(drive, "Alice", dataFor(drive, { favorites: [], recent: [], continue: [], not_continue: [] }));

    mount(drive, "Alice");

    expect(body().empty).toEqual([EMPTY_TITLE]);
  });

  it("SPEC-CORE-210 I3 a body is saved again when it changes, so the next visit draws the newer content", async () => {
    const drive = freshDrive();
    catalogueFor(drive);
    await visit(drive, "Alice");

    const again = mount(drive, "Alice");
    await flush();
    await answerAll(drive, dataFor(drive, { favorites: [file("fav-newer", drive)] }));
    again.unmount();

    mount(drive, "Alice");
    expect(body().cards).toContain("Clip fav-newer");
  });

  it("SPEC-CORE-210 I3 a tile input unanswered at the save keeps the previous entry's value", async () => {
    const drive = freshDrive();
    catalogueFor(drive);
    await visit(drive, "Alice", dataFor(drive, { inbox: 3, shortcuts: [shortcut("Trips")] }));

    const again = mount(drive, "Alice");
    await flush();
    await answerShelves(drive, dataFor(drive, { favorites: [file("fav-second", drive)] }));
    expect(pending("inbox", drive)).toBeGreaterThan(0);
    again.unmount();

    mount(drive, "Alice");
    expect(body().cards).toContain("Clip fav-second");
    expect(body().tiles).toContain("Inbox3");
    expect(body().tiles).toContain("Trips");
  });

  it("SPEC-CORE-210 I3 a tile input that failed at the save keeps the previous entry's value", async () => {
    const drive = freshDrive();
    catalogueFor(drive);
    await visit(drive, "Alice", dataFor(drive, { inbox: 3 }));
    await visit(drive, "Alice", dataFor(drive, { inbox: new Error("down"), shortcuts: new Error("down") }));

    mount(drive, "Alice");
    expect(body().tiles).toContain("Inbox3");
    expect(body().tiles).toContain("Trips");
  });

  it("SPEC-CORE-210 I3 with no previous entry, unanswered tile inputs are saved as an empty Inbox, no shortcuts and unknown hidden keys", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
    const drive = freshDrive();
    catalogueFor(drive);
    const first = mount(drive, "Alice");
    await flush();
    await answerShelves(drive);
    await advance(801);
    expect(body().shelves.length).toBeGreaterThan(0);
    first.unmount();

    mount(drive, "Alice");
    expect(body().cards).toContain(`Clip fav-${drive}`);
    expect(body().tiles).toEqual(["Library"]);

    await answer("visibility", drive, []);
    expect(body().tiles).toEqual(expect.arrayContaining(["Library", "Video", "Reading", "Notes"]));
  });
});

describe("SPEC-CORE-210 memory limits", () => {
  it("SPEC-CORE-210 I2 keeps the 8 most recently saved keys and drops the least recently saved", async () => {
    const keys = Array.from({ length: 9 }, () => freshDrive());
    for (const key of keys) {
      catalogueFor(key);
      await visit(key, "Alice");
    }

    for (const key of keys.slice(1)) {
      catalogueFor(key);
      const view = mount(key, "Alice");
      expect(body().cards, key).toContain(`Clip fav-${key}`);
      view.unmount();
    }

    catalogueFor(keys[0]);
    mount(keys[0], "Alice");
    expect(body()).toEqual(WAITING);
  });

  it("SPEC-CORE-210 I2 draws an entry saved exactly 2 hours ago and never one saved longer ago", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const t0 = new Date("2026-12-16T09:00:00Z").getTime();
    vi.setSystemTime(t0);
    const a = freshDrive();
    const b = freshDrive();
    catalogueFor(a);
    await visit(a, "Alice");
    catalogueFor(b);
    await visit(b, "Alice");

    vi.setSystemTime(t0 + 2 * 60 * 60 * 1000);
    catalogueFor(a);
    const kept = mount(a, "Alice");
    expect(body().cards).toContain(`Clip fav-${a}`);
    kept.unmount();

    vi.setSystemTime(t0 + 2 * 60 * 60 * 1000 + 1);
    catalogueFor(b);
    mount(b, "Alice");
    expect(body()).toEqual(WAITING);
  });
});

describe("SPEC-CORE-210 keeping memory current", () => {
  it.each<[string, (drive: string) => Promise<unknown>]>([
    ["moving a file to the trash", () => deleteFile("f1")],
    ["moving files to the trash in bulk", () => batchDelete(["f1", "f2"])],
    ["moving a folder to the trash", (drive) => deleteFolder(drive, "shows")],
    ["restoring a file from the trash", () => restoreFile("f1")],
    ["renaming a file", () => renameFile("f1", "renamed.mp4")],
    ["moving a file", () => moveFile("f1", "elsewhere")],
    ["setting aside a Continue item", () => dismissContinueItem("f1")],
    ["removing a watch-history row", () => deleteWatchProgress("f1")],
    ["deleting a collection", (drive) => deleteCollection(drive, "c1")],
    ["renaming a collection", (drive) => updateCollection(drive, "c1", { name: "Renamed" })],
    ["pinning a folder", (drive) => addPin(drive, "shows")],
    ["unpinning a folder", (drive) => removePin(drive, "shows")],
  ])("SPEC-CORE-210 I3 every saved Home is gone after %s succeeds", async (_, mutate) => {
    const drive = freshDrive();
    const other = freshDrive();
    catalogueFor(drive);
    await visit(drive, "Alice");
    catalogueFor(other);
    await visit(other, "Alice");
    const before = mount(other, "Alice");
    expect(body().cards).toContain(`Clip fav-${other}`);
    before.unmount();

    await act(async () => {
      await mutate(drive);
    });

    catalogueFor(drive);
    const first = mount(drive, "Alice");
    expect(body()).toEqual(WAITING);
    first.unmount();
    catalogueFor(other);
    mount(other, "Alice");
    expect(body()).toEqual(WAITING);
  });

  it("SPEC-CORE-210 I3 a mutation the server refuses leaves the saved Home", async () => {
    const drive = freshDrive();
    catalogueFor(drive);
    await visit(drive, "Alice");
    vi.stubGlobal("fetch", vi.fn(async () => json({ detail: "no" }, 500)));

    await act(async () => {
      await deleteFile("f1").catch(() => {});
    });

    mount(drive, "Alice");
    expect(body().cards).toContain(`Clip fav-${drive}`);
  });

  it.each<[string, () => Promise<unknown>]>([
    ["a playback progress save", () => saveWatchProgress("f1", 30, 120)],
    ["a tag edit", () => updateFile("f1", { tags: ["trip"] } as never)],
  ])("SPEC-CORE-210 I3 a saved Home is still drawn after %s", async (_, mutate) => {
    const drive = freshDrive();
    catalogueFor(drive);
    await visit(drive, "Alice");

    await act(async () => {
      await mutate();
    });

    mount(drive, "Alice");
    expect(body().cards).toContain(`Clip fav-${drive}`);
  });
});
