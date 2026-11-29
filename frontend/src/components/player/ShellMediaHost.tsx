"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { getStreamUrl, getThumbnailUrl } from "@/lib/api";
import { useAutoplayPreference } from "@/lib/autoplay";
import {
  setMiniPlayerShown,
  setNativeBoxShown,
  useBottomChrome,
} from "@/lib/bottomChrome";
import {
  setMiniPlayerBoxElement,
  setPhoneMiniPlayerBox,
} from "@/lib/playerKeyGate";
import type { CaptionsState, MediaController } from "@/lib/mediaController";
import type { MediaKind } from "@/lib/nativeBridge";
import { subscribeToShell } from "@/lib/nativeBridge";
import { createMediaChannel, type MediaChannel } from "@/lib/nativeMedia";
import { createNativeShellController } from "@/lib/nativeMediaController";
import { refreshMediaClock } from "@/lib/mediaClock";
import { usePlaybackProgress } from "@/lib/playbackProgress";
import { readSafeAreaBottom } from "@/lib/safeArea";
import { SHEET_PEEK_PX } from "@/lib/sheetSnap";
import { watchedRangesStore } from "@/lib/watchedRangesStore";

/** What a view bound to the host lets its controller do. */
export interface ShellViewBinding {
  toggleFullscreen(): void;
  getCaptions(): CaptionsState;
  setCaptions(enabled: boolean): void;
}

export interface ShellMediaHostApi {
  fileId: string;
  channel: MediaChannel | null;
  controller: MediaController | null;
  view: { current: ShellViewBinding | null };
  failed: boolean;
  waiting: boolean;
}

export interface ShellMediaHostRegistry {
  host: ShellMediaHostApi | null;
  publish: (host: ShellMediaHostApi) => void;
  release: (host: ShellMediaHostApi) => void;
}

export const ShellMediaHostContext = createContext<ShellMediaHostRegistry | null>(null);

/** One registry per layer (or per standalone player), holding the live host. */
export function useShellMediaHostRegistry(): ShellMediaHostRegistry {
  const [host, setHost] = useState<ShellMediaHostApi | null>(null);
  const publish = useCallback((next: ShellMediaHostApi) => setHost(next), []);
  const release = useCallback((gone: ShellMediaHostApi) => {
    setHost((current) => (current === gone ? null : current));
  }, []);
  return useMemo(
    () => ({ host, publish, release }),
    [host, publish, release],
  );
}

export function useShellMediaHost(fileId?: string): ShellMediaHostApi | null {
  const registry = useContext(ShellMediaHostContext);
  const host = registry?.host ?? null;
  if (!host) return null;
  if (fileId !== undefined && host.fileId !== fileId) return null;
  return host;
}

function createSessionController(
  channel: MediaChannel,
  view: { current: ShellViewBinding | null },
): MediaController {
  const base = createNativeShellController(channel);
  return {
    ...base,
    // Until the shell reports, the page cannot call it paused: a session that
    // is actually playing must not be dropped by the leave's playing gate.
    isPaused: () =>
      channel.read().status === "loading" ? false : channel.read().paused,
    toggleFullscreen: () => view.current?.toggleFullscreen(),
    getCaptions: () => view.current?.getCaptions() ?? "unavailable",
    setCaptions: (enabled) => view.current?.setCaptions(enabled),
  };
}

function overlayIsOpen(): boolean {
  if (typeof document === "undefined") return false;
  if (document.documentElement.dataset.playerFullscreen === "true") return true;
  if (document.querySelector('[data-dismiss-scrim], [aria-modal="true"]')) {
    return true;
  }
  for (const element of document.querySelectorAll("[role]")) {
    if (element.getAttribute("role") === "menu") return true;
  }
  return false;
}

function useOverlayOpen(): boolean {
  const [open, setOpen] = useState(overlayIsOpen);
  useEffect(() => {
    const update = () => setOpen(overlayIsOpen());
    update();
    const observer =
      typeof MutationObserver === "undefined"
        ? null
        : new MutationObserver(update);
    observer?.observe(document.documentElement, {
      attributes: true,
      attributeFilter: [
        "aria-modal",
        "role",
        "data-dismiss-scrim",
        "data-app-sidebar",
        "data-player-fullscreen",
      ],
      childList: true,
      subtree: true,
    });
    return () => observer?.disconnect();
  }, []);
  return open;
}

