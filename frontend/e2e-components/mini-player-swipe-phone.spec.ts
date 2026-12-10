/**
 * SPEC-CORE-200 steps 9 and 10: a swipe down on the attached player
 * minimizes it into the box and opens the page the viewer came from, on a
 * coarse pointer, on the real `AppShell` behind the stub router.
 */

import { test, expect, type Page } from "@playwright/test";

import { serveFixture } from "./fixtureOrigin";
import {
  AUDIO,
  OTHER_VIDEO,
  PENDING,
  VIDEO,
  expectBoxWithMarkedVideo,
  expectNoBoxNoPlayer,
  markVideo,
  navigate,
  pauseAt,
  playVideo,
  readBox,
  toFile,
  toListing,
} from "./mini-player-box.measure";
import {
  CLOSE_LABEL,
  expectAttached,
  expectBoxSize,
  openPhone,
  playerFrame,
  routerCalls,
  setFollowPushes,
  swipe,
  swipeOnPlayer,
  tapBox,
} from "./mini-player-phone.measure";

test.beforeEach(({ context }) => serveFixture(context));

const listing = (page: Page) => page.getByTestId("fixture-listing");

const lastCall = async (page: Page) => {
  const calls = await routerCalls(page);
  return calls[calls.length - 1];
};

const hrefOf = (href: string) => {
  const url = new URL(href, "http://fixture.invalid");
  return { pathname: url.pathname, query: Object.fromEntries(url.searchParams) };
};

/** Plays the first video on its page and tags it. */
async function playOnPage(page: Page): Promise<void> {
  await playVideo(page);
  await markVideo(page);
}

/**
 * Records on every frame whether the box is painted while a file page
 * (the detail shell) is still in the document.
 */
