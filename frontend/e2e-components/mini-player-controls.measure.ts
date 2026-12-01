/**
 * Readings for the mini player box's single layout (SPEC-CORE-203): the box
 * is found by its restore target, which covers it, and everything else by the
 * names the spec gives it, so the readings do not depend on how the box is
 * built.
 */

import { expect, type BrowserContext, type CDPSession, type Page } from "@playwright/test";

import enMessages from "../src/messages-core/en.json";
import jaMessages from "../src/messages-core/ja.json";
import { FIXTURE_URL } from "./fixtureOrigin";

const strings = (enMessages as unknown as Record<string, Record<string, string>>).player;
const jaStrings = (jaMessages as unknown as Record<string, Record<string, string>>).player;
export const RESTORE_NAME = strings.miniPlayerRestore;
export const CLOSE_NAME = strings.miniPlayerClose;
export const PLAY_NAME = strings.play;
export const PAUSE_NAME = strings.pause;
export const SEEK_NAME = strings.seek;
const NAMES = {
  restore: [strings.miniPlayerRestore, jaStrings.miniPlayerRestore],
  close: [strings.miniPlayerClose, jaStrings.miniPlayerClose],
  playPause: [strings.play, strings.pause, jaStrings.play, jaStrings.pause],
  seek: [strings.seek, jaStrings.seek],
};

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface ButtonReading {
  name: string;
  rect: Rect;
  /** The 32px round element drawn inside the target, if any. */
  circle: Rect | null;
  /** Opacity multiplied up the tree, so a hidden parent counts. */
  opacity: number;
}

export interface ControlsReading {
  /** The restore target's rect, which is the box's. */
  box: Rect;
  picture: Rect | null;
  playPause: ButtonReading | null;
  close: ButtonReading | null;
  slider: {
    rect: Rect;
    min: string | null;
    max: string | null;
    now: string | null;
    tabIndex: number;
  } | null;
  /** Bars drawn along the picture's bottom edge (1 to 8px tall), widest first. */
  bars: { width: number; height: number; color: string }[];
  /** A visible round 12px element in the box. */
  knob: boolean;
  /** The text drawn below the picture, inside the box. */
  strip: {
    text: string;
    top: number;
    height: number;
    whiteSpace: string;
    textOverflow: string;
    fontSize: string;
    lines: number;
  } | null;
  viewport: { width: number; height: number };
}

/**
 * Everything below runs in the page; it is one function so the evaluation
 * carries no closure.
 */
