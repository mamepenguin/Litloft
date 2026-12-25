"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";

import { getCollection, removeCollectionItems } from "@/lib/api";
import { REQUEST_TIMEOUT_MS } from "@/lib/batchChunks";
import { subscribeCollectionChanged } from "@/lib/collectionChanged";
import { useSelection } from "@/hooks/useSelection";
import { useToast } from "@/components/ToastProvider";
import type { CollectionDetail, CollectionItemEntry } from "@/types";

interface UseCollectionPageOptions {
  drive: string;
  collectionId: string;
  fileId: string | null;
}

export interface RemoveDialogState {
  ids: string[];
  removing: boolean;
  error: string | null;
}

function keyOf(drive: string, collectionId: string) {
  return `${drive}\u0000${collectionId}`;
}

/** Local reorders do not renumber `position`, so the drawn order decides. */
function putBack(
  items: CollectionItemEntry[],
  removed: CollectionItemEntry,
  before: CollectionItemEntry[],
): CollectionItemEntry[] {
  const earlier = new Set(
    before
      .slice(0, before.findIndex((item) => item.file.id === removed.file.id))
      .map((item) => item.file.id),
  );
  const at = items.findLastIndex((item) => earlier.has(item.file.id)) + 1;
  return [...items.slice(0, at), removed, ...items.slice(at)];
}