function recordSwipeFrames(page: Page): Promise<void> {
  return page.addInitScript((close) => {
    const log: { at: number; box: boolean; filePage: boolean }[] = [];
    (window as unknown as { __swipeFrames: typeof log }).__swipeFrames = log;
    const tick = () => {
      const closeButton = [...document.querySelectorAll("button")].find(
        (b) => b.getAttribute("aria-label") === close,
      );
      let box: Element | null = null;
      for (let p = closeButton?.parentElement ?? null; p; p = p.parentElement) {
        if (p.querySelector("video, iframe")) {
          box = p;
          break;
        }
      }
      const r = box?.getBoundingClientRect();
      log.push({
        at: performance.now(),
        box: !!box && !!r && r.width > 0 && r.height > 0 && box.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
        filePage: !!document.querySelector('[data-testid="file-detail-shell"]'),
      });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, CLOSE_LABEL);
}

test.describe("SPEC-CORE-200 I5: where the swipe goes", () => {
  test("SPEC-CORE-200 I5: list -> audio -> video -> video, swiped on the last, pushes the list's URL and boxes the same element still playing", async ({
    page,
  }) => {
    await openPhone(page, { query: "q=keep" });
    await expect(listing(page)).toBeVisible();
    await toFile(page, AUDIO);
    await expect(page.locator("audio")).toHaveCount(1);
    await toFile(page, OTHER_VIDEO);
    await expect(page.locator("video")).toHaveCount(1);
    await toFile(page, VIDEO);
    await expect(page.locator("video")).toHaveCount(1);
    await playOnPage(page);
    const before = await readBox(page);
    const callsBefore = (await routerCalls(page)).length;

    await swipeOnPlayer(page, 120);

    const calls = await routerCalls(page);
    expect(calls.length, "the swipe navigated once").toBe(callsBefore + 1);
    expect(calls[calls.length - 1].kind, "a push, not a replace").toBe("push");
    expect(hrefOf(calls[calls.length - 1].href)).toEqual({ pathname: "/drive/fixture", query: { q: "keep" } });

    await expect(listing(page)).toBeVisible();
    const boxed = await expectBoxWithMarkedVideo(page, "after the swipe");
    expect(boxed.playing).toBe(true);
    expect(Math.abs(boxed.time - before.time)).toBeLessThanOrEqual(0.5);
    await expectBoxSize(page, 192, 108, "after the swipe");
  });

  test("SPEC-CORE-200 I5: with no earlier non-player page in this tab, the swipe pushes the file's folder", async ({ page }) => {
    await openPhone(page);
    await playOnPage(page);
    await swipeOnPlayer(page, 120);
    const call = await lastCall(page);
    expect(call, "the swipe navigated").toBeDefined();
    expect(call.kind).toBe("push");
    const target = hrefOf(call.href);
    expect(target.pathname).toBe("/drive/fixture");
    expect(target.query.file, "the folder, not a file page").toBeUndefined();
    await expectBoxWithMarkedVideo(page, "boxed over the folder");
  });

  test("SPEC-CORE-200 step 9: a page whose file record never resolved is not remembered; the list before it is", async ({
    page,
  }) => {
    await openPhone(page, { query: "q=keep" });
    await expect(listing(page)).toBeVisible();
    await toFile(page, PENDING);
    await page.waitForTimeout(300);
    await toFile(page, VIDEO);
    await expect(page.locator("video")).toHaveCount(1);
    await playOnPage(page);
    await swipeOnPlayer(page, 120);
    const call = await lastCall(page);
    expect(call?.kind).toBe("push");
    expect(hrefOf(call.href)).toEqual({ pathname: "/drive/fixture", query: { q: "keep" } });
  });

  test("SPEC-CORE-200 I5: a paused video is boxed by the swipe and stays paused at its time", async ({ page }) => {
    await openPhone(page);
    await playOnPage(page);
    await pauseAt(page, 1.25);
    await swipeOnPlayer(page, 120);
    const boxed = await expectBoxWithMarkedVideo(page, "paused, swiped");
    expect(boxed.playing).toBe(false);
    expect(Math.abs(boxed.time - 1.25)).toBeLessThanOrEqual(0.05);
  });

  test("SPEC-CORE-200 I5: at 820px wide on a coarse pointer the swipe boxes the video at 320x180", async ({ page }) => {
    await openPhone(page, { width: 820, height: 1180 });
    await playOnPage(page);
    await swipeOnPlayer(page, 120);
    await expectBoxWithMarkedVideo(page, "tablet");
    await expectBoxSize(page, 320, 180, "tablet");
  });

  test("SPEC-CORE-200 I5: no frame draws the box while the swiped file's page is still shown", async ({ page }) => {
    await recordSwipeFrames(page);
    await openPhone(page, { query: "q=keep" });
    await toFile(page, VIDEO);
    await expect(page.locator("video")).toHaveCount(1);
    await playOnPage(page);
    const at = await page.evaluate(() => performance.now());
    await swipeOnPlayer(page, 120);
    await expectBoxWithMarkedVideo(page, "after the swipe");
    await page.waitForTimeout(300);
    const frames = await page.evaluate(() =>
      (window as unknown as { __swipeFrames: { at: number; box: boolean; filePage: boolean }[] }).__swipeFrames.slice(),
    );
    const after = frames.filter((f) => f.at >= at);
    expect(after.some((f) => f.box), "some frame draws the box").toBe(true);
    expect(after.filter((f) => f.box && f.filePage), "frames drawing the box over the file page").toEqual([]);
  });
});

test.describe("SPEC-CORE-200 I5: swipes that do not minimize", () => {
  async function expectUntouched(page: Page, callsBefore: number, label: string): Promise<void> {
    await page.waitForTimeout(400);
    expect((await routerCalls(page)).length, `${label}: no navigation`).toBe(callsBefore);
    await expectAttached(page, label);
  }

  test("SPEC-CORE-200 I5: 79px, mostly sideways, from the scrub bar, and after a long press change nothing; then 80px straight down minimizes", async ({
    page,
  }) => {
    await openPhone(page);
    await playOnPage(page);
    const callsBefore = (await routerCalls(page)).length;

    await swipeOnPlayer(page, 79);
    await expectUntouched(page, callsBefore, "79px");

    await swipeOnPlayer(page, 90, 100);
    await expectUntouched(page, callsBefore, "mostly sideways");

    const scrub = await page.locator("[data-player-layer] [data-player-scrub]").first().boundingBox();
    expect(scrub, "the scrub bar is drawn").not.toBeNull();
    const from = { x: scrub!.x + scrub!.width / 2, y: scrub!.y + scrub!.height / 2 };
    await swipe(page, from, { x: from.x, y: from.y + 120 });
    await expectUntouched(page, callsBefore, "from the scrub bar");

    await swipeOnPlayer(page, 120, 0, 900);
    await expectUntouched(page, callsBefore, "after a long press");
    await page.locator("video").evaluate((el) => {
      (el as HTMLVideoElement).playbackRate = 0.5;
    });

    await swipeOnPlayer(page, 80);
    await expect.poll(async () => (await routerCalls(page)).length, { message: "80px minimizes" }).toBe(callsBefore + 1);
    await expectBoxWithMarkedVideo(page, "80px");
  });

  test("SPEC-CORE-200 I5: on an audio page the swipe changes nothing; on a video page it minimizes", async ({ page }) => {
    await openPhone(page, { query: `file=${AUDIO}` });
    await expect(page.locator("audio")).toHaveCount(1);
    await page.locator("audio").evaluate(async (el) => {
      const a = el as HTMLAudioElement;
      a.muted = true;
      a.loop = true;
      await a.play();
    });
    const callsBefore = (await routerCalls(page)).length;
    const frame = await page.locator("audio").evaluate((el) => {
      let p: Element | null = el;
      while (p && p.getBoundingClientRect().height < 40) p = p.parentElement;
      const r = (p ?? el).getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    });
    const from = { x: frame.x + frame.width * 0.2, y: frame.y + Math.min(20, frame.height / 2) };
    await swipe(page, from, { x: from.x, y: from.y + 120 });
    await page.waitForTimeout(400);
    expect((await routerCalls(page)).length, "audio: no navigation").toBe(callsBefore);
    expect(await page.locator("audio").count()).toBe(1);

    await toFile(page, VIDEO);
    await playOnPage(page);
    await swipeOnPlayer(page, 120);
    await expectBoxWithMarkedVideo(page, "video after audio");
  });

  test("SPEC-CORE-200 I5: with Litloft's controls the swipe minimizes; in the browser-controls mode it changes nothing", async ({
    page,
  }) => {
    await openPhone(page);
    await playOnPage(page);
    await swipeOnPlayer(page, 120);
    await expectBoxWithMarkedVideo(page, "Litloft controls");
    await tapBox(page);
    await expect.poll(() => readBox(page).then((b) => b.close)).toBe(false);

    await page.locator("[data-player-layer]").getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("switch", { name: "Browser controls" }).click();
    await page.keyboard.press("Escape");
    await expect.poll(() => page.locator("video").evaluate((v) => (v as HTMLVideoElement).controls)).toBe(true);
    await markVideo(page);
    const callsBefore = (await routerCalls(page)).length;
    await swipeOnPlayer(page, 120);
    await expectUntouched(page, callsBefore, "browser controls");
  });
});

test.describe("SPEC-CORE-200 step 9: the minimizing mark lasts 1 second", () => {
  test("SPEC-CORE-200 step 9: a paused video whose route commits within 1 s of the swipe is boxed, still paused", async ({ page }) => {
    await openPhone(page);
    await playOnPage(page);
    await pauseAt(page, 1);
    await setFollowPushes(page, false);
    await swipeOnPlayer(page, 120);
    const call = await lastCall(page);
    expect(call?.kind, "the swipe pushed").toBe("push");
    const target = hrefOf(call.href);
    await navigate(page, target.pathname, new URLSearchParams(target.query).toString());
    const boxed = await expectBoxWithMarkedVideo(page, "committed within 1 s");
    expect(boxed.playing).toBe(false);
  });

  test("SPEC-CORE-200 step 9 / §2: a paused video whose route commits more than 1 s after the swipe stops, as any leave", async ({
    page,
  }) => {
    await openPhone(page);
    await playOnPage(page);
    await pauseAt(page, 1);
    await setFollowPushes(page, false);
    await swipeOnPlayer(page, 120);
    const call = await lastCall(page);
    expect(call?.kind, "the swipe pushed").toBe("push");
    await page.waitForTimeout(1300);
    await toListing(page);
    await expect(listing(page)).toBeVisible();
    await expectNoBoxNoPlayer(page, "committed after 1 s");
  });
});

test.describe("SPEC-CORE-200 I6: full screen keeps its own swipes", () => {
  test("SPEC-CORE-200 I6: in pseudo full screen a swipe down only leaves full screen; outside it the same swipe minimizes", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Element.prototype.requestFullscreen = () => Promise.reject(new Error("refused"));
    });
    await openPhone(page);
    await playOnPage(page);
    const callsBefore = (await routerCalls(page)).length;

    await page.locator("[data-player-layer]").getByRole("button", { name: "Full screen", exact: true }).click();
    await expect.poll(() => page.evaluate(() => document.documentElement.dataset.playerFullscreen === "true")).toBe(true);
    await page.waitForTimeout(500);
    const frame = await playerFrame(page);
    const from = { x: frame.x + frame.width * 0.2, y: frame.y + frame.height * 0.3 };
    await swipe(page, from, { x: from.x, y: from.y + 150 });
    await expect.poll(() => page.evaluate(() => document.documentElement.dataset.playerFullscreen === "true")).toBe(false);
    await page.waitForTimeout(500);
    expect((await routerCalls(page)).length, "leaving full screen did not navigate").toBe(callsBefore);
    await expectAttached(page, "after leaving full screen");

    await swipeOnPlayer(page, 120);
    await expectBoxWithMarkedVideo(page, "minimized outside full screen");
  });
});
