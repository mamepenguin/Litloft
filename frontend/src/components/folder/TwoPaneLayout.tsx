"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { usePathname } from "next/navigation";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { ReactNode } from "react";

import { ScrollContainerContext } from "@/lib/scrollContainer";
import { folderTransitionKind } from "@/lib/folderTransition";
import { LeftPaneContext } from "@/lib/leftPaneContext";
import { navigateWithTransition } from "@/lib/viewTransitions";

import { useGuardedRouter } from "@/hooks/useGuardedRouter";
import { useFocusLayout } from "@/hooks/useFocusMode";
import { useSelectedFile } from "@/hooks/useSelectedFile";
import { useTreeBeside } from "@/hooks/useTreeBeside";
import { useTreeEnabled } from "@/hooks/useTreeEnabled";
import { useTreeVisible } from "@/hooks/useTreeVisible";
import { prefersReducedMotion } from "@/lib/reducedMotion";
import { treeNarrowOpenStore } from "@/lib/treeNarrowOpenStore";
import { treeVisitStore } from "@/lib/treeVisitStore";
import { treeYieldStore } from "@/lib/treeYieldStore";
import { driveHref } from "@/lib/driveViews";
import { TreeRefreshContext } from "@/components/TreeRefreshContext";
import { useOverlaySidebarWhen } from "@/components/SidebarProvider";

import { FolderTreePane } from "./FolderTreePane";
import { RightPaneFile } from "./RightPaneFile";

interface TwoPaneLayoutProps {
  drive: string;
  folderPath: string;
  children: ReactNode;
  leftPane?: ReactNode;
  leftPaneAriaLabel?: string;
  /** This page has a queue, so its pane is shown for the visit when the tree setting is off. */
  queuePane?: boolean;
  /**
   * A pane shown for the visit on this page lasts until the page is left,
   * not only while the open file is its queue's. A collection names itself
   * as a place, so clearing `?file=` stays on it with the item list shown.
   */
  visitUntilLeft?: boolean;
  /** A queue's pane replaces the tree on screen while the tree stays mounted. */
  treeUnderPane?: boolean;
}

