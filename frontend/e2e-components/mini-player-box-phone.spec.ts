/**
 * SPEC-CORE-200 at phone widths: the 192x108 box a playing video keeps
 * playing in after its page is left, on the real `AppShell`, file pages and
 * listing behind the stub router.
 */

import { test, expect, type Page } from "@playwright/test";

import { FIXTURE_URL, serveFixture } from "./fixtureOrigin";
import {
  AUDIO,
  VIDEO,
  expectBoxWithMarkedVideo,
  isWrite,
  markVideo,
  pauseAt,
  playVideo,
  readBox,
  recordSends,
  sends,
  toFile,
  toListing,
} from "./mini-player-box.measure";
import {
  ARCHIVE,
  CLOSE_LABEL,
  PAUSE_LABEL,
  PHONES,
  PLAY_LABEL,
  RESTORE_LABEL,
  expectBoxSize,
  focusBoxButton,
  hitsOverBox,
  openPhone,
  readPhoneBox,
  routerCalls,
  tapBox,
  tapBoxButton,
} from "./mini-player-phone.measure";

test.beforeEach(({ context }) => serveFixture(context));

const listing = (page: Page) => page.getByTestId("fixture-listing");
const peek = (page: Page) => page.getByTestId("mobile-inspector-peek");
const BOX_BUTTONS = [CLOSE_LABEL, RESTORE_LABEL, PLAY_LABEL, PAUSE_LABEL];

async function boxFromListing(page: Page, options: Parameters<typeof openPhone>[1] = {}): Promise<void> {
  await openPhone(page, options);
  await playVideo(page);
  await markVideo(page);
  await toListing(page);
  await expect(listing(page)).toBeVisible();
  await expectBoxWithMarkedVideo(page, "after leaving for the listing");
}

/** The fixed-position ancestor's top of the selection bar, read from its Deselect button. */
const selectionBarTop = (page: Page) =>
  page.getByRole("button", { name: "Deselect", exact: true }).evaluate((el) => {
    let top = NaN;
    for (let p: Element | null = el; p; p = p.parentElement) {
      const r = p.getBoundingClientRect();
      if (r.height > 0) top = r.top;
      if (getComputedStyle(p).position === "fixed") return top;
    }
    return NaN;
  });

