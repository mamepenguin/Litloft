/**
 * SPEC-CORE-213 — the press tracker and the variants it drives, in a real
 * browser at the phone width, where `(hover: hover)` is false.
 *
 * Touches are synthetic `PointerEvent`s dispatched inside the page, so every
 * event and the frames after it are read in one run of the event loop and
 * the suite needs no touch emulation.
 */

import { test, expect, type Page } from "@playwright/test";
import { pathToFileURL } from "node:url";

import { PAGE } from "./build-bundle";

const FIXTURE = pathToFileURL(PAGE).href;

const HOVER_BG = "rgb(10, 20, 30)";
const BASE_BG = "rgb(200, 200, 200)";
const ACTIVE_BG = "rgb(40, 50, 60)";
const GROUP_TEXT = "rgb(200, 0, 0)";

/** One frame at 60 Hz, what a sample can be late by. */
const FRAME_MS = 17;

let navigation = 0;

interface Sample {
  t: number;
  pressed: boolean;
  bg: string;
}

declare global {
  interface Window {
    __el: (id: string) => HTMLElement;
    __pe: (
      target: Element,
      type: string,
      init?: { dx?: number; dy?: number; pointerType?: string; isPrimary?: boolean; pointerId?: number },
    ) => PointerEvent;
    __frame: () => Promise<number>;
    __wait: (ms: number) => Promise<void>;
    __sample: (id: string, ms: number) => Promise<Sample[]>;
    __marked: () => string[];
    __clicks: number;
  }
}

function helpers(): void {
  window.__el = (id) => {
    const el = document.getElementById(id);
    if (!el) throw new Error(`no #${id}`);
    return el;
  };
  const origins = new WeakMap<Element, { x: number; y: number }>();
  window.__pe = (target, type, init = {}) => {
    let origin = origins.get(target);
    if (!origin || type === "pointerdown") {
      const r = target.getBoundingClientRect();
      origin = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      origins.set(target, origin);
    }
    const event = new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      composed: true,
      clientX: origin.x + (init.dx ?? 0),
      clientY: origin.y + (init.dy ?? 0),
      pointerType: init.pointerType ?? "touch",
      isPrimary: init.isPrimary ?? true,
      pointerId: init.pointerId ?? 1,
      button: type === "pointermove" ? -1 : 0,
      buttons: type === "pointerup" || type === "pointercancel" ? 0 : 1,
    });
    target.dispatchEvent(event);
    return event;
  };
  window.__frame = () => new Promise((r) => requestAnimationFrame(() => r(performance.now())));
  window.__wait = (ms) => new Promise((r) => setTimeout(r, ms));
  window.__sample = async (id, ms) => {
    const el = window.__el(id);
    const start = performance.now();
    const out: Sample[] = [];
    while (performance.now() - start < ms) {
      await window.__frame();
      out.push({
        t: performance.now() - start,
        pressed: el.hasAttribute("data-pressed"),
        bg: getComputedStyle(el).backgroundColor,
      });
    }
    return out;
  };
  window.__marked = () =>
    [...document.querySelectorAll("[data-pressed]")].map((e) => e.id || e.tagName.toLowerCase());
  window.__clicks = 0;
}

async function open(page: Page): Promise<void> {
  await page.addInitScript(helpers);
  await page.goto(`${FIXTURE}?run=${++navigation}#press-surface`);
  await expect(page.locator("body")).toHaveAttribute("data-arrangement", "press-surface");
  await expect(page.locator("#btn")).toBeVisible();
}

/** Holds a touch on `#id` and samples it every frame for `ms`. */
function holdAndSample(page: Page, id: string, ms: number): Promise<Sample[]> {
  return page.evaluate(
    async ({ id, ms }) => {
      const el = window.__el(id);
      window.__pe(el, "pointerdown");
      const frames = await window.__sample(id, ms);
      window.__pe(el, "pointerup");
      return frames;
    },
    { id, ms },
  );
}

