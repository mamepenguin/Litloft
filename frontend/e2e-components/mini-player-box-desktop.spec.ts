/**
 * SPEC-CORE-198 at desktop widths: a playing video keeps playing in a box at
 * the bottom right after its page is left, on the real `AppShell`, file pages
 * and listing behind the stub router. Element identity across navigations,
 * the box's geometry, and the frames between two pages are only measurable
 * in a browser.
 */

import { test, expect, type Page } from "@playwright/test";

import { FIXTURE_URL, serveFixture } from "./fixtureOrigin";
import {
  ANNOUNCED,
  AUDIO,
  CLOSE_LABEL,
  LATE_VIDEO,
  MISSING,
  OTHER_VIDEO,
  PENDING,
  RESTORE_LABEL,
  VIDEO,
  blur,
  boxFrames,
  currentQuery,
  expectBoxWithMarkedVideo,
  expectNoBoxNoPlayer,
  markVideo,
  navigate,
  openMiniBox,
  pauseAt,
  playVideo,
  pressBoxButton,
  isWrite,
  readBox,
  recordBoxFrames,
  recordSends,
  sends,
  toFile,
  toListing,
} from "./mini-player-box.measure";

test.beforeEach(({ context }) => serveFixture(context));

const listing = (page: Page) => page.getByTestId("fixture-listing");

/** Plays the first video on its page, tags it, and leaves for the listing. */
async function boxFromListing(page: Page, options: Parameters<typeof openMiniBox>[1] = {}): Promise<void> {
  await openMiniBox(page, options);
  await playVideo(page);
  await markVideo(page);
  await toListing(page);
  await expect(listing(page)).toBeVisible();
  await expectBoxWithMarkedVideo(page, "after leaving for the listing");
}

async function expectAtBottomRight(page: Page, label: string, bottomGap = 16): Promise<void> {
  const box = await readBox(page);
  expect(box.rect, `${label}: the box has a box`).not.toBeNull();
  const r = box.rect!;
  expect(Math.abs(r.width - 320), `${label}: width ${r.width}`).toBeLessThanOrEqual(1);
  expect(Math.abs(r.height - 216), `${label}: height ${r.height}`).toBeLessThanOrEqual(1);
  expect(Math.abs(box.viewport.width - r.right - 16), `${label}: right gap`).toBeLessThanOrEqual(1);
  expect(Math.abs(box.viewport.height - r.bottom - bottomGap), `${label}: bottom gap`).toBeLessThanOrEqual(1);
}

