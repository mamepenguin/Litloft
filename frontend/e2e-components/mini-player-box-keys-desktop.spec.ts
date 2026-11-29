/**
 * SPEC-CORE-198 I6: the player's keys and the media session's next / previous
 * while the player is in the box, on the real shell, file pages and
 * `ShortcutsProvider`.
 */

import { test, expect, type Page } from "@playwright/test";

import { FIXTURE_URL, serveFixture } from "./fixtureOrigin";
import { MINI_SECTION_EN, RETURN_ROW_EN } from "./mini-player-key.measure";
import {
  blur,
  expectBoxWithMarkedVideo,
  markVideo,
  mediaHandlers,
  navigate,
  openMiniBox,
  pauseAt,
  playVideo,
  readBox,
  recordMediaSession,
  toListing,
} from "./mini-player-box.measure";

test.beforeEach(({ context }) => serveFixture(context));

async function boxFromListing(page: Page): Promise<void> {
  await openMiniBox(page);
  await playVideo(page);
  await markVideo(page);
  await toListing(page);
  await expect(page.getByTestId("fixture-listing")).toBeVisible();
  await expectBoxWithMarkedVideo(page, "after leaving for the listing");
}

const playerKeys = (page: Page) =>
  page.evaluate(() => {
    const v = document.querySelector("video") as HTMLVideoElement;
    return {
      paused: v.paused,
      time: Math.round(v.currentTime * 100) / 100,
      muted: v.muted,
      fullscreen: document.fullscreenElement !== null,
      pseudo: !!document.querySelector("[data-pseudo-fullscreen]"),
    };
  });

const sheetText = async (page: Page): Promise<string> => {
  await blur(page);
  await page.keyboard.press("?");
  const sheet = page.getByRole("dialog", { name: "Keyboard Shortcuts" }).first();
  await expect(sheet).toBeVisible();
  const text = (await sheet.innerText()).replace(/\s+/g, " ").trim();
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  return text;
};

test("SPEC-CORE-198 I6: with focus outside the box, space, the arrow keys, m, f and p change nothing on the boxed player; once attached again space acts", async ({
  page,
}) => {
  await openMiniBox(page);
  await playVideo(page);
  await pauseAt(page, 1);
  await blur(page);
  await page.keyboard.press("Space");
  await expect.poll(() => playerKeys(page).then((s) => s.paused), { message: "space acts on its page" }).toBe(false);
  await markVideo(page);
  await toListing(page);
  await expectBoxWithMarkedVideo(page, "after leaving for the listing");
  await pauseAt(page, 1);
  const before = await playerKeys(page);
  expect(before).toMatchObject({ paused: true, time: 1, muted: true, fullscreen: false });
  for (const key of ["Space", "ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown", "m", "f", "p"]) {
    await blur(page);
    await page.keyboard.press(key);
    await page.waitForTimeout(150);
    expect(await playerKeys(page), `after ${key}`).toEqual(before);
  }
  await expectBoxWithMarkedVideo(page, "after the keys");

  await navigate(page, "/drive/fixture", "file=video0000001");
  await expect.poll(() => readBox(page).then((b) => b.close)).toBe(false);
  await blur(page);
  await page.keyboard.press("Space");
  await expect.poll(() => playerKeys(page).then((s) => s.paused), { message: "space acts once attached" }).toBe(false);
});

test("SPEC-CORE-198 I6: the shortcut sheet lists none of the player's keys while it is in the box", async ({ page }) => {
  await openMiniBox(page, { query: "" });
  await expect(page.getByTestId("fixture-listing")).toBeVisible();
  const withoutSession = await sheetText(page);

  await navigate(page, "/drive/fixture", "file=video0000001");
  await playVideo(page);
  expect(await sheetText(page), "its page lists the player's keys").not.toBe(withoutSession);
  await playVideo(page);
  await markVideo(page);
  await toListing(page);
  await expectBoxWithMarkedVideo(page, "boxed");
  const miniPlayer = `${MINI_SECTION_EN} ${RETURN_ROW_EN} I`;
  const boxed = await sheetText(page);
  expect(
    boxed.replace(miniPlayer, "").replace(/\s+/g, " ").trim(),
    "the box adds the Mini player section and nothing else",
  ).toBe(withoutSession);
  expect(boxed, "the box lists the Mini player return row").toContain(miniPlayer);
});

test("SPEC-CORE-198 I6: with focus on the box's frame, space toggles play and the arrow keys seek", async ({ page }) => {
  await boxFromListing(page);
  const box = (await readBox(page)).rect!;
  await page.mouse.click(box.left + box.width / 2, box.top + box.height * 0.6);
  await page.waitForTimeout(300);
  const afterClick = await playerKeys(page);
  await page.keyboard.press("Space");
  await expect.poll(() => playerKeys(page).then((s) => s.paused)).toBe(!afterClick.paused);

  await pauseAt(page, 2.5);
  await page.mouse.click(box.left + box.width / 2, box.top + box.height * 0.6);
  await page.waitForTimeout(300);
  await pauseAt(page, 2.5);
  await page.keyboard.press("ArrowLeft");
  await expect.poll(() => playerKeys(page).then((s) => s.time)).toBeLessThan(1);
  await expectBoxWithMarkedVideo(page, "after the keys in the box");
});

test("SPEC-CORE-198 I6 / I9: on a queue page the media session's next and previous are unset while the player is in the box, and back once it is attached", async ({
  page,
}) => {
  await recordMediaSession(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${FIXTURE_URL}?run=mini-keys-queue#queue-page-video`);
  await expect(page.locator("body[data-ready='1']")).toHaveCount(1);
  await expect(page.locator("video")).toHaveCount(1);
  await playVideo(page);
  await markVideo(page);
  await expect.poll(() => mediaHandlers(page).then((h) => h.nexttrack)).toBe(true);

  await navigate(page, "/drive/fixture", "");
  await expectBoxWithMarkedVideo(page, "the collection's items");
  await expect
    .poll(() => mediaHandlers(page).then((h) => ({ next: h.nexttrack, previous: h.previoustrack ?? false })))
    .toEqual({ next: false, previous: false });

  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(() => readBox(page).then((b) => b.close)).toBe(false);
  await expect.poll(() => mediaHandlers(page).then((h) => h.nexttrack)).toBe(true);
});