test.describe("SPEC-CORE-200 I1: the phone box after a client-side navigation", () => {
  for (const viewport of PHONES) {
    const size = `${viewport.width}x${viewport.height}`;

    test(`SPEC-CORE-200 I1 (${size}): leaving a playing video keeps the same <video> advancing, unreloaded, in a 192x108 box 16px from the right and bottom`, async ({
      page,
    }) => {
      await boxFromListing(page, viewport);
      const first = await readBox(page);
      await page.waitForTimeout(400);
      const later = await expectBoxWithMarkedVideo(page, "400 ms later");
      expect(later.playing, "still playing").toBe(true);
      expect(later.time, "currentTime moved").not.toBe(first.time);
      const box = await expectBoxSize(page, 192, 108, size);
      expect(Math.abs(viewport.width - box.rect.right - 16), "right gap").toBeLessThanOrEqual(1);
      expect(Math.abs(viewport.height - box.rect.bottom - 16), "bottom gap").toBeLessThanOrEqual(1);
    });
  }

  test("SPEC-CORE-200 I1: with the selection bar shown the box's bottom is 16px above the bar's top, and back to 16px above the bottom when it goes", async ({
    page,
  }) => {
    await boxFromListing(page);
    await toListing(page, "select=1");
    await expect(page.getByRole("button", { name: "Deselect", exact: true })).toBeVisible();
    await expectBoxWithMarkedVideo(page, "with the selection bar");
    await expect
      .poll(async () => Math.round((await selectionBarTop(page)) - ((await readPhoneBox(page))?.rect.bottom ?? NaN)))
      .toBe(16);
    const box = await expectBoxSize(page, 192, 108, "over the bar");
    expect(Math.abs(390 - box.rect.right - 16)).toBeLessThanOrEqual(1);

    await toListing(page);
    await expect.poll(async () => Math.round(844 - ((await readPhoneBox(page))?.rect.bottom ?? NaN))).toBe(16);
  });

  test("SPEC-CORE-200 I1: on a page whose inspector sheet rests at peek the box's bottom is 16px above the peek strip", async ({
    page,
  }) => {
    await boxFromListing(page);
    await toFile(page, ARCHIVE);
    await expect(peek(page)).toBeVisible();
    await expectBoxWithMarkedVideo(page, "over the archive page");
    await expect
      .poll(async () => {
        const strip = await peek(page).boundingBox();
        const box = await readPhoneBox(page);
        return Math.round((strip?.y ?? NaN) - (box?.rect.bottom ?? NaN));
      })
      .toBe(16);
    await expectBoxSize(page, 192, 108, "above the peek strip");
  });

  test("SPEC-CORE-200 I1: the upload drawer overlaps the box in no position: nothing below it, the selection bar, the peek strip", async ({
    page,
  }) => {
    await page.route(
      (url) => /upload/i.test(url.pathname),
      async (route) => {
        if (route.request().method() === "GET") return route.fallback();
        // Never answered: the upload stays in flight and the drawer stays up.
      },
    );
    await boxFromListing(page);
    await page.evaluate(() => window.__startUpload!());
    const drawer = page.getByText("upload.bin").first();
    await expect(drawer).toBeVisible();

    const overlap = () =>
      page.evaluate((close) => {
        const name = [...document.querySelectorAll("*")].find(
          (el) => el.childElementCount === 0 && el.textContent?.trim() === "upload.bin",
        );
        let fixed: Element | null = null;
        for (let p = name ?? null; p; p = p.parentElement) {
          if (getComputedStyle(p).position === "fixed") {
            fixed = p;
            break;
          }
        }
        const closeButton = [...document.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === close);
        let box: Element | null = null;
        for (let p = closeButton?.parentElement ?? null; p; p = p.parentElement) {
          if (p.querySelector("video, iframe")) {
            box = p;
            break;
          }
        }
        if (!fixed || !box) return { found: false, overlaps: true };
        const a = fixed.getBoundingClientRect();
        const b = box.getBoundingClientRect();
        const overlaps = a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
        return { found: true, overlaps };
      }, CLOSE_LABEL);

    await expect.poll(overlap, { message: "nothing below" }).toEqual({ found: true, overlaps: false });

    await toListing(page, "select=1");
    await expect(page.getByRole("button", { name: "Deselect", exact: true })).toBeVisible();
    await expect.poll(overlap, { message: "over the selection bar" }).toEqual({ found: true, overlaps: false });

    await toFile(page, ARCHIVE);
    await expect(peek(page)).toBeVisible();
    await expect.poll(overlap, { message: "over the peek strip" }).toEqual({ found: true, overlaps: false });
  });
});

test.describe("SPEC-CORE-198 I3 as revised by SPEC-CORE-200 at a phone width", () => {
  test("SPEC-CORE-198 I3 (390x844): a paused video and a playing audio leave no box and no media element; a playing video is boxed", async ({
    page,
  }) => {
    await openPhone(page);
    await playVideo(page);
    await pauseAt(page, 1);
    await toListing(page);
    await expect(listing(page)).toBeVisible();
    await expect.poll(() => readBox(page).then((b) => ({ close: b.close, videos: b.videos }))).toEqual({ close: false, videos: 0 });

    await toFile(page, AUDIO);
    await expect(page.locator("audio")).toHaveCount(1);
    await page.locator("audio").evaluate(async (el) => {
      const a = el as HTMLAudioElement;
      a.muted = true;
      a.loop = true;
      await a.play();
    });
    await toListing(page);
    await expect(listing(page)).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => document.querySelectorAll("audio, video, iframe").length))
      .toBe(0);
    expect((await readBox(page)).close).toBe(false);

    await toFile(page, VIDEO);
    await playVideo(page);
    await markVideo(page);
    await toListing(page);
    await expectBoxWithMarkedVideo(page, "a playing video");
  });
});

