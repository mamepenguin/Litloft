/**
 * Shared steps and readings for the mini player that keeps a playing file
 * after its page is left (SPEC-CORE-198), on the `mini-box` arrangement.
 *
 * The box is found by what a viewer sees of it: its Close and Restore
 * buttons, and the player element they sit over.
 */

import { expect, type Page } from "@playwright/test";

import enMessages from "../src/messages-core/en.json";
import { FIXTURE_URL } from "./fixtureOrigin";

export const VIDEO = "video0000001";
export const OTHER_VIDEO = "mbvideo00002";
export const AUDIO = "mbaudio00001";
export const LATE_VIDEO = "mblate000001";
export const PENDING = "mbpend000001";
export const MISSING = "mbmiss000001";

const strings = (enMessages as unknown as Record<string, Record<string, string>>).player;
export const CLOSE_LABEL = strings.miniPlayerClose;
export const RESTORE_LABEL = strings.miniPlayerRestore;
export const ANNOUNCED = strings.miniPlayerAnnounced;

let run = 0;

export interface OpenOptions {
  width?: number;
  height?: number;
  query?: string;
  path?: string;
  profile?: boolean;
  storage?: Record<string, string>;
  locale?: "en" | "ja";
}

/** The first video's page in the real shell, its `<video>` served by the layer. */
export async function openMiniBox(page: Page, options: OpenOptions = {}): Promise<void> {
  const { width = 1280, height = 800, query = `file=${VIDEO}`, path, profile = true, storage = {}, locale } = options;
  if (profile) {
    await page.context().addCookies([{ name: "lit_viewer", value: "Tester", url: FIXTURE_URL }]);
  }
  await page.addInitScript((seed) => {
    if (!sessionStorage.getItem("__seeded")) {
      localStorage.setItem("workbench-panels", "[]");
      for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, v);
      sessionStorage.setItem("__seeded", "1");
    }
    (window as unknown as { __fixtureFollowPushes: boolean }).__fixtureFollowPushes = true;
  }, storage);
  await page.setViewportSize({ width, height });
  const params = new URLSearchParams({ run: String(++run), query });
  if (path) params.set("path", path);
  if (locale) params.set("locale", locale);
  await page.goto(`${FIXTURE_URL}?${params}#mini-box`);
  await expect(page.locator("body[data-ready='1']")).toHaveCount(1);
}

/** Moves the stub router, as a client-side link navigation does. */
export const navigate = (page: Page, pathname: string, query = ""): Promise<number> =>
  page.evaluate(
    ({ p, q }) => {
      const at = performance.now();
      window.__fixtureNavigate!(p, q);
      return at;
    },
    { p: pathname, q: query },
  );

export const toListing = (page: Page, query = "") => navigate(page, "/drive/fixture", query);
export const toFile = (page: Page, id: string, extra = "") =>
  navigate(page, "/drive/fixture", `file=${encodeURIComponent(id)}${extra ? `&${extra}` : ""}`);

/** Starts the first `<video>` muted and looping, and waits until it reports playing. */
export async function playVideo(page: Page, { loop = true }: { loop?: boolean } = {}): Promise<void> {
  await expect(page.locator("video")).toHaveCount(1);
  await page.locator("video").evaluate(async (element, l) => {
    const video = element as HTMLVideoElement;
    video.muted = true;
    video.loop = l;
    video.playbackRate = 0.5;
    await video.play();
  }, loop);
  await expect
    .poll(() => page.locator("video").evaluate((el) => !(el as HTMLVideoElement).paused))
    .toBe(true);
}

/**
 * Tags the current `<video>` and counts, on it, every event that means its
 * source was loaded again.
 */
export const markVideo = (page: Page) =>
  page.evaluate(() => {
    const v = document.querySelector("video") as
      | (HTMLVideoElement & { __mark?: number; __reloads?: number })
      | null;
    if (!v) throw new Error("no <video> to mark");
    v.__mark = 198;
    v.__reloads = 0;
    for (const type of ["emptied", "loadstart", "abort"]) {
      v.addEventListener(type, () => {
        v.__reloads = (v.__reloads ?? 0) + 1;
      });
    }
  });

