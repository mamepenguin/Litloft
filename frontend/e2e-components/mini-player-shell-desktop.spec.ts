/**
 * SPEC-CORE-202 on the page in a version-5 shell: what it posts for the
 * native box, what it stops doing at the box's place, and that the shell video
 * keeps one load while the app draws the box. The box itself is the app's, so
 * the frame it would occupy is computed from the message and measured around.
 */

import { test, expect, type Page } from "@playwright/test";

import { serveFixture } from "./fixtureOrigin";
import {
  VIDEO,
  boxRect,
  elementsAt,
  fixedBoxOfText,
  openShellPage,
  shellPosted,
  shellSend,
  tapAtBox,
  viewport,
  waitForBox,
  waitForLoad,
} from "./mini-player-shell.measure";
import { navigate, toListing } from "./mini-player-box.measure";
import { isProgressRead, recordSends, sends } from "./mini-player-box.measure";
import { lastKey, recordKeys } from "./mini-player-controls.measure";

test.beforeEach(({ context }) => serveFixture(context));

const boxesOf = async (page: Page) =>
  (await shellPosted(page)).filter((message) => message.type === "media.box");
const loadsOf = async (page: Page) =>
  (await shellPosted(page)).filter((message) => message.type === "media.load");
const unloadsOf = async (page: Page) =>
  (await shellPosted(page)).filter((message) => message.type === "media.unload");

for (const [width, size] of [
  [767, { width: 192, height: 108 }],
  [768, { width: 320, height: 180 }],
] as const) {
  test(`SPEC-CORE-202 I1 (${width}px): leaving a playing shell video keeps one load and asks for a ${size.width}x${size.height} box at the bottom right, with nothing of the page there`, async ({
    page,
  }) => {
    await openShellPage(page, { width });
    const loadId = await waitForLoad(page);

    await navigate(page, "/drive/fixture", "");
    const message = await waitForBox(page);

    expect(await loadsOf(page), "one load").toHaveLength(1);
    expect(await unloadsOf(page), "no unload on leaving").toHaveLength(0);
    expect(message).toMatchObject({
      type: "media.box",
      loadId,
      hidden: false,
      box: { ...size, right: 16, bottom: 16 },
    });

    const rect = boxRect(message.box!, await viewport(page));
    const at = await elementsAt(page, rect);
    expect(
      at.filter((element) => element.player),
      "a player element at the box's place",
    ).toEqual([]);
    expect(
      at.filter((element) => element.focusable),
      "something focusable at the box's place",
    ).toEqual([]);
  });
}

test("SPEC-CORE-202 I6: the box is sent once on detaching and again only when its values change", async ({
  page,
}) => {
  await openShellPage(page, { width: 1000 });
  const loadId = await waitForLoad(page);
  await toListing(page);
  await waitForBox(page);

  await page.waitForTimeout(700);
  expect(await boxesOf(page), "nothing changed").toHaveLength(1);

  await page.setViewportSize({ width: 767, height: 800 });
  await expect.poll(async () => (await boxesOf(page)).length).toBe(2);
  expect((await boxesOf(page)).at(-1)).toMatchObject({
    loadId,
    box: { width: 192, height: 108, right: 16, bottom: 16 },
  });

  await page.setViewportSize({ width: 767, height: 800 });
  await page.waitForTimeout(400);
  expect(await boxesOf(page), "the same width again").toHaveLength(2);

  await page.setViewportSize({ width: 1000, height: 800 });
  await expect.poll(async () => (await boxesOf(page)).length).toBe(3);
  expect((await boxesOf(page)).at(-1)).toMatchObject({
    box: { width: 320, height: 180 },
  });

  await toListing(page, "select=1");
  await expect.poll(async () => (await boxesOf(page)).length).toBe(4);
  const barTopNow = () => page.evaluate(() => {
    const deselect = [...document.querySelectorAll("button")].find(
      (button) => button.getAttribute("aria-label") === "Deselect",
    );
    let top = NaN;
    for (let p: Element | null = deselect ?? null; p; p = p.parentElement) {
      const r = p.getBoundingClientRect();
      if (r.height > 0) top = r.top;
      if (getComputedStyle(p).position === "fixed") return top;
    }
    return NaN;
  });
  const size = await viewport(page);
  await expect
    .poll(async () => {
      const barTop = await barTopNow();
      return (await boxesOf(page)).at(-1)?.box?.bottom === Math.round(size.height - barTop + 16) && barTop < size.height;
    }, { message: "the box sits 16 above the selection bar once the bar is in place" })
    .toBe(true);

  await toListing(page);
  await expect.poll(async () => (await boxesOf(page)).length).toBe(5);
  expect((await boxesOf(page)).at(-1)?.box).toMatchObject({ bottom: 16 });
});

