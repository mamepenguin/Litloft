"use client";

import { useEffect, useRef, type RefObject } from "react";

import { removeListSnapshot, saveListSnapshot } from "@/lib/listSnapshot";
import type { FileItem, FileKind, Folder, SortField, SortOrder, TrustFilter, ViewMode } from "@/types";

/**
 * How long scrolling must be idle before the list snapshot is
 * re-persisted. Long enough that a continuous scroll writes once at the
 * end instead of once per frame, short enough that a quick flick
 * followed by a click still records where the user stopped.
 */
const SNAPSHOT_SAVE_DEBOUNCE_MS = 150;

interface UseListingSnapshotPersistenceParams {
  snapshotKey: string;
  files: FileItem[];
  folders: Folder[];
  total: number;
  pagesLoaded: number;
  sort: SortField;
  order: SortOrder;
  typeFilter: FileKind | null;
  trustFilter: TrustFilter | null;
  viewMode: ViewMode;
  inScope: boolean;
  waiting: boolean;
  scrollContainerRef: RefObject<HTMLElement | null> | null | undefined;
  scrollRestored: boolean;
}

export function useListingSnapshotPersistence({
  snapshotKey,
  files,
  folders,
  total,
  pagesLoaded,
  sort,
  order,
  typeFilter,
  trustFilter,
  viewMode,
  inScope,
  waiting,
  scrollContainerRef,
  scrollRestored,
}: UseListingSnapshotPersistenceParams): void {
  const isInitialSnapshotSaveRef = useRef(true);
  const flushSnapshotRef = useRef<(() => void) | null>(null);
  // Last scroll offset observed while this component's DOM was still
  // mounted. `save` persists THIS, never a fresh DOM read: the scroll
  // container belongs to TwoPaneLayout and outlives us, so by the time
  // the unmount flush runs the container has collapsed and `scrollTop` reads 0.
  const lastScrollYRef = useRef(0);
  useEffect(() => {
    const container = scrollContainerRef?.current ?? null;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const rememberScrollY = () => {
      lastScrollYRef.current = container ? container.scrollTop : window.scrollY;
    };
    // Mount and every dependency change: the DOM is alive here, and the
    // restore layout effect has already run, so this picks up a
    // hydrated offset even when the user has not scrolled yet.
    rememberScrollY();

    const save = () => {
      if (timer != null) {
        clearTimeout(timer);
        timer = null;
      }
      if (!inScope) return;
      if (!scrollRestored) return;
      if (waiting) return;
      if (sort === "random") return;
      // A trust-filtered listing is a subset. Saving it under the ordinary
      // key would rehydrate those rows as the complete folder on return —
      // and keep them if revalidation then fails.
      if (trustFilter) return;
      if (files.length === 0 && folders.length === 0) {
        removeListSnapshot(snapshotKey);
        return;
      }
      saveListSnapshot({
        key: snapshotKey,
        scrollY: lastScrollYRef.current,
        pagesLoaded,
        items: files,
        total,
        folders,
        filters: { sort, order, typeFilter, viewMode },
      });
    };

    const scheduleSave = () => {
      rememberScrollY();
      if (timer != null) clearTimeout(timer);
      if (!inScope || !scrollRestored || waiting) {
        timer = null;
        return;
      }
      timer = setTimeout(save, SNAPSHOT_SAVE_DEBOUNCE_MS);
    };

    // `pagehide` still has a live DOM, so refresh before writing.
    const saveNow = () => {
      rememberScrollY();
      save();
    };

    // Skip the very first effect pass so we don't overwrite a freshly loaded
    // snapshot with scrollY=0 before the restore layout effect has run.
    if (isInitialSnapshotSaveRef.current) {
      isInitialSnapshotSaveRef.current = false;
    } else {
      scheduleSave();
    }

    flushSnapshotRef.current = save;

    const scrollTarget: EventTarget = container ?? window;
    scrollTarget.addEventListener("scroll", scheduleSave, { passive: true } as AddEventListenerOptions);
    // pagehide fires at the last moment the page is alive; skip the debounce
    // so the synchronous write still lands before the document is torn down.
    window.addEventListener("pagehide", saveNow);
    return () => {
      scrollTarget.removeEventListener("scroll", scheduleSave);
      window.removeEventListener("pagehide", saveNow);
      // Dropping a pending write is safe here but not on unmount: this
      // cleanup runs on every dependency change, and the next effect
      // pass immediately re-schedules. Unmount has no next pass, so it
      // is handled separately below.
      if (timer != null) clearTimeout(timer);
    };
  }, [files, folders, total, pagesLoaded, sort, order, typeFilter, trustFilter, viewMode, inScope, waiting, snapshotKey, scrollContainerRef, scrollRestored]);

  // Flush a pending snapshot write on unmount. `pagehide` covers a real
  // page teardown, but an in-app navigation unmounts this component
  // without firing it, and the debounce means a write is usually still
  // pending — dropping it would lose the scroll position the user is
  // about to come back to.
  useEffect(() => () => { flushSnapshotRef.current?.(); }, []);
}
