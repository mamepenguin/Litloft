/**
 * SPEC-CORE-214 I6 at 390 × 844: below `md` the tree takes the whole width,
 * so opening and closing it is instant, with no slide and no width animation.
 */

import { test, expect } from "@playwright/test";

import {
  expectNoLayoutTransition,
  expectNoPartialPanel,
  openPanels,
  toggle,
} from "./panel-motion.measure";

const SIZE = { width: 390, height: 844 };

test.describe("SPEC-CORE-214 I6 the tree on a phone", () => {
  for (const tree of [false, true]) {
    test(`${tree ? "closing" : "opening"} it draws no partial panel frame and runs no width or padding transition`, async ({
      page,
    }) => {
      await openPanels(page, { ...SIZE, sidebar: false, tree });

      const frames = await toggle(page, "tree");

      expect.soft(frames.at(-1)!.width).not.toBe(-1);
      expectNoLayoutTransition(frames);
      expectNoPartialPanel(frames);
    });
  }
});
