/**
 * SPEC-CORE-211 in the reading app: Discover draws nothing while any of its three
 * shelves loads, draws them in one frame once all have settled, and draws the last
 * visits of the tab from memory on their first ready frame.
 */

import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { Profiler } from "react";

import { writeAppPrefs } from "@/lib/appPrefs";
import { ReadingApp } from "../ReadingApp";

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

import { deleteFile } from "@/lib/api";

type Params = Record<string, unknown>;
type Deferred = { promise: Promise<unknown>; resolve: (v: unknown) => void; reject: (e: unknown) => void };
function deferred(): Deferred {
  let resolve!: (v: unknown) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<unknown>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}
const never = () => new Promise<never>(() => {});

let drive = "";
let drives = 0;
function freshDrive() {
  drives += 1;
  return `reading-${drives}`;
}

function book(id: string, title: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    filename: `${title}.pdf`,
    title,
    description: "",
    drive,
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
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...extra,
  };
}

const oneShelf = (key: string, items: unknown[]) => ({
  by: "watch",
  total_shelves: 1,
  shelves: [{ key, label: "", count: items.length, items }],
});

type Kind = "cont" | "unread" | "fresh" | "count";
type Answers = Record<Kind, unknown[] | number | Error>;
const COUNT = 23;
const COUNT_TEXT = /· 23\b/;

const defaults = (): Answers => ({
  cont: [book("c1", "Resume me", { watch_progress: { position: 30, duration: 120 } })],
  unread: [book("r1", "Pick me")],
  fresh: [book("n1", "Newest one")],
  count: COUNT,
});

let answers: Answers = defaults();
let holding: Record<Kind, boolean> = { cont: false, unread: false, fresh: false, count: false };
const held: Record<Kind, Deferred[]> = { cont: [], unread: [], fresh: [], count: [] };

function wire(kind: Kind, value: unknown) {
  if (kind === "cont") return oneShelf("continue", value as unknown[]);
  if (kind === "unread") return oneShelf("unwatched", value as unknown[]);
  if (kind === "fresh") return { data: value, meta: { total: (value as unknown[]).length, page: 1, limit: 12 } };
  return { by: "all", total_shelves: 1, shelves: [{ key: "all", label: "", count: value, items: [] }] };
}

function serve(kind: Kind): Promise<unknown> {
  if (holding[kind]) {
    const d = deferred();
    held[kind].push(d);
    return d.promise;
  }
  const value = answers[kind];
  return value instanceof Error ? Promise.reject(value) : Promise.resolve(wire(kind, value));
}

function serveShelves(_d: string, p: Params) {
  if (p.by === "watch" && p.key === "continue") return serve("cont");
  if (p.by === "watch" && p.key === "unwatched") return serve("unread");
  if (p.by === "all") return serve("count");
  return Promise.resolve({ by: p.by, total_shelves: 0, shelves: [] });
}

function serveFiles(_d: string, p: Params) {
  if (p.sort === "created_at") return serve("fresh");
  return Promise.resolve({ data: [], meta: { total: 0, page: 1, limit: 12 } });
}

async function flush(rounds = 10) {
  for (let i = 0; i < rounds; i++) {
    await act(async () => {
      await new Promise((r) => setImmediate(r));
    });
  }
}

async function release(kind: Kind, value: unknown[] | number | Error) {
  await act(async () => {
    for (const d of held[kind].splice(0)) {
      if (value instanceof Error) d.reject(value);
      else d.resolve(wire(kind, value));
    }
  });
  await flush();
}

const HEADINGS = ["Continue reading", "Not read yet", "New"];
const shelves = () => HEADINGS.filter((h) => screen.queryAllByText(h).length > 0);
const pulse = () => document.querySelectorAll(".animate-pulse").length;
const countShown = () => COUNT_TEXT.test(document.body.textContent ?? "");
const titles = () =>
  ["Resume me", "Pick me", "Newest one", "Another pick", "Second newest"].filter((t) => screen.queryAllByText(t).length > 0);

type Frame = { shelves: string[]; pulse: number; count: boolean };
const blank = (f: Frame) => f.shelves.length === 0 && f.pulse === 0;

function mount() {
  const frames: Frame[] = [];
  const view = render(
    <Profiler id="reading" onRender={() => frames.push({ shelves: shelves(), pulse: pulse(), count: countShown() })}>
      <ReadingApp drive={drive} />
    </Profiler>,
  );
  return { ...view, frames };
}

async function visit(over: Partial<Answers> = {}) {
  answers = { ...defaults(), ...over };
  holding = { cont: false, unread: false, fresh: false, count: false };
  const view = mount();
  await flush();
  const drawn = { shelves: shelves(), titles: titles() };
  view.unmount();
  return drawn;
}

function holdAll() {
  holding = { cont: true, unread: true, fresh: true, count: true };
}

beforeEach(() => {
  drive = freshDrive();
  nickname = "alice";
  localStorage.clear();
  answers = defaults();
  holding = { cont: false, unread: false, fresh: false, count: false };
  for (const k of Object.keys(held) as Kind[]) held[k].length = 0;
  getShelves.mockReset().mockImplementation(serveShelves);
  getDriveFiles.mockReset().mockImplementation(serveFiles);
  getSmartFolders.mockReset().mockResolvedValue([]);
  getCollections.mockReset().mockResolvedValue([]);
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200, headers: { "content-type": "application/json" } })));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("SPEC-CORE-211 the reading app before it is ready", () => {
  it.each(["discover", "library"] as const)(
    "SPEC-CORE-211 I4 while the saved target is looked up, the %s tab panel draws nothing",
    async (face) => {
      getSmartFolders.mockImplementation(() => never());
      getCollections.mockImplementation(() => never());
      writeAppPrefs(drive, { target: "sf", face }, "reading");
      mount();
      await flush();

      expect(getShelves.mock.calls.filter(([, p]) => (p as Params).by === "watch")).toEqual([]);

      expect(screen.getByRole("button", { name: /Target/ })).toBeInTheDocument();
      expect(pulse()).toBe(0);
      expect(shelves()).toEqual([]);
    },
  );
});

