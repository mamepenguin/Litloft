"use client";

import {
  cloneElement,
  Component,
  isValidElement,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
  type ReactNode,
} from "react";
import { useTranslations } from "next-intl";
import { CornerUpLeft, Pause, Play, X } from "lucide-react";

import { FindMarksProvider } from "@/components/FileDetail/find/FindContext";
import {
  ShellMediaHost,
  ShellMediaHostContext,
  useShellMediaHostRegistry,
} from "@/components/player/ShellMediaHost";
import { shellKeepsSession } from "@/lib/nativeBridge";
import type { FindMarksValue } from "@/components/FileDetail/find/types";
import { QueuePageProvider } from "@/components/queue/QueuePageContext";
import { useIsMobile } from "@/hooks/useIsMobile";
import { useShortcuts } from "@/hooks/useShortcuts";
import {
  boxHiddenBySheet,
  MINI_PLAYER_HEIGHT_PX,
  miniPlayerBottom,
  PHONE_MINI_PLAYER_HEIGHT_PX,
  setMiniPlayerShown,
  useBottomChrome,
} from "@/lib/bottomChrome";
import {
  getFileRecordVersion,
  subscribeFileRecords,
} from "@/lib/fileRecordStatus";
import { isHeaderMenuOpen } from "@/lib/findShortcut";
import {
  PlayerShortcutsScope,
  setMiniPlayerBoxElement,
  setPlayerKeysSuppressed,
} from "@/lib/playerKeyGate";
import { useMediaClock } from "@/lib/mediaClock";
import { setMediaSessionNavigationSuppressed } from "@/lib/mediaSession";
import { setPhoneMiniPlayerBox } from "@/lib/playerKeyGate";
import { subscribeSessionRemovals } from "@/lib/playerSessionEvents";

import {
  leaveAllFullscreen,
  setSwipeDownHandler,
} from "../hooks/useFullscreen";
import {
  litloftControlsTakeSwipe,
  MiniPlayerBoxContext,
  PhoneMiniPlayerBoxContext,
} from "./MiniPlayerBoxContext";
import {
  PlayerLayerContext,
  PlayerLayerStore,
  type PlayerRoute,
} from "./PlayerLayerContext";

const NO_MARKS: FindMarksValue = { term: null, currentRow: null, rows: [] };
const EMPTY_ROUTE: PlayerRoute = { pathname: "", query: "" };

interface Area {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

function isFullscreenNow(frame: HTMLElement | null): boolean {
  if (typeof document === "undefined") return false;
  if (document.fullscreenElement != null) return true;
  if (document.documentElement.dataset.playerFullscreen === "true") return true;
  return frame?.querySelector("[data-pseudo-fullscreen]") != null;
}

/**
 * The part of the slot not cut off by an ancestor that clips, computed the way
 * a reader sees it: any non-visible overflow on either axis clips both.
 */
function visibleArea(slot: HTMLElement, rect: DOMRect): Area {
  let left = rect.left;
  let top = rect.top;
  let right = rect.right;
  let bottom = rect.bottom;
  for (let el = slot.parentElement; el; el = el.parentElement) {
    const style = getComputedStyle(el);
    if (style.overflowX === "visible" && style.overflowY === "visible") continue;
    const box = el.getBoundingClientRect();
    left = Math.max(left, box.left);
    top = Math.max(top, box.top);
    right = Math.min(right, box.right);
    bottom = Math.min(bottom, box.bottom);
  }
  return { left, top, right, bottom };
}

function clipPathFor(slot: HTMLElement, rect: DOMRect): string {
  const area = visibleArea(slot, rect);
  if (area.right <= area.left || area.bottom <= area.top) return "inset(50%)";
  const top = Math.max(0, area.top - rect.top);
  const left = Math.max(0, area.left - rect.left);
  const right = Math.max(0, rect.right - area.right);
  const bottom = Math.max(0, rect.bottom - area.bottom);
  return `inset(${top}px ${right}px ${bottom}px ${left}px)`;
}

function nearestScroller(slot: HTMLElement): HTMLElement | null {
  for (let el = slot.parentElement; el; el = el.parentElement) {
    const style = getComputedStyle(el);
    if (/(auto|scroll)/.test(style.overflowY) && el.scrollHeight > el.clientHeight) {
      return el;
    }
  }
  return null;
}

/**
 * Whether a scrollable ancestor of the target, still inside the layer's
 * frame, can take this wheel's vertical direction. Such an element belongs to
 * the player (its settings panel), so the page must not take the wheel from it.
 */
function innerScrollerTakes(event: WheelEvent, frame: HTMLElement): boolean {
  const delta = event.deltaY;
  if (delta === 0) return true;
  for (
    let el = event.target instanceof Element ? event.target : null;
    el && el !== frame;
    el = el.parentElement
  ) {
    const style = getComputedStyle(el);
    if (!/(auto|scroll)/.test(style.overflowY)) continue;
    if (el.scrollHeight <= el.clientHeight) continue;
    const canDown = el.scrollTop + el.clientHeight < el.scrollHeight - 1;
    const canUp = el.scrollTop > 0;
    if (delta > 0 ? canDown : canUp) return true;
  }
  return false;
}

class PlayerErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  render(): ReactNode {
    if (this.state.failed) return <PlayerErrorCard />;
    return this.props.children;
  }
}

