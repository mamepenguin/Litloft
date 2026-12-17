/**
 * SPEC-CORE-214 I7: the toast animates only `opacity` and `translate`, so no
 * transition on it targets `all`, `width`, `height`, `box-shadow` or `padding`.
 */

import { test, expect } from "@playwright/test";
import { pathToFileURL } from "node:url";

import { PAGE } from "./build-bundle";

const FIXTURE = pathToFileURL(PAGE).href;

test("SPEC-CORE-214 I7 a toast and the boxes around its message transition nothing but opacity and translate", async ({
  page,
}) => {
  await page.goto(`${FIXTURE}?run=1#toast-stack`);
  await expect(page.locator("body")).toHaveAttribute("data-arrangement", "toast-stack");
  await expect.poll(() => page.evaluate(() => typeof window.__toast?.info)).toBe("function");

  const properties = await page.evaluate(async () => {
    window.__toast!.info("A message to measure");
    await new Promise((r) => setTimeout(r, 400));
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node: Node | null = null;
    while ((node = walker.nextNode())) if (node.nodeValue === "A message to measure") break;
    const out: string[] = [];
    for (let el = node?.parentElement ?? null; el && el !== document.body; el = el.parentElement) {
      const s = getComputedStyle(el);
      const props = s.transitionProperty.split(",").map((p) => p.trim());
      const durations = s.transitionDuration.split(",").map((d) => parseFloat(d));
      props.forEach((p, i) => {
        if ((durations[i % durations.length] ?? 0) > 0) out.push(p);
      });
    }
    return { found: node !== null, out };
  });

  expect(properties.found).toBe(true);
  expect(properties.out.filter((p) => /^(all|width|height|box-shadow|padding.*)$/.test(p))).toEqual([]);
});