test.describe("SPEC-CORE-213 I1 a held press shows the hover look after 80 ms", () => {
  test("a touch held still is plain before 80 ms and carries data-pressed and its hover background from about 80 ms on", async ({
    page,
  }) => {
    await open(page);
    const frames = await holdAndSample(page, "btn", 250);

    const early = frames.filter((f) => f.t < 60);
    expect(early.length).toBeGreaterThan(0);
    for (const f of early) {
      expect(f.pressed, `t=${f.t.toFixed(0)}`).toBe(false);
      expect(f.bg, `t=${f.t.toFixed(0)}`).toBe(BASE_BG);
    }
    const first = frames.findIndex((f) => f.pressed);
    expect(first, "the press was never shown").toBeGreaterThanOrEqual(0);
    expect(frames[first].t).toBeGreaterThanOrEqual(80 - FRAME_MS);
    expect(frames[first].t).toBeLessThanOrEqual(80 + 2 * FRAME_MS);
    for (const f of frames.slice(first)) {
      expect(f.pressed).toBe(true);
      expect(f.bg).toBe(HOVER_BG);
    }
  });

  test("a pen is a finger: a held pen press shows the hover look too", async ({ page }) => {
    await open(page);
    const shown = await page.evaluate(async () => {
      const el = window.__el("btn");
      window.__pe(el, "pointerdown", { pointerType: "pen" });
      await window.__wait(150);
      const result = {
        pressed: el.hasAttribute("data-pressed"),
        bg: getComputedStyle(el).backgroundColor,
        input: document.documentElement.getAttribute("data-input"),
      };
      window.__pe(el, "pointerup", { pointerType: "pen" });
      return result;
    });
    expect(shown).toEqual({ pressed: true, bg: HOVER_BG, input: "touch" });
  });

  test("marks the target and each ancestor up to body, and nothing else", async ({ page }) => {
    await open(page);
    const marked = await page.evaluate(async () => {
      const el = window.__el("btn");
      window.__pe(el, "pointerdown");
      await window.__wait(150);
      const chain: string[] = [];
      for (let n: Element | null = el; n && n !== document.documentElement; n = n.parentElement) {
        chain.push(n.id || n.tagName.toLowerCase());
      }
      const result = {
        chainAllMarked: chain.every((id) => {
          const n = id === "body" ? document.body : document.getElementById(id) ?? null;
          return n === null || n.hasAttribute("data-pressed");
        }),
        bodyMarked: document.body.hasAttribute("data-pressed"),
        htmlMarked: document.documentElement.hasAttribute("data-pressed"),
        siblingMarked: window.__el("sibling").hasAttribute("data-pressed"),
        count: document.querySelectorAll("[data-pressed]").length,
        expected: (() => {
          let c = 0;
          for (let n: Element | null = el; n && n !== document.documentElement; n = n.parentElement) c++;
          return c;
        })(),
      };
      window.__pe(el, "pointerup");
      return result;
    });
    expect(marked.chainAllMarked).toBe(true);
    expect(marked.bodyMarked).toBe(true);
    expect(marked.htmlMarked).toBe(false);
    expect(marked.siblingMarked).toBe(false);
    expect(marked.count).toBe(marked.expected);
  });

  test("a move of exactly 10 px before 80 ms still shows the press; 11 px cancels it for the rest of the touch", async ({
    page,
  }) => {
    await open(page);
    const result = await page.evaluate(async () => {
      const el = window.__el("btn");
      window.__pe(el, "pointerdown");
      await window.__wait(20);
      window.__pe(el, "pointermove", { dx: 6, dy: 8 });
      await window.__wait(150);
      const tenShown = el.hasAttribute("data-pressed");
      window.__pe(el, "pointerup", { dx: 6, dy: 8 });
      await window.__wait(250);

      window.__pe(el, "pointerdown");
      await window.__wait(20);
      window.__pe(el, "pointermove", { dx: 11 });
      window.__pe(el, "pointermove", { dx: 0 });
      const frames = await window.__sample("btn", 150);
      window.__pe(el, "pointerup");
      const afterUp = await window.__sample("btn", 150);
      return { tenShown, elevenEver: [...frames, ...afterUp].some((f) => f.pressed || f.bg !== "rgb(200, 200, 200)") };
    });
    expect(result.tenShown).toBe(true);
    expect(result.elevenEver).toBe(false);
  });

  test("a pointercancel before 80 ms shows nothing in any frame of the touch, and the release after it shows nothing", async ({
    page,
  }) => {
    await open(page);
    const result = await page.evaluate(async () => {
      const el = window.__el("btn");
      window.__pe(el, "pointerdown");
      await window.__wait(150);
      const controlShown = el.hasAttribute("data-pressed");
      window.__pe(el, "pointerup");
      await window.__wait(250);

      window.__pe(el, "pointerdown");
      await window.__wait(20);
      window.__pe(el, "pointercancel");
      const frames = await window.__sample("btn", 150);
      window.__pe(el, "pointerup");
      const afterUp = await window.__sample("btn", 150);
      return { controlShown, ever: [...frames, ...afterUp].some((f) => f.pressed) };
    });
    expect(result.controlShown).toBe(true);
    expect(result.ever).toBe(false);
  });

  test("a scroll of a scroller containing the target before 80 ms cancels the press; so does a document scroll", async ({
    page,
  }) => {
    await open(page);
    const result = await page.evaluate(async () => {
      const row = window.__el("row");
      const scroller = window.__el("scroller");
      window.__pe(row, "pointerdown");
      await window.__wait(150);
      const controlShown = row.hasAttribute("data-pressed");
      window.__pe(row, "pointerup");
      await window.__wait(250);

      window.__pe(row, "pointerdown");
      await window.__wait(20);
      scroller.scrollTop = 30;
      const inner = await window.__sample("row", 200);
      window.__pe(row, "pointerup");
      const innerAfter = await window.__sample("row", 150);
      scroller.scrollTop = 0;
      await window.__wait(50);

      const btn = window.__el("btn");
      window.__pe(btn, "pointerdown");
      await window.__wait(20);
      window.scrollBy(0, 40);
      const doc = await window.__sample("btn", 200);
      window.__pe(btn, "pointerup");
      window.scrollTo(0, 0);
      return {
        controlShown,
        inner: [...inner, ...innerAfter].some((f) => f.pressed || f.bg !== "rgb(200, 200, 200)"),
        doc: doc.some((f) => f.pressed),
      };
    });
    expect(result.controlShown).toBe(true);
    expect(result.inner).toBe(false);
    expect(result.doc).toBe(false);
  });

  test("a scroll of an unrelated scroller neither cancels a pending press nor removes a shown one", async ({ page }) => {
    await open(page);
    const result = await page.evaluate(async () => {
      const row = window.__el("row");
      const other = window.__el("other");
      window.__pe(row, "pointerdown");
      await window.__wait(20);
      other.scrollTop = 30;
      await window.__wait(130);
      const shownDespitePendingScroll = row.hasAttribute("data-pressed");
      other.scrollTop = 60;
      await window.__wait(50);
      const keptAfterShownScroll = row.hasAttribute("data-pressed");
      window.__pe(row, "pointerup");
      return { shownDespitePendingScroll, keptAfterShownScroll };
    });
    expect(result).toEqual({ shownDespitePendingScroll: true, keptAfterShownScroll: true });
  });
});