test.describe("SPEC-CORE-200 I2: the inspector sheet at half covers the box", () => {
  test("SPEC-CORE-200 I2: with the sheet at half no part of the box is hit or focusable and the video keeps advancing; back at peek the same element is boxed", async ({
    page,
  }) => {
    await boxFromListing(page);
    await toFile(page, ARCHIVE);
    await expect(peek(page)).toBeVisible();
    const shown = await expectBoxWithMarkedVideo(page, "over the archive page");
    const box = (await readPhoneBox(page))!;

    await page.getByRole("button", { name: "Open the sheet" }).click();
    await expect(page.getByTestId("mobile-inspector-sheet")).toHaveAttribute("data-snap", "half");
    await page.waitForTimeout(400);

    const hits = await page.evaluate(
      ({ r, close }) => {
        const closeButton = [...document.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === close);
        let boxEl: Element | null = null;
        for (let p = closeButton?.parentElement ?? null; p; p = p.parentElement) {
          if (p.querySelector("video, iframe")) {
            boxEl = p;
            break;
          }
        }
        const inBox: string[] = [];
        for (const fx of [0.1, 0.5, 0.9]) {
          for (const fy of [0.1, 0.5, 0.9]) {
            const el = document.elementFromPoint(r.left + r.width * fx, r.top + r.height * fy);
            if (boxEl && el && boxEl.contains(el)) inBox.push(`${fx},${fy}`);
          }
        }
        const focusable = boxEl
          ? [...boxEl.querySelectorAll<HTMLElement>("button, [tabindex], video, iframe")].filter((el) => {
              el.focus();
              return document.activeElement === el;
            }).length
          : 0;
        (document.activeElement as HTMLElement | null)?.blur?.();
        return { inBox, focusable };
      },
      { r: box.rect, close: CLOSE_LABEL },
    );
    expect(hits).toEqual({ inBox: [], focusable: 0 });

    const before = await readBox(page);
    await page.waitForTimeout(400);
    const after = await readBox(page);
    expect(after).toMatchObject({ marked: true, reloads: 0, playing: true });
    expect(after.time, "currentTime keeps advancing under the sheet").not.toBe(before.time);

    await page.keyboard.press("Escape");
    await expect(page.getByTestId("mobile-inspector-sheet")).toHaveCount(0);
    await expect(peek(page)).toBeVisible();
    const back = await expectBoxWithMarkedVideo(page, "back at peek");
    expect(back.playing).toBe(shown.playing);
    await expectBoxSize(page, 192, 108, "back at peek");
  });
});

