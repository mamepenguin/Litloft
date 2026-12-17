import { describe, it, expect, vi, afterEach } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import {
  MobileInspectorSheet,
  SHEET_STATE_HALF,
  SHEET_STATE_PEEK,
} from "@/components/MobileInspectorSheet";
import { sheetTopAtSnap } from "@/lib/sheetSnap";

const PAGE_HEIGHT = 714;
const KEYBOARD_INNER_HEIGHT = 422;
const VISUAL_VIEWPORT_HEIGHT = 377;
const PAGE_SCROLL = PAGE_HEIGHT - KEYBOARD_INNER_HEIGHT;
const HALF_SNAP = 0.5;
const WIDTH = 375;

const originalClientHeight = Object.getOwnPropertyDescriptor(
  document.documentElement,
  "clientHeight",
);

function setClientHeight(height: number): void {
  Object.defineProperty(document.documentElement, "clientHeight", {
    configurable: true,
    get: () => height,
  });
}

function stubMatchMedia(): void {
  vi.stubGlobal(
    "matchMedia",
    (query: string) =>
      ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList,
  );
}

function stubVisualViewport(height: number, offsetTop: number): void {
  const target = new EventTarget() as EventTarget & Record<string, unknown>;
  Object.assign(target, {
    width: WIDTH,
    height,
    offsetTop,
    offsetLeft: 0,
    pageTop: 0,
    pageLeft: 0,
    scale: 1,
  });
  vi.stubGlobal("visualViewport", target);
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  if (originalClientHeight) {
    Object.defineProperty(
      document.documentElement,
      "clientHeight",
      originalClientHeight,
    );
  } else {
    delete (
      document.documentElement as unknown as { clientHeight?: number }
    ).clientHeight;
  }
});

const CASES = [
  { scroll: 0, drag: 140, outcome: "peek" },
  { scroll: 0, drag: 40, outcome: "stay" },
  { scroll: PAGE_SCROLL, drag: 140, outcome: "peek" },
  { scroll: PAGE_SCROLL, drag: 40, outcome: "stay" },
] as const;

describe("SPEC-CORE-218 I13 releasing the handle gives the same outcome with the page scrolled for the keyboard", () => {
  for (const { scroll, drag, outcome } of CASES) {
    it(`scroll ${scroll}px, drag ${drag}px -> ${outcome}`, async () => {
      stubMatchMedia();
      vi.stubGlobal("innerWidth", WIDTH);
      vi.stubGlobal(
        "innerHeight",
        scroll > 0 ? KEYBOARD_INNER_HEIGHT : PAGE_HEIGHT,
      );
      stubVisualViewport(
        scroll > 0 ? VISUAL_VIEWPORT_HEIGHT : PAGE_HEIGHT,
        scroll,
      );
      setClientHeight(PAGE_HEIGHT);

      const onStateChange = vi.fn();
      render(
        <MobileInspectorSheet
          state={SHEET_STATE_HALF}
          onStateChange={onStateChange}
          halfSnap={HALF_SNAP}
          peek={<div />}
        >
          <div style={{ height: 2000 }} />
        </MobileInspectorSheet>,
      );

      const sheet = await screen.findByTestId("mobile-inspector-sheet");
      const handle = sheet.querySelector<HTMLElement>("[data-vaul-handle]")!;
      handle.setPointerCapture = () => undefined;

      const layoutHalfTop = sheetTopAtSnap(PAGE_HEIGHT, HALF_SNAP);
      const drawnTop = layoutHalfTop - scroll + drag;
      const drawnHeight = 0.9 * PAGE_HEIGHT;
      sheet.getBoundingClientRect = () =>
        ({
          top: drawnTop,
          bottom: drawnTop + drawnHeight,
          left: 0,
          right: WIDTH,
          width: WIDTH,
          height: drawnHeight,
          x: 0,
          y: drawnTop,
          toJSON: () => ({}),
        }) as DOMRect;

      fireEvent.pointerDown(handle, {
        pointerId: 1,
        clientY: layoutHalfTop,
        pageY: layoutHalfTop,
      });
      fireEvent.pointerUp(handle, {
        pointerId: 1,
        clientY: layoutHalfTop + drag,
        pageY: layoutHalfTop + drag,
      });

      if (outcome === "peek") {
        await waitFor(() => {
          expect(onStateChange).toHaveBeenCalledWith(SHEET_STATE_PEEK);
        });
      } else {
        await act(() => new Promise((resolve) => setTimeout(resolve, 500)));
        expect(onStateChange).not.toHaveBeenCalledWith(SHEET_STATE_PEEK);
      }
    });
  }
});
