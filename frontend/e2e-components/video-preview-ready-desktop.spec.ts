/**
 * SPEC-CORE-213 (long press) and SPEC-CORE-215 (first frame) on a video
 * card's hover preview: only a mouse starts it, and its video stays
 * transparent over the thumbnail until the first frame is ready.
 *
 * The stream request is held open by the route, so the video stays loading
 * until a case fires the media event itself.
 */

import { test, expect, type Page } from "@playwright/test";

import { FIXTURE_URL, serveFixture } from "./fixtureOrigin";

const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

let navigation = 0;

interface PreviewFrame {
  videos: number;
  opacity: string | null;
  muteVisible: boolean;
  thumbVisible: boolean;
}

declare global {
  interface Window {
    __preview: () => PreviewFrame;
    __videosEver: number;
    __frame: () => Promise<number>;
    __wait: (ms: number) => Promise<void>;
  }
}

function helpers(): void {
  window.__frame = () => new Promise((r) => requestAnimationFrame(() => r(performance.now())));
  window.__wait = (ms) => new Promise((r) => setTimeout(r, ms));
  window.__videosEver = 0;
  new MutationObserver(() => {
    window.__videosEver = Math.max(window.__videosEver, document.querySelectorAll("video").length);
  }).observe(document, { childList: true, subtree: true });

  const visible = (el: Element | null) => {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    for (let n: Element | null = el; n; n = n.parentElement) {
      const s = getComputedStyle(n);
      if (s.display === "none" || s.visibility === "hidden" || Number(s.opacity) === 0) return false;
    }
    return true;
  };
  window.__preview = () => {
    const container = document.querySelector('[data-testid="video-preview-container"]');
    const card = document.querySelector('[data-card="preview-card"]')!;
    const video = card.querySelector("video");
    const mute = [...card.querySelectorAll("button")].find((b) =>
      /mute/i.test(b.getAttribute("aria-label") ?? b.textContent ?? ""),
    );
    return {
      videos: card.querySelectorAll("video").length,
      opacity: video ? getComputedStyle(video).opacity : null,
      muteVisible: visible(mute ?? null),
      thumbVisible: visible(card.querySelector("img")) && container !== null,
    };
  };
}

async function open(page: Page, stream: "hold" | "fail" = "hold"): Promise<void> {
  await serveFixture(page.context());
  await page.context().route("**/api/files/*/thumbnail**", (route) =>
    route.fulfill({ body: PNG_1X1, contentType: "image/png" }),
  );
  await page.context().route("**/api/files/*/stream**", (route) => {
    if (stream === "fail") return route.abort();
    return new Promise<void>(() => {});
  });
  await page.addInitScript(helpers);
  await page.goto(`${FIXTURE_URL}?run=${++navigation}#video-preview`);
  await expect(page.locator("body")).toHaveAttribute("data-arrangement", "video-preview");
  await expect(page.getByTestId("video-preview-container")).toBeVisible();
  await page.mouse.move(1, 1);
}

async function hover(page: Page): Promise<void> {
  const box = (await page.getByTestId("video-preview-container").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator('[data-card="preview-card"] video')).toHaveCount(1);
}

test.describe("SPEC-CORE-215 I9 the preview shows its video only once a frame is ready", () => {
  for (const ready of ["loadeddata", "playing"] as const) {
    test(`the video is mounted transparent over the visible thumbnail, and turns opaque with its controls in one frame on ${ready}`, async ({
      page,
    }) => {
      await open(page);
      await hover(page);
      await page.waitForTimeout(100);

      const before = await page.evaluate(() => window.__preview());
      expect(before).toEqual({ videos: 1, opacity: "0", muteVisible: false, thumbVisible: true });

      const after = await page.evaluate(async (ready) => {
        document.querySelector('[data-card="preview-card"] video')!.dispatchEvent(new Event(ready));
        await window.__frame();
        return window.__preview();
      }, ready);
      expect(after.opacity).toBe("1");
      expect(after.muteVisible).toBe(true);
    });
  }

  test("an error before the first frame unmounts the video, having shown nothing", async ({ page }) => {
    await open(page);
    await hover(page);
    const frames = await page.evaluate(async () => {
      const out: PreviewFrame[] = [window.__preview()];
      document.querySelector('[data-card="preview-card"] video')!.dispatchEvent(new Event("error"));
      for (let i = 0; i < 5; i++) {
        await window.__frame();
        out.push(window.__preview());
      }
      return out;
    });
    for (const f of frames) {
      if (f.videos > 0) expect(f.opacity).toBe("0");
      expect(f.muteVisible).toBe(false);
    }
    expect(frames.at(-1)!.videos).toBe(0);
  });
});

test.describe("SPEC-CORE-213 I9 a touch never starts the preview", () => {
  test("a 600 ms touch press with every compatibility mouse event mounts no video, where a mouse hover does", async ({
    page,
  }) => {
    await open(page);
    const ever = await page.evaluate(async () => {
      const target = document.querySelector('[data-testid="video-preview-container"]') as HTMLElement;
      const r = target.getBoundingClientRect();
      const at = { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true, cancelable: true, composed: true };
      const pointer = (type: string) =>
        target.dispatchEvent(new PointerEvent(type, { ...at, pointerType: "touch", pointerId: 7, isPrimary: true }));
      const mouse = (type: string) => target.dispatchEvent(new MouseEvent(type, at));
      pointer("pointerover");
      pointer("pointerenter");
      pointer("pointerdown");
      const touches = typeof TouchEvent !== "undefined" && typeof Touch !== "undefined";
      if (touches) {
        target.dispatchEvent(
          new TouchEvent("touchstart", {
            bubbles: true,
            cancelable: true,
            touches: [new Touch({ identifier: 7, target, clientX: at.clientX, clientY: at.clientY })],
          }),
        );
      }
      await window.__wait(600);
      pointer("pointerup");
      if (touches) target.dispatchEvent(new TouchEvent("touchend", { bubbles: true, cancelable: true }));
      for (const type of ["mouseover", "mouseenter", "mousemove", "mousedown", "mouseup"]) mouse(type);
      await window.__wait(500);
      pointer("pointerout");
      pointer("pointerleave");
      return window.__videosEver;
    });
    expect(ever).toBe(0);

    await hover(page);
  });

  test("an Apple Pencil hover (pen) and its compatibility mouse events start nothing", async ({ page }) => {
    await open(page);
    const ever = await page.evaluate(async () => {
      const target = document.querySelector('[data-testid="video-preview-container"]') as HTMLElement;
      const r = target.getBoundingClientRect();
      const at = { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true, cancelable: true, composed: true };
      for (const type of ["pointerover", "pointerenter", "pointermove"]) {
        target.dispatchEvent(new PointerEvent(type, { ...at, pointerType: "pen", pointerId: 9, isPrimary: true }));
      }
      for (const type of ["mouseover", "mouseenter", "mousemove"]) target.dispatchEvent(new MouseEvent(type, at));
      await window.__wait(500);
      return window.__videosEver;
    });
    expect(ever).toBe(0);
  });
});
