/**
 * Steps and readings for the `i` key that minimizes the player into the mini
 * player box and returns it (SPEC-CORE-201), on the `mini-box` arrangement.
 */

import { expect, type BrowserContext, type Page } from "@playwright/test";

import jaMessages from "../src/messages-core/ja.json";
import { blur, currentQuery, markVideo, playVideo, readBox } from "./mini-player-box.measure";
import { routerCalls, type RouterCall } from "./mini-player-phone.measure";

export const MINI_SECTION_EN = "Mini player";
export const MINIMIZE_ROW_EN = "Send to the mini player";
export const RETURN_ROW_EN = "Return the mini player";

const jaShortcuts = (jaMessages as unknown as Record<string, Record<string, string | undefined>>).shortcuts;
export const SHEET_TITLE_JA = jaShortcuts.title as string;
export const MINI_SECTION_JA = jaShortcuts.miniPlayerSection;
export const MINIMIZE_ROW_JA = jaShortcuts.miniPlayerMinimize;
export const RETURN_ROW_JA = jaShortcuts.miniPlayerReturn;

export interface KeyRecord {
  key: string;
  repeat: boolean;
  prevented: boolean;
}

/**
 * Logs every keydown of `i` / `I` the page sees. Capture on window so a
 * handler that stops propagation cannot hide it; `defaultPrevented` is read
 * after the dispatch has finished, so a handler that runs later still counts.
 */
export function recordIKeys(page: Page): Promise<void> {
  return page.addInitScript(() => {
    const log: { key: string; repeat: boolean; prevented: boolean }[] = [];
    (window as unknown as { __iKeys: typeof log }).__iKeys = log;
    window.addEventListener(
      "keydown",
      (event) => {
        if (event.key !== "i" && event.key !== "I") return;
        const entry = { key: event.key, repeat: event.repeat, prevented: false };
        log.push(entry);
        setTimeout(() => {
          entry.prevented = event.defaultPrevented;
        }, 0);
      },
      true,
    );
  });
}

export const iKeys = (page: Page): Promise<KeyRecord[]> =>
  page.evaluate(() => (window as unknown as { __iKeys: KeyRecord[] }).__iKeys.slice());

export const callCount = (page: Page) => routerCalls(page).then((c) => c.length);

export async function lastCall(page: Page): Promise<RouterCall | undefined> {
  const calls = await routerCalls(page);
  return calls[calls.length - 1];
}

export const hrefOf = (href: string) => {
  const url = new URL(href, "http://fixture.invalid");
  return { pathname: url.pathname, query: Object.fromEntries(url.searchParams) };
};

/** Presses a bare `i` with focus on the page. */
export async function pressI(page: Page): Promise<void> {
  await blur(page);
  await page.keyboard.press("i");
}

/** Plays the first video on its page and tags it. */
export async function playOnPage(page: Page): Promise<void> {
  await playVideo(page);
  await markVideo(page);
}

export interface Before {
  calls: number;
  query: { path: string; query: string };
  marked: boolean;
  playing: boolean;
}

/** What a key that does nothing must leave as it was. */
export async function capture(page: Page): Promise<Before> {
  const box = await readBox(page);
  return { calls: await callCount(page), query: await currentQuery(page), marked: box.marked, playing: box.playing };
}

/**
 * Waits long enough for a key that acted to have navigated, then checks
 * that nothing did: no router call, the same URL, the player still on its
 * page in the same play state.
 */
export async function expectNothingHappened(page: Page, before: Before, label: string): Promise<void> {
  await page.waitForTimeout(400);
  expect(await callCount(page), `${label}: no navigation`).toBe(before.calls);
  expect(await currentQuery(page), `${label}: the same URL`).toEqual(before.query);
  const box = await readBox(page);
  expect(
    { close: box.close, restore: box.restore, marked: box.marked, playing: box.playing },
    `${label}: the player unchanged on its page`,
  ).toEqual({ close: false, restore: false, marked: before.marked, playing: before.playing });
}

export async function expectPointer(page: Page, pointer: "fine" | "coarse"): Promise<void> {
  expect(
    await page.evaluate((p) => matchMedia(`(pointer: ${p})`).matches, pointer),
    `the page sees a ${pointer} pointer`,
  ).toBe(true);
}

/** The last `i` keydown the page saw reached it and was not consumed. */
export async function expectLastINotConsumed(page: Page, label: string): Promise<void> {
  await page.waitForTimeout(50);
  const keys = await iKeys(page);
  expect(keys.length, `${label}: the page saw the key`).toBeGreaterThan(0);
  expect(keys[keys.length - 1].prevented, `${label}: the key is not consumed`).toBe(false);
}

/** The desktop project reports a coarse pointer; I1 also asks for a fine one. */
export async function emulateFinePointer(page: Page, context: BrowserContext): Promise<void> {
  const client = await context.newCDPSession(page);
  await client.send("Emulation.setEmulatedMedia", {
    features: [
      { name: "pointer", value: "fine" },
      { name: "any-pointer", value: "fine" },
      { name: "hover", value: "hover" },
    ],
  });
}

export interface SheetReading {
  /** Every line of the sheet's text, trimmed, empty ones dropped. */
  lines: string[];
  /** The section heading is drawn as a text of its own. */
  hasSection: boolean;
  /** The rows drawn, among the two this spec adds. */
  rows: string[];
  /** For each drawn row: the text of its row without the label (the key cap). */
  keys: Record<string, string>;
  /**
   * The smallest element holding both the section heading and a drawn row
   * also holds one of the player's own rows.
   */
  sharesPlayerSection: boolean;
}

/** Opens the shortcut sheet with `?`, reads it, and closes it. */
export async function readSheet(
  page: Page,
  { title = "Keyboard Shortcuts", section = MINI_SECTION_EN, rows = [MINIMIZE_ROW_EN, RETURN_ROW_EN], playerRow = "Play / Pause" } = {},
): Promise<SheetReading> {
  await blur(page);
  await page.keyboard.press("?");
  const sheet = page.getByRole("dialog", { name: title }).first();
  await expect(sheet).toBeVisible();
  const reading = await sheet.evaluate(
    (root, { section, rows, playerRow }) => {
      const lines = (root as HTMLElement).innerText
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);
      const exact = (text: string) =>
        [...root.querySelectorAll<HTMLElement>("*")].find(
          (el) => el.textContent?.trim() === text && [...el.children].every((c) => c.textContent?.trim() !== text),
        ) ?? null;
      const heading = section ? exact(section) : null;
      const drawn = rows.filter((r) => !!r && !!exact(r));
      const keys: Record<string, string> = {};
      let shares = false;
      for (const label of drawn) {
        const el = exact(label)!;
        const row = el.parentElement!;
        keys[label] = (row.textContent ?? "").replace(label, "").trim();
        if (heading) {
          let common: Element | null = heading;
          while (common && !common.contains(el)) common = common.parentElement;
          if (common && (common.textContent ?? "").includes(playerRow)) shares = true;
        }
      }
      return { lines, hasSection: !!heading, rows: drawn, keys, sharesPlayerSection: shares };
    },
    { section, rows, playerRow },
  );
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  return reading;
}
