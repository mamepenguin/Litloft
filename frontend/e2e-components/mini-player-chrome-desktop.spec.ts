/**
 * SPEC-CORE-198 §1 step 5 and the Summary: in the box, nothing the player
 * draws below its 16:9 frame is reachable or can be scrolled into view, and
 * the Close / Restore buttons rise while the pointer is over the frame — an
 * iframe included, whose events never reach the page.
 */

import { test, expect, type BrowserContext, type Page } from "@playwright/test";

import enMessages from "../src/messages-core/en.json";
import { FIXTURE_URL, serveFixture } from "./fixtureOrigin";

const strings = (enMessages as unknown as Record<string, Record<string, string>>).player;
const CLOSE_LABEL = strings.miniPlayerClose;

let run = 0;

test.beforeEach(async ({ context }) => {
  await serveFixture(context);
  // A second origin for the iframe: pointer events inside it stay there.
  await context.route("http://127.0.0.1:47391/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<!doctype html><html><body>embed</body></html>",
    }),
  );
});

async function openPage(
  page: Page,
  { iframe = false, controls = false } = {},
): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 800 });
  const params = new URLSearchParams({ arrangement: "mini-chrome", run: String(++run) });
  if (iframe) params.set("iframe", "1");
  if (controls) params.set("controls", "1");
  await page.goto(`${FIXTURE_URL}?${params}`);
  await expect(page.getByTestId("leave")).toBeVisible();
}

async function openBox(
  page: Page,
  options: { iframe?: boolean; controls?: boolean } = {},
): Promise<void> {
  await openPage(page, options);
  await page.getByTestId("leave").click();
  await expect(page.locator("[data-mini-player-box]")).toHaveCount(1);
}

/** The desktop project reports a coarse pointer here; these cases need fine. */
async function emulateFinePointer(page: Page, context: BrowserContext): Promise<void> {
  const client = await context.newCDPSession(page);
  await client.send("Emulation.setEmulatedMedia", {
    features: [
      { name: "pointer", value: "fine" },
      { name: "any-pointer", value: "fine" },
      { name: "hover", value: "hover" },
    ],
  });
}

const closeButton = (page: Page) =>
  page.getByRole("button", { name: CLOSE_LABEL, exact: true });

const closeOpacity = (page: Page) =>
  page.evaluate((label) => {
    const close = [...document.querySelectorAll("button")].find(
      (button) => button.getAttribute("aria-label") === label,
    );
    return close?.parentElement
      ? getComputedStyle(close.parentElement).opacity
      : null;
  }, CLOSE_LABEL);

test.describe("SPEC-CORE-198: what the box shows", () => {
  test("SPEC-CORE-198: Shift+Tab from Close never reaches the control below the frame and the box never scrolls", async ({
    page,
  }) => {
    await openBox(page);
    await closeButton(page).focus();
    await page.keyboard.press("Shift+Tab");

    const reading = await page.evaluate(() => ({
      activeTestId: (document.activeElement as HTMLElement | null)?.dataset.testid ?? null,
      frameScroll: document.querySelector<HTMLElement>("[data-mini-player-box]")?.scrollTop,
      playerScroll: document.querySelector<HTMLElement>('[data-testid="chrome-player"]')
        ?.scrollTop,
    }));

    expect(reading.activeTestId).not.toBe("below-frame");
    expect(reading.frameScroll).toBe(0);
    expect(reading.playerScroll).toBe(0);
  });

  test("SPEC-CORE-198: hovering the box over its iframe reveals Close and Restore", async ({
    page,
    context,
  }) => {
    await emulateFinePointer(page, context);
    await openBox(page, { iframe: true });
    // The reveal must come from hovering the box, whose `:hover` reaches an
    // iframe child, rather than from pointer events the embed swallows.
    const classes = await page.evaluate((label) => {
      const close = [...document.querySelectorAll("button")].find(
        (button) => button.getAttribute("aria-label") === label,
      );
      return {
        box: document.querySelector("[data-mini-player-box]")?.className ?? "",
        buttons: close?.parentElement?.className ?? "",
      };
    }, CLOSE_LABEL);
    expect(classes.box).toContain("group/mini");
    expect(classes.buttons).toContain("group-hover/mini:opacity-100");
    expect(classes.buttons).toContain("focus-within:opacity-100");
    expect(classes.buttons).toContain("pointer-coarse:opacity-100");

    await page.mouse.move(1, 1);
    const iframe = await page.getByTestId("player-iframe").boundingBox();
    expect(iframe).not.toBeNull();
    await page.mouse.move(
      iframe!.x + iframe!.width / 2,
      iframe!.y + iframe!.height / 2,
    );

    await expect
      .poll(() => closeOpacity(page))
      .toBe("1");
  });

  test("SPEC-CORE-198 I11: a provider iframe with no Litloft controls over it shows Close with the pointer away", async ({
    page,
    context,
  }) => {
    await emulateFinePointer(page, context);
    await openBox(page, { iframe: true });
    await page.mouse.move(1, 1);
    await expect.poll(() => closeOpacity(page)).toBe("1");
  });

  test("SPEC-CORE-198 I11: Litloft controls over the media keep Close hidden with the pointer away", async ({
    page,
    context,
  }) => {
    await emulateFinePointer(page, context);
    await openBox(page, { iframe: true, controls: true });
    await page.mouse.move(1, 1);
    await expect.poll(() => closeOpacity(page)).toBe("0");
  });
});
