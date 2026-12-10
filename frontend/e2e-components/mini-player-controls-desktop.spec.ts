/**
 * SPEC-CORE-203 on a fine pointer: the box's one layout (restore target,
 * corner buttons shown on hover or keyboard focus, an always-drawn seek bar
 * and a title strip below the picture), the seek bar's drag, and the page-wide
 * Space and ← / → keys, measured in a real browser on the real shell
 * (`mini-box`) and on a provider player behind a scripted controller
 * (`mini-controls`).
 */

import { test, expect, type Page } from "@playwright/test";

import { serveFixture } from "./fixtureOrigin";
import {
  VIDEO,
  markVideo,
  navigate,
  openMiniBox,
  pauseAt,
  playVideo,
  toFile,
  toListing,
  type OpenOptions,
} from "./mini-player-box.measure";
import { MINI_SECTION_EN, MINI_SECTION_JA, RETURN_ROW_EN, RETURN_ROW_JA, SHEET_TITLE_JA } from "./mini-player-key.measure";
import { ARCHIVE } from "./mini-player-phone.measure";
import { openShellPage, shellPosted, waitForBox, waitForLoad } from "./mini-player-shell.measure";
import {
  CLOSE_NAME,
  PAUSE_NAME,
  PLAY_NAME,
  RESTORE_NAME,
  SEEK_NAME,
  blurAll,
  boxControl,
  boxControls,
  emulateNoPointerAnswer,
  emulatePointer,
  hasBarNear,
  installPointerChange,
  expectBoxSize,
  expectCornerButtons,
  goTo,
  keyboardFocus,
  lastKey,
  openControls,
  readControls,
  recordKeys,
  scripted,
  setScripted,
  waitForControls,
  type ControlsReading,
} from "./mini-player-controls.measure";

const UNTITLED = "mbuntitled01";

test.beforeEach(async ({ context, page }) => {
  await serveFixture(context);
  await recordKeys(page);
  await installPointerChange(page);
  await emulatePointer(page, context, "fine");
});

/** Plays the first video on its page, tags it, and leaves for the listing. */
async function boxNative(page: Page, options: OpenOptions = {}): Promise<ControlsReading> {
  await openMiniBox(page, options);
  await playVideo(page);
  await markVideo(page);
  await toListing(page);
  await expect(page.getByTestId("fixture-listing")).toBeVisible();
  return waitForControls(page, "boxed");
}

const video = (page: Page) =>
  page.evaluate(() => {
    const v = document.querySelector("video") as (HTMLVideoElement & { __mark?: number; __reloads?: number }) | null;
    return {
      count: document.querySelectorAll("video").length,
      marked: v?.__mark === 198,
      reloads: v?.__reloads ?? 0,
      paused: v ? v.paused : true,
      time: v ? v.currentTime : NaN,
      controls: v ? v.hasAttribute("controls") : false,
      inert: v ? !!v.closest("[inert]") : false,
    };
  });

const near = (value: number, expected: number) => Math.abs(value - expected) <= 1;

const pushes = (page: Page) => page.evaluate(() => (window.__fixturePushes ?? []).slice());

const centre = (r: { left: number; top: number; width: number; height: number }) => ({
  x: r.left + r.width / 2,
  y: r.top + r.height / 2,
});

async function moveAway(page: Page): Promise<void> {
  await page.mouse.move(5, 5);
}

