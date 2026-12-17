/**
 * SPEC-CORE-214 I6, measured as §10 states: the real `AppShell` and
 * `TwoPaneLayout` around a 300-file grid, 4× CPU throttling, and one sample
 * per animation frame for 400 ms after a toggle.
 */

import { expect, type Page } from "@playwright/test";

import { FIXTURE_URL, serveFixture } from "./fixtureOrigin";

let navigation = 0;

export interface PanelFrame {
  t: number;
  width: number;
  columns: number;
  /** `width` / `padding*` transitions running on the listing's ancestors or the aside. */
  layoutTransitions: string[];
  /** A panel inside the tree aside drawn between fully in and fully out. */
  partial: boolean;
  /** Any `transform` transition or animation running inside the tree aside. */
  panelTransform: boolean;
}

declare global {
  interface Window {
    __panelFrame: () => Omit<PanelFrame, "t">;
    __toggleAndSample: (button: "tree" | "menu", ms: number) => Promise<PanelFrame[]>;
  }
}

function helpers(): void {
  const LAYOUT = /^(width|min-width|max-width|flex-basis|padding|padding-left|padding-right|padding-inline-start|padding-inline-end|left|margin-left)$/;
  const treeAside = () =>
    [...document.querySelectorAll("aside")].find(
      (a) => !a.classList.contains("inspector-pane") && !a.className.includes("z-40"),
    ) ?? null;

  window.__panelFrame = () => {
    const listing = document.querySelector('[data-testid="fixture-listing"]') as HTMLElement | null;
    const aside = treeAside();
    const watched: Element[] = [];
    for (let n: Element | null = listing; n && n !== document.documentElement; n = n.parentElement) watched.push(n);
    if (aside) watched.push(aside);
    const layoutTransitions: string[] = [];
    for (const el of watched) {
      for (const a of el.getAnimations()) {
        const prop = (a as CSSTransition).transitionProperty;
        if (prop && LAYOUT.test(prop) && a.playState === "running") {
          layoutTransitions.push(`${el.tagName.toLowerCase()}.${prop}`);
        }
      }
    }
    let partial = false;
    let panelTransform = false;
    if (aside) {
      for (const el of [aside, ...aside.querySelectorAll("*")]) {
        const t = getComputedStyle(el).transform;
        if (t && t !== "none") {
          const tx = new DOMMatrixReadOnly(t).m41;
          const w = el.getBoundingClientRect().width;
          if (tx < -1 && tx > -(w - 1)) partial = true;
        }
        if (el.getAnimations().some((a) => {
          const prop = (a as CSSTransition).transitionProperty;
          return prop === "transform" || prop === "translate" || (!prop && a.playState === "running");
        })) {
          panelTransform = true;
        }
      }
    }
    const width = listing ? listing.getBoundingClientRect().width : -1;
    const columns = listing
      ? getComputedStyle(listing).gridTemplateColumns.split(" ").filter(Boolean).length
      : -1;
    return { width, columns, layoutTransitions, partial, panelTransform };
  };

  const buttonFor = (button: "tree" | "menu") => {
    const host = document.querySelector('[data-testid="chrome-buttons"]');
    const buttons = [...(host?.querySelectorAll("button") ?? [])];
    const label = (b: Element) => (b.getAttribute("aria-label") ?? b.textContent ?? "").trim();
    const found =
      button === "tree"
        ? buttons.find((b) => /^(Show|Hide) tree$/.test(label(b)))
        : buttons.find((b) => label(b) === "Menu");
    if (!found) throw new Error(`no ${button} button`);
    return found as HTMLElement;
  };

  window.__toggleAndSample = async (button, ms) => {
    const out: PanelFrame[] = [{ t: 0, ...window.__panelFrame() }];
    buttonFor(button).click();
    const start = performance.now();
    while (performance.now() - start < ms) {
      await new Promise((r) => requestAnimationFrame(r));
      out.push({ t: performance.now() - start, ...window.__panelFrame() });
    }
    return out;
  };

}

export interface PanelOpen {
  width: number;
  height: number;
  sidebar: boolean;
  tree: boolean;
  reducedMotion?: boolean;
  /** The right pane's query, e.g. `file=…` for a file page; the listing without it. */
  query?: string;
}

export async function openPanels(page: Page, options: PanelOpen): Promise<void> {
  await serveFixture(page.context());
  await page.addInitScript(
    ({ sidebar, tree }) => {
      if (!sessionStorage.getItem("__seeded")) {
        localStorage.setItem("sidebar-open", String(sidebar));
        if (tree) localStorage.setItem("tree:enabled:fixture", "true");
        else localStorage.removeItem("tree:enabled:fixture");
        sessionStorage.setItem("__seeded", "1");
      }
    },
    { sidebar: options.sidebar, tree: options.tree },
  );
  await page.addInitScript(helpers);
  await page.setViewportSize({ width: options.width, height: options.height });
  if (options.reducedMotion) await page.emulateMedia({ reducedMotion: "reduce" });
  const params = new URLSearchParams({ run: String(++navigation) });
  if (options.query) params.set("query", options.query);
  await page.goto(`${FIXTURE_URL}?${params}#panel-motion`);
  await expect(page.locator("body[data-ready='1']")).toHaveCount(1);
  if (options.query) await expect(page.getByTestId("chrome-buttons")).toBeVisible();
  else await expect(page.getByTestId("fixture-listing")).toBeVisible();
  await page.waitForTimeout(500);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
}

export function toggle(page: Page, button: "tree" | "menu"): Promise<PanelFrame[]> {
  return page.evaluate((button) => window.__toggleAndSample(button, 400), button);
}

/** How many times the listing's width changed from one frame to the next. */
export function widthChanges(frames: PanelFrame[]): number[] {
  const at: number[] = [];
  for (let i = 1; i < frames.length; i++) {
    if (Math.abs(frames[i].width - frames[i - 1].width) > 0.5) at.push(i);
  }
  return at;
}

export function expectNoLayoutTransition(frames: PanelFrame[]): void {
  const running = frames.flatMap((f) => f.layoutTransitions);
  expect.soft([...new Set(running)]).toEqual([]);
}

export function expectNoPartialPanel(frames: PanelFrame[]): void {
  const partial = frames.filter((f) => f.partial).map((f) => Math.round(f.t));
  expect.soft(partial, "frames drawing the panel at a partial transform").toEqual([]);
}