test.describe("SPEC-CORE-198 I2: the box after a client-side navigation", () => {
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 1440, height: 900 },
  ]) {
    const size = `${viewport.width}x${viewport.height}`;

    test(`SPEC-CORE-198 I2 (${size}): leaving a playing video for the listing keeps the same <video> advancing, unreloaded, in a 320x216 box 16px from the right and bottom`, async ({
      page,
    }) => {
      await boxFromListing(page, viewport);
      const first = await readBox(page);
      await page.waitForTimeout(400);
      const later = await expectBoxWithMarkedVideo(page, "400 ms later");
      expect(later.playing, "still playing").toBe(true);
      expect(later.time, "currentTime moved").not.toBe(first.time);
      await expectAtBottomRight(page, size);
    });
  }

  test("SPEC-CORE-198 I2: leaving for a page outside the drive shows the same box", async ({ page }) => {
    await openMiniBox(page);
    await playVideo(page);
    await markVideo(page);
    await navigate(page, "/admin");
    await expect(page.getByTestId("fixture-other-page")).toBeVisible();
    await expectBoxWithMarkedVideo(page, "on /admin");
    await expectAtBottomRight(page, "on /admin");
  });

  test("SPEC-CORE-198 step 4: the box is announced through a polite live region", async ({ page }) => {
    await boxFromListing(page);
    await expect
      .poll(() =>
        page.evaluate(
          (text) =>
            [...document.querySelectorAll('[aria-live="polite"], [role="status"]')].some((el) =>
              el.textContent?.includes(text),
            ),
          ANNOUNCED,
        ),
      )
      .toBe(true);
  });

  test("SPEC-CORE-198 I2: with the selection bar shown the box's bottom edge is 16px above the bar's top, and it returns when the bar goes", async ({
    page,
  }) => {
    await boxFromListing(page);
    await toListing(page, "select=1");
    const more = page.getByRole("button", { name: "Deselect", exact: true });
    await expect(more).toBeVisible();
    await expectBoxWithMarkedVideo(page, "with the selection bar");
    await expect
      .poll(async () => {
        const barTop = await more.evaluate((el) => {
          let top = NaN;
          for (let p: Element | null = el; p; p = p.parentElement) {
            const r = p.getBoundingClientRect();
            if (r.height > 0) top = r.top;
            if (getComputedStyle(p).position === "fixed") return top;
          }
          return NaN;
        });
        const box = await readBox(page);
        return Math.round(barTop - (box.rect?.bottom ?? NaN));
      })
      .toBe(16);
    const box = await readBox(page);
    expect(Math.abs(box.viewport.width - box.rect!.right - 16)).toBeLessThanOrEqual(1);

    await toListing(page);
    await expect(more).toHaveCount(0);
    await expect.poll(async () => {
      const b = await readBox(page);
      return Math.round(b.viewport.height - (b.rect?.bottom ?? NaN));
    }).toBe(16);
  });

  test("SPEC-CORE-198 I2: leaving from system full screen ends with the box drawn and no full-screen element", async ({
    page,
  }) => {
    await openMiniBox(page);
    await playVideo(page);
    await markVideo(page);
    await page.locator("[data-player-layer]").getByRole("button", { name: "Full screen", exact: true }).click();
    await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true);
    await toListing(page);
    await expect(listing(page)).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.fullscreenElement === null)).toBe(true);
    await expectBoxWithMarkedVideo(page, "after leaving from full screen");
    await expectAtBottomRight(page, "after leaving from full screen");
  });

  test("SPEC-CORE-198 I2 as revised: a double click on the box enters no full screen and restores its page", async ({
    page,
  }) => {
    await boxFromListing(page);
    const box = (await readBox(page)).rect!;
    await page.mouse.dblclick(box.left + box.width / 2, box.top + box.height * 0.6);
    await expect.poll(() => readBox(page).then((b) => b.close), { message: "the press restored" }).toBe(false);
    expect(await page.evaluate(() => document.fullscreenElement)).toBeNull();
    expect((await readBox(page)).videos, "the same element on its page").toBe(1);
  });

  test("SPEC-CORE-198 I2: in the browser-controls mode the box is 320x216 too", async ({ page }) => {
    await openMiniBox(page);
    await page.locator("[data-player-layer]").getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("switch", { name: "Browser controls" }).click();
    await page.keyboard.press("Escape");
    await playVideo(page);
    await markVideo(page);
    await toListing(page);
    await expect(listing(page)).toBeVisible();
    await expectBoxWithMarkedVideo(page, "browser controls");
    await expectAtBottomRight(page, "browser controls");
  });
});

const captionModes = (page: Page) =>
  page
    .locator("video")
    .evaluate((video) =>
      Array.from((video as HTMLVideoElement).textTracks).map((track) => track.mode),
    );

test.describe("SPEC-CORE-203 I1: captions in the box", () => {
  test("the caption track the viewer turned on keeps its mode while boxed and after Restore", async ({ page }) => {
    await openMiniBox(page, { storage: { "video-share-captions": "true" } });
    await playVideo(page);
    await expect
      .poll(() =>
        page
          .locator("video")
          .evaluate((video) => (video as HTMLVideoElement).textTracks[0]?.mode),
      )
      .toBe("showing");
    const before = await captionModes(page);
    await markVideo(page);
    await toListing(page);
    await expect(listing(page)).toBeVisible();
    await expectBoxWithMarkedVideo(page, "boxed with captions");
    await page.waitForTimeout(300);
    expect(await captionModes(page), "the box kept the track").toEqual(before);

    await toFile(page, VIDEO);
    await expect.poll(() => readBox(page).then((b) => b.close)).toBe(false);
    expect(await captionModes(page), "Restore kept the track").toEqual(before);
  });
});

