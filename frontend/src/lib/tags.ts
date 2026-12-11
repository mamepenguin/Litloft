/**
 * ``.md`` files treat frontmatter as the source of truth: writing
 * directly to ``File.tags`` for a ``.md`` gets overwritten on the next
 * scanner pass.
 *
 * The 500ms debounce: chip edits are punctuated user actions (Enter / ×
 * click), not streaming keystrokes. 500ms still coalesces typical
 * correction sequences (add → realise typo → remove → re-add) while
 * feeling immediate on LAN.
 */

import type { FileItem } from "@/types";
import { updateFileTags as updateFileTagsFlat } from "@/lib/api";
import {
  getFileTextContent,
  putFileTextContent,
} from "@/lib/fileContent";
import { editTags, extractValidTags } from "@/lib/frontmatter";

export { ConflictError } from "@/lib/fileContent";
export { TagEditRefusedError } from "@/lib/frontmatter";

export const TAG_SAVE_DEBOUNCE_MS = 500;

type TagSaveFile = Pick<FileItem, "id" | "mime_type" | "filename"> & {
  tags?: string[];
};

function isMarkdown(file: Pick<FileItem, "mime_type" | "filename">): boolean {
  if (file.mime_type === "text/markdown") return true;
  // Some seeds / older rows report "text/plain" for .md — lean on the
  // extension as the tiebreaker rather than rejecting user intent.
  return file.filename.toLowerCase().endsWith(".md");
}

export async function saveFileTags(
  file: TagSaveFile,
  tags: string[],
  base?: string[]
): Promise<void> {
  // Non-.md files keep `File.tags` canonical, so a caller that forgot to
  // pre-filter would get a 422 from core instead of the silent-drop
  // semantics the UI expects.
  const cleaned = extractValidTags({ tags });
  if (isMarkdown(file)) {
    await saveMarkdownTags(file, tags, base);
    return;
  }
  await updateFileTagsFlat(file.id, cleaned);
}

function twoArgumentAdditions(tags: string[], known: string[] | undefined): string[] {
  if (known === undefined) return [...tags];
  const seen = new Set(known.map((tag) => tag.toLowerCase()));
  return tags.filter((tag) => !seen.has(tag.toLowerCase()));
}

async function saveMarkdownTags(
  file: TagSaveFile,
  tags: string[],
  base: string[] | undefined
): Promise<void> {
  const remove = base ? base.filter((tag) => !tags.includes(tag)) : [];
  const add = base ? tags.filter((tag) => !base.includes(tag)) : twoArgumentAdditions(tags, file.tags);
  if (remove.length === 0 && add.length === 0) return;
  const { content, etag } = await getFileTextContent(file.id);
  const next = editTags(content, remove, add);
  if (next === content) return;
  await putFileTextContent(file.id, next, etag);
}

export interface DebouncedTagSaver {
  schedule(tags: string[]): void;
  flush(): Promise<void>;
  cancel(): void;
  isIdle(): boolean;
  setBase(tags: string[]): void;
}

/**
 * The saver is bound to a single file. In React, wrap it in a ``useMemo``
 * keyed on ``file.id`` and return ``saver.cancel`` from a ``useEffect``
 * cleanup; forgetting the cleanup lets a debounced save land after the
 * user has already navigated away from the file.
 */
export function createDebouncedTagSaver(
  file: TagSaveFile,
  opts: {
    initialBase?: string[];
    onError?: (err: Error, base: string[]) => void;
    onSaveSuccess?: (tags: string[]) => void;
    delayMs?: number;
  } = {}
): DebouncedTagSaver {
  const delayMs = opts.delayMs ?? TAG_SAVE_DEBOUNCE_MS;
  let base = [...(opts.initialBase ?? [])];
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pendingTags: string[] | null = null;
  let waitingTags: string[] | null = null;
  let inflight: Promise<void> | null = null;
  let cancelled = false;

  function isIdle(): boolean {
    return timer === null && inflight === null;
  }

  function hasDifference(screen: readonly string[]): boolean {
    return (
      base.some((tag) => !screen.includes(tag)) ||
      screen.some((tag) => !base.includes(tag))
    );
  }

  function succeed(screen: string[]) {
    base = [...screen];
    opts.onSaveSuccess?.(screen);
  }

  function start(screen: string[]) {
    inflight = execute(screen);
  }

  async function execute(screen: string[]) {
    let failure: Error | null = null;
    try {
      await saveFileTags(file, screen, base);
    } catch (err) {
      failure = err as Error;
    }
    inflight = null;
    if (cancelled) return;
    if (failure) {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      pendingTags = null;
      waitingTags = null;
      opts.onError?.(failure, [...base]);
      return;
    }
    succeed(screen);
    if (waitingTags !== null) {
      const next = waitingTags;
      waitingTags = null;
      // The queued burst starts without its own delay, as if its timer had
      // fired against the base this save just set.
      if (hasDifference(next)) start(next);
      else succeed(next);
    }
  }

  function fire() {
    timer = null;
    const screen = pendingTags ?? [];
    pendingTags = null;
    if (inflight) {
      waitingTags = screen;
      return;
    }
    if (hasDifference(screen)) start(screen);
    else succeed(screen);
  }

  return {
    schedule(tags: string[]) {
      cancelled = false;
      pendingTags = tags;
      if (timer) clearTimeout(timer);
      timer = setTimeout(fire, delayMs);
    },
    async flush() {
      if (timer) {
        clearTimeout(timer);
        timer = null;
        const screen = pendingTags ?? [];
        pendingTags = null;
        if (inflight) waitingTags = screen;
        else if (hasDifference(screen)) start(screen);
        else succeed(screen);
      }
      while (inflight) await inflight;
    },
    cancel() {
      cancelled = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      pendingTags = null;
      waitingTags = null;
    },
    isIdle,
    setBase(tags: string[]) {
      if (isIdle()) base = [...tags];
    },
  };
}
