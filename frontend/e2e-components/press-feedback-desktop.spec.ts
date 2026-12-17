/**
 * SPEC-CORE-213 with a fine pointer that can hover: a mouse keeps today's
 * hover and `:active`, a touch press takes the same look as a mouse hover,
 * and after a touch CSS `:active` no longer lights an `active:` utility.
 */

import { test, expect, type Page } from "@playwright/test";
import { pathToFileURL } from "node:url";

import { PAGE } from "./build-bundle";

const FIXTURE = pathToFileURL(PAGE).href;

const HOVER_BG = "rgb(10, 20, 30)";
const BASE_BG = "rgb(200, 200, 200)";
const ACTIVE_BG = "rgb(40, 50, 60)";

let navigation = 0;

declare global {
  interface Window {
    __touch: (id: string, type: string) => void;
    __wait: (ms: number) => Promise<void>;
    __marked: () => string[];
  }
}

function helpers(): void {
  window.__touch = (id, type) => {
    const el = document.getElementById(id)!;
    const r = el.getBoundingClientRect();
    el.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        composed: true,
        clientX: r.left + r.width / 2,
        clientY: r.top + r.height / 2,
        pointerType: "touch",
        isPrimary: true,
        pointerId: 1,
      }),
    );
  };
  window.__wait = (ms) => new Promise((r) => setTimeout(r, ms));
  window.__marked = () =>
    [...document.querySelectorAll("[data-pressed]")].map((e) => e.id || e.tagName.toLowerCase());
}

async function open(page: Page): Promise<void> {
  await page.addInitScript(helpers);
  await page.goto(`${FIXTURE}?run=${++navigation}#press-surface`);
  await expect(page.locator("body")).toHaveAttribute("data-arrangement", "press-surface");
  await expect(page.locator("#btn")).toBeVisible();
  expect(await page.evaluate(() => matchMedia("(hover: hover)").matches)).toBe(true);
}

const bg = (page: Page, id: string) =>
  page.locator(`#${id}`).evaluate((el) => getComputedStyle(el).backgroundColor);

async function touchPress(page: Page, id: string): Promise<void> {
  await page.evaluate(async (id) => {
    window.__touch(id, "pointerdown");
    await window.__wait(150);
    window.__touch(id, "pointerup");
    await window.__wait(250);
  }, id);
}

test.describe("SPEC-CORE-213 I4 a mouse keeps today's hover and :active", () => {
  test("a mouse pointerdown after a touch marks nothing and takes data-input off <html>, while its hover and :active look as before", async ({
    page,
  }) => {
    await open(page);

    await touchPress(page, "btn");
    expect(await page.evaluate(() => document.documentElement.getAttribute("data-input"))).toBe("touch");

    await page.locator("#btn").hover();
    await page.waitForTimeout(300);
    expect(await bg(page, "btn")).toBe(HOVER_BG);
    await page.mouse.down();
    await page.waitForTimeout(150);
    expect(await page.evaluate(() => window.__marked())).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.hasAttribute("data-input"))).toBe(false);
    await page.mouse.up();

    await page.locator("#act").hover();
    await page.mouse.down();
    expect(await bg(page, "act")).toBe(ACTIVE_BG);
    await page.mouse.up();
  });

  test("after a touch, CSS :active lights no active: utility; after a mouse press it does again", async ({ page }) => {
    await open(page);

    await touchPress(page, "btn");
    await page.locator("#act").focus();
    await page.keyboard.down("Space");
    const afterTouch = await bg(page, "act");
    await page.keyboard.up("Space");

    await page.locator("#btn").hover();
    await page.mouse.down();
    await page.mouse.up();
    await page.locator("#act").focus();
    await page.keyboard.down("Space");
    const afterMouse = await bg(page, "act");
    await page.keyboard.up("Space");

    expect({ afterTouch, afterMouse }).toEqual({ afterTouch: BASE_BG, afterMouse: ACTIVE_BG });
  });
});

test.describe("SPEC-CORE-213 §1 a touch press takes the look of a mouse hover", () => {
  test("a hover: utility: the pressed background is the hovered one", async ({ page }) => {
    await open(page);
    await page.locator("#btn").hover();
    await page.waitForTimeout(300);
    const hovered = await bg(page, "btn");
    await page.mouse.move(1, 1);
    await page.waitForTimeout(300);
    const pressed = await page.evaluate(async () => {
      window.__touch("btn", "pointerdown");
      await window.__wait(150);
      const value = getComputedStyle(document.getElementById("btn")!).backgroundColor;
      window.__touch("btn", "pointerup");
      return value;
    });
    expect({ hovered, pressed }).toEqual({ hovered: HOVER_BG, pressed: HOVER_BG });
  });

  test("a hover-only reveal shows under a mouse hover and stays hidden under a press, while the group's colour follows both", async ({
    page,
  }) => {
    await open(page);
    const read = () =>
      page.evaluate(() => ({
        reveal: getComputedStyle(document.getElementById("grp-reveal")!).opacity,
        title: getComputedStyle(document.getElementById("grp-title")!).color,
      }));
    await page.mouse.move(1, 1);
    await page.waitForTimeout(300);
    const rest = await read();
    await page.locator("#grp").hover();
    await page.waitForTimeout(300);
    const hovered = await read();
    await page.mouse.move(1, 1);
    await page.waitForTimeout(300);
    await page.evaluate(async () => {
      window.__touch("grp", "pointerdown");
      await window.__wait(150);
    });
    const pressed = await read();
    await page.evaluate(() => window.__touch("grp", "pointerup"));

    expect({ rest, hovered, pressed }).toEqual({
      rest: { reveal: "0", title: "rgb(0, 0, 0)" },
      hovered: { reveal: "1", title: "rgb(200, 0, 0)" },
      pressed: { reveal: "0", title: "rgb(200, 0, 0)" },
    });
  });

  for (const id of ["md-link", "wiki", "wb-toggle", "wb-close"]) {
    test(`the direct :hover rule on #${id} also applies, at once, to a pressed element`, async ({ page }) => {
      await open(page);
      const look = () =>
        page.locator(`#${id}`).evaluate((el) => {
          const s = getComputedStyle(el);
          return [s.color, s.backgroundColor, s.textDecorationLine, s.textDecorationColor, s.borderColor].join("|");
        });
      await page.mouse.move(1, 1);
      await page.waitForTimeout(300);
      const rest = await look();
      await page.locator(`#${id}`).hover();
      await page.waitForTimeout(300);
      const hovered = await look();
      expect(hovered, "the rule draws something different under a mouse hover").not.toBe(rest);
      await page.mouse.move(1, 1);
      await page.waitForTimeout(300);

      const pressed = await page.evaluate(async (id) => {
        window.__touch(id, "pointerdown");
        await window.__wait(150);
        const s = getComputedStyle(document.getElementById(id)!);
        const value = {
          look: [s.color, s.backgroundColor, s.textDecorationLine, s.textDecorationColor, s.borderColor].join("|"),
          duration: s.transitionDuration,
        };
        window.__touch(id, "pointerup");
        return value;
      }, id);
      expect(pressed.look).toBe(hovered);
      expect(pressed.duration.split(",").every((d) => d.trim() === "0s")).toBe(true);
    });
  }
});
