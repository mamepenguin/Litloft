import { test, expect, type Page } from "@playwright/test";
import { pathToFileURL } from "node:url";

import { PAGE } from "./build-bundle";
import {
  SHEET_SNAP_FULL,
  sheetDrawerHeightPx,
  sheetTopAtSnap,
} from "../src/lib/sheetSnap";
import enMessages from "../src/messages-core/en.json";

const FIXTURE = pathToFileURL(PAGE).href;
const PHONE_HEIGHT = 714;
const SHEET = "[data-testid='mobile-inspector-sheet']";
const SURFACE = "[data-testid='mobile-inspector-surface']";
const PEEK = "[data-testid='mobile-inspector-peek']";
const SCROLLER = "[data-testid='mobile-inspector-content']";

let navigation = 0;

interface Box {
  top: number;
  bottom: number;
  left: number;
  right: number;
  width: number;
  height: number;
}

async function open(
  page: Page,
  {
    hash,
    query = "",
    width = 375,
    height = PHONE_HEIGHT,
  }: { hash: string; query?: string; width?: number; height?: number },
): Promise<void> {
  await page.setViewportSize({ width, height });
  const params = new URLSearchParams(query);
  params.set("run", String(++navigation));
  await page.goto(`${FIXTURE}?${params.toString()}#${hash}`);
  await expect(page.locator("body")).toHaveAttribute("data-ready", "1");
  await expect(page.locator("body")).toHaveAttribute("data-arrangement", hash);
}

async function rect(page: Page, selector: string): Promise<Box | null> {
  return page
    .locator(selector)
    .first()
    .evaluate((el) => {
      const r = el.getBoundingClientRect();
      return {
        top: r.top,
        bottom: r.bottom,
        left: r.left,
        right: r.right,
        width: r.width,
        height: r.height,
      };
    })
    .catch(() => null);
}

async function settleRect(page: Page, selector: string): Promise<void> {
  await expect
    .poll(
      async () => {
        const before = await rect(page, selector);
        await page.waitForTimeout(80);
        const after = await rect(page, selector);
        if (!before || !after) return "missing";
        return Math.abs(before.top - after.top) < 0.5 &&
          Math.abs(before.height - after.height) < 0.5
          ? "still"
          : "moving";
      },
      { timeout: 5000, intervals: [60] },
    )
    .toBe("still");
}

async function openMenu(
  page: Page,
  from: "peek" | "sheet",
  { addon = true }: { addon?: boolean } = {},
): Promise<void> {
  const host = page.getByTestId(
    from === "peek" ? "mobile-inspector-peek" : "mobile-inspector-sheet",
  );
  await host.getByRole("button", { name: "File actions" }).click();
  await expect(page.getByRole("menu")).toBeVisible();
  if (addon) {
    await expect(page.getByRole("menuitem", { name: "Addon action 1" })).toBeVisible();
  }
}

async function raiseSheetToHalf(page: Page): Promise<void> {
  await page
    .getByTestId("mobile-inspector-peek")
    .getByRole("button", { name: enMessages.inspector.expandSheet })
    .click();
  const sheet = page.getByTestId("mobile-inspector-sheet");
  await expect(sheet).toBeVisible();
  await expect(sheet).toHaveAttribute("data-snap", "half");
  await settleRect(page, SHEET);
}

async function dragKnobUp(page: Page, distance = 280): Promise<void> {
  const box = (await page.locator("[data-vaul-handle]").boundingBox())!;
  const x = Math.round(box.x + box.width / 2);
  const y0 = Math.round(box.y + box.height / 2);
  const cdp = await page.context().newCDPSession(page);
  const steps = 12;
  const gapMs = 20;
  const landedAt = Date.now();
  const at = (step: number) => (landedAt + step * gapMs) / 1000;
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x, y: y0 }],
    timestamp: at(0),
  });
  for (let step = 1; step <= steps; step += 1) {
    await page.waitForTimeout(gapMs);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x, y: Math.round(y0 - (distance * step) / steps) }],
      timestamp: at(step),
    });
  }
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
    timestamp: at(steps),
  });
  await cdp.detach();
  await expect(page.getByTestId("mobile-inspector-sheet")).toHaveAttribute(
    "data-snap",
    "full",
  );
  await settleRect(page, SHEET);
}

