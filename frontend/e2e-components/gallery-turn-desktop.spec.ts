/**
 * SPEC-CORE-215 I10 and the gallery state table: turning a page keeps the
 * previous picture on screen until the new one has decoded, then swaps in one
 * frame; after 500 ms it falls back to drawing the new page as it loads.
 *
 * Page bytes are served by the route with a per-page delay, so how long a
 * decode takes is set by the case.
 */

import { test, expect, type Page } from "@playwright/test";

import { FIXTURE_URL, serveFixture } from "./fixtureOrigin";

/** A 4×3 opaque PNG: landscape, so every page is a single face. */
const PNG_4X3 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAIAAAA7ljmRAAAAEElEQVR4nGPQqDgBRww4OQBBxhDhzXmo9QAAAABJRU5ErkJggg==",
  "base64",
);

const IDS = ["gal000000001", "gal000000002", "gal000000003", "gal000000004"];

let navigation = 0;

interface GalleryFrame {
  t: number;
  counter: string | null;
  pictureDrawn: boolean;
  drawnIds: string[];
  faceIds: string[];
  spinner: boolean;
}

declare global {
  interface Window {
    __gallery: () => Omit<GalleryFrame, "t">;
    __turnAndSample: (ms: number) => Promise<GalleryFrame[]>;
    __frame: () => Promise<number>;
  }
}

function helpers(): void {
  window.__frame = () => new Promise((r) => requestAnimationFrame(() => r(performance.now())));
  const shown = (el: Element) => {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    for (let n: Element | null = el; n; n = n.parentElement) {
      const s = getComputedStyle(n);
      if (s.display === "none" || s.visibility === "hidden" || Number(s.opacity) === 0) return false;
    }
    return true;
  };
  window.__gallery = () => {
    let counter: string | null = null;
    for (const el of document.body.querySelectorAll("*")) {
      const text = (el.textContent ?? "").replace(/\s+/g, " ").trim();
      if (/^\d+ \/ \d+$/.test(text)) counter = text;
    }
    const imgs = [...document.querySelectorAll<HTMLImageElement>("[data-face] img")];
    const drawn = imgs.filter((img) => img.complete && img.naturalWidth > 0 && shown(img));
    const spinner = document
      .getAnimations()
      .some((a) => {
        const target = (a.effect as KeyframeEffect | null)?.target;
        return a.effect?.getTiming().iterations === Infinity && target instanceof Element && shown(target);
      });
    return {
      counter,
      pictureDrawn: drawn.length > 0,
      drawnIds: drawn.map((img) => img.src.match(/files\/([^/]+)\//)?.[1] ?? img.src),
      faceIds: imgs.map((img) => img.src.match(/files\/([^/]+)\//)?.[1] ?? img.src),
      spinner,
    };
  };
  window.__turnAndSample = async (ms) => {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    const start = performance.now();
    const out: GalleryFrame[] = [];
    while (performance.now() - start < ms) {
      await window.__frame();
      out.push({ t: performance.now() - start, ...window.__gallery() });
    }
    return out;
  };
}

async function open(page: Page, delays: Record<string, number>): Promise<void> {
  await serveFixture(page.context());
  await page.context().route("**/api/files/*/stream**", async (route) => {
    const id = route.request().url().match(/files\/([^/]+)\//)?.[1] ?? "";
    await new Promise((r) => setTimeout(r, delays[id] ?? 0));
    await route.fulfill({ body: PNG_4X3, contentType: "image/png" });
  });
  await page.addInitScript(helpers);
  await page.goto(`${FIXTURE_URL}?run=${++navigation}#gallery-turn`);
  await expect(page.locator("body")).toHaveAttribute("data-arrangement", "gallery-turn");
  await expect
    .poll(() => page.evaluate(() => window.__gallery()), { timeout: 5000 })
    .toMatchObject({ counter: "1 / 4", pictureDrawn: true, drawnIds: [IDS[0]] });
}

test.describe("SPEC-CORE-215 I10 turning to a page that decodes within 500 ms", () => {
  test("draws a picture in every frame, never a spinner, and the counter shows the new page in the frame after the turn", async ({
    page,
  }) => {
    await open(page, { [IDS[1]]: 200 });

    const frames = await page.evaluate(() => window.__turnAndSample(700));

    expect(frames[0].counter).toBe("2 / 4");
    for (const f of frames) {
      expect(f.pictureDrawn, `t=${f.t.toFixed(0)} drew no picture`).toBe(true);
      expect(f.spinner, `t=${f.t.toFixed(0)} drew a spinner`).toBe(false);
    }
    const firstNew = frames.findIndex((f) => f.drawnIds.includes(IDS[1]));
    expect(firstNew, "the new page was never drawn").toBeGreaterThanOrEqual(0);
    for (const f of frames.slice(0, firstNew)) expect(f.drawnIds).toEqual([IDS[0]]);
    for (const f of frames.slice(firstNew)) expect(f.drawnIds).toEqual([IDS[1]]);
  });
});

test.describe("SPEC-CORE-215 the slow-decode fallback", () => {
  test("keeps the previous page until 500 ms after the turn, then draws the new page's <img> before it has loaded", async ({
    page,
  }) => {
    await open(page, { [IDS[1]]: 1100 });

    const frames = await page.evaluate(() => window.__turnAndSample(1600));

    for (const f of frames.filter((f) => f.t < 480)) {
      expect(f.faceIds, `t=${f.t.toFixed(0)}`).toEqual([IDS[0]]);
      expect(f.drawnIds, `t=${f.t.toFixed(0)}`).toEqual([IDS[0]]);
    }
    const waiting = frames.filter((f) => f.t > 560 && f.t < 1000);
    expect(waiting.length).toBeGreaterThan(0);
    for (const f of waiting) expect(f.faceIds, `t=${f.t.toFixed(0)}`).toEqual([IDS[1]]);
    expect(frames.at(-1)!.drawnIds).toEqual([IDS[1]]);
  });
});
