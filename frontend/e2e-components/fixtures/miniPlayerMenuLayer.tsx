/**
 * The phone box under a bottom menu that sits inside a `sticky z-20` bar,
 * the structure the folder toolbar has: the menu and its scrim are `fixed`
 * but their stacking is capped by the sticky ancestor, so they can only
 * paint over a box that ranks below it.
 */

import {
  forwardRef,
  useEffect,
  useState,
  type ReactElement,
  type Ref,
} from "react";
import { NextIntlClientProvider } from "next-intl";
import { MoreHorizontal } from "lucide-react";

import { PlayerLayerProvider, PlayerSlot } from "@/components/player/layer";
import { ToolbarMenu } from "@/components/ToolbarMenu";
import type { MediaController } from "@/lib/mediaController";
import enMessages from "@/messages-core/en.json";

declare global {
  interface Window {
    /** Every restore the box's tap layer asked for. */
    __menuLayerCalls?: string[];
  }
}

const FILE_ID = "menulayer01";

function playingController(): MediaController {
  return {
    seek: () => {},
    play: () => {},
    pause: () => {},
    togglePlay: () => {},
    toggleMute: () => {},
    toggleFullscreen: () => {},
    getCurrentTime: () => 3,
    getDuration: () => 100,
    isPaused: () => false,
    isMuted: () => false,
    getVolume: () => 1,
    setVolume: () => {},
    getPlaybackRate: () => 1,
    setPlaybackRate: () => {},
    getBufferedFraction: () => 0,
  };
}

const FixturePlayer = forwardRef(function FixturePlayer(
  { onMediaController }: { onMediaController?: (mc: MediaController | null) => void },
  _ref: Ref<HTMLVideoElement>,
) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const controller = playingController();
    onMediaController?.(controller);
    setReady(true);
    return () => onMediaController?.(null);
  }, [onMediaController]);

  return (
    <div
      data-testid="menu-layer-player"
      data-controller-ready={ready ? "true" : undefined}
      className="w-full"
    >
      <div
        data-testid="player-frame"
        tabIndex={0}
        className="relative aspect-video w-full overflow-hidden bg-black"
      />
    </div>
  );
});

function Route(): ReactElement {
  const [inFile, setInFile] = useState(true);
  const route = inFile
    ? { pathname: "/drive/fixture", query: `file=${FILE_ID}` }
    : { pathname: "/drive/fixture", query: "" };

  return (
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <PlayerLayerProvider
        route={route}
        navigate={(href) => {
          (window.__menuLayerCalls ??= []).push(href);
        }}
      >
        <div className="sticky top-0 z-20 flex items-center gap-2 bg-bg-primary px-4 py-2">
          <ToolbarMenu
            label="More actions"
            value="More actions"
            icon={MoreHorizontal}
          >
            {(close) => (
              <>
                <button
                  type="button"
                  role="menuitem"
                  onClick={close}
                  className="block w-full px-4 py-3 text-left text-sm"
                >
                  Selection mode
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={close}
                  className="block w-full px-4 py-3 text-left text-sm"
                >
                  Rescan
                </button>
              </>
            )}
          </ToolbarMenu>
          <button
            type="button"
            data-testid="menu-layer-leave"
            onClick={() => setInFile(false)}
          >
            Leave
          </button>
        </div>
        <div className="h-[60vh]" />
        {inFile && (
          <PlayerSlot
            fileId={FILE_ID}
            kind="video"
            drive="fixture"
            folderPath=""
          >
            <FixturePlayer />
          </PlayerSlot>
        )}
      </PlayerLayerProvider>
    </NextIntlClientProvider>
  );
}

export const MINI_PLAYER_MENU_LAYER_ARRANGEMENTS: Record<
  string,
  () => ReactElement
> = {
  "mini-menu-layer": Route,
};
