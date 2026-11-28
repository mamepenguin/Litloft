/**
 * SPEC-CORE-200 I7: a 320x180 box in fake full screen turns into the phone box
 * when the viewport narrows; the full screen goes with the box it was entered
 * from, and the picture stays the same element in the 192x108 box.
 */

import { test, expect } from "@playwright/test";

import { serveFixture } from "./fixtureOrigin";
import {
  expectBoxWithMarkedVideo,
  markVideo,
  openMiniBox,
  playVideo,
  toListing,
} from "./mini-player-box.measure";
import { expectBoxSize } from "./mini-player-phone.measure";

test.beforeEach(({ context }) => serveFixture(context));

const playerFrameIsFixed = (page: import("@playwright/test").Page) =>
  page.evaluate(
    () =>
      document
        .querySelector('[data-testid="player-frame"]')
        ?.classList.contains("fixed") ?? false,
  );

test("SPEC-CORE-200 I7: resizing the 320x180 box in full screen into the phone box leaves full screen and keeps the same element", async ({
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
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.dataset.playerFullscreen === "true",
      ),
    )
    .toBe(true);
  await expect.poll(() => playerFrameIsFixed(page), {
    message: "pinned in full screen",
  }).toBe(true);

  await page.setViewportSize({ width: 390, height: 844 });
  await expectBoxSize(page, 192, 108, "portrait");

  await expect
    .poll(() => playerFrameIsFixed(page))
    .toBe(false);
  expect(await page.evaluate(() => document.fullscreenElement)).toBeNull();
  expect(
    await page.evaluate(() => document.documentElement.dataset.playerFullscreen),
  ).toBeUndefined();
  const boxed = await expectBoxWithMarkedVideo(page, "after the resize");
  expect(boxed.playing).toBe(true);
});