export function readControls(page: Page): Promise<ControlsReading | null> {
  return page.evaluate(
    ({ restore, close, playPause, seek }) => {
      const nameOf = (el: Element) =>
        el.getAttribute("aria-label") ?? el.getAttribute("title") ?? el.textContent?.trim() ?? "";
      const rectOf = (el: Element) => {
        const r = el.getBoundingClientRect();
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
      };
      const restoreTarget = [...document.querySelectorAll("button")].find((b) => restore.includes(nameOf(b)));
      if (!restoreTarget) return null;
      const box = rectOf(restoreTarget);
      const inside = (r: { left: number; top: number; right: number; bottom: number }) =>
        r.left >= box.left - 1 && r.right <= box.right + 1 && r.top >= box.top - 1 && r.bottom <= box.bottom + 1;
      const opacityOf = (el: Element) => {
        let o = 1;
        for (let p: Element | null = el; p; p = p.parentElement) o *= Number(getComputedStyle(p).opacity);
        return o;
      };
      const visible = (el: Element) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && el.checkVisibility({ visibilityProperty: true }) && !el.closest("[inert]");
      };
      const button = (names: string[]) => {
        const found = [...document.querySelectorAll("button")].filter(
          (b) => names.includes(nameOf(b)) && visible(b) && inside(b.getBoundingClientRect()),
        );
        const b = found[0];
        if (!b) return null;
        const circle = [b, ...b.querySelectorAll("*")].find((el) => {
          const r = el.getBoundingClientRect();
          const radius = parseFloat(getComputedStyle(el).borderTopLeftRadius);
          return Math.abs(r.width - 32) <= 1 && Math.abs(r.height - 32) <= 1 && radius >= 15;
        });
        return { name: nameOf(b), rect: rectOf(b), circle: circle ? rectOf(circle) : null, opacity: opacityOf(b) };
      };
      const media = [...document.querySelectorAll("video, iframe")].find(
        (m) => m.getBoundingClientRect().width > 0 && inside(m.getBoundingClientRect()),
      );
      const picture = media ? rectOf(media) : null;
      const slider = [...document.querySelectorAll('[role="slider"]')].find(
        (s) => seek.includes(nameOf(s)) && !s.closest("[inert]") && inside(s.getBoundingClientRect()),
      );
      const all = [...document.querySelectorAll("body *")].filter(
        (el) => visible(el) && inside(el.getBoundingClientRect()),
      );
      const bars = picture
        ? all
            .filter((el) => {
              const r = el.getBoundingClientRect();
              const bg = getComputedStyle(el).backgroundColor;
              return (
                r.height >= 1 &&
                r.height <= 8 &&
                r.width >= 1 &&
                Math.abs(r.bottom - picture.bottom) <= 6 &&
                bg !== "rgba(0, 0, 0, 0)" &&
                bg !== "transparent" &&
                opacityOf(el) > 0
              );
            })
            .map((el) => {
              const r = el.getBoundingClientRect();
              return { width: r.width, height: r.height, color: getComputedStyle(el).backgroundColor };
            })
            .sort((a, b) => b.width - a.width)
        : [];
      const knob = all.some((el) => {
        const r = el.getBoundingClientRect();
        const radius = parseFloat(getComputedStyle(el).borderTopLeftRadius);
        return Math.abs(r.width - 12) <= 1 && Math.abs(r.height - 12) <= 1 && radius >= 5.5 && opacityOf(el) > 0;
      });
      const textLeaf = picture
        ? all.find(
            (el) =>
              el.getBoundingClientRect().top >= picture.bottom - 1 &&
              [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim() !== ""),
          )
        : undefined;
      const strip = textLeaf
        ? (() => {
            const cs = getComputedStyle(textLeaf);
            const r = textLeaf.getBoundingClientRect();
            const range = document.createRange();
            range.selectNodeContents(textLeaf);
            const lineTops = new Set([...range.getClientRects()].map((rect) => Math.round(rect.top)));
            return {
              text: textLeaf.textContent!.trim(),
              top: r.top,
              height: r.height,
              whiteSpace: cs.whiteSpace,
              textOverflow: cs.textOverflow,
              fontSize: cs.fontSize,
              lines: lineTops.size,
            };
          })()
        : null;
      return {
        box,
        picture,
        playPause: button(playPause),
        close: button(close),
        slider: slider
          ? {
              rect: rectOf(slider),
              min: slider.getAttribute("aria-valuemin"),
              max: slider.getAttribute("aria-valuemax"),
              now: slider.getAttribute("aria-valuenow"),
              tabIndex: (slider as HTMLElement).tabIndex,
            }
          : null,
        bars,
        knob,
        strip,
        viewport: { width: innerWidth, height: innerHeight },
      };
    },
    NAMES,
  );
}

export async function waitForControls(page: Page, label: string): Promise<ControlsReading> {
  await expect
    .poll(() => readControls(page).then((r) => r !== null), {
      message: `${label}: a restore target named "${RESTORE_NAME}" (or its ja name) is drawn`,
    })
    .toBe(true);
  return (await readControls(page))!;
}

/** The box's size, polled until it settles at `[width, height]`. */
export async function expectBoxSize(page: Page, width: number, height: number, label: string): Promise<ControlsReading> {
  await expect
    .poll(
      async () => {
        const r = await readControls(page);
        return r ? [Math.round(r.box.width), Math.round(r.box.height)] : null;
      },
      { message: `${label}: the box is ${width}x${height}` },
    )
    .toEqual([width, height]);
  return (await readControls(page))!;
}

/** Play / pause's target touches the top-left corner, Close's the top-right, each 44x44 around a centred 32px circle. */
export function expectCornerButtons(r: ControlsReading, label: string): void {
  expect(r.playPause, `${label}: a play / pause button in the box`).not.toBeNull();
  expect(r.close, `${label}: a Close button in the box`).not.toBeNull();
  const pp = r.playPause!;
  const cl = r.close!;
  for (const [b, name] of [
    [pp, "play / pause"],
    [cl, "Close"],
  ] as const) {
    expect([Math.round(b.rect.width), Math.round(b.rect.height)], `${label}: ${name}'s target is 44x44`).toEqual([44, 44]);
    expect(b.circle, `${label}: ${name} draws a 32px circle`).not.toBeNull();
    const cx = (b.rect.left + b.rect.right) / 2 - (b.circle!.left + b.circle!.right) / 2;
    const cy = (b.rect.top + b.rect.bottom) / 2 - (b.circle!.top + b.circle!.bottom) / 2;
    expect(Math.abs(cx) <= 0.5 && Math.abs(cy) <= 0.5, `${label}: ${name}'s circle is centred (${cx}, ${cy})`).toBe(true);
  }
  expect(Math.abs(pp.rect.left - r.box.left), `${label}: play / pause at the left edge`).toBeLessThanOrEqual(0.5);
  expect(Math.abs(pp.rect.top - r.box.top), `${label}: play / pause at the top edge`).toBeLessThanOrEqual(0.5);
  expect(Math.abs(cl.rect.right - r.box.right), `${label}: Close at the right edge`).toBeLessThanOrEqual(0.5);
  expect(Math.abs(cl.rect.top - r.box.top), `${label}: Close at the top edge`).toBeLessThanOrEqual(0.5);
}

