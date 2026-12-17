import matter from "gray-matter";
import MarkdownIt from "markdown-it";
import { batchGetFiles } from "@/lib/api";

export interface LoftImageSize {
  width: number;
  height: number;
}

type StoredLoftImageSize = LoftImageSize | null;
type SizeWaiter = (id: string, size: StoredLoftImageSize | undefined) => void;

const LOFT_SIZE_BATCH = 100;
// The body must be drawn by 800 ms after its fetch resolved. This timer
// starts after the ids are parsed, and the render that follows it takes a
// frame or two, so it stops short of 800.
const LOFT_SIZE_WAIT_MS = 750;

/** Absent means unknown; `null` means known to have no stored size. */
const storedSizes = new Map<string, StoredLoftImageSize>();

interface PendingChunk {
  promise: Promise<void>;
  resolve: () => void;
}

interface PendingId {
  chunk: PendingChunk;
  waiters: Set<SizeWaiter>;
}

const pendingIds = new Map<string, PendingId>();

export function readLoftImageSize(
  id: string,
): StoredLoftImageSize | undefined {
  return storedSizes.get(id);
}

export function requestLoftImageSizes(
  ids: string[],
  onSize?: SizeWaiter,
): Promise<void> {
  const uniqueIds = [...new Set(ids)];
  const waits: Promise<void>[] = [];
  const missing: string[] = [];

  for (const id of uniqueIds) {
    const pending = pendingIds.get(id);
    if (pending) {
      if (onSize) pending.waiters.add(onSize);
      waits.push(pending.chunk.promise);
      continue;
    }
    if (storedSizes.has(id)) {
      const size = storedSizes.get(id);
      if (onSize) onSize(id, size ?? null);
      continue;
    }
    missing.push(id);
  }

  for (let start = 0; start < missing.length; start += LOFT_SIZE_BATCH) {
    const chunk = missing.slice(start, start + LOFT_SIZE_BATCH);
    let resolve!: () => void;
    const promise = new Promise<void>((r) => {
      resolve = r;
    });
    const pendingChunk: PendingChunk = { promise, resolve };
    for (const id of chunk) {
      const waiters = new Set<SizeWaiter>();
      if (onSize) waiters.add(onSize);
      pendingIds.set(id, { chunk: pendingChunk, waiters });
    }
    waits.push(promise);

    void batchGetFiles(chunk)
      .then((files) => {
        const filesById = new Map(files.map((file) => [file.id, file]));
        for (const id of chunk) {
          const file = filesById.get(id);
          const size: StoredLoftImageSize =
            file != null &&
            file.image_width != null &&
            file.image_height != null
              ? { width: file.image_width, height: file.image_height }
              : null;
          storedSizes.set(id, size);
          const entry = pendingIds.get(id);
          if (!entry || entry.chunk !== pendingChunk) continue;
          pendingIds.delete(id);
          for (const waiter of entry.waiters) waiter(id, size);
        }
        resolve();
      })
      .catch(() => {
        for (const id of chunk) {
          const entry = pendingIds.get(id);
          if (!entry || entry.chunk !== pendingChunk) continue;
          pendingIds.delete(id);
          for (const waiter of entry.waiters) waiter(id, undefined);
        }
        resolve();
      });
  }

  return Promise.all(waits).then(() => undefined);
}

const md = new MarkdownIt({
  html: false,
  linkify: true,
  typographer: false,
  breaks: false,
});

export function loftImageIdsInMarkdown(source: string): string[] {
  // Passing options bypasses gray-matter's cache, so a failed parse cannot be returned as empty later.
  const parsed = matter(source, {});
  const tokens = md.parse(parsed.content, {});
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const token of tokens) {
    if (!token.children) continue;
    for (const child of token.children) {
      if (child.type !== "image") continue;
      const src = (child.attrGet("src") ?? "").trim();
      if (!src.toLowerCase().startsWith("loft://")) continue;
      const rest = src.slice("loft://".length);
      const qIdx = rest.indexOf("?");
      const fileId = qIdx >= 0 ? rest.slice(0, qIdx) : rest;
      if (!/^[A-Za-z0-9_-]{12}$/.test(fileId) || seen.has(fileId)) continue;
      seen.add(fileId);
      ids.push(fileId);
    }
  }
  return ids;
}

export async function waitForLoftImageSizes(ids: string[]): Promise<void> {
  const unknown = ids.filter((id) => readLoftImageSize(id) === undefined);
  if (unknown.length === 0) return;
  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(finish, LOFT_SIZE_WAIT_MS);
    requestLoftImageSizes(unknown).then(finish, finish);
  });
}