test.describe("SPEC-CORE-203 I3 / I4 / I5: the layout on a fine pointer", () => {
  for (const [viewport, picture] of [
    [{ width: 1280, height: 800 }, { width: 320, height: 180 }],
    [{ width: 390, height: 844 }, { width: 192, height: 108 }],
  ] as const) {
    test(`SPEC-CORE-203 I3/I4/I5 (fine, ${viewport.width}x${viewport.height}): the box is the ${picture.width}x${picture.height} picture plus a 36px title strip, 16px from the right and bottom, with play / pause and Close at its top corners and the seek bar drawn with the pointer away`, async ({
      page,
    }) => {
      await boxNative(page, viewport);
      await moveAway(page);
      const r = await expectBoxSize(page, picture.width, picture.height + 36, "fine");
      expect(r.picture, "the picture").not.toBeNull();
      expect([Math.round(r.picture!.width), Math.round(r.picture!.height)], "the picture's size").toEqual([
        picture.width,
        picture.height,
      ]);
      expect(Math.abs(r.picture!.top - r.box.top), "the picture at the top of the box").toBeLessThanOrEqual(0.5);
      expect(Math.abs(r.viewport.width - r.box.right - 16), "right gap").toBeLessThanOrEqual(1);
      expect(Math.abs(r.viewport.height - r.box.bottom - 16), "bottom gap").toBeLessThanOrEqual(1);
      expectCornerButtons(r, "fine");

      expect(r.slider, `a slider named "${SEEK_NAME}" with the pointer away`).not.toBeNull();
      expect(r.slider!.min).toBe("0");
      expect(Math.abs(Number(r.slider!.max) - 3), "aria-valuemax is the duration in seconds").toBeLessThanOrEqual(0.1);
      const v = await video(page);
      expect(Math.abs(Number(r.slider!.now) - v.time), "aria-valuenow is the time in seconds").toBeLessThanOrEqual(0.5);
      expect(Math.abs(r.slider!.rect.bottom - r.picture!.bottom), "the bar runs along the picture's bottom edge").toBeLessThanOrEqual(
        6.5,
      );

      expect(r.strip, "a title below the picture").not.toBeNull();
      expect(r.strip!.text).toBe("Fixture clip");
      expect(r.strip!.lines, "one line").toBe(1);
      expect(r.strip!.whiteSpace).toBe("nowrap");
      expect(r.strip!.textOverflow).toBe("ellipsis");
      expect(r.strip!.fontSize, "text-sm").toBe("14px");
      expect(r.strip!.top, "below the picture").toBeGreaterThanOrEqual(r.picture!.bottom - 0.5);
    });
  }

  test("SPEC-CORE-203 I5: an empty title draws the file name in the strip, and the strip keeps its height", async ({ page }) => {
    await openMiniBox(page, { query: `file=${UNTITLED}` });
    await playVideo(page);
    await markVideo(page);
    await toListing(page);
    const r = await expectBoxSize(page, 320, 216, "untitled");
    expect(r.strip?.text).toBe("untitled-clip.webm");
  });

  test("SPEC-CORE-203 I5 / §2: a session with no title keeps the strip at its 36px height, empty", async ({ page }) => {
    await openControls(page);
    await boxControls(page);
    const r = await expectBoxSize(page, 320, 216, "no title");
    expect(r.strip, "no text below the picture").toBeNull();
  });

  test("SPEC-CORE-203 I4: on a fine pointer the buttons are transparent with the pointer away, drawn while it is over the box, and drawn with keyboard focus inside; the seek bar and title stay drawn throughout", async ({
    page,
  }) => {
    const first = await boxNative(page);
    await moveAway(page);
    await expect.poll(() => readControls(page).then((r) => [r?.playPause?.opacity, r?.close?.opacity])).toEqual([0, 0]);
    let r = (await readControls(page))!;
    expect(r.slider, "seek bar with the pointer away").not.toBeNull();
    expect(r.strip?.text, "title with the pointer away").toBe("Fixture clip");

    await page.mouse.move(centre(first.box).x, centre(first.box).y);
    await expect.poll(() => readControls(page).then((x) => [x?.playPause?.opacity, x?.close?.opacity])).toEqual([1, 1]);

    await moveAway(page);
    await expect.poll(() => readControls(page).then((x) => x?.close?.opacity)).toBe(0);
    await keyboardFocus(page, boxControl(CLOSE_NAME), "Close");
    await expect.poll(() => readControls(page).then((x) => [x?.playPause?.opacity, x?.close?.opacity])).toEqual([1, 1]);
    await blurAll(page);
    await expect.poll(() => readControls(page).then((x) => x?.close?.opacity)).toBe(0);
    r = (await readControls(page))!;
    expect(r.slider).not.toBeNull();
  });

  test("SPEC-CORE-203 I4 / step 4: a mouse press on play / pause toggles the player once, does not move focus to it, and leaves the buttons transparent once the pointer leaves", async ({
    page,
  }) => {
    await boxNative(page);
    const r = (await readControls(page))!;
    expect(r.playPause, "a play / pause button in the box").not.toBeNull();
    const target = centre(r.playPause!.rect);
    await page.mouse.move(target.x, target.y);
    await page.mouse.down();
    await page.mouse.up();
    await expect.poll(() => video(page).then((v) => v.paused), { message: "the press paused the player" }).toBe(true);
    const focusOnBox = await page.evaluate((src) => {
      const el = (0, eval)(src)() as Element | null;
      return !!el && document.activeElement === el;
    }, boxControl(PLAY_NAME));
    expect(focusOnBox, "focus stays where it was").toBe(false);
    await moveAway(page);
    await expect.poll(() => readControls(page).then((x) => [x?.playPause?.opacity, x?.close?.opacity])).toEqual([0, 0]);
    expect(await pushes(page), "the press did not restore").toEqual([]);
  });

  test("SPEC-CORE-203 I5: the track is 3px with no knob while idle, and 5px with a 12px knob while the pointer is over the box", async ({
    page,
  }) => {
    const first = await boxNative(page);
    await moveAway(page);
    await expect.poll(() => readControls(page).then((r) => r?.bars[0] && Math.round(r.bars[0].height))).toBe(3);
    expect((await readControls(page))!.knob, "no knob while idle").toBe(false);
    const idle = (await readControls(page))!;
    expect(Math.abs(idle.bars[0].width - idle.picture!.width), "the track spans the picture").toBeLessThanOrEqual(1);

    await page.mouse.move(centre(first.box).x, first.box.top + 20);
    await expect.poll(() => readControls(page).then((r) => r?.bars[0] && Math.round(r.bars[0].height))).toBe(5);
    expect((await readControls(page))!.knob, "a 12px knob while hovered").toBe(true);
  });

  test("SPEC-CORE-203 I4: from the first painted frame of the box on a fine pointer, the seek bar and the title strip are drawn", async ({
    page,
  }) => {
    await page.addInitScript(
      ({ restore, seek }) => {
        const log: { box: boolean; slider: boolean; strip: boolean }[] = [];
        (window as unknown as { __frames: typeof log }).__frames = log;
        const tick = () => {
          const nameOf = (el: Element) => el.getAttribute("aria-label") ?? el.getAttribute("title") ?? "";
          const target = [...document.querySelectorAll("button")].find((b) => nameOf(b) === restore);
          const r = target?.getBoundingClientRect();
          if (target && r && r.width > 0) {
            const slider = [...document.querySelectorAll('[role="slider"]')].some(
              (s) => nameOf(s) === seek && !s.closest("[inert]"),
            );
            const strip = [...document.querySelectorAll("body *")].some((el) => {
              const e = el.getBoundingClientRect();
              return (
                e.top >= r.bottom - 37 &&
                e.bottom <= r.bottom + 1 &&
                e.left >= r.left - 1 &&
                e.right <= r.right + 1 &&
                [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim() === "Fixture clip")
              );
            });
            log.push({ box: true, slider, strip });
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      },
      { restore: RESTORE_NAME, seek: SEEK_NAME },
    );
    await boxNative(page);
    await page.waitForTimeout(300);
    const frames = await page.evaluate(
      () => (window as unknown as { __frames: { box: boolean; slider: boolean; strip: boolean }[] }).__frames,
    );
    expect(frames.length, "frames with the box").toBeGreaterThan(0);
    expect(frames.filter((f) => !f.slider || !f.strip), "frames of the box missing the seek bar or the title").toEqual([]);
  });
});

test.describe("SPEC-CORE-203 I1: nothing of the player's controls in the box", () => {
  for (const mode of ["Litloft controls", "browser controls"] as const) {
    test(`SPEC-CORE-203 I1 (fine, 320, ${mode}): no full screen, no time, the <video> has no controls attribute and is inert, and the only focusable things in the box are the restore target, play / pause, Close and the seek bar`, async ({
      page,
    }) => {
      await openMiniBox(page);
      if (mode === "browser controls") {
        await page.locator("[data-player-layer]").getByRole("button", { name: "Settings", exact: true }).click();
        await page.getByRole("switch", { name: "Browser controls" }).click();
        await page.keyboard.press("Escape");
      }
      await playVideo(page);
      await markVideo(page);
      await toListing(page);
      const r = await waitForControls(page, mode);
      await page.mouse.move(centre(r.box).x, centre(r.box).y);
      await page.waitForTimeout(200);
      const v = await video(page);
      expect(v.controls, "no native controls").toBe(false);
      expect(v.inert, "the player's subtree is inert").toBe(true);
      const found = await page.evaluate((box) => {
        const inside = (e: DOMRect) =>
          e.width > 0 && e.left >= box.left - 1 && e.right <= box.right + 1 && e.top >= box.top - 1 && e.bottom <= box.bottom + 1;
        const focusable = [
          ...document.querySelectorAll<HTMLElement>(
            'button, a[href], input, select, textarea, [tabindex], video, iframe, [contenteditable="true"]',
          ),
        ].filter(
          (el) =>
            inside(el.getBoundingClientRect()) &&
            !el.closest("[inert]") &&
            !(el as HTMLButtonElement).disabled &&
            el.tabIndex >= 0 &&
            el.checkVisibility({ visibilityProperty: true }),
        );
        const names = focusable.map((el) => el.getAttribute("aria-label") ?? el.getAttribute("title") ?? el.tagName);
        const text = [...document.querySelectorAll("body *")]
          .filter((el) => inside(el.getBoundingClientRect()) && !el.closest("[inert]") && el.checkVisibility({ visibilityProperty: true }))
          .map((el) => [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent).join(""))
          .join(" ");
        const drawnInert = [...document.querySelectorAll("[inert] *")].filter(
          (el) =>
            inside(el.getBoundingClientRect()) &&
            el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
            (el.matches("button, [role=slider]") || /\d:\d\d/.test(el.textContent ?? "")),
        ).length;
        return { names: names.sort(), time: /\d:\d\d/.test(text), drawnInert };
      }, r.box);
      expect(found.names).toEqual([CLOSE_NAME, PAUSE_NAME, RESTORE_NAME, SEEK_NAME].sort());
      expect(found.time, "no time drawn").toBe(false);
      expect(found.drawnInert, "no control or time of the player drawn under the box").toBe(0);
    });
  }

  for (const width of [1280, 390]) {
    test(`SPEC-CORE-203 I1 (provider .loft, fine, ${width}px): the player's mounted controls draw nothing in the box and the iframe is inert`, async ({
      page,
    }) => {
      await openControls(page, { width, height: 844 });
      const r = await boxControls(page);
      await page.mouse.move(centre(r.box).x, centre(r.box).y);
      await page.waitForTimeout(200);
      const drawn = await page.evaluate((box) => {
        const inside = (e: DOMRect) =>
          e.width > 0 && e.left >= box.left - 1 && e.right <= box.right + 1 && e.top >= box.top - 1 && e.bottom <= box.bottom + 1;
        return {
          chrome: [...document.querySelectorAll("[data-player-chrome] *, [data-player-chrome]")].filter(
            (el) => inside(el.getBoundingClientRect()) && el.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
          ).length,
          iframeInert: !!document.querySelector('[data-testid="player-iframe"]')?.closest("[inert]"),
        };
      }, r.box);
      expect(drawn).toEqual({ chrome: 0, iframeInert: true });
    });
  }
});

test.describe("SPEC-CORE-203 I2: a press elsewhere on the box restores", () => {
  for (const where of ["the title strip", "the picture's centre"] as const) {
    test(`SPEC-CORE-203 I2 (fine): a click on ${where} goes to the last URL that showed the file without t and find, keeping the element, its time and its play state`, async ({
      page,
    }) => {
      await openMiniBox(page, { query: `file=${VIDEO}&t=1&find=clip` });
      await playVideo(page);
      await markVideo(page);
      await toListing(page);
      const r = await expectBoxSize(page, 320, 216, "boxed");
      const before = await video(page);
      const point =
        where === "the title strip" ? { x: r.box.left + r.box.width / 2, y: r.box.bottom - 18 } : centre(r.picture!);
      await page.mouse.click(point.x, point.y);
      await expect.poll(() => pushes(page).then((p) => p.length), { message: "the click navigated" }).toBe(1);
      const restored = new URL((await pushes(page))[0], "http://fixture.invalid");
      expect(restored.pathname).toBe("/drive/fixture");
      expect(Object.fromEntries(restored.searchParams)).toEqual({ file: VIDEO });
      await expect.poll(() => readControls(page)).toBeNull();
      const after = await video(page);
      expect(after).toMatchObject({ count: 1, marked: true, reloads: 0, paused: false });
      expect(Math.abs(after.time - before.time)).toBeLessThanOrEqual(0.5);
    });
  }
});

test.describe("SPEC-CORE-203 I5: the seek bar", () => {
  async function hoverBar(page: Page): Promise<ControlsReading> {
    const r = await boxControls(page);
    await page.mouse.move(centre(r.box).x, r.box.top + 20);
    await expect.poll(() => readControls(page).then((x) => x?.slider !== null)).toBe(true);
    return (await readControls(page))!;
  }

  const barPoint = (r: ControlsReading, fraction: number) => ({
    x: r.slider!.rect.left + r.slider!.rect.width * fraction,
    y: r.picture!.bottom - 2,
  });

  test("SPEC-CORE-203 I5: pressing, dragging and releasing seeks once, on release, to the release fraction of the duration; the time, the URL and the play state do not change before it", async ({
    page,
  }) => {
    await openControls(page);
    const r = await hoverBar(page);
    const start = barPoint(r, 0.2);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    for (const f of [0.35, 0.5, 0.7]) {
      const p = barPoint(r, f);
      await page.mouse.move(p.x, p.y, { steps: 3 });
    }
    await page.waitForTimeout(150);
    const during = await scripted(page);
    expect(during.seeks, "no seek before the release").toEqual([]);
    expect(during.time, "the time does not move during the drag").toBe(30);
    expect(hasBarNear(await readControls(page), r.picture!.width * 0.7), "the fill follows the pointer").toBe(true);
    await page.mouse.up();
    await page.waitForTimeout(150);
    const after = await scripted(page);
    expect(after.seeks.length, "one seek").toBe(1);
    expect(Math.abs(after.seeks[0] - 70), `seek to 70 s, got ${after.seeks[0]}`).toBeLessThanOrEqual(1);
    expect(after.toggles, "the play state never changed").toBe(0);
    expect(after.paused).toBe(false);
    expect(after.navigations, "the press did not restore").toEqual([]);
  });

  test("SPEC-CORE-203 I4: a drag released outside the box leaves the buttons drawn until the release, then transparent", async ({
    page,
  }) => {
    await openControls(page);
    const r = await hoverBar(page);
    const start = barPoint(r, 0.5);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(r.box.left - 80, r.box.top - 80, { steps: 4 });
    await page.waitForTimeout(150);
    expect((await readControls(page))!.close!.opacity, "drawn while dragging outside the box").toBe(1);
    await page.mouse.up();
    await expect.poll(() => readControls(page).then((x) => x?.close?.opacity)).toBe(0);
    expect((await scripted(page)).seeks.length, "the release seeks once").toBe(1);
  });

  const cancels: [string, (page: Page) => Promise<void>][] = [
    [
      "pointercancel",
      (page) =>
        page.evaluate(() => {
          const target =
            [...document.querySelectorAll('[role="slider"]')].find((s) => !s.closest("[inert]")) ?? document.body;
          const pointerId = (window as unknown as { __lastPointerId: number }).__lastPointerId;
          target.dispatchEvent(new PointerEvent("pointercancel", { pointerId, pointerType: "mouse", bubbles: true }));
        }),
    ],
    ["the box size changing", (page) => page.setViewportSize({ width: 767, height: 800 })],
    ["the session leaving Detached", (page) => goTo(page, "/drive/fixture", "file=minictrl0001")],
    ["the duration ceasing to be known", (page) => setScripted(page, { duration: NaN })],
    ["the controller becoming null", (page) => page.evaluate(() => window.__miniDrop!())],
  ];
  for (const [name, cancel] of cancels) {
    test(`SPEC-CORE-203 I5 / §3: a drag ended by ${name} seeks nothing`, async ({ page }) => {
      await openControls(page);
      const r = await hoverBar(page);
      const start = barPoint(r, 0.2);
      await page.mouse.move(start.x, start.y);
      await page.mouse.down();
      const mid = barPoint(r, 0.6);
      await page.mouse.move(mid.x, mid.y, { steps: 3 });
      await page.waitForTimeout(100);
      // The drag must be under way, or the cancel proves nothing.
      expect(hasBarNear(await readControls(page), r.picture!.width * 0.6), "the fill follows the drag").toBe(true);
      await cancel(page);
      await page.waitForTimeout(150);
      if (name === "pointercancel") {
        expect(hasBarNear(await readControls(page), r.picture!.width * 0.3), "the fill returns to the time").toBe(true);
      }
      await page.mouse.up();
      await page.waitForTimeout(150);
      const after = await scripted(page);
      expect(after.seeks, "no seek").toEqual([]);
      expect(after.toggles).toBe(0);
    });
  }

  test("SPEC-CORE-203 I5 / §3: a drag ended by a change of pointer mode seeks nothing", async ({ page, context }) => {
    await openControls(page);
    const r = await hoverBar(page);
    const start = barPoint(r, 0.2);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    const mid = barPoint(r, 0.6);
    await page.mouse.move(mid.x, mid.y, { steps: 3 });
    await page.waitForTimeout(100);
    expect(hasBarNear(await readControls(page), r.picture!.width * 0.6), "the fill follows the drag").toBe(true);
    await emulatePointer(page, context, "coarse");
    await page.waitForTimeout(150);
    await page.mouse.up();
    await page.waitForTimeout(150);
    expect((await scripted(page)).seeks).toEqual([]);
    await emulatePointer(page, context, "fine");
    await expect.poll(() => readControls(page).then((x) => x?.slider !== null)).toBe(true);
    await page.mouse.move(5, 5);
    await page.waitForTimeout(150);
    expect((await scripted(page)).seeks, "nothing seeks after the mode returns").toEqual([]);
  });

  test("SPEC-CORE-203 step 5: before the duration is known the bar is not focusable and a press on it restores", async ({ page }) => {
    await openControls(page, { state: { duration: NaN } });
    const r = await boxControls(page);
    expect(r.picture, "the picture inside the restore target").not.toBeNull();
    await page.mouse.move(centre(r.box).x, r.box.top + 20);
    await page.waitForTimeout(150);
    const bar = await readControls(page);
    expect(bar!.slider === null || bar!.slider.tabIndex < 0, "the bar is not focusable").toBe(true);
    await page.mouse.click(r.box.left + r.box.width / 2, r.picture!.bottom - 2);
    await expect.poll(() => scripted(page).then((s) => s.navigations.length), { message: "the press restored" }).toBe(1);
    expect((await scripted(page)).seeks).toEqual([]);
  });

  test("SPEC-CORE-203 step 5 / I6: with keyboard focus on the seek bar, ← / → seek 10 s even on a page that shows one file, and Space toggles play", async ({
    page,
  }) => {
    await openControls(page);
    await boxControls(page);
    await goTo(page, "/drive/fixture", "file=other0000001");
    await waitForControls(page, "on a file page");
    await keyboardFocus(page, boxControl(SEEK_NAME), "the seek bar");
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => scripted(page).then((s) => s.seeks.length)).toBe(1);
    expect(near((await scripted(page)).seeks[0], 40), "→ to +10 s").toBe(true);
    expect((await lastKey(page))?.prevented, "→ consumed").toBe(true);
    await page.keyboard.press("ArrowLeft");
    await expect.poll(() => scripted(page).then((s) => s.seeks.length)).toBe(2);
    expect(near((await scripted(page)).seeks[1], (await scripted(page)).seeks[0] - 10), "← to −10 s").toBe(true);
    await page.keyboard.press("Space");
    await expect.poll(() => scripted(page).then((s) => s.toggles)).toBe(1);
  });
});

test.describe("SPEC-CORE-203 I6: Space and ← / → from the page", () => {
  test("SPEC-CORE-203 I6: with no keyboard focus Space toggles play once and → / ← move the time by +10 / −10 s, clamped; each key is consumed and the page does not scroll", async ({
    page,
  }) => {
    await openControls(page);
    await boxControls(page);
    await blurAll(page);
    await page.keyboard.press("Space");
    await expect.poll(() => scripted(page).then((s) => s.toggles)).toBe(1);
    expect((await lastKey(page))?.prevented, "Space consumed").toBe(true);
    expect((await scripted(page)).scrollY, "the page did not scroll").toBe(0);

    await page.keyboard.press("ArrowRight");
    await expect.poll(() => scripted(page).then((s) => s.seeks.length)).toBe(1);
    expect(near((await scripted(page)).seeks[0], 40), "→ to +10 s").toBe(true);
    expect((await lastKey(page))?.prevented, "→ consumed").toBe(true);
    await page.keyboard.press("ArrowLeft");
    await expect.poll(() => scripted(page).then((s) => s.seeks.length)).toBe(2);
    expect(near((await scripted(page)).seeks[1], (await scripted(page)).seeks[0] - 10), "← to −10 s").toBe(true);

    await setScripted(page, { time: 95 });
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => scripted(page).then((s) => s.seeks.length)).toBe(3);
    const high = (await scripted(page)).seeks[2];
    expect(high <= 100 && near(high, 100), `→ clamped to the duration, got ${high}`).toBe(true);
    await setScripted(page, { time: 4 });
    await page.keyboard.press("ArrowLeft");
    await expect.poll(() => scripted(page).then((s) => s.seeks.length)).toBe(4);
    const low = (await scripted(page)).seeks[3];
    expect(low >= 0 && near(low, 0), `← clamped to 0, got ${low}`).toBe(true);
    expect((await scripted(page)).scrollY, "the page did not scroll sideways or down").toBe(0);
  });

  for (const [path, query] of [
    ["/drive/fixture", "file=other0000001"],
    ["/files/other0000001", ""],
  ] as const) {
    test(`SPEC-CORE-203 I6: on a page that shows one file (${path}${query ? `?${query}` : ""}) ← / → leave the player and are not consumed, while Space still toggles it`, async ({
      page,
    }) => {
      await openControls(page);
      await boxControls(page);
      await goTo(page, path, query);
      await waitForControls(page, "on the file page");
      await blurAll(page);
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("ArrowLeft");
      await page.waitForTimeout(150);
      expect((await scripted(page)).seeks).toEqual([]);
      expect((await lastKey(page))?.prevented, "← not consumed").toBe(false);
      await page.keyboard.press("Space");
      await expect.poll(() => scripted(page).then((s) => s.toggles)).toBe(1);
    });
  }

  test("SPEC-CORE-203 I6: Space with keyboard focus on a button outside the box presses it and leaves the player; after a mouse press on a button or a link, Space toggles play", async ({
    page,
  }) => {
    await openControls(page);
    await boxControls(page);
    await keyboardFocus(page, `() => document.querySelector('[data-testid="outside-button"]')`, "outside button");
    await page.keyboard.press("Space");
    await expect.poll(() => page.evaluate(() => window.__miniOutsideClicks ?? 0)).toBe(1);
    expect((await scripted(page)).toggles, "the player is left alone").toBe(0);

    const mousePress = async (testId: string) => {
      await blurAll(page);
      await page.getByTestId(testId).click();
      expect(
        await page.evaluate(() => document.activeElement?.matches(":focus-visible") ?? false),
        `${testId}: a mouse press leaves no keyboard focus`,
      ).toBe(false);
    };
    await mousePress("outside-button");
    await page.keyboard.press("Space");
    await expect.poll(() => scripted(page).then((s) => s.toggles), { message: "after a mouse press on a button" }).toBe(1);

    await mousePress("outside-link");
    await page.keyboard.press("Space");
    await expect.poll(() => scripted(page).then((s) => s.toggles), { message: "after a mouse press on a link" }).toBe(2);
  });

  test("SPEC-CORE-203 I6: Space with keyboard focus on the box's play / pause toggles play exactly once", async ({ page }) => {
    await openControls(page);
    await boxControls(page);
    await keyboardFocus(page, boxControl(PAUSE_NAME), "pause");
    await page.keyboard.press("Space");
    await page.waitForTimeout(200);
    const s = await scripted(page);
    expect({ toggles: s.toggles, paused: s.paused }, "toggled exactly once").toEqual({ toggles: 1, paused: true });
  });

  test("SPEC-CORE-203 I6: Space with keyboard focus on Close closes the box", async ({ page }) => {
    await openControls(page);
    await boxControls(page);
    await keyboardFocus(page, boxControl(CLOSE_NAME), "Close");
    await page.keyboard.press("Space");
    await expect.poll(() => readControls(page)).toBeNull();
    await expect(page.getByTestId("player-iframe")).toHaveCount(0);
    expect((await scripted(page)).navigations).toEqual([]);
  });

  test("SPEC-CORE-203 I6: after a mouse press on the box's play / pause, Space toggles play", async ({ page }) => {
    await openControls(page);
    const r = await boxControls(page);
    await page.mouse.move(centre(r.box).x, centre(r.box).y);
    await expect.poll(() => readControls(page).then((x) => x?.playPause?.opacity)).toBe(1);
    const pp = (await readControls(page))!.playPause!;
    await page.mouse.click(centre(pp.rect).x, centre(pp.rect).y);
    await expect.poll(() => scripted(page).then((s) => s.paused)).toBe(true);
    await page.keyboard.press("Space");
    await expect.poll(() => scripted(page).then((s) => s.paused), { message: "Space toggled it back" }).toBe(false);
  });

  test("SPEC-CORE-203 I6 (native video): with no keyboard focus on the listing, Space toggles the boxed <video> and ← seeks it back, clamped at 0", async ({
    page,
  }) => {
    await boxNative(page);
    await pauseAt(page, 2.5);
    await blurAll(page);
    await page.keyboard.press("ArrowLeft");
    await expect.poll(() => video(page).then((v) => v.time)).toBeLessThanOrEqual(1);
    expect((await lastKey(page))?.prevented).toBe(true);
    await page.keyboard.press("Space");
    await expect.poll(() => video(page).then((v) => v.paused)).toBe(false);
  });

  test("SPEC-CORE-203 I6 (version-5 shell, native video): with no keyboard focus Space pauses the shell video and ← / → seek it, through its controller", async ({
    page,
  }) => {
    await openShellPage(page, { width: 1280 });
    const loadId = await waitForLoad(page);
    await navigate(page, "/drive/fixture", "");
    await waitForBox(page);
    await blurAll(page);
    const before = (await shellPosted(page)).length;
    await page.keyboard.press("Space");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(300);
    const sent = (await shellPosted(page)).slice(before).filter((m) => m.loadId === loadId);
    expect(sent.map((m) => m.type)).toContain("media.pause");
    const seeks = sent.filter((m) => m.type === "media.seek").map((m) => Number((m as { time?: number }).time));
    expect(seeks.length, "one seek per arrow").toBe(2);
    expect(seeks[0] >= 0 && seeks[0] <= 1, `← from 1 s clamps near 0, got ${seeks[0]}`).toBe(true);
    expect(seeks[1] <= 3 && seeks[1] >= 2, `→ clamps near the 3 s end, got ${seeks[1]}`).toBe(true);
  });
});