export interface BoxReading {
  /** The Close button is in the document, visible or not. */
  close: boolean;
  /** The Restore button is in the document, visible or not. */
  restore: boolean;
  /** The box: the nearest element holding both the Close button and a player element. */
  rect: { left: number; top: number; right: number; bottom: number; width: number; height: number } | null;
  /** The box holds the marked `<video>`. */
  holdsMarked: boolean;
  videos: number;
  iframes: number;
  marked: boolean;
  reloads: number;
  playing: boolean;
  muted: boolean;
  time: number;
  ended: boolean;
  viewport: { width: number; height: number };
}

export function readBox(page: Page): Promise<BoxReading> {
  return page.evaluate(
    ({ close, restore }) => {
      const named = (label: string) =>
        [...document.querySelectorAll("button")].find(
          (b) =>
            b.getAttribute("aria-label") === label ||
            b.getAttribute("title") === label ||
            b.textContent?.trim() === label,
        ) ?? null;
      const closeButton = named(close);
      let box: Element | null = null;
      for (let p = closeButton?.parentElement ?? null; p; p = p.parentElement) {
        if (p.querySelector("video, iframe")) {
          box = p;
          break;
        }
      }
      const v = document.querySelector("video") as
        | (HTMLVideoElement & { __mark?: number; __reloads?: number })
        | null;
      const r = box?.getBoundingClientRect();
      return {
        close: !!closeButton,
        restore: !!named(restore),
        rect: r
          ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }
          : null,
        holdsMarked: !!box && !!v && v.__mark === 198 && box.contains(v),
        videos: document.querySelectorAll("video").length,
        iframes: document.querySelectorAll("iframe").length,
        marked: v?.__mark === 198,
        reloads: v?.__reloads ?? 0,
        playing: v ? !v.paused : false,
        muted: v ? v.muted : false,
        time: v ? v.currentTime : NaN,
        ended: v ? v.ended : false,
        viewport: { width: window.innerWidth, height: window.innerHeight },
      };
    },
    { close: CLOSE_LABEL, restore: RESTORE_LABEL },
  );
}

/** Waits for the box to hold the marked, still-loaded `<video>`. */
export async function expectBoxWithMarkedVideo(page: Page, label: string): Promise<BoxReading> {
  await expect
    .poll(() => readBox(page).then((b) => b.close && b.holdsMarked), { message: `${label}: the box holds the marked <video>` })
    .toBe(true);
  const reading = await readBox(page);
  expect(reading.videos, `${label}: one <video>`).toBe(1);
  expect(reading.reloads, `${label}: the <video> never reloaded its source`).toBe(0);
  return reading;
}

export async function expectNoBoxNoPlayer(page: Page, label: string): Promise<void> {
  await expect
    .poll(() => readBox(page).then((b) => ({ close: b.close, restore: b.restore, marked: b.marked })), { message: label })
    .toEqual({ close: false, restore: false, marked: false });
}

/** Presses one of the box's buttons; they show on hover or focus, so the box is hovered first. */
export async function pressBoxButton(page: Page, label: string): Promise<void> {
  const button = page.getByRole("button", { name: label, exact: true });
  const box = await readBox(page);
  if (box.rect) await page.mouse.move(box.rect.left + box.rect.width / 2, box.rect.top + box.rect.height / 2);
  await button.click();
}

/**
 * Logs, on every frame from the document's start, whether the box's Close
 * button is drawn and whether a `<video>` outside any box paints on screen.
 */