test.describe("SPEC-CORE-198 I3: when no box is drawn", () => {
  test("SPEC-CORE-198 I3: leaving a paused video leaves no box and no <video>; leaving it while playing boxes it", async ({
    page,
  }) => {
    await openMiniBox(page);
    await playVideo(page);
    await pauseAt(page, 1);
    await toListing(page);
    await expect(listing(page)).toBeVisible();
    await expect.poll(() => readBox(page).then((b) => ({ close: b.close, videos: b.videos }))).toEqual({
      close: false,
      videos: 0,
    });

    await toFile(page, VIDEO);
    await playVideo(page);
    await markVideo(page);
    await toListing(page);
    await expectBoxWithMarkedVideo(page, "left while playing");
  });

  test("SPEC-CORE-198 I3 as revised by SPEC-CORE-200 / SPEC-CORE-203: at 767px wide a playing video is boxed at 192x144; at 768px at 320x216", async ({
    page,
  }) => {
    await openMiniBox(page, { width: 767, height: 800 });
    await playVideo(page);
    await markVideo(page);
    await toListing(page);
    await expect(listing(page)).toBeVisible();
    const narrow = await expectBoxWithMarkedVideo(page, "at 767px");
    expect([Math.round(narrow.rect!.width), Math.round(narrow.rect!.height)]).toEqual([192, 144]);
    await toFile(page, VIDEO);
    await expect.poll(() => readBox(page).then((b) => b.close)).toBe(false);

    await page.setViewportSize({ width: 768, height: 800 });
    await toFile(page, VIDEO);
    await playVideo(page);
    await markVideo(page);
    await toListing(page);
    const wide = await expectBoxWithMarkedVideo(page, "at 768px");
    expect([Math.round(wide.rect!.width), Math.round(wide.rect!.height)]).toEqual([320, 216]);
  });

  test("SPEC-CORE-198 I3: leaving a playing audio page leaves no box and no media element; a playing video boxes", async ({
    page,
  }) => {
    await openMiniBox(page, { query: `file=${AUDIO}` });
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
      .poll(() =>
        page.evaluate(
          (close) => ({
            media: document.querySelectorAll("audio, video, iframe").length,
            close: [...document.querySelectorAll("button")].some((b) => b.getAttribute("aria-label") === close),
          }),
          CLOSE_LABEL,
        ),
      )
      .toEqual({ media: 0, close: false });

    await toFile(page, VIDEO);
    await playVideo(page);
    await markVideo(page);
    await toListing(page);
    await expectBoxWithMarkedVideo(page, "video after audio");
  });
});

test.describe("SPEC-CORE-198 I4: another player page closes the session", () => {
  test("SPEC-CORE-198 I4: opening another video from the box leaves no box and no <video> of the first before the second's is created", async ({
    page,
  }) => {
    await recordBoxFrames(page);
    await boxFromListing(page);
    const at = await toFile(page, OTHER_VIDEO);
    await expect(page.locator("video")).toHaveCount(1);
    await expectNoBoxNoPlayer(page, "the second video's page");
    const after = (await boxFrames(page)).filter((f) => f.at >= at);
    expect(after.filter((f) => f.videos > 1), "frames with two <video>s").toEqual([]);
  });

  test("SPEC-CORE-198 I4: opening an audio page from the box leaves no box and no <video>", async ({ page }) => {
    await boxFromListing(page);
    await toFile(page, AUDIO);
    await expect(page.locator("audio")).toHaveCount(1);
    await expect.poll(() => readBox(page).then((b) => ({ close: b.close, videos: b.videos }))).toEqual({
      close: false,
      videos: 0,
    });
  });

  test("SPEC-CORE-198 I4: from Pending, another video whose record arrives within 1 s draws the box at no frame", async ({
    page,
  }) => {
    await recordBoxFrames(page);
    await boxFromListing(page);
    await toFile(page, VIDEO);
    await expect.poll(() => readBox(page).then((b) => b.close)).toBe(false);
    await expect(page.locator("video")).toHaveCount(1);

    const at = await toFile(page, LATE_VIDEO);
    await page.waitForTimeout(300);
    await page.evaluate(() => window.__releaseLate!());
    await expect.poll(() => readBox(page).then((b) => ({ marked: b.marked, videos: b.videos }))).toEqual({
      marked: false,
      videos: 1,
    });
    await page.waitForTimeout(1200);
    const after = (await boxFrames(page)).filter((f) => f.at >= at);
    expect(after.filter((f) => f.box), "frames drawing the box").toEqual([]);
  });

  test("SPEC-CORE-198 step 3: another video whose record arrives after 1 s closes the box shown in the meantime", async ({
    page,
  }) => {
    await openMiniBox(page);
    await playVideo(page);
    await markVideo(page);
    await toFile(page, LATE_VIDEO);
    await expectBoxWithMarkedVideo(page, "the record is still being read after 1 s");
    await page.evaluate(() => window.__releaseLate!());
    await expectNoBoxNoPlayer(page, "after the record arrived");
    await expect(page.locator("video")).toHaveCount(1);
  });
});

