/**
 * SPEC-CORE-198 I6: the player's keys and the media session's next / previous
 * while the player is in the box, on the real shell, file pages and
 * `ShortcutsProvider`.
 */

import { test, expect, type Page } from "@playwright/test";

import { FIXTURE_URL, serveFixture } from "./fixtureOrigin";
import {
  MINI_SECTION_EN,
  RETURN_ROW_EN,
  readSheet,
} from "./mini-player-key.measure";
import {
  blur,
  currentQuery,
  expectBoxWithMarkedVideo,
  markVideo,
  mediaHandlers,
  navigate,
  openMiniBox,
  pauseAt,
  playVideo,
  readBox,
  recordMediaSession,
  recordSends,
  sends,
  toFile,
  toListing,
} from "./mini-player-box.measure";
import {
  SEEK_NAME,
  boxControl,
  boxControls,
  keyboardFocus,
  lastKey,
  openControls,
  readControls,
  recordKeys,
  scripted,
} from "./mini-player-controls.measure";
import { ARCHIVE } from "./mini-player-phone.measure";

test.beforeEach(async ({ context, page }) => {
  await serveFixture(context);
  await recordKeys(page);
});

async function boxFromListing(page: Page): Promise<void> {
  await openMiniBox(page);
  await playVideo(page);
  await markVideo(page);
  await toListing(page);
  await expect(page.getByTestId("fixture-listing")).toBeVisible();
  await expectBoxWithMarkedVideo(page, "after leaving for the listing");
}

async function addPageButton(
  page: Page,
  testId: string,
  left = 300,
): Promise<void> {
  await page.evaluate(
    ({ id, x }) => {
      const button = document.createElement("button");
      button.setAttribute("data-testid", id);
      button.textContent = "Press me";
      button.style.cssText = `position:fixed;top:60px;left:${x}px;z-index:100;background:white`;
      const log = window as unknown as { __pageButtonClicks?: number };
      log.__pageButtonClicks = log.__pageButtonClicks ?? 0;
      button.addEventListener("click", () => {
        log.__pageButtonClicks = (log.__pageButtonClicks ?? 0) + 1;
      });
      document.body.append(button);
    },
    { id: testId, x: left },
  );
}

const pageButtonClicks = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as { __pageButtonClicks?: number })
        .__pageButtonClicks ?? 0,
  );

const resetPageButtonClicks = (page: Page) =>
  page.evaluate(() => {
    (window as unknown as { __pageButtonClicks?: number }).__pageButtonClicks = 0;
  });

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

test("SPEC-CORE-203 I6 / I8: with focus outside the box, space toggles play and ← / → seek; ↑ ↓ m f p change nothing on the boxed player; once attached again space acts", async ({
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
  for (const key of ["ArrowUp", "ArrowDown", "m", "f", "p"]) {
    await blur(page);
    await page.keyboard.press(key);
    await page.waitForTimeout(150);
    expect(await playerKeys(page), `after ${key}`).toEqual(before);
  }
  await expectBoxWithMarkedVideo(page, "after the keys");

  await blur(page);
  await page.keyboard.press("Space");
  await expect.poll(() => playerKeys(page).then((s) => s.paused), { message: "space toggled the box" }).toBe(false);

  await pauseAt(page, 2.5);
  await blur(page);
  await page.keyboard.press("ArrowLeft");
  await expect.poll(() => playerKeys(page).then((s) => s.time), { message: "← seeked back" }).toBeLessThan(1);

  await pauseAt(page, 0.5);
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => playerKeys(page).then((s) => s.time), { message: "→ seeked forward" }).toBeGreaterThan(2.5);

  await navigate(page, "/drive/fixture", "file=video0000001");
  await expect.poll(() => readBox(page).then((b) => b.close)).toBe(false);
  await blur(page);
  await page.keyboard.press("Space");
  await expect.poll(() => playerKeys(page).then((s) => s.paused), { message: "space acts once attached" }).toBe(false);
});

test("SPEC-CORE-203 I9: the shortcut sheet lists Space and ← / → beside I in the Mini player section, and not the player's own section", async ({
  page,
}) => {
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
  const miniPlayer = `${MINI_SECTION_EN} ${RETURN_ROW_EN} I Play / Pause Space −10 sec ← +10 sec →`;
  const boxed = await sheetText(page);
  expect(boxed, "the player's own section is not listed in the box").not.toContain("Video Player");
  expect(
    boxed.replace(miniPlayer, "").replace(/\s+/g, " ").trim(),
    "the box adds the Mini player section and nothing else",
  ).toBe(withoutSession);
  expect(boxed, "the box lists the Mini player keys").toContain(miniPlayer);
});

test("SPEC-CORE-203 I2 / I6: a press on the box restores its page instead of focusing the frame", async ({ page }) => {
  await boxFromListing(page);
  const box = (await readBox(page)).rect!;
  const before = await playerKeys(page);
  await page.mouse.click(box.left + box.width / 2, box.top + box.height * 0.6);
  await expect.poll(() => readBox(page).then((b) => b.close), { message: "the press restored" }).toBe(false);
  const after = await playerKeys(page);
  expect(after).toMatchObject({ paused: before.paused });
  expect((await readBox(page)).marked, "the same element on its page").toBe(true);
});

