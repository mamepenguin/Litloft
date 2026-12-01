/**
 * What owns the bottom of the screen right now. The upload drawer reads it to
 * stay clear of the mini-player, and the mini-player reads it to sit above the
 * selection bar.
 */

import { useSyncExternalStore } from "react";

import { SHEET_PEEK_PX } from "./sheetSnap";

export type InspectorSheetState = "none" | "peek" | "half" | "full";

export interface BottomChrome {
  miniPlayer: boolean;
  /** The box drawn now: 108 or 180 on touch, 144 or 216 on a mouse. */
  miniPlayerHeight: number;
  /** The iOS app's native box, which the page does not draw itself. */
  nativeBox: boolean;
  selectionBar: boolean;
  selectionBarHeight: number;
  sheet: InspectorSheetState;
}

/** The picture-only heights; a mouse adds `MINI_PLAYER_TITLE_STRIP_PX`. */
export const MINI_PLAYER_HEIGHT_PX = 180;
export const PHONE_MINI_PLAYER_HEIGHT_PX = 108;
export const MINI_PLAYER_TITLE_STRIP_PX = 36;
/** The gap the mini-player keeps above whatever owns the bottom edge. */
export const MINI_PLAYER_GAP_PX = 16;

const INITIAL_CHROME: BottomChrome = {
  miniPlayer: false,
  miniPlayerHeight: MINI_PLAYER_HEIGHT_PX,
  nativeBox: false,
  selectionBar: false,
  selectionBarHeight: 0,
  sheet: "none",
};

let state: BottomChrome = INITIAL_CHROME;
const listeners = new Set<() => void>();

function publish(next: BottomChrome) {
  if (
    next.miniPlayer === state.miniPlayer &&
    next.miniPlayerHeight === state.miniPlayerHeight &&
    next.nativeBox === state.nativeBox &&
    next.selectionBar === state.selectionBar &&
    next.selectionBarHeight === state.selectionBarHeight &&
    next.sheet === state.sheet
  ) {
    return;
  }
  state = next;
  for (const listener of listeners) listener();
}

export function setMiniPlayerShown(
  shown: boolean,
  height: number = MINI_PLAYER_HEIGHT_PX,
) {
  publish({ ...state, miniPlayer: shown, miniPlayerHeight: height });
}

/** Set by a shell video's host while the app's box is drawn. */
export function setNativeBoxShown(shown: boolean) {
  publish({ ...state, nativeBox: shown });
}

export function setSelectionBarShown(shown: boolean) {
  publish({ ...state, selectionBar: shown });
}

/** The bar's own top offset from the viewport's bottom, safe area included. */
export function setSelectionBarHeight(height: number) {
  const rounded = Math.max(0, Math.round(height));
  publish({ ...state, selectionBarHeight: rounded });
}

export function setInspectorSheetState(sheet: InspectorSheetState) {
  publish({ ...state, sheet });
}

export function subscribeBottomChrome(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getBottomChrome(): BottomChrome {
  return state;
}

const PEEK_OFFSET = `calc(${SHEET_PEEK_PX}px + env(safe-area-inset-bottom, 0px))`;

/** A raised inspector sheet covers the box; at peek the box sits above it. */
export function boxHiddenBySheet(chrome: Pick<BottomChrome, "sheet">): boolean {
  return chrome.sheet === "half" || chrome.sheet === "full";
}

/** The drawer's bottom offset, above whichever of the two is higher. */
export function bottomChromeOffset(chrome: BottomChrome): string | undefined {
  const offsets: string[] = [];
  if (chrome.sheet === "peek" && !chrome.miniPlayer) offsets.push(PEEK_OFFSET);
  if (chrome.miniPlayer) {
    // The drawer's bottom edge lands on the box's top edge: the box's own
    // gap from the bottom edge, then the whole box.
    const stack = chrome.miniPlayerHeight + MINI_PLAYER_GAP_PX;
    if (chrome.selectionBar) {
      offsets.push(`calc(${chrome.selectionBarHeight}px + ${stack}px)`);
    } else if (chrome.sheet === "peek") {
      offsets.push(
        `calc(${SHEET_PEEK_PX}px + env(safe-area-inset-bottom, 0px) + ${stack}px)`,
      );
    } else {
      offsets.push(`calc(env(safe-area-inset-bottom, 0px) + ${stack}px)`);
    }
  }
  if (offsets.length === 0) return undefined;
  return offsets.length === 1 ? offsets[0] : `max(${offsets.join(", ")})`;
}

/**
 * The bottom offset for toasts and the bottom-right notices: 16 above the
 * native box's top edge. Undefined outside the shell, where they keep their
 * own place.
 */
export function bottomNoticeOffset(chrome: BottomChrome): string | undefined {
  if (!chrome.nativeBox) return undefined;
  // One gap from the bottom edge to the box, one from the box's top to the notice.
  const stack = chrome.miniPlayerHeight + MINI_PLAYER_GAP_PX * 2;
  if (chrome.selectionBar) {
    return `calc(${chrome.selectionBarHeight}px + ${stack}px)`;
  }
  if (chrome.sheet === "peek") {
    return `calc(${SHEET_PEEK_PX}px + env(safe-area-inset-bottom, 0px) + ${stack}px)`;
  }
  return `calc(env(safe-area-inset-bottom, 0px) + ${stack}px)`;
}

/** The mini-player's own bottom edge: above the selection bar or the peek strip. */
export function miniPlayerBottom(chrome: BottomChrome): string {
  const offsets: string[] = [];
  if (chrome.selectionBar) {
    offsets.push(`calc(${chrome.selectionBarHeight}px + ${MINI_PLAYER_GAP_PX}px)`);
  }
  if (chrome.sheet === "peek") {
    offsets.push(
      `calc(${SHEET_PEEK_PX}px + env(safe-area-inset-bottom, 0px) + ${MINI_PLAYER_GAP_PX}px)`,
    );
  }
  if (offsets.length === 0) {
    return `calc(env(safe-area-inset-bottom, 0px) + ${MINI_PLAYER_GAP_PX}px)`;
  }
  return offsets.length === 1 ? offsets[0] : `max(${offsets.join(", ")})`;
}

export function useBottomChrome(): BottomChrome {
  return useSyncExternalStore(
    subscribeBottomChrome,
    getBottomChrome,
    () => INITIAL_CHROME,
  );
}
