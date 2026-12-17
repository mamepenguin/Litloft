/**
 * SPEC-CORE-214 I6 at 1440 × 900: the inline sidebar and the tree change the
 * listing's width once, never by animating width or padding, and only the
 * tree's opening by its button slides the panel.
 */

import { test, expect } from "@playwright/test";

import {
  expectNoLayoutTransition,
  expectNoPartialPanel,
  openPanels,
  toggle,
  widthChanges,
} from "./panel-motion.measure";

const SIZE = { width: 1440, height: 900 };

test.describe("SPEC-CORE-214 I6 the inline sidebar, with the tree closed", () => {
  test("opening and closing it changes the listing's width once each, with no width or padding transition and no intermediate column count", async ({
    page,
  }) => {
    await openPanels(page, { ...SIZE, sidebar: false, tree: false });

    for (const step of ["open", "close"]) {
      const frames = await toggle(page, "menu");
      const start = frames[0];
      const end = frames.at(-1)!;
      expect.soft(end.width, `${step}: the listing changed width`).not.toBe(start.width);
      expectNoLayoutTransition(frames);
      expect.soft(widthChanges(frames), `${step}: frames where the width changed`).toHaveLength(1);
      for (const f of frames) expect.soft([start.columns, end.columns]).toContain(f.columns);
      await page.waitForTimeout(300);
    }
  });
});

test.describe("SPEC-CORE-214 I6 the tree, with the inline sidebar closed", () => {
  test("opening it by the button lays the listing out once and slides the panel in over 150 ms", async ({ page }) => {
    await openPanels(page, { ...SIZE, sidebar: false, tree: false });

    const frames = await toggle(page, "tree");

    expectNoLayoutTransition(frames);
    expect.soft(widthChanges(frames)).toHaveLength(1);
    expect.soft(
      frames.some((f) => f.t < 150 && (f.partial || f.panelTransform)),
      "the panel slid in",
    ).toBe(true);
    for (const f of frames.filter((f) => f.t > 150 + 4 * 17)) expect.soft(f.partial).toBe(false);
  });

  test("closing it by the button is instant: one width change and no partial panel frame", async ({ page }) => {
    await openPanels(page, { ...SIZE, sidebar: false, tree: true });

    const frames = await toggle(page, "tree");

    expectNoLayoutTransition(frames);
    expectNoPartialPanel(frames);
    expect.soft(widthChanges(frames)).toHaveLength(1);
  });

  test("under reduced motion the opening draws no partial panel frame", async ({ page }) => {
    await openPanels(page, { ...SIZE, sidebar: false, tree: false, reducedMotion: true });

    const frames = await toggle(page, "tree");

    expectNoLayoutTransition(frames);
    expectNoPartialPanel(frames);
    expect.soft(widthChanges(frames)).toHaveLength(1);
  });
});

test.describe("SPEC-CORE-214 I6 the tree, with the inline sidebar open", () => {
  for (const tree of [false, true]) {
    test(`${tree ? "closing" : "opening"} it settles the listing's width within 2 frames and then holds, with no width or padding transition`, async ({
      page,
    }) => {
      await openPanels(page, { ...SIZE, sidebar: true, tree });

      const frames = await toggle(page, "tree");

      expectNoLayoutTransition(frames);
      const changes = widthChanges(frames);
      expect.soft(changes.length).toBeGreaterThan(0);
      expect.soft(changes.at(-1)! - changes[0], "frames between the first and last width change").toBeLessThanOrEqual(2);
      if (tree) expectNoPartialPanel(frames);
    });
  }
});