async function readSheetStation(page: Page, state: string) {
  return page.evaluate(
    ([stateName, scrollerSel, surfaceSel, peekSel]) => {
      const round = (value: number) => Math.round(value * 100) / 100;
      const scroller = document.querySelector(scrollerSel as string);
      const target = document.querySelector(
        stateName === "peek" ? (peekSel as string) : (surfaceSel as string),
      );
      const r = target?.getBoundingClientRect();
      return {
        top: r ? round(r.top) : null,
        bottom: r ? round(r.bottom) : null,
        left: r ? round(r.left) : null,
        right: r ? round(r.right) : null,
        scrollTop: scroller ? round(scroller.scrollTop) : null,
      };
    },
    [state, SCROLLER, SURFACE, PEEK],
  );
}

async function tapAt(page: Page, selector: string): Promise<void> {
  const box = (await page.locator(selector).boundingBox())!;
  expect(box).not.toBeNull();
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
}

/**
 * Not Escape: a raised sheet answers the same press and starts to leave, so
 * what is read next would depend on how far it has got.
 */
async function pressOutsideMenu(page: Page): Promise<void> {
  await page.touchscreen.tap(page.viewportSize()!.width / 2, 4);
}

/**
 * Read on the frame after the key: the sheet answers the same press and takes
 * the menu with it when it has left, which would hide a menu that did not close.
 *
 * The idle wait: a menu is drawn a task or two before the shortcut stack hears
 * of it, and a key pressed between the two is not the menu's.
 */
async function menuOnTheFrameAfterEscape(page: Page): Promise<string | undefined> {
  await page.evaluate(async () => {
    await new Promise((resolve) => requestIdleCallback(resolve));
    window.addEventListener(
      "keydown",
      () =>
        requestAnimationFrame(() => {
          const menu = document.querySelector('[role="menu"]');
          document.body.dataset.menuAfterEscape = menu ? "open" : "closed";
        }),
      { once: true, capture: true },
    );
  });
  await page.keyboard.press("Escape");
  await expect(page.locator("body")).toHaveAttribute("data-menu-after-escape", /./);
  return page.evaluate(() => document.body.dataset.menuAfterEscape);
}

interface FileKindCase {
  kind: string;
  hash: string;
  query?: string;
  title: string;
}

const FILE_KINDS: FileKindCase[] = [
  { kind: "video", hash: "inspector-video", title: "Fixture clip" },
  { kind: "audio", hash: "phone-file", query: "kind=audio", title: "Phone audio" },
  { kind: "image", hash: "phone-file", query: "kind=image", title: "Phone image" },
  { kind: "pdf", hash: "inspector-pdf", title: "Fixture report" },
  { kind: "archive", hash: "inspector-archive", title: "Fixture letters" },
  { kind: "note", hash: "phone-file", query: "kind=note", title: "Phone note" },
  { kind: "other", hash: "phone-file", query: "kind=other", title: "Phone other" },
];

async function openFilePage(
  page: Page,
  fileKind: FileKindCase,
  width: number,
): Promise<void> {
  await open(page, {
    hash: fileKind.hash,
    query: fileKind.query ?? "",
    width,
    height: PHONE_HEIGHT,
  });
  await expect(page.getByTestId("file-detail-shell")).toBeVisible();
  const strip = page.getByTestId("mobile-inspector-peek");
  await expect(strip).toBeVisible();
  await expect(strip).toContainText(fileKind.title);
  await expect(strip.locator("[inert]")).toHaveCount(0);
}

