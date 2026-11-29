/**
 * Steps and readings for the mini player at phone widths and for the swipe
 * down that minimizes it (SPEC-CORE-200), on the `mini-box` arrangement.
 */

import { expect, type Page } from "@playwright/test";

import enMessages from "../src/messages-core/en.json";
import { CLOSE_LABEL, RESTORE_LABEL, openMiniBox, readBox, type OpenOptions } from "./mini-player-box.measure";

const strings = (enMessages as unknown as Record<string, Record<string, string>>).player;
export const PLAY_LABEL = strings.play;
export const PAUSE_LABEL = strings.pause;
export const ARCHIVE = "zip000000001";

export const PHONES = [
  { width: 390, height: 844 },
  { width: 393, height: 851 },
] as const;

export const openPhone = (page: Page, options: OpenOptions = {}) =>
  openMiniBox(page, { width: 390, height: 844, ...options });

export interface RouterCall {
  kind: "push" | "replace";
  href: string;
}

export const routerCalls = (page: Page): Promise<RouterCall[]> =>
  page.evaluate(() => (window.__fixtureRouterCalls ?? []).slice());

export const setFollowPushes = (page: Page, follow: boolean) =>
  page.evaluate((f) => {
    window.__fixtureFollowPushes = f;
  }, follow);

export interface PhoneBox {
  rect: { left: number; top: number; right: number; bottom: number; width: number; height: number };
  /** Every button inside the box with a non-empty rect: its name, rect and effective opacity. */
  buttons: { name: string; left: number; top: number; right: number; bottom: number; opacity: number }[];
}

/** The box, found as `readBox` finds it, and what is drawn inside it. */
export function readPhoneBox(page: Page): Promise<PhoneBox | null> {
  return page.evaluate((close) => {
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
    if (!box) return null;
    const r = box.getBoundingClientRect();
    const opacityOf = (el: Element) => {
      let o = 1;
      for (let p: Element | null = el; p && p !== box!.parentElement; p = p.parentElement) {
        o *= Number(getComputedStyle(p).opacity);
      }
      return o;
    };
    const buttons = [...box.querySelectorAll("button")]
      .map((b) => ({ b, rect: b.getBoundingClientRect() }))
      .filter(({ b, rect }) => rect.width > 0 && rect.height > 0 && b.checkVisibility({ visibilityProperty: true }))
      .map(({ b, rect }) => ({
        name: b.getAttribute("aria-label") ?? b.getAttribute("title") ?? b.textContent?.trim() ?? "",
        left: rect.left,
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom,
        opacity: opacityOf(b),
      }));
    return {
      rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height },
      buttons,
    };
  }, CLOSE_LABEL);
}

export async function expectBoxSize(page: Page, width: number, height: number, label: string): Promise<PhoneBox> {
  await expect
    .poll(async () => {
      const box = await readPhoneBox(page);
      return box ? [Math.round(box.rect.width), Math.round(box.rect.height)] : null;
    }, { message: `${label}: the box is ${width}x${height}` })
    .toEqual([width, height]);
  return (await readPhoneBox(page))!;
}

/** A point inside the box clear of its buttons, as a viewer's thumb would land. */
export function tapPoint(box: PhoneBox): { x: number; y: number } {
  return { x: box.rect.right - 24, y: box.rect.bottom - 20 };
}

export async function tapBox(page: Page): Promise<void> {
  const box = await readPhoneBox(page);
  expect(box, "a box to tap").not.toBeNull();
  const { x, y } = tapPoint(box!);
  await settleAfterSwipe(page);
  await page.touchscreen.tap(x, y);
}

/** Taps the box's button with this accessible name, inside the box only. */
export async function tapBoxButton(page: Page, name: string): Promise<void> {
  const box = await readPhoneBox(page);
  const button = box?.buttons.find((b) => b.name === name);
  expect(button, `the box has a "${name}" button`).toBeDefined();
  await page.touchscreen.tap((button!.left + button!.right) / 2, (button!.top + button!.bottom) / 2);
}