test.describe("SPEC-CORE-213 I2 a quick tap flashes, and every ending removes the press", () => {
  test("a touch released at 30 ms shows the hover background from the release for 100 ms, and the click runs once, not prevented", async ({
    page,
  }) => {
    await open(page);
    const result = await page.evaluate(async () => {
      const el = window.__el("btn");
      const down = window.__pe(el, "pointerdown");
      await window.__wait(30);
      const up = window.__pe(el, "pointerup");
      const click = new MouseEvent("click", { bubbles: true, cancelable: true });
      el.dispatchEvent(click);
      const at = performance.now();
      const frames: Array<{ t: number; pressed: boolean; bg: string }> = [];
      while (performance.now() - at < 220) {
        await window.__frame();
        frames.push({
          t: performance.now() - at,
          pressed: el.hasAttribute("data-pressed"),
          bg: getComputedStyle(el).backgroundColor,
        });
      }
      return {
        frames,
        clicks: window.__clicks,
        prevented: down.defaultPrevented || up.defaultPrevented || click.defaultPrevented,
      };
    });
    expect(result.clicks).toBe(1);
    expect(result.prevented).toBe(false);
    const during = result.frames.filter((f) => f.t <= 100 - FRAME_MS);
    expect(during.length).toBeGreaterThan(0);
    for (const f of during) {
      expect(f.pressed, `t=${f.t.toFixed(0)}`).toBe(true);
      expect(f.bg, `t=${f.t.toFixed(0)}`).toBe(HOVER_BG);
    }
    for (const f of result.frames.filter((f) => f.t >= 100 + FRAME_MS)) {
      expect(f.pressed, `t=${f.t.toFixed(0)}`).toBe(false);
    }
  });

  test("a shown press stays wherever the pointer moves, and pointerup removes it", async ({ page }) => {
    await open(page);
    const result = await page.evaluate(async () => {
      const el = window.__el("btn");
      window.__pe(el, "pointerdown");
      await window.__wait(150);
      window.__pe(el, "pointermove", { dx: 80, dy: 120 });
      await window.__wait(50);
      const kept = el.hasAttribute("data-pressed");
      window.__pe(el, "pointerup", { dx: 80, dy: 120 });
      await window.__frame();
      return { kept, after: window.__marked() };
    });
    expect(result).toEqual({ kept: true, after: [] });
  });

  for (const ending of ["pointercancel", "containing scroll", "visibilitychange", "pagehide"] as const) {
    test(`a shown press is removed from every element by ${ending}`, async ({ page }) => {
      await open(page);
      const result = await page.evaluate(async (ending) => {
        const row = window.__el("row");
        window.__pe(row, "pointerdown");
        await window.__wait(150);
        const shown = row.hasAttribute("data-pressed");
        if (ending === "pointercancel") window.__pe(row, "pointercancel");
        if (ending === "containing scroll") window.__el("scroller").scrollTop = 40;
        if (ending === "visibilitychange") {
          Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
          Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
          document.dispatchEvent(new Event("visibilitychange"));
        }
        if (ending === "pagehide") window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
        await window.__wait(60);
        return { shown, after: window.__marked() };
      }, ending);
      expect(result).toEqual({ shown: true, after: [] });
    });
  }

  test("a hidden page cancels a pending press", async ({ page }) => {
    await open(page);
    const ever = await page.evaluate(async () => {
      const el = window.__el("btn");
      window.__pe(el, "pointerdown");
      await window.__wait(150);
      const control = el.hasAttribute("data-pressed");
      window.__pe(el, "pointerup");
      await window.__wait(250);

      window.__pe(el, "pointerdown");
      await window.__wait(20);
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
      document.dispatchEvent(new Event("visibilitychange"));
      const frames = await window.__sample("btn", 150);
      return { control, ever: frames.some((f) => f.pressed) };
    });
    expect(ever).toEqual({ control: true, ever: false });
  });

  test("a second finger cancels a pending press and removes a shown one", async ({ page }) => {
    await open(page);
    const result = await page.evaluate(async () => {
      const el = window.__el("btn");
      const other = window.__el("fade");
      window.__pe(el, "pointerdown");
      await window.__wait(20);
      window.__pe(other, "pointerdown", { pointerId: 2, isPrimary: false });
      const pending = await window.__sample("btn", 150);
      window.__pe(other, "pointerup", { pointerId: 2, isPrimary: false });
      window.__pe(el, "pointerup");
      await window.__wait(250);

      window.__pe(el, "pointerdown");
      await window.__wait(150);
      const shown = el.hasAttribute("data-pressed");
      window.__pe(other, "pointerdown", { pointerId: 2, isPrimary: false });
      await window.__frame();
      const afterSecond = window.__marked();
      window.__pe(other, "pointerup", { pointerId: 2, isPrimary: false });
      window.__pe(el, "pointerup");
      return { pendingEver: pending.some((f) => f.pressed), shown, afterSecond };
    });
    expect(result).toEqual({ pendingEver: false, shown: true, afterSecond: [] });
  });

  test("a new touch removes the old press at once and shows its own only after its own 80 ms", async ({ page }) => {
    await open(page);
    const result = await page.evaluate(async () => {
      const a = window.__el("btn");
      const b = window.__el("fade");
      window.__pe(a, "pointerdown", { pointerId: 1 });
      await window.__wait(150);
      const aShown = a.hasAttribute("data-pressed");
      window.__pe(b, "pointerdown", { pointerId: 3 });
      const aAfter = a.hasAttribute("data-pressed");
      const bAtOnce = b.hasAttribute("data-pressed");
      await window.__wait(150);
      const bLater = b.hasAttribute("data-pressed");
      const marked = window.__marked();
      window.__pe(b, "pointerup", { pointerId: 3 });
      return { aShown, aAfter, bAtOnce, bLater, aMarkedLater: marked.includes("btn") };
    });
    expect(result).toEqual({ aShown: true, aAfter: false, bAtOnce: false, bLater: true, aMarkedLater: false });
  });

  test("a flash is removed at once by a new touch, which shows its own press only after 80 ms, and at once by a second finger", async ({
    page,
  }) => {
    await open(page);
    const result = await page.evaluate(async () => {
      const a = window.__el("btn");
      const b = window.__el("fade");
      window.__pe(a, "pointerdown");
      await window.__wait(30);
      window.__pe(a, "pointerup");
      await window.__frame();
      const flashing = a.hasAttribute("data-pressed");
      window.__pe(b, "pointerdown", { pointerId: 2 });
      const afterNewTouch = window.__marked();
      await window.__wait(150);
      const newShown = b.hasAttribute("data-pressed");
      window.__pe(b, "pointerup", { pointerId: 2 });
      await window.__wait(250);

      window.__pe(a, "pointerdown");
      await window.__wait(30);
      window.__pe(a, "pointerup");
      await window.__frame();
      const flashingAgain = a.hasAttribute("data-pressed");
      window.__pe(b, "pointerdown", { pointerId: 4, isPrimary: false });
      const afterSecondFinger = window.__marked();
      window.__pe(b, "pointerup", { pointerId: 4, isPrimary: false });
      return { flashing, afterNewTouch, newShown, flashingAgain, afterSecondFinger };
    });
    expect(result).toEqual({
      flashing: true,
      afterNewTouch: [],
      newShown: true,
      flashingAgain: true,
      afterSecondFinger: [],
    });
  });

  test("a press is seen even when the target stops the pointerdown from propagating", async ({ page }) => {
    await open(page);
    const shown = await page.evaluate(async () => {
      const el = window.__el("btn");
      const stop = (e: Event) => e.stopPropagation();
      el.addEventListener("pointerdown", stop);
      el.parentElement!.addEventListener("pointerdown", stop, { capture: true });
      window.__pe(el, "pointerdown");
      await window.__wait(150);
      const pressed = el.hasAttribute("data-pressed");
      window.__pe(el, "pointerup");
      el.removeEventListener("pointerdown", stop);
      el.parentElement!.removeEventListener("pointerdown", stop, { capture: true });
      return pressed;
    });
    expect(shown).toBe(true);
  });

  test("the removal reaches elements that left the document while pressed", async ({ page }) => {
    await open(page);
    const result = await page.evaluate(async () => {
      const el = window.__el("btn");
      const wrap = window.__el("wrap");
      window.__pe(el, "pointerdown");
      await window.__wait(150);
      const shown = el.hasAttribute("data-pressed") && wrap.hasAttribute("data-pressed");
      wrap.remove();
      window.__pe(document.body, "pointerup");
      el.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerType: "touch", pointerId: 1, isPrimary: true }));
      await window.__wait(150);
      return {
        shown,
        detached: el.hasAttribute("data-pressed") || wrap.hasAttribute("data-pressed"),
        inDocument: window.__marked(),
      };
    });
    expect(result).toEqual({ shown: true, detached: false, inDocument: [] });
  });

  for (const id of ["ce-target", "cm-target", "ign-target"]) {
    test(`a press inside an ignored container (#${id}) marks no element, while a press on a plain button does`, async ({
      page,
    }) => {
      await open(page);
      const result = await page.evaluate(async (id) => {
        const control = window.__el("btn");
        window.__pe(control, "pointerdown");
        await window.__wait(150);
        const controlShown = control.hasAttribute("data-pressed");
        window.__pe(control, "pointerup");
        await window.__wait(250);

        const el = window.__el(id);
        window.__pe(el, "pointerdown");
        await window.__wait(150);
        const marked = window.__marked();
        window.__pe(el, "pointerup");
        await window.__wait(150);
        return { controlShown, marked, afterTap: window.__marked() };
      }, id);
      expect(result).toEqual({ controlShown: true, marked: [], afterTap: [] });
    });
  }

  test("a mouse pointerdown marks nothing and takes data-input off <html>", async ({ page }) => {
    await open(page);
    const result = await page.evaluate(async () => {
      const el = window.__el("btn");
      window.__pe(el, "pointerdown");
      const inputAfterTouch = document.documentElement.getAttribute("data-input");
      await window.__wait(150);
      window.__pe(el, "pointerup");
      await window.__wait(250);

      window.__pe(el, "pointerdown", { pointerType: "mouse" });
      const inputAfterMouse = document.documentElement.getAttribute("data-input");
      await window.__wait(150);
      const marked = window.__marked();
      window.__pe(el, "pointerup", { pointerType: "mouse" });
      return { inputAfterTouch, inputAfterMouse, marked };
    });
    expect(result).toEqual({ inputAfterTouch: "touch", inputAfterMouse: null, marked: [] });
  });
});