test.describe("SPEC-CORE-216 I1 every row of the open file menu is reachable without moving the sheet", () => {
  const WIDTHS = [375, 700];
  const STATES = ["peek", "half", "full"] as const;

  for (const width of WIDTHS) {
    for (const state of STATES) {
      test(`at ${width}px, sheet ${state}`, async ({ page }) => {
        await open(page, {
          hash: "phone-sheet",
          query: `state=${state}`,
          width,
          height: 420,
        });
        if (state !== "peek") {
          await settleRect(page, SHEET);
          await page.evaluate((sel) => {
            const scroller = document.querySelector<HTMLElement>(sel)!;
            scroller.scrollTop = 120;
          }, SCROLLER);
        }
        const before = await readSheetStation(page, state);

        await openMenu(page, state === "peek" ? "peek" : "sheet");
        expect(await readSheetStation(page, state)).toEqual(before);

        const rows = page.getByRole("menuitem");
        const count = await rows.count();
        expect(count).toBeGreaterThan(10);

        let maxMenuScroll = 0;
        for (let index = 0; index < count; index += 1) {
          const measured = await rows.nth(index).evaluate((el) => {
            el.scrollIntoView({ block: "nearest", inline: "nearest" });
            const r = el.getBoundingClientRect();
            const x = r.left + r.width / 2;
            const y = r.top + r.height / 2;
            const hit = document.elementFromPoint(x, y);
            const panel = el.closest<HTMLElement>('[role="menu"]');
            return {
              label: (el.textContent ?? "").trim(),
              left: r.left,
              top: r.top,
              right: r.right,
              bottom: r.bottom,
              width: window.innerWidth,
              height: window.innerHeight,
              hitIsRow: hit === el || (hit !== null && el.contains(hit)),
              menuScrollTop: panel?.scrollTop ?? 0,
            };
          });
          maxMenuScroll = Math.max(maxMenuScroll, measured.menuScrollTop);
          expect(measured.left, measured.label).toBeGreaterThanOrEqual(-1);
          expect(measured.top, measured.label).toBeGreaterThanOrEqual(-1);
          expect(measured.right, measured.label).toBeLessThanOrEqual(measured.width + 1);
          expect(measured.bottom, measured.label).toBeLessThanOrEqual(measured.height + 1);
          expect(measured.hitIsRow, measured.label).toBe(true);
        }

        expect(await readSheetStation(page, state)).toEqual(before);
        expect(maxMenuScroll).toBeGreaterThan(0);
      });
    }
  }
});

test.describe("SPEC-CORE-216 I2 opening or closing the file menu leaves the inspector scroller alone", () => {
  const WIDTHS = [375, 700];
  const STATES = ["half", "full"] as const;
  const CONTENT = ["short", "long"] as const;

  for (const width of WIDTHS) {
    for (const state of STATES) {
      for (const content of CONTENT) {
        test(`at ${width}px, sheet ${state}, ${content} content`, async ({ page }) => {
          await open(page, {
            hash: "phone-sheet",
            query: `state=${state}&player=0&content=${content}`,
            width,
            height: PHONE_HEIGHT,
          });
          await settleRect(page, SHEET);
          await page.evaluate((sel) => {
            document.querySelector<HTMLElement>(sel)!.scrollTop = 120;
          }, SCROLLER);
          const read = () =>
            page.evaluate((sel) => {
              const scroller = document.querySelector<HTMLElement>(sel)!;
              return {
                scrollHeight: scroller.scrollHeight,
                scrollTop: scroller.scrollTop,
              };
            }, SCROLLER);
          const before = await read();

          await openMenu(page, "sheet");
          expect(await read()).toEqual(before);

          await pressOutsideMenu(page);
          await expect(page.getByRole("menu")).toHaveCount(0);
          expect(await read()).toEqual(before);
        });
      }
    }
  }
});

test.describe("SPEC-CORE-216 Escape closes the open file menu over the raised sheet", () => {
  for (const width of [375, 700]) {
    for (const state of ["half", "full"]) {
      test(`at ${width}px, sheet ${state}`, async ({ page }) => {
        await open(page, {
          hash: "phone-sheet",
          query: `state=${state}&player=0`,
          width,
        });
        await settleRect(page, SHEET);
        await openMenu(page, "sheet");
        expect(await menuOnTheFrameAfterEscape(page)).toBe("closed");
      });
    }
  }
});

