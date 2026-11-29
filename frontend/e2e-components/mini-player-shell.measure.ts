/**
 * The page in a version-5 shell, for SPEC-CORE-202: a stub shell that records
 * what the page posts and answers a load as a playing file. The native box is
 * the app's, so a case reads the box from the messages and measures the page
 * around where it would sit.
 */

import { expect, type Page } from "@playwright/test";

import { FIXTURE_URL } from "./fixtureOrigin";
import { VIDEO } from "./mini-player-box.measure";

export { VIDEO };
export const SHELL_VERSION = 5;

export interface ShellBox {
  width: number;
  height: number;
  right: number;
  bottom: number;
}

export interface ShellMessage {
  type: string;
  loadId?: string;
  box?: ShellBox | null;
  hidden?: boolean;
  [key: string]: unknown;
}

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

let run = 0;

export interface ShellOpenOptions {
  width?: number;
  height?: number;
  query?: string;
  scrim?: boolean;
  version?: number;
}

/** Opens a file page with the stub shell installed before the app mounts. */
export async function openShellPage(
  page: Page,
  {
    width = 1000,
    height = 800,
    query = `file=${VIDEO}`,
    scrim = false,
    version = SHELL_VERSION,
  }: ShellOpenOptions = {},
): Promise<void> {
  await page.context().addCookies([{ name: "lit_viewer", value: "Tester", url: FIXTURE_URL }]);
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("__seeded")) {
      localStorage.setItem("workbench-panels", "[]");
      sessionStorage.setItem("__seeded", "1");
    }
    (window as unknown as { __fixtureFollowPushes: boolean }).__fixtureFollowPushes = true;
  });
  await page.setViewportSize({ width, height });
  const params = new URLSearchParams({
    run: String(++run),
    query,
    shell: String(version),
  });
  if (scrim) params.set("scrim", "1");
  await page.goto(`${FIXTURE_URL}?${params}#mini-box`);
  await expect(page.locator("body[data-ready='1']")).toHaveCount(1);
}

export const shellPosted = (page: Page): Promise<ShellMessage[]> =>
  page.evaluate(
    () =>
      ((window as unknown as { __shellPosted?: ShellMessage[] }).__shellPosted ?? []).slice(),
  );

export const ofType = async (page: Page, type: string): Promise<ShellMessage[]> =>
  (await shellPosted(page)).filter((message) => message.type === type);

/** Delivers a message as the app's native side would. */
export const shellSend = (page: Page, message: Record<string, unknown>): Promise<void> =>
  page.evaluate((payload) => {
    (window as unknown as { __shellSend?: (m: Record<string, unknown>) => void }).__shellSend?.(
      payload,
    );
  }, message);

export async function waitForLoad(page: Page): Promise<string> {
  await expect
    .poll(async () => (await ofType(page, "media.load")).length, { timeout: 5000 })
    .toBe(1);
  const [load] = await ofType(page, "media.load");
  return load.loadId!;
}

export async function waitForBox(page: Page, count = 1): Promise<ShellMessage> {
  await expect
    .poll(async () => (await ofType(page, "media.box")).length, { timeout: 5000 })
    .toBe(count);
  const boxes = await ofType(page, "media.box");
  return boxes[count - 1];
}

/** Where the box the page asked for would be drawn in this viewport. */
export function boxRect(box: ShellBox, viewport: { width: number; height: number }): Rect {
  const left = viewport.width - box.right - box.width;
  const top = viewport.height - box.bottom - box.height;
  return {
    left,
    top,
    right: left + box.width,
    bottom: top + box.height,
    width: box.width,
    height: box.height,
  };
}

export const viewport = (page: Page) => page.evaluate(() => ({ width: innerWidth, height: innerHeight }));

/** What paints at the box's place: its own page elements must not be there. */
export function elementsAt(page: Page, rect: Rect): Promise<
  { tag: string; testid: string | null; player: boolean; focusable: boolean }[]
> {
  return page.evaluate(({ x, y }) => {
    return document.elementsFromPoint(x, y).map((el) => ({
      tag: el.tagName.toLowerCase(),
      testid: el.getAttribute("data-testid"),
      player:
        el.matches('video, iframe, [data-mini-player-box], [data-player-layer], [data-player-slot] [data-testid="player-frame"]') ||
        el.closest('[data-testid="player-frame"], [data-mini-player-box], [data-player-layer]') !== null,
      focusable:
        el.matches("button, a[href], input, select, textarea, [tabindex]") &&
        !el.hasAttribute("disabled"),
    }));
  }, { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
}

/** The fixed box a piece of text is drawn in, for a toast or a notice. */
export function fixedBoxOfText(page: Page, text: string): Promise<Rect | null> {
  return page.evaluate((label) => {
    const leaf = [...document.querySelectorAll("*")].find(
      (el) => el.childElementCount === 0 && el.textContent?.trim() === label,
    );
    let fixed: Element | null = null;
    for (let el = leaf ?? null; el; el = el.parentElement) {
      if (getComputedStyle(el).position === "fixed") {
        fixed = el;
        break;
      }
    }
    const r = fixed?.getBoundingClientRect();
    return r
      ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }
      : null;
  }, text);
}

/** Taps the app's box at the place the page last asked for. */
export async function tapAtBox(page: Page, box: ShellBox): Promise<void> {
  const size = await viewport(page);
  const rect = boxRect(box, size);
  await page.mouse.click(rect.left + rect.width / 2, rect.top + rect.height / 2);
}