export function useCollectionPage({
  drive,
  collectionId,
  fileId,
}: UseCollectionPageOptions) {
  const t = useTranslations("collection");
  const toast = useToast();
  const {
    selectedIds,
    count: selectedCount,
    toggle,
    selectRange,
    selectAll,
    replace,
    keepOnly,
    clear: clearSelected,
  } = useSelection();
  const [detail, setDetail] = useState<CollectionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [removeDialog, setRemoveDialog] = useState<RemoveDialogState | null>(
    null,
  );

  const key = keyOf(drive, collectionId);
  const keyRef = useRef(key);
  keyRef.current = key;
  const detailRef = useRef<CollectionDetail | null>(detail);
  detailRef.current = detail;
  const aliveRef = useRef(true);
  const clockRef = useRef(0);
  const pendingRef = useRef(new Map<string, number>());
  const succeededRef = useRef(new Map<string, number>());
  const removingRef = useRef(false);
  const [session, setSession] = useState(0);
  const sessionRef = useRef(0);
  const dialogStepRef = useRef(0);
  const controllersRef = useRef(new Set<AbortController>());

  useEffect(() => {
    const controllers = controllersRef.current;
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      for (const controller of controllers) controller.abort();
      controllers.clear();
    };
  }, []);

  const addPending = useCallback((ids: readonly string[]) => {
    for (const id of ids) {
      pendingRef.current.set(id, (pendingRef.current.get(id) ?? 0) + 1);
    }
  }, []);

  const removePending = useCallback((ids: readonly string[]) => {
    for (const id of ids) {
      const count = pendingRef.current.get(id);
      if (count === undefined) continue;
      if (count <= 1) pendingRef.current.delete(id);
      else pendingRef.current.set(id, count - 1);
    }
  }, []);

  const filterItems = useCallback(
    (items: CollectionItemEntry[], requestStart: number) =>
      items.filter((item) => {
        const id = item.file.id;
        if (pendingRef.current.has(id)) return false;
        const answeredAt = succeededRef.current.get(id);
        return answeredAt === undefined || answeredAt < requestStart;
      }),
    [],
  );

  const sendRemove = useCallback(
    async (ids: string[]) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
      controllersRef.current.add(controller);
      try {
        return await removeCollectionItems(drive, collectionId, ids, {
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timer);
        controllersRef.current.delete(controller);
      }
    },
    [drive, collectionId],
  );

  const load = useCallback(async () => {
    const keyAtStart = keyOf(drive, collectionId);
    const requestStart = ++clockRef.current;
    setLoading(true);
    setNotFound(false);
    try {
      const data = await getCollection(drive, collectionId);
      if (!aliveRef.current || keyRef.current !== keyAtStart) return;
      const next = { ...data, items: filterItems(data.items, requestStart) };
      detailRef.current = next;
      setDetail(next);
    } catch {
      if (!aliveRef.current || keyRef.current !== keyAtStart) return;
      setNotFound(true);
    } finally {
      if (aliveRef.current && keyRef.current === keyAtStart) setLoading(false);
    }
  }, [drive, collectionId, filterItems]);

  const reload = useCallback(async (): Promise<CollectionDetail | null> => {
    const keyAtStart = keyOf(drive, collectionId);
    const requestStart = ++clockRef.current;
    try {
      const data = await getCollection(drive, collectionId);
      if (!aliveRef.current || keyRef.current !== keyAtStart) return null;
      const next = { ...data, items: filterItems(data.items, requestStart) };
      detailRef.current = next;
      setDetail(next);
      return next;
    } catch {
      return null;
    }
  }, [drive, collectionId, filterItems]);

  const endSelection = useCallback(() => {
    sessionRef.current += 1;
    setSession(sessionRef.current);
    dialogStepRef.current += 1;
    removingRef.current = false;
    setSelecting(false);
    setRemoveDialog(null);
    clearSelected();
  }, [clearSelected]);

  const previousKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (previousKeyRef.current === key) return;
    const first = previousKeyRef.current === null;
    previousKeyRef.current = key;
    if (!first) {
      pendingRef.current.clear();
      succeededRef.current.clear();
      detailRef.current = null;
      setDetail(null);
      endSelection();
    }
    void load();
  }, [key, load, endSelection]);

  useEffect(
    () =>
      subscribeCollectionChanged((change) => {
        if (change.drive !== drive) return;
        if (change.collectionId && change.collectionId !== collectionId) return;
        void reload();
      }),
    [drive, collectionId, reload],
  );

  useEffect(() => {
    if (fileId === null) return;
    endSelection();
  }, [fileId, endSelection]);

  const items = useMemo(() => detail?.items ?? [], [detail?.items]);
  const itemIds = useMemo(() => items.map((item) => item.file.id), [items]);

  useEffect(() => {
    keepOnly(itemIds);
  }, [itemIds, keepOnly]);

  useEffect(() => {
    if (detail === null || detail.items.length > 0) return;
    endSelection();
  }, [detail, endSelection]);

  const missingOrTrashedIds = useMemo(() => {
    const ids = new Set<string>();
    for (const item of items) {
      if (item.file.missing_since || item.file.deleted_at) {
        ids.add(item.file.id);
      }
    }
    return ids;
  }, [items]);

  const leftOutIds = useMemo(() => {
    const ids = new Set<string>();
    for (const id of selectedIds) {
      if (missingOrTrashedIds.has(id)) ids.add(id);
    }
    return ids;
  }, [selectedIds, missingOrTrashedIds]);

  const toggleSelectionMode = useCallback(() => {
    if (selecting) {
      endSelection();
      return;
    }
    clearSelected();
    setSelecting(true);
  }, [selecting, clearSelected, endSelection]);

  const handleMetaSelect = useCallback(
    (id: string) => {
      setSelecting(true);
      toggle(id);
    },
    [toggle],
  );

  const handleShiftSelect = useCallback(
    (id: string) => {
      selectRange(itemIds, id);
    },
    [selectRange, itemIds],
  );

  const handleSelectAll = useCallback(() => {
    selectAll(itemIds);
  }, [selectAll, itemIds]);

  // A batch run holds the callbacks of the session it started in, so an answer
  // that arrives after that session ended leaves the current one alone.
  const clearSelection = useCallback(() => {
    if (sessionRef.current === session) endSelection();
  }, [session, endSelection]);

  const selectOnly = useCallback(
    (ids: string[]) => {
      if (sessionRef.current === session) replace(ids);
    },
    [session, replace],
  );

  const removeOne = useCallback(
    async (targetFileId: string) => {
      const current = detailRef.current;
      if (!current) return;
      const removedItem = current.items.find(
        (item) => item.file.id === targetFileId,
      );
      if (!removedItem) return;
      const keyAtStart = keyRef.current;
      addPending([targetFileId]);
      const optimistic = {
        ...current,
        items: current.items.filter((item) => item.file.id !== targetFileId),
      };
      detailRef.current = optimistic;
      setDetail(optimistic);
      try {
        await sendRemove([targetFileId]);
        removePending([targetFileId]);
        if (!aliveRef.current || keyRef.current !== keyAtStart) return;
        succeededRef.current.set(targetFileId, ++clockRef.current);
      } catch {
        removePending([targetFileId]);
        if (!aliveRef.current || keyRef.current !== keyAtStart) return;
        toast.error(t("errorRemoveItem"));
        const latest = detailRef.current;
        if (
          latest &&
          !latest.items.some((item) => item.file.id === targetFileId)
        ) {
          const restored = {
            ...latest,
            items: putBack(latest.items, removedItem, current.items),
          };
          detailRef.current = restored;
          setDetail(restored);
        }
        void reload();
      }
    },
    [addPending, removePending, reload, sendRemove, t, toast],
  );

  const openRemoveDialog = useCallback((ids: string[]) => {
    if (ids.length === 0) return;
    dialogStepRef.current += 1;
    setRemoveDialog({ ids, removing: false, error: null });
  }, []);

  const closeRemoveDialog = useCallback(() => {
    if (removingRef.current) return;
    dialogStepRef.current += 1;
    setRemoveDialog(null);
  }, []);

  const confirmRemove = useCallback(async () => {
    if (!removeDialog || removingRef.current) return;
    const targetIds = removeDialog.ids;
    const keyAtStart = keyRef.current;
    const requestStart = ++clockRef.current;
    const step = ++dialogStepRef.current;
    const onThisPage = () => aliveRef.current && keyRef.current === keyAtStart;
    const dialogUntouched = () => dialogStepRef.current === step;
    removingRef.current = true;
    setRemoveDialog({ ids: targetIds, removing: true, error: null });
    try {
      const data = await sendRemove(targetIds);
      if (!onThisPage()) return;
      const answeredAt = ++clockRef.current;
      for (const id of targetIds) succeededRef.current.set(id, answeredAt);
      const next = {
        ...data,
        items: filterItems(data.items, requestStart),
      };
      detailRef.current = next;
      setDetail(next);
      if (dialogUntouched()) endSelection();
    } catch {
      if (!onThisPage()) return;
      if (dialogUntouched()) {
        removingRef.current = false;
        setRemoveDialog({
          ids: targetIds,
          removing: false,
          error: t("errorRemoveItem"),
        });
      }
      const latest = await reload();
      if (latest === null || !onThisPage() || !dialogUntouched()) return;
      const present = new Set(latest.items.map((item) => item.file.id));
      const left = targetIds.filter((id) => present.has(id));
      if (left.length === 0) {
        endSelection();
        return;
      }
      setRemoveDialog((previous) => previous && { ...previous, ids: left });
    }
  }, [endSelection, filterItems, reload, removeDialog, sendRemove, t]);

  return {
    detail,
    setDetail,
    loading,
    notFound,
    load,
    reload,
    items,
    itemIds,
    selecting,
    toggleSelectionMode,
    selectedIds,
    selectedCount,
    leftOutIds,
    onSelect: toggle,
    onMetaSelect: handleMetaSelect,
    onShiftSelect: handleShiftSelect,
    onSelectAll: handleSelectAll,
    onClear: clearSelection,
    onSelectOnly: selectOnly,
    removeOne,
    removeDialog,
    openRemoveDialog,
    confirmRemove,
    closeRemoveDialog,
  };
}
