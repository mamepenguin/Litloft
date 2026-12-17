/**
 * SPEC-CORE-215 I8 for knowledge's `Editor` in the file-detail slot: with
 * `batch/get` answered after 300 ms and image bytes after 2 s, the preview
 * draws each loft image at its stored size in its first frame, and the text
 * after it never moves; a body that needs no lookup is drawn in the frame its
 * fetch resolves; an unanswered lookup holds the body for 800 ms at most; a
 * file change during the wait never draws the previous body.
 */

import { test, expect, type Page } from "@playwright/test";
import { deflateSync } from "node:zlib";

import { FIXTURE_URL, serveFixture } from "./fixtureOrigin";

const NOTES = {
  pics: "ednpics00001",
  same: "ednsame00001",
  start: "ednstart0001",
  none: "ednnone00001",
  text: "ednplaintxt1",
};

const IMAGES: Record<string, [number, number]> = {
  edimg0000001: [1200, 600],
  edimg0000002: [400, 800],
};

const SIZED = Object.fromEntries(
  Object.entries(IMAGES).map(([id, [w, h]]) => [id, [String(w), String(h)]]),
);
const UNSIZED = Object.fromEntries(Object.keys(IMAGES).map((id) => [id, [null, null]]));

/** The frame a body is drawn in and its fetch may differ by this much and still be "the frame it resolves". */
const SAME_FRAME_MS = 100;

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of buf) {
    let c = (crc ^ byte) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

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

interface BodyFrame {
  t: number;
  sizes: Record<string, [string | null, string | null]>;
  afterFirst: number;
  afterSecond: number;
}

declare global {
  interface Window {
    __firstFrameWith: (marker: string) => Promise<BodyFrame>;
    __everShown: Record<string, boolean>;
    __watch: (marker: string) => void;
    __offsets: () => { afterFirst: number; afterSecond: number };
    __imgs: () => Record<string, [string | null, string | null]>;
    __editorOpen?: (fileId: string, mode: "edit" | "split" | "preview") => void;
    __streamAt?: Record<string, number>;
    __batchTimes?: number[];
    __batchCalls?: string[][];
  }
}

function helpers(ids: string[]): void {
  const shownText = () =>
    [...document.querySelectorAll(".markdown-body, .cm-content")]
      .map((el) => el.textContent ?? "")
      .join("\n");
  const offsetOf = (text: string) => {
    const p = [...document.querySelectorAll(".markdown-body p")].find((el) => el.textContent?.startsWith(text));
    const body = p?.closest(".markdown-body");
    if (!p || !body) return Number.NaN;
    return p.getBoundingClientRect().top - body.getBoundingClientRect().top;
  };
  window.__offsets = () => ({ afterFirst: offsetOf("AFTER-FIRST"), afterSecond: offsetOf("AFTER-SECOND") });
  window.__imgs = () =>
    Object.fromEntries(
      ids.map((id) => {
        const img = document.querySelector(`.markdown-body img[src*="/api/files/${id}/"]`);
        return [id, [img?.getAttribute("width") ?? null, img?.getAttribute("height") ?? null]];
      }),
    );
  window.__firstFrameWith = (marker) =>
    new Promise((resolve) => {
      const tick = () => {
        if (shownText().includes(marker)) {
          resolve({ t: performance.now(), sizes: window.__imgs(), ...window.__offsets() });
          return;
        }
        requestAnimationFrame(tick);
      };
      tick();
    });
  window.__everShown = {};
  window.__watch = (marker) => {
    window.__everShown[marker] = shownText().includes(marker);
    const tick = () => {
      if (shownText().includes(marker)) window.__everShown[marker] = true;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
}

let navigation = 0;

async function open(page: Page, query: Record<string, string>): Promise<void> {
  await serveFixture(page.context());
  await page.context().route("**/api/files/edimg*/**", async (route) => {
    const id = route.request().url().match(/files\/([^/]+)\//)?.[1] ?? "";
    const [w, h] = IMAGES[id] ?? [1, 1];
    await new Promise((r) => setTimeout(r, 2000));
    await route.fulfill({ body: solidPng(w, h), contentType: "image/png" });
  });
  await page.addInitScript(helpers, Object.keys(IMAGES));
  const params = new URLSearchParams({ arrangement: "editor-sizes", run: String(++navigation), ...query });
  await page.goto(`${FIXTURE_URL}?${params}`);
  await expect(page.locator("body")).toHaveAttribute("data-arrangement", "editor-sizes");
}

const firstFrame = (page: Page, marker: string) =>
  page.evaluate((m) => window.__firstFrameWith(m), marker);

async function expectSizedAndStill(page: Page, first: BodyFrame): Promise<void> {
  expect(first.sizes, "the sizes in the body's first frame").toEqual(SIZED);
  await page.waitForTimeout(2600);
  expect(
    await page.evaluate(() =>
      [...document.querySelectorAll<HTMLImageElement>(".markdown-body img")].every((i) => i.complete && i.naturalWidth > 0),
    ),
    "the image bytes arrived",
  ).toBe(true);
  const after = await page.evaluate(() => window.__offsets());
  expect(Math.abs(after.afterFirst - first.afterFirst)).toBeLessThanOrEqual(1);
  expect(Math.abs(after.afterSecond - first.afterSecond)).toBeLessThanOrEqual(1);
}

test.describe("SPEC-CORE-215 I8 knowledge's Editor opening a note with pictures", () => {
  for (const mode of ["preview", "split"]) {
    test(`on mount in ${mode}: the preview's first frame draws every loft image at its stored size, and the text after it does not move`, async ({
      page,
    }) => {
      await open(page, { file: NOTES.pics, mode });
      await expectSizedAndStill(page, await firstFrame(page, "AFTER-SECOND"));
    });
  }

  for (const from of ["edit", "preview"] as const) {
    test(`by a file change from a note in ${from}: the preview's first frame draws every loft image at its stored size, and the text after it does not move`, async ({
      page,
    }) => {
      await open(page, { file: NOTES.start, mode: from });
      await firstFrame(page, "START-MARK");
      await page.waitForTimeout(300);
      await page.evaluate((id) => window.__editorOpen!(id, "preview"), NOTES.pics);
      await expectSizedAndStill(page, await firstFrame(page, "AFTER-SECOND"));
    });
  }

  test("with every size in memory, draws the next note in the frame its fetch resolves, with no batch/get before it", async ({
    page,
  }) => {
    await open(page, { file: NOTES.pics, mode: "preview" });
    await expect.poll(() => page.evaluate(() => window.__imgs())).toEqual(SIZED);
    const asked = await page.evaluate(() => window.__batchTimes!.length);

    await page.evaluate((id) => window.__editorOpen!(id, "preview"), NOTES.same);
    const first = await firstFrame(page, "SAME-MARK");
    const fetchedAt = await page.evaluate((id) => window.__streamAt![id], NOTES.same);

    expect(first.t - fetchedAt).toBeLessThanOrEqual(SAME_FRAME_MS);
    expect(first.sizes).toEqual(SIZED);
    expect(await page.evaluate(() => window.__batchTimes!.length)).toBe(asked);
  });

  test("with no loft image, draws the note in the frame its fetch resolves and sends no batch/get", async ({ page }) => {
    await open(page, { file: NOTES.none, mode: "preview" });
    const first = await firstFrame(page, "NONE-MARK");
    const fetchedAt = await page.evaluate((id) => window.__streamAt![id], NOTES.none);

    expect(first.t - fetchedAt).toBeLessThanOrEqual(SAME_FRAME_MS);
    expect(await page.evaluate(() => window.__batchTimes!.length)).toBe(0);
  });

  test("with batch/get unanswered, draws the note unsized by 800 ms after its fetch, and not before the lookup has had its wait", async ({
    page,
  }) => {
    await open(page, { file: NOTES.pics, mode: "preview", batch: "hold" });
    const first = await firstFrame(page, "AFTER-SECOND");
    const timing = await page.evaluate(
      (id) => ({ fetchedAt: window.__streamAt![id], asked: window.__batchTimes!.length }),
      NOTES.pics,
    );

    expect(timing.asked, "the editor asked for the sizes").toBeGreaterThan(0);
    const waited = first.t - timing.fetchedAt;
    expect(waited).toBeGreaterThanOrEqual(700);
    expect(waited).toBeLessThanOrEqual(1000);
    expect(first.sizes).toEqual(UNSIZED);
  });

  test("a file change during the wait never draws the previous note's body", async ({ page }) => {
    await open(page, { file: NOTES.pics, mode: "split", batch: "hold" });
    await page.evaluate(() => window.__watch("AFTER-FIRST"));
    await expect.poll(() => page.evaluate((id) => window.__streamAt![id], NOTES.pics)).toBeGreaterThan(0);
    await page.waitForTimeout(300);

    await page.evaluate((id) => window.__editorOpen!(id, "split"), NOTES.none);
    await firstFrame(page, "NONE-MARK");
    await page.waitForTimeout(1200);

    expect(await page.evaluate(() => window.__everShown["AFTER-FIRST"])).toBe(false);
  });

  test("a plain-text document is drawn in the frame its fetch resolves, with batch/get unanswered", async ({ page }) => {
    await open(page, { file: NOTES.text, mode: "edit", batch: "hold" });
    const first = await firstFrame(page, "TXT-MARK");
    const fetchedAt = await page.evaluate((id) => window.__streamAt![id], NOTES.text);

    expect(first.t - fetchedAt).toBeLessThanOrEqual(SAME_FRAME_MS);
  });
});
