"use client";

import { createContext, useContext } from "react";

/** Read by anything inside the player that must go quiet in the mini box. */
export const MiniPlayerBoxContext = createContext(false);

export function useInMiniPlayerBox(): boolean {
  return useContext(MiniPlayerBoxContext);
}

/**
 * The phone box draws no controls of its own inside the picture, so the
 * player must not draw Litloft's or the browser's there.
 */
export const PhoneMiniPlayerBoxContext = createContext(false);

export function useInPhoneMiniPlayerBox(): boolean {
  return useContext(PhoneMiniPlayerBoxContext);
}

/**
 * Whether a swipe on this frame reaches Litloft's own controls. The gesture
 * overlay is what gives a native video or a YouTube embed a touch target; a
 * player showing its own UI (browser controls, YouTube UI) or an ad does not
 * have one that takes the touch.
 */
export function litloftControlsTakeSwipe(frame: HTMLElement | null): boolean {
  const overlay = frame?.querySelector<HTMLElement>("[data-player-gestures]");
  if (!overlay) return false;
  return getComputedStyle(overlay).pointerEvents !== "none";
}
