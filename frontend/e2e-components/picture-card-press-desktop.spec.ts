/**
 * SPEC-CORE-213 I5 and SPEC-ADDON-214 (knowledge's clip card): a picture
 * card, whose face is its picture, darkens that picture while pressed, by
 * touch or by a mouse button, and changes nothing else about the card.
 *
 * The layer is found by what it draws (black at 10 % over the picture box),
 * not by a name: any element inside the card that draws it while pressed.
 */

import { test, expect, type Page } from "@playwright/test";

import { FIXTURE_URL, serveFixture } from "./fixtureOrigin";

const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

const FRAME_MS = 17;

const CARDS = ["file-card", "justified-cell", "video-card", "reading-card", "clip-card"] as const;
type Card = (typeof CARDS)[number];

let navigation = 0;

interface LayerReport {
  found: boolean;
  alpha: number;
  coversBox: boolean;
  aboveImage: boolean;
  belowOthers: string[];
  siblingCount: number;
}

interface CardFrame {
  rect: string;
  shadow: string;
  layerAlpha: number;
}

declare global {
  interface Window {
    __cardRoot: (card: string) => HTMLElement;
    __layerOf: (card: string) => HTMLElement | null;
    __alpha: (el: Element) => number;
    __report: (card: string) => LayerReport;
    __cardFrame: (card: string, layer: HTMLElement | null) => CardFrame;
    __touchCard: (card: string, type: string) => void;
    __wait: (ms: number) => Promise<void>;
    __frame: () => Promise<number>;
    __fadeAfterRemoval: (card: string, layer: HTMLElement | null, ms: number) => Promise<FadeRun>;
  }
}

/** Frames timed from the moment the press look left the card (`data-pressed` removed). */
interface FadeRun {
  removedAt: number;
  frames: Array<{ t: number; alpha: number; pressed: boolean }>;
}

function helpers(): void {
  window.__wait = (ms) => new Promise((r) => setTimeout(r, ms));
  window.__frame = () => new Promise((r) => requestAnimationFrame(() => r(performance.now())));
  window.__cardRoot = (card) => {
    const host = document.querySelector(`[data-card="${card}"]`);
    if (!host || !host.firstElementChild) throw new Error(`no card ${card}`);
    return host.firstElementChild as HTMLElement;
  };

  /** The black drawn by an element, after its own and its ancestors' opacity. */
  window.__alpha = (el) => {
    const m = getComputedStyle(el).backgroundColor.match(/rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)/);
    if (!m || Number(m[1]) !== 0 || Number(m[2]) !== 0 || Number(m[3]) !== 0) return 0;
    let alpha = m[4] === undefined ? 1 : Number(m[4]);
    for (let n: Element | null = el; n; n = n.parentElement) alpha *= Number(getComputedStyle(n).opacity);
    return alpha;
  };

  window.__layerOf = (card) => {
    const root = window.__cardRoot(card);
    const img = root.querySelector("img");
    for (const el of root.querySelectorAll<HTMLElement>("*")) {
      if (el.contains(img)) continue;
      const a = window.__alpha(el);
      if (Math.abs(a - 0.1) <= 0.02) return el;
    }
    return null;
  };

  window.__report = (card) => {
    const layer = window.__layerOf(card);
    const empty = { found: false, alpha: 0, coversBox: false, aboveImage: false, belowOthers: [], siblingCount: 0 };
    if (!layer) return empty;
    const box = layer.parentElement!;
    const img = box.querySelector("img");
    const lr = layer.getBoundingClientRect();
    const br = box.getBoundingClientRect();
    const coversBox =
      Math.abs(lr.left - br.left) <= 0.5 &&
      Math.abs(lr.top - br.top) <= 0.5 &&
      Math.abs(lr.width - br.width) <= 0.5 &&
      Math.abs(lr.height - br.height) <= 0.5;

    const style = document.createElement("style");
    style.textContent = `[data-card] *, [data-card] *::before, [data-card] *::after { pointer-events: auto !important; }`;
    document.head.appendChild(style);
    const siblings = [...box.children].filter((c) => c !== layer) as HTMLElement[];
    const others = siblings.filter((s) => !img || !s.contains(img));

    let aboveImage = false;
    if (img) {
      const hidden = others.map((s) => [s, s.style.visibility] as const);
      for (const [s] of hidden) s.style.visibility = "hidden";
      const r = img.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      aboveImage = hit !== null && (hit === layer || layer.contains(hit));
      for (const [s, v] of hidden) s.style.visibility = v;
    }

    const belowOthers: string[] = [];
    for (const s of others) {
      const cs = getComputedStyle(s);
      const r = s.getBoundingClientRect();
      if (cs.display === "none" || cs.visibility === "hidden" || r.width < 1 || r.height < 1) continue;
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (!(hit && s.contains(hit))) belowOthers.push(s.outerHTML.slice(0, 120));
    }
    style.remove();
    return { found: true, alpha: window.__alpha(layer), coversBox, aboveImage, belowOthers, siblingCount: siblings.length };
  };

  window.__cardFrame = (card, layer) => {
    const root = window.__cardRoot(card);
    const r = root.getBoundingClientRect();
    return {
      rect: [r.left, r.top, r.width, r.height].map((v) => v.toFixed(1)).join(","),
      shadow: getComputedStyle(root).boxShadow,
      layerAlpha: layer ? window.__alpha(layer) : 0,
    };
  };

  window.__fadeAfterRemoval = (card, layer, ms) =>
    new Promise((resolve) => {
      const root = window.__cardRoot(card);
      let removedAt = -1;
      let target = layer;
      // Reading the style at the removal starts the fade there, as the next frame
      // would; a stalled frame would otherwise move its start.
      const observer = new MutationObserver(() => {
        if (removedAt < 0 && !root.hasAttribute("data-pressed")) {
          removedAt = performance.now();
          target ??= window.__layerOf(card);
          if (target) void getComputedStyle(target).opacity;
        }
      });
      observer.observe(root, { attributes: true, attributeFilter: ["data-pressed"] });
      const raw: Array<{ t: number; alpha: number; pressed: boolean }> = [];
      const finish = () => {
        observer.disconnect();
        resolve({ removedAt, frames: raw.map((f) => ({ ...f, t: f.t - removedAt })) });
      };
      const tick = () => {
        const now = performance.now();
        target ??= window.__layerOf(card);
        raw.push({ t: now, alpha: target ? window.__alpha(target) : 0, pressed: root.hasAttribute("data-pressed") });
        if ((removedAt >= 0 && now - removedAt > ms) || raw.length > 600) {
          finish();
          return;
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });

  window.__touchCard = (card, type) => {
    const root = window.__cardRoot(card);
    const img = root.querySelector("img") ?? root;
    const r = img.getBoundingClientRect();
    img.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        composed: true,
        clientX: r.left + r.width / 2,
        clientY: r.top + r.height / 2,
        pointerType: "touch",
        isPrimary: true,
        pointerId: 1,
      }),
    );
  };
}

