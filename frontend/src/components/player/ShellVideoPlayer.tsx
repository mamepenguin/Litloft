"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MutableRefObject,
  type RefObject,
} from "react";
import { PictureInPicture2 } from "lucide-react";
import { useTranslations } from "next-intl";

import { useShellCaptions, type ShellCaptions } from "@/hooks/useShellCaptions";
import { useShellSurface } from "@/hooks/useShellSurface";
import { shellKeepsSession } from "@/lib/nativeBridge";
import type { MediaController } from "@/lib/mediaController";
import { useMediaClock } from "@/lib/mediaClock";
import type { MediaChannel } from "@/lib/nativeMedia";
import { cuesAt } from "@/lib/vtt";
import type { SubtitleInfo } from "@/types";

import MediaControls from "./MediaControls";
import { SettingToggle } from "./MediaControls/parts/SettingToggle";
import {
  ShellMediaHost,
  ShellMediaHostContext,
  useShellMediaHost,
  useShellMediaHostRegistry,
  type ShellMediaHostApi,
  type ShellViewBinding,
} from "./ShellMediaHost";
import { useFullscreen } from "./hooks/useFullscreen";
import { useVideoShortcuts } from "./hooks/useVideoShortcuts";
import { NativeAutoplayToggle, SubtitleTrackOptions } from "./NativeSettingsRows";
import { usePlayerLayerStore } from "./layer/PlayerLayerContext";

export interface ShellVideoPlayerProps {
  videoId: string;
  subtitles?: SubtitleInfo[];
  onEnded?: () => void;
  autoPlay?: boolean;
  initialTime?: number;
  duration?: number | null;
  title?: string;
  subtitleText?: string;
  onMediaController?: (mc: MediaController | null) => void;
}

function PictureInPictureRow({ channel }: { channel: MediaChannel }) {
  const t = useTranslations("player");
  const [state, setState] = useState(() => channel.read());

  useEffect(() => {
    const update = () => setState(channel.read());
    update();
    channel.onPictureInPictureChange = update;
    return () => {
      if (channel.onPictureInPictureChange === update) channel.onPictureInPictureChange = null;
    };
  }, [channel]);

  if (!state.pipPossible && !state.pip) return null;
  return (
    <SettingToggle label={t("pictureInPicture")} checked={state.pip} onChange={(next) => channel.setPip(next)}>
      <PictureInPicture2 size={18} aria-hidden="true" />
    </SettingToggle>
  );
}

function CaptionLines({ mc, captions }: { mc: MediaController | null; captions: ShellCaptions }) {
  const { currentTime } = useMediaClock(mc);
  const showing = cuesAt(captions.cues, currentTime);
  if (showing.length === 0) return null;
  return (
    <div
      aria-live="off"
      className="pointer-events-none absolute inset-x-0 bottom-[12%] z-10 flex flex-col items-center gap-1 px-4 text-center"
    >
      {showing.map((cue) => (
        <p
          key={`${cue.start}-${cue.text}`}
          className="whitespace-pre-line rounded-md bg-black/70 px-2 py-0.5 text-base leading-snug text-white"
        >
          {cue.text}
        </p>
      ))}
    </div>
  );
}

function Controls({
  mc,
  channel,
  captions,
  frameRef,
  duration,
  fullscreenToggleRef,
  onPseudoFullscreenChange,
}: {
  mc: MediaController | null;
  channel: MediaChannel | null;
  captions: ShellCaptions;
  frameRef: RefObject<HTMLDivElement | null>;
  duration?: number | null;
  fullscreenToggleRef: MutableRefObject<(() => void) | null>;
  onPseudoFullscreenChange: (active: boolean) => void;
}) {
  const [boosting, setBoosting] = useState(false);
  const fullscreen = useFullscreen({
    frameRef,
    suppressSwipe: boosting,
    // The picture is a native layer over the page: it would trail the frame
    // and ignore its clip, over a page the shell has hidden.
    animate: false,
    isLandscape: () => {
      const size = channel?.read();
      return size !== undefined && size.videoWidth > size.videoHeight;
    },
  });

  useEffect(() => {
    fullscreenToggleRef.current = fullscreen.toggle;
    return () => {
      if (fullscreenToggleRef.current === fullscreen.toggle) fullscreenToggleRef.current = null;
    };
  }, [fullscreen.toggle, fullscreenToggleRef]);

  useEffect(() => {
    onPseudoFullscreenChange(fullscreen.isPseudo);
  }, [fullscreen.isPseudo, onPseudoFullscreenChange]);

  return (
    <MediaControls
      mc={mc}
      frameRef={frameRef}
      durationHint={duration}
      fullscreen={fullscreen}
      isPseudoFullscreen={fullscreen.isPseudo}
      interactive
      onBoostingChange={setBoosting}
      settingsToggles={
        <>
          {channel && <PictureInPictureRow channel={channel} />}
          <NativeAutoplayToggle />
        </>
      }
      settingsExtra={
        captions.tracks.length > 1 ? (
          <SubtitleTrackOptions options={captions.tracks} selected={captions.selected} onSelect={captions.select} />
        ) : null
      }
    />
  );
}