test.describe("SPEC-CORE-200 I3: a tap on the box", () => {
  for (const state of ["playing", "paused"] as const) {
    test(`SPEC-CORE-200 I3 (${state}): a tap outside the buttons opens the last URL that showed the file without t and find, keeping the element, its time and its play state`, async ({
      page,
    }) => {
      await openPhone(page, { query: `file=${VIDEO}&t=1&find=clip` });
      await playVideo(page);
      await markVideo(page);
      await toListing(page);
      await expectBoxWithMarkedVideo(page, "boxed");
      if (state === "paused") await pauseAt(page, 1.25);
      await page.waitForTimeout(200);
      const before = await readBox(page);

      await tapBox(page);
      const calls = await routerCalls(page);
      expect(calls.length, "the tap navigated").toBeGreaterThan(0);
      const restored = new URL(calls[calls.length - 1].href, "http://fixture.invalid");
      expect(restored.pathname).toBe("/drive/fixture");
      expect(Object.fromEntries(restored.searchParams)).toEqual({ file: VIDEO });

      await expect.poll(() => readBox(page).then((b) => b.close)).toBe(false);
      const after = await readBox(page);
      expect(after).toMatchObject({ videos: 1, marked: true, reloads: 0, playing: state === "playing" });
      expect(Math.abs(after.time - before.time), "currentTime kept within 0.5 s").toBeLessThanOrEqual(0.5);
    });
  }

  test("SPEC-CORE-200 I3 / step 4: every point of the box lands on the restore layer or one of the box's two buttons", async ({
    page,
  }) => {
    await boxFromListing(page);
    const box = await expectBoxSize(page, 192, 108, "boxed");
    const hits = await hitsOverBox(page, box);
    expect(hits.filter((name) => !BOX_BUTTONS.includes(name)), "points landing elsewhere").toEqual([]);
    expect(hits.filter((name) => name === RESTORE_LABEL).length, "most points restore").toBeGreaterThan(8);
  });

  test("SPEC-CORE-200 I3 / step 4: over a provider iframe, every point of the box lands on the box's layer, never in the iframe", async ({
    page,
    context,
  }) => {
    await context.route("http://127.0.0.1:47391/**", (route) =>
      route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><html><body>embed</body></html>" }),
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${FIXTURE_URL}?${new URLSearchParams({ arrangement: "mini-chrome", run: "phone-iframe", iframe: "1" })}`);
    await page.getByTestId("leave").click();
    const box = await expectBoxSize(page, 192, 108, "iframe boxed");
    const hits = await hitsOverBox(page, box);
    expect(hits.filter((name) => !BOX_BUTTONS.includes(name)), "points landing elsewhere").toEqual([]);
  });
});

test.describe("SPEC-CORE-200 I4: the box's buttons and progress line", () => {
  test("SPEC-CORE-200 I4: Close removes the box and the player, and no progress or played-range write for the file follows the teardown", async ({
    page,
  }) => {
    test.setTimeout(45_000);
    await recordSends(page);
    await boxFromListing(page);
    await tapBoxButton(page, CLOSE_LABEL);
    await expect.poll(() => readBox(page).then((b) => ({ close: b.close, videos: b.videos }))).toEqual({
      close: false,
      videos: 0,
    });
    await expect(listing(page)).toBeVisible();
    const closed = (await page.evaluate(() => performance.now())) + 500;
    await page.waitForTimeout(16_000);
    const late = (await sends(page)).filter((s) => s.at > closed && isWrite(s, VIDEO));
    expect(late, "sends for the file after Close's teardown").toEqual([]);
  });

  test("SPEC-CORE-200 I4: play / pause toggles the element, keeps the box, and is named for what it will do; both buttons are shown untouched", async ({
    page,
  }) => {
    await boxFromListing(page);
    const box = await expectBoxSize(page, 192, 108, "boxed");
    const shown = box.buttons.filter((b) => b.name === CLOSE_LABEL || b.name === PAUSE_LABEL);
    expect(shown.map((b) => b.name).sort(), "close and pause are drawn").toEqual([CLOSE_LABEL, PAUSE_LABEL].sort());
    for (const b of shown) expect(b.opacity, `${b.name} is shown without hover or focus`).toBe(1);

    await tapBoxButton(page, PAUSE_LABEL);
    await expect.poll(() => readBox(page).then((b) => b.playing)).toBe(false);
    await expect
      .poll(async () => (await readPhoneBox(page))?.buttons.some((b) => b.name === PLAY_LABEL) ?? false)
      .toBe(true);
    await expectBoxWithMarkedVideo(page, "paused in the box");

    await tapBoxButton(page, PLAY_LABEL);
    await expect.poll(() => readBox(page).then((b) => b.playing)).toBe(true);
    await expect
      .poll(async () => (await readPhoneBox(page))?.buttons.some((b) => b.name === PAUSE_LABEL) ?? false)
      .toBe(true);
    expect(await currentPath(page)).toBe("/drive/fixture");
  });

  test("SPEC-CORE-200 I4: while playing, the progress line's width is currentTime / duration of the box's width", async ({
    page,
  }) => {
    await boxFromListing(page);
    await expectBoxSize(page, 192, 108, "boxed");
    await page.waitForTimeout(600);
    const reading = await page.evaluate((close) => {
      const closeButton = [...document.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === close);
      let box: Element | null = null;
      for (let p = closeButton?.parentElement ?? null; p; p = p.parentElement) {
        if (p.querySelector("video, iframe")) {
          box = p;
          break;
        }
      }
      const v = document.querySelector("video") as HTMLVideoElement;
      const r = box!.getBoundingClientRect();
      const lines = [...box!.querySelectorAll("*")]
        .map((el) => el.getBoundingClientRect())
        .filter((e) => e.height > 0 && e.height <= 4 && Math.abs(e.bottom - r.bottom) <= 1 && Math.abs(e.left - r.left) <= 1)
        .map((e) => e.width);
      return { expected: (v.currentTime / v.duration) * r.width, lines, playing: !v.paused };
    }, CLOSE_LABEL);
    expect(reading.playing).toBe(true);
    expect(
      reading.lines.some((width) => Math.abs(width - reading.expected) <= 2),
      `a line along the bottom ${reading.expected.toFixed(1)}px wide among ${JSON.stringify(reading.lines)}`,
    ).toBe(true);
  });
});

const currentPath = (page: Page) => page.evaluate(() => window.__fixturePathname ?? "");

test.describe("SPEC-CORE-200 I7: resizing across 768px", () => {
  test("SPEC-CORE-200 I7: the same element and play state go from 192x108 to 320x180 at 768px and back below it", async ({
    page,
  }) => {
    await boxFromListing(page);
    await expectBoxSize(page, 192, 108, "at 390");

    await page.setViewportSize({ width: 800, height: 900 });
    await expectBoxSize(page, 320, 180, "at 800");
    expect(await expectBoxWithMarkedVideo(page, "at 800")).toMatchObject({ playing: true });

    await page.setViewportSize({ width: 767, height: 900 });
    await expectBoxSize(page, 192, 108, "at 767");
    expect(await expectBoxWithMarkedVideo(page, "at 767")).toMatchObject({ playing: true });
  });
});

test.describe("SPEC-CORE-200 I9: the player's own controls and keys in the phone box", () => {
  test("SPEC-CORE-200 I9: Litloft's controls are not drawn in the box and are drawn again after the tap restores it", async ({
    page,
  }) => {
    await boxFromListing(page);
    const box = await expectBoxSize(page, 192, 108, "boxed");
    const drawn = box.buttons.filter((b) => b.opacity > 0.01).map((b) => b.name);
    expect(drawn.filter((name) => !BOX_BUTTONS.includes(name)), "player controls drawn in the box").toEqual([]);

    await tapBox(page);
    await expect.poll(() => readBox(page).then((b) => b.close)).toBe(false);
    await expect(
      page.locator("[data-player-layer]").getByRole("button", { name: "Full screen", exact: true }),
    ).toBeVisible();
  });

  test("SPEC-CORE-200 I9 / step 4: in the browser-controls mode the box is 192x108, every point of it lands on the box's layer, and a tap restores", async ({
    page,
  }) => {
    await openPhone(page);
    await page.locator("[data-player-layer]").getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("switch", { name: "Browser controls" }).click();
    await page.keyboard.press("Escape");
    await expect.poll(() => page.locator("video").evaluate((v) => (v as HTMLVideoElement).controls)).toBe(true);
    await playVideo(page);
    await markVideo(page);
    await toListing(page);
    await expectBoxWithMarkedVideo(page, "browser controls");
    const box = await expectBoxSize(page, 192, 108, "browser controls");
    const hits = await hitsOverBox(page, box);
    expect(hits.filter((name) => !BOX_BUTTONS.includes(name)), "points landing elsewhere").toEqual([]);

    await tapBox(page);
    await expect.poll(() => readBox(page).then((b) => b.close)).toBe(false);
    expect(await readBox(page)).toMatchObject({ videos: 1, marked: true, reloads: 0, playing: true });
  });

  const playerState = (page: Page) =>
    page.evaluate(() => {
      const v = document.querySelector("video") as HTMLVideoElement;
      return {
        paused: v.paused,
        time: Math.round(v.currentTime * 100) / 100,
        muted: v.muted,
        fullscreen: document.fullscreenElement !== null || document.documentElement.dataset.playerFullscreen === "true",
        pip: document.pictureInPictureElement !== null,
      };
    });

  test("SPEC-CORE-203 I6 / I8: space toggles play, ← / → seek with focus outside the box or on a box button, and ↑ ↓ m f p change nothing", async ({
    page,
  }) => {
    await boxFromListing(page);
    await expectBoxSize(page, 192, 108, "boxed");
    await page.locator("video").evaluate((el) => {
      (el as HTMLVideoElement).muted = false;
    });
    await pauseAt(page, 1);
    const before = await playerState(page);

    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
    for (const key of ["ArrowUp", "ArrowDown", "m", "f", "p"]) {
      await page.keyboard.press(key);
      await page.waitForTimeout(100);
      expect(await playerState(page), `"${key}" with focus outside the box`).toEqual(before);
    }

    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
    await page.keyboard.press("Space");
    await expect.poll(() => playerState(page).then((s) => s.paused), { message: "Space toggled play" }).toBe(false);

    await pauseAt(page, 2.5);
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
    await page.keyboard.press("ArrowLeft");
    await expect.poll(() => playerState(page).then((s) => s.time), { message: "← seeked back" }).toBeLessThan(1);

    await pauseAt(page, 0.5);
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => playerState(page).then((s) => s.time), { message: "→ seeked forward" }).toBeGreaterThan(2.5);

    for (const name of [CLOSE_LABEL, PLAY_LABEL]) {
      await focusBoxButton(page, name);
      await pauseAt(page, 2.5);
      await page.keyboard.press("ArrowLeft");
      await expect.poll(() => playerState(page).then((s) => s.time), { message: `← with focus on ${name}` }).toBeLessThan(1);

      await pauseAt(page, 0.5);
      await page.keyboard.press("ArrowRight");
      await expect.poll(() => playerState(page).then((s) => s.time), { message: `→ with focus on ${name}` }).toBeGreaterThan(2.5);

      const focused = await playerState(page);
      for (const key of ["m", "f", "p"]) {
        await page.keyboard.press(key);
        await page.waitForTimeout(100);
        expect(await playerState(page), `"${key}" with focus on ${name}`).toEqual(focused);
      }
    }
  });

  test("SPEC-CORE-200 step 4: Space on the focused play / pause presses it, and Enter on the focused restore restores", async ({
    page,
  }) => {
    await boxFromListing(page);
    await expectBoxSize(page, 192, 108, "boxed");
    await focusBoxButton(page, PAUSE_LABEL);
    await page.keyboard.press("Space");
    await expect.poll(() => readBox(page).then((b) => b.playing)).toBe(false);
    await expectBoxWithMarkedVideo(page, "paused by Space");

    await focusBoxButton(page, RESTORE_LABEL);
    await page.keyboard.press("Enter");
    await expect.poll(() => readBox(page).then((b) => b.close)).toBe(false);
    const calls = await routerCalls(page);
    const restored = new URL(calls[calls.length - 1].href, "http://fixture.invalid");
    expect(Object.fromEntries(restored.searchParams)).toEqual({ file: VIDEO });
  });

  test("SPEC-CORE-200 I9: with the overlay sidebar open, a tap at the box's position closes the sidebar and does not navigate", async ({
    page,
  }) => {
    await boxFromListing(page);
    const box = await expectBoxSize(page, 192, 108, "boxed");
    const callsBefore = (await routerCalls(page)).length;
    await page.getByRole("button", { name: "Menu" }).first().click();
    const backdrop = page.locator("div.fixed.inset-0.bg-black\\/40");
    await expect(backdrop).toHaveCount(1);

    const point = await page.evaluate((r) => {
      for (const fx of [0.9, 0.7, 0.5, 0.3, 0.1]) {
        for (const fy of [0.5, 0.2, 0.8]) {
          const p = { x: r.left + r.width * fx, y: r.top + r.height * fy };
          const hit = document.elementFromPoint(p.x, p.y);
          if (hit?.matches("div.fixed.inset-0")) return p;
        }
      }
      return null;
    }, box.rect);
    expect(point, "the backdrop is on top at some point of the box").not.toBeNull();
    await page.touchscreen.tap(point!.x, point!.y);
    await expect(backdrop).toHaveCount(0);
    expect((await routerCalls(page)).length, "no navigation").toBe(callsBefore);
    await expectBoxWithMarkedVideo(page, "after dismissing the sidebar");
  });

  test("SPEC-CORE-200 I9: with a file menu open over the box, the panel covers the box and a tap outside closes the menu without navigating", async ({
    page,
  }) => {
    await boxFromListing(page);
    await toFile(page, ARCHIVE);
    await expect(peek(page)).toBeVisible();
    const box = (await expectBoxSize(page, 192, 108, "over the archive page"))!;
    const callsBefore = (await routerCalls(page)).length;

    await page.getByRole("button", { name: "File actions" }).click();
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    const m = (await menu.boundingBox())!;

    const uncovered = await page.evaluate((r) => {
      const missed: string[] = [];
      for (const fx of [0.1, 0.3, 0.5, 0.7, 0.9]) {
        for (const fy of [0.2, 0.5, 0.8]) {
          const hit = document.elementFromPoint(
            r.left + r.width * fx,
            r.top + r.height * fy,
          );
          if (!hit?.closest('[role="menu"], [data-dismiss-scrim]')) {
            missed.push(`${fx},${fy}: ${hit?.tagName ?? "nothing"}`);
          }
        }
      }
      return missed;
    }, box.rect);
    expect(uncovered, "points of the box a tap could reach").toEqual([]);

    const point = await page.evaluate((menuRect) => {
      for (let y = 10; y < window.innerHeight; y += 24) {
        for (let x = 10; x < window.innerWidth; x += 24) {
          if (
            x >= menuRect.x &&
            x <= menuRect.x + menuRect.width &&
            y >= menuRect.y &&
            y <= menuRect.y + menuRect.height
          ) {
            continue;
          }
          const hit = document.elementFromPoint(x, y);
          if (!hit) continue;
          if (hit.closest("a,button,input,iframe,video")) continue;
          return { x, y };
        }
      }
      return null;
    }, m);
    expect(point, "a point of the page outside the menu").not.toBeNull();

    await page.touchscreen.tap(point!.x, point!.y);
    await expect(menu).toHaveCount(0);
    expect((await routerCalls(page)).length, "no navigation").toBe(callsBefore);
    await expectBoxWithMarkedVideo(page, "after dismissing the menu");
  });
});
