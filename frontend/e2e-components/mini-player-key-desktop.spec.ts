/**
 * SPEC-CORE-201: the `i` key sends the attached video into the mini player
 * box and opens the page the viewer came from, and returns a shown box to its
 * page, on the real `AppShell`, file pages and `ShortcutsProvider` behind the
 * stub router.
 */

import { test, expect, type Page } from "@playwright/test";

import jaMessages from "../src/messages-core/ja.json";
import { serveFixture } from "./fixtureOrigin";
import {
  AUDIO,
  CLOSE_LABEL,
  LATE_VIDEO,
  OTHER_VIDEO,
  PENDING,
  RESTORE_LABEL,
  VIDEO,
  blur,
  currentQuery,
  expectBoxWithMarkedVideo,
  expectNoBoxNoPlayer,
  markVideo,
  navigate,
  openMiniBox,
  pauseAt,
  playVideo,
  pressBoxButton,
  readBox,
  toFile,
  toListing,
} from "./mini-player-box.measure";
import { expectBoxSize, focusBoxButton, setFollowPushes } from "./mini-player-phone.measure";
import { SEEK_NAME, boxControl, keyboardFocus } from "./mini-player-controls.measure";
import {
  MINIMIZE_ROW_EN,
  MINIMIZE_ROW_JA,
  MINI_SECTION_EN,
  MINI_SECTION_JA,
  RETURN_ROW_EN,
  RETURN_ROW_JA,
  SHEET_TITLE_JA,
  callCount,
  capture,
  emulateFinePointer,
  expectPointer,
  expectLastINotConsumed,
  expectNothingHappened,
  hrefOf,
  iKeys,
  lastCall,
  playOnPage,
  pressI,
  readSheet,
  recordIKeys,
} from "./mini-player-key.measure";

test.beforeEach(async ({ context, page }) => {
  await serveFixture(context);
  await recordIKeys(page);
});

const listing = (page: Page) => page.getByTestId("fixture-listing");

/** `i` minimized: one more push, and the box holds the marked `<video>`. */
async function expectMinimizedBy(page: Page, callsBefore: number, label: string) {
  await expect.poll(() => callCount(page), { message: `${label}: i navigated once` }).toBe(callsBefore + 1);
  expect((await lastCall(page))?.kind, `${label}: a push`).toBe("push");
  return expectBoxWithMarkedVideo(page, label);
}

/** Plays the first video on its page, then boxes it by leaving for the listing. */
async function boxFromListing(page: Page, options: Parameters<typeof openMiniBox>[1] = {}): Promise<void> {
  await openMiniBox(page, options);
  await playOnPage(page);
  await toListing(page);
  await expect(listing(page)).toBeVisible();
  await expectBoxWithMarkedVideo(page, "after leaving for the listing");
}

async function expectRestoredTo(page: Page, callsBefore: number, label: string): Promise<void> {
  await expect.poll(() => callCount(page), { message: `${label}: i navigated once` }).toBe(callsBefore + 1);
  expect(hrefOf((await lastCall(page))!.href), `${label}: the last URL that showed the file, without t and find`).toEqual({
    pathname: "/drive/fixture",
    query: { file: VIDEO },
  });
  await expect.poll(() => readBox(page).then((b) => b.close), { message: `${label}: the box is gone` }).toBe(false);
  expect(await currentQuery(page)).toEqual({ path: "/drive/fixture", query: `file=${VIDEO}` });
}

/**
 * `expectBoxWithMarkedVideo` finds the box by the English Close label; the
 * ja run draws the ja one.
 */