test.describe("SPEC-CORE-216 I3 a press outside the open file menu is swallowed", () => {
  const WIDTHS = [375, 700];
  const TARGETS = [
    { id: "strip name", state: "peek", selector: "#peek-name", outcome: "raise" },
    {
      id: "page link",
      state: "peek",
      selector: "#page-link",
      outcome: "hash",
      hash: "#page-link-clicked",
    },
    { id: "page button", state: "peek", selector: "#page-button", outcome: "click" },
    {
      id: "phone mini player",
      state: "peek",
      selector: "#mini-player",
      outcome: "hash",
      hash: "#mini-player-clicked",
    },
    { id: "sheet button", state: "full", selector: "#sheet-button", outcome: "click" },
    {
      id: "sheet link",
      state: "full",
      selector: "#sheet-link",
      outcome: "hash",
      hash: "#sheet-link-clicked",
    },
  ] as const;

  for (const target of TARGETS) {
    for (const width of WIDTHS) {
      test(`${target.id} at ${width}px`, async ({ page }) => {
        await open(page, {
          hash: "phone-sheet",
          query: `state=${target.state}`,
          width,
          height: PHONE_HEIGHT,
        });
        if (target.state !== "peek") await settleRect(page, SHEET);

        await tapAt(page, target.selector);
        if (target.outcome === "raise") {
          await expect(page.getByTestId("mobile-inspector-sheet")).toHaveAttribute(
            "data-snap",
            "half",
          );
        } else if (target.outcome === "click") {
          await expect(page.locator(target.selector)).toHaveAttribute("data-clicks", "1");
        } else {
          await expect
            .poll(() => page.evaluate(() => location.hash))
            .toBe(target.hash);
        }

        await open(page, {
          hash: "phone-sheet",
          query: `state=${target.state}`,
          width,
          height: PHONE_HEIGHT,
        });
        if (target.state !== "peek") await settleRect(page, SHEET);
        await openMenu(page, target.state === "peek" ? "peek" : "sheet");
        const hashBefore = await page.evaluate(() => location.hash);

        await tapAt(page, target.selector);
        await expect(page.getByRole("menu")).toHaveCount(0);

        if (target.outcome === "raise") {
          await expect(page.getByTestId("mobile-inspector-peek")).toBeVisible();
          await expect(page.getByTestId("mobile-inspector-sheet")).toHaveCount(0);
        } else if (target.outcome === "click") {
          await expect(page.locator(target.selector)).toHaveAttribute("data-clicks", "0");
        } else {
          expect(await page.evaluate(() => location.hash)).toBe(hashBefore);
        }
      });
    }
  }
});

