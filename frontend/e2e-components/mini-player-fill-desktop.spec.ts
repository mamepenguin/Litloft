/**
 * SPEC-CORE-214 I7: the mini player's hairline fill and seek fill are drawn
 * at the track's width and scaled with `scaleX(fraction)`; the per-frame
 * fraction never narrows a fill with a percentage width.
 */

import { test, expect, type Page } from "@playwright/test";

import { serveFixture } from "./fixtureOrigin";
import { markVideo, openMiniBox, pauseAt, playVideo, toListing } from "./mini-player-box.measure";
import { emulatePointer, installPointerChange, waitForControls } from "./mini-player-controls.measure";

test.beforeEach(async ({ context, page }) => {
  await serveFixture(context);
  await installPointerChange(page);
  await emulatePointer(page, context, "fine");
});

async function fills(page: Page) {
  return page.evaluate(() => {
    const out = { scales: [] as number[], widths: [] as string[] };
    for (const el of document.querySelectorAll<HTMLElement>("[style]")) {
      const m = el.style.transform.match(/scaleX\(\s*([\d.eE+-]+)\s*\)/);
      if (m) out.scales.push(Number(m[1]));
      if (/%$/.test(el.style.width) && el.style.width !== "100%") out.widths.push(el.style.width);
    }
    return out;
  });
}

test("SPEC-CORE-214 I7: a boxed video paused a quarter of the way in fills its bars with scaleX(0.25), not a percentage width", async ({
  page,
}) => {
  await openMiniBox(page);
  await playVideo(page);
  await markVideo(page);
  await toListing(page);
  await expect(page.getByTestId("fixture-listing")).toBeVisible();
  await waitForControls(page, "boxed");

  const duration = await page.locator("video").evaluate((el) => (el as HTMLVideoElement).duration);
  expect(Number.isFinite(duration) && duration > 0).toBe(true);
  await pauseAt(page, duration / 4);
  await page.mouse.move(5, 5);
  await page.waitForTimeout(300);

  const read = await fills(page);
  expect(read.widths, "fills narrowed with a percentage width").toEqual([]);
  expect(read.scales.some((f) => Math.abs(f - 0.25) < 0.02), `scaleX values ${read.scales.join(", ")}`).toBe(true);
});