async function expectJaBoxWithMarkedVideo(page: Page, label: string): Promise<void> {
  const close = (jaMessages as unknown as { player: Record<string, string> }).player.miniPlayerClose;
  await expect
    .poll(
      () =>
        page.evaluate((closeLabel) => {
          const video = document.querySelector("video") as
            | (HTMLVideoElement & { __mark?: number; __reloads?: number })
            | null;
          const button = [...document.querySelectorAll("button")].find(
            (b) => b.getAttribute("aria-label") === closeLabel,
          );
          let box: Element | null = null;
          for (let p = button?.parentElement ?? null; p; p = p.parentElement) {
            if (p.querySelector("video, iframe")) {
              box = p;
              break;
            }
          }
          return {
            holdsMarked: !!box && !!video && video.__mark === 198 && box.contains(video),
            videos: document.querySelectorAll("video").length,
            reloads: video?.__reloads ?? 0,
          };
        }, close),
      { message: `${label}: the box holds the marked <video>` },
    )
    .toEqual({ holdsMarked: true, videos: 1, reloads: 0 });
}

test.describe("SPEC-CORE-201 I1: i minimizes the attached video", () => {
  test("SPEC-CORE-201 I1: list -> audio -> video, i on the video pushes the list's URL and boxes the same element still playing at 320x216 on a fine pointer", async ({
    page,
    context,
  }) => {
    await emulateFinePointer(page, context);
    await openMiniBox(page, { query: "q=keep" });
    await expectPointer(page, "fine");
    await expect(listing(page)).toBeVisible();
    await toFile(page, AUDIO);
    await expect(page.locator("audio")).toHaveCount(1);
    await toFile(page, VIDEO);
    await expect(page.locator("video")).toHaveCount(1);
    await playOnPage(page);
    const before = await readBox(page);
    const callsBefore = await callCount(page);

    await pressI(page);

    const boxed = await expectMinimizedBy(page, callsBefore, "after i");
    expect(hrefOf((await lastCall(page))!.href)).toEqual({ pathname: "/drive/fixture", query: { q: "keep" } });
    await expect(listing(page)).toBeVisible();
    expect(boxed.playing, "still playing").toBe(true);
    expect(Math.abs(boxed.time - before.time), "currentTime within 0.5 s").toBeLessThanOrEqual(0.5);
    await expectBoxSize(page, 320, 216, "fine pointer at 1280px");
  });

  test("SPEC-CORE-201 I1: with no earlier non-player page in this tab, i pushes the file's folder", async ({ page }) => {
    await openMiniBox(page);
    await playOnPage(page);
    const callsBefore = await callCount(page);
    await pressI(page);
    await expectMinimizedBy(page, callsBefore, "folder");
    const target = hrefOf((await lastCall(page))!.href);
    expect(target.pathname).toBe("/drive/fixture");
    expect(target.query.file, "the folder, not a file page").toBeUndefined();
  });

  test("SPEC-CORE-201 I1: a paused video is boxed by i and stays paused at its time", async ({ page }) => {
    await openMiniBox(page);
    await playOnPage(page);
    await pauseAt(page, 1.25);
    const callsBefore = await callCount(page);
    await pressI(page);
    const boxed = await expectMinimizedBy(page, callsBefore, "paused");
    expect(boxed.playing).toBe(false);
    expect(Math.abs(boxed.time - 1.25)).toBeLessThanOrEqual(0.05);
  });

  test("SPEC-CORE-201 I1: at 767px wide on a fine pointer i boxes the video at 192x144", async ({ page, context }) => {
    await emulateFinePointer(page, context);
    await openMiniBox(page, { width: 767, height: 800 });
    await expectPointer(page, "fine");
    await playOnPage(page);
    const callsBefore = await callCount(page);
    await pressI(page);
    await expectMinimizedBy(page, callsBefore, "767px");
    await expectBoxSize(page, 192, 144, "767px fine pointer");
  });

  test("SPEC-CORE-201 I4: Shift+I minimizes as i does", async ({ page }) => {
    await openMiniBox(page);
    await playOnPage(page);
    const callsBefore = await callCount(page);
    await blur(page);
    await page.keyboard.press("Shift+KeyI");
    await expectMinimizedBy(page, callsBefore, "Shift+I");
  });

  test("SPEC-CORE-201 step 4: in the browser-controls mode i minimizes", async ({ page }) => {
    await openMiniBox(page);
    await playVideo(page);
    await page.locator("[data-player-layer]").getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("switch", { name: "Browser controls" }).click();
    await page.keyboard.press("Escape");
    await expect.poll(() => page.locator("video").evaluate((v) => (v as HTMLVideoElement).controls)).toBe(true);
    await markVideo(page);
    const callsBefore = await callCount(page);
    await pressI(page);
    await expectMinimizedBy(page, callsBefore, "browser controls");
  });
});

