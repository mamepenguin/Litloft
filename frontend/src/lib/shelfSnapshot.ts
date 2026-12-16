/**
 * In-tab memory for the Home and Discover surfaces.
 *
 * Module memory only: Lock, Unlock and the end of setup end in a full page
 * load, so no entry can outlive the access it was read under.
 */

const MAX_ENTRIES_PER_SURFACE = 8;
const MAX_AGE_MS = 2 * 60 * 60 * 1000;

interface Entry {
  value: unknown;
  savedAt: number;
}

const surfaces = new Map<string, Map<string, Entry>>();
let generation = 0;

export function shelfMemoryGeneration(): number {
  return generation;
}

export function readShelfSnapshot<T>(surface: string, key: string): T | undefined {
  const entries = surfaces.get(surface);
  if (!entries) return undefined;
  const entry = entries.get(key);
  if (!entry) return undefined;
  if (Date.now() - entry.savedAt > MAX_AGE_MS) {
    entries.delete(key);
    return undefined;
  }
  return entry.value as T;
}

export function writeShelfSnapshot<T>(
  surface: string,
  key: string,
  value: T,
  generationAtSend: number,
): void {
  if (generationAtSend < generation) return;
  let entries = surfaces.get(surface);
  if (!entries) {
    entries = new Map();
    surfaces.set(surface, entries);
  }
  // Re-inserting moves a re-saved key to the most recent end of the map.
  entries.delete(key);
  entries.set(key, { value, savedAt: Date.now() });
  while (entries.size > MAX_ENTRIES_PER_SURFACE) {
    const oldest = entries.keys().next().value;
    if (oldest === undefined) break;
    entries.delete(oldest);
  }
}

export function clearAll(): void {
  generation += 1;
  surfaces.clear();
}
