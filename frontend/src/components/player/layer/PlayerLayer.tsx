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
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
  type ReactNode,
} from "react";
import { useTranslations } from "next-intl";
import { Pause, Play, X } from "lucide-react";

import { FindMarksProvider } from "@/components/FileDetail/find/FindContext";
import {
  ShellMediaHost,
  ShellMediaHostContext,
  useShellMediaHostRegistry,
  useShellOverlayOpen,
} from "@/components/player/ShellMediaHost";
import { shellKeepsSession } from "@/lib/nativeBridge";
import type { FindMarksValue } from "@/components/FileDetail/find/types";
import { QueuePageProvider } from "@/components/queue/QueuePageContext";
import { useIsMobile } from "@/hooks/useIsMobile";
import { useShortcuts } from "@/hooks/useShortcuts";
import {
  boxHiddenBySheet,
  MINI_PLAYER_HEIGHT_PX,
  MINI_PLAYER_TITLE_STRIP_PX,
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
  setPlayerKeysSuppressed,
} from "@/lib/playerKeyGate";
import { useMediaClock } from "@/lib/mediaClock";
import { setMediaSessionNavigationSuppressed } from "@/lib/mediaSession";
import { subscribeSessionRemovals } from "@/lib/playerSessionEvents";
import { usePointerMode } from "../hooks/usePointerMode";
import type { ShortcutDef } from "@/lib/shortcuts";
import { watchedRangesStore } from "@/lib/watchedRangesStore";

