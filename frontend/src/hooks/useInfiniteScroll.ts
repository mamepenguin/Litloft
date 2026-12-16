"use client";

import { useCallback, useEffect, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from "react";
import { useScrollContainer } from "@/lib/scrollContainer";

interface FetchResult<T> {
  data: T[];
  total: number;
}

interface InitialHydration<T> {
  items: T[];
  total: number;
  page: number;
}

interface UseInfiniteScrollOptions<T> {
  fetchPage: (page: number, limit: number) => Promise<FetchResult<T>>;
  limit?: number;
  disabled?: boolean;
  initial?: InitialHydration<T> | null;
  revalidateInitial?: boolean;
  backgroundReload?: boolean;
  fetchReload?: (loadedPages: number) => Promise<FetchResult<T>>;
  onReloadApply?: (result: FetchResult<T>) => void;
  onFirstPageSettled?: () => void;
  canAppend?: () => boolean;
}

interface LoadPageOptions {
  fetchLimit?: number;
  loadedPages?: number;
  showLoading?: boolean;
  preserveOnError?: boolean;
}

export interface UseInfiniteScrollReturn<T> {
  items: T[];
  total: number;
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  pagesLoaded: number;
  sentinelRef: RefObject<HTMLDivElement | null>;
  reset: () => void;
  reload: () => void;
  reloadAppliedVersion: number;
  answered: boolean;
  setItems: Dispatch<SetStateAction<T[]>>;
  setTotal: Dispatch<SetStateAction<number>>;
}

export function useInfiniteScroll<T>({
  fetchPage,
  limit = 30,
  disabled = false,
  initial = null,
  revalidateInitial = false,
  backgroundReload = false,
  fetchReload,
  onReloadApply,
  onFirstPageSettled,
  canAppend,
}: UseInfiniteScrollOptions<T>): UseInfiniteScrollReturn<T> {
  const [items, setItems] = useState<T[]>(() => initial?.items ?? []);
  const [total, setTotal] = useState(() => initial?.total ?? 0);
  const [loading, setLoading] = useState(() => initial == null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [pagesLoaded, setPagesLoaded] = useState(() => initial?.page ?? 0);
  const [reachedEnd, setReachedEnd] = useState(false);
  const [answered, setAnswered] = useState(() => initial != null);
  const [reloading, setReloading] = useState(false);
  const [reloadAppliedVersion, setReloadAppliedVersion] = useState(0);
  const [epoch, setEpoch] = useState(0);
  const pageRef = useRef(initial?.page ?? 1);
  const hydratedRef = useRef(initial != null);
  const fetchIdRef = useRef(0);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const scrollContainer = useScrollContainer();

  const mountedRef = useRef(true);
  const reloadActiveRef = useRef(false);
  const reloadStaleRef = useRef(false);
  const reloadSeqRef = useRef(0);
  const runReloadRef = useRef<() => void>(() => {});
  const onFirstPageSettledRef = useRef(onFirstPageSettled);
  onFirstPageSettledRef.current = onFirstPageSettled;
  const canAppendRef = useRef(canAppend);
  canAppendRef.current = canAppend;
  const optionsRef = useRef({ fetchPage, limit, fetchReload, onReloadApply });
  optionsRef.current = { fetchPage, limit, fetchReload, onReloadApply };

  const hasMore = !reachedEnd && items.length < total;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadPage = useCallback(
    async (
      pageNum: number,
      append: boolean,
      {
        fetchLimit = limit,
        loadedPages = pageNum,
        showLoading = true,
        preserveOnError = false,
      }: LoadPageOptions = {},
    ) => {
      const id = ++fetchIdRef.current;
      if (append) {
        setLoadingMore(true);
      } else if (showLoading) {
        setLoading(true);
      }
      try {
        const result = await fetchPage(pageNum, fetchLimit);
        if (fetchIdRef.current !== id) return;
        if (append) {
          setItems((prev) => [...prev, ...result.data]);
          // An empty append means the server has no more pages, even if
          // items.length < total. This can happen when the initial hydration
          // used a different page size (e.g. search popup limit=8 vs page
          // limit=30), causing a gap that prevents items.length from ever
          // reaching total.
          if (result.data.length === 0) {
            setReachedEnd(true);
          }
        } else {
          setItems(result.data);
          setReachedEnd(false);
        }
        setTotal(result.total);
        pageRef.current = loadedPages;
        setPagesLoaded(loadedPages);
      } catch {
        if (fetchIdRef.current !== id) return;
        if (!append && !preserveOnError) {
          setItems([]);
          setTotal(0);
        }
      } finally {
        if (fetchIdRef.current === id) {
          setLoading(false);
          setLoadingMore(false);
          if (!append) {
            setAnswered(true);
            onFirstPageSettledRef.current?.();
          }
        }
      }
    },
    [fetchPage, limit],
  );

  const reset = useCallback(() => {
    fetchIdRef.current++;
    reloadSeqRef.current++;
    reloadActiveRef.current = false;
    reloadStaleRef.current = false;
    pageRef.current = 1;
    hydratedRef.current = false;
    setItems([]);
    setTotal(0);
    setPagesLoaded(0);
    setLoading(true);
    setLoadingMore(false);
    setReachedEnd(false);
    setAnswered(false);
    setReloading(false);
    setEpoch((e) => e + 1);
  }, []);

  const runReload = useCallback(() => {
    if (!backgroundReload) return;
    if (!mountedRef.current) return;
    if (reloadActiveRef.current) {
      reloadStaleRef.current = true;
      return;
    }
    reloadActiveRef.current = true;
    reloadStaleRef.current = false;
    setReloading(true);
    fetchIdRef.current++;
    setLoadingMore(false);
    const seq = ++reloadSeqRef.current;
    const pages = Math.max(1, pageRef.current);
    void (async () => {
      try {
        const { fetchPage: latestFetchPage, limit: latestLimit, fetchReload: latestFetchReload, onReloadApply: latestApply } =
          optionsRef.current;
        const result = latestFetchReload
          ? await latestFetchReload(pages)
          : await latestFetchPage(1, latestLimit * pages);
        if (!mountedRef.current || seq !== reloadSeqRef.current) return;
        setItems(result.data);
        setReachedEnd(false);
        setTotal(result.total);
        pageRef.current = pages;
        setPagesLoaded(pages);
        latestApply?.(result);
        setReloadAppliedVersion((version) => version + 1);
      } catch {
        if (!mountedRef.current || seq !== reloadSeqRef.current) return;
      } finally {
        if (mountedRef.current && seq === reloadSeqRef.current) {
          reloadActiveRef.current = false;
          setReloading(false);
          const stale = reloadStaleRef.current;
          reloadStaleRef.current = false;
          if (stale) runReloadRef.current();
        }
      }
    })();
  }, [backgroundReload]);
  runReloadRef.current = runReload;

  const reload = useCallback(() => {
    runReload();
  }, [runReload]);

  useEffect(() => {
    if (disabled) {
      setLoading(false);
      return;
    }
    if (hydratedRef.current && epoch === 0) {
      // First render after hydration from a snapshot. By default this is a
      // pure restore; callers that need freshness can opt into a background
      // revalidation that keeps the restored page depth intact.
      hydratedRef.current = false;
      if (revalidateInitial) {
        if (backgroundReload) {
          runReload();
        } else {
          const pagesToReload = Math.max(1, pageRef.current);
          loadPage(1, false, {
            fetchLimit: limit * pagesToReload,
            loadedPages: pagesToReload,
            showLoading: false,
            preserveOnError: true,
          });
        }
      }
      return;
    }
    loadPage(1, false);
  }, [loadPage, disabled, epoch, limit, revalidateInitial, backgroundReload, runReload]);

  useEffect(() => {
    if (disabled || !hasMore || loadingMore || loading || reloading) return;
    const el = sentinelRef.current;
    if (!el) return;

    // The margin only extends the root's own box. With the viewport as
    // root, a scrolling ancestor clips the sentinel first, and the margin
    // never takes effect.
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (
          entry.isIntersecting &&
          !reloadActiveRef.current &&
          (canAppendRef.current?.() ?? true)
        ) {
          loadPage(pageRef.current + 1, true);
        }
      },
      { root: scrollContainer?.current ?? null, rootMargin: "0px 0px 400px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [disabled, hasMore, loadingMore, loading, reloading, loadPage, scrollContainer]);

  return {
    items, total, loading, loadingMore, hasMore, pagesLoaded, sentinelRef,
    reset, reload, reloadAppliedVersion, answered, setItems, setTotal,
  };
}