test.describe("SPEC-CORE-216 I4 at 768px the file menu stays anchored to its trigger", () => {
  test("inside the trigger wrapper, with today's classes and no dim", async ({ page }) => {
    await open(page, {
      hash: "phone-sheet",
      query: "state=full&player=0",
      width: 768,
      height: PHONE_HEIGHT,
    });
    await settleRect(page, SHEET);
    await openMenu(page, "sheet");

    const info = await page.evaluate(() => {
      const trigger = document.querySelector<HTMLElement>(
        '[data-testid="mobile-inspector-sheet"] button[aria-label="File actions"]',
      )!;
      const wrapper = trigger.parentElement!;
      const menu = wrapper.querySelector<HTMLElement>('[role="menu"]')!;
      const wr = wrapper.getBoundingClientRect();
      const mr = menu.getBoundingClientRect();
      const scrim = document.querySelector<HTMLElement>("[data-dismiss-scrim]");
      return {
        descendant: wrapper.contains(menu),
        menuClass: menu.className,
        wrapper: { left: wr.left, top: wr.top, right: wr.right, bottom: wr.bottom },
        menu: { left: mr.left, top: mr.top, right: mr.right, bottom: mr.bottom },
        scrimClass: scrim?.className ?? "",
        scrimBackground: scrim ? getComputedStyle(scrim).backgroundColor : "transparent",
      };
    });

    expect(info.descendant).toBe(true);
    const tokens = info.menuClass.split(/\s+/).filter(Boolean);
    for (const token of [
      "absolute",
      "z-30",
      "w-40",
      "overflow-hidden",
      "rounded-2xl",
      "border",
      "border-bg-border",
      "bg-bg-card",
      "shadow-lg",
    ]) {
      expect(tokens).toContain(token);
    }
    const opensUp = tokens.includes("bottom-full");
    expect(tokens.includes("top-full")).toBe(!opensUp);
    expect(tokens).toContain(opensUp ? "mb-1" : "mt-1");
    const alignsLeft = tokens.includes("left-0");
    expect(tokens.includes("right-0")).toBe(!alignsLeft);

    if (alignsLeft) {
      expect(Math.abs(info.menu.left - info.wrapper.left)).toBeLessThanOrEqual(1);
    } else {
      expect(Math.abs(info.menu.right - info.wrapper.right)).toBeLessThanOrEqual(1);
    }
    if (opensUp) {
      expect(Math.abs(info.wrapper.top - info.menu.bottom - 4)).toBeLessThanOrEqual(1.5);
    } else {
      expect(Math.abs(info.menu.top - info.wrapper.bottom - 4)).toBeLessThanOrEqual(1.5);
    }

    expect(info.scrimClass).not.toContain("bg-black/30");
    expect(["rgba(0, 0, 0, 0)", "transparent"]).toContain(info.scrimBackground);
  });
});