test.describe("SPEC-CORE-201 step 2: the minimizing mark lasts 1 second", () => {
  test("SPEC-CORE-201 step 2: a paused video whose route commits within 1 s of i is boxed, still paused", async ({ page }) => {
    await openMiniBox(page);
    await playOnPage(page);
    await pauseAt(page, 1);
    await setFollowPushes(page, false);
    const callsBefore = await callCount(page);
    await pressI(page);
    await expect.poll(() => callCount(page)).toBe(callsBefore + 1);
    const call = (await lastCall(page))!;
    expect(call.kind).toBe("push");
    const target = hrefOf(call.href);
    await navigate(page, target.pathname, new URLSearchParams(target.query).toString());
    const boxed = await expectBoxWithMarkedVideo(page, "committed within 1 s");
    expect(boxed.playing).toBe(false);
  });

  test("SPEC-CORE-201 §2: a paused video whose route commits more than 1 s after i stops, as any leave", async ({ page }) => {
    await openMiniBox(page);
    await playOnPage(page);
    await pauseAt(page, 1);
    await setFollowPushes(page, false);
    const callsBefore = await callCount(page);
    await pressI(page);
    await expect.poll(() => callCount(page), { message: "i pushed" }).toBe(callsBefore + 1);
    await page.waitForTimeout(1300);
    await toListing(page);
    await expect(listing(page)).toBeVisible();
    await expectNoBoxNoPlayer(page, "committed after 1 s");
  });
});

test.describe("SPEC-CORE-201 I3: i in full screen", () => {
  async function expectOutOfFullScreen(page: Page, label: string): Promise<void> {
    await expect
      .poll(
        () =>
          page.evaluate(() => ({
            system: document.fullscreenElement !== null,
            pseudoFrame: !!document.querySelector("[data-pseudo-fullscreen]"),
            pseudo: document.documentElement.dataset.playerFullscreen === "true",
          })),
        { message: label },
      )
      .toEqual({ system: false, pseudoFrame: false, pseudo: false });
  }

  test("SPEC-CORE-201 I3: in system full screen i leaves it and boxes the same element", async ({ page }) => {
    await openMiniBox(page);
    await playOnPage(page);
    await page.locator("[data-player-layer]").getByRole("button", { name: "Full screen", exact: true }).click();
    await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true);
    const callsBefore = await callCount(page);
    await pressI(page);
    await expectMinimizedBy(page, callsBefore, "from system full screen");
    await expectOutOfFullScreen(page, "after i in system full screen");
    await expectBoxSize(page, 320, 216, "from system full screen");
  });
});