test.describe("SPEC-CORE-213 §1 which looks a press shows", () => {
  test("the active variant, enabled:hover on an enabled button only, and group-hover colours apply to a press", async ({
    page,
  }) => {
    await open(page);
    const read = (id: string, prop: "backgroundColor" | "color", target = id) =>
      page.evaluate(
        async ({ id, prop, target }) => {
          const el = window.__el(target);
          window.__pe(el, "pointerdown");
          await window.__wait(150);
          const value = getComputedStyle(window.__el(id))[prop];
          window.__pe(el, "pointerup");
          await window.__wait(250);
          return value;
        },
        { id, prop, target },
      );

    expect(await read("act", "backgroundColor")).toBe(ACTIVE_BG);
    expect(await read("en", "backgroundColor")).toBe(HOVER_BG);
    expect(await read("dis", "backgroundColor")).toBe(BASE_BG);
    expect(await read("grp-title", "color", "grp")).toBe(GROUP_TEXT);
    expect(await read("named-title", "color", "named-title")).toBe(GROUP_TEXT);
  });

  test("I3: a press on a group lights its colour but reveals nothing keyed on hover-only", async ({ page }) => {
    await open(page);
    const result = await page.evaluate(async () => {
      const group = window.__el("grp");
      window.__pe(group, "pointerdown");
      await window.__wait(150);
      const out = {
        title: getComputedStyle(window.__el("grp-title")).color,
        reveal: getComputedStyle(window.__el("grp-reveal")).opacity,
      };
      window.__pe(group, "pointerup");
      return out;
    });
    expect(result).toEqual({ title: GROUP_TEXT, reveal: "0" });
  });

  test("a pressed transition-colors element switches in one frame; another transition is left as it is", async ({
    page,
  }) => {
    await open(page);
    const result = await page.evaluate(async () => {
      const btn = window.__el("btn");
      const fade = window.__el("fade");
      const restBtn = getComputedStyle(btn).transitionDuration;
      window.__pe(btn, "pointerdown");
      await window.__wait(150);
      const pressedBtn = getComputedStyle(btn).transitionDuration;
      window.__pe(btn, "pointerup");
      await window.__wait(250);
      window.__pe(fade, "pointerdown");
      await window.__wait(150);
      const pressedFade = getComputedStyle(fade).transitionDuration;
      window.__pe(fade, "pointerup");
      return { restBtn, pressedBtn, pressedFade };
    });
    expect(result).toEqual({ restBtn: "0.15s", pressedBtn: "0s", pressedFade: "0.15s" });
  });

  for (const id of ["md-link", "wiki", "wb-close"]) {
    test(`the direct :hover rule on #${id} does not apply where the device cannot hover`, async ({ page }) => {
      await open(page);
      expect(await page.evaluate(() => matchMedia("(hover: hover)").matches)).toBe(false);
      const look = (selector: string) =>
        page.locator(selector).evaluate((el) => {
          const s = getComputedStyle(el);
          return [s.color, s.backgroundColor, s.textDecorationLine, s.textDecorationColor, s.borderColor].join("|");
        });
      await page.mouse.move(1, 1);
      const rest = await look(`#${id}`);
      await page.locator(`#${id}`).hover();
      const hovered = await look(`#${id}`);
      expect(hovered).toBe(rest);
    });
  }
});
