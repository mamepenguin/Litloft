/**
 * SPEC-CORE-211 in the video app: Discover draws no skeleton, draws its shelves in
 * one frame once every position has settled, and draws the last visits of the tab
 * from memory on their first ready frame.
 *
 * The clock is fake so the provider deadline is exact; `setImmediate` stays real so
 * module loads and mocked requests finish inside `flush()`.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Profiler } from "react";
import { existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve, dirname } from "node:path";

import { writeAppPrefs } from "@/lib/appPrefs";
import { VideoApp } from "../VideoApp";
import {
  PICKUP,
  SKELETON,
  advance,
  continueAnswer,
  deferred,
  filesAnswer,
  flush,
  freshDrive,
  item,
  layout,
  never,
  restrictAnswer,
  restricting,
  shelfCards,
  title,
  useFakeClock,
  type Entry,
  type Params,
  type Provider,
} from "./discoverHarness";

vi.mock("@/lib/cardGrid", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/cardGrid")>()),
  useCardColumns: () => ({ ref: () => {}, columns: 24 }),
}));

const { catalogue, intel, media } = vi.hoisted(() => ({
  catalogue: {
    loading: false,
    catalogueDrive: "" as string | null | undefined,
    slots: {} as Record<string, Entry[]>,
  },
  intel: {} as Record<string, unknown>,
  media: {} as Record<string, unknown>,
}));

vi.mock("@/components/AddonSlotsProvider", () => ({
  useAddonSlots: () => {
    const slots = Object.fromEntries(
      Object.entries(catalogue.slots).map(([slot, entries]) => [slot, entries.map((e) => ({ ...e }))]),
    );
    return {
      addons: {},
      catalogueDrive: catalogue.catalogueDrive,
      slots,
      loading: catalogue.loading,
      getSlotEntries: (id: string) => slots[id] ?? [],
      hasSlot: (id: string) => (slots[id] ?? []).length > 0,
    };
  },
  useAddonStatus: () => ({ features: {} }),
}));

vi.mock("@/addons/intelligence/slots.ts", () => ({ slotComponents: {}, slotProviders: intel }));
vi.mock("@/addons/media_import/slots.ts", () => ({ slotComponents: {}, slotProviders: media }));
vi.mock("@/addons/knowledge/slots.ts", () => ({ slotComponents: {} }));

let nickname: string | null = "alice";

vi.mock("next/navigation", () => ({
  usePathname: () => "/drive/d/apps/video",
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

import { deleteFile, saveWatchProgress } from "@/lib/api";

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const addonsLinked = ["intelligence", "media_import", "knowledge"].every((name) => {
  const dir = resolve(SRC, "addons", name);
  return existsSync(dir) && readdirSync(dir).length > 0;
});

const COUNT = 37;
const COUNT_TEXT = /· 37\b/;

let drive = "";
let unmatched = new Set<string>();

const isContinue = (p: Params) => p.by === "watch" && p.key === "continue";
const isNew = (p: Params) => p.sort === "created_at";
const isCount = (p: Params) => p.limit === 1;

/** What one visit answers: Continue, New and the header's count. */
type Answers = { cont: unknown[] | Error; fresh: unknown[] | Error; count: number | Error };
const defaults = (): Answers => ({
  cont: [item("c1", "Resume me", drive)],
  fresh: [item("n1", "Newest one", drive)],
  count: COUNT,
});

/** Requests the test holds; each kind is answered by `release`. */
const held = { cont: [] as ReturnType<typeof deferred<unknown>>[], fresh: [] as ReturnType<typeof deferred<unknown>>[], count: [] as ReturnType<typeof deferred<unknown>>[] };
let holding = { cont: false, fresh: false, count: false };
let answers: Answers = defaults();

function settle<T>(value: T | Error): Promise<T> {
  return value instanceof Error ? Promise.reject(value) : Promise.resolve(value);
}

function serveShelves(_d: string, p: Params) {
  if (p.ids !== undefined) return Promise.resolve(restrictAnswer(p, unmatched));
  if (isContinue(p)) {
    if (holding.cont) {
      const d = deferred<unknown>();
      held.cont.push(d);
      return d.promise;
    }
    return settle(answers.cont).then((items) => continueAnswer(items as unknown[]));
  }
  return Promise.resolve({ by: p.by, total_shelves: 0, base: "", shelves: [] });
}

