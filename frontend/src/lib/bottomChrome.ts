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
  selectionBar: boolean;
  selectionBarHeight: number;
  sheet: InspectorSheetState;
}

/** Must stay in step with the mini-player's `h-[180px]` class. */
export const MINI_PLAYER_HEIGHT_PX = 180;
/** The gap the mini-player keeps above the viewport's bottom edge. */
export const MINI_PLAYER_GAP_PX = 16;

const INITIAL_CHROME: BottomChrome = {
  miniPlayer: false,
  selectionBar: false,
  selectionBarHeight: 0,
  sheet: "none",
};

let state: BottomChrome = INITIAL_CHROME;
const listeners = new Set<() => void>();

function publish(next: BottomChrome) {
  if (
    next.miniPlayer === state.miniPlayer &&
    next.selectionBar === state.selectionBar &&
    next.selectionBarHeight === state.selectionBarHeight &&
    next.sheet === state.sheet
  ) {
    return;
  }
  state = next;
  for (const listener of listeners) listener();
}

export function setMiniPlayerShown(shown: boolean) {
  publish({ ...state, miniPlayer: shown });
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

/** The drawer's bottom offset, above whichever of the two is higher. */
export function bottomChromeOffset(chrome: BottomChrome): string | undefined {
  const offsets: string[] = [];
  if (chrome.sheet === "peek") offsets.push(PEEK_OFFSET);
  if (chrome.miniPlayer) {
    const base = `env(safe-area-inset-bottom, 0px) + ${
      MINI_PLAYER_HEIGHT_PX + MINI_PLAYER_GAP_PX
    }px`;
    offsets.push(
      chrome.selectionBar
        ? `calc(${chrome.selectionBarHeight}px + ${base})`
        : `calc(${base})`,
    );
  }
  if (offsets.length === 0) return undefined;
  return offsets.length === 1 ? offsets[0] : `max(${offsets.join(", ")})`;
}

/** The mini-player's own bottom edge: above the selection bar when shown. */
export function miniPlayerBottom(chrome: BottomChrome): string {
  if (chrome.selectionBar) {
    return `calc(${chrome.selectionBarHeight}px + ${MINI_PLAYER_GAP_PX}px)`;
  }
  return `calc(env(safe-area-inset-bottom, 0px) + ${MINI_PLAYER_GAP_PX}px)`;
}

export function useBottomChrome(): BottomChrome {
  return useSyncExternalStore(
    subscribeBottomChrome,
    getBottomChrome,
    () => INITIAL_CHROME,
  );
}
