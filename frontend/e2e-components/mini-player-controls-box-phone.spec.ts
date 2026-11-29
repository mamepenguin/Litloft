/**
 * SPEC-CORE-200 step 4 / I9: a provider player that mounts Litloft's controls
 * still draws none of them inside the phone box, and they return after
 * Restore.
 */

import { test, expect } from "@playwright/test";

import enMessages from "../src/messages-core/en.json";
import { FIXTURE_URL, serveFixture } from "./fixtureOrigin";

const strings = (enMessages as unknown as Record<string, Record<string, string>>)
  .player;
const PLAY = strings.play;
const PAUSE = strings.pause;
const RESTORE = strings.miniPlayerRestore;

test.beforeEach(({ context }) => serveFixture(context));

test("SPEC-CORE-200 I9: a provider player draws no Litloft controls in the phone box, playing or paused, and they return after Restore", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(
    `${FIXTURE_URL}?${new URLSearchParams({
      arrangement: "mini-controls-box",
      run: "controls-box",
    })}`,
  );
  await expect(page.locator("body[data-ready='1']")).toHaveCount(1);

  await page.getByTestId("controls-box-leave").click();
  const box = page.locator('[data-mini-player-box="true"]');
  await expect(box).toBeVisible();

  const chrome = box.locator("[data-player-chrome]");
  const gestures = box.locator("[data-player-gestures]");
  const hairline = box.locator('[data-testid="progress-hairline"]');

  expect(await page.evaluate(() => window.__controlsBoxPaused?.() ?? false)).toBe(
    false,
  );
  await expect(chrome, "playing").toHaveCount(0);
  await expect(gestures, "playing").toHaveCount(0);
  await expect(hairline, "playing").toHaveCount(0);

  await box.getByRole("button", { name: PAUSE, exact: true }).first().click();
  await expect
    .poll(() => page.evaluate(() => window.__controlsBoxPaused?.() ?? false))
    .toBe(true);
  await expect(
    box.getByRole("button", { name: PLAY, exact: true }).first(),
  ).toBeVisible();
  await expect(chrome, "paused").toHaveCount(0);
  await expect(gestures, "paused").toHaveCount(0);
  await expect(hairline, "paused").toHaveCount(0);

  await box.getByRole("button", { name: RESTORE, exact: true }).first().click();
  await expect(box).toHaveCount(0);
  await expect(
    page.locator("[data-player-layer] [data-player-chrome]").first(),
  ).toBeAttached();
});