function serveFiles(_d: string, p: Params) {
  if (isCount(p)) {
    if (holding.count) {
      const d = deferred<unknown>();
      held.count.push(d);
      return d.promise;
    }
    return settle(answers.count).then((total) => ({ data: [], meta: { total, page: 1, limit: 1 } }));
  }
  if (isNew(p)) {
    if (holding.fresh) {
      const d = deferred<unknown>();
      held.fresh.push(d);
      return d.promise;
    }
    return settle(answers.fresh).then((items) => filesAnswer(items as unknown[]));
  }
  return Promise.resolve(filesAnswer([]));
}

async function release(kind: keyof typeof held, value: unknown[] | number | Error) {
  await act(async () => {
    for (const d of held[kind].splice(0)) {
      if (value instanceof Error) d.reject(value);
      else if (kind === "cont") d.resolve(continueAnswer(value as unknown[]));
      else if (kind === "fresh") d.resolve(filesAnswer(value as unknown[]));
      else d.resolve({ data: [], meta: { total: value, page: 1, limit: 1 } });
    }
  });
  await flush();
}

function declare(slots: { recommended?: Entry[]; shelves?: Entry[] }) {
  catalogue.slots = {
    ...(slots.recommended ? { "video-discover-recommended": slots.recommended } : {}),
    ...(slots.shelves ? { "video-discover-shelves": slots.shelves } : {}),
  };
}

const countShown = () => COUNT_TEXT.test(document.body.textContent ?? "");
const emptyShown = () => screen.queryAllByText("No files").length > 0;

type Frame = { shelves: string[]; pulse: number; empty: boolean; count: boolean };
const frame = (): Frame => ({
  shelves: layout(),
  pulse: document.querySelectorAll(".animate-pulse").length,
  empty: emptyShown(),
  count: countShown(),
});
const blank = (f: Frame) => f.shelves.length === 0 && f.pulse === 0 && !f.empty;

function mount(target = drive) {
  const frames: Frame[] = [];
  const onRender = () => {
    frames.push(frame());
  };
  const view = render(
    <Profiler id="video" onRender={onRender}>
      <VideoApp drive={target} />
    </Profiler>,
  );
  return {
    ...view,
    frames,
    again: () =>
      view.rerender(
        <Profiler id="video" onRender={onRender}>
          <VideoApp drive={target} />
        </Profiler>,
      ),
  };
}

/** Opens the app, lets Discover settle and leaves it. */
async function visit(over: Partial<Answers> = {}) {
  answers = { ...defaults(), ...over };
  holding = { cont: false, fresh: false, count: false };
  const view = mount();
  await flush();
  const drawn = { shelves: layout(), cont: shelfCards("Continue"), fresh: shelfCards("New"), count: countShown() };
  view.unmount();
  return drawn;
}

/** Holds every core request, so whatever is drawn comes from memory. */
function holdAll() {
  holding = { cont: true, fresh: true, count: true };
}

beforeEach(() => {
  useFakeClock();
  drive = freshDrive();
  nickname = "alice";
  localStorage.clear();
  unmatched = new Set();
  catalogue.loading = false;
  catalogue.catalogueDrive = drive;
  catalogue.slots = {};
  for (const k of Object.keys(intel)) delete intel[k];
  for (const k of Object.keys(media)) delete media[k];
  held.cont.length = 0;
  held.fresh.length = 0;
  held.count.length = 0;
  holding = { cont: false, fresh: false, count: false };
  answers = defaults();
  getShelves.mockReset().mockImplementation(serveShelves);
  getDriveFiles.mockReset().mockImplementation(serveFiles);
  getSmartFolders.mockReset().mockResolvedValue([]);
  getCollections.mockReset().mockResolvedValue([]);
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200, headers: { "content-type": "application/json" } })));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("SPEC-CORE-211 the app before it is ready", () => {
  it.each(["discover", "library"] as const)(
    "SPEC-CORE-211 I4 while the saved target is looked up, the %s tab panel draws nothing",
    async (face) => {
      getSmartFolders.mockImplementation(() => never());
      getCollections.mockImplementation(() => never());
      writeAppPrefs(drive, { target: "sf", face });
      mount();
      await flush();

      expect(getShelves).not.toHaveBeenCalled();

      expect(screen.getByRole("button", { name: /Target/ })).toBeInTheDocument();
      expect(document.querySelectorAll(".animate-pulse").length).toBe(0);
      expect(layout()).toEqual([]);
    },
  );
});