export function TwoPaneLayout({
  drive,
  folderPath,
  children,
  leftPane,
  leftPaneAriaLabel,
  queuePane = false,
  visitUntilLeft = false,
  treeUnderPane = false,
}: TwoPaneLayoutProps) {
  const t = useTranslations("rightPane");
  const tView = useTranslations("view");
  const tPlayback = useTranslations("playback");
  const router = useGuardedRouter();
  const pathname = usePathname();
  const { fileId, selectFile, clearFile } = useSelectedFile();


  // Lets children signal the tree to re-fetch after mutations even when a
  // WS event is delayed or missed.
  const [treeRefreshKey, setTreeRefreshKey] = useState(0);
  const refreshTree = useCallback(() => setTreeRefreshKey((k) => k + 1), []);

  const hasFile = fileId !== null && fileId.length > 0;
  const driveBase = `/drive/${encodeURIComponent(drive)}`;

  const handleSelectFolder = useCallback(
    (path: string) => {
      const segments = path.split("/").filter(Boolean).map(encodeURIComponent);
      const target =
        segments.length === 0
          ? driveHref(drive, "library")
          : `${driveBase}/${segments.join("/")}`;
      // Jumping the viewport back to the top would feel like the tree
      // itself collapsed.
      if (target !== pathname) {
        navigateWithTransition(
          folderTransitionKind(pathname, target.split("?")[0]),
          () => router.push(target, { scroll: false }),
        );
      } else if (hasFile) {
        clearFile();
      }
    },
    [drive, driveBase, pathname, router, hasFile, clearFile],
  );

  const handleSelectFile = useCallback(
    (id: string) => {
      selectFile(id);
    },
    [selectFile],
  );

  const selectedTreePath = hasFile ? null : folderPath || null;

  // Tree pane visibility is driven by width classes instead of conditional
  // mount/unmount, so toggling the pane never re-mounts `children` on the
  // right.
  //
  // `FolderTreePane` itself is lazy-mounted, and once enabled kept
  // mounted, so the tree's expansion / scroll state survives toggles.
  const sectionRef = useRef<HTMLElement | null>(null);
  const [paneElement, setPaneElement] = useState<HTMLElement | null>(null);

  const { visible: treeOpen, beside: treeBeside, yielded } = useTreeVisible(drive);
  const { enabled: treeEnabled } = useTreeEnabled(drive);
  const besideViewport = useTreeBeside();
  const visit = useSyncExternalStore(
    treeVisitStore.subscribe,
    () => treeVisitStore.get(drive),
    () => treeVisitStore.get(drive),
  );

  // A queue started with the tree setting off shows its pane for this visit.
  // A page that keeps its visit keeps it once started, until it is left. The
  // pane's own visibility (yield, narrow) is the tree's, unchanged.
  const visitRoute = useRef(pathname);
  const visitStarted = useRef(false);
  useLayoutEffect(() => {
    if (visitRoute.current !== pathname) {
      visitRoute.current = pathname;
      visitStarted.current = false;
      treeVisitStore.clear(drive);
    }
    const startsVisit = queuePane && hasFile;
    if (startsVisit) visitStarted.current = true;
    const wanted =
      !treeEnabled &&
      besideViewport &&
      (startsVisit || (visitUntilLeft && visitStarted.current));
    if (!wanted) {
      treeVisitStore.clear(drive);
      return;
    }
    // A pane the reader hid stays hidden until the button asks for it.
    if (!treeVisitStore.get(drive).active) treeVisitStore.show(drive);
  }, [
    queuePane,
    hasFile,
    treeEnabled,
    besideViewport,
    visitUntilLeft,
    drive,
    pathname,
  ]);

  useLayoutEffect(() => () => treeVisitStore.clear(drive), [drive]);
  // The pane keeps its setting, its mounted tree and its yield, and only stops
  // taking width: the focus layout gives that width to the page, and the pane
  // is back the way that state left it when the layout ends.
  const focusLayout = useFocusLayout();
  const paneShown = treeOpen && !focusLayout;
  const [panelSliding, setPanelSliding] = useState(false);
  const prevGate = useRef({ shown: paneShown, beside: besideViewport, focusLayout, yielded });
  useLayoutEffect(() => {
    const prev = prevGate.current;
    prevGate.current = { shown: paneShown, beside: besideViewport, focusLayout, yielded };
    const openedBySetting =
      paneShown &&
      !prev.shown &&
      treeEnabled &&
      besideViewport &&
      prev.beside &&
      !focusLayout &&
      !yielded &&
      !prev.focusLayout &&
      !prev.yielded;
    if (!openedBySetting || prefersReducedMotion()) {
      setPanelSliding(false);
      return;
    }
    setPanelSliding(true);
    const timer = window.setTimeout(() => setPanelSliding(false), 150);
    return () => window.clearTimeout(timer);
  }, [paneShown, treeEnabled, besideViewport, focusLayout, yielded]);
  const panelSlides = panelSliding && paneShown && besideViewport;
  // The same element is one column beside the page and the whole screen below
  // `md`; only there does it need the modal marker.
  const fullScreen = !besideViewport && paneShown && (!hasFile || queuePane);

  // The yield is a state of the file page, not of the setting: it ends with
  // the page, and a reopened pane starts from the setting on the next one.
  useLayoutEffect(() => {
    if (hasFile) treeYieldStore.setFilePage(drive, true);
    else treeYieldStore.clear(drive);
  }, [drive, hasFile]);

  // A layout cleanup, not a passive one: when an ancestor replaces its
  // subtree, React runs the deleted instance's passive cleanups after the
  // replacement's layout effects, which would wipe the file page the
  // replacement just set.
  useLayoutEffect(() => () => treeYieldStore.clear(drive), [drive]);

  // The sidebar and the tree both name where you are, and only one such
  // surface is allowed at a time. A yielded pane still owns the place it
  // gave back, so the sidebar stays in its overlay form.
  const sidebarOverlay = treeBeside || yielded;
  useOverlaySidebarWhen(sidebarOverlay);

  const leftPaneState = useMemo(
    () => ({
      element: paneElement,
      shownBySetting: (treeEnabled || visit.active) && besideViewport,
      coversFilePage: treeOpen && !focusLayout && hasFile && queuePane,
      sidebarOverlay,
    }),
    [
      paneElement,
      treeEnabled,
      visit.active,
      besideViewport,
      treeOpen,
      focusLayout,
      hasFile,
      queuePane,
      sidebarOverlay,
    ],
  );

  const [hasEverEnabled, setHasEverEnabled] = useState(treeOpen);
  useEffect(() => {
    if (treeOpen && !hasEverEnabled) setHasEverEnabled(true);
  }, [treeOpen, hasEverEnabled]);
  const treeAsideWidth =
    !treeOpen || focusLayout
      ? "w-0"
      : hasFile && !queuePane
        ? "w-0 md:w-[280px]"
        : "w-[100vw] md:w-[280px]";
  // A queue pane takes the phone's full width; the file page stays mounted
  // behind it but must not keep the document wider than the viewport.
  const showSectionOnMobile = !treeOpen || (hasFile && !queuePane);

  const treeNode = hasEverEnabled ? (
    <FolderTreePane
      drive={drive}
      selectedPath={selectedTreePath}
      selectedFileId={fileId}
      currentFolderPath={folderPath}
      onSelectFolder={handleSelectFolder}
      onSelectFile={handleSelectFile}
      externalRefreshKey={treeRefreshKey}
    />
  ) : null;

  return (
    <TreeRefreshContext.Provider value={refreshTree}>
    <ScrollContainerContext.Provider value={sectionRef}>
      <LeftPaneContext.Provider value={leftPaneState}>
      <div className="flex h-below-header w-full overflow-clip">
        <aside
          className={`h-full flex-shrink-0 overflow-hidden transition-none ${treeAsideWidth}`}
          ref={setPaneElement}
          aria-label={leftPaneAriaLabel ?? "Folder tree"}
          aria-hidden={!paneShown}
          aria-modal={fullScreen ? true : undefined}
          role={fullScreen ? "dialog" : undefined}
          // aria-hidden alone lets keyboard focus still land on the
          // (visually clipped) tree rows underneath.
          inert={!paneShown}
        >
          <div
            className="flex h-full w-[100vw] flex-col md:w-[280px]"
            style={panelSlides ? { animation: "tree-panel-in 150ms ease-out" } : undefined}
          >
            <div className="flex items-center justify-end border-b border-bg-border p-1 md:hidden">
              <button
                type="button"
                onClick={() => treeNarrowOpenStore.set(drive, false)}
                aria-label={
                  queuePane ? tPlayback("queueOverlayClose") : tView("treeOff")
                }
                className="rounded-lg p-2 text-text-muted hover:text-text-primary"
              >
                <X size={18} />
              </button>
            </div>
            {treeUnderPane ? (
              <>
                <div
                  className={leftPane ? "hidden" : "contents"}
                  aria-hidden={leftPane ? true : undefined}
                >
                  {treeNode}
                </div>
                {leftPane}
              </>
            ) : hasEverEnabled ? (
              leftPane ?? treeNode
            ) : null}
          </div>
        </aside>
        <section
          ref={sectionRef}
          className={`${showSectionOnMobile ? "flex" : "hidden md:flex"} scrollbar-hover h-full min-w-0 flex-1 flex-col overflow-y-auto overscroll-y-contain bg-bg-primary`}
          // The transition names the scroller, not the page inside it: a
          // snapshot is positioned against the viewport and nothing clips
          // it, so naming a page several times the viewport's height paints
          // it over the app's own header. It carries the page colour rather
          // than inheriting it from `body`, because a snapshot of a
          // transparent element is transparent, and the screen behind it
          // shows through.
          data-listing-scroller=""
        >
          {hasFile && fileId ? <RightPaneFile fileId={fileId} drive={drive} /> : children}
          {!hasFile && <span className="sr-only">{t("noSelection")}</span>}
        </section>
      </div>
      </LeftPaneContext.Provider>
    </ScrollContainerContext.Provider>
    </TreeRefreshContext.Provider>
  );
}