test.describe("SPEC-CORE-198 I9: Pending draws the player nowhere", () => {
  test("SPEC-CORE-198 I9: while the destination's record is read the player paints nowhere, and the box is drawn within 1 s of leaving", async ({
    page,
  }) => {
    await recordBoxFrames(page);
    await openMiniBox(page);
    await playVideo(page);
    await markVideo(page);
    const at = await toFile(page, PENDING);
    await expectBoxWithMarkedVideo(page, "pending destination");
    const after = (await boxFrames(page)).filter((f) => f.at >= at);
    const firstBox = after.find((f) => f.box);
    expect(firstBox, "a frame draws the box").toBeDefined();
    expect(firstBox!.at - at, "the box is drawn within 1 s").toBeLessThanOrEqual(1000 + 50);
    const before = after.filter((f) => f.at < firstBox!.at);
    expect(before.filter((f) => f.loose), "frames painting the player outside the box").toEqual([]);
  });

  test("SPEC-CORE-198 I9: a destination that fails to load shows the box over its failure view, never the player over the page", async ({
    page,
  }) => {
    await recordBoxFrames(page);
    await openMiniBox(page);
    await playVideo(page);
    await markVideo(page);
    const at = await toFile(page, MISSING);
    await expect(page.locator("main").getByText("File not found")).toBeVisible();
    await expectBoxWithMarkedVideo(page, "over the failure view");
    await expectAtBottomRight(page, "over the failure view");
    const after = (await boxFrames(page)).filter((f) => f.at >= at);
    expect(after.filter((f) => f.loose), "frames painting the player outside the box").toEqual([]);
  });
});

test.describe("SPEC-CORE-198 step 9: a trash from this tab", () => {
  async function trashSelection(page: Page): Promise<void> {
    await page.getByRole("button", { name: "Move to Trash", exact: true }).click();
    await expect(page.getByRole("button", { name: "Cancel" })).toBeVisible();
    // The dialog focuses its confirm button, named like the bar's action.
    await page.keyboard.press("Enter");
    await page.waitForTimeout(1000);
    const cancel = page.getByRole("button", { name: "Cancel" });
    if (await cancel.count()) await cancel.click();
    await expect(cancel).toHaveCount(0);
  }

  test("SPEC-CORE-198 I4: a batch trash that refuses or fails leaves the box; one that trashes the file closes it", async ({
    page,
  }) => {
    await boxFromListing(page);
    await toListing(page, "select=1");
    await expect(page.getByRole("button", { name: "Move to Trash", exact: true })).toBeVisible();

    await page.evaluate(() => (window.__trashAnswer = "refused"));
    await trashSelection(page);
    await page.waitForTimeout(300);
    await expectBoxWithMarkedVideo(page, "trash refused");

    await page.evaluate(() => (window.__trashAnswer = "fail"));
    await trashSelection(page);
    await page.waitForTimeout(300);
    await expectBoxWithMarkedVideo(page, "trash failed");

    await page.evaluate(() => (window.__trashAnswer = "ok"));
    await trashSelection(page);
    await expectNoBoxNoPlayer(page, "trashed");
  });

  test("SPEC-CORE-198 I4: trashing the playing file from its own page draws the box at no frame", async ({ page }) => {
    await recordBoxFrames(page);
    await boxFromListing(page);
    await toFile(page, VIDEO);
    await expect.poll(() => readBox(page).then((b) => b.close)).toBe(false);
    await expect(page.locator("video")).toHaveCount(1);
    expect((await readBox(page)).playing).toBe(true);

    const at = await page.evaluate(() => performance.now());
    await page.getByRole("button", { name: "File actions" }).click();
    await page.getByRole("menuitem", { name: "Move to Trash" }).click();
    await expect(page.getByRole("heading", { name: "Move to Trash" })).toBeVisible();
    await page.keyboard.press("Enter");
    await expect.poll(() => readBox(page).then((b) => b.marked)).toBe(false);
    await page.waitForTimeout(1200);
    const after = (await boxFrames(page)).filter((f) => f.at >= at);
    expect(after.filter((f) => f.box), "frames drawing the box").toEqual([]);
  });
});

