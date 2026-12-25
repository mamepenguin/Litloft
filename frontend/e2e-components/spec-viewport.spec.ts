/**
 * The component fixture lays out at the width its config asked for.
 *
 * Chromium's `isMobile` emulation gives a page the mobile *layout*
 * viewport unless the page asks for the device width itself, and this
 * config runs on `Pixel 5`, which is `isMobile`. The fixture's dismiss
 * scrim carries `sm:hidden`, so a page that fell back would have no scrim.
 *
 * What a case here opens is `.build/index.html`, which vite emits and the
 * build rewrites; reading `fixtures/index.html` off disk measures a page
 * nothing opens.
 */

import { test, expect } from "@playwright/test";
import { readdirSync } from "node:fs";
import { basename, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { OUT_DIR, PAGE } from "./build-bundle";
import { DESKTOP_ONLY } from "./projects";

/**
 * Declared rather than read off the directory, so a page added on disk and
 * not here goes red.
 */
const PAGES = ["index.html"] as const;

const PAGE_COUNT = 1;

/**
 * Literals rather than a read of `devices["Pixel 5"]`, which would agree
 * with the config by construction.
 */
const DEVICE_WIDTH_PX = 393;
const DEVICE_HEIGHT_PX = 727;

/**
 * A `testMatch` naming a file that no longer exists silently runs nothing,
 * and a spec matched by neither project runs at the default width.
 */
const AT_THE_PHONE_WIDTH = [
  "folder-rows.spec.ts",
  "add-menu.spec.ts",
  "admin-settings-touch.spec.ts",
  "subtitles-section-touch.spec.ts",
  "app-card-menu.spec.ts",
  "file-grid-app-card-menu.spec.ts",
  "app-header.spec.ts",
  "anchored-direction.spec.ts",
  "header-row-crowding.spec.ts",
  "immersive-viewer-layer.spec.ts",
  "chrome-buttons.spec.ts",
  "file-menu-divider.spec.ts",
  "fixture-origin.spec.ts",
  "frame-crop.spec.ts",
  "page-frame.spec.ts",
  "page-header-actions.spec.ts",
  "player-captions.spec.ts",
  "player-layer.spec.ts",
  "player-layer-wheel.spec.ts",
  "player-menu-layer.spec.ts",
  "player-seek-indicator.spec.ts",
  "pseudo-fullscreen-transition.spec.ts",
  "open-ghost.spec.ts",
  "popup-dismiss.spec.ts",
  "quick-note-footer.spec.ts",
  "scoped-search.spec.ts",
  "search-results-bar.spec.ts",
  "search-results-bar-smart-play.spec.ts",
  "search-chips-negated.spec.ts",
  "view-transition-push.spec.ts",
  "viewer-zoom.spec.ts",
  "sheet-gesture.spec.ts",
  "phone-sheet-menu.spec.ts",
  "phone-ai-menu.spec.ts",
  "segmented-control.spec.ts",
  "document-bleed.spec.ts",
  "document-summary-inspector.spec.ts",
  "epub-bar.spec.ts",
  "markdown-table-scroll.spec.ts",
  "mermaid-frame.spec.ts",
  "plain-text-document.spec.ts",
  "played-ranges.spec.ts",
  "scenes-picture-timing.spec.ts",
  "scenes-section.spec.ts",
  "scenes-scroll-list-flow.spec.ts",
  "scenes-scroll-list-ruler-touch.spec.ts",
  "scenes-scroll-list.spec.ts",
  "spec-viewport.spec.ts",
  "home-app-entries.spec.ts",
  "discover-prefix.spec.ts",
  "video-card-byline.spec.ts",
  "video-card-spacing.spec.ts",
  "view-menus.spec.ts",
  "library-filters.spec.ts",
  "name-filter.spec.ts",
  "listing-revisit.spec.ts",
  "notes-view-menus.spec.ts",
  "clips-primary-action.spec.ts",
  "clips-view-menus.spec.ts",
  "clips-row.spec.ts",
  "collection-remove-bar.spec.ts",
  "name-in-use.spec.ts",
  "file-header-row.spec.ts",
  "reading-text-size.spec.ts",
  "target-menu-rows.spec.ts",
  "batch-progress.spec.ts",
  "drive-unavailable.spec.ts",
  "transcript-touch.spec.ts",
  "watched-band.spec.ts",
  "peak-jump.spec.ts",
  "watched-range-cards.spec.ts",
  "context-menu-edge.spec.ts",
  "backdrop-motion.spec.ts",
  "toast-motion.spec.ts",
  "queue-page-phone.spec.ts",
  "mini-player-box-phone.spec.ts",
  "mini-player-controls-box-phone.spec.ts",
  "mini-player-controls-phone.spec.ts",
  "mini-player-menu-layer-phone.spec.ts",
  "mini-player-resize-fullscreen-phone.spec.ts",
  "mini-player-swipe-phone.spec.ts",
  "mini-player-key-phone.spec.ts",
  "press-feedback.spec.ts",
  "panel-motion-phone.spec.ts",
  "toast-transition.spec.ts",
] as const;

const AT_THE_DESKTOP_WIDTH = [
  "frame-crop-desktop.spec.ts",
  "view-menus-desktop.spec.ts",
  "library-filters-desktop.spec.ts",
  "name-filter-desktop.spec.ts",
  "frame-outline-desktop.spec.ts",
  "add-menu-desktop.spec.ts",
  "condition-menu-desktop.spec.ts",
  "anchored-direction-desktop.spec.ts",
  "view-transition-desktop.spec.ts",
  "citation-seams-desktop.spec.ts",
  "code-viewer-desktop.spec.ts",
  "segmented-control-desktop.spec.ts",
  "epub-bar-desktop.spec.ts",
  "justified-hold-desktop.spec.ts",
  "image-search-drag-desktop.spec.ts",
  "image-drop-target-desktop.spec.ts",
  "text-resume-desktop.spec.ts",
  "persistent-highlights-desktop.spec.ts",
  "ask-thread-desktop.spec.ts",
  "search-results-bar-desktop.spec.ts",
  "search-results-bar-smart-play-desktop.spec.ts",
  "home-app-entries-desktop.spec.ts",
  "discover-prefix-desktop.spec.ts",
  "mermaid-frame-desktop.spec.ts",
  "scenes-section-desktop.spec.ts",
  "scenes-scroll-list-card-form-desktop.spec.ts",
  "scenes-scroll-list-desktop.spec.ts",
  "scenes-scroll-list-scrollbar-desktop.spec.ts",
  "video-card-byline-desktop.spec.ts",
  "video-card-spacing-desktop.spec.ts",
  "inspector-responsive-layout-desktop.spec.ts",
  "player-workbench-desktop.spec.ts",
  "workbench-first-frame-desktop.spec.ts",
  "workbench-no-panel-desktop.spec.ts",
  "workbench-no-page-scroll-desktop.spec.ts",
  "workbench-split-desktop.spec.ts",
  "stacked-description-desktop.spec.ts",
  "file-header-row-desktop.spec.ts",
  "reading-text-size-desktop.spec.ts",
  "app-header-desktop.spec.ts",
  "target-menu-rows-desktop.spec.ts",
  "drive-unavailable-desktop.spec.ts",
  "focus-mode-desktop.spec.ts",
  "focus-mode-touch-desktop.spec.ts",
  "document-summary-inspector-desktop.spec.ts",
  "notes-library-desktop.spec.ts",
  "notes-view-menus-desktop.spec.ts",
  "clips-primary-action-desktop.spec.ts",
  "clips-view-menus-desktop.spec.ts",
  "pdf-toolbar-row-desktop.spec.ts",
  "watched-band-desktop.spec.ts",
  "peak-jump-desktop.spec.ts",
  "controls-autohide-focus-desktop.spec.ts",
  "pdf-pages-grid-desktop.spec.ts",
  "pdf-pages-grid-scrollbar-desktop.spec.ts",
  "context-menu-edge-desktop.spec.ts",
  "queue-page-desktop.spec.ts",
  "player-layer-desktop.spec.ts",
  "player-layer-states-desktop.spec.ts",
  "player-layer-wheel-desktop.spec.ts",
  "mini-player-box-desktop.spec.ts",
  "mini-player-box-requests-desktop.spec.ts",
  "mini-player-box-keys-desktop.spec.ts",
  "mini-player-chrome-desktop.spec.ts",
  "mini-player-key-desktop.spec.ts",
  "mini-player-shell-desktop.spec.ts",
  "mini-player-controls-desktop.spec.ts",
  "press-feedback-desktop.spec.ts",
  "picture-card-press-desktop.spec.ts",
  "video-preview-ready-desktop.spec.ts",
  "gallery-turn-desktop.spec.ts",
  "markdown-image-sizes-desktop.spec.ts",
  "panel-motion-desktop.spec.ts",
  "mini-player-fill-desktop.spec.ts",
  "editor-image-sizes-desktop.spec.ts",
] as const;

test.describe("the component fixture lays out at the width it was given", () => {
  test("every spec in this directory is assigned to exactly one project", () => {
    // Not `import.meta.url`: `build-bundle.ts` is CJS (it uses
    // `__dirname`), and one `import.meta` here flips this file to ESM and
    // breaks that import at load.
    const onDisk = readdirSync(resolve(OUT_DIR, ".."))
      .filter((name) => name.endsWith(".spec.ts"))
      .sort();

    expect([...AT_THE_PHONE_WIDTH, ...AT_THE_DESKTOP_WIDTH].sort()).toEqual(
      onDisk,
    );
    expect(
      AT_THE_PHONE_WIDTH.filter((name) =>
        (AT_THE_DESKTOP_WIDTH as readonly string[]).includes(name),
      ),
    ).toEqual([]);

    // The globs are suffix matches on the path, as Playwright applies them.
    const suffixes = DESKTOP_ONLY.map((glob) => glob.replace(/^\*\*\//, ""));
    expect([...AT_THE_DESKTOP_WIDTH]).toEqual(suffixes);

    for (const name of AT_THE_PHONE_WIDTH) expect(suffixes).not.toContain(name);
  });

  test("the context is one the trap can occur in", async ({ page }) => {
    // Every case below is equally true of a context where the trap cannot
    // happen, so a page without the meta has to be shown to be caught.
    await page.setContent(
      "<!doctype html><html><head><title>no viewport meta</title></head>" +
        "<body>measured, not asked</body></html>",
    );

    const measured = await page.evaluate(
      (width) => ({
        laidOutAtTheContextWidth: window.innerWidth === width,
        aboveSm: window.matchMedia("(min-width: 640px)").matches,
        coarse: window.matchMedia("(pointer: coarse)").matches,
      }),
      DEVICE_WIDTH_PX,
    );

    // Booleans: the fallback width itself is Chromium's number and
    // changes with its version.
    expect(measured).toEqual({
      laidOutAtTheContextWidth: false,
      aboveSm: true,
      coarse: true,
    });
  });

  test("the run's context is the one the literals above describe", ({
    page,
  }) => {
    expect(page.viewportSize()).toEqual({
      width: DEVICE_WIDTH_PX,
      height: DEVICE_HEIGHT_PX,
    });
  });

  test("the pages checked are the pages the build emitted", () => {
    const onDisk = readdirSync(OUT_DIR)
      .filter((name) => name.endsWith(".html"))
      .sort();
    expect(onDisk).toHaveLength(PAGE_COUNT);
    expect(onDisk).toEqual([...PAGES].sort());

    expect([...PAGES]).toContain(basename(PAGE));
  });

  for (const emitted of PAGES) {
    test(emitted, async ({ page }) => {
      await page.goto(pathToFileURL(resolve(OUT_DIR, emitted)).href);

      const measured = await page.evaluate(() => ({
        innerWidth: window.innerWidth,
        clientWidth: document.documentElement.clientWidth,
        aboveSm: window.matchMedia("(min-width: 640px)").matches,
        coarse: window.matchMedia("(pointer: coarse)").matches,
      }));

      expect(measured.innerWidth).toBe(DEVICE_WIDTH_PX);
      expect(measured.clientWidth).toBe(DEVICE_WIDTH_PX);

      expect(measured.aboveSm).toBe(false);

      expect(measured.coarse).toBe(true);
    });
  }
});
