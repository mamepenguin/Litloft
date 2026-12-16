"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getWatchProgress, saveWatchProgress } from "./api";
import { getSavedProgress, saveProgress } from "./recentlyPlayed";
import { useProfile } from "@/components/ProfileProvider";

export const PDF_PAGE_SAVE_DELAY_MS = 1000;

export interface UsePdfPageProgressOptions {
  fileId: string;
  /** A page asked for in the URL (`?page=`). Outranks the stored page. */
  requestedPage?: number;
  goTo: (page: number) => void;
}

export interface UsePdfPageProgressResult {
  /** Call from the document's load event. */
  documentLoaded: (numPages: number) => void;
  /**
   * Call only when the reader moves the page. Pages set any other way —
   * a restore, a clamp, `?page=`, a spread regrouping — are not what the
   * reader chose, and are never saved.
   */
  pageTurned: (page: number) => void;
  /**
   * The page the viewer opens on, or `null` until both the document and
   * any resume read have answered.
   */
  openingPage: number | null;
}

interface PendingSave {
  fileId: string;
  page: number;
  numPages: number;
}

function isPage(value: number | undefined): value is number {
  return value !== undefined && Number.isInteger(value) && value > 0;
}

/**
 * Stores the page in WatchHistory's position and the page count in its
 * duration, so the continue-watching gate and progress bars read a PDF the
 * same way as a video. Page 1 is never written: opening a two-page PDF would
 * otherwise record it as half read.
 */
export function usePdfPageProgress({
  fileId,
  requestedPage,
  goTo,
}: UsePdfPageProgressOptions): UsePdfPageProgressResult {
  const { nickname } = useProfile();

  const hasProfileRef = useRef(nickname !== null);
  hasProfileRef.current = nickname !== null;
  const fileIdRef = useRef(fileId);
  fileIdRef.current = fileId;
  const requestedPageRef = useRef(requestedPage);
  requestedPageRef.current = requestedPage;
  const goToRef = useRef(goTo);
  goToRef.current = goTo;

  const [opening, setOpening] = useState<{
    visit: number;
    fileId: string;
    page: number;
  } | null>(null);
  const visitRef = useRef(0);
  const previousFileIdRef = useRef(fileId);

  const loadedRef = useRef<{ fileId: string; numPages: number } | null>(null);
  const readRef = useRef<{
    fileId: string;
    done: boolean;
    saved: number | null;
  } | null>(null);
  const readTokenRef = useRef<object | null>(null);
  const openingRef = useRef<{ visit: number; fileId: string; page: number } | null>(
    null,
  );
  const pendingRef = useRef<PendingSave | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  if (previousFileIdRef.current !== fileId) {
    previousFileIdRef.current = fileId;
    visitRef.current += 1;
    loadedRef.current = null;
    readRef.current = null;
    readTokenRef.current = null;
    openingRef.current = null;
  }

  const write = useCallback((save: PendingSave) => {
    if (hasProfileRef.current) {
      saveWatchProgress(save.fileId, save.page, save.numPages).catch(() => {
        // Fire-and-forget: a lost marker must not disturb reading.
      });
    } else {
      saveProgress(save.fileId, save.page, save.numPages);
    }
  }, []);

  const flush = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const pending = pendingRef.current;
    pendingRef.current = null;
    if (pending) write(pending);
  }, [write]);

  const resolveOpening = useCallback(() => {
    const id = fileIdRef.current;
    const loaded = loadedRef.current;
    if (!loaded || loaded.fileId !== id) return;
    if (openingRef.current?.visit === visitRef.current) return;

    const requested = requestedPageRef.current;
    let page: number;
    let restored = false;
    if (isPage(requested)) {
      page = Math.min(Math.max(1, requested), loaded.numPages);
    } else {
      const read = readRef.current;
      if (!read || read.fileId !== id || !read.done) return;
      const saved = read.saved;
      if (
        typeof saved === "number" &&
        Number.isInteger(saved) &&
        saved >= 2 &&
        saved < loaded.numPages
      ) {
        page = saved;
        restored = true;
      } else {
        page = 1;
      }
    }

    const resolved = { visit: visitRef.current, fileId: id, page };
    openingRef.current = resolved;
    setOpening(resolved);
    if (restored) goToRef.current(page);
  }, []);

  useEffect(() => {
    return () => {
      flush();
      loadedRef.current = null;
    };
  }, [fileId, flush]);

  useEffect(() => {
    const id = fileId;
    const token = {};
    readTokenRef.current = token;
    readRef.current = null;

    if (isPage(requestedPageRef.current)) {
      resolveOpening();
      return () => {
        if (readTokenRef.current === token) readTokenRef.current = null;
      };
    }

    const read = hasProfileRef.current
      ? getWatchProgress(id).then((p) => p.position)
      : Promise.resolve(getSavedProgress(id));

    read.then(
      (saved) => {
        if (readTokenRef.current !== token) return;
        readRef.current = {
          fileId: id,
          done: true,
          saved: typeof saved === "number" ? saved : null,
        };
        resolveOpening();
      },
      () => {
        if (readTokenRef.current !== token) return;
        readRef.current = { fileId: id, done: true, saved: null };
        resolveOpening();
      },
    );

    return () => {
      if (readTokenRef.current === token) readTokenRef.current = null;
    };
  }, [fileId, resolveOpening]);

  useEffect(() => {
    if (!isPage(requestedPage)) return;
    readTokenRef.current = null;
    readRef.current = null;
    resolveOpening();
  }, [requestedPage, fileId, resolveOpening]);

  const documentLoaded = useCallback(
    (numPages: number) => {
      const id = fileIdRef.current;
      if (loadedRef.current?.fileId === id) {
        loadedRef.current = { fileId: id, numPages };
        return;
      }
      loadedRef.current = { fileId: id, numPages };
      resolveOpening();
    },
    [resolveOpening],
  );

  const pageTurned = useCallback(
    (page: number) => {
      const loaded = loadedRef.current;
      if (!loaded) return;
      readTokenRef.current = null;
      if (openingRef.current?.visit !== visitRef.current) {
        readRef.current = { fileId: loaded.fileId, done: true, saved: null };
        resolveOpening();
      }
      if (!Number.isInteger(page) || page < 2 || page > loaded.numPages) return;
      pendingRef.current = {
        fileId: loaded.fileId,
        page,
        numPages: loaded.numPages,
      };
      if (timerRef.current !== null) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        const pending = pendingRef.current;
        pendingRef.current = null;
        if (pending) write(pending);
      }, PDF_PAGE_SAVE_DELAY_MS);
    },
    [resolveOpening, write],
  );

  const openingPage =
    opening &&
    opening.visit === visitRef.current &&
    opening.fileId === fileId
      ? opening.page
      : null;

  return { documentLoaded, pageTurned, openingPage };
}