export function recordBoxFrames(page: Page): Promise<void> {
  return page.addInitScript((close) => {
    const log: { at: number; box: boolean; loose: boolean; videos: number }[] = [];
    (window as unknown as { __boxFrames: typeof log }).__boxFrames = log;
    const paints = (el: Element) => {
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return false;
      if (r.right <= 0 || r.bottom <= 0 || r.left >= innerWidth || r.top >= innerHeight) return false;
      return el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    };
    const tick = () => {
      const closeButton = [...document.querySelectorAll("button")].find(
        (b) => b.getAttribute("aria-label") === close || b.getAttribute("title") === close,
      );
      let box: Element | null = null;
      for (let p = closeButton?.parentElement ?? null; p; p = p.parentElement) {
        if (p.querySelector("video, iframe")) {
          box = p;
          break;
        }
      }
      const videos = [...document.querySelectorAll("video")];
      log.push({
        at: performance.now(),
        box: !!box && paints(box),
        loose: videos.some((v) => !(box && box.contains(v)) && paints(v)),
        videos: videos.length,
      });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, CLOSE_LABEL);
}

export const boxFrames = (page: Page) =>
  page.evaluate(() =>
    (
      window as unknown as { __boxFrames: { at: number; box: boolean; loose: boolean; videos: number }[] }
    ).__boxFrames.slice(),
  );

export interface Sent {
  method: string;
  url: string;
  body: string | null;
  at: number;
}

/** Records every fetch and beacon, with its body when it is text. */
export function recordSends(page: Page): Promise<void> {
  return page.addInitScript(() => {
    const log: { method: string; url: string; body: string | null; at: number }[] = [];
    (window as unknown as { __sends: typeof log }).__sends = log;
    let depth = 0;
    const text = (body: unknown): string | null => (typeof body === "string" ? body : null);
    const wrap = (inner: typeof fetch): typeof fetch =>
      ((input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
        if (depth === 0) log.push({ method, url, body: text(init?.body), at: performance.now() });
        depth += 1;
        try {
          return inner(input, init);
        } finally {
          depth -= 1;
        }
      }) as typeof fetch;
    let current = window.fetch.bind(window);
    Object.defineProperty(window, "fetch", {
      configurable: true,
      get: () => wrap(current),
      set: (value: typeof fetch) => {
        current = value;
      },
    });
    const beacon = navigator.sendBeacon?.bind(navigator);
    if (beacon) {
      navigator.sendBeacon = (url: string | URL, data?: BodyInit | null) => {
        const entry = { method: "BEACON", url: String(url), body: text(data), at: performance.now() };
        log.push(entry);
        if (data instanceof Blob) void data.text().then((t) => (entry.body = t));
        return beacon(url, data);
      };
    }
  });
}

export const sends = (page: Page): Promise<Sent[]> =>
  page.evaluate(() => (window as unknown as { __sends: Sent[] }).__sends.slice());

export const isWrite = (s: Sent, id: string) =>
  s.method !== "GET" &&
  s.method !== "DELETE" &&
  new RegExp(`/api/files/${id}/(progress|played-ranges)(\\?|$)`).test(s.url);

export const isProgressRead = (s: Sent, id: string) =>
  s.method === "GET" && s.url.split("?")[0].endsWith(`/api/files/${id}/progress`);

/** Records the media session's action handlers as the app sets them. */
export function recordMediaSession(page: Page): Promise<void> {
  return page.addInitScript(() => {
    const handlers: Record<string, boolean> = {};
    (window as unknown as { __mediaHandlers: typeof handlers }).__mediaHandlers = handlers;
    const set = navigator.mediaSession.setActionHandler.bind(navigator.mediaSession);
    navigator.mediaSession.setActionHandler = (action, handler) => {
      handlers[action] = handler !== null;
      return set(action, handler);
    };
  });
}

export const mediaHandlers = (page: Page) =>
  page.evaluate(() => ({
    ...(window as unknown as { __mediaHandlers: Record<string, boolean> }).__mediaHandlers,
  }));

export const currentQuery = (page: Page) =>
  page.evaluate(() => ({
    path: window.__fixturePathname ?? "",
    query: window.__fixtureSearchParams?.toString() ?? "",
  }));

/** Pauses the `<video>` and puts it at `time`. */
export const pauseAt = (page: Page, time: number) =>
  page.locator("video").evaluate(async (el, t) => {
    const v = el as HTMLVideoElement;
    v.pause();
    v.currentTime = t;
    await new Promise<void>((resolve) => {
      if (!v.seeking) resolve();
      else v.addEventListener("seeked", () => resolve(), { once: true });
    });
  }, time);

export const blur = (page: Page) =>
  page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