test("SPEC-CORE-203 I6: ← / → seek with keyboard focus on a page control, except on a page that shows one file", async ({
  page,
}) => {
  await boxFromListing(page);
  const outside = `() => document.querySelector("header button")`;

  await pauseAt(page, 2.5);
  await keyboardFocus(page, outside, "a header control");
  await page.keyboard.press("ArrowLeft");
  await expect.poll(() => playerKeys(page).then((s) => s.time), { message: "← seeked back off a one-file page" }).toBeLessThan(1);
  expect((await lastKey(page))?.prevented, "← consumed").toBe(true);

  await pauseAt(page, 0.5);
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => playerKeys(page).then((s) => s.time), { message: "→ seeked forward" }).toBeGreaterThan(2.5);
  expect((await lastKey(page))?.prevented, "→ consumed").toBe(true);

  await toFile(page, ARCHIVE);
  await expect.poll(() => readBox(page).then((b) => b.close), { message: "the box over the one-file page" }).toBe(true);
  await pauseAt(page, 2.5);
  await keyboardFocus(page, outside, "a header control on one file");
  await page.keyboard.press("ArrowLeft");
  await page.waitForTimeout(200);
  expect(await playerKeys(page), "the box's time did not move").toMatchObject({ time: 2.5 });
});

test("SPEC-CORE-203 I6 / step 5: with the seek bar focused, → seeks on a one-file page instead of taking the page's file nav", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const flags = window as unknown as {
      __fixtureDocumentRoot?: boolean;
      __fixtureNeighbours?: boolean;
    };
    flags.__fixtureDocumentRoot = true;
    flags.__fixtureNeighbours = true;
  });
  await recordSends(page);
  await boxFromListing(page);
  await toFile(page, ARCHIVE);
  await expect.poll(() => readBox(page).then((b) => b.close), { message: "the box over the one-file page" }).toBe(true);
  await expect
    .poll(
      async () =>
        (await sends(page)).some(
          (send) =>
            send.method === "GET" &&
            send.url.includes(`/api/files/${ARCHIVE}/neighbors`),
        ),
      { message: "the page's file nav loaded" },
    )
    .toBe(true);
  const before = await currentQuery(page);

  await pauseAt(page, 0.5);
  await keyboardFocus(page, boxControl(SEEK_NAME), "the seek bar");
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => playerKeys(page).then((s) => s.time), { message: "the box seeked" }).toBeGreaterThan(2.5);
  expect(await currentQuery(page), "the page stayed on the same file").toEqual(before);
  expect((await lastKey(page))?.prevented, "→ consumed").toBe(true);

  await blur(page);
  await page.keyboard.press("ArrowRight");
  await expect
    .poll(() => currentQuery(page).then((q) => q.query), { message: "the page's file nav moved" })
    .not.toBe(before.query);
});

test("SPEC-CORE-203 I9: with the controller dropped the sheet still lists Space and ← / →", async ({
  page,
}) => {
  await openControls(page);
  await boxControls(page);
  await page.evaluate(() => window.__miniDrop!());
  const sheet = await readSheet(page);
  expect(sheet.lines, "Space is listed").toContain("Space");
  expect(sheet.lines, "← is listed").toContain("←");
  expect(sheet.lines, "→ is listed").toContain("→");
});

test("SPEC-CORE-203 I6 / step 5: on a folder page the focused seek bar seeks +10 s once and Space toggles once", async ({
  page,
}) => {
  await page.addInitScript(() => {
    (window as unknown as { __fixtureDocumentRoot?: boolean }).__fixtureDocumentRoot = true;
  });
  await openControls(page);
  await boxControls(page);
  await keyboardFocus(page, boxControl(SEEK_NAME), "the seek bar");

  await page.keyboard.press("ArrowRight");
  await expect.poll(() => scripted(page).then((s) => s.seeks.length), { message: "one seek" }).toBe(1);
  expect((await scripted(page)).seeks[0], "→ from 30 s to 40 s").toBe(40);

  await page.keyboard.press("Space");
  await expect.poll(() => scripted(page).then((s) => s.toggles), { message: "one toggle" }).toBe(1);
});