/** Focuses the box's own button with this accessible name; fails when the box has none. */
export async function focusBoxButton(page: Page, name: string): Promise<void> {
  const focused = await page.evaluate(
    ({ close, name }) => {
      const closeButton = [...document.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === close);
      let box: Element | null = null;
      for (let p = closeButton?.parentElement ?? null; p; p = p.parentElement) {
        if (p.querySelector("video, iframe")) {
          box = p;
          break;
        }
      }
      const button = box
        ? [...box.querySelectorAll<HTMLButtonElement>("button")].find(
            (b) => (b.getAttribute("aria-label") ?? b.getAttribute("title")) === name,
          )
        : undefined;
      button?.focus();
      return !!button && document.activeElement === button;
    },
    { close: CLOSE_LABEL, name },
  );
  expect(focused, `the box's "${name}" button takes focus`).toBe(true);
}

/** What a tap at each point of a grid over the box lands on: the nearest button's name, or the tag. */
export function hitsOverBox(page: Page, box: PhoneBox): Promise<string[]> {
  return page.evaluate((r) => {
    const out: string[] = [];
    for (const fx of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      for (const fy of [0.15, 0.5, 0.85]) {
        const el = document.elementFromPoint(r.left + r.width * fx, r.top + r.height * fy);
        const button = el?.closest("button");
        out.push(
          button
            ? (button.getAttribute("aria-label") ?? button.getAttribute("title") ?? "button")
            : (el?.tagName.toLowerCase() ?? "none"),
        );
      }
    }
    return out;
  }, box.rect);
}

/** The player's frame on its file page. */
export async function playerFrame(page: Page) {
  const rect = await page.locator("[data-player-layer]").boundingBox();
  expect(rect, "the player is drawn on its page").not.toBeNull();
  return rect!;
}

/** One finger from `from` to `to` in even steps, optionally held still first. */
export async function swipe(
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
  { holdMs = 0 }: { holdMs?: number } = {},
): Promise<void> {
  const steps = 10;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: Math.round(from.x), y: Math.round(from.y) }],
  });
  if (holdMs > 0) await page.waitForTimeout(holdMs);
  for (let step = 1; step <= steps; step += 1) {
    await page.waitForTimeout(16);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [
        {
          x: Math.round(from.x + ((to.x - from.x) * step) / steps),
          y: Math.round(from.y + ((to.y - from.y) * step) / steps),
        },
      ],
    });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
  swipeEnds.set(page, Date.now());
}

/**
 * CI's Chromium turns no tap into a click within a few hundred ms of a
 * swipe's end (measured: none at 0 ms, a click at 800 ms), so a tap waits
 * out what is left of that time.
 */
const TAP_AFTER_SWIPE_MS = 800;
const swipeEnds = new WeakMap<Page, number>();

async function settleAfterSwipe(page: Page): Promise<void> {
  const ended = swipeEnds.get(page);
  if (ended === undefined) return;
  const left = TAP_AFTER_SWIPE_MS - (Date.now() - ended);
  if (left > 0) await page.waitForTimeout(left);
}

/** A swipe down by `dy` (and sideways by `dx`) starting on the frame's upper left, clear of its buttons. */
export async function swipeOnPlayer(page: Page, dy: number, dx = 0, holdMs = 0): Promise<void> {
  const frame = await playerFrame(page);
  const from = { x: frame.x + frame.width * 0.2, y: frame.y + frame.height * 0.3 };
  await swipe(page, from, { x: from.x + dx, y: from.y + dy }, { holdMs });
}

/** The player on its page, not boxed: a marked `<video>` with no box around it. */
export async function expectAttached(page: Page, label: string): Promise<void> {
  const reading = await readBox(page);
  expect({ close: reading.close, restore: reading.restore, marked: reading.marked, videos: reading.videos }, label).toEqual({
    close: false,
    restore: false,
    marked: true,
    videos: 1,
  });
}

export { CLOSE_LABEL, RESTORE_LABEL };
