"use client";

import { useCallback, useEffect, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from "react";

import { getFolders } from "@/lib/api";
import type { FileItem, Folder } from "@/types";

function scrollListingToTop(
  scrollContainer: RefObject<HTMLElement | null> | null | undefined,
): void {
  const el = scrollContainer?.current;
  if (el) {
    if (typeof el.scrollTo === "function") el.scrollTo({ top: 0 });
    else el.scrollTop = 0;
  } else {
    window.scrollTo({ top: 0 });
  }
}

interface UseListingFoldersParams {
  hydrationInitial: boolean;
  hydrationFoldersPresent: boolean;
  hydrationScrollY: number | null;
  listingKey: string;
  isInScope: boolean;
  foldersApply: boolean;
  isSearch: boolean;
  driveName: string;
  folderPath?: string;
  fetchPage: (page: number, limit: number) => Promise<{ data: FileItem[]; total: number }>;
  setFolders: Dispatch<SetStateAction<Folder[]>>;
  scrollContainer: RefObject<HTMLElement | null> | null | undefined;
}

export interface UseListingFoldersReturn {
  foldersPending: boolean;
  settledListingKey: string | null;
  waitingGateRef: RefObject<boolean>;
  onFirstPageSettled: () => void;
  canAppend: () => boolean;
  fetchBackgroundReload: (loadedPages: number) => Promise<{ data: FileItem[]; total: number }>;
  applyBackgroundReload: () => void;
  requestFolders: () => void;
  scrollToTop: () => void;
}

export function useListingFolders({
  hydrationInitial,
  hydrationFoldersPresent,
  hydrationScrollY,
  listingKey,
  isInScope,
  foldersApply,
  isSearch,
  driveName,
  folderPath,
  fetchPage,
  setFolders,
  scrollContainer,
}: UseListingFoldersParams): UseListingFoldersReturn {
  const [foldersPending, setFoldersPending] = useState(
    () => isInScope && foldersApply && !hydrationFoldersPresent,
  );
  const [settledListingKey, setSettledListingKey] = useState<string | null>(
    () => (isInScope && hydrationInitial ? listingKey : null),
  );
  const listingKeyRef = useRef(listingKey);
  listingKeyRef.current = listingKey;
  const waitingGateRef = useRef(false);
  const folderRequestIdRef = useRef(0);
  const pendingReloadFoldersRef = useRef<Folder[] | null>(null);
  const hydratedFoldersRef = useRef(hydrationFoldersPresent);

  const canAppend = useCallback(() => !waitingGateRef.current, []);
  const onFirstPageSettled = useCallback(() => {
    setSettledListingKey(listingKeyRef.current);
  }, []);

  const fetchBackgroundReload = useCallback(
    async (loadedPages: number) => {
      const filesPromise = fetchPage(1, 30 * loadedPages);
      if (!foldersApply) {
        pendingReloadFoldersRef.current = null;
        return await filesPromise;
      }
      const [fileResult, freshFolders] = await Promise.all([
        filesPromise,
        getFolders(driveName, folderPath),
      ]);
      pendingReloadFoldersRef.current = freshFolders;
      return fileResult;
    },
    [fetchPage, foldersApply, driveName, folderPath],
  );

  const applyBackgroundReload = useCallback(() => {
    if (!foldersApply) return;
    const freshFolders = pendingReloadFoldersRef.current;
    pendingReloadFoldersRef.current = null;
    if (freshFolders != null) setFolders(freshFolders);
  }, [foldersApply, setFolders]);

  const scrollToTop = useCallback(() => {
    scrollListingToTop(scrollContainer);
  }, [scrollContainer]);

  const requestFolders = useCallback(() => {
    if (!foldersApply) return;
    const requestId = ++folderRequestIdRef.current;
    if (isInScope) setFoldersPending(true);
    getFolders(driveName, folderPath)
      .then((result) => {
        if (folderRequestIdRef.current !== requestId) return;
        setFolders(result);
        if (isInScope) setFoldersPending(false);
      })
      .catch(() => {
        if (folderRequestIdRef.current !== requestId) return;
        setFolders([]);
        if (isInScope) setFoldersPending(false);
      });
  }, [foldersApply, isInScope, driveName, folderPath, setFolders]);

  useEffect(() => () => { folderRequestIdRef.current++; }, []);

  useEffect(() => {
    if (isSearch || !foldersApply) {
      folderRequestIdRef.current++;
      setFolders([]);
      setFoldersPending(false);
      return;
    }
    if (hydratedFoldersRef.current) {
      hydratedFoldersRef.current = false;
      return;
    }
    requestFolders();
  }, [isSearch, foldersApply, requestFolders, setFolders]);

  const didMountScrollRef = useRef(false);
  useEffect(() => {
    if (didMountScrollRef.current) return;
    didMountScrollRef.current = true;
    if (!isInScope || hydrationScrollY != null) return;
    scrollToTop();
  }, [isInScope, hydrationScrollY, scrollToTop]);

  return {
    foldersPending,
    settledListingKey,
    waitingGateRef,
    onFirstPageSettled,
    canAppend,
    fetchBackgroundReload,
    applyBackgroundReload,
    requestFolders,
    scrollToTop,
  };
}
