"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { useLocale } from "next-intl";

import { discoverListKey, type CardFileLists } from "@/components/appshell/CardFileMenu";
import { useLoad, type LoadState } from "@/components/appshell/useLoad";
import type { ShelfItem } from "@/lib/api";
import type { AppRequests } from "@/lib/memberTarget";
import {
  readShelfSnapshot,
  shelfMemoryGeneration,
  writeShelfSnapshot,
} from "@/lib/shelfSnapshot";
import { stableJson } from "@/lib/stableJson";
import type { ReadingTargetParams } from "@/lib/readingAppTarget";
import { isViewerRequired } from "./useReadingApp";
import { readingShelfHref } from "./shelfLinks";

export const DISCOVER_SHELF_SIZE = 12;
const SNAPSHOT_SURFACE = "discover:reading";

type ShelfId = "continue" | "notRead" | "new";

export interface ShelfSource {
  state: LoadState<ShelfItem[]>;
  retry: () => void;
}

interface SavedShelf {
  id: ShelfId;
  href?: string;
  items: ShelfItem[];
}

interface ShelfLoad {
  items: ShelfItem[];
  generation: number;
}

interface ReadingSnapshot {
  shelves: SavedShelf[];
  count: number | null;
}

const noRetry = () => {};

function snapshotKey({
  drive,
  params,
  requestKey,
  hasProfile,
  nickname,
  locale,
}: {
  drive: string;
  params: ReadingTargetParams;
  requestKey: string;
  hasProfile: boolean;
  nickname: string | null;
  locale: string;
}): string {
  return stableJson({
    app: "reading",
    drive,
    params,
    requestKey,
    hasProfile,
    nickname,
    locale,
  });
}

/**
 * The three Discover shelves. Their results live here, above the faces, so
 * a random sample keeps while the viewer visits Library and returns; a face
 * that was never shown asks for nothing.
 */