/** Neither `(pointer: coarse)` nor `(pointer: fine)` matches: a pointer query with no answer. */
export function emulateNoPointerAnswer(page: Page): Promise<void> {
  return page.addInitScript(() => {
    const real = window.matchMedia.bind(window);
    window.matchMedia = (query: string) => (/\(pointer:\s*(coarse|fine)\)/.test(query) ? real("not all") : real(query));
  });
}

const sessions = new WeakMap<Page, CDPSession>();

const wrappedPages = new WeakSet<Page>();

/**
 * Wraps the pointer queries so `emulatePointer` can answer them and fire
 * `change`. Touch emulation cannot stand in on Linux Chromium, which has no
 * mouse: once touch emulation has been turned off, neither query matches.
 * Until an answer is set, `matches` reads the real query.
 */
export function installPointerChange(page: Page): Promise<void> {
  wrappedPages.add(page);
  return page.addInitScript(() => {
    const real = window.matchMedia.bind(window);
    type Listener = (event: { matches: boolean; media: string }) => void;
    const lists: { media: string; listeners: Set<Listener>; onchange: Listener | null }[] = [];
    const w = window as unknown as {
      __firePointerChange: () => void;
      __pointerAnswer?: "fine" | "coarse";
    };
    const matchesNow = (query: string) =>
      w.__pointerAnswer === undefined ? real(query).matches : query.includes(w.__pointerAnswer);
    w.__firePointerChange = () => {
      for (const list of lists) {
        const event = { matches: matchesNow(list.media), media: list.media };
        list.onchange?.(event);
        for (const listener of [...list.listeners]) listener(event);
      }
    };
    window.matchMedia = (query: string) => {
      if (!/\(pointer:\s*(coarse|fine)\)/.test(query)) return real(query);
      const listeners = new Set<Listener>();
      const list = {
        media: query,
        listeners,
        onchange: null as Listener | null,
        get matches() {
          return matchesNow(query);
        },
        addEventListener: (_type: string, l: Listener) => listeners.add(l),
        removeEventListener: (_type: string, l: Listener) => listeners.delete(l),
        addListener: (l: Listener) => listeners.add(l),
        removeListener: (l: Listener) => listeners.delete(l),
        dispatchEvent: () => true,
      };
      lists.push(list);
      return list as unknown as MediaQueryList;
    };
  });
}

/**
 * Sets the primary pointer the page sees: through the wrapped queries when
 * `installPointerChange` ran, otherwise by touch emulation (Chromium ignores
 * an emulated `pointer` media feature).
 */
export async function emulatePointer(
  page: Page,
  context: BrowserContext,
  pointer: "fine" | "coarse",
): Promise<void> {
  if (wrappedPages.has(page)) {
    // Kept for every later document of the page, and set on the current one.
    await page.addInitScript((p) => {
      (window as unknown as { __pointerAnswer?: string }).__pointerAnswer = p;
    }, pointer);
    await page.evaluate((p) => {
      (window as unknown as { __pointerAnswer?: string }).__pointerAnswer = p;
    }, pointer);
  } else {
    let client = sessions.get(page);
    if (!client) {
      client = await context.newCDPSession(page);
      sessions.set(page, client);
    }
    await client.send("Emulation.setTouchEmulationEnabled", { enabled: pointer === "coarse", maxTouchPoints: 5 });
  }
  await expect
    .poll(
      () =>
        page.evaluate(() => ({
          coarse: matchMedia("(pointer: coarse)").matches,
          fine: matchMedia("(pointer: fine)").matches,
        })),
      { message: `the page sees a ${pointer} pointer` },
    )
    .toEqual({ coarse: pointer === "coarse", fine: pointer === "fine" });
  await page.evaluate(() => (window as unknown as { __firePointerChange?: () => void }).__firePointerChange?.());
}

export interface KeyRecord {
  key: string;
  prevented: boolean;
}

/**
 * Logs every keydown of Space and the arrow keys. Capture on window so a
 * handler that stops propagation cannot hide it; `defaultPrevented` is read
 * after the dispatch has finished.
 */
