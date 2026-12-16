/**
 * SPEC-CORE-209 I6 and I8 in a real browser, where a scroll offset only holds
 * if the rows it scrolls over are laid out when it is set.
 */

import { test, expect, type Page } from "@playwright/test";
import { pathToFileURL } from "node:url";

import { PAGE } from "./build-bundle";

const FIXTURE = pathToFileURL(PAGE).href;
const SCROLLER = "#listing-scroller";

async function open(page: Page): Promise<void> {
  await page.goto(`${FIXTURE}#listing-revisit`);
  await page.locator("body[data-ready='1']").waitFor({ state: "attached" });
  await page.waitForFunction(() => typeof window.__listingShow === "function");
}

async function show(page: Page, folder: string): Promise<void> {
  await page.evaluate((f) => window.__listingShow!(f), folder);
  await page.getByText(`Title ${folder}-29`, { exact: true }).first().waitFor({ state: "attached" });
}

/** Scroll the listing and let the debounced snapshot write settle. */
async function scrollTo(page: Page, top: number): Promise<void> {
  await page.evaluate(
    ([selector, y]) => {
      const el = document.querySelector<HTMLElement>(selector as string)!;
      el.scrollTop = y as number;
      el.dispatchEvent(new Event("scroll"));
    },
    [SCROLLER, top] as const,
  );
  await page.waitForFunction(
    (y) => JSON.parse(window.sessionStorage.getItem("hv_list_snapshot") ?? "null")?.scrollY === y,
    top,
  );
  expect(await scrollTop(page)).toBe(top);
}

const scrollTop = (page: Page) =>
  page.evaluate((selector) => document.querySelector<HTMLElement>(selector)!.scrollTop, SCROLLER);

test("SPEC-CORE-209 I6 a listing opened again is at its saved scroll position on the first frame", async ({ page }) => {
  await open(page);
  await show(page, "alpha");
  await scrollTo(page, 600);
  await show(page, "beta");
  await scrollTo(page, 120);

  await page.evaluate(() => window.__listingHold!(true));
  const firstFrame = await page.evaluate(
    ([selector]) =>
      new Promise<{ rows: boolean; top: number }>((resolve) => {
        window.__listingShow!("alpha");
        requestAnimationFrame(() => {
          const el = document.querySelector<HTMLElement>(selector)!;
          resolve({
            rows: [...el.querySelectorAll("*")].some((n) => n.textContent === "Title alpha-29"),
            top: el.scrollTop,
          });
        });
      }),
    [SCROLLER] as const,
  );

  expect(firstFrame).toEqual({ rows: true, top: 600 });
});

test("SPEC-CORE-209 I6 a listing reopened from a view page restores its scroll position and does not save zero", async ({ page }) => {
  await open(page);
  await show(page, "alpha");
  await scrollTo(page, 600);

  // Leaving for a cross-folder view unmounts the folder-tree layout with its scroller.
  await page.evaluate(() => window.__listingShow!(null));
  await page.evaluate(() => window.__listingHold!(true));
  const firstFrame = await page.evaluate(
    ([selector]) =>
      new Promise<{ rows: boolean; top: number }>((resolve) => {
        window.__listingShow!("alpha");
        requestAnimationFrame(() => {
          const el = document.querySelector<HTMLElement>(selector)!;
          resolve({
            rows: [...el.querySelectorAll("*")].some((n) => n.textContent === "Title alpha-29"),
            top: el.scrollTop,
          });
        });
      }),
    [SCROLLER] as const,
  );

  expect(firstFrame).toEqual({ rows: true, top: 600 });

  await page.waitForTimeout(250);
  const savedWhileOpen = await page.evaluate(() =>
    JSON.parse(window.sessionStorage.getItem("hv_list_snapshot") ?? "null")?.scrollY,
  );
  expect(savedWhileOpen).toBe(600);

  await page.evaluate(() => window.__listingShow!(null));
  const savedAfterLeave = await page.evaluate(() =>
    JSON.parse(window.sessionStorage.getItem("hv_list_snapshot") ?? "null")?.scrollY,
  );
  expect(savedAfterLeave).toBe(600);
});

test("SPEC-CORE-209 I8 a refresh keeps the rows and the scroll position, before and after it answers", async ({ page }) => {
  await open(page);
  await show(page, "alpha");
  await scrollTo(page, 600);

  const changed = Array.from({ length: 30 }, (_, i) => (i === 1 ? "alpha-new" : `alpha-${i}`));
  const sent = await page.evaluate(() => window.__listingRequests!.length);
  await page.evaluate((ids) => {
    window.__listingSetFiles!("alpha", ids);
    window.__listingHold!(true);
    window.__listingEvent!();
  }, changed);
  await page.waitForFunction((n) => window.__listingRequests!.length > n, sent);

  expect(await page.getByText("Title alpha-29", { exact: true }).count()).toBeGreaterThan(0);
  expect(await scrollTop(page)).toBe(600);

  await page.evaluate(() => window.__listingHold!(false));
  await page.getByText("Title alpha-new", { exact: true }).first().waitFor({ state: "attached" });

  expect(await scrollTop(page)).toBe(600);
});