describe("SPEC-CORE-211 the reading app's Discover draws once its three shelves have settled", () => {
  it.each<[Kind, string]>([
    ["cont", "Continue reading"],
    ["unread", "Not read yet"],
    ["fresh", "New"],
  ])("SPEC-CORE-211 I4 while %s loads, nothing is drawn; then all three in one frame", async (kind) => {
    holding[kind] = true;
    const view = mount();
    await flush();

    expect(shelves()).toEqual([]);
    expect(pulse()).toBe(0);
    expect(titles()).toEqual([]);

    await release(kind, defaults()[kind] as unknown[]);

    expect(shelves()).toEqual(HEADINGS);
    for (const f of view.frames) {
      expect(f.pulse, JSON.stringify(f)).toBe(0);
      expect(f.shelves.length === 0 || f.shelves.join() === HEADINGS.join(), JSON.stringify(f)).toBe(true);
    }
  });

  it("SPEC-CORE-211 I4 a failed shelf is drawn with its Retry in the same frame as the others", async () => {
    holding.cont = true;
    answers.unread = new Error("boom");
    mount();
    await flush();

    expect(screen.queryByRole("button", { name: /retry/i })).not.toBeInTheDocument();
    expect(shelves()).toEqual([]);

    await release("cont", defaults().cont as unknown[]);

    expect(screen.getByText("Resume me")).toBeInTheDocument();
    expect(screen.getByText("Newest one")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /retry/i })).toBeInTheDocument();
  });

  it("SPEC-CORE-211 I4 the header's count is not shown before Discover's first drawn frame", async () => {
    holding.fresh = true;
    const view = mount();
    await flush();

    expect(countShown()).toBe(false);
    await release("fresh", defaults().fresh as unknown[]);

    expect(countShown()).toBe(true);
    const firstDrawn = view.frames.findIndex((f) => !blank(f));
    expect(view.frames.slice(0, firstDrawn).some((f) => f.count)).toBe(false);
  });
});

describe("SPEC-CORE-211 the reading app's memory", () => {
  it("SPEC-CORE-211 I2 a revisit draws the saved shelves, the saved Not read yet sample and the count on its first ready frame", async () => {
    const saved = await visit();
    expect(saved.shelves).toEqual(HEADINGS);

    holdAll();
    mount();
    await flush();

    expect(shelves()).toEqual(HEADINGS);
    expect(titles()).toEqual(["Resume me", "Pick me", "Newest one"]);
    expect(countShown()).toBe(true);
    expect(pulse()).toBe(0);
  });

  it("SPEC-CORE-211 I2 the fresh shelves replace the saved ones in one frame once all three have settled", async () => {
    await visit();

    holdAll();
    const view = mount();
    await flush();
    const firstDrawn = view.frames.findIndex((f) => !blank(f));
    expect(firstDrawn).toBeGreaterThanOrEqual(0);

    await release("count", COUNT);
    await release("unread", [book("r2", "Another pick")]);
    await release("fresh", [book("n2", "Second newest")]);
    expect(titles()).toEqual(["Resume me", "Pick me", "Newest one"]);

    await release("cont", []);

    expect(shelves()).toEqual(["Not read yet", "New"]);
    expect(titles()).toEqual(["Another pick", "Second newest"]);
    expect(view.frames.slice(firstDrawn).filter(blank)).toEqual([]);
  });

  it("SPEC-CORE-211 I3 a visit with a failed shelf is not saved and leaves the previous entry", async () => {
    await visit();
    await visit({ unread: new Error("boom"), fresh: [book("n9", "Second newest")] });

    holdAll();
    mount();
    await flush();

    expect(titles()).toEqual(["Resume me", "Pick me", "Newest one"]);
  });

  it("SPEC-CORE-211 I3 an empty state is never drawn from memory", async () => {
    const empty = await visit({ cont: [], unread: [], fresh: [] });
    expect(empty.shelves).toEqual([]);

    holdAll();
    mount();
    await flush();

    expect(shelves()).toEqual([]);
    expect(pulse()).toBe(0);
    expect(document.body.textContent).not.toMatch(/No (files|books)/);
  });

  it("SPEC-CORE-211 I2 no entry is drawn under another nickname", async () => {
    await visit();
    holdAll();
    const alice = mount();
    await flush();
    expect(titles()).toEqual(["Resume me", "Pick me", "Newest one"]);
    alice.unmount();

    nickname = "bob";
    mount();
    await flush();
    expect(titles()).toEqual([]);
    expect(shelves()).toEqual([]);
  });

  it("SPEC-CORE-211 I3 a successful trash request removes the saved reading Discover", async () => {
    await visit();
    holdAll();
    const again = mount();
    await flush();
    expect(titles()).toEqual(["Resume me", "Pick me", "Newest one"]);
    again.unmount();

    await act(async () => {
      await deleteFile("n1");
    });

    mount();
    await flush();
    expect(shelves()).toEqual([]);
  });

  it("SPEC-CORE-211 I3 a shelf answered after a clear is not saved again", async () => {
    holding.cont = true;
    const view = mount();
    await flush();

    await act(async () => {
      await deleteFile("not-shown");
    });
    await release("cont", defaults().cont as unknown[]);
    expect(shelves()).toEqual(HEADINGS);
    view.unmount();

    holdAll();
    mount();
    await flush();
    expect(shelves()).toEqual([]);
    expect(titles()).toEqual([]);
  });
});
