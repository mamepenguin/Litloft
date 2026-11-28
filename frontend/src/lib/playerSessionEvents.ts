/**
 * Told by the API wrappers when a call from this tab really removed a file,
 * so the layer can close a session it is holding. The payload is what the
 * server answered, never what was asked for.
 */

type Listener = (event: RemovedEvent) => void;

export type RemovedEvent =
  | { kind: "file"; id: string }
  | { kind: "folder"; drive: string; path: string };

const listeners = new Set<Listener>();

export function subscribeSessionRemovals(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function noteFileRemoved(id: string) {
  for (const listener of listeners) listener({ kind: "file", id });
}

export function noteFolderRemoved(drive: string, path: string) {
  for (const listener of listeners) listener({ kind: "folder", drive, path });
}