test.describe("SPEC-CORE-203 I7: where the keys do not act", () => {
  /** The positive control: with focus back on the page, Space toggles once more. */
  async function expectSpaceActs(page: Page, toggles: number, label: string): Promise<void> {
    await blurAll(page);
    await page.keyboard.press("Space");
    await expect.poll(() => scripted(page).then((s) => s.toggles), { message: `${label}: Space acts again` }).toBe(toggles + 1);
  }

  async function expectKeysIdle(page: Page, label: string, keys = ["Space", "ArrowRight", "ArrowLeft"]): Promise<void> {
    const before = await scripted(page);
    for (const key of keys) {
      await page.keyboard.press(key);
      await page.waitForTimeout(80);
      expect((await lastKey(page))?.prevented, `${label}: ${key} not consumed`).toBe(false);
    }
    const after = await scripted(page);
    expect({ toggles: after.toggles, seeks: after.seeks }, `${label}: the player unchanged`).toEqual({
      toggles: before.toggles,
      seeks: before.seeks,
    });
  }

  const EDITORS: [string, string][] = [
    ["an input", `<input data-testid="fixture-editor" />`],
    ["a textarea", `<textarea data-testid="fixture-editor"></textarea>`],
    ["a select", `<select data-testid="fixture-editor"><option>one</option><option>two</option></select>`],
    ["a content-editable element", `<div data-testid="fixture-editor" contenteditable="true" style="min-width:40px;min-height:20px">x</div>`],
  ];
  for (const [name, html] of EDITORS) {
    test(`SPEC-CORE-203 I7: with focus in ${name} the keys leave the player and are not consumed; with focus on the page Space acts`, async ({
      page,
    }) => {
      await openControls(page);
      await boxControls(page);
      await page.evaluate((markup) => {
        const holder = document.createElement("div");
        holder.style.cssText = "position:fixed;top:60px;left:300px;z-index:100;background:white";
        holder.innerHTML = markup;
        document.body.append(holder);
      }, html);
      await page.getByTestId("fixture-editor").focus();
      // Space on a native select opens its popup, which then takes every key.
      await expectKeysIdle(page, name, name === "a select" ? ["ArrowRight", "ArrowLeft"] : undefined);
      await expectSpaceActs(page, 0, name);
    });
  }

  for (const modifier of ["Control", "Meta", "Alt", "Shift"]) {
    test(`SPEC-CORE-203 I7: with ${modifier} held the keys leave the player and are not consumed; bare Space then acts`, async ({ page }) => {
      await openControls(page);
      await boxControls(page);
      await blurAll(page);
      for (const key of ["Space", "ArrowRight", "ArrowLeft"]) {
        await page.keyboard.press(`${modifier}+${key}`);
        await page.waitForTimeout(80);
        expect((await lastKey(page))?.prevented, `${modifier}+${key} not consumed`).toBe(false);
      }
      const s = await scripted(page);
      expect({ toggles: s.toggles, seeks: s.seeks }).toEqual({ toggles: 0, seeks: [] });
      await expectSpaceActs(page, 0, modifier);
    });
  }

  const SURFACES: [string, string, boolean][] = [
    ["an aria-modal element", `<div aria-modal="true">surface</div>`, true],
    ['a role="dialog"', `<div role="dialog">surface</div>`, true],
    ['a role="alertdialog"', `<div role="alertdialog">surface</div>`, true],
    ['a role="menu"', `<div role="menu">surface</div>`, true],
    ['a role="menuitem"', `<div role="menuitem">surface</div>`, true],
    ['a role="dialog" under aria-hidden="true" (a closed overlay sidebar)', `<div aria-hidden="true"><div role="dialog">surface</div></div>`, false],
    ['a role="dialog" with display: none', `<div role="dialog" style="display:none">surface</div>`, false],
    ['a role="dialog" with the hidden attribute', `<div role="dialog" hidden>surface</div>`, false],
  ];
  for (const [name, html, open] of SURFACES) {
    test(`SPEC-CORE-203 I7: with ${name} in the document the keys ${open ? "leave the player and are not consumed; once it is removed Space acts" : "still act"}`, async ({
      page,
    }) => {
      await openControls(page);
      await boxControls(page);
      await page.evaluate((markup) => {
        const holder = document.createElement("div");
        holder.setAttribute("data-testid", "fixture-surface");
        holder.style.cssText = "position:fixed;top:60px;left:300px;z-index:100;background:white";
        holder.innerHTML = markup;
        document.body.append(holder);
      }, html);
      await blurAll(page);
      if (open) {
        await expectKeysIdle(page, name);
        await page.evaluate(() => document.querySelector('[data-testid="fixture-surface"]')!.remove());
        await expectSpaceActs(page, 0, `${name} removed`);
      } else {
        await page.keyboard.press("Space");
        await expect.poll(() => scripted(page).then((s) => s.toggles)).toBe(1);
        await page.keyboard.press("ArrowRight");
        await expect.poll(() => scripted(page).then((s) => s.seeks.length)).toBe(1);
      }
    });
  }

  test("SPEC-CORE-203 I7: with focus inside an iframe the keys stay in it; with focus on the page Space acts", async ({ page }) => {
    await openControls(page);
    await boxControls(page);
    await page.evaluate(() => {
      const frame = document.createElement("iframe");
      frame.setAttribute("data-testid", "fixture-frame");
      frame.srcdoc = "<!doctype html><body><button id=b>in frame</button></body>";
      frame.style.cssText = "position:fixed;top:60px;left:300px;z-index:100;width:120px;height:60px";
      document.body.append(frame);
    });
    await page.frameLocator('[data-testid="fixture-frame"]').locator("#b").focus();
    for (const key of ["Space", "ArrowRight", "ArrowLeft"]) await page.keyboard.press(key);
    await page.waitForTimeout(150);
    const s = await scripted(page);
    expect({ toggles: s.toggles, seeks: s.seeks }).toEqual({ toggles: 0, seeks: [] });
    await expectSpaceActs(page, 0, "iframe left");
  });

  test("SPEC-CORE-203 I7 / §2: with the controller null the keys do nothing and are not consumed, and play / pause does nothing; once reported again Space acts", async ({
    page,
  }) => {
    await openControls(page);
    const r = await boxControls(page);
    await page.evaluate(() => window.__miniDrop!());
    await blurAll(page);
    await expectKeysIdle(page, "null controller");
    await page.mouse.move(centre(r.box).x, centre(r.box).y);
    const pp = (await readControls(page))?.playPause;
    if (pp) await page.mouse.click(centre(pp.rect).x, centre(pp.rect).y);
    await page.waitForTimeout(150);
    expect((await scripted(page)).toggles, "play / pause did nothing").toBe(0);
    await page.evaluate(() => window.__miniReport!());
    await expectSpaceActs(page, 0, "reported again");
  });

  test("SPEC-CORE-203 §2: when the controller throws a key is consumed and changes nothing", async ({ page }) => {
    await openControls(page);
    await boxControls(page);
    await blurAll(page);
    await setScripted(page, { throwing: true });
    for (const key of ["Space", "ArrowRight"]) {
      await page.keyboard.press(key);
      await page.waitForTimeout(80);
      expect((await lastKey(page))?.prevented, `${key} consumed`).toBe(true);
    }
    await setScripted(page, { throwing: false });
    const s = await scripted(page);
    expect({ toggles: s.toggles, seeks: s.seeks, scrollY: s.scrollY }).toEqual({ toggles: 0, seeks: [], scrollY: 0 });
  });
});