test("SPEC-CORE-202 I4: an overlay hides the box, a tap where it sat reaches the overlay, and closing the overlay draws it again", async ({
  page,
}) => {
  await openShellPage(page, { width: 1000 });
  const loadId = await waitForLoad(page);
  await toListing(page);
  const shown = await waitForBox(page);
  expect(shown).toMatchObject({ hidden: false });

  await navigate(page, "/drive/fixture", "scrim=1");
  await expect.poll(async () => (await boxesOf(page)).length).toBe(2);
  const hidden = (await boxesOf(page)).at(-1)!;
  expect(hidden).toMatchObject({ loadId, hidden: true });

  await tapAtBox(page, hidden.box!);
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { __overlayTaps?: number }).__overlayTaps ?? 0,
      ),
    )
    .toBe(1);
  expect(await boxesOf(page), "hiding drew one box").toHaveLength(2);

  await navigate(page, "/drive/fixture", "");
  await expect.poll(async () => (await boxesOf(page)).length).toBe(3);
  expect((await boxesOf(page)).at(-1)).toMatchObject({ loadId, hidden: false });
  expect(await unloadsOf(page), "the box kept playing").toHaveLength(0);
});

test("SPEC-CORE-203 I7: a scrim that hides the shell's native box also holds back Space", async ({
  page,
}) => {
  await recordKeys(page);
  await openShellPage(page, { width: 1000 });
  const loadId = await waitForLoad(page);
  await toListing(page);
  await waitForBox(page);

  const toggles = async () =>
    (await shellPosted(page)).filter(
      (message) =>
        (message.type === "media.pause" || message.type === "media.play") &&
        message.loadId === loadId,
    ).length;

  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
  await page.keyboard.press("Space");
  await expect.poll(toggles, { message: "Space acted with the box shown" }).toBe(1);

  await navigate(page, "/drive/fixture", "scrim=1");
  await expect
    .poll(async () => (await boxesOf(page)).at(-1)?.hidden)
    .toBe(true);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
  await page.keyboard.press("Space");
  await page.waitForTimeout(300);
  expect(await toggles(), "Space did not act on the hidden box").toBe(1);
  expect((await lastKey(page))?.prevented, "Space not consumed").toBe(false);

  await navigate(page, "/drive/fixture", "");
  await expect
    .poll(async () => (await boxesOf(page)).at(-1)?.hidden)
    .toBe(false);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
  await page.keyboard.press("Space");
  await expect.poll(toggles, { message: "Space acted once the overlay closed" }).toBe(2);
});

test("SPEC-CORE-202 I5: a toast sits 16 above the box's top", async ({ page }) => {
  await openShellPage(page, { width: 1000 });
  await waitForLoad(page);
  await toListing(page);
  const message = await waitForBox(page);
  const rect = boxRect(message.box!, await viewport(page));

  await page.evaluate(() => {
    (window as unknown as { __toast?: { info(message: string): void } }).__toast?.info(
      "A notice",
    );
  });
  await expect(page.getByText("A notice")).toBeVisible();

  const toast = await fixedBoxOfText(page, "A notice");
  expect(toast, "the toast's fixed frame").not.toBeNull();
  expect(
    toast!.bottom,
    `the toast's bottom ${toast!.bottom} clears the box's top ${rect.top}`,
  ).toBeLessThanOrEqual(rect.top - 16 + 1);
});