async function open(page: Page): Promise<void> {
  await serveFixture(page.context());
  await page.context().route("**/api/files/*/thumbnail**", (route) =>
    route.fulfill({ body: PNG_1X1, contentType: "image/png" }),
  );
  await page.addInitScript(helpers);
  await page.goto(`${FIXTURE_URL}?run=${++navigation}#press-cards`);
  await expect(page.locator("body")).toHaveAttribute("data-arrangement", "press-cards");
  for (const card of CARDS) {
    await expect(page.locator(`[data-card="${card}"] img`).first()).toBeVisible();
  }
  await page.mouse.move(1, 1);
}

async function imgCentre(page: Page, card: Card): Promise<{ x: number; y: number }> {
  return page.locator(`[data-card="${card}"] img`).first().evaluate((img) => {
    const r = img.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
}

for (const card of CARDS) {
  test.describe(`SPEC-CORE-213 I5 ${card}${card === "clip-card" ? " (SPEC-ADDON-214)" : ""}`, () => {
    test("a touch press lays black at 10 % exactly over the picture box, above the picture and below every other child", async ({
      page,
    }) => {
      await open(page);
      const report = await page.evaluate(async (card) => {
        window.__touchCard(card, "pointerdown");
        await window.__wait(150);
        const r = window.__report(card);
        window.__touchCard(card, "pointerup");
        return r;
      }, card);
      expect(report.found, "no element draws black at 10 % over the picture while pressed").toBe(true);
      expect(report.coversBox).toBe(true);
      expect(report.aboveImage).toBe(true);
      expect(report.belowOthers).toEqual([]);
    });

    test("a mouse press shows the same layer, in the first frame of the press", async ({ page }) => {
      await open(page);
      const at = await imgCentre(page, card);
      await page.mouse.move(at.x, at.y);
      await page.mouse.down();
      const firstFrame = await page.evaluate(async (card) => {
        await window.__frame();
        const layer = window.__layerOf(card);
        return layer ? window.__alpha(layer) : 0;
      }, card);
      const report = await page.evaluate((card) => window.__report(card), card);
      await page.mouse.up();
      expect(firstFrame).toBeCloseTo(0.1, 2);
      expect(report.found).toBe(true);
      expect(report.coversBox).toBe(true);
    });

    test("the press changes neither the card's box nor its shadow, and the layer is gone within 150 ms of the release", async ({
      page,
    }) => {
      await open(page);
      const result = await page.evaluate(async (card) => {
        const rest = window.__cardFrame(card, null);
        window.__touchCard(card, "pointerdown");
        await window.__wait(150);
        const layer = window.__layerOf(card);
        const pressed = window.__cardFrame(card, layer);
        const fade = window.__fadeAfterRemoval(card, layer, 260);
        window.__touchCard(card, "pointerup");
        const released = performance.now();
        const run = await fade;
        return { rest, pressed, found: layer !== null, released, run };
      }, card);
      expect(result.found).toBe(true);
      expect(result.pressed.rect).toBe(result.rest.rect);
      expect(result.pressed.shadow).toBe(result.rest.shadow);
      expect(result.pressed.layerAlpha).toBeCloseTo(0.1, 2);
      expect(result.run.removedAt, "the press look left at the pointerup").toBeGreaterThan(0);
      expect(result.run.removedAt - result.released).toBeLessThanOrEqual(FRAME_MS);
      const late = result.run.frames.filter((f) => f.t >= 150 + FRAME_MS);
      expect(late.length).toBeGreaterThan(0);
      for (const f of late) expect(f.alpha, `t=${f.t.toFixed(0)}`).toBe(0);
    });

    test("a quick tap keeps the layer through its 100 ms flash, and the layer is gone within 150 ms of the flash's end", async ({
      page,
    }) => {
      await open(page);
      const result = await page.evaluate(async (card) => {
        window.__touchCard(card, "pointerdown");
        await window.__wait(30);
        const fade = window.__fadeAfterRemoval(card, null, 260);
        window.__touchCard(card, "pointerup");
        const released = performance.now();
        const run = await fade;
        return { released, run };
      }, card);
      expect(result.run.removedAt, "the flash ended").toBeGreaterThan(0);
      expect(result.run.removedAt - result.released, "the flash lasted about 100 ms").toBeGreaterThanOrEqual(100 - FRAME_MS);
      const during = result.run.frames.filter((f) => f.pressed);
      expect(during.length).toBeGreaterThan(0);
      for (const f of during) expect(f.alpha, `during the flash, t=${f.t.toFixed(0)}`).toBeCloseTo(0.1, 2);
      const late = result.run.frames.filter((f) => f.t >= 150 + FRAME_MS);
      expect(late.length).toBeGreaterThan(0);
      for (const f of late) expect(f.alpha, `t=${f.t.toFixed(0)} after the flash`).toBe(0);
    });

    test("after a mouse press the layer is gone within 150 ms of the pointerup", async ({ page }) => {
      await open(page);
      const at = await imgCentre(page, card);
      await page.evaluate(() => {
        (window as unknown as { __upAt: number }).__upAt = 0;
        window.addEventListener(
          "pointerup",
          () => ((window as unknown as { __upAt: number }).__upAt = performance.now()),
          { capture: true },
        );
        window.addEventListener("click", (e) => e.preventDefault(), { capture: true });
      });
      await page.mouse.move(at.x, at.y);
      await page.mouse.down();
      await page.waitForTimeout(150);
      const pressedAlpha = await page.evaluate((card) => {
        const layer = window.__layerOf(card);
        return layer ? window.__alpha(layer) : 0;
      }, card);
      await page.mouse.up();
      const after = await page.evaluate(async (card) => {
        const layer = window.__layerOf(card);
        const upAt = (window as unknown as { __upAt: number }).__upAt;
        const frames: Array<{ t: number; alpha: number }> = [];
        while (performance.now() - upAt < 360) {
          await window.__frame();
          frames.push({ t: performance.now() - upAt, alpha: layer ? window.__alpha(layer) : 0 });
        }
        return frames;
      }, card);
      expect(pressedAlpha).toBeCloseTo(0.1, 2);
      const late = after.filter((f) => f.t >= 150 + FRAME_MS);
      expect(late.length).toBeGreaterThan(0);
      for (const f of late) expect(f.alpha, `t=${f.t.toFixed(0)}`).toBe(0);
    });
  });
}

for (const card of CARDS) {
  test(`SPEC-CORE-213 §1 ${card}: a touch press marks the card, takes the colours a mouse hover gives it, and reveals no hover-only control`, async ({
    page,
  }) => {
    await open(page);
    const read = () =>
      page.evaluate((card) => {
        const root = window.__cardRoot(card);
        return [root, ...root.querySelectorAll<HTMLElement>("*")].map((e) => {
          const s = getComputedStyle(e);
          return { colour: `${s.color}|${s.backgroundColor}`, opacity: s.opacity };
        });
      }, card);

    const rest = await read();
    const at = await imgCentre(page, card);
    await page.mouse.move(at.x, at.y);
    await page.waitForTimeout(170);
    const hovered = await read();
    await page.mouse.move(1, 1);
    await page.waitForTimeout(250);
    const colours = rest.map((r, i) => (r.colour !== hovered[i].colour ? i : -1)).filter((i) => i >= 0);
    const reveals = rest.map((r, i) => (r.opacity !== hovered[i].opacity ? i : -1)).filter((i) => i >= 0);

    const marked = await page.evaluate(async (card) => {
      window.__touchCard(card, "pointerdown");
      await window.__wait(150);
      return window.__cardRoot(card).closest("[data-pressed]") !== null;
    }, card);
    const pressed = await read();
    await page.evaluate((card) => window.__touchCard(card, "pointerup"), card);

    expect(marked, "the pressed card carries data-pressed").toBe(true);
    for (const i of colours) expect(pressed[i].colour, `element ${i}`).toBe(hovered[i].colour);
    for (const i of reveals) expect(pressed[i].opacity, `element ${i}`).toBe(rest[i].opacity);
  });
}
