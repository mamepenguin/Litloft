/**
 * The destination file's own record, as the layer waits to learn what a
 * client-side navigation opened. A seed from a list is not a read.
 */

import type { FileItem } from "@/types";

export type FileRecord =
  | { status: "ok"; file: FileItem }
  | { status: "failed" };

const records = new Map<string, FileRecord>();
let version = 0;
const listeners = new Set<() => void>();

function publish() {
  version += 1;
  for (const listener of listeners) listener();
}

export function noteFileRecord(file: FileItem) {
  records.set(file.id, { status: "ok", file });
  publish();
}

export function noteFileRecordFailed(id: string) {
  records.set(id, { status: "failed" });
  publish();
}

export function getFileRecord(id: string): FileRecord | undefined {
  return records.get(id);
}

export function subscribeFileRecords(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getFileRecordVersion(): number {
  return version;
}

export function _resetFileRecordsForTests() {
  records.clear();
}