test.describe("SPEC-CORE-203 I9: the shortcut sheet", () => {
  async function miniSection(page: Page, title: string, section: string, returnRow: string): Promise<string | null> {
    await blurAll(page);
    await page.keyboard.press("?");
    const sheet = page.getByRole("dialog", { name: title }).first();
    await expect(sheet).toBeVisible();
    const text = await sheet.evaluate(
      (root, { section, returnRow }) => {
        const exact = (t: string) =>
          [...root.querySelectorAll<HTMLElement>("*")].find(
            (el) => el.textContent?.trim() === t && [...el.children].every((c) => c.textContent?.trim() !== t),
          ) ?? null;
        const heading = exact(section);
        const row = exact(returnRow);
        if (!heading || !row) return null;
        let common: HTMLElement | null = heading;
        while (common && !common.contains(row)) common = common.parentElement;
        return common ? common.innerText.replace(/\s+/g, " ").trim() : null;
      },
      { section, returnRow },
    );
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    return text;
  }

  for (const locale of ["en", "ja"] as const) {
    test(`SPEC-CORE-203 I9 (${locale}): while boxed the Mini player section lists Space and ← / → on the listing, and Space without ← / → on a page that shows one file`, async ({
      page,
    }) => {
      const [title, section, row] =
        locale === "en"
          ? ["Keyboard Shortcuts", MINI_SECTION_EN, RETURN_ROW_EN]
          : [SHEET_TITLE_JA, MINI_SECTION_JA!, RETURN_ROW_JA!];
      await boxNative(page, { locale });
      const listing = await miniSection(page, title, section, row);
      expect(listing, "the section").not.toBeNull();
      const previousFile = locale === "en" ? "Previous file" : "前のファイル";
      expect(listing, "Space on the listing").toContain("Space");
      expect(listing, "← on the listing").toContain("←");
      expect(listing, "→ on the listing").toContain("→");

      await toFile(page, ARCHIVE);
      await waitForControls(page, "on the archive's page");
      const onFile = await miniSection(page, title, section, row);
      expect(onFile, "the reading holds the Mini player section alone").not.toContain(previousFile);
      expect(onFile, "Space on a page that shows one file").toContain("Space");
      expect(onFile, "no ← there").not.toContain("←");
      expect(onFile, "no → there").not.toContain("→");
    });
  }
});