test("SPEC-CORE-203 I6: a menu that returns focus to its trigger after a mouse click leaves Space toggling the box", async ({
  page,
}) => {
  await boxFromListing(page);
  await page.evaluate(() => {
    const holder = document.createElement("div");
    holder.style.cssText = "position:fixed;top:60px;left:300px;z-index:100;background:white";
    holder.innerHTML =
      '<button data-testid="menu-trigger">Menu</button>' +
      '<div role="menu"><button role="menuitem" data-testid="menu-item">Item</button></div>';
    document.body.append(holder);
    const trigger = holder.querySelector<HTMLButtonElement>('[data-testid="menu-trigger"]')!;
    const item = holder.querySelector<HTMLButtonElement>('[data-testid="menu-item"]')!;
    const menu = holder.querySelector<HTMLElement>('[role="menu"]')!;
    const log = window as unknown as { __menuOpens: number };
    log.__menuOpens = 0;
    trigger.addEventListener("click", () => {
      log.__menuOpens += 1;
    });
    item.addEventListener("click", () => {
      menu.remove();
      trigger.focus();
    });
  });
  await page.getByTestId("menu-trigger").click();
  await page.getByTestId("menu-item").click();
  await page.evaluate(() => {
    (window as unknown as { __menuOpens: number }).__menuOpens = 0;
  });

  const before = await playerKeys(page);
  await page.keyboard.press("Space");
  await expect.poll(() => playerKeys(page).then((s) => s.paused), { message: "Space toggled the box" }).toBe(!before.paused);
  expect(
    await page.evaluate(() => (window as unknown as { __menuOpens: number }).__menuOpens),
    "the menu did not reopen",
  ).toBe(0);
});

test("SPEC-CORE-203 I6: a button focused by Tab and then pressed with the mouse leaves Space toggling the box", async ({
  page,
}) => {
  await boxFromListing(page);
  await page.evaluate(() => {
    const button = document.createElement("button");
    button.setAttribute("data-testid", "tabbed-button");
    button.textContent = "Press me";
    button.style.cssText = "position:fixed;top:60px;left:300px;z-index:100;background:white";
    const log = window as unknown as { __buttonClicks: number };
    log.__buttonClicks = 0;
    button.addEventListener("click", () => {
      log.__buttonClicks += 1;
    });
    document.body.append(button);
  });
  await keyboardFocus(
    page,
    `() => document.querySelector('[data-testid="tabbed-button"]')`,
    "the button",
  );
  await page.getByTestId("tabbed-button").click();
  await page.evaluate(() => {
    (window as unknown as { __buttonClicks: number }).__buttonClicks = 0;
  });

  const before = await playerKeys(page);
  await page.keyboard.press("Space");
  await expect.poll(() => playerKeys(page).then((s) => s.paused), { message: "Space toggled the box" }).toBe(!before.paused);
  expect(
    await page.evaluate(() => (window as unknown as { __buttonClicks: number }).__buttonClicks),
    "the button was not pressed again",
  ).toBe(0);
});

test("SPEC-CORE-203 I6: a lone Meta keydown while returning to the window leaves a mouse-pressed button pointer-focused", async ({
  page,
}) => {
  await boxFromListing(page);
  await addPageButton(page, "modifier-button");
  await page.getByTestId("modifier-button").click();
  await resetPageButtonClicks(page);

  await page.keyboard.down("Meta");
  await page.evaluate(() => {
    const active = document.activeElement as HTMLElement | null;
    active?.blur();
    active?.focus();
  });
  await page.keyboard.up("Meta");

  const before = await playerKeys(page);
  await page.keyboard.press("Space");
  await expect.poll(() => playerKeys(page).then((s) => s.paused), { message: "Space toggled the box" }).toBe(!before.paused);
  expect(await pageButtonClicks(page), "the button was not pressed").toBe(0);
});

test("SPEC-CORE-203 I6: a mouse press on the box's play / pause leaves Space toggling the box while a page button has keyboard focus", async ({
  page,
}) => {
  await boxFromListing(page);
  await addPageButton(page, "box-press-button");
  await keyboardFocus(
    page,
    `() => document.querySelector('[data-testid="box-press-button"]')`,
    "the page button",
  );
  await resetPageButtonClicks(page);

  const reading = (await readControls(page))!;
  const playPause = reading.playPause!;
  const before = await playerKeys(page);
  await page.mouse.click(
    playPause.rect.left + playPause.rect.width / 2,
    playPause.rect.top + playPause.rect.height / 2,
  );
  await expect.poll(() => playerKeys(page).then((s) => s.paused), { message: "the press toggled play" }).toBe(!before.paused);

  const afterPress = await playerKeys(page);
  await page.keyboard.press("Space");
  await expect.poll(() => playerKeys(page).then((s) => s.paused), { message: "Space toggled the box" }).toBe(!afterPress.paused);
  expect(await pageButtonClicks(page), "the page button was not pressed").toBe(0);
});

test("SPEC-CORE-203 I6: keyboard focus returning to a mouse-focused button presses it, not the box", async ({
  page,
}) => {
  await boxFromListing(page);
  await addPageButton(page, "return-button-a");
  await addPageButton(page, "return-button-b", 460);
  await page.getByTestId("return-button-a").click();
  await resetPageButtonClicks(page);

  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  expect(
    await page.evaluate(
      () => document.activeElement?.getAttribute("data-testid") ?? null,
    ),
    "focus is back on the first button",
  ).toBe("return-button-a");

  const before = await playerKeys(page);
  await page.keyboard.press("Space");
  await expect.poll(() => pageButtonClicks(page), { message: "the button was pressed" }).toBe(1);
  expect(await playerKeys(page).then((s) => s.paused), "the box was left alone").toBe(before.paused);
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