export function useDiscover({
  drive,
  params,
  requests,
  hasProfile,
  nickname,
  wanted,
  lists,
  count: freshCount,
  countFailed,
  onViewerRejected,
}: {
  drive: string;
  params: ReadingTargetParams | null;
  requests: AppRequests;
  hasProfile: boolean;
  nickname: string | null;
  /** Discover is the face on screen. Once true, it stays asked for. */
  wanted: boolean;
  lists: CardFileLists;
  count: number | null;
  countFailed: boolean;
  onViewerRejected: () => void;
}) {
  const locale = useLocale();
  const [asked, setAsked] = useState(false);
  if (wanted && !asked) setAsked(true);
  const active = (asked || wanted) && params !== null;

  const visitKey = useMemo(
    () => stableJson([drive, requests.key, params ?? null, hasProfile, nickname ?? null]),
    [drive, requests.key, params, hasProfile, nickname],
  );
  const visitRef = useRef({
    key: null as string | null,
    continueSettled: false,
    notReadSettled: false,
    freshSettled: false,
  });
  if (visitRef.current.key !== (active ? visitKey : null)) {
    visitRef.current = {
      key: active ? visitKey : null,
      continueSettled: false,
      notReadSettled: false,
      freshSettled: false,
    };
  }
  const flags = visitRef.current;
  const [, rerender] = useReducer((version: number) => version + 1, 0);

  const loadInputs = useMemo(
    () => ({ drive, params, requests, visitKey }),
    [drive, params, requests, visitKey],
  );

  const watchShelf = useCallback(
    (key: "continue" | "unwatched", sort: "last_played" | "random") => {
      const { drive: visitDrive, params: visitParams, requests: visitRequests } = loadInputs;
      if (visitParams === null) return Promise.resolve<ShelfLoad>({ items: [], generation: shelfMemoryGeneration() });
      const generation = shelfMemoryGeneration();
      return visitRequests
        .shelves(visitDrive, {
          ...visitParams,
          by: "watch",
          key,
          sort,
          per_shelf: DISCOVER_SHELF_SIZE,
        })
        .then(
          (response) => ({ items: response.shelves[0]?.items ?? [], generation }),
          (error: unknown) => {
            if (isViewerRequired(error)) onViewerRejected();
            throw error;
          },
        );
    },
    [loadInputs, onViewerRejected],
  );

  const loadContinue = useMemo(
    () => (active && hasProfile ? () => watchShelf("continue", "last_played") : null),
    [active, hasProfile, watchShelf],
  );
  const loadNotRead = useMemo(() => {
    const { drive: visitDrive, params: visitParams, requests: visitRequests } = loadInputs;
    if (!active || visitParams === null) return null;
    if (hasProfile) return () => watchShelf("unwatched", "random");
    return () => {
      const generation = shelfMemoryGeneration();
      return visitRequests
        .files(visitDrive, {
          ...visitParams,
          sort: "random",
          limit: DISCOVER_SHELF_SIZE,
        })
        .then((page) => ({ items: page.data, generation }));
    };
  }, [active, hasProfile, loadInputs, watchShelf]);
  const loadNew = useMemo(() => {
    const { drive: visitDrive, params: visitParams, requests: visitRequests } = loadInputs;
    if (!active || visitParams === null) return null;
    return () => {
      const generation = shelfMemoryGeneration();
      return visitRequests
        .files(visitDrive, {
          ...visitParams,
          sort: "created_at",
          order: "desc",
          limit: DISCOVER_SHELF_SIZE,
        })
        .then((page) => ({ items: page.data, generation }));
    };
  }, [active, loadInputs]);

  const continueLoad = useLoad(loadContinue);
  const notReadLoad = useLoad(loadNotRead);
  const freshLoad = useLoad(loadNew);

  const states = [continueLoad.state, notReadLoad.state, freshLoad.state];
  const allSettledNow = states.every((state) => state.status !== "loading");

  useEffect(() => {
    if (!active) return;
    const visit = visitRef.current;
    if (visit.key !== visitKey) return;
    let changed = false;
    if (continueLoad.state.status !== "loading" && !visit.continueSettled) {
      visit.continueSettled = true;
      changed = true;
    }
    if (notReadLoad.state.status !== "loading" && !visit.notReadSettled) {
      visit.notReadSettled = true;
      changed = true;
    }
    if (freshLoad.state.status !== "loading" && !visit.freshSettled) {
      visit.freshSettled = true;
      changed = true;
    }
    if (changed) rerender();
  }, [
    active,
    visitKey,
    continueLoad.state,
    notReadLoad.state,
    freshLoad.state,
  ]);

  const allEverSettled =
    flags.continueSettled && flags.notReadSettled && flags.freshSettled;
  const freshReady = active && (allSettledNow || allEverSettled);

  const memoryKey =
    requests.fileIds === null && params !== null
      ? snapshotKey({
          drive,
          params,
          requestKey: requests.key,
          hasProfile,
          nickname,
          locale,
        })
      : null;
  const saved =
    memoryKey === null
      ? undefined
      : readShelfSnapshot<ReadingSnapshot>(SNAPSHOT_SURFACE, memoryKey);

  const savedSource = (id: ShelfId): ShelfSource => {
    const shelf = saved?.shelves.find((candidate) => candidate.id === id);
    return shelf === undefined
      ? { state: { status: "idle" }, retry: noRetry }
      : { state: { status: "loaded", data: shelf.items }, retry: noRetry };
  };

  const shelfState = (state: LoadState<ShelfLoad>): LoadState<ShelfItem[]> =>
    state.status === "loaded"
      ? { status: "loaded", data: state.data.items }
      : state;
  const freshContinue: ShelfSource = { state: shelfState(continueLoad.state), retry: continueLoad.retry };
  const freshNotRead: ShelfSource = { state: shelfState(notReadLoad.state), retry: notReadLoad.retry };
  const freshNew: ShelfSource = { state: shelfState(freshLoad.state), retry: freshLoad.retry };

  let continueShelf: ShelfSource = freshContinue;
  let notRead: ShelfSource = freshNotRead;
  let fresh: ShelfSource = freshNew;
  if (!freshReady && saved !== undefined) {
    continueShelf = savedSource("continue");
    notRead = savedSource("notRead");
    fresh = savedSource("new");
  }
  const drawn = active && (freshReady || saved !== undefined);

  const failedCore = states.some((state) => state.status === "failed");
  const loadingCore = states.some((state) => state.status === "loading");
  let saveShelves: SavedShelf[] | null = null;
  let saveGeneration: number | null = null;
  if (memoryKey !== null && active && freshReady && !failedCore && !loadingCore) {
    const next: SavedShelf[] = [];
    const add = (id: ShelfId, source: ShelfSource, href: string | undefined) => {
      if (source.state.status !== "loaded") return;
      const items = lists.filter(discoverListKey(id), source.state.data);
      if (items.length === 0) return;
      next.push({
        id,
        ...(href !== undefined ? { href } : {}),
        items,
      });
    };
    if (hasProfile) {
      add(
        "continue",
        freshContinue,
        readingShelfHref(drive, "watch", "continue", undefined, {}, "discover"),
      );
    }
    add(
      "notRead",
      freshNotRead,
      hasProfile
        ? readingShelfHref(drive, "watch", "unwatched", undefined, {}, "discover")
        : undefined,
    );
    add(
      "new",
      freshNew,
      readingShelfHref(drive, "all", "all", undefined, {}, "discover"),
    );
    saveShelves = next;
    const generations: number[] = [];
    if (hasProfile && continueLoad.state.status === "loaded") {
      generations.push(continueLoad.state.data.generation);
    }
    if (notReadLoad.state.status === "loaded") {
      generations.push(notReadLoad.state.data.generation);
    }
    if (freshLoad.state.status === "loaded") {
      generations.push(freshLoad.state.data.generation);
    }
    saveGeneration = generations.length > 0 ? Math.min(...generations) : null;
  }

  const savedCount = saved?.count ?? null;
  const shownCount =
    countFailed ? savedCount : freshCount !== null ? freshCount : savedCount;

  const saveSignature =
    memoryKey !== null && saveShelves !== null && saveShelves.length > 0
      ? stableJson({ key: memoryKey, count: shownCount, shelves: saveShelves })
      : null;
  const pendingSnapshot = useRef<{ value: ReadingSnapshot; generation: number } | null>(null);
  pendingSnapshot.current =
    saveSignature !== null && saveShelves !== null && saveGeneration !== null
      ? { value: { shelves: saveShelves, count: shownCount }, generation: saveGeneration }
      : null;
  useEffect(() => {
    const pending = pendingSnapshot.current;
    if (saveSignature === null || memoryKey === null || pending === null) {
      return;
    }
    writeShelfSnapshot<ReadingSnapshot>(
      SNAPSHOT_SURFACE,
      memoryKey,
      pending.value,
      pending.generation,
    );
  }, [saveSignature, memoryKey, saveGeneration]);

  return {
    continueShelf,
    notRead,
    fresh,
    drawn,
    settled: freshReady,
    count: shownCount,
  };
}