test.describe("SPEC-CORE-203 I5 / step 8: the upload drawer", () => {
  for (const [width, size] of [
    [1280, [320, 216]],
    [390, [192, 144]],
  ] as const) {
    test(`SPEC-CORE-203 I5 (fine, ${width}px): the upload drawer overlaps no part of the ${size[0]}x${size[1]} box, title strip included`, async ({
      page,
    }) => {
      await page.route(
        (url) => /upload/i.test(url.pathname),
        async (route) => {
          if (route.request().method() === "GET") return route.fallback();
        },
      );
      await boxNative(page, { width, height: 844 });
      await expectBoxSize(page, size[0], size[1], "fine");
      await page.evaluate(() => window.__startUpload!());
      await expect(page.getByText("upload.bin").first()).toBeVisible();
      const overlap = () =>
        page.evaluate((restore) => {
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
          const target = [...document.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === restore);
          if (!fixed || !target) return { found: false, overlaps: true };
          const a = fixed.getBoundingClientRect();
          const b = target.getBoundingClientRect();
          return { found: true, overlaps: a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom };
        }, RESTORE_NAME);
      await expect.poll(overlap).toEqual({ found: true, overlaps: false });
    });
  }
});

test.describe("SPEC-CORE-203 I10: the pointer mode and the width while boxed", () => {
  test("SPEC-CORE-203 I10 / step 2: switching fine → coarse → fine while boxed keeps the element, its time and play state, and redraws the box in each layout", async ({
    page,
    context,
  }) => {
    await boxNative(page);
    await moveAway(page);
    await expectBoxSize(page, 320, 216, "fine");
    const before = await video(page);

    await emulatePointer(page, context, "coarse");
    const coarse = await expectBoxSize(page, 320, 180, "coarse");
    expect(coarse.strip, "no title strip on a coarse pointer").toBeNull();
    expect([coarse.playPause?.opacity, coarse.close?.opacity], "buttons drawn on a coarse pointer").toEqual([1, 1]);
    expect(coarse.slider, "no seek bar on a coarse pointer").toBeNull();

    await emulatePointer(page, context, "fine");
    await expectBoxSize(page, 320, 216, "fine again");
    const after = await video(page);
    expect(after).toMatchObject({ count: 1, marked: true, reloads: 0, paused: before.paused });
    expect(after.time, "time kept advancing").toBeGreaterThanOrEqual(before.time - 0.5);
  });

  test("SPEC-CORE-203 I10 / SPEC-CORE-200 I7 as revised: crossing 768px on a fine pointer redraws the same element in a 192x144 box and back to 320x216", async ({
    page,
  }) => {
    await boxNative(page);
    await expectBoxSize(page, 320, 216, "1280");
    await page.setViewportSize({ width: 767, height: 800 });
    await expectBoxSize(page, 192, 144, "767");
    await page.setViewportSize({ width: 768, height: 800 });
    await expectBoxSize(page, 320, 216, "768");
    expect(await video(page)).toMatchObject({ count: 1, marked: true, reloads: 0, paused: false });
  });

  test("SPEC-CORE-203 I4 / step 2: a pointer query with no answer draws the touch layout: buttons drawn with the pointer away, no title strip, no seek bar", async ({
    page,
  }) => {
    await emulateNoPointerAnswer(page);
    await boxNative(page);
    await moveAway(page);
    const r = await expectBoxSize(page, 320, 180, "no answer");
    expectCornerButtons(r, "no answer");
    expect([r.playPause!.opacity, r.close!.opacity]).toEqual([1, 1]);
    expect(r.strip).toBeNull();
    expect(r.slider).toBeNull();
  });

});
