/**
 * SPEC-CORE-198: what the boxed player sends, and what detaching, attaching,
 * Restore, Close and opening another file send, read off the page's own
 * fetches and beacons on the real shell and file pages.
 */

import { test, expect, type Page } from "@playwright/test";

import { serveFixture } from "./fixtureOrigin";
import {
  CLOSE_LABEL,
  OTHER_VIDEO,
  RESTORE_LABEL,
  VIDEO,
  expectBoxWithMarkedVideo,
  isProgressRead,
  isWrite,
  markVideo,
  mediaHandlers,
  openMiniBox,
  playVideo,
  pressBoxButton,
  readBox,
  recordMediaSession,
  recordSends,
  sends,
  toFile,
  toListing,
} from "./mini-player-box.measure";

test.beforeEach(({ context }) => serveFixture(context));

async function boxFromListing(page: Page): Promise<number> {
  await openMiniBox(page);
  await playVideo(page);
  await markVideo(page);
  const at = await toListing(page);
  await expect(page.getByTestId("fixture-listing")).toBeVisible();
  await expectBoxWithMarkedVideo(page, "after leaving for the listing");
  return at;
}

const now = (page: Page) => page.evaluate(() => performance.now());

test("SPEC-CORE-198 I10: detaching, attaching and Restore read no progress and reload no stream", async ({ page }) => {
  await recordSends(page);
  await boxFromListing(page);
  await toFile(page, VIDEO);
  await expect.poll(() => readBox(page).then((b) => b.close)).toBe(false);
  await toListing(page);
  await expectBoxWithMarkedVideo(page, "boxed again");
  await pressBoxButton(page, RESTORE_LABEL);
  await expect.poll(() => readBox(page).then((b) => b.close)).toBe(false);

  const log = await sends(page);
  expect(log.filter((s) => isProgressRead(s, VIDEO)).length, "one GET /progress for the whole session").toBe(1);
  expect(await readBox(page)).toMatchObject({ videos: 1, marked: true, reloads: 0 });
});

test("SPEC-CORE-198 I1: opening another video from the box sends the first's teardown before the second's GET /progress, and nothing for the first after it", async ({
  page,
}) => {
  test.setTimeout(30_000);
  await recordSends(page);
  await boxFromListing(page);
  await page.waitForTimeout(2500);
  const opened = await toFile(page, OTHER_VIDEO);
  await expect.poll(() => sends(page).then((l) => l.some((s) => isProgressRead(s, OTHER_VIDEO)))).toBe(true);
  await expect(page.locator("video")).toHaveCount(1);
  await playVideo(page);
  await page.waitForTimeout(2500);

  const log = await sends(page);
  const otherRead = log.findIndex((s) => isProgressRead(s, OTHER_VIDEO));
  const firstWrites = log.map((s, i) => ({ ...s, i })).filter((s) => isWrite(s, VIDEO));
  const teardown = firstWrites.filter((s) => s.at >= opened);
  expect(teardown.length, "the first video's teardown sent").toBeGreaterThan(0);
  for (const s of firstWrites) expect(s.i, `${s.method} ${s.url}`).toBeLessThan(otherRead);
  expect((await readBox(page)).close, "no box").toBe(false);
});

test("SPEC-CORE-198 I8: Close removes the player, nothing is sent for the file after its teardown, and the media session's metadata is null", async ({
  page,
}) => {
  test.setTimeout(45_000);
  await recordSends(page);
  await boxFromListing(page);
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => navigator.mediaSession.metadata !== null), "metadata before Close").toBe(true);
  await pressBoxButton(page, CLOSE_LABEL);
  await expect.poll(() => readBox(page).then((b) => ({ close: b.close, videos: b.videos }))).toEqual({
    close: false,
    videos: 0,
  });
  const closed = (await now(page)) + 500;
  await page.waitForTimeout(16_000);
  const late = (await sends(page)).filter((s) => s.at > closed && isWrite(s, VIDEO));
  expect(late, "sends for the file after Close's teardown").toEqual([]);
  expect(await page.evaluate(() => navigator.mediaSession.metadata)).toBeNull();
});

test("SPEC-CORE-198 I8: after another video is opened from the box, the media session's metadata and play, pause and seek handlers are the new file's", async ({
  page,
}) => {
  await recordMediaSession(page);
  await boxFromListing(page);
  await toFile(page, OTHER_VIDEO);
  await expect(page.locator("video")).toHaveCount(1);
  expect((await readBox(page)).close).toBe(false);
  await playVideo(page);
  await expect
    .poll(() => page.evaluate(() => navigator.mediaSession.metadata?.title ?? null))
    .toBe("Second clip");
  const handlers = await mediaHandlers(page);
  expect({ play: handlers.play, pause: handlers.pause, seekto: handlers.seekto }).toEqual({
    play: true,
    pause: true,
    seekto: true,
  });
});
