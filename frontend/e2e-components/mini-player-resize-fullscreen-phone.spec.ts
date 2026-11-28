/**
 * SPEC-CORE-200 I10 / I7: full screen entered from the 320x180 box survives a
 * turn to the phone's portrait width; the box becomes the 192x108 phone box
 * when that full screen ends, with the same element.
 */

import { test, expect, type Page } from "@playwright/test";

import { serveFixture } from "./fixtureOrigin";
import {
  expectBoxWithMarkedVideo,
  markVideo,
  openMiniBox,
  playVideo,
  toListing,
} from "./mini-player-box.measure";
import { expectBoxSize, swipe } from "./mini-player-phone.measure";

test.beforeEach(({ context }) => serveFixture(context));

const playerFrameIsFixed = (page: Page) =>
  page.evaluate(
    () =>
      document
        .querySelector('[data-testid="player-frame"]')
        ?.classList.contains("fixed") ?? false,
  );

const pseudoFullscreen = (page: Page) =>
  page.evaluate(
    () => document.documentElement.dataset.playerFullscreen === "true",
  );

test("SPEC-CORE-200 I10 / I7: turning upright in full screen keeps it, and the phone box appears when it ends with the same element", async ({
  page,
}) => {
  // iPhone Safari has no element fullscreen, and Chromium's refusal is what
  // the pseudo path stands in for on a touch device.
  await page.addInitScript(() => {
    Element.prototype.requestFullscreen = () =>
      Promise.reject(new Error("refused"));
  });

  await openMiniBox(page, { width: 844, height: 390 });
  await playVideo(page);
  await markVideo(page);
  await toListing(page);
  await expectBoxWithMarkedVideo(page, "the 320x180 box");
  await expectBoxSize(page, 320, 180, "landscape");

  const box = page.locator('[data-mini-player-box="true"]');
  const rect = (await box.boundingBox())!;
  // A tap on the picture reveals the touch controls that hold full screen.
  await page.touchscreen.tap(
    rect.x + rect.width / 2,
    rect.y + rect.height / 2,
  );
  await page
    .locator("[data-player-layer]")
    .getByRole("button", { name: "Full screen", exact: true })
    .click();
  await expect.poll(() => pseudoFullscreen(page)).toBe(true);
  await expect.poll(() => playerFrameIsFixed(page)).toBe(true);

  await page.setViewportSize({ width: 390, height: 844 });
  // I10: the turn leaves the full screen the viewer entered as it was.
  await page.waitForTimeout(300);
  expect(await pseudoFullscreen(page), "still full screen").toBe(true);
  const frame = (await page
    .locator('[data-testid="player-frame"]')
    .boundingBox())!;
  expect(Math.round(frame.width), "the frame still covers the viewport").toBe(390);
  expect(Math.round(frame.height)).toBe(844);
  const full = await expectBoxWithMarkedVideo(page, "still full screen");
  expect(full.playing).toBe(true);

  // Leaving full screen shows the phone box, still playing the same element.
  const from = {
    x: frame.x + frame.width * 0.2,
    y: frame.y + frame.height * 0.3,
  };
  await swipe(page, from, { x: from.x, y: from.y + 180 });
  await expect.poll(() => pseudoFullscreen(page)).toBe(false);
  await expectBoxSize(page, 192, 108, "after leaving full screen");
  await expect.poll(() => playerFrameIsFixed(page)).toBe(false);
  expect(await page.evaluate(() => document.fullscreenElement)).toBeNull();
  const boxed = await expectBoxWithMarkedVideo(page, "after leaving full screen");
  expect(boxed.playing).toBe(true);
});
