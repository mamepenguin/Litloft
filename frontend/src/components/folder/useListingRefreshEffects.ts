"use client";

import { useEffect, useRef, useState } from "react";

import { useWebSocketRefresh } from "@/hooks/useWebSocketRefresh";
import type { SortField, TrustFilter } from "@/types";

const STRUCTURE_EVENTS = ["drive.structure_changed", "drive.file_updated"];

interface UseListingRefreshEffectsParams {
  listingKey: string;
  isInScope: boolean;
  isWatchHistory: boolean;
  foldersApply: boolean;
  waiting: boolean;
  pagesLoaded: number;
  sort: SortField;
  trustFilter: TrustFilter | null;
  refreshKey: number;
  driveName: string;
  reset: () => void;
  reload: () => void;
  requestFolders: () => void;
  scrollToTop: () => void;
  fetchRecentFiles: () => void;
}

export function useListingRefreshEffects({
  listingKey,
  isInScope,
  isWatchHistory,
  foldersApply,
  waiting,
  pagesLoaded,
  sort,
  trustFilter,
  refreshKey,
  driveName,
  reset,
  reload,
  requestFolders,
  scrollToTop,
  fetchRecentFiles,
}: UseListingRefreshEffectsParams): void {
  const [wsRefreshKey, setWsRefreshKey] = useState(0);
  useWebSocketRefresh(
    STRUCTURE_EVENTS,
    () => {
      setWsRefreshKey((k) => k + 1);
    },
    driveName,
  );
  const combinedRefreshKey = refreshKey + wsRefreshKey;
  const waitingRef = useRef(waiting);
  waitingRef.current = waiting;
  const pagesLoadedRef = useRef(pagesLoaded);
  pagesLoadedRef.current = pagesLoaded;
  const sortRef = useRef(sort);
  sortRef.current = sort;
  const trustFilterRef = useRef(trustFilter);
  trustFilterRef.current = trustFilter;

  // On first render after hydration the key matches, so neither reset nor the
  // scrollTo fires — which is exactly what we want for restoration.
  const prevResetKeyRef = useRef("");
  useEffect(() => {
    if (prevResetKeyRef.current && prevResetKeyRef.current !== listingKey) {
      reset();
      scrollToTop();
    }
    prevResetKeyRef.current = listingKey;
  }, [listingKey, reset, scrollToTop]);

  useEffect(() => {
    if (combinedRefreshKey === 0) return;
    if (isWatchHistory) {
      fetchRecentFiles();
      return;
    }
    if (isInScope) {
      if (waitingRef.current) {
        if (foldersApply) requestFolders();
        reset();
        return;
      }
      if (
        pagesLoadedRef.current > 16 ||
        sortRef.current === "random" ||
        trustFilterRef.current
      ) {
        if (foldersApply) requestFolders();
        reset();
        scrollToTop();
        return;
      }
      reload();
      return;
    }
    if (foldersApply) requestFolders();
    reset();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- intentionally triggered only by combinedRefreshKey
  }, [combinedRefreshKey]);
}
