/**
 * SPEC-CORE-200 step 8 / I9: the phone box ranks below the phone's bottom
 * menus, whose scrim and panel are `fixed` inside a `sticky z-20` toolbar.
 */

import { test, expect } from "@playwright/test";

import { FIXTURE_URL, serveFixture } from "./fixtureOrigin";

test.beforeEach(({ context }) => serveFixture(context));

test("SPEC-CORE-200 I9: a bottom menu inside a sticky z-20 toolbar paints over the phone box, and a tap there does not navigate", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(
    `${FIXTURE_URL}?${new URLSearchParams({
      arrangement: "mini-menu-layer",
      run: "menu-layer",
    })}`,
  );
  await expect(page.locator("body[data-ready='1']")).toHaveCount(1);
  await expect(
    page.locator('[data-testid="menu-layer-player"][data-controller-ready="true"]'),
  ).toHaveCount(1);

  await page.getByTestId("menu-layer-leave").click();
  const box = page.locator('[data-mini-player-box="true"]');
  await expect(box).toBeVisible();
  const rect = (await box.boundingBox())!;
  const centre = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };

  await page.getByRole("button", { name: "More actions", exact: true }).click();
  await expect(page.getByRole("menu")).toBeVisible();

  const hit = await page.evaluate(({ x, y }) => {
    const element = document.elementFromPoint(x, y);
    return {
      inBox: !!element?.closest('[data-mini-player-box="true"]'),
      onMenuSurface: !!element?.closest(
        '[role="menu"], [data-dismiss-scrim]',
      ),
    };
  }, centre);

  const callsBefore = await page.evaluate(
    () => window.__menuLayerCalls?.length ?? 0,
  );
  await page.touchscreen.tap(centre.x, centre.y);
  await page.waitForTimeout(200);
  expect(
    await page.evaluate(() => window.__menuLayerCalls?.length ?? 0),
    "the tap restored the player instead of reaching the menu",
  ).toBe(callsBefore);

  expect(hit.inBox, "a point of the box is on top of the menu").toBe(false);
  expect(hit.onMenuSurface, "the menu or its scrim is on top").toBe(true);
  await expect(box).toBeVisible();
});
