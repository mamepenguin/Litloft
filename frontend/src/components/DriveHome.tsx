"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { History, FilePlus, Home, Star } from "lucide-react";
import { useTranslations } from "next-intl";
import type { FileItem, HomeShortcut, PaginatedResponse, WatchHistoryItem } from "@/types";
import { dismissContinueItem, getDriveFiles, getHomeShortcuts, getWatchHistory } from "@/lib/api";
import { addonNavEntries, type AddonNavEntry } from "@/lib/addonNavigation";
import { readShelfSnapshot, shelfMemoryGeneration, writeShelfSnapshot } from "@/lib/shelfSnapshot";
import { UploadZone } from "@/components/UploadZone";
import { useUploadCompleted } from "@/hooks/useUpload";
import { useInboxCountState } from "@/hooks/useInboxCount";
import { useEntryVisibility } from "@/hooks/useEntryVisibility";
import { useTreeRefresh } from "@/components/TreeRefreshContext";
import { useWebSocketRefresh } from "@/hooks/useWebSocketRefresh";
import { AddButton } from "./AddButton";
import { AddonSlot } from "./AddonSlot";
import { useAddonSlots } from "./AddonSlotsProvider";
import { CarouselSection } from "./CarouselSection";
import { driveHref } from "@/lib/driveViews";
import { ContinueWatchingSection } from "./ContinueWatchingSection";
import { EmptyState } from "./EmptyState";
import { HomeAppEntries } from "./home/HomeAppEntries";
import { PageFrame } from "./PageFrame";
import { PageHeader } from "./PageHeader";
import { useProfile } from "./ProfileProvider";

interface DriveHomeProps {
  driveName: string;
}

interface FileSection {
  files: FileItem[];
  /** How many files match the section's query, not how many it holds. */
  total?: number;
}

interface HomeEntry {
  continueWatching: WatchHistoryItem[];
  recentlyPlayed: WatchHistoryItem[];
  favorites: FileSection;
  recent: FileSection;
  /** `null` is the saved "unknown" list: hideables stay out until a fresh answer. */
  hiddenKeys: ReadonlySet<string> | null;
  addonEntries: AddonNavEntry[];
  inboxCount: number;
  shortcuts: HomeShortcut[];
}

/**
 * Both fields are needed: the drive alone cannot separate two visits to
 * one drive (A → B → A), and the request id alone passes a stale callback
 * that refetches for a drive the page has already left.
 */
interface ResponseIdentity {
  /** The drive the request was made for, read off the closure that made it. */
  drive: string;
  requestId: number;
}

interface FileSectionsBatch extends ResponseIdentity {
  results: PromiseSettledResult<PaginatedResponse>[];
  /** Only a page load may mark the drive as unreachable; a refresh may not. */
  pageLoad: boolean;
  session: string;
  generation: number;
}

const SECTION_LIMIT = 12;
const SNAPSHOT_SURFACE = "home";
const WAITING_RELEASE_MS = 800;

const EMPTY_FILES: FileItem[] = [];
const EMPTY_WATCH: WatchHistoryItem[] = [];
const EMPTY_SHORTCUTS: HomeShortcut[] = [];
const EMPTY_ADDONS: AddonNavEntry[] = [];
const EMPTY_SECTION: FileSection = { files: EMPTY_FILES };
const EMPTY_IDS: ReadonlySet<string> = new Set();

function snapshotKey(drive: string, nickname: string | null): string {
  return JSON.stringify([drive, nickname]);
}

interface FileRowsState {
  session: string;
  answered: boolean;
  recent?: FileSection;
  favorites?: FileSection;
  /** The latest applied batch's per-row outcome (a failed row blocks a save). */
  recentFailed: boolean;
  favoritesFailed: boolean;
  /** Page-load total failure, for the home-unavailable state. */
  pageLoadFailed: boolean;
  generation: number;
}