test.describe("SPEC-CORE-201 I4: where i does nothing", () => {
  const EDITORS: [string, string][] = [
    ["an input", `<input data-testid="fixture-editor" />`],
    ["a textarea", `<textarea data-testid="fixture-editor"></textarea>`],
    ["a select", `<select data-testid="fixture-editor"><option>one</option><option>two</option></select>`],
    ["a content-editable element", `<div data-testid="fixture-editor" contenteditable="true" style="min-width:40px;min-height:20px">x</div>`],
  ];

  for (const [name, html] of EDITORS) {
    test(`SPEC-CORE-201 I4: with focus in ${name} i does nothing and is not consumed; with focus on the page it minimizes`, async ({
      page,
    }) => {
      await openMiniBox(page);
      await playOnPage(page);
      await page.evaluate((markup) => {
        const holder = document.createElement("div");
        holder.style.cssText = "position:fixed;bottom:4px;left:300px;z-index:100;background:white";
        holder.innerHTML = markup;
        document.body.append(holder);
      }, html);
      const before = await capture(page);
      const callsBefore = before.calls;
      await page.getByTestId("fixture-editor").focus();
      await page.keyboard.press("i");
      await expectNothingHappened(page, before, name);
      await expectLastINotConsumed(page, name);

      await pressI(page);
      await expectMinimizedBy(page, callsBefore, `after ${name} lost focus`);
    });
  }

  test("SPEC-CORE-201 I4: with focus inside an iframe i does nothing; with focus on the page it minimizes", async ({ page }) => {
    await openMiniBox(page);
    await playOnPage(page);
    await page.evaluate(() => {
      const frame = document.createElement("iframe");
      frame.setAttribute("data-testid", "fixture-frame");
      frame.srcdoc = "<!doctype html><body><button id=b>in frame</button></body>";
      frame.style.cssText = "position:fixed;bottom:4px;left:300px;z-index:100;width:120px;height:60px";
      document.body.append(frame);
    });
    const frame = page.frameLocator('[data-testid="fixture-frame"]');
    await frame.locator("#b").focus();
    const before = await capture(page);
    const callsBefore = before.calls;
    await page.keyboard.press("i");
    await expectNothingHappened(page, before, "iframe");
    expect(await iKeys(page), "the frame took the key").toEqual([]);

    await pressI(page);
    await expect.poll(() => iKeys(page).then((k) => k.length), { message: "the page took the second key" }).toBe(1);
    await expectMinimizedBy(page, callsBefore, "after the iframe lost focus");
  });

  for (const combo of ["ControlOrMeta+KeyI", "Alt+KeyI"]) {
    test(`SPEC-CORE-201 I4: ${combo} does nothing and is not consumed; a bare i then minimizes`, async ({ page }) => {
      await openMiniBox(page);
      await playOnPage(page);
      const before = await capture(page);
      const callsBefore = before.calls;
      await blur(page);
      await page.keyboard.press(combo);
      await expectNothingHappened(page, before, combo);
      await expectLastINotConsumed(page, combo);

      await pressI(page);
      await expectMinimizedBy(page, callsBefore, "bare i");
    });
  }

  test("SPEC-CORE-201 I4: a held i acts exactly once; its repeats do nothing and are not consumed", async ({ page }) => {
    await openMiniBox(page, { query: "q=keep" });
    await toFile(page, VIDEO);
    await playOnPage(page);
    const callsBefore = await callCount(page);
    await blur(page);
    await page.keyboard.down("i");
    await expectMinimizedBy(page, callsBefore, "the first keydown");
    for (let n = 0; n < 3; n += 1) {
      await page.keyboard.down("i");
      await page.waitForTimeout(100);
    }
    await page.keyboard.up("i");
    await page.waitForTimeout(400);
    expect(await callCount(page), "the repeats navigated nowhere").toBe(callsBefore + 1);
    await expect(listing(page)).toBeVisible();
    await expectBoxWithMarkedVideo(page, "after the repeats");
    const keys = await page.evaluate(() => (window as unknown as { __iKeys: { repeat: boolean; prevented: boolean }[] }).__iKeys.slice());
    const repeats = keys.filter((k) => k.repeat);
    expect(repeats.length, "the browser sent repeats").toBe(3);
    expect(repeats.filter((k) => k.prevented), "consumed repeats").toEqual([]);
  });

  const COVERS: [string, (page: Page) => Promise<unknown>, (page: Page) => Promise<unknown>][] = [
    [
      "the shortcut sheet",
      async (page) => {
        await blur(page);
        await page.keyboard.press("?");
        await expect(page.getByRole("dialog", { name: "Keyboard Shortcuts" }).first()).toBeVisible();
      },
      async (page) => {
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog", { name: "Keyboard Shortcuts" })).toHaveCount(0);
      },
    ],
    [
      "the search palette",
      async (page) => {
        await blur(page);
        await page.keyboard.press("ControlOrMeta+k");
        await expect(page.locator('[aria-modal="true"]').filter({ visible: true })).toHaveCount(1);
        await blur(page);
        await expect(page.locator('[aria-modal="true"]').filter({ visible: true }), "still open").toHaveCount(1);
      },
      async (page) => {
        await page.keyboard.press("Escape");
        await expect(page.locator('[aria-modal="true"]').filter({ visible: true })).toHaveCount(0);
      },
    ],
    [
      "the quick note panel",
      async (page) => {
        await blur(page);
        await page.keyboard.press("n");
        await expect(page.getByRole("dialog", { name: "Quick note" })).toBeVisible();
        await blur(page);
        await expect(page.getByRole("dialog", { name: "Quick note" }), "still open").toBeVisible();
      },
      async (page) => {
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog", { name: "Quick note" })).toHaveCount(0);
      },
    ],
    [
      "an aria-modal dialog",
      (page) =>
        page.evaluate(() => {
          const dialog = document.createElement("div");
          dialog.id = "fixture-modal";
          dialog.setAttribute("role", "dialog");
          dialog.setAttribute("aria-modal", "true");
          dialog.textContent = "Confirm";
          dialog.style.cssText = "position:fixed;top:40px;left:40px;z-index:100;background:white;padding:8px";
          document.body.append(dialog);
        }),
      (page) => page.evaluate(() => document.getElementById("fixture-modal")?.remove()),
    ],
    [
      "a header menu",
      (page) =>
        page.locator("header").getByRole("button", { name: "Quick note" }).evaluate((el) => el.setAttribute("aria-expanded", "true")),
      (page) =>
        page.locator("header").getByRole("button", { name: "Quick note" }).evaluate((el) => el.setAttribute("aria-expanded", "false")),
    ],
    [
      "the player's settings panel",
      async (page) => {
        await page.locator("[data-player-layer]").getByRole("button", { name: "Settings", exact: true }).click();
        await expect(page.getByRole("switch", { name: "Browser controls" })).toBeVisible();
      },
      async (page) => {
        await page.keyboard.press("Escape");
        await expect(page.getByRole("switch", { name: "Browser controls" })).toHaveCount(0);
      },
    ],
  ];

  for (const [name, cover, uncover] of COVERS) {
    test(`SPEC-CORE-201 I4: while ${name} is open i does nothing and is not consumed; once it closes i minimizes`, async ({ page }) => {
      await openMiniBox(page);
      await playOnPage(page);
      const before = await capture(page);
      const callsBefore = before.calls;
      await cover(page);
      await page.keyboard.press("i");
      await expectNothingHappened(page, before, name);
      await expectLastINotConsumed(page, name);
      await uncover(page);

      await pressI(page);
      await expectMinimizedBy(page, callsBefore, `after ${name} closed`);
    });
  }

  test("SPEC-CORE-201 I4: on an audio page i does nothing and is not consumed; on a video page it minimizes", async ({ page }) => {
    await openMiniBox(page, { query: `file=${AUDIO}` });
    await expect(page.locator("audio")).toHaveCount(1);
    await page.locator("audio").evaluate(async (el) => {
      const a = el as HTMLAudioElement;
      a.muted = true;
      a.loop = true;
      await a.play();
    });
    const callsBefore = await callCount(page);
    await pressI(page);
    await page.waitForTimeout(400);
    expect(await callCount(page), "audio: no navigation").toBe(callsBefore);
    expect(await page.locator("audio").count()).toBe(1);
    await expectLastINotConsumed(page, "audio");

    await toFile(page, OTHER_VIDEO);
    await playOnPage(page);
    const videoBefore = await callCount(page);
    await pressI(page);
    await expectMinimizedBy(page, videoBefore, "video after audio");
  });

  test("SPEC-CORE-201 I4: before the file's controller exists i does nothing and is not consumed; once it plays i minimizes", async ({
    page,
  }) => {
    await openMiniBox(page, { query: `file=${LATE_VIDEO}` });
    await page.waitForTimeout(300);
    expect(await page.locator("video").count(), "no player yet").toBe(0);
    const callsBefore = await callCount(page);
    await pressI(page);
    await page.waitForTimeout(400);
    expect(await callCount(page), "no navigation before the controller").toBe(callsBefore);
    await expectLastINotConsumed(page, "before the controller");

    await page.evaluate(() => window.__releaseLate!());
    await playOnPage(page);
    await pressI(page);
    await expectMinimizedBy(page, callsBefore, "after the controller");
  });

  test("SPEC-CORE-201 I4 / step 6: while Pending i does nothing; once the box is shown i returns it", async ({ page }) => {
    await openMiniBox(page);
    await playOnPage(page);
    await toFile(page, PENDING);
    const callsBefore = await callCount(page);
    await pressI(page);
    const right = await readBox(page);
    expect(right.close, "the press landed before the box was drawn").toBe(false);
    await page.waitForTimeout(200);
    expect(await callCount(page), "i while Pending navigated nowhere").toBe(callsBefore);
    await expectLastINotConsumed(page, "Pending");

    await expectBoxWithMarkedVideo(page, "the box over the pending page");
    await pressI(page);
    await expectRestoredTo(page, callsBefore, "after Pending");
  });

  test("SPEC-CORE-201 I4: in the iOS shell i does nothing and is not consumed; in a browser the same page minimizes", async ({
    page,
    context,
  }) => {
    await page.addInitScript(() => {
      const w = window as unknown as {
        webkit: { messageHandlers: Record<string, { postMessage(body: unknown): void }> };
        __litloftShell: { version: number };
      };
      w.webkit = { messageHandlers: { litloft: { postMessage() {} } } };
      w.__litloftShell = { version: 3 };
    });
    await openMiniBox(page, { query: "q=keep" });
    await toFile(page, VIDEO);
    await page.waitForTimeout(500);
    expect(await page.locator("[data-player-layer]").count(), "the shell page has no layer").toBe(0);
    const callsBefore = await callCount(page);
    const urlBefore = await currentQuery(page);
    await pressI(page);
    await page.waitForTimeout(400);
    expect(await callCount(page), "iOS shell: no navigation").toBe(callsBefore);
    expect(await currentQuery(page)).toEqual(urlBefore);
    expect((await readBox(page)).close, "iOS shell: no box").toBe(false);
    await expectLastINotConsumed(page, "iOS shell");

    const browser = await context.newPage();
    await recordIKeys(browser);
    await openMiniBox(browser);
    await playOnPage(browser);
    const browserBefore = await callCount(browser);
    await pressI(browser);
    await expectMinimizedBy(browser, browserBefore, "in a browser");
  });
});