test("SPEC-CORE-202 I5: the upload drawer overlaps the box in no position", async ({ page }) => {
  await page.route(
    (url) => /upload/i.test(url.pathname),
    async (route) => {
      if (route.request().method() === "GET") return route.fallback();
      // Never answered: the drawer stays up.
    },
  );
  await openShellPage(page, { width: 1000 });
  await waitForLoad(page);
  await toListing(page);
  const message = await waitForBox(page);
  const rect = boxRect(message.box!, await viewport(page));

  await page.evaluate(() => {
    (window as unknown as { __startUpload?: () => void }).__startUpload?.();
  });
  await expect(page.getByText("upload.bin").first()).toBeVisible();

  const drawer = await fixedBoxOfText(page, "upload.bin");
  expect(drawer, "the drawer's fixed frame").not.toBeNull();
  expect(
    drawer!.bottom,
    `the drawer's bottom ${drawer!.bottom} clears the box's top ${rect.top}`,
  ).toBeLessThanOrEqual(rect.top + 1);
});

test("SPEC-CORE-202 step 5: a tap on the box restores the page with the same load, clears the box and sends the slot's surface", async ({
  page,
}) => {
  await recordSends(page);
  await openShellPage(page, { width: 1000, query: `file=${VIDEO}&t=1` });
  const loadId = await waitForLoad(page);
  await toListing(page);
  await waitForBox(page);
  const reads = (await sends(page)).filter((sent) => isProgressRead(sent, VIDEO)).length;

  await shellSend(page, { type: "box.tap", loadId });

  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { __fixtureSearchParams?: URLSearchParams }).__fixtureSearchParams?.get("file") ?? null),
    )
    .toBe(VIDEO);
  await expect(page.locator('[data-player-slot] [data-testid="player-frame"]').first()).toBeVisible();

  const messages = await shellPosted(page);
  expect(messages.filter((message) => message.type === "media.load"), "no reload").toHaveLength(1);
  expect(
    (await sends(page)).filter((sent) => isProgressRead(sent, VIDEO)).length,
    "no resume read on Restore",
  ).toBe(reads);
  const boxTypes = messages.map((message) => message.type);
  const clearedAt = boxTypes.lastIndexOf("media.box");
  expect(messages[clearedAt], "the box's removal").toMatchObject({
    loadId,
    box: null,
    hidden: false,
  });
  expect(
    messages
      .slice(clearedAt + 1)
      .filter((message) => message.type === "media.surface" && message.geometry != null),
    "the slot's surface after the box's removal",
  ).not.toHaveLength(0);
});

test("SPEC-CORE-202 I10: a version-4 shell still unloads on leaving, asks for no box, and i does nothing", async ({
  page,
}) => {
  await openShellPage(page, { width: 1000, version: 4 });
  const loadId = await waitForLoad(page);

  const before = await page.evaluate(() => ({
    path: (window as unknown as { __fixturePathname?: string }).__fixturePathname,
    query: (window as unknown as { __fixtureSearchParams?: URLSearchParams }).__fixtureSearchParams?.toString(),
  }));
  await page.keyboard.press("i");
  await page.waitForTimeout(300);
  expect(
    await page.evaluate(() => ({
      path: (window as unknown as { __fixturePathname?: string }).__fixturePathname,
      query: (window as unknown as { __fixtureSearchParams?: URLSearchParams }).__fixtureSearchParams?.toString(),
    })),
    "i changes neither the URL nor the player",
  ).toEqual(before);

  await navigate(page, "/drive/fixture", "");
  await expect.poll(async () => (await unloadsOf(page)).length).toBe(1);
  expect((await unloadsOf(page))[0]).toMatchObject({ loadId });
  expect(await boxesOf(page), "no box in a version-4 shell").toHaveLength(0);
  await expect(page.locator("[data-mini-player-box]")).toHaveCount(0);
});

test("SPEC-CORE-202 step 9: Close ends the session, removes the box and unloads once", async ({
  page,
}) => {
  await openShellPage(page, { width: 1000 });
  const loadId = await waitForLoad(page);
  await toListing(page);
  await waitForBox(page);

  await shellSend(page, { type: "box.close", loadId });

  await expect.poll(async () => (await unloadsOf(page)).length).toBe(1);
  const messages = await shellPosted(page);
  const clearedAt = messages.map((message) => message.type).lastIndexOf("media.box");
  expect(messages[clearedAt]).toMatchObject({ loadId, box: null, hidden: false });
  expect(messages.findIndex((message) => message.type === "media.unload")).toBeGreaterThan(
    clearedAt,
  );
  expect(messages.filter((message) => message.type === "media.load"), "nothing loaded again").toHaveLength(1);
  await expect(page.locator('[data-testid="player-frame"]')).toHaveCount(0);
});
