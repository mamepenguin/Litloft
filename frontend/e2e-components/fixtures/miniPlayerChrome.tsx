/**
 * A minimal real-browser fixture for the mini player's frame: a player that
 * draws a 16:9 frame, and a focusable control below it, as the native player
 * and the YouTube embed do. `?iframe=1` puts an iframe inside the frame so a
 * hover over it can be measured from the page.
 */

import {
  forwardRef,
  useEffect,
  useState,
  type ReactElement,
  type Ref,
} from "react";
import { NextIntlClientProvider } from "next-intl";

import { PlayerLayerProvider, PlayerSlot } from "@/components/player/layer";
import type { MediaController } from "@/lib/mediaController";
import enMessages from "@/messages-core/en.json";

const FILE_ID = "chromefile01";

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

const ChromePlayer = forwardRef(function ChromePlayer(
  {
    onMediaController,
    withIframe,
    withControls,
  }: {
    onMediaController?: (mc: MediaController | null) => void;
    withIframe?: boolean;
    withControls?: boolean;
  },
  _ref: Ref<HTMLVideoElement>,
) {
  useEffect(() => {
    const controller = playingController();
    onMediaController?.(controller);
    return () => onMediaController?.(null);
  }, [onMediaController]);

  return (
    <div data-testid="chrome-player" className="w-full">
      <div
        data-testid="player-frame"
        tabIndex={0}
        className="relative aspect-video w-full overflow-hidden bg-black"
      >
        {withIframe && (
          <iframe
            data-testid="player-iframe"
            title="embed"
            src="http://127.0.0.1:47391/embed.html"
            className="h-full w-full border-0"
            // What a cross-origin embed does to the parent: the pointer
            // entering it never reaches the page's own handlers.
            onPointerOver={(event) => event.stopPropagation()}
          />
        )}
        {withControls && (
          <div
            data-player-gestures=""
            data-player-chrome=""
            className="absolute inset-0"
          />
        )}
      </div>
      <div className="px-1 py-2">
        <button type="button" data-testid="below-frame">
          Back to Litloft player
        </button>
      </div>
    </div>
  );
});

function Route(): ReactElement {
  const [inFile, setInFile] = useState(true);
  const params = new URLSearchParams(location.search);
  const withIframe = params.get("iframe") === "1";
  const withControls = params.get("controls") === "1";
  const route = inFile
    ? { pathname: "/drive/fixture", query: `file=${FILE_ID}` }
    : { pathname: "/drive/fixture", query: "" };

  return (
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <PlayerLayerProvider route={route}>
        <button type="button" data-testid="leave" onClick={() => setInFile(false)}>
          Leave
        </button>
        {inFile && (
          <PlayerSlot
            fileId={FILE_ID}
            kind="video"
            drive="fixture"
            folderPath=""
          >
            <ChromePlayer withIframe={withIframe} withControls={withControls} />
          </PlayerSlot>
        )}
      </PlayerLayerProvider>
    </NextIntlClientProvider>
  );
}

export const MINI_PLAYER_CHROME_ARRANGEMENTS: Record<string, () => ReactElement> = {
  "mini-chrome": Route,
};
