import { act, screen } from "@testing-library/react";

import type { FileItem, Folder, WebSocketEvent } from "@/types";

/** A promise the test settles by hand, so it decides which answer lands first. */
export interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
}

export function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

export interface FilesCall {
  drive: string;
  params: Record<string, unknown>;
  answer: Deferred<{ data: FileItem[]; meta: { total: number; page: number; limit: number } }>;
}

export interface FoldersCall {
  drive: string;
  path: string | undefined;
  answer: Deferred<Folder[]>;
}

/**
 * Every listing request the page sends, each held until the test answers it.
 * `files` and `folders` are in the order they were sent.
 */
export function createListingServer() {
  const files: FilesCall[] = [];
  const folders: FoldersCall[] = [];
  return {
    files,
    folders,
    getDriveFiles: (drive: string, params: Record<string, unknown>) => {
      const answer = deferred<FilesCall["answer"] extends Deferred<infer T> ? T : never>();
      files.push({ drive, params, answer });
      return answer.promise;
    },
    getFolders: (drive: string, path?: string) => {
      const answer = deferred<Folder[]>();
      folders.push({ drive, path, answer });
      return answer.promise;
    },
    reset() {
      files.length = 0;
      folders.length = 0;
    },
  };
}

export type ListingServer = ReturnType<typeof createListingServer>;

export function makeFile(id: string, overrides: Partial<FileItem> = {}): FileItem {
  return {
    image_width: null,
    image_height: null,
    id,
    filename: `${id}.mp4`,
    title: `Title ${id}`,
    description: "",
    drive: "main",
    folder_path: "",
    file_type: "video",
    mime_type: "video/mp4",
    thumbnail_url: `/api/files/${id}/thumbnail`,
    has_thumbnail: false,
    file_size: 1024,
    duration: 60,
    liked_at: null,
    is_favorite: false,
    tags: [],
    subtitles: [],
    deleted_at: null,
    missing_since: null,
    trust_tier: "verified",
    trust_reviewed_at: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    modified_at: null,
    ...overrides,
  };
}

export function makeFolder(name: string, parent = ""): Folder {
  return {
    name,
    path: parent ? `${parent}/${name}` : name,
    file_count: 3,
    kind_counts: {},
    dominant_kind: null,
  };
}

export const page = (items: FileItem[], total = items.length, limit = 30) => ({
  data: items,
  meta: { total, page: 1, limit },
});

/** Settle a held request and let React commit what follows from it. */
export async function answer<T>(d: Deferred<T>, value: T): Promise<void> {
  await act(async () => {
    d.resolve(value);
    await Promise.resolve();
  });
}

export async function fail<T>(d: Deferred<T>, error: unknown = new Error("network")): Promise<void> {
  await act(async () => {
    d.reject(error);
    await Promise.resolve();
  });
}

/** Let queued microtasks and effects run without answering anything. */
export async function flush(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
  });
}

const FILE_TITLE = /^Title /;

/** File titles currently drawn, in document order. */
export const drawnFileTitles = (): string[] =>
  screen.queryAllByText(FILE_TITLE).map((el) => el.textContent ?? "");

export const isDrawn = (text: string): boolean => screen.queryAllByText(text).length > 0;

export const spinnerCount = (): number => document.querySelectorAll(".animate-spin").length;

export const emptyStateCount = (): number =>
  document.querySelectorAll("[data-testid='empty-state']").length;

/** The header's item count, or null when it is not drawn. */
export const headerCount = (): string | null => {
  const el = screen.queryAllByText(/\d+ items?$/)[0];
  return el ? (el.textContent ?? null) : null;
};

/** A structure event for `drive`, as the WebSocket provider would hand it on. */
export const structureEvent = (drive: string): WebSocketEvent => ({
  event: "drive.structure_changed",
  data: { drive },
});

/**
 * Pass `onRender` to a `<Profiler>` around the listing: after every commit it
 * records what `probe` reads off the DOM, so a commit that drew an emptied
 * list, or half of an answer, shows up as its own frame.
 */
export function frameRecorder<T>(probe: () => T) {
  const frames: T[] = [];
  return {
    frames,
    onRender: () => {
      frames.push(probe());
    },
  };
}
