/**
 * A provider-iframe player (a YouTube `.loft` stand-in that mounts Litloft's
 * own controls) behind a controller the case scripts: its time, duration and
 * paused state are set from the page, every seek and toggle is recorded, and
 * the controller can be dropped or made to throw. The route is the stub
 * router's, so every reader of `next/navigation` sees the same URL:
 * `__miniGo(path, query)` moves it, and Restore's navigation is recorded in
 * `__miniNavigations` and followed.
 */

import {
  forwardRef,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type Ref,
} from "react";
import { NextIntlClientProvider } from "next-intl";
import { usePathname, useSearchParams } from "next/navigation";

import { PlayerLayerProvider, PlayerSlot } from "@/components/player/layer";
import { ShortcutsProvider } from "@/components/ShortcutsProvider";
import MediaControls from "@/components/player/MediaControls";
import type { MediaController } from "@/lib/mediaController";
import enMessages from "@/messages-core/en.json";

export const MINI_CONTROLS_FILE_ID = "minictrl0001";

export interface MiniControlsState {
  time: number;
  duration: number;
  paused: boolean;
  seeks: number[];
  toggles: number;
  throwing: boolean;
}

declare global {
  interface Window {
    __mini?: MiniControlsState;
    __miniNavigations?: string[];
    __miniGo?: (pathname: string, query: string) => void;
    /** Reports a null controller, as a backend switch does; `__miniReport()` reports it again. */
    __miniDrop?: () => void;
    __miniReport?: () => void;
    __miniOutsideClicks?: number;
  }
}

function scriptedController(): MediaController {
  const state: MiniControlsState = window.__mini ?? {
    time: 30,
    duration: 100,
    paused: false,
    seeks: [],
    toggles: 0,
    throwing: false,
  };
  window.__mini = state;
  const guard = <T,>(read: () => T): T => {
    if (state.throwing) throw new Error("backend switching");
    return read();
  };
  return {
    seek: (t: number) =>
      guard(() => {
        state.seeks.push(t);
        state.time = t;
      }),
    play: () => guard(() => void (state.paused = false)),
    pause: () => guard(() => void (state.paused = true)),
    togglePlay: () =>
      guard(() => {
        state.toggles += 1;
        state.paused = !state.paused;
      }),
    toggleMute: () => guard(() => {}),
    toggleFullscreen: () => guard(() => {}),
    getCurrentTime: () => guard(() => state.time),
    getDuration: () => guard(() => state.duration),
    isPaused: () => guard(() => state.paused),
    isMuted: () => guard(() => false),
    getVolume: () => guard(() => 1),
    setVolume: () => guard(() => {}),
    getPlaybackRate: () => guard(() => 1),
    setPlaybackRate: () => guard(() => {}),
    getBufferedFraction: () => guard(() => 0),
  };
}

const EmbedStandIn = forwardRef(function EmbedStandIn(
  { onMediaController }: { onMediaController?: (mc: MediaController | null) => void },
  _ref: Ref<HTMLVideoElement>,
) {
  const frameRef = useRef<HTMLDivElement>(null);
  const [mc] = useState(scriptedController);

  useEffect(() => {
    onMediaController?.(mc);
    window.__miniDrop = () => onMediaController?.(null);
    window.__miniReport = () => onMediaController?.(mc);
    return () => onMediaController?.(null);
  }, [mc, onMediaController]);

  return (
    <div className="w-full">
      <div
        ref={frameRef}
        data-testid="player-frame"
        className="relative aspect-video w-full overflow-hidden bg-black"
      >
        <iframe
          data-testid="player-iframe"
          title="embed"
          src="about:blank"
          className="absolute inset-0 h-full w-full border-0"
        />
        <MediaControls mc={mc} frameRef={frameRef} />
      </div>
    </div>
  );
});

function Route(): ReactElement {
  const pathname = usePathname();
  const query = useSearchParams().toString();
  const route = useMemo(() => ({ pathname, query }), [pathname, query]);
  window.__miniGo = (pathname, query) => window.__fixtureNavigate!(pathname, query);
  const onPlayerPage =
    route.pathname === "/drive/fixture" &&
    new URLSearchParams(route.query).get("file") === MINI_CONTROLS_FILE_ID;

  return (
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <ShortcutsProvider>
        <PlayerLayerProvider
          route={route}
          navigate={(href) => {
            window.__miniNavigations = [...(window.__miniNavigations ?? []), href];
            const url = new URL(href, "http://fixture.invalid");
            window.__fixtureNavigate!(url.pathname, url.searchParams.toString());
          }}
        >
          <div className="flex gap-2 p-2">
            <button
              type="button"
              data-testid="outside-button"
              onClick={() => {
                window.__miniOutsideClicks = (window.__miniOutsideClicks ?? 0) + 1;
              }}
            >
              Outside
            </button>
            <a href="#nowhere" data-testid="outside-link" onClick={(e) => e.preventDefault()}>
              A link
            </a>
          </div>
          {onPlayerPage && (
            <PlayerSlot
              fileId={MINI_CONTROLS_FILE_ID}
              kind="loft"
              drive="fixture"
              folderPath=""
            >
              <EmbedStandIn />
            </PlayerSlot>
          )}
          <div data-testid="tall-page" className="h-[300vh]" />
        </PlayerLayerProvider>
      </ShortcutsProvider>
    </NextIntlClientProvider>
  );
}

{
  const id = new URLSearchParams(location.search).get("arrangement");
  if (id === "mini-controls") {
    window.__fixturePathname = "/drive/fixture";
    window.__fixtureSearchParams = new URLSearchParams(`file=${MINI_CONTROLS_FILE_ID}`);
  }
}

export const MINI_PLAYER_CONTROLS_ARRANGEMENTS: Record<string, () => ReactElement> = {
  "mini-controls": Route,
};