function PlayerErrorCard() {
  const t = useTranslations("player");
  return (
    <div className="flex w-full flex-col items-center justify-center rounded-xl bg-bg-card py-16">
      <p className="text-sm text-danger">{t("loadFailed")}</p>
    </div>
  );
}

function pictureInPictureOpen(): boolean {
  return (
    typeof document !== "undefined" &&
    (document as Document & { pictureInPictureElement?: Element | null })
      .pictureInPictureElement != null
  );
}

/**
 * Whether something covers the page that the mini player's key must not act
 * under. The sidebar is the one `aria-modal` surface left out: it dims the
 * page rather than covering it, and full screen is left by the key itself.
 */
function surfaceBlocksMiniPlayerKey(): boolean {
  if (isHeaderMenuOpen()) return true;
  if (typeof document === "undefined") return false;
  for (const modal of document.querySelectorAll('[aria-modal="true"]')) {
    if (!modal.hasAttribute("data-app-sidebar")) return true;
  }
  return document.querySelector('[data-testid="settings-sheet"]') !== null;
}

function PlayerLayerFrame({
  store,
  route,
  navigate,
  minimizeHref,
}: {
  store: PlayerLayerStore;
  route: PlayerRoute;
  navigate?: (href: string) => void;
  minimizeHref?: string | null;
}) {
  useSyncExternalStore(store.subscribe, store.getVersion, store.getVersion);
  const t = useTranslations("player");
  const chrome = useBottomChrome();
  const mobile = useIsMobile();
  const [playerFullscreen, setPlayerFullscreen] = useState(false);
  const session = store.getSession();
  const state = session?.state ?? "none";
  const sheetHidesBox = boxHiddenBySheet(chrome);
  const served = store.getServed();
  // A shell video's media lives in its host; this frame draws nothing for it.
  const shellVideo =
    session !== null &&
    session.kind === "video" &&
    session.fileId !== null &&
    shellKeepsSession();
  const phoneBox = !shellVideo && mobile && state === "detached" && !playerFullscreen;
  const boxHeight = phoneBox
    ? PHONE_MINI_PLAYER_HEIGHT_PX
    : MINI_PLAYER_HEIGHT_PX;
  // The phone box's progress line is the only consumer while it is up, and it
  // shares the player's own clock rather than starting a second timer.
  const controller = session?.api.controller ?? null;
  const clock = useMediaClock(phoneBox ? controller : null);
  const frameRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const [pip, setPip] = useState(pictureInPictureOpen);
  const [providerOwnsPointer, setProviderOwnsPointer] = useState(false);
  const tShortcuts = useTranslations("shortcuts");
  const miniAction = store.miniPlayerAction();
  const iHeld = useRef(false);
  const iRepeated = useRef(false);

  // The matcher sees no event, so a held key's repeats are recognized from its
  // own keydown and keyup: the first press acts, the rest are left unconsumed.
  useEffect(() => {
    const isI = (event: KeyboardEvent) => event.key.toLowerCase() === "i";
    const onDown = (event: KeyboardEvent) => {
      if (!isI(event)) return;
      iRepeated.current = event.repeat || iHeld.current;
      iHeld.current = true;
    };
    const onUp = (event: KeyboardEvent) => {
      if (!isI(event)) return;
      iHeld.current = false;
      iRepeated.current = false;
    };
    // A window that loses the keyboard never reports the keyup.
    const onBlur = () => {
      iHeld.current = false;
      iRepeated.current = false;
    };
    document.addEventListener("keydown", onDown, true);
    document.addEventListener("keyup", onUp, true);
    window.addEventListener("blur", onBlur);
    return () => {
      document.removeEventListener("keydown", onDown, true);
      document.removeEventListener("keyup", onUp, true);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  const miniPlayerShortcuts = useMemo(
    () => [
      {
        key: "i",
        label:
          miniAction === "restore"
            ? tShortcuts("miniPlayerReturn")
            : tShortcuts("miniPlayerMinimize"),
        handler: () => {
          const action = store.miniPlayerAction();
          if (action === "minimize") {
            if (isFullscreenNow(frameRef.current)) leaveAllFullscreen();
            store.minimize(minimizeHref ?? null, navigate);
            return;
          }
          if (action !== "restore") return;
          const href = store.getRestoreHref();
          if (href) navigate?.(href);
        },
        when: () =>
          !iRepeated.current &&
          !surfaceBlocksMiniPlayerKey() &&
          store.miniPlayerAction() !== null,
      },
    ],
    [store, navigate, minimizeHref, miniAction, tShortcuts],
  );
  useShortcuts(
    // The row's label is captured when the context is pushed, so the id
    // follows it: a row that changes from one action to the other re-pushes.
    `mini-player-${miniAction ?? "none"}`,
    tShortcuts("miniPlayerSection"),
    miniPlayerShortcuts,
    miniAction !== null,
  );

  useEffect(() => subscribeSessionRemovals(store.noteRemoval), [store]);

  useEffect(() => {
    setSwipeDownHandler(() => {
      if (store.getSession()?.state !== "attached") return;
      // A shell video's controls live in its slot; a web player's in the
      // frame. Either way the touch must land on Litloft's controls.
      const target = shellVideo
        ? (store.getServed()?.slotEl ?? null)
        : contentRef.current;
      if (!litloftControlsTakeSwipe(target)) return;
      store.minimize(minimizeHref ?? null, navigate);
    });
    return () => setSwipeDownHandler(null);
  }, [store, minimizeHref, navigate, shellVideo]);

  useEffect(() => {
    const sync = () => setPip(pictureInPictureOpen());
    document.addEventListener("enterpictureinpicture", sync);
    document.addEventListener("leavepictureinpicture", sync);
    return () => {
      document.removeEventListener("enterpictureinpicture", sync);
      document.removeEventListener("leavepictureinpicture", sync);
    };
  }, []);

  // The box a player in full screen belongs to does not shrink under it: the
  // phone box waits until that full screen ends. Native full screen and the
  // pseudo frame each publish a mark of their own.
  useLayoutEffect(() => {
    const sync = () => setPlayerFullscreen(isFullscreenNow(frameRef.current));
    sync();
    document.addEventListener("fullscreenchange", sync);
    window.addEventListener("resize", sync);
    const observer =
      typeof MutationObserver === "undefined"
        ? null
        : new MutationObserver(sync);
    observer?.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-player-fullscreen"],
    });
    observer?.observe(document.body, {
      attributes: true,
      attributeFilter: ["data-pseudo-fullscreen"],
      subtree: true,
    });
    return () => {
      document.removeEventListener("fullscreenchange", sync);
      window.removeEventListener("resize", sync);
      observer?.disconnect();
    };
  }, []);

  const follow = useCallback(() => {
    if (store.getSession()?.state !== "attached") return;
    const frame = frameRef.current;
    const content = contentRef.current;
    const slot = store.getServed()?.slotEl;
    if (!frame || !slot) return;

    const fullscreen = isFullscreenNow(frame);

    if (slot.getClientRects().length === 0) {
      frame.style.display = "none";
      frame.inert = true;
      return;
    }
    frame.style.display = "";
    frame.inert = false;
    frame.style.visibility = "";
    frame.style.pointerEvents = "";
    frame.style.right = "";
    frame.style.bottom = "";
    frame.style.zIndex = "";
    frame.style.clipPath = "";

    let rect = slot.getBoundingClientRect();
    frame.style.top = `${rect.top}px`;
    frame.style.left = `${rect.left}px`;
    frame.style.width = `${rect.width}px`;
    frame.style.height = `${rect.height}px`;

    // The slot's height is the player's own content height. Read after the
    // frame got the slot's width, or a first measurement sees a zero-width
    // player. Not while full screen: there the slot keeps its previous box.
    if (!fullscreen && content) {
      const height = content.getBoundingClientRect().height;
      if (height > 0) {
        const next = `${height}px`;
        if (slot.style.height !== next) slot.style.height = next;
        rect = slot.getBoundingClientRect();
        frame.style.top = `${rect.top}px`;
        frame.style.left = `${rect.left}px`;
        frame.style.width = `${rect.width}px`;
        frame.style.height = `${rect.height}px`;
      }
    }

    frame.style.clipPath = fullscreen ? "none" : clipPathFor(slot, rect);
  }, [store]);

  // After every commit that can move the slot: React-driven layout changes are
  // already laid out when this runs, so the box is set before the paint.
  useLayoutEffect(() => {
    follow();
  });

  // The box's own place, the pending player's hiding, and the full screen's
  // frame are all states of the same element.
  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    if (state === "detached") {
      // A raised sheet is a surface over the picture, not a smaller place to
      // draw it: the box leaves the page while the player keeps playing.
      frame.style.display = sheetHidesBox ? "none" : "";
      frame.style.visibility = pip ? "hidden" : "";
      frame.style.pointerEvents = pip || sheetHidesBox ? "none" : "";
      frame.style.top = "";
      frame.style.left = "";
      frame.style.right = "16px";
      frame.style.bottom = miniPlayerBottom(chrome);
      frame.style.width = phoneBox
        ? "192px"
        : "min(320px, calc(100vw - 2rem))";
      frame.style.height = phoneBox ? "108px" : "180px";
      frame.style.clipPath = "none";
      // Below every surface the box must yield to. The phone toolbar is
      // `sticky z-20`, so a menu inside it (`fixed z-30` / `z-40`) is capped
      // at 20; only a box below that is painted under the menu.
      frame.style.zIndex = phoneBox ? "15" : "40";
      // `clip`, not `hidden`: a focused descendant must not be able to
      // scroll the frame programmatically inside the 16:9 box.
      frame.style.overflow = "clip";
      if (contentRef.current) contentRef.current.style.overflow = "clip";
      frame.inert = Boolean(pip) || sheetHidesBox;
      return;
    }
    if (state === "pending") {
      frame.style.display = "none";
      frame.style.visibility = "";
      frame.style.pointerEvents = "";
      frame.inert = true;
      return;
    }
    frame.style.display = "";
    frame.style.visibility = "";
    frame.style.pointerEvents = "";
    frame.inert = false;
    frame.style.overflow = "";
    if (contentRef.current) contentRef.current.style.overflow = "";
  }, [state, chrome, pip, mobile, phoneBox, sheetHidesBox]);

  // The box shows the 16:9 frame and nothing the player drew below it: those
  // controls are out of the frame's picture, so a keyboard must not reach them.
  useLayoutEffect(() => {
    if (state !== "detached") return;
    const content = contentRef.current;
    if (!content) return;
    const marked = new Set<HTMLElement>();
    const inertBelowFrame = () => {
      const frame = content.querySelector('[data-testid="player-frame"]');
      if (!frame) return;
      for (let el: Element | null = frame; el && el !== content; el = el.parentElement) {
        for (let sibling = el.nextElementSibling; sibling; sibling = sibling.nextElementSibling) {
          if (sibling instanceof HTMLElement && !marked.has(sibling)) {
            sibling.inert = true;
            marked.add(sibling);
          }
        }
      }
    };
    inertBelowFrame();
    const observer =
      typeof MutationObserver === "undefined" ? null : new MutationObserver(inertBelowFrame);
    observer?.observe(content, { childList: true, subtree: true });
    return () => {
      observer?.disconnect();
      for (const el of marked) el.inert = false;
      marked.clear();
    };
  }, [state]);

  // A provider's own UI takes the pointer inside its iframe, so hovering the
  // box never reaches the page. With no Litloft controls over that media the
  // box's own buttons stand visible instead of waiting for a hover.
  useLayoutEffect(() => {
    if (state !== "detached") {
      setProviderOwnsPointer(false);
      return;
    }
    const content = contentRef.current;
    if (!content) return;
    let owned = false;
    const read = () => {
      let next = false;
      for (const frame of content.querySelectorAll('[data-testid="player-frame"]')) {
        if (
          frame.querySelector("iframe") &&
          !frame.querySelector("[data-player-gestures], [data-player-chrome]")
        ) {
          next = true;
          break;
        }
      }
      if (next !== owned) {
        owned = next;
        setProviderOwnsPointer(next);
      }
    };
    read();
    const observer =
      typeof MutationObserver === "undefined" ? null : new MutationObserver(read);
    observer?.observe(content, { childList: true, subtree: true });
    return () => observer?.disconnect();
  }, [state, session?.key]);

  const lastSessionKey = session?.key ?? 0;
  const lastSessionState = session?.state ?? "none";
  const recordVersion = useSyncExternalStore(
    subscribeFileRecords,
    getFileRecordVersion,
    getFileRecordVersion,
  );

  useLayoutEffect(() => {
    store.setRoute(route);
    store.resolve();
    store.commitRoute();
  }, [
    store,
    route,
    route.pathname,
    route.query,
    recordVersion,
    lastSessionKey,
    lastSessionState,
  ]);

  useLayoutEffect(() => {
    setPlayerKeysSuppressed(state === "pending" || state === "detached");
    // A shell video's host owns its box signals, including the phone box.
    if (!shellVideo) setPhoneMiniPlayerBox(phoneBox);
    setMediaSessionNavigationSuppressed(
      state === "pending" || state === "detached",
    );
  }, [state, phoneBox, shellVideo]);

  useLayoutEffect(() => {
    if (state === "detached") leaveAllFullscreen();
  }, [state, lastSessionKey]);

  useLayoutEffect(() => {
    if (shellVideo) return;
    setMiniPlayerShown(
      state === "detached" && !pip && !sheetHidesBox,
      boxHeight,
    );
  }, [state, pip, sheetHidesBox, boxHeight, shellVideo]);

  useLayoutEffect(() => {
    if (shellVideo) return;
    setMiniPlayerBoxElement(
      state === "detached" && !pip && !sheetHidesBox ? frameRef.current : null,
    );
    return () => setMiniPlayerBoxElement(null);
  }, [state, pip, sheetHidesBox, shellVideo]);

  // The box's line advances with the picture, not the clock's heartbeat: a
  // 250 ms step is a visible stutter at the box's width and would trail the
  // frame the viewer sees. It writes one style, so nothing re-renders.
  useLayoutEffect(() => {
    if (!phoneBox || sheetHidesBox || !controller) return;
    let frame = 0;
    const paint = () => {
      const line = progressRef.current;
      if (line) {
        let width = 0;
        try {
          const duration = controller.getDuration();
          const time = controller.getCurrentTime();
          if (Number.isFinite(duration) && duration > 0 && Number.isFinite(time)) {
            width = Math.min(1, Math.max(0, time / duration)) * 100;
          }
        } catch {
          // Between two backends the controller can throw for a moment.
        }
        line.style.width = `${width}%`;
      }
      frame = requestAnimationFrame(paint);
    };
    frame = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(frame);
  }, [phoneBox, sheetHidesBox, controller]);

  useEffect(() => {
    return () => {
      setPlayerKeysSuppressed(false);
      setPhoneMiniPlayerBox(false);
      setMediaSessionNavigationSuppressed(false);
      setMiniPlayerShown(false);
      setMiniPlayerBoxElement(null);
    };
  }, []);

  useLayoutEffect(() => {
    if (store.getSession()?.state !== "attached") return;
    const slot = store.getServed()?.slotEl;
    if (!slot) return;

    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(() => follow());
    if (observer) {
      observer.observe(slot);
      for (let el = slot.parentElement; el; el = el.parentElement) {
        observer.observe(el);
      }
      if (contentRef.current) observer.observe(contentRef.current);
    }

    const schedule = () => follow();
    window.addEventListener("scroll", schedule, true);
    window.addEventListener("resize", schedule);
    document.addEventListener("fullscreenchange", schedule);

    const mutations =
      typeof MutationObserver === "undefined"
        ? null
        : new MutationObserver(schedule);
    mutations?.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-player-fullscreen"],
    });
    mutations?.observe(document.body, {
      attributes: true,
      attributeFilter: ["data-pseudo-fullscreen"],
      subtree: true,
    });

    // A transition moves the slot over many frames without a resize of a
    // box that is observed. Follow it for the frames it runs. Only the slot's
    // own ancestors: a toast's fade cannot move the player.
    let animation = 0;
    const runTransition = (event: Event) => {
      const slot = store.getServed()?.slotEl;
      const target = event.target;
      if (!slot || !(target instanceof Element)) return;
      if (target !== slot && !target.contains(slot)) return;
      cancelAnimationFrame(animation);
      let left = 40;
      const tick = () => {
        follow();
        left -= 1;
        if (left > 0) animation = requestAnimationFrame(tick);
      };
      animation = requestAnimationFrame(tick);
    };
    document.addEventListener("transitionrun", runTransition);
    document.addEventListener("transitionstart", runTransition);
    document.addEventListener("transitionend", runTransition);
    document.addEventListener("transitioncancel", runTransition);

    // The layer is outside the page's scroller, so a wheel over it would
    // scroll whatever is behind the layer instead of the page.
    const frame = frameRef.current;
    const onWheel = (event: WheelEvent) => {
      if (store.getSession()?.state !== "attached") return;
      const slot = store.getServed()?.slotEl;
      const scroller = slot ? nearestScroller(slot) : null;
      if (!frame || !scroller) return;
      // A trackpad pinch is a zoom gesture, not a scroll.
      if (event.ctrlKey) return;
      // A sideways wheel belongs to whatever it is over.
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      // In full screen the page behind the player is out of reach.
      if (isFullscreenNow(frame)) return;
      // A player element that scrolls itself keeps the wheel while it can.
      if (innerScrollerTakes(event, frame)) return;
      event.preventDefault();
      const unit =
        event.deltaMode === 1
          ? 16
          : event.deltaMode === 2
            ? scroller.clientHeight
            : 1;
      scroller.scrollTop += event.deltaY * unit;
    };
    frame?.addEventListener("wheel", onWheel, { passive: false });

    return () => {
      observer?.disconnect();
      mutations?.disconnect();
      cancelAnimationFrame(animation);
      frame?.removeEventListener("wheel", onWheel);
      window.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
      document.removeEventListener("fullscreenchange", schedule);
      document.removeEventListener("transitionrun", runTransition);
      document.removeEventListener("transitionstart", runTransition);
      document.removeEventListener("transitionend", runTransition);
      document.removeEventListener("transitioncancel", runTransition);
    };
  }, [store, served?.id, state, follow]);

  const player = (() => {
    if (!session) return null;
    const element = session.player;
    if (!isValidElement(element)) return element;
    const overrides: Record<string, unknown> = {
      onMediaController: session.api.onMediaController,
      onEnded: session.api.onEnded,
      initialTime: session.renderInitialTime,
    };
    if (session.kind === "video") overrides.ref = session.api.ref;
    return cloneElement(
      element as ReactElement<Record<string, unknown>>,
      overrides,
    );
  })();

  if (!session) return null;

  if (shellVideo) {
    const fileId = session.fileId;
    if (fileId === null) return null;
    const playerProps = isValidElement(session.player)
      ? (session.player.props as Record<string, unknown>)
      : null;
    const title = typeof playerProps?.title === "string" ? playerProps.title : "";
    const artist =
      typeof playerProps?.subtitleText === "string" ? playerProps.subtitleText : "";
    const initialTime =
      typeof playerProps?.initialTime === "number"
        ? playerProps.initialTime
        : served?.initialTime;
    return (
      <ShellMediaHost
        key={session.key}
        fileId={fileId}
        kind="video"
        title={title}
        artist={artist}
        initialTime={initialTime}
        autoPlay={served?.autoPlay}
        onEnded={served?.onEnded}
        onMediaController={session.api.onMediaController}
        sessionState={session.state}
        refreshClockOnReady
        onBoxTap={() => {
          const href = store.getRestoreHref();
          if (href) navigate?.(href);
        }}
        onBoxClose={() => store.close()}
      />
    );
  }

  const detached = session.state === "detached";
  const attached = session.state === "attached";

  return (
    <div
      ref={frameRef}
      data-player-layer={attached ? (served?.id ?? "") : ""}
      data-player-file={session.fileId ?? undefined}
      data-mini-player-box={detached ? "true" : undefined}
      className={
        detached
          ? "group/mini overflow-hidden rounded-xl bg-black shadow-card ring-1 ring-bg-border"
          : undefined
      }
    >
      <QueuePageProvider value={attached ? served?.queuePage ?? null : null}>
        <FindMarksProvider value={attached ? served?.findMarks ?? NO_MARKS : NO_MARKS}>
          <MiniPlayerBoxContext value={detached}>
            <PhoneMiniPlayerBoxContext value={phoneBox}>
              <PlayerShortcutsScope.Provider value={true}>
                <div ref={contentRef} className="w-full">
                  <PlayerErrorBoundary key={session.key}>
                    {player}
                  </PlayerErrorBoundary>
                </div>
              </PlayerShortcutsScope.Provider>
            </PhoneMiniPlayerBoxContext>
          </MiniPlayerBoxContext>
        </FindMarksProvider>
      </QueuePageProvider>
      {phoneBox && (
        <>
          {/* The whole frame is the way back, so a tap anywhere but a button
              restores — including over a provider's own iframe. */}
          <button
            type="button"
            aria-label={t("miniPlayerRestore")}
            onClick={() => {
              const href = store.getRestoreHref();
              if (href) navigate?.(href);
            }}
            className="absolute inset-0 z-10 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
          />
          <div className="absolute left-1 top-1 z-20 flex gap-0.5">
            <button
              type="button"
              aria-label={t("miniPlayerClose")}
              onClick={() => store.close()}
              className="flex h-11 w-11 items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-black/70 text-white hover:bg-black/90">
                <X size={16} />
              </span>
            </button>
            <button
              type="button"
              aria-label={t(clock.paused ? "play" : "pause")}
              onClick={() => controller?.togglePlay()}
              className="flex h-11 w-11 items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-black/70 text-white hover:bg-black/90">
                {clock.paused ? (
                  <Play size={16} className="ml-0.5" />
                ) : (
                  <Pause size={14} />
                )}
              </span>
            </button>
          </div>
          {/* Driven by the player's existing clock; empty until the duration
              is known. */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-[3px] bg-white/25"
          >
            <div ref={progressRef} className="h-full w-0 bg-accent" />
          </div>
        </>
      )}
      {detached && !phoneBox && (
        <>
          {/* Both buttons top-left so they don't collide with the player's
              own overlays, which live at top-right. */}
          <div
            className="absolute left-2 top-2 z-20 flex gap-1.5 opacity-0 transition-opacity duration-150 group-hover/mini:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100"
            style={providerOwnsPointer ? { opacity: 1 } : undefined}
          >
            <button
              type="button"
              aria-label={t("miniPlayerClose")}
              onClick={() => store.close()}
              className="rounded-full bg-black/70 p-1.5 text-white hover:bg-black/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
            >
              <X size={14} />
            </button>
            <button
              type="button"
              aria-label={t("miniPlayerRestore")}
              onClick={() => {
                const href = store.getRestoreHref();
                if (href) navigate?.(href);
              }}
              className="rounded-full bg-black/70 p-1.5 text-white hover:bg-black/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
            >
              <CornerUpLeft size={14} />
            </button>
          </div>
        </>
      )}
      {detached && (
        <span className="sr-only" role="status" aria-live="polite">
          {t("miniPlayerAnnounced")}
        </span>
      )}
    </div>
  );
}

export function PlayerLayerProvider({
  enabled = true,
  route,
  navigate,
  minimizeHref = null,
  children,
}: {
  enabled?: boolean;
  route?: PlayerRoute;
  navigate?: (href: string) => void;
  /** The last non-player page this tab showed; the swipe's destination. */
  minimizeHref?: string | null;
  children: ReactNode;
}) {
  const store = useMemo(
    () => (enabled ? new PlayerLayerStore() : null),
    [enabled],
  );
  const shellHosts = useShellMediaHostRegistry();
  const activeRoute = route ?? EMPTY_ROUTE;
  if (store) store.setRoute(activeRoute);
  return (
    <PlayerLayerContext.Provider value={store}>
      <ShellMediaHostContext.Provider value={shellHosts}>
        {children}
        {store ? (
          <PlayerLayerFrame
            store={store}
            route={activeRoute}
            navigate={navigate}
            minimizeHref={minimizeHref}
          />
        ) : null}
      </ShellMediaHostContext.Provider>
    </PlayerLayerContext.Provider>
  );
}
