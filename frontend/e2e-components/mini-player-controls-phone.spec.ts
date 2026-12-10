/**
 * SPEC-CORE-203 on a coarse pointer (the touch project's `hasTouch`): the
 * box is the picture alone, both buttons always drawn at its top corners, a
 * display-only 3px line along its bottom edge, and a tap anywhere else
 * restores, at the phone width and at 1280px.
 */

import { test, expect, type Page } from "@playwright/test";

import { serveFixture } from "./fixtureOrigin";
import { markVideo, openMiniBox, pauseAt, playVideo, toListing, type OpenOptions } from "./mini-player-box.measure";
import {
  blurAll,
  boxControls,
  emulatePointer,
  expectBoxSize,
  expectCornerButtons,
  lastKey,
  openControls,
  readControls,
  recordKeys,
  scripted,
  waitForControls,
  type ControlsReading,
} from "./mini-player-controls.measure";

test.beforeEach(async ({ context, page }) => {
  await serveFixture(context);
  await recordKeys(page);
  await emulatePointer(page, context, "coarse");
});

async function boxNative(page: Page, options: OpenOptions): Promise<ControlsReading> {
  await openMiniBox(page, options);
  await playVideo(page);
  await markVideo(page);
  await toListing(page);
  await expect(page.getByTestId("fixture-listing")).toBeVisible();
  return waitForControls(page, "boxed");
}

const video = (page: Page) =>
  page.evaluate(() => {
    const v = document.querySelector("video") as (HTMLVideoElement & { __mark?: number; __reloads?: number }) | null;
    return {
      marked: v?.__mark === 198,
      reloads: v?.__reloads ?? 0,
      paused: v ? v.paused : true,
      time: v ? v.currentTime : NaN,
      duration: v ? v.duration : NaN,
      controls: v ? v.hasAttribute("controls") : false,
      inert: v ? !!v.closest("[inert]") : false,
    };
  });

for (const [viewport, picture] of [
  [{ width: 1280, height: 800 }, { width: 320, height: 180 }],
  [{ width: 390, height: 844 }, { width: 192, height: 108 }],
] as const) {
  const size = `${viewport.width}x${viewport.height}`;

  test(`SPEC-CORE-203 I3/I4 (coarse, ${size}): the box is the ${picture.width}x${picture.height} picture with play / pause at its top-left corner and Close at its top-right, both drawn, no title strip and no seek bar`, async ({
    page,
  }) => {
    await boxNative(page, viewport);
    const r = await expectBoxSize(page, picture.width, picture.height, "coarse");
    expectCornerButtons(r, `coarse ${size}`);
    expect([r.playPause!.opacity, r.close!.opacity], "both buttons drawn with nothing over the box").toEqual([1, 1]);
    expect(r.strip, "no title strip").toBeNull();
    expect(r.slider, "no seek bar").toBeNull();
  });

  if (viewport.width === 1280) test(`SPEC-CORE-203 I4 / SPEC-CORE-200 I4 as revised (coarse, ${size}): the line is 3px along the bottom edge and its fill is currentTime / duration of the box's width within 2px`, async ({
    page,
  }) => {
    await boxNative(page, viewport);
    await pauseAt(page, 1.5);
    await page.waitForTimeout(200);
    const v = await video(page);
    const r = (await readControls(page))!;
    const expected = (v.time / v.duration) * r.box.width;
    const lines = r.bars.filter((b) => Math.round(b.height) === 3);
    expect(lines.length, "a 3px line").toBeGreaterThan(0);
    expect(
      lines.some((b) => Math.abs(b.width - expected) <= 2),
      `a fill ${expected.toFixed(1)}px wide among ${JSON.stringify(lines.map((b) => b.width))}`,
    ).toBe(true);
  });
}

test("SPEC-CORE-203 I1 (coarse, 320): nothing of the player's controls is drawn in the box, the <video> has no controls attribute and its subtree is inert", async ({
  page,
}) => {
  const r = await boxNative(page, { width: 1280, height: 800 });
  const v = await video(page);
  expect(v.controls).toBe(false);
  expect(v.inert).toBe(true);
  const drawn = await page.evaluate((box) => {
    const inside = (e: DOMRect) =>
      e.width > 0 && e.left >= box.left - 1 && e.right <= box.right + 1 && e.top >= box.top - 1 && e.bottom <= box.bottom + 1;
    return [...document.querySelectorAll("button")]
      .filter(
        (b) =>
          inside(b.getBoundingClientRect()) &&
          b.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
          !b.closest("[inert]"),
      )
      .map((b) => b.getAttribute("aria-label") ?? b.textContent?.trim() ?? "");
  }, r.box);
  expect(drawn.filter((name) => name === "Full screen" || name === "Settings"), "no player control").toEqual([]);
});

test("SPEC-CORE-203 I6 (coarse): with no keyboard focus Space toggles play and → seeks +10 s, consumed", async ({ page }) => {
  await openControls(page, { width: 1280, height: 800 });
  await boxControls(page);
  await blurAll(page);
  await page.keyboard.press("Space");
  await expect.poll(() => scripted(page).then((s) => s.toggles)).toBe(1);
  expect((await lastKey(page))?.prevented).toBe(true);
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => scripted(page).then((s) => s.seeks.length)).toBe(1);
  expect(Math.abs((await scripted(page)).seeks[0] - 40), "→ to +10 s").toBeLessThanOrEqual(1);
});