test.describe("SPEC-CORE-198 I5: the end and pausing in the box", () => {
  test("SPEC-CORE-198 I5: pausing in the box leaves it shown; the file ending there records its final position, deletes nothing, and keeps the box, the element and the URL", async ({
    page,
  }) => {
    await recordSends(page);
    await boxFromListing(page);
    await pauseAt(page, 1);
    await page.waitForTimeout(300);
    const paused = await expectBoxWithMarkedVideo(page, "paused in the box");
    expect(paused.playing).toBe(false);

    const url = await currentQuery(page);
    await page.locator("video").evaluate(async (el) => {
      const v = el as HTMLVideoElement;
      v.loop = false;
      v.playbackRate = 1;
      v.currentTime = Math.max(0, v.duration - 0.3);
      await v.play();
    });
    await expect.poll(() => readBox(page).then((b) => b.ended), { timeout: 5000 }).toBe(true);
    await page.waitForTimeout(500);
    const ended = await expectBoxWithMarkedVideo(page, "ended in the box");
    expect(await currentQuery(page), "the URL did not change").toEqual(url);

    const log = await sends(page);
    expect(
      log.filter((s) => s.method === "DELETE" && s.url.split("?")[0].endsWith(`/api/files/${VIDEO}/progress`)),
      "nothing deletes the watch record",
    ).toEqual([]);
    const finals = log
      .filter((s) => isWrite(s, VIDEO) && s.url.split("?")[0].endsWith("/progress") && s.body)
      .map((s) => JSON.parse(s.body!) as { position?: number; duration?: number });
    const last = finals[finals.length - 1];
    expect(last, "a progress write after the end").toBeDefined();
    expect(Math.abs((last.position ?? NaN) - ended.time), "position = currentTime").toBeLessThanOrEqual(0.05);
    expect(Math.abs((last.duration ?? NaN) - (last.position ?? NaN)), "duration = duration").toBeLessThanOrEqual(0.05);
  });
});

test.describe("SPEC-CORE-198 I7: Restore and reopening the boxed file", () => {
  test("SPEC-CORE-198 I7: Restore goes to the last URL that showed the file, without t and find, and keeps the element, its time and its play state", async ({
    page,
  }) => {
    await openMiniBox(page, { query: `file=${VIDEO}&t=1&find=clip` });
    await playVideo(page);
    await markVideo(page);
    await toListing(page);
    await expect(listing(page)).toBeVisible();
    await expectBoxWithMarkedVideo(page, "boxed");
    await page.waitForTimeout(300);

    const before = await readBox(page);
    await pressBoxButton(page, RESTORE_LABEL);
    const pushes = await page.evaluate(() => (window.__fixturePushes ?? []).slice());
    expect(pushes.length, "Restore navigated").toBeGreaterThan(0);
    const restored = new URL(pushes[pushes.length - 1], "http://fixture.invalid");
    expect(restored.pathname).toBe("/drive/fixture");
    expect(Object.fromEntries(restored.searchParams)).toEqual({ file: VIDEO });

    await expect.poll(() => readBox(page).then((b) => b.close)).toBe(false);
    const after = await readBox(page);
    expect(after).toMatchObject({ videos: 1, marked: true, reloads: 0, playing: true });
    expect(Math.abs(after.time - before.time), "currentTime kept within 0.5 s").toBeLessThanOrEqual(0.5);
    expect(await currentQuery(page)).toEqual({ path: "/drive/fixture", query: `file=${VIDEO}` });
  });

  test("SPEC-CORE-198 I8: after Restore, a same-file link with a new t seeks the attached player to it", async ({ page }) => {
    await boxFromListing(page);
    await pauseAt(page, 0.5);
    await pressBoxButton(page, RESTORE_LABEL);
    await expect.poll(() => readBox(page).then((b) => b.close)).toBe(false);
    await toFile(page, VIDEO, "t=2");
    await expect.poll(() => readBox(page).then((b) => Math.abs(b.time - 2) < 0.15)).toBe(true);
    expect(await readBox(page)).toMatchObject({ videos: 1, marked: true, reloads: 0 });
  });

  test("SPEC-CORE-198 I7: a link with t opening the boxed file's page seeks to t, also when t equals the earlier link's, and keeps the play state", async ({
    page,
  }) => {
    await openMiniBox(page, { query: `file=${VIDEO}&t=2` });
    await playVideo(page);
    await markVideo(page);
    await toListing(page);
    await expectBoxWithMarkedVideo(page, "boxed");
    await pauseAt(page, 0.5);

    await toFile(page, VIDEO, "t=2");
    await expect.poll(() => readBox(page).then((b) => b.close)).toBe(false);
    await expect.poll(() => readBox(page).then((b) => Math.abs(b.time - 2) < 0.15)).toBe(true);
    expect(await readBox(page)).toMatchObject({ videos: 1, marked: true, reloads: 0, playing: false });

    await playVideo(page);
    await toListing(page);
    await expectBoxWithMarkedVideo(page, "boxed again");
    await pauseAt(page, 0.5);
    await toFile(page, VIDEO, "t=2");
    await expect.poll(() => readBox(page).then((b) => b.close)).toBe(false);
    await expect.poll(() => readBox(page).then((b) => Math.abs(b.time - 2) < 0.15)).toBe(true);
    expect(await readBox(page)).toMatchObject({ videos: 1, marked: true, reloads: 0, playing: false });
  });

  test("SPEC-CORE-198 I10: after an attach a chapter press on the page seeks the session's <video>", async ({ page }) => {
    await openMiniBox(page, { storage: { "inspector-open:fixture": "true" } });
    await playVideo(page);
    await markVideo(page);
    await toListing(page);
    await expectBoxWithMarkedVideo(page, "boxed");
    await toFile(page, VIDEO);
    await expect.poll(() => readBox(page).then((b) => b.close)).toBe(false);
    await pauseAt(page, 2);
    await page.locator('[aria-controls="inspector-panel-chapters"]').click();
    const chapter = page.getByRole("button", { name: /Opening/ }).filter({ visible: true }).first();
    await chapter.click();
    await expect.poll(() => readBox(page).then((b) => b.time)).toBeLessThan(0.5);
    expect(await readBox(page)).toMatchObject({ videos: 1, marked: true, reloads: 0 });
  });

  for (const state of ["playing", "paused"] as const) {
    test(`SPEC-CORE-198 step 8: opening the boxed file's page by a link without t keeps its time and its play state (${state})`, async ({
      page,
    }) => {
      await boxFromListing(page);
      if (state === "paused") await pauseAt(page, 1.25);
      const before = await readBox(page);
      await toFile(page, VIDEO);
      await expect.poll(() => readBox(page).then((b) => b.close)).toBe(false);
      const after = await readBox(page);
      expect(after).toMatchObject({ videos: 1, marked: true, reloads: 0, playing: state === "playing" });
      expect(Math.abs(after.time - before.time)).toBeLessThanOrEqual(0.5);
    });
  }

  test("SPEC-CORE-198 I8: Close removes the box and the player", async ({ page }) => {
    await boxFromListing(page);
    await pressBoxButton(page, CLOSE_LABEL);
    await expect.poll(() => readBox(page).then((b) => ({ close: b.close, videos: b.videos }))).toEqual({
      close: false,
      videos: 0,
    });
    await expect(listing(page)).toBeVisible();
  });
});

