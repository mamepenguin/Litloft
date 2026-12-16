/**
 * SPEC-CORE-212 I9 in a real browser: before its diagram renders, a mermaid
 * fence is an empty 10rem frame with the code block's background and radius,
 * and its source is not visible.
 */

import { test, expect, type Page } from "@playwright/test";
import { pathToFileURL } from "node:url";

import { PAGE } from "./build-bundle";

const FIXTURE = pathToFileURL(PAGE).href;
const SOURCE_LINE = "Alpha-->Bravo";
const PLAIN_LINE = "plain code block";

async function open(page: Page) {
  await page.goto(`${FIXTURE}#mermaid-frame`);
  await expect(page.locator("body")).toHaveAttribute("data-ready", "1");
  await expect(page.locator(".markdown-body")).toContainText("After the code.");
}

/** The fence's block and the code block's, read with the diagram still pending. */
function measure(page: Page) {
  return page.evaluate(
    ([sourceLine, plainLine]) => {
      const body = document.querySelector(".markdown-body")!;
      const textNode = (needle: string) => {
        const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          if ((n.textContent ?? "").includes(needle)) return n;
        }
        return null;
      };
      const chain = (node: Node) => {
        const out: HTMLElement[] = [];
        for (let el = node.parentElement; el && el !== body; el = el.parentElement) out.push(el);
        return out;
      };
      const painted = (els: HTMLElement[]) =>
        els.find((el) => {
          const bg = getComputedStyle(el).backgroundColor;
          return bg !== "rgba(0, 0, 0, 0)" && bg !== "transparent";
        }) ?? null;
      const alpha = (color: string) => {
        const m = color.match(/rgba?\(([^)]+)\)/);
        if (!m) return 1;
        const parts = m[1].split(/[ ,/]+/).filter(Boolean);
        return parts.length > 3 ? Number(parts[3]) : 1;
      };

      const source = textNode(sourceLine);
      const plain = textNode(plainLine);
      if (!source || !plain) throw new Error("fixture text not found");
      const sourceChain = chain(source);
      const plainChain = chain(plain);
      const block = sourceChain.at(-1)!;
      const frame = painted(sourceChain);
      const code = painted(plainChain);
      const hidden = sourceChain.some((el) => {
        const cs = getComputedStyle(el);
        return cs.visibility === "hidden" || Number(cs.opacity) === 0;
      }) || alpha(getComputedStyle(source.parentElement!).color) === 0;
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
      return {
        rem,
        blockHeight: block.getBoundingClientRect().height,
        frameBackground: frame ? getComputedStyle(frame).backgroundColor : null,
        frameRadius: frame ? getComputedStyle(frame).borderTopLeftRadius : null,
        codeBackground: code ? getComputedStyle(code).backgroundColor : null,
        codeRadius: code ? getComputedStyle(code).borderTopLeftRadius : null,
        sourceInDom: true,
        sourceHidden: hidden,
        diagrams: body.querySelectorAll("svg").length,
      };
    },
    [SOURCE_LINE, PLAIN_LINE] as const,
  );
}

export function mermaidFrameCases(): void {
  test("SPEC-CORE-212 I9 a fence waiting for its diagram is a 10rem frame in the code block's background and radius, with its source hidden", async ({ page }) => {
    await open(page);
    expect(await page.evaluate(() => window.__mermaidPending?.() ?? 0)).toBeGreaterThan(0);

    const m = await measure(page);

    expect(m.diagrams).toBe(0);
    expect(m.blockHeight).toBeCloseTo(10 * m.rem, 0);
    expect(m.frameBackground).not.toBeNull();
    expect(m.frameBackground).toBe(m.codeBackground);
    expect(m.frameRadius).toBe(m.codeRadius);
    expect(m.sourceHidden).toBe(true);
  });

  test("SPEC-CORE-212 I10 a note opened again with its diagram in memory draws the diagram with no layout shift", async ({ page }) => {
    await open(page);
    await page.evaluate(() => window.__mermaidRelease!());
    await expect(page.locator(".markdown-body svg")).toHaveCount(1);

    const result = await page.evaluate(
      () =>
        new Promise<{ cls: number; diagrams: number; pending: number }>((resolve) => {
          let cls = 0;
          const observer = new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) cls += (entry as unknown as { value: number }).value;
          });
          observer.observe({ type: "layout-shift" });
          window.__mermaidReopen!();
          setTimeout(() => {
            for (const entry of observer.takeRecords()) cls += (entry as unknown as { value: number }).value;
            observer.disconnect();
            resolve({
              cls,
              diagrams: document.querySelectorAll(".markdown-body svg").length,
              pending: window.__mermaidPending?.() ?? 0,
            });
          }, 500);
        }),
    );

    expect(result.diagrams).toBe(1);
    expect(result.cls).toBeLessThan(0.02);
  });
}
