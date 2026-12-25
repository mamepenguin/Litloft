import { vi } from "vitest";

import type { FileItem } from "@/types";

export interface ServerItem {
  id: number;
  position: number;
  file: FileItem;
}

export interface ServerCollection {
  id: string;
  name: string;
  description: string | null;
  drive: string;
  items: ServerItem[];
  on_home: boolean;
  created_at: string;
  updated_at: string;
}

export interface RecordedCall {
  method: string;
  path: string;
  url: URL;
  body: unknown;
  signal: AbortSignal | null;
}

export type Handler = (
  call: RecordedCall,
) => Response | undefined | Promise<Response | undefined>;

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export function deferred<T>() {
  let resolve: (value: T) => void = () => {};
  let reject: (error: unknown) => void = () => {};
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

export function makeFile(
  id: string,
  overrides: Partial<FileItem> = {},
): FileItem {
  return {
    image_width: null,
    image_height: null,
    id,
    filename: `${id}.pdf`,
    title: `File ${id}`,
    description: "",
    drive: "main",
    folder_path: "",
    file_type: "document",
    mime_type: "application/pdf",
    thumbnail_url: "",
    has_thumbnail: false,
    file_size: 1000,
    duration: null,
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

function parseBody(raw: unknown): unknown {
  if (typeof raw !== "string") return raw ?? null;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

function collectionBody(coll: ServerCollection, files: Map<string, FileItem>) {
  return {
    id: coll.id,
    name: coll.name,
    description: coll.description,
    drive: coll.drive,
    on_home: coll.on_home,
    items: [...coll.items]
      .sort((a, b) => a.position - b.position)
      .map((item) => ({
        ...item,
        file: files.get(item.file.id) ?? item.file,
      })),
    created_at: coll.created_at,
    updated_at: coll.updated_at,
  };
}

function summaryBody(coll: ServerCollection, _files: Map<string, FileItem>) {
  const items = [...coll.items].sort((a, b) => a.position - b.position);
  return {
    id: coll.id,
    name: coll.name,
    description: coll.description,
    drive: coll.drive,
    item_count: items.length,
    first_file_id: items[0]?.file.id ?? null,
    created_at: coll.created_at,
    updated_at: coll.updated_at,
  };
}

export function createServer(options?: {
  collections?: Array<{
    id: string;
    drive?: string;
    name?: string;
    files?: FileItem[];
    on_home?: boolean;
  }>;
}) {
  const collections = new Map<string, ServerCollection>();
  const files = new Map<string, FileItem>();
  const overrides: Array<{ method: string; path: RegExp; handler: Handler }> = [];
  const calls: RecordedCall[] = [];
  let nextItemId = 1;
  let createCounter = 0;
  const folders = [{ name: "Archive", path: "Archive" }];

  function addCollection(
    id: string,
    init: {
      drive?: string;
      name?: string;
      files?: FileItem[];
      on_home?: boolean;
    } = {},
  ) {
    const drive = init.drive ?? "main";
    const coll: ServerCollection = {
      id,
      name: init.name ?? "Road Trip",
      description: null,
      drive,
      items: [],
      on_home: init.on_home ?? false,
      created_at: "",
      updated_at: "",
    };
    collections.set(id, coll);
    for (const file of init.files ?? []) addFileToCollection(coll, file);
    return coll;
  }

  function addFileToCollection(coll: ServerCollection, file: FileItem) {
    files.set(file.id, file);
    if (coll.items.some((item) => item.file.id === file.id)) return;
    const maxPosition = coll.items.reduce(
      (max, item) => Math.max(max, item.position),
      -1,
    );
    coll.items.push({
      id: nextItemId++,
      position: maxPosition + 1,
      file,
    });
  }

  for (const init of options?.collections ?? []) addCollection(init.id, init);

  function collectionOf(id: string): ServerCollection | undefined {
    return collections.get(id);
  }

  function bodyOf(id: string) {
    const coll = collections.get(id);
    if (!coll) return null;
    return collectionBody(coll, files);
  }

  function addItem(collectionId: string, file: FileItem) {
    const coll = collections.get(collectionId);
    if (!coll) throw new Error(`no collection ${collectionId}`);
    addFileToCollection(coll, file);
    return file;
  }

  function removeItem(collectionId: string, fileId: string) {
    const coll = collections.get(collectionId);
    if (!coll) return;
    coll.items = coll.items.filter((item) => item.file.id !== fileId);
  }

  function markTrashed(fileId: string) {
    const file = files.get(fileId);
    if (!file) return;
    const next = { ...file, deleted_at: "2026-01-02T00:00:00Z" };
    files.set(fileId, next);
    for (const coll of collections.values()) {
      coll.items = coll.items.map((item) =>
        item.file.id === fileId ? { ...item, file: next } : item,
      );
    }
  }

  function on(method: string, path: RegExp, handler: Handler) {
    overrides.unshift({ method: method.toUpperCase(), path, handler });
  }

  function defaultAnswer(call: RecordedCall): Response | undefined {
    const { method, path, url, body } = call;

    const detailMatch = /^\/api\/drives\/([^/]+)\/collections\/([^/]+)$/.exec(path);
    if (detailMatch && method === "GET") {
      const [, drive, id] = detailMatch;
      const coll = collections.get(decodeURIComponent(id));
      if (!coll || coll.drive !== decodeURIComponent(drive)) {
        return json({ detail: "Collection not found" }, 404);
      }
      return json(collectionBody(coll, files));
    }

    const listMatch = /^\/api\/drives\/([^/]+)\/collections$/.exec(path);
    if (listMatch && method === "GET") {
      const drive = decodeURIComponent(listMatch[1]);
      return json(
        [...collections.values()]
          .filter((coll) => coll.drive === drive)
          .reverse()
          .map((coll) => summaryBody(coll, files)),
      );
    }
    if (listMatch && method === "POST") {
      const drive = decodeURIComponent(listMatch[1]);
      const payload = (body ?? {}) as { name?: string; description?: string | null };
      const id = `created${String(++createCounter).padStart(5, "0")}`;
      const coll = addCollection(id, {
        drive,
        name: payload.name ?? "New collection",
      });
      coll.description = payload.description ?? null;
      return json(summaryBody(coll, files), 201);
    }

    const removeMatch =
      /^\/api\/drives\/([^/]+)\/collections\/([^/]+)\/items\/remove$/.exec(path);
    if (removeMatch && method === "POST") {
      const coll = collections.get(decodeURIComponent(removeMatch[2]));
      if (!coll) return json({ detail: "Collection not found" }, 404);
      const ids = new Set(
        ((body as { file_ids?: string[] } | null)?.file_ids ?? []).map(String),
      );
      coll.items = coll.items.filter((item) => !ids.has(item.file.id));
      return json(collectionBody(coll, files));
    }

    const addMatch =
      /^\/api\/drives\/([^/]+)\/collections\/([^/]+)\/items$/.exec(path);
    if (addMatch && method === "POST") {
      const drive = decodeURIComponent(addMatch[1]);
      const coll = collections.get(decodeURIComponent(addMatch[2]));
      if (!coll || coll.drive !== drive) {
        return json({ detail: "Collection not found" }, 404);
      }
      const ids = (body as { file_ids?: string[] } | null)?.file_ids ?? [];
      for (const id of ids) {
        const file = files.get(id) ?? makeFile(id, { drive });
        addFileToCollection(coll, file);
      }
      return json(collectionBody(coll, files));
    }

    const deleteItemMatch =
      /^\/api\/drives\/([^/]+)\/collections\/([^/]+)\/items\/(\d+)$/.exec(path);
    if (deleteItemMatch && method === "DELETE") {
      const coll = collections.get(decodeURIComponent(deleteItemMatch[2]));
      if (coll) {
        const id = Number(deleteItemMatch[3]);
        coll.items = coll.items.filter((item) => item.id !== id);
      }
      return new Response(null, { status: 204 });
    }

    const foldersMatch = /^\/api\/drives\/([^/]+)\/folders$/.exec(path);
    if (foldersMatch && method === "GET") {
      const pathParam = url.searchParams.get("path") ?? "";
      return json(pathParam ? [] : folders);
    }

    const fileMatch = /^\/api\/files\/([^/]+)$/.exec(path);
    const fileId = fileMatch ? decodeURIComponent(fileMatch[1]) : "";
    if (fileMatch && method === "GET") {
      const file = files.get(fileId);
      return file ? json(file) : json({ detail: "Not found" }, 404);
    }
    if (fileMatch && method === "DELETE") {
      markTrashed(fileId);
      return new Response(null, { status: 204 });
    }

    const renameMatch = /^\/api\/files\/([^/]+)\/rename$/.exec(path);
    if (renameMatch && method === "PUT") {
      const id = decodeURIComponent(renameMatch[1]);
      const file = files.get(id) ?? makeFile(id);
      const next = {
        ...file,
        filename:
          (body as { new_filename?: string } | null)?.new_filename ??
          file.filename,
      };
      files.set(id, next);
      return json(next);
    }

    const moveOneMatch = /^\/api\/files\/([^/]+)\/move$/.exec(path);
    if (moveOneMatch && method === "PUT") {
      const id = decodeURIComponent(moveOneMatch[1]);
      const file = files.get(id) ?? makeFile(id);
      const next = {
        ...file,
        folder_path:
          (body as { target_folder_path?: string } | null)
            ?.target_folder_path ?? "",
      };
      files.set(id, next);
      return json(next);
    }

    if (path === "/api/files/batch/get" && method === "POST") {
      const ids = (body as { ids?: string[] } | null)?.ids ?? [];
      return json(ids.map((id) => files.get(id) ?? makeFile(id)));
    }

    if (path === "/api/files/batch/delete" && method === "POST") {
      const ids = (body as { ids?: string[] } | null)?.ids ?? [];
      for (const id of ids) markTrashed(id);
      return json({ deleted: ids.length, errors: [] });
    }

    if (path === "/api/files/batch/move" && method === "PUT") {
      const payload =
        (body as { ids?: string[]; target_folder_path?: string } | null) ?? {};
      const ids = payload.ids ?? [];
      for (const id of ids) {
        const file = files.get(id);
        if (file) {
          files.set(id, {
            ...file,
            folder_path: payload.target_folder_path ?? "",
          });
        }
      }
      return json({ moved: ids.length, errors: [], sidecar_errors: [] });
    }

    if (path === "/api/files/batch/tags" && method === "PUT") {
      const ids = (body as { ids?: string[] } | null)?.ids ?? [];
      return json({ updated: ids.length, errors: [] });
    }

    const neighborsMatch = /^\/api\/files\/([^/]+)\/neighbors$/.exec(path);
    if (neighborsMatch) {
      return json({ prev_id: null, next_id: null, position: null, total: null });
    }

    if (path === "/api/addons/status") {
      return json({ addons: {}, slots: {} });
    }

    return undefined;
  }

  const fetchStub = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const req = input instanceof Request ? input : null;
      const url = new URL(req ? req.url : String(input), "http://localhost");
      const method = (init?.method ?? req?.method ?? "GET").toUpperCase();
      const rawBody = init?.body ?? (req ? await req.clone().text() : undefined);
      const signal = init?.signal ?? req?.signal ?? null;
      const call: RecordedCall = {
        method,
        path: url.pathname,
        url,
        body: parseBody(rawBody),
        signal,
      };
      calls.push(call);

      const answered = (async () => {
        let response: Response | undefined;
        for (const override of overrides) {
          if (override.method !== method || !override.path.test(url.pathname)) continue;
          const value = await override.handler(call);
          if (value !== undefined) {
            response = value;
            break;
          }
        }
        if (!response) response = defaultAnswer(call);
        return response ?? json({ detail: "Not Found" }, 404);
      })();

      if (!signal) return answered;
      if (signal.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }
      return await new Promise<Response>((resolve, reject) => {
        const abort = () => reject(new DOMException("Aborted", "AbortError"));
        signal.addEventListener("abort", abort, { once: true });
        answered.then(
          (value) => {
            signal.removeEventListener("abort", abort);
            resolve(value);
          },
          (error) => {
            signal.removeEventListener("abort", abort);
            reject(error);
          },
        );
      });
    },
  );

  return {
    fetch: fetchStub,
    calls,
    collections,
    addCollection,
    addItem,
    removeItem,
    markTrashed,
    collection: collectionOf,
    body: bodyOf,
    on,
    clearCalls() {
      calls.length = 0;
    },
    callsTo(method: string, path: RegExp) {
      return calls.filter(
        (call) => call.method === method.toUpperCase() && path.test(call.path),
      );
    },
  };
}

export function installWideMatchMedia(): void {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: true,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => true,
    }),
  });
}