test.describe("SPEC-CORE-198 on a queue page", () => {
  async function openQueue(page: Page): Promise<void> {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${FIXTURE_URL}?run=mini-queue-${Math.random()}#queue-page-video`);
    await expect(page.locator("body[data-ready='1']")).toHaveCount(1);
    await expect(page.locator("video")).toHaveCount(1);
    await playVideo(page);
    await markVideo(page);
    await navigate(page, "/drive/fixture", "");
    await expect(page.getByRole("button", { name: "Play", exact: true })).toBeVisible();
    await expectBoxWithMarkedVideo(page, "the collection's items");
  }

  test("SPEC-CORE-198 I9: a file ending in the box selects no next item and changes no URL", async ({ page }) => {
    await openQueue(page);
    const url = await currentQuery(page);
    await page.locator("video").evaluate(async (el) => {
      const v = el as HTMLVideoElement;
      v.loop = false;
      v.playbackRate = 1;
      v.currentTime = Math.max(0, v.duration - 0.3);
      await v.play();
    });
    await expect.poll(() => readBox(page).then((b) => b.ended), { timeout: 5000 }).toBe(true);
    await page.waitForTimeout(800);
    expect(await currentQuery(page)).toEqual(url);
    await expectBoxWithMarkedVideo(page, "ended in the box");
  });

  test("SPEC-CORE-198 I7: a queue action selecting the boxed native video attaches it and plays it", async ({ page }) => {
    await openQueue(page);
    await pauseAt(page, 1);
    await blur(page);
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect.poll(() => readBox(page).then((b) => b.close)).toBe(false);
    await expect.poll(() => readBox(page).then((b) => b.playing)).toBe(true);
    expect(await readBox(page)).toMatchObject({ videos: 1, marked: true, reloads: 0 });
  });
});
