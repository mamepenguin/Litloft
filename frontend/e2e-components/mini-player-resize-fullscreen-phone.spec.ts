/**
 * SPEC-CORE-200 I10 / I7 as revised by SPEC-CORE-203: full screen entered on
 * the file page survives a turn to the phone's portrait width; leaving the
 * page after it boxes the 192x108 phone box with the same element.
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
import { expectBoxSize, playerFrame, swipe } from "./mini-player-phone.measure";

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

test("SPEC-CORE-200 I10 / I7 as revised: full screen entered on the file page survives the turn, and leaving the page afterwards boxes the phone box with the same element", async ({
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

  const frame = await playerFrame(page);
  // A tap on the picture reveals the touch controls that hold full screen.
  await page.touchscreen.tap(frame.x + frame.width / 2, frame.y + frame.height / 2);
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
  const full = (await page.locator('[data-testid="player-frame"]').boundingBox())!;
  expect(Math.round(full.width), "the frame still covers the viewport").toBe(390);
  expect(Math.round(full.height)).toBe(844);

  // Leaving full screen returns to the file page, still playing.
  const from = { x: full.x + full.width * 0.2, y: full.y + full.height * 0.3 };
  await swipe(page, from, { x: from.x, y: from.y + 180 });
  await expect.poll(() => pseudoFullscreen(page)).toBe(false);
  await expect.poll(() => playerFrameIsFixed(page)).toBe(false);
  expect(await page.evaluate(() => document.fullscreenElement)).toBeNull();

  await toListing(page);
  await expectBoxSize(page, 192, 108, "after leaving full screen");
  const boxed = await expectBoxWithMarkedVideo(page, "after leaving full screen");
  expect(boxed.playing).toBe(true);
});