export function recordKeys(page: Page): Promise<void> {
  return page.addInitScript(() => {
    window.addEventListener(
      "pointerdown",
      (event) => {
        (window as unknown as { __lastPointerId: number }).__lastPointerId = event.pointerId;
      },
      true,
    );
    const log: { key: string; prevented: boolean }[] = [];
    (window as unknown as { __keys: typeof log }).__keys = log;
    window.addEventListener(
      "keydown",
      (event) => {
        if (![" ", "ArrowLeft", "ArrowRight"].includes(event.key)) return;
        const entry = { key: event.key, prevented: false };
        log.push(entry);
        setTimeout(() => {
          entry.prevented = event.defaultPrevented;
        }, 0);
      },
      true,
    );
  });
}

export async function lastKey(page: Page): Promise<KeyRecord | undefined> {
  await page.waitForTimeout(50);
  const log = await page.evaluate(() => (window as unknown as { __keys: KeyRecord[] }).__keys.slice());
  return log[log.length - 1];
}

/**
 * Gives `target` keyboard focus: a Tab first, so the page's last input was
 * the keyboard, then focus. Fails when the element does not match
 * `:focus-visible` afterwards.
 */
export async function keyboardFocus(page: Page, find: string, label: string): Promise<void> {
  await page.keyboard.press("Tab");
  const ok = await page.evaluate((source) => {
    const el = (0, eval)(source)() as HTMLElement | null;
    if (!el) return "missing";
    el.focus();
    if (document.activeElement !== el) return "not focusable";
    return el.matches(":focus-visible") ? "ok" : "not focus-visible";
  }, find);
  expect(ok, `${label}: keyboard focus`).toBe("ok");
}

/** A finder, as source text, for the box's control with this accessible name. */
export const boxControl = (name: string) => `() => {
  const label = ${JSON.stringify(name)};
  const nameOf = (el) => el.getAttribute("aria-label") ?? el.getAttribute("title") ?? el.textContent?.trim() ?? "";
  const restore = [...document.querySelectorAll("button")].find((b) => nameOf(b) === ${JSON.stringify(RESTORE_NAME)});
  if (!restore) return null;
  const box = restore.getBoundingClientRect();
  return [...document.querySelectorAll("button, [role=slider]")].find((el) => {
    if (nameOf(el) !== label || el.closest("[inert]")) return false;
    const r = el.getBoundingClientRect();
    return r.left >= box.left - 1 && r.right <= box.right + 1 && r.top >= box.top - 1 && r.bottom <= box.bottom + 1;
  }) ?? null;
}`;

let run = 0;

/** The scripted provider player on its page, with `state` merged into its controller's. */
export async function openControls(
  page: Page,
  { width = 1280, height = 800, state = {} }: { width?: number; height?: number; state?: Record<string, unknown> } = {},
): Promise<void> {
  await page.addInitScript((s) => {
    (window as unknown as { __mini: unknown }).__mini = {
      time: 30,
      duration: 100,
      paused: false,
      seeks: [],
      toggles: 0,
      throwing: false,
      ...s,
    };
  }, state);
  await page.setViewportSize({ width, height });
  await page.goto(`${FIXTURE_URL}?${new URLSearchParams({ arrangement: "mini-controls", run: String(++run) })}`);
  await expect(page.locator("body[data-ready='1']")).toHaveCount(1);
  await expect(page.getByTestId("player-iframe")).toHaveCount(1);
}

export const goTo = (page: Page, pathname: string, query = "") =>
  page.evaluate(({ p, q }) => window.__miniGo!(p, q), { p: pathname, q: query });

/** Leaves the player's page for the listing, which boxes the playing player. */
export async function boxControls(page: Page, label = "boxed"): Promise<ControlsReading> {
  await goTo(page, "/drive/fixture");
  return waitForControls(page, label);
}

export interface Scripted {
  time: number;
  duration: number;
  paused: boolean;
  seeks: number[];
  toggles: number;
  navigations: string[];
  scrollY: number;
}

export const scripted = (page: Page): Promise<Scripted> =>
  page.evaluate(() => {
    const s = window.__mini!;
    return {
      time: s.time,
      duration: s.duration,
      paused: s.paused,
      seeks: s.seeks.slice(),
      toggles: s.toggles,
      navigations: (window.__miniNavigations ?? []).slice(),
      scrollY: window.scrollY,
    };
  });

export const setScripted = (page: Page, patch: Record<string, unknown>): Promise<void> =>
  page.evaluate((p) => {
    Object.assign(window.__mini!, p);
  }, patch);

/** Some bar along the picture's bottom edge is `width` wide, within `slack` px. */
export const hasBarNear = (r: ControlsReading | null, width: number, slack = 4): boolean =>
  !!r && r.bars.some((b) => Math.abs(b.width - width) <= slack);

export const blurAll = (page: Page) =>
  page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
