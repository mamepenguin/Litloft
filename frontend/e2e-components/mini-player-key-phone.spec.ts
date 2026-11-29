/**
 * SPEC-CORE-201 on a coarse pointer: the `i` key of a keyboard attached to a
 * phone or tablet minimizes the player into the box the width picks and
 * returns it, on the real `AppShell` behind the stub router.
 */

import { test, expect, type Page } from "@playwright/test";

import { serveFixture } from "./fixtureOrigin";
import {
  CLOSE_LABEL,
  RESTORE_LABEL,
  VIDEO,
  currentQuery,
  expectBoxWithMarkedVideo,
  readBox,
  toFile,
  toListing,
} from "./mini-player-box.measure";
import { ARCHIVE, expectBoxSize, focusBoxButton, openPhone } from "./mini-player-phone.measure";
import { callCount, expectPointer, hrefOf, lastCall, playOnPage, pressI, recordIKeys } from "./mini-player-key.measure";

test.beforeEach(async ({ context, page }) => {
  await serveFixture(context);
  await recordIKeys(page);
});

const listing = (page: Page) => page.getByTestId("fixture-listing");

async function expectMinimizedBy(page: Page, callsBefore: number, label: string) {
  await expect.poll(() => callCount(page), { message: `${label}: i navigated once` }).toBe(callsBefore + 1);
  expect((await lastCall(page))?.kind, `${label}: a push`).toBe("push");
  return expectBoxWithMarkedVideo(page, label);
}

async function expectRestoredTo(page: Page, callsBefore: number, label: string): Promise<void> {
  await expect.poll(() => callCount(page), { message: `${label}: i navigated once` }).toBe(callsBefore + 1);
  expect(hrefOf((await lastCall(page))!.href), label).toEqual({ pathname: "/drive/fixture", query: { file: VIDEO } });
  await expect.poll(() => readBox(page).then((b) => b.close), { message: `${label}: the box is gone` }).toBe(false);
  expect(await currentQuery(page)).toEqual({ path: "/drive/fixture", query: `file=${VIDEO}` });
  expect(await readBox(page)).toMatchObject({ videos: 1, marked: true, reloads: 0 });
}

async function boxFromListing(page: Page): Promise<void> {
  await openPhone(page);
  await playOnPage(page);
  await toListing(page);
  await expect(listing(page)).toBeVisible();
  await expectBoxWithMarkedVideo(page, "after leaving for the listing");
}

test.describe("SPEC-CORE-201 I1 on a coarse pointer", () => {
  test("SPEC-CORE-201 I1 (390x844): list -> video, i pushes the list's URL and boxes the same element still playing at 192x108", async ({
    page,
  }) => {
    await openPhone(page, { query: "q=keep" });
    await expect(listing(page)).toBeVisible();
    await toFile(page, VIDEO);
    await expectPointer(page, "coarse");
    await playOnPage(page);
    const before = await readBox(page);
    const callsBefore = await callCount(page);

    await pressI(page);

    const boxed = await expectMinimizedBy(page, callsBefore, "phone");
    expect(hrefOf((await lastCall(page))!.href)).toEqual({ pathname: "/drive/fixture", query: { q: "keep" } });
    expect(boxed.playing).toBe(true);
    expect(Math.abs(boxed.time - before.time)).toBeLessThanOrEqual(0.5);
    await expectBoxSize(page, 192, 108, "phone");
  });

  test("SPEC-CORE-201 I1 (820x1180): on a coarse pointer at 820px wide i boxes the video at 320x180", async ({ page }) => {
    await openPhone(page, { width: 820, height: 1180 });
    await expectPointer(page, "coarse");
    await playOnPage(page);
    const callsBefore = await callCount(page);
    await pressI(page);
    await expectMinimizedBy(page, callsBefore, "tablet");
    await expectBoxSize(page, 320, 180, "tablet");
  });

  test("SPEC-CORE-201 I4: with the overlay sidebar open i minimizes", async ({ page }) => {
    await openPhone(page);
    await playOnPage(page);
    await page.getByRole("button", { name: "Menu" }).first().click();
    await expect(page.locator("aside").filter({ visible: true }).first()).toBeVisible();
    const callsBefore = await callCount(page);
    await pressI(page);
    await expectMinimizedBy(page, callsBefore, "overlay sidebar open");
  });
});

test.describe("SPEC-CORE-201 I2 in the phone box", () => {
  test("SPEC-CORE-201 I2 (192x108): with focus on the page, i returns the box to its page keeping its time and playing", async ({ page }) => {
    await boxFromListing(page);
    await expectBoxSize(page, 192, 108, "phone box");
    await page.waitForTimeout(300);
    const before = await readBox(page);
    const callsBefore = await callCount(page);
    await pressI(page);
    await expectRestoredTo(page, callsBefore, "phone restore");
    const after = await readBox(page);
    expect(after.playing).toBe(true);
    expect(Math.abs(after.time - before.time)).toBeLessThanOrEqual(0.5);
  });

  for (const button of [CLOSE_LABEL, RESTORE_LABEL]) {
    test(`SPEC-CORE-201 I2 (192x108): with focus on the box's ${button} button, i returns the box to its page`, async ({ page }) => {
      await boxFromListing(page);
      const callsBefore = await callCount(page);
      await focusBoxButton(page, button);
      await page.keyboard.press("i");
      await expectRestoredTo(page, callsBefore, `focus on ${button}`);
    });
  }

  test("SPEC-CORE-201 I2: with the box hidden under the inspector sheet at half, i returns it to its page", async ({ page }) => {
    await boxFromListing(page);
    await toFile(page, ARCHIVE);
    await expect(page.getByTestId("mobile-inspector-peek")).toBeVisible();
    await expectBoxWithMarkedVideo(page, "over the archive page");
    await page.getByRole("button", { name: "Open the sheet" }).click();
    await expect(page.getByTestId("mobile-inspector-sheet")).toHaveAttribute("data-snap", "half");
    await page.waitForTimeout(400);
    const callsBefore = await callCount(page);
    await pressI(page);
    await expectRestoredTo(page, callsBefore, "under the sheet");
  });
});

test("SPEC-CORE-201 I3: in pseudo full screen i leaves it and boxes the same element", async ({ page }) => {
  await page.addInitScript(() => {
    Element.prototype.requestFullscreen = () => Promise.reject(new Error("refused"));
  });
  await openPhone(page);
  await playOnPage(page);
  await page.locator("[data-player-layer]").getByRole("button", { name: "Full screen", exact: true }).click();
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.playerFullscreen === "true")).toBe(true);
  await page.waitForTimeout(500);
  const callsBefore = await callCount(page);
  await pressI(page);
  await expectMinimizedBy(page, callsBefore, "from pseudo full screen");
  await expect
    .poll(() =>
      page.evaluate(() => ({
        system: document.fullscreenElement !== null,
        pseudoFrame: !!document.querySelector("[data-pseudo-fullscreen]"),
        pseudo: document.documentElement.dataset.playerFullscreen === "true",
      })),
    )
    .toEqual({ system: false, pseudoFrame: false, pseudo: false });
  await expectBoxSize(page, 192, 108, "from pseudo full screen");
});