test.describe("SPEC-CORE-201 I2: i returns the shown box", () => {
  test("SPEC-CORE-201 I2: on the listing with focus on the page, i opens the last URL that showed the file without t and find, keeping the element, its time and playing; i again minimizes", async ({
    page,
  }) => {
    await openMiniBox(page, { query: `file=${VIDEO}&t=1&find=clip` });
    await playOnPage(page);
    await toListing(page);
    await expect(listing(page)).toBeVisible();
    await expectBoxWithMarkedVideo(page, "boxed");
    await page.waitForTimeout(300);
    const before = await readBox(page);
    const callsBefore = await callCount(page);

    await pressI(page);

    await expectRestoredTo(page, callsBefore, "restore");
    const after = await readBox(page);
    expect(after).toMatchObject({ videos: 1, marked: true, reloads: 0, playing: true });
    expect(Math.abs(after.time - before.time), "currentTime kept within 0.5 s").toBeLessThanOrEqual(0.5);

    await pressI(page);
    await expectMinimizedBy(page, callsBefore + 1, "minimized again");
  });

  test("SPEC-CORE-201 I2: on a page outside the drive, i returns a paused box to its page still paused at its time", async ({ page }) => {
    await boxFromListing(page);
    await navigate(page, "/admin", "");
    await expect(page.getByTestId("fixture-other-page")).toBeVisible();
    await expectBoxWithMarkedVideo(page, "over the other page");
    await pauseAt(page, 1.5);
    const callsBefore = await callCount(page);

    await pressI(page);

    await expectRestoredTo(page, callsBefore, "from /admin");
    const after = await readBox(page);
    expect(after).toMatchObject({ videos: 1, marked: true, reloads: 0, playing: false });
    expect(Math.abs(after.time - 1.5)).toBeLessThanOrEqual(0.5);
  });

  for (const button of [CLOSE_LABEL, RESTORE_LABEL]) {
    test(`SPEC-CORE-201 I2: with focus on the box's ${button} button, i returns the box to its page`, async ({ page }) => {
      await boxFromListing(page);
      const callsBefore = await callCount(page);
      await focusBoxButton(page, button);
      await page.keyboard.press("i");
      await expectRestoredTo(page, callsBefore, `focus on ${button}`);
      expect(await readBox(page)).toMatchObject({ videos: 1, marked: true, reloads: 0 });
    });
  }

  test("SPEC-CORE-201 I2: with keyboard focus on the box's seek bar, i returns the box to its page keeping its play state", async ({ page }) => {
    await boxFromListing(page);
    const callsBefore = await callCount(page);
    await keyboardFocus(page, boxControl(SEEK_NAME), "the seek bar");
    await page.keyboard.press("i");
    await expectRestoredTo(page, callsBefore, "focus on the seek bar");
    const after = await readBox(page);
    expect(after).toMatchObject({ videos: 1, marked: true, reloads: 0, playing: true });
  });

  test("SPEC-CORE-201 I4: on the listing with the box shown, i in an input does nothing; on the page it returns the box", async ({
    page,
  }) => {
    await boxFromListing(page);
    await page.evaluate(() => {
      const input = document.createElement("input");
      input.setAttribute("data-testid", "fixture-editor");
      input.style.cssText = "position:fixed;top:60px;left:300px;z-index:100";
      document.body.append(input);
    });
    const callsBefore = await callCount(page);
    await page.getByTestId("fixture-editor").focus();
    await page.keyboard.press("i");
    await page.waitForTimeout(400);
    expect(await callCount(page), "no navigation from the input").toBe(callsBefore);
    await expect(page.getByTestId("fixture-editor")).toHaveValue("i");
    await expectBoxWithMarkedVideo(page, "still boxed");
    await expectLastINotConsumed(page, "input over the box");

    await pressI(page);
    await expectRestoredTo(page, callsBefore, "from the page");
  });
});

