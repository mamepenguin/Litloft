/**
 * SPEC-CORE-220 I10: the collection page's selection bar offers exactly
 * Remove, Tag, Collection, Move and Move to Trash, and every control it draws
 * stays inside its card at 375px and 640px, in ja and en, with the tag field
 * closed and open.
 */

import { test, expect, type Page } from "@playwright/test";
import { pathToFileURL } from "node:url";

import { PAGE } from "./build-bundle";

const FIXTURE = pathToFileURL(PAGE).href;

type Locale = "en" | "ja";

const COPY: Record<
  Locale,
  {
    arrangement: string;
    selectionMode: string;
    count: string;
    removeAria: string;
    tagButton: RegExp;
    selectionMore: string;
    applyLabel: string;
    actions: Record<string, string[]>;
  }
> = {
  en: {
    arrangement: "collection-remove-en",
    selectionMode: "Selection mode",
    count: "1 selected",
    removeAria: "Remove from collection",
    tagButton: /^(Tagging|Tag)$/,
    selectionMore: "More actions for the selection",
    applyLabel: "Apply",
    actions: {
      remove: ["Remove from collection", "Remove"],
      tag: ["Tagging", "Tag"],
      collection: ["Add to collection", "Collection"],
      move: ["Move"],
      trash: ["Move to Trash"],
    },
  },
  ja: {
    arrangement: "collection-remove-ja",
    selectionMode: "選択モード",
    count: "1件選択",
    removeAria: "コレクションから外す",
    tagButton: /^(タグ付け|タグ)$/,
    selectionMore: "選択中のその他の操作",
    applyLabel: "適用",
    actions: {
      remove: ["コレクションから外す", "外す"],
      tag: ["タグ付け", "タグ"],
      collection: ["コレクションに追加", "コレクション"],
      move: ["移動"],
      trash: ["ゴミ箱に移動"],
    },
  },
};

let run = 0;

interface ControlBox {
  aria: string;
  text: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
}

interface Measurement {
  card: { left: number; right: number; top: number; bottom: number; width: number; height: number; scrollWidth: number; clientWidth: number };
  controls: ControlBox[];
}

async function openSelectionBar(
  page: Page,
  locale: Locale,
  width: number,
  tagOpen: boolean,
): Promise<void> {
  const copy = COPY[locale];
  await page.setViewportSize({ width, height: 844 });
  await page.goto(`${FIXTURE}?run=${++run}#${copy.arrangement}`);
  await expect(page.locator("body")).toHaveAttribute("data-ready", "1");
  await expect(page.locator("section[data-listing-scroller]").getByText("File one", { exact: true })).toBeVisible();

  await page.locator('button[aria-haspopup="menu"]').first().click();
  const selectionRow = page.getByRole("menuitem", { name: copy.selectionMode });
  await expect(selectionRow).toBeVisible({ timeout: 5000 });
  await selectionRow.click();
  await page
    .locator("section[data-listing-scroller]")
    .getByText("File one", { exact: true })
    .click();
  await expect(page.getByText(copy.count, { exact: true })).toBeVisible();
  if (tagOpen) {
    const tagButton = page.getByRole("button", { name: copy.tagButton });
    await expect(tagButton).toBeVisible({ timeout: 5000 });
    await tagButton.click();
    await expect(page.getByPlaceholder("tag1, tag2...")).toBeVisible();
  }
}