describe("SPEC-CORE-211 Discover draws once every position has settled", () => {
  it("SPEC-CORE-211 I4 while Continue loads, Discover draws no skeleton and no shelf, then every shelf in one frame", async () => {
    holding.cont = true;
    const view = mount();
    await flush();

    expect(layout()).toEqual([]);
    expect(document.querySelectorAll(".animate-pulse").length).toBe(0);
    expect(screen.queryByText("Newest one")).not.toBeInTheDocument();

    await release("cont", [item("c1", "Resume me", drive)]);

    expect(layout()).toEqual(["Continue", "New"]);
    for (const f of view.frames) {
      expect(f.pulse, JSON.stringify(f)).toBe(0);
      expect(f.shelves.length === 0 || f.shelves.join() === "Continue,New", JSON.stringify(f)).toBe(true);
    }
  });

  it("SPEC-CORE-211 I4 a failed New is drawn with its Retry in the same frame as Continue, and its Retry reloads only New", async () => {
    holding.cont = true;
    answers.fresh = new Error("boom");
    const view = mount();
    await flush();

    expect(screen.queryByRole("button", { name: /retry/i })).not.toBeInTheDocument();
    expect(layout()).toEqual([]);

    await release("cont", [item("c1", "Resume me", drive)]);

    expect(screen.getByText("Resume me")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /retry/i })).toBeInTheDocument();
    expect(view.frames.every((f) => f.pulse === 0)).toBe(true);

    getDriveFiles.mockImplementation((d: string, p: Params) => (isNew(p) ? never() : serveFiles(d, p)));
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    await flush();

    expect(screen.getByText("Resume me")).toBeInTheDocument();
    expect(layout()).not.toContain(SKELETON);
    const loading = [...document.querySelectorAll("section")].filter((s) => s.querySelector(".animate-pulse"));
    expect(loading).toHaveLength(1);
    expect(loading[0].textContent).not.toContain("Resume me");
  });

  it("SPEC-CORE-211 I4 the header's count is not shown before Discover's first drawn frame", async () => {
    holding.cont = true;
    const view = mount();
    await flush();

    expect(countShown()).toBe(false);

    await release("cont", [item("c1", "Resume me", drive)]);

    expect(countShown()).toBe(true);
    const firstDrawn = view.frames.findIndex((f) => !blank(f));
    expect(firstDrawn).toBeGreaterThanOrEqual(0);
    expect(view.frames.slice(0, firstDrawn).some((f) => f.count)).toBe(false);
  });

  it.runIf(addonsLinked)("SPEC-CORE-211 I4 a pending Recommended holds every shelf, then all are drawn in one frame", async () => {
    const pending = deferred<string[]>();
    intel.pickup = vi.fn<Provider>(async ({ restrict }) => {
      await restrict(["r1"]);
      return pending.promise;
    });
    declare({ recommended: [PICKUP] });
    const view = mount();
    await flush();

    expect(layout()).toEqual([]);
    expect(document.querySelectorAll(".animate-pulse").length).toBe(0);

    await act(async () => pending.resolve(["r1"]));
    await flush();

    const full = ["Continue", "Recommended", "New"];
    expect(layout()).toEqual(full);
    for (const f of view.frames) {
      expect(f.shelves.length === 0 || f.shelves.join() === full.join(), JSON.stringify(f)).toBe(true);
    }
  });

  it.runIf(addonsLinked)("SPEC-CORE-211 I4 a provider pending at 799 ms holds Discover empty, and at 800 ms the rest is drawn", async () => {
    intel.pickup = vi.fn<Provider>(() => never<string[]>());
    declare({ recommended: [PICKUP] });
    mount();
    await flush();

    await advance(799);
    expect(layout()).toEqual([]);
    expect(document.querySelectorAll(".animate-pulse").length).toBe(0);

    await advance(1);
    expect(layout()).toEqual(["Continue", "New"]);
  });
});