function useWindowWidth(): number {
  const [width, setWidth] = useState(() =>
    typeof window === "undefined" ? 768 : window.innerWidth,
  );
  useEffect(() => {
    const read = () => setWidth(window.innerWidth);
    read();
    window.addEventListener("resize", read);
    return () => window.removeEventListener("resize", read);
  }, []);
  return width;
}

export interface ShellMediaHostProps {
  fileId: string;
  kind: MediaKind;
  title: string;
  artist: string;
  initialTime?: number;
  autoPlay?: boolean;
  onEnded?: () => void;
  onMediaController?: (mc: MediaController | null) => void;
  /** The session's state in its layer. A standalone host is always attached. */
  sessionState?: "attached" | "pending" | "detached";
  onBoxTap?: () => void;
  onBoxClose?: () => void;
  /**
   * A layer's host starts the page's clock as soon as the shell reports, so
   * the session's detach does not spend a periodic save at the leave.
   */
  refreshClockOnReady?: boolean;
}

/**
 * The headless half of a shell video: one channel, one controller, one
 * progress and played-range tracker for the whole session. The view draws the
 * slot's frame and controls and binds here for what only it can do.
 */
export function ShellMediaHost({
  fileId,
  kind,
  title,
  artist,
  initialTime,
  autoPlay = false,
  onEnded,
  onMediaController,
  sessionState = "attached",
  onBoxTap,
  onBoxClose,
  refreshClockOnReady = false,
}: ShellMediaHostProps) {
  const registry = useContext(ShellMediaHostContext);
  const publish = registry?.publish;
  const release = registry?.release;
  const view = useRef<ShellViewBinding | null>(null);
  const [owned, setOwned] = useState<{
    channel: MediaChannel;
    controller: MediaController;
  } | null>(null);
  const [failed, setFailed] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [preferAutoplay] = useAutoplayPreference();

  const endedRef = useRef(onEnded);
  endedRef.current = onEnded;
  const autoPlayRef = useRef(autoPlay || preferAutoplay);
  autoPlayRef.current = autoPlay || preferAutoplay;
  const refreshOnReadyRef = useRef(refreshClockOnReady);
  refreshOnReadyRef.current = refreshClockOnReady;
  const notifyEndedRef = useRef<() => void>(() => {});
  const notifyReadyRef = useRef<(() => Promise<void>) | undefined>(undefined);
  // Read when the file loads: renaming the file must not reload it.
  const labelRef = useRef({ title, artist });
  labelRef.current = { title, artist };

  useEffect(() => {
    const channel = createMediaChannel();
    if (!channel) return;
    const controller = createSessionController(channel, view);
    channel.onEnded = () => {
      notifyEndedRef.current();
      endedRef.current?.();
    };
    channel.onReady = () => {
      void Promise.resolve(notifyReadyRef.current?.()).then(() => {
        if (autoPlayRef.current) channel.play();
        if (refreshOnReadyRef.current) refreshMediaClock(controller);
      });
    };
    channel.onFailed = () => setFailed(true);
    channel.onWaitingChange = (next) => setWaiting(next);
    channel.load(
      {
        url: new URL(getStreamUrl(fileId), window.location.origin).toString(),
        ...labelRef.current,
        artworkUrl: new URL(
          getThumbnailUrl(fileId),
          window.location.origin,
        ).toString(),
      },
      kind,
    );
    setOwned({ channel, controller });

    return () => {
      channel.onEnded = null;
      channel.onReady = null;
      channel.onFailed = null;
      channel.onWaitingChange = null;
      setFailed(false);
      setWaiting(false);
      channel.dispose();
      setOwned(null);
    };
  }, [fileId, kind]);

  const mc = owned?.controller ?? null;

  const { notifyEnded, notifyReady } = usePlaybackProgress({
    mc,
    fileId,
    initialTime,
  });
  notifyEndedRef.current = notifyEnded;
  notifyReadyRef.current = notifyReady;

  // The band reads once per file and viewer; a listener here starts it even
  // when the slot draws no controls, and it stays for the session.
  useEffect(() => {
    if (!mc) return;
    return watchedRangesStore.subscribe(mc, () => {});
  }, [mc]);

  useEffect(() => {
    if (!owned) return;
    onMediaController?.(owned.controller);
    return () => onMediaController?.(null);
  }, [owned, onMediaController]);

  const api = useMemo<ShellMediaHostApi | null>(
    () =>
      owned
        ? {
            fileId,
            channel: owned.channel,
            controller: owned.controller,
            view,
            failed,
            waiting,
          }
        : null,
    [owned, fileId, failed, waiting],
  );
  useEffect(() => {
    if (api && publish) publish(api);
  }, [api, publish]);
  useEffect(() => {
    return () => {
      if (api && release) release(api);
    };
  }, [api, release]);

  const chrome = useBottomChrome();
  const overlay = useOverlayOpen();
  const width = useWindowWidth();
  const hidden = overlay || chrome.sheet === "half" || chrome.sheet === "full";
  const boxHeight = width < 768 ? 108 : 180;
  const boxWidth = width < 768 ? 192 : 320;
  // The bar's height is measured from the viewport's bottom, safe area
  // included; the app adds its own inset below whatever it is sent.
  const selectionBarExtra = chrome.selectionBar
    ? Math.max(0, chrome.selectionBarHeight - readSafeAreaBottom())
    : 0;
  const bottomExtra = Math.max(
    selectionBarExtra,
    chrome.sheet === "peek" ? SHEET_PEEK_PX : 0,
  );
  const boxBottom = 16 + bottomExtra;
  const boxShown = sessionState === "detached" && !hidden;

  const sentBox = useRef(false);
  const lastBoxKey = useRef<string | null>(null);

  useEffect(() => {
    if (!owned) return;
    const channel = owned.channel;
    if (sessionState !== "detached") {
      if (!sentBox.current) return;
      sentBox.current = false;
      lastBoxKey.current = null;
      channel.setBox(null, false);
      return;
    }
    const key = `${boxWidth}x${boxHeight}r16b${boxBottom}h${hidden}`;
    if (sentBox.current && lastBoxKey.current === key) return;
    sentBox.current = true;
    lastBoxKey.current = key;
    channel.setBox(
      { width: boxWidth, height: boxHeight, right: 16, bottom: boxBottom },
      hidden,
    );
  }, [owned, sessionState, boxWidth, boxHeight, boxBottom, hidden]);

  useLayoutEffect(() => {
    setMiniPlayerShown(boxShown, boxHeight);
    setPhoneMiniPlayerBox(boxShown);
    setNativeBoxShown(boxShown);
    setMiniPlayerBoxElement(null);
    return () => {
      setMiniPlayerShown(false);
      setPhoneMiniPlayerBox(false);
      setNativeBoxShown(false);
    };
  }, [boxShown, boxHeight]);

  const tapRef = useRef(onBoxTap);
  tapRef.current = onBoxTap;
  const closeRef = useRef(onBoxClose);
  closeRef.current = onBoxClose;

  useEffect(() => {
    if (!owned) return;
    const channel = owned.channel;
    return subscribeToShell((message) => {
      if (message.type !== "box.tap" && message.type !== "box.close") return;
      if (message.loadId !== channel.getLoadId()) return;
      if (message.type === "box.tap") {
        tapRef.current?.();
        return;
      }
      if (sentBox.current) {
        sentBox.current = false;
        lastBoxKey.current = null;
        channel.setBox(null, false);
      }
      closeRef.current?.();
    });
  }, [owned]);

  // Declared after the progress hook, so its cleanup (the unload) runs after
  // the teardown write. The channel keeps its last reading for that write.
  useEffect(() => {
    if (!owned) return;
    const channel = owned.channel;
    return () => {
      if (sentBox.current) {
        sentBox.current = false;
        lastBoxKey.current = null;
        channel.setBox(null, false);
      }
      channel.unload();
    };
  }, [owned]);

  return null;
}