function ShellVideoView({
  videoId,
  subtitles = [],
  duration,
  host,
}: {
  videoId: string;
  subtitles?: SubtitleInfo[];
  duration?: number | null;
  host: ShellMediaHostApi | null;
}) {
  const t = useTranslations("player");
  const frameRef = useRef<HTMLDivElement>(null);
  const fullscreenToggleRef = useRef<(() => void) | null>(null);
  const [pseudoFullscreen, setPseudoFullscreen] = useState(false);

  const captions = useShellCaptions(videoId, subtitles);
  const captionsRef = useRef(captions);
  captionsRef.current = captions;

  // Only the bound view can answer the controller: while none is bound, its
  // fullscreen and captions do nothing.
  useLayoutEffect(() => {
    if (!host) return;
    const binding: ShellViewBinding = {
      toggleFullscreen: () => fullscreenToggleRef.current?.(),
      getCaptions: () => captionsRef.current.get(),
      setCaptions: (enabled) => captionsRef.current.set(enabled),
    };
    host.view.current = binding;
    return () => {
      if (host.view.current === binding) host.view.current = null;
    };
  }, [host]);

  const mc = host?.controller ?? null;
  useShellSurface(frameRef, host?.channel ?? null);
  useVideoShortcuts(mc, fullscreenToggleRef);

  const handlePseudoFullscreen = useCallback((active: boolean) => setPseudoFullscreen(active), []);

  return (
    <div className="w-full">
      <div
        ref={frameRef}
        data-testid="player-frame"
        tabIndex={0}
        className={[
          "overflow-hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
          pseudoFullscreen ? "fixed inset-0 z-50 rounded-none" : "relative aspect-video w-full md:rounded-xl",
        ].join(" ")}
      >
        <CaptionLines mc={mc} captions={captions} />
        {host && (host.failed || host.waiting) && (
          <p
            role={host.failed ? "alert" : "status"}
            className="pointer-events-none absolute inset-x-0 top-1/2 z-10 -translate-y-1/2 text-center text-sm text-white"
          >
            {host.failed ? t("loadFailed") : t("buffering")}
          </p>
        )}
        <Controls
          mc={mc}
          channel={host?.channel ?? null}
          captions={captions}
          frameRef={frameRef}
          duration={duration}
          fullscreenToggleRef={fullscreenToggleRef}
          onPseudoFullscreenChange={handlePseudoFullscreen}
        />
      </div>
    </div>
  );
}

/** Below version 5 and outside a layer: the host and the view together, as before. */
function StandaloneShellVideoPlayer({
  videoId,
  subtitles,
  onEnded,
  autoPlay,
  initialTime,
  duration,
  title,
  subtitleText,
  onMediaController,
}: ShellVideoPlayerProps) {
  const registry = useShellMediaHostRegistry();
  return (
    <ShellMediaHostContext.Provider value={registry}>
      <ShellMediaHost
        fileId={videoId}
        kind="video"
        title={title ?? ""}
        artist={subtitleText ?? ""}
        initialTime={initialTime}
        autoPlay={autoPlay}
        onEnded={onEnded}
        onMediaController={onMediaController}
      />
      <ShellVideoView
        videoId={videoId}
        subtitles={subtitles}
        duration={duration}
        host={registry.host}
      />
    </ShellMediaHostContext.Provider>
  );
}

/**
 * The video player inside the iOS shell. The shell plays the file and shows the
 * picture behind the page, where this draws an empty frame; the controls,
 * captions and progress saving stay the page's own.
 */
export function ShellVideoPlayer(props: ShellVideoPlayerProps) {
  const store = usePlayerLayerStore();
  const inLayer = store !== null && shellKeepsSession();
  const host = useShellMediaHost(props.videoId);

  if (inLayer) {
    return (
      <ShellVideoView
        videoId={props.videoId}
        subtitles={props.subtitles}
        duration={props.duration}
        host={host}
      />
    );
  }
  return <StandaloneShellVideoPlayer {...props} />;
}