function emptyFileRows(session: string): FileRowsState {
  return {
    session,
    answered: false,
    recentFailed: false,
    favoritesFailed: false,
    pageLoadFailed: false,
    generation: 0,
  };
}

interface WatchRowsState {
  session: string;
  answered: boolean;
  continueWatching?: WatchHistoryItem[];
  recentlyPlayed?: WatchHistoryItem[];
  continueFailed: boolean;
  recentlyPlayedFailed: boolean;
  pageLoadFailed: boolean;
  continueGeneration: number;
  recentlyPlayedGeneration: number;
}

function emptyWatchRows(session: string): WatchRowsState {
  return {
    session,
    answered: false,
    continueFailed: false,
    recentlyPlayedFailed: false,
    pageLoadFailed: false,
    continueGeneration: 0,
    recentlyPlayedGeneration: 0,
  };
}

interface WatchOverrides {
  session: string;
  continueRemoved: ReadonlySet<string>;
  recentlyRemoved: ReadonlySet<string>;
}

const NO_OVERRIDES: WatchOverrides = {
  session: "",
  continueRemoved: EMPTY_IDS,
  recentlyRemoved: EMPTY_IDS,
};

interface ShortcutsState {
  session: string;
  answered: boolean;
  failed: boolean;
  items: HomeShortcut[];
}

const NO_SHORTCUTS: ShortcutsState = {
  session: "",
  answered: false,
  failed: false,
  items: EMPTY_SHORTCUTS,
};

type ViewMode = "waiting" | "memory" | "drawn";

interface HomeViewState {
  session: string | null;
  identity: string;
  retryNonce: number;
  mode: ViewMode;
  /** The entry drawn on arrival; fresh answers replace its fields in place. */
  base: HomeEntry | null;
  deadlineReached: boolean;
}

const INITIAL_VIEW: HomeViewState = {
  session: null,
  identity: "",
  retryNonce: 0,
  mode: "waiting",
  base: null,
  deadlineReached: false,
};

function filterWatch(
  list: WatchHistoryItem[],
  removed: ReadonlySet<string>,
): WatchHistoryItem[] {
  if (removed.size === 0) return list;
  return list.filter((item) => !removed.has(item.id));
}