test.describe("SPEC-CORE-201 I5: the shortcut sheet", () => {
  test("SPEC-CORE-201 I5: a Mini player section of its own lists I as Send to the mini player while attached, as Return the mini player while boxed, and is absent otherwise", async ({
    page,
  }) => {
    await openMiniBox(page, { query: "" });
    await expect(listing(page)).toBeVisible();
    const withoutSession = await readSheet(page);
    expect(withoutSession.hasSection, "no session: no section").toBe(false);
    expect(withoutSession.rows, "no session: no rows").toEqual([]);

    await toFile(page, VIDEO);
    await playOnPage(page);
    const attached = await readSheet(page);
    expect(attached.hasSection, "attached: the section").toBe(true);
    expect(attached.rows, "attached: the minimize row only").toEqual([MINIMIZE_ROW_EN]);
    expect(attached.keys[MINIMIZE_ROW_EN].toUpperCase(), "attached: the key cap").toBe("I");
    expect(attached.sharesPlayerSection, "attached: apart from the player's section").toBe(false);

    await pauseAt(page, 1);
    expect((await readSheet(page)).rows, "attached and paused: the minimize row").toEqual([MINIMIZE_ROW_EN]);
    await playVideo(page);

    await toListing(page);
    await expectBoxWithMarkedVideo(page, "boxed");
    const boxed = await readSheet(page);
    expect(boxed.hasSection, "boxed: the section").toBe(true);
    expect(boxed.rows, "boxed: the return row only").toEqual([RETURN_ROW_EN]);
    expect(boxed.keys[RETURN_ROW_EN].toUpperCase(), "boxed: the key cap").toBe("I");

    const added = [...boxed.lines];
    for (const line of withoutSession.lines) {
      const at = added.indexOf(line);
      expect(at, `boxed keeps "${line}"`).toBeGreaterThanOrEqual(0);
      added.splice(at, 1);
    }
    const boxRows = ["Play / Pause", "Space", "−10 sec", "←", "+10 sec", "→"];
    expect(
      added.filter(
        (l) =>
          l !== MINI_SECTION_EN &&
          l !== RETURN_ROW_EN &&
          l.toUpperCase() !== "I" &&
          !boxRows.includes(l),
      ),
      "boxed adds only the Mini player section",
    ).toEqual([]);
    for (const line of [MINI_SECTION_EN, RETURN_ROW_EN, ...boxRows]) {
      expect(added, `boxed lists "${line}"`).toContain(line);
    }
  });

  test("SPEC-CORE-201 I5: on an audio page and with the box closed, the sheet has no Mini player section", async ({ page }) => {
    await openMiniBox(page, { query: `file=${AUDIO}` });
    await expect(page.locator("audio")).toHaveCount(1);
    const audio = await readSheet(page);
    expect({ section: audio.hasSection, rows: audio.rows }, "audio page").toEqual({ section: false, rows: [] });

    await toFile(page, VIDEO);
    await playOnPage(page);
    expect((await readSheet(page)).rows, "video page").toEqual([MINIMIZE_ROW_EN]);
    await toListing(page);
    await expectBoxWithMarkedVideo(page, "boxed");
    await pressBoxButton(page, CLOSE_LABEL);
    await expectNoBoxNoPlayer(page, "closed");
    const closed = await readSheet(page);
    expect({ section: closed.hasSection, rows: closed.rows }, "after Close").toEqual({ section: false, rows: [] });
  });

  test("SPEC-CORE-201 I5 (ja): the sheet names the section and both rows in Japanese", async ({ page }) => {
    for (const [key, value, en] of [
      ["miniPlayerSection", MINI_SECTION_JA, MINI_SECTION_EN],
      ["miniPlayerMinimize", MINIMIZE_ROW_JA, MINIMIZE_ROW_EN],
      ["miniPlayerReturn", RETURN_ROW_JA, RETURN_ROW_EN],
    ] as const) {
      expect(typeof value, `ja shortcuts.${key} is a string`).toBe("string");
      expect(value, `ja shortcuts.${key} is translated`).not.toBe(en);
    }
    const options = { title: SHEET_TITLE_JA, section: MINI_SECTION_JA!, rows: [MINIMIZE_ROW_JA!, RETURN_ROW_JA!] };
    await openMiniBox(page, { locale: "ja" });
    await playOnPage(page);
    const attached = await readSheet(page, { ...options, playerRow: "\u0000" });
    expect({ section: attached.hasSection, rows: attached.rows }).toEqual({ section: true, rows: [MINIMIZE_ROW_JA] });

    await toListing(page);
    await expectJaBoxWithMarkedVideo(page, "boxed (ja)");
    const boxed = await readSheet(page, { ...options, playerRow: "\u0000" });
    expect({ section: boxed.hasSection, rows: boxed.rows }).toEqual({ section: true, rows: [RETURN_ROW_JA] });
  });
});