import {
  leaveAllFullscreen,
  setSwipeDownHandler,
} from "../hooks/useFullscreen";
import {
  litloftControlsTakeSwipe,
  MiniPlayerBoxContext,
} from "./MiniPlayerBoxContext";
import {
  PlayerLayerContext,
  PlayerLayerStore,
  routeFileId,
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

const SURFACE_ROLES = ["dialog", "alertdialog", "menu", "menuitem"];

/** A key that only modifies the next one leaves the input modality alone. */
const MODIFIER_KEYS = new Set([
  "Meta",
  "Control",
  "Alt",
  "Shift",
  "CapsLock",
  "AltGraph",
  "OS",
  "Fn",
  "Hyper",
  "Super",
  "Symbol",
  "SymbolLock",
]);

function isRendered(element: Element): boolean {
  if (element.hasAttribute("hidden")) return false;
  return getComputedStyle(element).display !== "none";
}

/**
 * A surface that takes both box keys. Not the `i` key's check: the overlay
 * sidebar is open here too.
 */
function surfaceOpen(): boolean {
  if (typeof document === "undefined") return false;
  for (const element of document.querySelectorAll('[aria-modal="true"], [role]')) {
    if (element.closest('[aria-hidden="true"]')) continue;
    const role = element.getAttribute("role");
    if (element.getAttribute("aria-modal") !== "true") {
      if (!role || !SURFACE_ROLES.includes(role)) continue;
    }
    if (isRendered(element)) return true;
  }
  return false;
}

function bareKey(event?: KeyboardEvent): boolean {
  if (!event) return true;
  return !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey;
}

function showsOneFile(route: PlayerRoute): boolean {
  return route.pathname.startsWith("/files/") || routeFileId(route) !== null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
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
  const shellOverlay = useShellOverlayOpen(shellVideo);
  const webInBox = !shellVideo && state === "detached" && !playerFullscreen;
  const narrowBox = !shellVideo && mobile && state === "detached" && !playerFullscreen;
  const pointerMode = usePointerMode();
  const touchLayout = pointerMode !== "fine";
  const pictureHeight = mobile
    ? PHONE_MINI_PLAYER_HEIGHT_PX
    : MINI_PLAYER_HEIGHT_PX;
  const boxHeight = pictureHeight + (touchLayout ? 0 : MINI_PLAYER_TITLE_STRIP_PX);
  const controller = session?.api.controller ?? null;
  // The shortcuts read the live controller through a ref: it can be replaced
  // between two backends without the context being pushed again.
  const controllerRef = useRef(controller);
  controllerRef.current = controller;
  const frameRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const progressTrackRef = useRef<HTMLDivElement>(null);
  const progressFillRef = useRef<HTMLDivElement>(null);
  const seekBarRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ pointerId: number; fraction: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [pip, setPip] = useState(pictureInPictureOpen);
  const tShortcuts = useTranslations("shortcuts");
  const miniAction = store.miniPlayerAction();
  const iHeld = useRef(false);
  const iRepeated = useRef(false);
  // The sheet lists the rows while the box is shown, even under an overlay
  // over the iOS native box; the keys yield to that overlay as well.
  const rowsShown = state === "detached" && !pip && !sheetHidesBox && !playerFullscreen;
  const keysShown = rowsShown && !(shellVideo && shellOverlay);
  // Both the line and the seek bar read the player's own clock rather than
  // starting a second timer.
  const clock = useMediaClock(keysShown ? controller : null);
  const durationKnown = clock.duration > 0;
  const seekEnabled = webInBox && !touchLayout && controller !== null && durationKnown;
  const oneFilePage = showsOneFile(route);
  const pointerFocused = useRef<WeakSet<Element>>(new WeakSet());
  const lastInput = useRef<"keyboard" | "pointer" | null>(null);

  // A press leaves a link or a button focused without a keyboard's focus
  // ring. Chromium then flips `:focus-visible` on as soon as a key arrives,
  // so the origin of the focus has to be remembered separately. A script
  // that returns focus to a menu's trigger after a click is still the
  // pointer's focus.
  useEffect(() => {
    const onPointerDown = (event: Event) => {
      lastInput.current = "pointer";
      const active = document.activeElement;
      const target = event.target instanceof Element ? event.target : null;
      const box = frameRef.current;
      const pressedBox =
        box?.dataset.miniPlayerBox === "true" &&
        target !== null &&
        box.contains(target);
      if (
        active &&
        active !== document.body &&
        active !== document.documentElement &&
        (pressedBox ||
          (target !== null &&
            (active === target ||
              active.contains(target) ||
              target.contains(active))))
      ) {
        pointerFocused.current.add(active);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (MODIFIER_KEYS.has(event.key)) return;
      lastInput.current = "keyboard";
    };
    const onFocusIn = (event: FocusEvent) => {
      const active = event.target instanceof Element ? event.target : null;
      if (!active) return;
      if (lastInput.current === "keyboard") {
        pointerFocused.current.delete(active);
      } else if (lastInput.current === "pointer") {
        pointerFocused.current.add(active);
      }
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("focusin", onFocusIn, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("focusin", onFocusIn, true);
    };
  }, []);

  const hasKeyboardFocus = useCallback((): boolean => {
    if (typeof document === "undefined") return false;
    const active = document.activeElement;
    if (
      !active ||
      active === document.body ||
      active === document.documentElement
    ) {
      return false;
    }
    if (pointerFocused.current.has(active)) return false;
    try {
      return active.matches(":focus-visible");
    } catch {
      return false;
    }
  }, []);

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

  const seekBy = useCallback((delta: number) => {
    const mc = controllerRef.current;
    if (!mc) return;
    try {
      const upper =
        Number.isFinite(mc.getDuration()) && mc.getDuration() > 0
          ? mc.getDuration()
          : Infinity;
      mc.seek(clamp(mc.getCurrentTime() + delta, 0, upper));
      watchedRangesStore.reportSkip(mc);
    } catch {
      // A key that acts is consumed; a throwing backend changes nothing.
    }
  }, []);

  /**
   * While the bar has keyboard focus it owns these keys outright, so a
   * page's file-nav or viewer arrows cannot take them. A native listener on
   * the bar, not React's delegated one: Next.js mounts React on the document,
   * where `stopPropagation` cannot stop another listener on the same node.
   */
  useEffect(() => {
    const bar = seekBarRef.current;
    if (!bar) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key !== " " &&
        event.key !== "ArrowLeft" &&
        event.key !== "ArrowRight"
      ) {
        return;
      }
      if (!seekEnabled || controllerRef.current === null) return;
      if (!bareKey(event) || surfaceOpen()) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key === " ") {
        try {
          controllerRef.current.togglePlay();
        } catch {
          // A consumed key changes nothing when the backend throws.
        }
        return;
      }
      seekBy(event.key === "ArrowLeft" ? -10 : 10);
    };
    bar.addEventListener("keydown", onKeyDown);
    return () => bar.removeEventListener("keydown", onKeyDown);
  }, [webInBox, touchLayout, seekEnabled, seekBy]);

  const miniPlayerShortcuts = useMemo<ShortcutDef[]>(() => {
    const list: ShortcutDef[] = [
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
    ];
    if (rowsShown) {
      list.push({
        key: "space",
        label: tShortcuts("play"),
        when: (event) =>
          keysShown &&
          controllerRef.current !== null &&
          bareKey(event) &&
          !surfaceOpen() &&
          !hasKeyboardFocus(),
        handler: () => {
          const mc = controllerRef.current;
          if (!mc) return;
          try {
            mc.togglePlay();
          } catch {
            // A key that acts is consumed; a throwing backend changes nothing.
          }
        },
      });
      for (const [key, label, delta] of [
        ["arrowleft", tShortcuts("seekBack10"), -10],
        ["arrowright", tShortcuts("seekForward10"), 10],
      ] as const) {
        list.push({
          key,
          label,
          // Listed only where the page leaves the arrows to the box; the
          // focused seek bar's own listener keeps them on every page.
          hidden: oneFilePage,
          when: (event) =>
            keysShown &&
            controllerRef.current !== null &&
            bareKey(event) &&
            !surfaceOpen() &&
            !oneFilePage,
          handler: () => seekBy(delta),
        });
      }
    }
    return list;
  }, [
    store,
    navigate,
    minimizeHref,
    miniAction,
    tShortcuts,
    rowsShown,
    keysShown,
    oneFilePage,
    hasKeyboardFocus,
    seekBy,
  ]);
  const keyRows = !rowsShown ? "none" : oneFilePage ? "space" : "space-arrows";
  useShortcuts(
    // The rows the sheet lists, and whether the keys may act, are captured
    // when the context is pushed, so the id follows them.
    `mini-player-${miniAction ?? "none"}-${keyRows}-${keysShown ? "keys" : "hidden"}`,
    tShortcuts("miniPlayerSection"),
    miniPlayerShortcuts,
    miniAction !== null || rowsShown,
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
      frame.style.width = narrowBox
        ? "192px"
        : "min(320px, calc(100vw - 2rem))";
      frame.style.height = `${boxHeight}px`;
      frame.style.clipPath = "none";
      // Below every surface the box must yield to. The phone toolbar is
      // `sticky z-20`, so a menu inside it (`fixed z-30` / `z-40`) is capped
      // at 20; only a box below that is painted under the menu.
      frame.style.zIndex = narrowBox ? "15" : "40";
      // `clip`, not `hidden`: a focused descendant must not be able to
      // scroll the frame programmatically inside the 16:9 box.
      frame.style.overflow = "clip";
      if (contentRef.current) {
        contentRef.current.style.overflow = "clip";
        contentRef.current.inert = true;
      }
      frame.inert = Boolean(pip) || sheetHidesBox;
      return;
    }
    if (state === "pending") {
      frame.style.display = "none";
      frame.style.visibility = "";
      frame.style.pointerEvents = "";
      frame.inert = true;
      if (contentRef.current) contentRef.current.inert = true;
      return;
    }
    frame.style.display = "";
    frame.style.visibility = "";
    frame.style.pointerEvents = "";
    frame.inert = false;
    frame.style.overflow = "";
    if (contentRef.current) {
      contentRef.current.style.overflow = "";
      contentRef.current.inert = false;
    }
  }, [state, chrome, pip, mobile, narrowBox, boxHeight, sheetHidesBox]);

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
    setMediaSessionNavigationSuppressed(
      state === "pending" || state === "detached",
    );
  }, [state]);

  useLayoutEffect(() => {
    if (state === "detached") leaveAllFullscreen();
  }, [state, lastSessionKey]);

  useLayoutEffect(() => {
    if (shellVideo) return;
    setMiniPlayerShown(rowsShown, boxHeight);
  }, [rowsShown, boxHeight, shellVideo]);

  const endDrag = useCallback(() => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setDragging(false);
  }, [setDragging]);

  // A drag that the box outlives — hidden, resized, switched, detached, or
  // without a known length — seeks nothing.
  useLayoutEffect(() => {
    endDrag();
  }, [
    state,
    pip,
    sheetHidesBox,
    playerFullscreen,
    pointerMode,
    mobile,
    controller,
    durationKnown,
    endDrag,
  ]);

  // The line and the fill advance with the picture, not the clock's
  // heartbeat: a 250 ms step is a visible stutter at the box's width and
  // would trail the frame the viewer sees. Written straight to the DOM, so
  // nothing re-renders per frame.
  useLayoutEffect(() => {
    if (!webInBox || sheetHidesBox || pip) return;
    let frame = 0;
    const paint = () => {
      const track = progressTrackRef.current;
      if (track) {
        let fraction = dragRef.current?.fraction;
        if (fraction === undefined) {
          fraction = 0;
          if (controller) {
            try {
              const duration = controller.getDuration();
              const time = controller.getCurrentTime();
              if (
                Number.isFinite(duration) &&
                duration > 0 &&
                Number.isFinite(time)
              ) {
                fraction = clamp(time / duration, 0, 1);
              }
            } catch {
              // Between two backends the controller can throw for a moment.
            }
          }
        }
        track.style.setProperty("--mini-progress", `${fraction * 100}%`);
        if (progressFillRef.current) {
          progressFillRef.current.style.transform = `scaleX(${fraction})`;
        }
      }
      frame = requestAnimationFrame(paint);
    };
    frame = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(frame);
  }, [webInBox, touchLayout, sheetHidesBox, pip, controller]);

  useEffect(() => {
    return () => {
      setPlayerKeysSuppressed(false);
      setMediaSessionNavigationSuppressed(false);
      setMiniPlayerShown(false);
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

  const barFraction = (clientX: number): number => {
    const bar = seekBarRef.current;
    if (!bar) return 0;
    const rect = bar.getBoundingClientRect();
    return rect.width > 0 ? clamp((clientX - rect.left) / rect.width, 0, 1) : 0;
  };

  const showFraction = (fraction: number) => {
    progressTrackRef.current?.style.setProperty(
      "--mini-progress",
      `${fraction * 100}%`,
    );
    if (progressFillRef.current) {
      progressFillRef.current.style.transform = `scaleX(${fraction})`;
    }
  };

  const onSeekPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!seekEnabled) return;
    event.preventDefault();
    const fraction = barFraction(event.clientX);
    dragRef.current = { pointerId: event.pointerId, fraction };
    setDragging(true);
    event.currentTarget.setPointerCapture?.(event.pointerId);
    showFraction(fraction);
  };

  const onSeekPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const fraction = barFraction(event.clientX);
    drag.fraction = fraction;
    showFraction(fraction);
  };

  const onSeekPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const fraction = barFraction(event.clientX);
    dragRef.current = null;
    setDragging(false);
    if (!controller) return;
    try {
      const duration = controller.getDuration();
      if (Number.isFinite(duration) && duration > 0) {
        controller.seek(fraction * duration);
      }
    } catch {
      // A seek the backend refuses changes nothing.
    }
  };

  return (
    <div
      ref={frameRef}
      data-player-layer={attached ? (served?.id ?? "") : ""}
      data-player-file={session.fileId ?? undefined}
      data-mini-player-box={detached ? "true" : undefined}
      className={
        detached
          ? "group/mini overflow-hidden rounded-xl bg-bg-card shadow-card ring-1 ring-bg-border"
          : undefined
      }
    >
      <QueuePageProvider value={attached ? served?.queuePage ?? null : null}>
        <FindMarksProvider value={attached ? served?.findMarks ?? NO_MARKS : NO_MARKS}>
          <MiniPlayerBoxContext value={detached}>
            <PlayerShortcutsScope.Provider value={true}>
              <div ref={contentRef} className="w-full">
                <PlayerErrorBoundary key={session.key}>
                  {player}
                </PlayerErrorBoundary>
              </div>
            </PlayerShortcutsScope.Provider>
          </MiniPlayerBoxContext>
        </FindMarksProvider>
      </QueuePageProvider>
      {webInBox && (
        <>
          {/* The whole box is the way back, so a press anywhere but a control
              restores — including over a provider's own iframe. */}
          <button
            type="button"
            aria-label={t("miniPlayerRestore")}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              const href = store.getRestoreHref();
              if (href) navigate?.(href);
            }}
            className="absolute inset-0 z-10 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
          />
          <button
            type="button"
            aria-label={t(clock.paused ? "play" : "pause")}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              try {
                controller?.togglePlay();
              } catch {
                // A player between backends changes nothing.
              }
            }}
            className={[
              "absolute left-0 top-0 z-20 flex h-11 w-11 items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
              touchLayout
                ? "opacity-100"
                : "opacity-0 group-hover-only/mini:opacity-100 group-focus-within/mini:opacity-100 pointer-coarse:opacity-100",
            ].join(" ")}
            style={dragging ? { opacity: 1 } : undefined}
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-black/70 text-white hover:bg-black/90">
              {clock.paused ? (
                <Play size={16} className="ml-0.5" />
              ) : (
                <Pause size={14} />
              )}
            </span>
          </button>
          <button
            type="button"
            aria-label={t("miniPlayerClose")}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => store.close()}
            className={[
              "absolute right-0 top-0 z-20 flex h-11 w-11 items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
              touchLayout
                ? "opacity-100"
                : "opacity-0 group-hover-only/mini:opacity-100 group-focus-within/mini:opacity-100 pointer-coarse:opacity-100",
            ].join(" ")}
            style={dragging ? { opacity: 1 } : undefined}
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-black/70 text-white hover:bg-black/90">
              <X size={16} />
            </span>
          </button>
          {touchLayout ? (
            /* Display only: a tap reaches the restore target. */
            <div
              ref={progressTrackRef}
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-[3px] bg-white/25"
            >
              <div
                ref={progressFillRef}
                className="h-full w-full origin-left [transform:scaleX(0)] bg-accent"
              />
            </div>
          ) : (
            <div
              ref={seekBarRef}
              role="slider"
              aria-label={t("seek")}
              aria-valuemin={0}
              aria-valuemax={durationKnown ? clock.duration : 0}
              aria-valuenow={clock.currentTime}
              aria-disabled={seekEnabled ? undefined : true}
              tabIndex={seekEnabled ? 0 : -1}
              onMouseDown={(event) => event.preventDefault()}
              onPointerDown={onSeekPointerDown}
              onPointerMove={onSeekPointerMove}
              onPointerUp={onSeekPointerUp}
              onPointerCancel={endDrag}
              onLostPointerCapture={endDrag}
              className={[
                "group/seek absolute inset-x-0 bottom-9 z-20 flex h-3 items-end",
                seekEnabled ? "cursor-pointer" : "pointer-events-none",
                "focus-visible:outline-none",
              ].join(" ")}
            >
              <div
                ref={progressTrackRef}
                className={[
                  "relative h-[3px] w-full bg-white/25",
                  "group-hover-only/mini:h-[5px] group-focus-visible/seek:h-[5px]",
                ].join(" ")}
                style={dragging ? { height: 5 } : undefined}
              >
                <div
                  ref={progressFillRef}
                  className="h-full w-full origin-left [transform:scaleX(0)] bg-accent"
                />
                <div
                  className="absolute -top-1 hidden h-3 w-3 rounded-full bg-accent group-hover-only/mini:block group-focus-visible/seek:block"
                  style={{
                    left: "clamp(0px, calc(var(--mini-progress, 0%) - 6px), calc(100% - 12px))",
                    ...(dragging ? { display: "block" } : {}),
                  }}
                />
              </div>
            </div>
          )}
          {!touchLayout && (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex h-9 items-center bg-bg-card px-3">
              <span className="truncate text-sm text-text-primary">
                {session.title}
              </span>
            </div>
          )}
        </>
      )}
      {detached && (
        <span
          className="sr-only"
          style={{ left: 0, top: 0 }}
          role="status"
          aria-live="polite"
        >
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