test.describe("SPEC-CORE-217 I6 the resting strip's Edit raises the sheet", () => {
  const WIDTHS = [375, 700];
  for (const fileKind of FILE_KINDS) {
    for (const width of WIDTHS) {
      test(`${fileKind.kind} at ${width}px`, async ({ page }) => {
        await openFilePage(page, fileKind, width);
        const strip = page.getByTestId("mobile-inspector-peek");
        await strip.getByRole("button", { name: "File actions" }).click();
        await expect(page.getByRole("menu")).toBeVisible();
        await page.getByRole("menuitem", { name: "Edit" }).click();

        const sheet = page.getByTestId("mobile-inspector-sheet");
        await expect(sheet).toBeVisible();
        await expect(sheet).toHaveAttribute("data-snap", "half");
        await settleRect(page, SHEET);

        const input = sheet.locator('input[type="text"]').first();
        await expect(input).toBeVisible();
        await expect(input).toHaveValue(fileKind.title);
        const box = (await input.boundingBox())!;
        const viewport = page.viewportSize()!;
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
      });
    }
  }

  for (const fileKind of FILE_KINDS) {
    test(`another row from the strip leaves the sheet at peek (${fileKind.kind})`, async ({
      page,
    }) => {
      await openFilePage(page, fileKind, 375);
      const strip = page.getByTestId("mobile-inspector-peek");
      await strip.getByRole("button", { name: "File actions" }).click();
      await expect(page.getByRole("menu")).toBeVisible();
      await page.getByRole("menuitem", { name: "Copy ID", exact: true }).click();

      await expect(page.getByRole("menu")).toHaveCount(0);
      await expect(page.getByTestId("mobile-inspector-peek")).toBeVisible();
      await expect(page.getByTestId("mobile-inspector-sheet")).toHaveCount(0);
    });
  }

  test("shows the title after Find was closed with another tab remembered", async ({
    page,
  }) => {
    const pdf = FILE_KINDS.find((entry) => entry.kind === "pdf")!;
    await openFilePage(page, pdf, 375);
    await raiseSheetToHalf(page);
    const sheet = page.getByTestId("mobile-inspector-sheet");
    await sheet.getByRole("tab", { name: "Pages" }).click();
    await expect(sheet.getByRole("tab", { name: "Pages" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);

    await page.getByRole("button", { name: enMessages.find.button }).click();
    await expect(sheet).toBeVisible();
    await page.getByRole("button", { name: enMessages.find.close }).click();
    await expect(sheet).toHaveCount(0);

    const strip = page.getByTestId("mobile-inspector-peek");
    await strip.getByRole("button", { name: "File actions" }).click();
    await page.getByRole("menuitem", { name: "Edit" }).click();
    await expect(sheet).toHaveAttribute("data-snap", "half");
    await settleRect(page, SHEET);
    const input = sheet.locator('input[type="text"]').first();
    await expect(input).toBeVisible();
    await expect(input).toHaveValue(pdf.title);
  });
});

test.describe("SPEC-CORE-217 I7 Edit in a raised sheet", () => {
  const STATES = [
    { state: "half", raise: async (page: Page) => raiseSheetToHalf(page) },
    {
      state: "full",
      raise: async (page: Page) => {
        await raiseSheetToHalf(page);
        await dragKnobUp(page);
      },
    },
  ] as const;

  for (const { state, raise } of STATES) {
    test(`keeps the sheet at ${state}`, async ({ page }) => {
      await openFilePage(page, FILE_KINDS[0], 375);
      await raise(page);

      const sheet = page.getByTestId("mobile-inspector-sheet");
      await expect(sheet).toHaveAttribute("data-snap", state);
      await openMenu(page, "sheet", { addon: false });
      await page.getByRole("menuitem", { name: "Edit" }).click();

      await expect(sheet).toHaveAttribute("data-snap", state);
      const input = sheet.locator('input[type="text"]').first();
      await expect(input).toBeVisible();
      await expect(input).toHaveValue(FILE_KINDS[0].title);
    });
  }

  test("keeps typed text after lowering the sheet and choosing Edit again", async ({
    page,
  }) => {
    await openFilePage(page, FILE_KINDS[0], 375);
    await raiseSheetToHalf(page);

    const sheet = page.getByTestId("mobile-inspector-sheet");
    await openMenu(page, "sheet", { addon: false });
    await page.getByRole("menuitem", { name: "Edit" }).click();
    const input = sheet.locator('input[type="text"]').first();
    await expect(input).toBeVisible();
    await input.fill("Edited title");
    await input.blur();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("mobile-inspector-peek")).toBeVisible();
    await expect(page.getByTestId("mobile-inspector-sheet")).toHaveCount(0);

    const strip = page.getByTestId("mobile-inspector-peek");
    await strip.getByRole("button", { name: "File actions" }).click();
    await expect(page.getByRole("menu")).toBeVisible();
    await page.getByRole("menuitem", { name: "Edit" }).click();

    await expect(page.getByTestId("mobile-inspector-sheet")).toBeVisible();
    await expect(page.getByTestId("mobile-inspector-sheet")).toHaveAttribute(
      "data-snap",
      "half",
    );
    const title = page
      .getByTestId("mobile-inspector-sheet")
      .locator('input[type="text"]')
      .first();
    await expect(title).toBeVisible();
    await expect(title).toHaveValue("Edited title");
  });
});

async function expectDrawerStillThroughKeyboard(page: Page): Promise<void> {
  const result = await page.evaluate(async () => {
    const drawer = document.querySelector<HTMLElement>(
      '[data-testid="mobile-inspector-sheet"]',
    )!;
    const read = () => {
      const style = getComputedStyle(drawer);
      return {
        height: style.height,
        bottom: style.bottom,
        transform: style.transform,
      };
    };
    const wait = async () => {
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
      await new Promise<void>((resolve) => setTimeout(resolve, 120));
    };

    const before = read();
    const clientBefore = document.documentElement.clientHeight;
    const vv = window.visualViewport!;
    const ownInner = Object.getOwnPropertyDescriptor(window, "innerHeight");
    const ownHeight = Object.getOwnPropertyDescriptor(vv, "height");

    Object.defineProperty(window, "innerHeight", {
      configurable: true,
      get: () => 422,
    });
    Object.defineProperty(vv, "height", {
      configurable: true,
      get: () => 377,
    });
    vv.dispatchEvent(new Event("resize"));
    await wait();
    const during = read();
    const clientDuring = document.documentElement.clientHeight;

    if (ownInner) Object.defineProperty(window, "innerHeight", ownInner);
    else delete (window as unknown as { innerHeight?: number }).innerHeight;
    if (ownHeight) Object.defineProperty(vv, "height", ownHeight);
    else delete (vv as unknown as { height?: number }).height;
    vv.dispatchEvent(new Event("resize"));
    await wait();
    const after = read();

    return { before, during, after, clientBefore, clientDuring };
  });

  expect(result.clientBefore).toBe(PHONE_HEIGHT);
  expect(result.clientDuring).toBe(PHONE_HEIGHT);
  expect(result.during).toEqual(result.before);
  expect(result.after).toEqual(result.before);
}

test.describe("SPEC-CORE-218 I8 a visual viewport resize while an input is focused leaves the drawer alone", () => {
  const COMBOS = [
    { state: "half", player: true },
    { state: "half", player: false },
    { state: "full", player: true },
    { state: "full", player: false },
  ] as const;

  for (const { state, player } of COMBOS) {
    test(`sheet ${state}, ${player ? "with" : "without"} a player`, async ({ page }) => {
      await open(page, {
        hash: "phone-sheet",
        query: `state=${state}&editing=1&player=${player ? 1 : 0}`,
        width: 375,
        height: PHONE_HEIGHT,
      });
      await settleRect(page, SHEET);
      const input = page
        .getByTestId("mobile-inspector-sheet")
        .locator('input[type="text"]')
        .first();
      await expect(input).toBeVisible();
      await input.focus();
      await expect(input).toBeFocused();

      await expectDrawerStillThroughKeyboard(page);
    });
  }

  test("on a video's own file page, at half", async ({ page }) => {
    await openFilePage(page, FILE_KINDS[0], 375);
    await raiseSheetToHalf(page);
    await openMenu(page, "sheet", { addon: false });
    await page.getByRole("menuitem", { name: "Edit" }).click();
    const input = page
      .getByTestId("mobile-inspector-sheet")
      .locator('input[type="text"]')
      .first();
    await input.focus();
    await expect(input).toBeFocused();
    await settleRect(page, SHEET);

    await expectDrawerStillThroughKeyboard(page);
  });
});

test.describe("SPEC-CORE-218 I9 a real viewport height change resizes and repositions the drawer", () => {
  const STATES = ["half", "full"] as const;

  for (const state of STATES) {
    test(`sheet ${state}`, async ({ page }) => {
      await open(page, {
        hash: "phone-sheet",
        query: `state=${state}&player=0`,
        width: 375,
        height: PHONE_HEIGHT,
      });
      await settleRect(page, SHEET);
      const snap = state === "full" ? SHEET_SNAP_FULL : 0.5;
      const nextHeight = 520;
      await page.setViewportSize({ width: 375, height: nextHeight });

      const read = () =>
        page.getByTestId("mobile-inspector-sheet").evaluate((el) => {
          const r = el.getBoundingClientRect();
          return {
            height: r.height,
            top: r.top,
            styleHeight: parseFloat(getComputedStyle(el).height),
          };
        });
      const expectedHeight = sheetDrawerHeightPx(nextHeight);
      const expectedTop = sheetTopAtSnap(nextHeight, snap);

      await expect
        .poll(
          async () => {
            const now = await read();
            return Math.abs(now.styleHeight - expectedHeight) <= 1 &&
              Math.abs(now.top - expectedTop) <= 1
              ? "placed"
              : "moving";
          },
          { timeout: 5000 },
        )
        .toBe("placed");

      const placed = await read();
      expect(Math.abs(placed.height - expectedHeight)).toBeLessThanOrEqual(1.5);
      expect(Math.abs(placed.styleHeight - expectedHeight)).toBeLessThanOrEqual(1.5);
      expect(Math.abs(placed.top - expectedTop)).toBeLessThanOrEqual(1.5);
    });
  }
});

test.describe("SPEC-CORE-216 I12 a failed menu action's message stays wholly on screen", () => {
  const WIDTHS = [375, 700];
  const STATES = ["peek", "half"] as const;
  const ACTIONS = [
    {
      id: "rename",
      message: "Failed to rename",
      trigger: async (page: Page) => {
        await page.getByRole("menuitem", { name: "Rename" }).click();
        await page.getByPlaceholder("New name").fill("renamed.mp4");
        await page.getByRole("button", { name: "Change" }).click();
      },
    },
    {
      id: "move",
      message: "Failed to move",
      trigger: async (page: Page) => {
        await page.getByRole("menuitem", { name: "Move", exact: true }).click();
        await page.getByRole("button", { name: "Move here" }).click();
      },
    },
    {
      id: "trash",
      message: "Failed to delete",
      trigger: async (page: Page) => {
        await page.getByRole("menuitem", { name: "Move to Trash" }).click();
        await expect(page.getByRole("button", { name: "Move to Trash" })).toBeVisible();
        await page.getByRole("button", { name: "Move to Trash" }).click();
      },
    },
  ] as const;

  for (const width of WIDTHS) {
    for (const state of STATES) {
      for (const action of ACTIONS) {
        test(`${action.id} from ${state} at ${width}px`, async ({ page }) => {
          await open(page, {
            hash: "phone-sheet",
            query: `state=${state}`,
            width,
            height: PHONE_HEIGHT,
          });
          if (state !== "peek") await settleRect(page, SHEET);
          await openMenu(page, state === "peek" ? "peek" : "sheet");
          await action.trigger(page);

          const message = page.getByText(action.message, { exact: true });
          await expect(message).toBeVisible();
          await page.getByRole("button", { name: "Cancel" }).click();
          await expect(message).toBeVisible();
          const box = (await message.boundingBox())!;
          expect(box).not.toBeNull();
          const viewport = page.viewportSize()!;
          expect(box.x).toBeGreaterThanOrEqual(-0.5);
          expect(box.y).toBeGreaterThanOrEqual(-0.5);
          expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 0.5);
          expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 0.5);
        });
      }
    }
  }

  test("shows above the strip's button over a home indicator", async ({ page }) => {
    await open(page, { hash: "phone-sheet", query: "state=peek", width: 375 });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setSafeAreaInsetsOverride", {
      insets: { bottom: 34 },
    });
    await expect
      .poll(async () => (await rect(page, PEEK))?.height)
      .toBeGreaterThan(85);

    await openMenu(page, "peek");
    await ACTIONS[0].trigger(page);
    const message = page.getByText(ACTIONS[0].message, { exact: true });
    await expect(message).toBeVisible();
    const box = (await message.boundingBox())!;
    const button = (await page
      .getByTestId("mobile-inspector-peek")
      .getByRole("button", { name: "File actions" })
      .boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(button.y);
  });

  for (const width of [320, 375, 700]) {
    for (const state of [...STATES, "full"] as const) {
      test(`a refusal that names a file fits from ${state} at ${width}px`, async ({
        page,
      }) => {
        await open(page, {
          hash: "phone-sheet",
          query: `state=${state}&refusal=subtitle`,
          width,
        });
        if (state !== "peek") await settleRect(page, SHEET);
        await openMenu(page, state === "peek" ? "peek" : "sheet");
        await ACTIONS[1].trigger(page);

        const message = page.getByText("Fixture clip with a long name.en.vtt");
        await expect(message).toBeVisible();
        const box = (await message.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
        expect(box.y + box.height).toBeLessThanOrEqual(PHONE_HEIGHT);
        expect(
          await message.evaluate((el) => el.scrollWidth <= el.clientWidth),
        ).toBe(true);
      });
    }
  }
});
