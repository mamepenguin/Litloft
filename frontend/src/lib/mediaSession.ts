"use client";

/**
 * Position reporting rides the shared playback clock rather than DOM
 * events: `timeupdate` does not exist for every backend, and polling per
 * feature is what the clock exists to stop.
 */

import type { MediaController } from "./mediaController";
import { getMediaClockSnapshot, subscribeMediaClock } from "./mediaClock";

export interface MediaSessionMetadataInput {
  title: string;
  artist?: string;
  album?: string;
  artwork?: readonly MediaImage[];
}

export interface MediaSessionHandlers {
  onNextTrack?: () => void;
  onPreviousTrack?: () => void;
}

const SEEK_OFFSET = 10;

/**
 * While the player is kept alive past its page, the next / previous actions
 * would move a page the viewer is no longer on. The player still asks for
 * them, so the answer is withheld here.
 */
let navigationSuppressed = false;
const navBindings = new Set<NavBinding>();

interface NavBinding {
  ms: MediaSession;
  handlers: MediaSessionHandlers;
  registered: Set<"nexttrack" | "previoustrack">;
}

function applyNavigation(binding: NavBinding) {
  const { ms, handlers } = binding;
  const set = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
    try {
      ms.setActionHandler(action, handler);
    } catch {
      // Action not supported in this browser — fine.
    }
  };
  const actions = ["nexttrack", "previoustrack"] as const;
  for (const action of actions) {
    const handler =
      action === "nexttrack" ? handlers.onNextTrack : handlers.onPreviousTrack;
    const registered = binding.registered.has(action);
    if (navigationSuppressed) {
      if (!registered) continue;
      set(action, null);
      binding.registered.delete(action);
      continue;
    }
    if (handler) {
      set(action, () => handler());
      binding.registered.add(action);
    } else if (registered) {
      set(action, null);
      binding.registered.delete(action);
    }
  }
}

export function setMediaSessionNavigationSuppressed(next: boolean): void {
  if (navigationSuppressed === next) return;
  navigationSuppressed = next;
  for (const binding of navBindings) {
    applyNavigation(binding);
  }
}

export function setupMediaSession(
  mc: MediaController,
  metadata: MediaSessionMetadataInput,
  handlers: MediaSessionHandlers = {},
): () => void {
  if (typeof navigator === "undefined" || typeof window === "undefined") return () => {};
  const ms = navigator.mediaSession;
  const Metadata = window.MediaMetadata;
  if (!ms || typeof Metadata !== "function") return () => {};

  ms.metadata = new Metadata({
    title: metadata.title,
    artist: metadata.artist ?? "",
    album: metadata.album ?? "",
    artwork: metadata.artwork ? [...metadata.artwork] : [],
  });

  const registered: MediaSessionAction[] = [];
  const register = (action: MediaSessionAction, handler: MediaSessionActionHandler) => {
    try {
      ms.setActionHandler(action, handler);
      registered.push(action);
    } catch {
      // Action not supported in this browser — fine.
    }
  };

  register("play", () => {
    mc.play();
  });
  register("pause", () => {
    mc.pause();
  });
  // Clamping is the controller's job — it is the only thing that knows
  // what the backend will accept.
  register("seekbackward", (details) => {
    mc.seek(mc.getCurrentTime() - (details.seekOffset ?? SEEK_OFFSET));
  });
  register("seekforward", (details) => {
    mc.seek(mc.getCurrentTime() + (details.seekOffset ?? SEEK_OFFSET));
  });
  register("seekto", (details) => {
    if (details.seekTime == null) return;
    mc.seek(details.seekTime);
  });
  const binding: NavBinding = { ms, handlers, registered: new Set() };
  navBindings.add(binding);
  applyNavigation(binding);

  /**
   * `setPositionState` throws on anything it considers incoherent — a
   * non-finite duration, a position past the end, a non-positive rate —
   * so every field is checked first and the call is still wrapped.
   */
  const updatePosition = () => {
    const { currentTime, duration, interrupted } = getMediaClockSnapshot(mc);
    // During an ad the clock belongs to the ad, not the file.
    if (interrupted) return;
    if (typeof ms.setPositionState !== "function") return;
    if (!Number.isFinite(duration) || duration <= 0) return;
    const rate = mc.getPlaybackRate();
    try {
      ms.setPositionState({
        duration,
        position: Math.min(Math.max(currentTime, 0), duration),
        playbackRate: Number.isFinite(rate) && rate > 0 ? rate : 1,
      });
    } catch {
      // Browsers disagree about what they will accept here.
    }
  };

  const sync = () => {
    ms.playbackState = getMediaClockSnapshot(mc).paused ? "paused" : "playing";
    updatePosition();
  };

  const unsubscribe = subscribeMediaClock(mc, sync);
  sync();

  return () => {
    unsubscribe();
    if (navBindings.delete(binding)) {
      for (const action of binding.registered) {
        try {
          ms.setActionHandler(action, null);
        } catch {
          // ignore
        }
      }
      binding.registered.clear();
    }
    for (const action of registered) {
      try {
        ms.setActionHandler(action, null);
      } catch {
        // ignore
      }
    }
    ms.metadata = null;
    ms.playbackState = "none";
  };
}
