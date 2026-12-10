/**
 * A provider-iframe player that mounts Litloft's own controls, standing in
 * for the embed, so the phone box can be checked for controls it must not
 * draw inside itself.
 */

import {
  forwardRef,
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type Ref,
} from "react";
import { NextIntlClientProvider } from "next-intl";

import { PlayerLayerProvider, PlayerSlot } from "@/components/player/layer";
import { ShortcutsProvider } from "@/components/ShortcutsProvider";
import MediaControls from "@/components/player/MediaControls";
import type { MediaController } from "@/lib/mediaController";
import enMessages from "@/messages-core/en.json";

declare global {
  interface Window {
    /** The fixture player's paused state, as the box's own button toggles it. */
    __controlsBoxPaused?: () => boolean;
  }
}

const FILE_ID = "controlsbox1";

function embedController() {
  const state = { paused: false };
  const mc: MediaController = {
    seek: () => {},
    play: () => {
      state.paused = false;
    },
    pause: () => {
      state.paused = true;
    },
    togglePlay: () => {
      state.paused = !state.paused;
    },
    toggleMute: () => {},
    toggleFullscreen: () => {},
    getCurrentTime: () => 3,
    getDuration: () => 100,
    isPaused: () => state.paused,
    isMuted: () => false,
    getVolume: () => 1,
    setVolume: () => {},
    getPlaybackRate: () => 1,
    setPlaybackRate: () => {},
    getBufferedFraction: () => 0,
  };
  window.__controlsBoxPaused = () => state.paused;
  return mc;
}

const EmbedStandIn = forwardRef(function EmbedStandIn(
  { onMediaController }: { onMediaController?: (mc: MediaController | null) => void },
  _ref: Ref<HTMLVideoElement>,
) {
  const frameRef = useRef<HTMLDivElement>(null);
  const [mc] = useState(embedController);

  useEffect(() => {
    onMediaController?.(mc);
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
  const [inFile, setInFile] = useState(true);
  const route = inFile
    ? { pathname: "/drive/fixture", query: `file=${FILE_ID}` }
    : { pathname: "/drive/fixture", query: "" };

  return (
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <ShortcutsProvider>
        <PlayerLayerProvider
          route={route}
          navigate={(href) => {
            const url = new URL(href, "http://fixture.invalid");
            setInFile(url.searchParams.get("file") === FILE_ID);
          }}
        >
          <button
            type="button"
            data-testid="controls-box-leave"
            onClick={() => setInFile(false)}
          >
            Leave
          </button>
          <div className="h-[60vh]" />
          {inFile && (
            <PlayerSlot
              fileId={FILE_ID}
              kind="loft"
              drive="fixture"
              folderPath=""
            >
              <EmbedStandIn />
            </PlayerSlot>
          )}
        </PlayerLayerProvider>
      </ShortcutsProvider>
    </NextIntlClientProvider>
  );
}

export const MINI_PLAYER_CONTROLS_BOX_ARRANGEMENTS: Record<
  string,
  () => ReactElement
> = {
  "mini-controls-box": Route,
};