describe("SPEC-CORE-211 memory", () => {
  it("SPEC-CORE-211 I2 a revisit draws the saved shelves and count on its first ready frame", async () => {
    const saved = await visit();
    expect(saved.shelves).toEqual(["Continue", "New"]);

    holdAll();
    const view = mount();
    await flush();

    expect(layout()).toEqual(saved.shelves);
    expect(shelfCards("Continue")).toEqual(saved.cont);
    expect(shelfCards("New")).toEqual(saved.fresh);
    expect(countShown()).toBe(true);
    expect(view.frames.filter((f) => f.pulse > 0)).toEqual([]);
  });

  it("SPEC-CORE-211 I2 the fresh shelves replace the saved ones in one frame, with no empty area between", async () => {
    await visit();

    holdAll();
    const view = mount();
    await flush();
    const firstDrawn = view.frames.findIndex((f) => !blank(f));
    expect(firstDrawn).toBeGreaterThanOrEqual(0);

    await release("count", COUNT);
    await release("fresh", [item("n2", "Second newest", drive)]);
    expect(shelfCards("New")).toEqual(["Newest one"]);

    await release("cont", []);

    expect(layout()).toEqual(["New"]);
    expect(screen.getByText("Second newest")).toBeInTheDocument();
    expect(view.frames.slice(firstDrawn).filter(blank)).toEqual([]);
  });

  it("SPEC-CORE-211 I2 a core shelf that fails after a memory draw is drawn with its Retry in the visit's frame", async () => {
    await visit();

    holdAll();
    mount();
    await flush();
    expect(screen.getByText("Newest one")).toBeInTheDocument();
    await release("count", COUNT);
    await release("cont", [item("c1", "Resume me", drive)]);
    await release("fresh", new Error("boom"));

    expect(screen.getByText("Resume me")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /retry/i })).toBeInTheDocument();
    expect(screen.queryByText("Newest one")).not.toBeInTheDocument();
  });

  it("SPEC-CORE-211 I3 a visit with a failed core shelf is not saved and leaves the previous entry", async () => {
    await visit();
    await visit({ fresh: new Error("boom"), cont: [item("c9", "Other resume", drive)] });

    holdAll();
    mount();
    await flush();

    expect(shelfCards("Continue")).toEqual(["Resume me"]);
    expect(shelfCards("New")).toEqual(["Newest one"]);
  });

  it("SPEC-CORE-211 I3 the empty state is never drawn from memory", async () => {
    await visit();
    const empty = await visit({ cont: [], fresh: [] });
    expect(empty.shelves).toEqual([]);

    holdAll();
    const view = mount();
    await flush();
    expect(emptyShown()).toBe(false);
    view.unmount();

    const other = freshDrive();
    drive = other;
    catalogue.catalogueDrive = other;
    await visit({ cont: [], fresh: [] });
    holdAll();
    mount();
    await flush();
    expect(emptyShown()).toBe(false);
    expect(layout()).toEqual([]);
  });

  it.runIf(addonsLinked)("SPEC-CORE-211 I3 the empty state replaces a saved entry as soon as Continue and New settle empty, even while a provider is pending", async () => {
    intel.pickup = restricting(["r1"]);
    declare({ recommended: [PICKUP] });
    await visit();

    intel.pickup = vi.fn<Provider>(() => never<string[]>());
    holdAll();
    mount();
    await flush();
    expect(layout()).toEqual(["Continue", "Recommended", "New"]);

    await release("cont", []);
    await release("fresh", []);

    expect(emptyShown()).toBe(true);
    expect(layout()).toEqual([]);
  });

  it.runIf(addonsLinked)("SPEC-CORE-211 I2 the saved Recommended is drawn before this visit's provider answers", async () => {
    intel.pickup = restricting(["r1"]);
    declare({ recommended: [PICKUP] });
    const saved = await visit();
    expect(saved.shelves).toEqual(["Continue", "Recommended", "New"]);

    intel.pickup = vi.fn<Provider>(() => never<string[]>());
    holdAll();
    mount();
    await flush();

    expect(layout()).toEqual(["Continue", "Recommended", "New"]);
    expect(shelfCards("Recommended")).toEqual([title("r1")]);
  });

  it.runIf(addonsLinked)("SPEC-CORE-211 I2 a provider dropped by the deadline in a later visit leaves the fresh frame without its shelf", async () => {
    intel.pickup = restricting(["r1"]);
    declare({ recommended: [PICKUP] });
    await visit();
    unmatched = new Set(["r1"]);

    intel.pickup = vi.fn<Provider>(() => never<string[]>());
    const view = mount();
    await flush();
    expect(layout()).toEqual(["Continue", "Recommended", "New"]);

    await advance(801);
    expect(layout()).toEqual(["Continue", "New"]);
    const firstDrawn = view.frames.findIndex((f) => !blank(f));
    expect(view.frames.slice(firstDrawn).filter(blank)).toEqual([]);
  });

  it("SPEC-CORE-211 I2 no entry is drawn under another nickname, or without a profile", async () => {
    await visit();
    holdAll();
    const alice = mount();
    await flush();
    expect(layout()).toEqual(["Continue", "New"]);
    alice.unmount();

    nickname = "bob";
    const bob = mount();
    await flush();
    expect(layout()).toEqual([]);
    bob.unmount();

    nickname = null;
    mount();
    await flush();
    expect(layout()).toEqual([]);
  });

  it("SPEC-CORE-211 I2 no entry is drawn under another target", async () => {
    getSmartFolders.mockResolvedValue([
      { id: "sf", drive, name: "Trips", query: "tag:Trip", file_type: null, sort_by: null, sort_order: null, created_at: "", updated_at: null },
    ]);
    await visit();
    holdAll();
    const same = mount();
    await flush();
    expect(layout()).toEqual(["Continue", "New"]);
    same.unmount();

    writeAppPrefs(drive, { target: "sf" });
    mount();
    await flush();

    expect(layout()).toEqual([]);
  });

  it("SPEC-CORE-211 I2 a nickname change while Discover is drawn starts a new visit without keeping the previous shelves", async () => {
    const view = mount();
    await flush();
    expect(layout()).toEqual(["Continue", "New"]);

    holdAll();
    nickname = "bob";
    view.again();
    await flush();

    expect(screen.queryByText("Resume me")).not.toBeInTheDocument();
    expect(layout()).toEqual([]);
  });

  it("SPEC-CORE-211 I2 keeps 8 keys and drops the least recently saved", async () => {
    const drives = Array.from({ length: 9 }, () => freshDrive());
    for (const d of drives) {
      drive = d;
      catalogue.catalogueDrive = d;
      await visit();
    }

    for (const d of drives.slice(1)) {
      drive = d;
      catalogue.catalogueDrive = d;
      holdAll();
      const view = mount();
      await flush();
      expect(layout(), d).toEqual(["Continue", "New"]);
      view.unmount();
    }

    drive = drives[0];
    catalogue.catalogueDrive = drives[0];
    holdAll();
    mount();
    await flush();
    expect(layout()).toEqual([]);
  });

  it("SPEC-CORE-211 I2 draws an entry saved exactly 2 hours ago and never one saved longer ago", async () => {
    const t0 = new Date("2026-12-16T09:00:00Z").getTime();
    vi.setSystemTime(t0);
    const a = drive;
    await visit();
    const b = freshDrive();
    drive = b;
    catalogue.catalogueDrive = b;
    await visit();

    vi.setSystemTime(t0 + 2 * 60 * 60 * 1000);
    drive = a;
    catalogue.catalogueDrive = a;
    holdAll();
    const kept = mount();
    await flush();
    expect(layout()).toEqual(["Continue", "New"]);
    kept.unmount();

    vi.setSystemTime(t0 + 2 * 60 * 60 * 1000 + 1);
    drive = b;
    catalogue.catalogueDrive = b;
    holdAll();
    mount();
    await flush();
    expect(layout()).toEqual([]);
  });

  it("SPEC-CORE-211 I3 a successful trash request removes every saved Discover entry", async () => {
    await visit();
    holdAll();
    const before = mount();
    await flush();
    expect(layout()).toEqual(["Continue", "New"]);
    before.unmount();

    await act(async () => {
      await deleteFile("n1");
    });

    holdAll();
    mount();
    await flush();
    expect(layout()).toEqual([]);
  });

  it("SPEC-CORE-211 I3 a playback progress save does not clear the saved Discover", async () => {
    await visit();

    await act(async () => {
      await saveWatchProgress("c1", 30, 120);
    });

    holdAll();
    mount();
    await flush();
    expect(layout()).toEqual(["Continue", "New"]);
  });

  it("SPEC-CORE-211 I3 a position answered after a clear is not saved again", async () => {
    holding.cont = true;
    const view = mount();
    await flush();

    await act(async () => {
      await deleteFile("not-shown");
    });
    await release("cont", [item("c1", "Resume me", drive)]);
    expect(layout()).toEqual(["Continue", "New"]);
    view.unmount();

    holdAll();
    mount();
    await flush();
    expect(layout()).toEqual([]);
    expect(screen.queryByText("Resume me")).not.toBeInTheDocument();
  });
});