async function measure(page: Page, copy: (typeof COPY)[Locale]): Promise<Measurement> {
  return page.evaluate(
    ({ count, removeAria, placeholder }) => {
      const countEl = [...document.querySelectorAll("body *")].find(
        (el) =>
          el.children.length === 0 &&
          (el.textContent ?? "").trim() === count,
      );
      if (!countEl) throw new Error("selection count is not drawn");
      let card: HTMLElement | null = countEl.parentElement;
      while (card && card !== document.body) {
        const hasRemove = card.querySelector(
          `button[aria-label="${removeAria}"]`,
        );
        const hasField = card.querySelector(
          `input[placeholder="${placeholder}"]`,
        );
        if (hasRemove || hasField) break;
        card = card.parentElement;
      }
      if (!card || card === document.body) {
        throw new Error("selection bar card is not drawn");
      }
      const cardRect = card.getBoundingClientRect();
      const controls = [...card.querySelectorAll<HTMLElement>("button, input")]
        .filter((el) => {
          const style = getComputedStyle(el);
          const rect = el.getBoundingClientRect();
          return (
            style.display !== "none" &&
            style.visibility !== "hidden" &&
            rect.width > 0 &&
            rect.height > 0
          );
        })
        .map((el) => {
          const rect = el.getBoundingClientRect();
          return {
            aria: el.getAttribute("aria-label") ?? "",
            text: (el.textContent ?? "").trim(),
            left: rect.left,
            right: rect.right,
            top: rect.top,
            bottom: rect.bottom,
            width: rect.width,
            height: rect.height,
          };
        });
      return {
        card: {
          left: cardRect.left,
          right: cardRect.right,
          top: cardRect.top,
          bottom: cardRect.bottom,
          width: cardRect.width,
          height: cardRect.height,
          scrollWidth: card.scrollWidth,
          clientWidth: card.clientWidth,
        },
        controls,
      };
    },
    {
      count: copy.count,
      removeAria: copy.removeAria,
      placeholder: "tag1, tag2...",
    },
  );
}

function canonicalOf(
  control: { aria: string; text: string },
  copy: (typeof COPY)[Locale],
): string | null {
  for (const [action, names] of Object.entries(copy.actions)) {
    if (names.includes(control.aria) || names.includes(control.text)) {
      return action;
    }
  }
  return null;
}

for (const locale of ["en", "ja"] as const) {
  for (const width of [375, 640] as const) {
    test(`SPEC-CORE-220 I10 (${locale}, ${width}px) the bar's actions are in order and actions off the row are in the … menu`, async ({ page }) => {
      const copy = COPY[locale];
      await openSelectionBar(page, locale, width, false);
      const measured = await measure(page, copy);
      const order = measured.controls
        .map((control) => canonicalOf(control, copy))
        .filter((action): action is string => action !== null);
      const expected =
        width === 375
          ? ["remove", "tag", "move"]
          : ["remove", "tag", "collection", "move", "trash"];
      expect(order).toEqual(expected);

      if (width === 375) {
        await page.getByRole("button", { name: copy.selectionMore }).click();
        const menu = page.getByRole("menu");
        await expect(menu).toBeVisible();
        const rows = await menu.getByRole("menuitem").evaluateAll((elements) =>
          elements.map((el) => ({
            aria: el.getAttribute("aria-label") ?? "",
            text: (el.textContent ?? "").trim(),
          })),
        );
        const menuActions = rows
          .map((row) => canonicalOf(row, copy))
          .filter((action): action is string => action !== null);
        expect(menuActions).toEqual(["collection", "trash"]);
      }
    });

    for (const tagOpen of [false, true] as const) {
      test(`SPEC-CORE-220 I10 (${locale}, ${width}px, tag field ${tagOpen ? "open" : "closed"}) every drawn control is inside the bar's card`, async ({ page }) => {
        const copy = COPY[locale];
        await openSelectionBar(page, locale, width, tagOpen);
        const measured = await measure(page, copy);

        expect(measured.controls.length).toBeGreaterThan(0);
        expect(measured.card.scrollWidth).toBeLessThanOrEqual(
          measured.card.clientWidth + 1,
        );
        for (const control of measured.controls) {
          expect(control.left, `${control.aria || control.text} left`).toBeGreaterThanOrEqual(
            measured.card.left - 0.5,
          );
          expect(control.right, `${control.aria || control.text} right`).toBeLessThanOrEqual(
            measured.card.right + 0.5,
          );
          expect(control.top, `${control.aria || control.text} top`).toBeGreaterThanOrEqual(
            measured.card.top - 0.5,
          );
          expect(control.bottom, `${control.aria || control.text} bottom`).toBeLessThanOrEqual(
            measured.card.bottom + 0.5,
          );
          expect(control.width).toBeGreaterThan(0);
          expect(control.height).toBeGreaterThan(0);
        }
        if (tagOpen) {
          const texts = measured.controls.map((control) => control.aria || control.text);
          expect(texts).toContain(copy.applyLabel);
        }
      });
    }
  }
}
