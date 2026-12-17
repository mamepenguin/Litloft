import { test, expect, type Page } from "@playwright/test";
import { pathToFileURL } from "node:url";

import { PAGE } from "./build-bundle";

const FIXTURE = pathToFileURL(PAGE).href;
const SCROLLER = "[data-testid='mobile-inspector-content']";
const SURFACE = "[data-testid='mobile-inspector-surface']";
const OFFERS = 12;

let navigation = 0;

async function readSheet(page: Page) {
  return page.evaluate(
    ([scrollerSel, surfaceSel]) => {
      const scroller = document.querySelector(scrollerSel)!;
      const surface = document.querySelector(surfaceSel)!.getBoundingClientRect();
      return {
        top: Math.round(surface.top * 100) / 100,
        bottom: Math.round(surface.bottom * 100) / 100,
        scrollTop: scroller.scrollTop,
        scrollHeight: scroller.scrollHeight,
      };
    },
    [SCROLLER, SURFACE] as const,
  );
}

async function openSheet(
  page: Page,
  {
    state,
    width,
    height = 714,
    content = "long",
  }: { state: string; width: number; height?: number; content?: string },
): Promise<void> {
  await page.setViewportSize({ width, height });
  await page.goto(
    `${FIXTURE}?run=${++navigation}&state=${state}&player=0&content=${content}&ai=${OFFERS}#phone-sheet`,
  );
  await expect(page.locator("body")).toHaveAttribute("data-ready", "1");
  const trigger = page.getByRole("button", { name: "AI", exact: true });
  await expect(trigger).toBeVisible();
  await expect(page.locator(SURFACE)).toBeVisible();
  // A click scrolls to a button out of view, which would be read as the menu's doing.
  await trigger.scrollIntoViewIfNeeded();
  await expect
    .poll(async () => {
      const before = await readSheet(page);
      await page.waitForTimeout(80);
      return (await readSheet(page)).top === before.top;
    })
    .toBe(true);
}

async function openMenu(page: Page): Promise<void> {
  await page.getByRole("button", { name: "AI", exact: true }).click();
  await expect(page.getByRole("menu")).toBeVisible();
}

/**
 * Not Escape: a raised sheet answers the same press and starts to leave, so
 * what is read next would depend on how far it has got.
 */
async function pressOutsideMenu(page: Page): Promise<void> {
  await page.touchscreen.tap(page.viewportSize()!.width / 2, 4);
}

/**
 * Read on the frame after the key: the sheet answers the same press and takes
 * the menu with it when it has left, which would hide a menu that did not close.
 *
 * The idle wait: a menu is drawn a task or two before the shortcut stack hears
 * of it, and a key pressed between the two is not the menu's.
 */
async function menuOnTheFrameAfterEscape(page: Page): Promise<string | undefined> {
  await page.evaluate(async () => {
    await new Promise((resolve) => requestIdleCallback(resolve));
    window.addEventListener(
      "keydown",
      () =>
        requestAnimationFrame(() => {
          const menu = document.querySelector('[role="menu"]');
          document.body.dataset.menuAfterEscape = menu ? "open" : "closed";
        }),
      { once: true, capture: true },
    );
  });
  await page.keyboard.press("Escape");
  await expect(page.locator("body")).toHaveAttribute("data-menu-after-escape", /./);
  return page.evaluate(() => document.body.dataset.menuAfterEscape);
}

for (const width of [375, 700]) {
  for (const state of ["half", "full"]) {
    test.describe(`SPEC-ADDON-215 I11 at ${width}px, sheet ${state}`, () => {
      test("every row is reachable without moving the sheet", async ({ page }) => {
        await openSheet(page, { state, width, height: 420 });
        const before = await readSheet(page);
        await openMenu(page);

        const rows = page.getByRole("menuitem");
        await expect(rows).toHaveCount(OFFERS);
        for (let index = 0; index < OFFERS; index += 1) {
          const row = await rows.nth(index).evaluate((el) => {
            el.scrollIntoView({ block: "nearest" });
            const r = el.getBoundingClientRect();
            const hit = document.elementFromPoint(
              r.left + r.width / 2,
              r.top + r.height / 2,
            );
            return {
              onScreen:
                r.left >= 0 &&
                r.top >= 0 &&
                r.right <= window.innerWidth &&
                r.bottom <= window.innerHeight,
              hit: el.contains(hit),
            };
          });
          expect(row, `row ${index + 1}`).toEqual({ onScreen: true, hit: true });
        }
        expect(await readSheet(page)).toEqual(before);

        await expect(rows.first()).toBeDisabled();
        await rows.last().click();
        await expect(page.locator("body")).toHaveAttribute(
          "data-ai-ran",
          String(OFFERS),
        );
        await expect(page.getByRole("menu")).toHaveCount(0);
      });

      for (const content of ["short", "long"]) {
        test(`opening and closing leaves the scroller alone, ${content} content`, async ({
          page,
        }) => {
          await openSheet(page, { state, width, content });
          const before = await readSheet(page);
          await openMenu(page);
          expect(await readSheet(page)).toEqual(before);
          await pressOutsideMenu(page);
          await expect(page.getByRole("menu")).toHaveCount(0);
          expect(await readSheet(page)).toEqual(before);
        });
      }
    });
  }

  test(`SPEC-ADDON-215 I11 at ${width}px a press outside closes the menu and nothing else`, async ({
    page,
  }) => {
    await openSheet(page, { state: "full", width });
    const button = page.locator("#sheet-button");
    const box = (await button.boundingBox())!;
    const press = () =>
      page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);

    await openMenu(page);
    await press();
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(button).toHaveAttribute("data-clicks", "0");
    await press();
    await expect(button).toHaveAttribute("data-clicks", "1");
  });
}

for (const state of ["half", "full"]) {
  test(`SPEC-ADDON-215 I11 Escape closes the menu over the sheet at ${state}`, async ({
    page,
  }) => {
    await openSheet(page, { state, width: 375 });
    await openMenu(page);
    expect(await menuOnTheFrameAfterEscape(page)).toBe("closed");
  });
}

test("SPEC-ADDON-215 I11 at 768px the menu hangs from its button", async ({ page }) => {
  await openSheet(page, { state: "full", width: 768 });
  await openMenu(page);
  const trigger = (await page
    .getByRole("button", { name: "AI", exact: true })
    .boundingBox())!;
  const menu = (await page.getByRole("menu").boundingBox())!;
  const gap =
    menu.y > trigger.y
      ? menu.y - (trigger.y + trigger.height)
      : trigger.y - (menu.y + menu.height);
  expect(gap).toBeGreaterThanOrEqual(0);
  expect(gap).toBeLessThan(12);
  const aligned = Math.min(
    Math.abs(menu.x - trigger.x),
    Math.abs(menu.x + menu.width - trigger.x - trigger.width),
  );
  expect(aligned).toBeLessThanOrEqual(1);
  await expect(page.getByRole("menuitem").first()).toBeDisabled();
});
