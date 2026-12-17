/**
 * SPEC-CORE-215 I8 — the Markdown file page with `batch/get` answered after
 * 300 ms and image bytes after 2 s: each loft image is first drawn at its
 * stored size, and the text after it never moves.
 */

import { test, expect, type Page } from "@playwright/test";
import { deflateSync } from "node:zlib";

import { FIXTURE_URL, serveFixture } from "./fixtureOrigin";

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of buf) {
    let c = (crc ^ byte) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** A solid PNG of the given size, so a loaded image lays out at its stored size. */
function solidPng(width: number, height: number): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, 0x80)]);
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}


const IMAGES: Record<string, [number, number]> = {
  mdimg0000001: [1200, 600],
  mdimg0000002: [400, 800],
};

let navigation = 0;

interface FirstFrame {
  t: number;
  sizes: Record<string, [string | null, string | null]>;
  afterFirstTop: number;
  afterSecondTop: number;
}

declare global {
  interface Window {
    __firstBodyFrame: Promise<FirstFrame>;
    __docTop: (text: string) => number;
    __imgs: () => Record<string, [string | null, string | null]>;
    __frame: () => Promise<number>;
    __batchAt?: number;
    __bodyAt?: number;
    __batchRelease?: () => void;
    __batchCalls?: string[][];
  }
}

function helpers(ids: string[]): void {
  window.__frame = () => new Promise((r) => requestAnimationFrame(() => r(performance.now())));
  const host = () => document.querySelector("[data-scroll-host]") as HTMLElement | null;
  window.__docTop = (text) => {
    const el = [...document.querySelectorAll(".markdown-body p")].find((p) => p.textContent?.startsWith(text));
    if (!el) return Number.NaN;
    return el.getBoundingClientRect().top + (host()?.scrollTop ?? 0);
  };
  window.__imgs = () =>
    Object.fromEntries(
      ids.map((id) => {
        const img = document.querySelector(`.markdown-body img[src*="/api/files/${id}/"]`);
        return [id, [img?.getAttribute("width") ?? null, img?.getAttribute("height") ?? null]];
      }),
    );
  window.__firstBodyFrame = new Promise((resolve) => {
    const tick = () => {
      if (document.querySelector(".markdown-body img")) {
        resolve({
          t: performance.now(),
          sizes: window.__imgs(),
          afterFirstTop: window.__docTop("AFTER-FIRST"),
          afterSecondTop: window.__docTop("AFTER-SECOND"),
        });
        return;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

async function open(page: Page, query: Record<string, string>, imageDelayMs = 2000): Promise<void> {
  await serveFixture(page.context());
  await page.context().route("**/api/files/mdimg*/**", async (route) => {
    const id = route.request().url().match(/files\/([^/]+)\//)?.[1] ?? "";
    const [w, h] = IMAGES[id] ?? [1, 1];
    await new Promise((r) => setTimeout(r, imageDelayMs));
    await route.fulfill({ body: solidPng(w, h), contentType: "image/png" });
  });
  await page.addInitScript(helpers, Object.keys(IMAGES));
  // In the query, not the hash: the viewer restores a position only when the URL has no hash.
  const params = new URLSearchParams({ arrangement: "markdown-sizes", run: String(++navigation), ...query });
  await page.goto(`${FIXTURE_URL}?${params}`);
  await expect(page.locator("body")).toHaveAttribute("data-arrangement", "markdown-sizes");
}

const expected = Object.fromEntries(
  Object.entries(IMAGES).map(([id, [w, h]]) => [id, [String(w), String(h)]]),
);

test.describe("SPEC-CORE-215 I8 a Markdown file page with pictures", () => {
  test("draws every known loft image at its stored size in the body's first frame, and the text after it does not move when the bytes arrive", async ({
    page,
  }) => {
    await open(page, {});
    const first = await page.evaluate(() => window.__firstBodyFrame);
    expect(first.sizes).toEqual(expected);

    await page.waitForTimeout(2600);
    const loaded = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLImageElement>(".markdown-body img")].every((i) => i.complete),
    );
    expect(loaded).toBe(true);
    const after = await page.evaluate(() => ({
      first: window.__docTop("AFTER-FIRST"),
      second: window.__docTop("AFTER-SECOND"),
    }));
    expect(Math.abs(after.first - first.afterFirstTop)).toBeLessThanOrEqual(1);
    expect(Math.abs(after.second - first.afterSecondTop)).toBeLessThanOrEqual(1);
  });

  test("keeps each image's size when the wiki resolutions arrive and the body is rebuilt", async ({ page }) => {
    await open(page, { wikiDelay: "700" });
    await expect(page.locator(".markdown-body a.wiki-link.wiki-resolved")).toHaveCount(1, { timeout: 3000 });
    expect(await page.evaluate(() => window.__imgs())).toEqual(expected);
  });

  test("with batch/get unanswered, draws the body unsized about 800 ms after its fetch, and a late answer sizes the same <img>", async ({
    page,
  }) => {
    await open(page, { batch: "hold" });
    const first = await page.evaluate(() => window.__firstBodyFrame);
    const timing = await page.evaluate(() => ({ batchAt: window.__batchAt, bodyAt: window.__bodyAt }));
    expect(timing.batchAt, "the page asked for the sizes").toBeDefined();
    const waited = first.t - timing.bodyAt!;
    expect(waited).toBeGreaterThanOrEqual(700);
    expect(waited).toBeLessThanOrEqual(1000);
    expect(first.sizes).toEqual({ mdimg0000001: [null, null], mdimg0000002: [null, null] });

    const same = await page.evaluate(async () => {
      const before = [...document.querySelectorAll(".markdown-body img")];
      window.__batchRelease!();
      for (let i = 0; i < 20 && !document.querySelector(".markdown-body img[width]"); i++) await window.__frame();
      const after = [...document.querySelectorAll(".markdown-body img")];
      return before.length === after.length && before.every((img, i) => img === after[i]);
    });
    expect(same).toBe(true);
    expect(await page.evaluate(() => window.__imgs())).toEqual(expected);
  });
});