export function DriveHome({ driveName }: DriveHomeProps) {
  const t = useTranslations("drive");
  const tEmpty = useTranslations("empty");
  const tErrors = useTranslations("errors");
  // The heading reuses the sidebar's key: both name the same place.
  const tSidebar = useTranslations("sidebar");
  const { nickname, known: profileKnown } = useProfile();
  const hasProfile = nickname !== null;
  const refreshTree = useTreeRefresh();
  const {
    addons,
    catalogueDrive,
    loading: catalogueLoading,
  } = useAddonSlots();
  const inboxState = useInboxCountState(driveName);
  const visibility = useEntryVisibility(driveName);

  const identity = `${driveName}\u0000${nickname ?? ""}`;
  const [retryNonce, setRetryNonce] = useState(0);
  const activeSession = profileKnown ? `${identity}\u0000${retryNonce}` : null;

  const [rawView, setRawView] = useState<HomeViewState>(INITIAL_VIEW);
  let view = rawView;
  if (activeSession !== null && rawView.session !== activeSession) {
    const isRetry =
      rawView.session !== null &&
      rawView.identity === identity &&
      rawView.retryNonce !== retryNonce;
    const saved = isRetry
      ? undefined
      : readShelfSnapshot<HomeEntry>(SNAPSHOT_SURFACE, snapshotKey(driveName, nickname));
    view = saved !== undefined
      ? {
          session: activeSession,
          identity,
          retryNonce,
          mode: "memory",
          base: saved,
          deadlineReached: false,
        }
      : {
          session: activeSession,
          identity,
          retryNonce,
          mode: "waiting",
          base: null,
          deadlineReached: false,
        };
    setRawView(view);
  }

  const [rawFileRows, setRawFileRows] = useState<FileRowsState>(() => emptyFileRows(""));
  const fileRows =
    activeSession !== null && rawFileRows.session === activeSession
      ? rawFileRows
      : emptyFileRows(activeSession ?? "");

  const [rawWatchRows, setRawWatchRows] = useState<WatchRowsState>(() => emptyWatchRows(""));
  const watchRows =
    activeSession !== null && rawWatchRows.session === activeSession
      ? rawWatchRows
      : emptyWatchRows(activeSession ?? "");

  const [rawOverrides, setRawOverrides] = useState<WatchOverrides>(NO_OVERRIDES);
  const overrides =
    activeSession !== null && rawOverrides.session === activeSession
      ? rawOverrides
      : NO_OVERRIDES;

  const [rawShortcuts, setRawShortcuts] = useState<ShortcutsState>(NO_SHORTCUTS);
  const shortcutsState =
    activeSession !== null && rawShortcuts.session === activeSession
      ? rawShortcuts
      : NO_SHORTCUTS;

  // Read only after an `await`, so the effect below has always run by then.
  const shownDriveRef = useRef(driveName);
  const activeSessionRef = useRef<string | null>(activeSession);
  useEffect(() => {
    shownDriveRef.current = driveName;
    activeSessionRef.current = activeSession;
  }, [driveName, activeSession]);

  // Responses are compared against the newest *applied* request, not the
  // newest dispatched: otherwise a refresh that fails would have already
  // discarded the page load's good response, leaving the rows empty.
  const fileSectionsRequestRef = useRef(0);
  const fileSectionsAppliedRef = useRef(0);
  // The watch rows are fetched only on a page load, so it is their identity.
  const pageLoadRef = useRef(0);
  const notContinueRequestRef = useRef(0);
  // A card removed from history is left out of a refetch sent before the
  // removal, whose response still holds it.
  const removalSeqRef = useRef(0);
  const removedIdsRef = useRef(new Map<string, number>());

  const applyFileSections = useCallback((batch: FileSectionsBatch) => {
    if (batch.drive !== shownDriveRef.current) return;
    if (batch.session !== activeSessionRef.current) return;
    if (batch.requestId < fileSectionsAppliedRef.current) return;

    const { results } = batch;

    // A batch that delivered nothing must not claim the stream or it would
    // discard a response still in flight.
    const delivered = results.some((result) => result.status === "fulfilled");
    if (delivered) {
      fileSectionsAppliedRef.current = batch.requestId;
    }

    setRawFileRows((previous) => {
      const base = previous.session === batch.session
        ? previous
        : emptyFileRows(batch.session);
      const recent = results[0];
      const favorites = results[1];
      const next: FileRowsState = {
        ...base,
        session: batch.session,
        answered: true,
        recentFailed: recent.status === "rejected",
        favoritesFailed: favorites.status === "rejected",
        pageLoadFailed: delivered
          ? false
          : batch.pageLoad
            ? true
            : base.pageLoadFailed,
        generation: batch.generation,
      };
      if (recent.status === "fulfilled") {
        next.recent = {
          files: recent.value.data,
          total: recent.value.meta.total,
        };
      }
      if (favorites.status === "fulfilled") {
        next.favorites = {
          files: favorites.value.data,
          total: favorites.value.meta.total,
        };
      }
      return next;
    });
  }, []);

  const fetchFileSections = useCallback(async (pageLoad: boolean): Promise<FileSectionsBatch> => {
    const requestId = ++fileSectionsRequestRef.current;
    const drive = driveName;
    const session = activeSessionRef.current ?? "";
    const generation = shelfMemoryGeneration();
    const results = await Promise.allSettled([
      getDriveFiles(drive, { sort: "created_at", order: "desc", limit: SECTION_LIMIT }),
      getDriveFiles(drive, { favorite: true, sort: "created_at", order: "desc", limit: SECTION_LIMIT }),
    ]);
    return { drive, requestId, pageLoad, results, session, generation };
  }, [driveName]);

  const loadPage = useCallback(() => {
    const pageLoadId = ++pageLoadRef.current;
    const drive = driveName;
    const session = activeSessionRef.current;
    if (session === null) return;

    // Each request applies its own pieces as it lands, so a memory draw
    // replaces file rows while the watch rows are still out (and vice versa).
    void fetchFileSections(true).then(applyFileSections);

    void getHomeShortcuts(drive)
      .then(
        (items) => ({ ok: true as const, items }),
        () => ({ ok: false as const }),
      )
      .then((answer) => {
        if (pageLoadRef.current !== pageLoadId) return;
        if (shownDriveRef.current !== drive) return;
        if (activeSessionRef.current !== session) return;
        setRawShortcuts({
          session,
          answered: true,
          failed: !answer.ok,
          items: answer.ok ? answer.items : EMPTY_SHORTCUTS,
        });
      });

    if (!hasProfile) return;
    const watchGeneration = shelfMemoryGeneration();
    void Promise.allSettled([
      getWatchHistory(drive, SECTION_LIMIT, "continue"),
      getWatchHistory(drive, SECTION_LIMIT, "not_continue"),
    ]).then((results) => {
      if (pageLoadRef.current !== pageLoadId) return;
      if (shownDriveRef.current !== drive) return;
      if (activeSessionRef.current !== session) return;
      setRawWatchRows((previous) => {
        const base = previous.session === session
          ? previous
          : emptyWatchRows(session);
        const [continueResult, recentlyPlayedResult] = results;
        const next: WatchRowsState = {
          ...base,
          session,
          answered: true,
          continueFailed: continueResult.status === "rejected",
          recentlyPlayedFailed: recentlyPlayedResult.status === "rejected",
          pageLoadFailed: !results.some((result) => result.status === "fulfilled"),
          continueGeneration: watchGeneration,
          recentlyPlayedGeneration: watchGeneration,
        };
        if (continueResult.status === "fulfilled") {
          next.continueWatching = continueResult.value;
        }
        if (recentlyPlayedResult.status === "fulfilled") {
          next.recentlyPlayed = recentlyPlayedResult.value;
        }
        return next;
      });
    });
  }, [driveName, hasProfile, fetchFileSections, applyFileSections]);

  // `activeSession` carries the drive, nickname and an explicit retry.
  useEffect(() => {
    if (!profileKnown || activeSession === null) return;
    loadPage();
  }, [profileKnown, activeSession, loadPage]);

  useEffect(() => {
    if (!profileKnown || activeSession === null) return;
    if (view.mode !== "waiting") return;
    const session = activeSession;
    const timer = setTimeout(() => {
      setRawView((previous) =>
        previous.session === session && previous.mode === "waiting"
          ? { ...previous, deadlineReached: true }
          : previous,
      );
    }, WAITING_RELEASE_MS);
    return () => clearTimeout(timer);
  }, [profileKnown, activeSession, view.mode]);

  const refetchAllSections = useCallback(async () => {
    applyFileSections(await fetchFileSections(false));
  }, [fetchFileSections, applyFileSections]);

  /**
   * Asked for once after a set-aside, and not awaited by the caller. A
   * failure changes nothing: the row keeps what it showed and says nothing.
   */
  const refetchRecentlyViewed = useCallback(async () => {
    const requestId = ++notContinueRequestRef.current;
    const drive = driveName;
    const pageLoadId = pageLoadRef.current;
    const session = activeSessionRef.current;
    const removalsBeforeSend = removalSeqRef.current;
    const generation = shelfMemoryGeneration();

    let items: WatchHistoryItem[];
    try {
      items = await getWatchHistory(drive, SECTION_LIMIT, "not_continue");
    } catch {
      return;
    }

    if (shownDriveRef.current !== drive) return;
    if (pageLoadRef.current !== pageLoadId) return;
    if (activeSessionRef.current !== session) return;
    if (notContinueRequestRef.current !== requestId) return;

    const next = items.filter(
      (item) => (removedIdsRef.current.get(item.id) ?? 0) <= removalsBeforeSend,
    );
    for (const [id, seq] of removedIdsRef.current) {
      if (seq <= removalsBeforeSend) removedIdsRef.current.delete(id);
    }

    setRawWatchRows((previous) => {
      const base = previous.session === session
        ? previous
        : emptyWatchRows(session ?? "");
      return {
        ...base,
        session: session ?? "",
        recentlyPlayed: next,
        recentlyPlayedFailed: false,
        recentlyPlayedGeneration: generation,
      };
    });
  }, [driveName]);

  // `drive.file_updated` too: favouriting is a content update.
  const refreshPage = useCallback(() => {
    void refetchAllSections();
    refreshTree();
  }, [refetchAllSections, refreshTree]);

  useUploadCompleted(driveName, refreshPage);

  useWebSocketRefresh(
    ["drive.structure_changed", "drive.file_updated"],
    refreshPage,
    driveName,
  );

  const removeFromWatch = useCallback(
    (fileId: string, rows: { continueWatching: boolean; recentlyPlayed: boolean }) => {
      const session = activeSessionRef.current;
      if (session === null) return;
      setRawOverrides((previous) => {
        const base = previous.session === session ? previous : NO_OVERRIDES;
        const continueRemoved = rows.continueWatching && !base.continueRemoved.has(fileId)
          ? new Set(base.continueRemoved).add(fileId)
          : base.continueRemoved;
        const recentlyRemoved = rows.recentlyPlayed && !base.recentlyRemoved.has(fileId)
          ? new Set(base.recentlyRemoved).add(fileId)
          : base.recentlyRemoved;
        return { session, continueRemoved, recentlyRemoved };
      });
    },
    [],
  );

  const handleRemoveWatchItem = useCallback((fileId: string) => {
    removedIdsRef.current.set(fileId, ++removalSeqRef.current);
    removeFromWatch(fileId, { continueWatching: true, recentlyPlayed: true });
  }, [removeFromWatch]);

  const handleDismissWatchItem = useCallback(async (fileId: string) => {
    await dismissContinueItem(fileId);
    removeFromWatch(fileId, { continueWatching: true, recentlyPlayed: false });
    void refetchRecentlyViewed();
  }, [refetchRecentlyViewed, removeFromWatch]);

  const driveBase = `/drive/${encodeURIComponent(driveName)}`;

  const catalogueReady = !catalogueLoading && catalogueDrive === driveName;
  const freshAddonEntries = useMemo(
    () =>
      catalogueReady
        ? addonNavEntries(addons, driveName, "primary")
        : EMPTY_ADDONS,
    [addons, catalogueReady, driveName],
  );

  const visibilityAnswered = visibility.hidden !== null;
  const inboxAnswered = inboxState.drive === driveName && inboxState.answered;
  const shelvesAnswered =
    fileRows.answered && (!hasProfile || watchRows.answered);
  const everyTileInputAnswered =
    visibilityAnswered && inboxAnswered && catalogueReady && shortcutsState.answered;
  const shouldDraw =
    profileKnown &&
    activeSession !== null &&
    shelvesAnswered &&
    (everyTileInputAnswered || view.deadlineReached);
  const shown =
    profileKnown &&
    activeSession !== null &&
    (view.mode === "memory" || view.mode === "drawn" || shouldDraw);

  useEffect(() => {
    if (activeSession === null || view.mode !== "waiting" || !shouldDraw) return;
    const session = activeSession;
    setRawView((previous) =>
      previous.session === session && previous.mode === "waiting"
        ? { ...previous, mode: "drawn" }
        : previous,
    );
  }, [activeSession, view.mode, shouldDraw]);

  const base = view.base;

  const favorites = fileRows.favorites ?? base?.favorites ?? EMPTY_SECTION;
  const recent = fileRows.recent ?? base?.recent ?? EMPTY_SECTION;

  const continueList =
    watchRows.continueWatching ?? base?.continueWatching ?? EMPTY_WATCH;
  const recentlyPlayedList =
    watchRows.recentlyPlayed ?? base?.recentlyPlayed ?? EMPTY_WATCH;
  const continueWatching = useMemo(
    () =>
      hasProfile
        ? filterWatch(continueList, overrides.continueRemoved)
        : EMPTY_WATCH,
    [hasProfile, continueList, overrides.continueRemoved],
  );
  const recentlyPlayed = useMemo(
    () =>
      hasProfile
        ? filterWatch(recentlyPlayedList, overrides.recentlyRemoved)
        : EMPTY_WATCH,
    [hasProfile, recentlyPlayedList, overrides.recentlyRemoved],
  );

  const hiddenKeys: ReadonlySet<string> | null = !visibilityAnswered
    ? base?.hiddenKeys ?? null
    : visibility.failed
      ? base !== null
        ? base.hiddenKeys
        : visibility.hidden
      : visibility.hidden;

  const addonEntries = catalogueReady
    ? freshAddonEntries
    : base?.addonEntries ?? EMPTY_ADDONS;

  let inboxCount: number;
  if (inboxAnswered) {
    inboxCount = inboxState.failed
      ? base !== null && !inboxState.succeeded
        ? base.inboxCount
        : inboxState.count
      : inboxState.count;
  } else {
    inboxCount = base?.inboxCount ?? 0;
  }

  const shortcuts =
    shortcutsState.answered && !shortcutsState.failed
      ? shortcutsState.items
      : base?.shortcuts ?? EMPTY_SHORTCUTS;

  const content: HomeEntry = {
    continueWatching,
    recentlyPlayed,
    favorites,
    recent,
    hiddenKeys,
    addonEntries,
    inboxCount,
    shortcuts,
  };

  const rowsEmpty =
    recent.files.length === 0 &&
    favorites.files.length === 0 &&
    continueWatching.length === 0 &&
    recentlyPlayed.length === 0;
  // Without a profile the watch rows are never requested.
  const everyCoreRequestFailed =
    fileRows.pageLoadFailed && (!hasProfile || watchRows.pageLoadFailed);

  const canSave =
    profileKnown &&
    shown &&
    activeSession !== null &&
    fileRows.answered &&
    (!hasProfile || watchRows.answered) &&
    !(
      fileRows.recentFailed ||
      fileRows.favoritesFailed ||
      (hasProfile &&
        (watchRows.continueFailed || watchRows.recentlyPlayedFailed))
    );

  const visibilityFresh = visibilityAnswered && !visibility.failed;
  const inboxFresh = inboxAnswered && !inboxState.failed;
  const shortcutsFresh = shortcutsState.answered && !shortcutsState.failed;
  const saveGeneration = hasProfile
    ? Math.min(
        fileRows.generation,
        watchRows.continueGeneration,
        watchRows.recentlyPlayedGeneration,
      )
    : fileRows.generation;

  useEffect(() => {
    if (!canSave) return;
    const key = snapshotKey(driveName, nickname);
    const previous = readShelfSnapshot<HomeEntry>(SNAPSHOT_SURFACE, key);
    const entry: HomeEntry = {
      continueWatching: content.continueWatching,
      recentlyPlayed: content.recentlyPlayed,
      favorites: content.favorites,
      recent: content.recent,
      hiddenKeys: visibilityFresh
        ? content.hiddenKeys
        : previous?.hiddenKeys ?? null,
      addonEntries: catalogueReady
        ? content.addonEntries
        : previous?.addonEntries ?? EMPTY_ADDONS,
      inboxCount: inboxFresh
        ? content.inboxCount
        : previous?.inboxCount ?? 0,
      shortcuts: shortcutsFresh
        ? content.shortcuts
        : previous?.shortcuts ?? EMPTY_SHORTCUTS,
    };
    writeShelfSnapshot(SNAPSHOT_SURFACE, key, entry, saveGeneration);
  }, [
    canSave,
    driveName,
    nickname,
    content.continueWatching,
    content.recentlyPlayed,
    content.favorites,
    content.recent,
    content.hiddenKeys,
    content.addonEntries,
    content.inboxCount,
    content.shortcuts,
    catalogueReady,
    inboxFresh,
    shortcutsFresh,
    visibilityFresh,
    saveGeneration,
  ]);

  const retry = useCallback(() => {
    setRetryNonce((nonce) => nonce + 1);
  }, []);

  return (
    // `useFilePicker` dispatches to the `[data-upload-zone]` it finds in
    // the document, so without a page-wide zone the Add menu's upload rows
    // drop files silently.
    <UploadZone
      drive={driveName}
      folderPath=""
      className="flex w-full min-w-0 flex-1 flex-col"
    >
      {/* No breadcrumb: a trail here would stop at the drive and say
          nothing the scope line does not. Add sits on the header because
          this page has no folder toolbar to carry it. */}
      <PageFrame
        width="full"
        header={
          <PageHeader
            titleIcon={Home}
            title={tSidebar("home")}
            scope={driveName}
            actions={
              <AddButton
                // Rightmost here, unlike the folder toolbar's leftmost one:
                // the menu is wider than its trigger, so anchored left it
                // would grow off the right edge of the page.
                align="right"
                // `fileIds` is empty rather than the files the rows below show:
                // rows that act on a listing's files would otherwise offer to
                // run over a sample this page picked.
                addonProps={{ drive: driveName, path: "", surface: "home", fileIds: [] }}
              />
            }
          />
        }
      >
      <div className="space-y-8 px-4 pb-6 pt-2 sm:pb-8 sm:pt-4">
      {shown && (
        <>
          <HomeAppEntries
            drive={driveName}
            addonEntries={content.addonEntries}
            inboxCount={content.inboxCount}
            shortcuts={content.shortcuts}
            hiddenKeys={content.hiddenKeys}
          />

          {hasProfile && (
            <ContinueWatchingSection
              items={content.continueWatching}
              loading={false}
              // The desk view is this row's own page; Recently Viewed lists
              // what is off the desk and keeps the whole-history view.
              seeAllHref={`${driveBase}?view=continue`}
              onRemoveItem={handleRemoveWatchItem}
              onDismissItem={handleDismissWatchItem}
            />
          )}

          {hasProfile && (
            <ContinueWatchingSection
              items={content.recentlyPlayed}
              loading={false}
              title={t("recentlyViewed")}
              icon={<History size={20} className="text-text-muted" />}
              seeAllHref={`${driveBase}?view=recent`}
              onRemoveItem={handleRemoveWatchItem}
            />
          )}

          <CarouselSection
            title={t("favorites")}
            icon={<Star size={20} className="text-text-muted" />}
            files={content.favorites.files}
            loading={false}
            totalCount={content.favorites.total}
            seeAllHref={`${driveBase}?view=favorites`}
            onFileAction={refetchAllSections}
          />

          <AddonSlot id="drive-home-sections" props={{ drive: driveName }} />

          <CarouselSection
            title={t("recentAdded")}
            icon={<FilePlus size={20} className="text-text-muted" />}
            files={content.recent.files}
            loading={false}
            totalCount={content.recent.total}
            seeAllHref={`${driveBase}?view=recent-added`}
            onFileAction={refetchAllSections}
          />

          {/* The addon slot is not consulted: core cannot see whether an
              addon row drew anything. */}
          {rowsEmpty && (
            (everyCoreRequestFailed && base === null) ? (
              <EmptyState
                variant="home-unavailable"
                secondaryActions={[{ label: tErrors("tryAgain"), onClick: retry }]}
              />
            ) : (
              <EmptyState
                variant="no-home-activity"
                secondaryActions={[
                  { label: tEmpty("openLibraryAction"), href: driveHref(driveName, "library") },
                ]}
              />
            )
          )}
        </>
      )}
      </div>
      </PageFrame>
    </UploadZone>
  );
}
