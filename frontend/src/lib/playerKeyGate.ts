"use client";

import { createContext } from "react";

/**
 * Marks the player's subtree so the shortcut provider can tell a key pushed
 * from inside the player from one the page pushed.
 */
export const PlayerShortcutsScope = createContext(false);

let suppressed = false;
let box: HTMLElement | null = null;
// The phone box has no controls of the player to drive with keys, so focus
// inside it does not make the player's shortcuts reach it.
let phoneBox = false;
let version = 0;
const listeners = new Set<() => void>();

function publish() {
  version += 1;
  for (const listener of listeners) listener();
}

export function setPlayerKeysSuppressed(next: boolean) {
  if (suppressed === next) return;
  suppressed = next;
  publish();
}

export function setMiniPlayerBoxElement(element: HTMLElement | null) {
  if (box === element) return;
  box = element;
  publish();
}

export function setPhoneMiniPlayerBox(shown: boolean) {
  if (phoneBox === shown) return;
  phoneBox = shown;
  publish();
}

/**
 * True while the player is Pending or Detached and the keyboard focus is not
 * inside the box, so the player's own keys stay out of the page's way. In the
 * phone box the player's keys act nowhere, focus inside included.
 */
export function playerKeysHeld(): boolean {
  if (!suppressed) return false;
  if (phoneBox) return true;
  const active = typeof document === "undefined" ? null : document.activeElement;
  return !(box && active instanceof Node && box.contains(active));
}

export function subscribePlayerKeyGate(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getPlayerKeyGateVersion(): number {
  return version;
}
