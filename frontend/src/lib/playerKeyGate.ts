"use client";

import { createContext } from "react";

/**
 * Marks the player's subtree so the shortcut provider can tell a key pushed
 * from inside the player from one the page pushed.
 */
export const PlayerShortcutsScope = createContext(false);

let suppressed = false;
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

/**
 * True while the player is Pending or Detached. Its own keys act on it only
 * while it is attached; the box's keys are the layer's own context.
 */
export function playerKeysHeld(): boolean {
  return suppressed;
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
