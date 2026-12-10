/**
 * SPEC-CORE-030 I13 — the drawer itself, not a fixture: where it sits for each
 * state of the mini-player and the inspector sheet, and whether it is drawn.
 */
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { UploadProgress } from "@/components/UploadProgress";
import {
  MINI_PLAYER_GAP_PX,
  MINI_PLAYER_HEIGHT_PX,
  PHONE_MINI_PLAYER_HEIGHT_PX,
  boxHiddenBySheet,
  getBottomChrome,
  miniPlayerBottom,
  setInspectorSheetState,
  setMiniPlayerShown,
  setSelectionBarHeight,
  setSelectionBarShown,
  subscribeBottomChrome,
  type InspectorSheetState,
} from "@/lib/bottomChrome";
import { SHEET_PEEK_PX } from "@/lib/sheetSnap";

vi.mock("@/hooks/useUpload", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/hooks/useUpload")>();
  return {
    ...actual,
    useUpload: () => ({
      uploads: [
        { id: "u1", filename: "a.jpg", relativePath: "", progress: 10, status: "uploading" },
      ],
      cancelUpload: vi.fn(),
      clearCompleted: vi.fn(),
    }),
  };
});

function drawerBottom(container: HTMLElement): string | null {
  const root = container.firstElementChild as HTMLElement | null;
  return root ? root.style.bottom : null;
}

function arrange(miniPlayer: boolean, sheet: InspectorSheetState) {
  act(() => {
    setMiniPlayerShown(miniPlayer);
    setInspectorSheetState(sheet);
  });
}

afterEach(() =>
  act(() => {
    setMiniPlayerShown(false);
    setInspectorSheetState("none");
    setSelectionBarShown(false);
    setSelectionBarHeight(0);
  }),
);

describe("SPEC-CORE-030 I13 the drawer's place", () => {
  it.each([
    ["nothing below it", false, "none", []],
    ["the mini-player", true, "none", [`${MINI_PLAYER_HEIGHT_PX + MINI_PLAYER_GAP_PX}px`]],
    ["the inspector bar", false, "peek", [`${SHEET_PEEK_PX}px`]],
    [
      // The box sits above the peek strip, so the drawer clears the strip
      // and the box together rather than whichever is higher.
      "both",
      true,
      "peek",
      [`${SHEET_PEEK_PX + MINI_PLAYER_HEIGHT_PX + MINI_PLAYER_GAP_PX}px`],
    ],
  ] as const)("sits above %s", (_name, mini, sheet, parts) => {
    arrange(mini, sheet);
    const { container } = render(<UploadProgress />);

    const bottom = drawerBottom(container);
    expect(bottom).not.toBeNull();
    if (parts.length === 0) expect(bottom).toBe("");
    for (const part of parts) expect(bottom).toContain(part);
  });

  it.each(["half", "full"] as const)("is not drawn while the sheet is open at %s", (sheet) => {
    arrange(false, sheet);
    const { container } = render(<UploadProgress />);
    expect(container.firstElementChild).toBeNull();
  });
});

describe("SPEC-CORE-198: the box raised over the selection bar", () => {
  it("SPEC-CORE-198: the drawer clears the box in both positions, and a bar height change reaches it", () => {
    const heights: number[] = [];
    const unsubscribe = subscribeBottomChrome(() =>
      heights.push(getBottomChrome().selectionBarHeight),
    );

    act(() => {
      setMiniPlayerShown(true);
      setSelectionBarShown(true);
      setSelectionBarHeight(92);
    });
    const { container } = render(<UploadProgress />);
    expect(drawerBottom(container)).toContain(
      `${92 + MINI_PLAYER_HEIGHT_PX + MINI_PLAYER_GAP_PX}px`,
    );

    act(() => setSelectionBarHeight(120));
    expect(drawerBottom(container)).toContain(
      `${120 + MINI_PLAYER_HEIGHT_PX + MINI_PLAYER_GAP_PX}px`,
    );
    expect(heights).toContain(120);
    unsubscribe();
  });

  it("SPEC-CORE-198: the box sits 16px above the bar's top while it is shown", () => {
    act(() => {
      setSelectionBarShown(true);
      setSelectionBarHeight(92);
    });
    expect(miniPlayerBottom(getBottomChrome())).toBe(
      `calc(${92}px + ${MINI_PLAYER_GAP_PX}px)`,
    );

    act(() => setSelectionBarShown(false));
    expect(miniPlayerBottom(getBottomChrome())).toBe(
      `calc(env(safe-area-inset-bottom, 0px) + ${MINI_PLAYER_GAP_PX}px)`,
    );
  });
});

describe("SPEC-CORE-200 I1: the phone box's height reaches the drawer", () => {
  it("SPEC-CORE-200 I1: the drawer clears the 108px box over the peek strip", () => {
    act(() => {
      setMiniPlayerShown(true, PHONE_MINI_PLAYER_HEIGHT_PX);
      setInspectorSheetState("peek");
    });
    const { container } = render(<UploadProgress />);

    expect(drawerBottom(container)).toContain(
      `${SHEET_PEEK_PX + PHONE_MINI_PLAYER_HEIGHT_PX + MINI_PLAYER_GAP_PX}px`,
    );
    expect(miniPlayerBottom(getBottomChrome())).toBe(
      `calc(${SHEET_PEEK_PX}px + env(safe-area-inset-bottom, 0px) + ${MINI_PLAYER_GAP_PX}px)`,
    );
  });

  it("SPEC-CORE-200 I1: the drawer clears the 108px box over the selection bar", () => {
    act(() => {
      setMiniPlayerShown(true, PHONE_MINI_PLAYER_HEIGHT_PX);
      setSelectionBarShown(true);
      setSelectionBarHeight(92);
    });
    const { container } = render(<UploadProgress />);

    expect(drawerBottom(container)).toContain(
      `${92 + PHONE_MINI_PLAYER_HEIGHT_PX + MINI_PLAYER_GAP_PX}px`,
    );
    expect(miniPlayerBottom(getBottomChrome())).toBe(
      `calc(${92}px + ${MINI_PLAYER_GAP_PX}px)`,
    );
  });

  it("SPEC-CORE-200 I2: a raised sheet hides the box and the drawer", () => {
    for (const sheet of ["half", "full"] as const) {
      arrange(true, sheet);
      expect(boxHiddenBySheet(getBottomChrome()), sheet).toBe(true);
      const { container } = render(<UploadProgress />);
      expect(container.firstElementChild, sheet).toBeNull();
      cleanup();
    }
    arrange(true, "peek");
    expect(boxHiddenBySheet(getBottomChrome())).toBe(false);
  });
});
