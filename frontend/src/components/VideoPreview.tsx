"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { getStreamUrl } from "@/lib/api";

const HOVER_DELAY_MS = 200;

let globalMuted = true;
const muteListeners = new Set<(muted: boolean) => void>();
function setGlobalMuted(muted: boolean) {
  globalMuted = muted;
  for (const listener of muteListeners) {
    listener(muted);
  }
}

let activeStopFn: (() => void) | null = null;

interface VideoPreviewProps {
  fileId: string;
}

export function VideoPreview({ fileId }: VideoPreviewProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [muted, setMuted] = useState(globalMuted);
  const [hasError, setHasError] = useState(false);
  const [progress, setProgress] = useState(0);
  const [isSeeking, setIsSeeking] = useState(false);

  const activeRef = useRef(false);
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const listener = (m: boolean) => setMuted(m);
    muteListeners.add(listener);
    return () => { muteListeners.delete(listener); };
  }, []);

  const clearTimers = useCallback(() => {
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
  }, []);

  const stopPreview = useCallback(() => {
    activeRef.current = false;
    clearTimers();
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.removeAttribute("src");
      videoRef.current.load();
    }
    setIsPlaying(false);
    setIsReady(false);
  }, [clearTimers]);

  const startPreview = useCallback(() => {
    if (activeStopFn && activeStopFn !== stopPreview) {
      activeStopFn();
    }
    activeStopFn = stopPreview;
    activeRef.current = true;
    setHasError(false);

    hoverTimerRef.current = setTimeout(() => {
      if (!activeRef.current) return;
      setIsPlaying(true);
      setIsReady(false);
    }, HOVER_DELAY_MS);
  }, [stopPreview]);

  const handlePointerEnter = useCallback(
    (e: React.PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      startPreview();
    },
    [startPreview]
  );

  const handlePointerLeave = useCallback(() => {
    stopPreview();
    if (activeStopFn === stopPreview) activeStopFn = null;
  }, [stopPreview]);

  const handleMuteToggle = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setGlobalMuted(!globalMuted);
  }, []);

  const handleReady = useCallback(() => {
    setIsReady(true);
  }, []);

  const handleVideoError = useCallback(() => {
    setHasError(true);
    setIsPlaying(false);
    setIsReady(false);
  }, []);

  const handleTimeUpdate = useCallback(() => {
    const video = videoRef.current;
    if (video && video.duration && !isSeeking) {
      setProgress(video.currentTime / video.duration);
    }
  }, [isSeeking]);

  const handleSeek = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const video = videoRef.current;
    if (!video || !video.duration) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    video.currentTime = ratio * video.duration;
    setProgress(ratio);
  }, []);

  const seekCleanupRef = useRef<(() => void) | null>(null);

  const handleSeekStart = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsSeeking(true);
    handleSeek(e);

    const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
    const onMove = (ev: MouseEvent) => {
      const video = videoRef.current;
      if (!video || !video.duration) return;
      const ratio = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
      video.currentTime = ratio * video.duration;
      setProgress(ratio);
    };
    const cleanup = () => {
      setIsSeeking(false);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", cleanup);
      seekCleanupRef.current = null;
    };
    seekCleanupRef.current = cleanup;
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", cleanup);
  }, [handleSeek]);

  useEffect(() => {
    return () => {
      clearTimers();
      seekCleanupRef.current?.();
      if (activeStopFn === stopPreview) activeStopFn = null;
    };
  }, [clearTimers, stopPreview]);

  if (hasError) {
    return (
      <div
        className="absolute inset-0"
        onPointerEnter={handlePointerEnter}
        onPointerLeave={handlePointerLeave}
      />
    );
  }

  return (
    <div
      className="absolute inset-0"
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
      data-testid="video-preview-container"
    >
      {isPlaying && (
        <>
          <video
            ref={videoRef}
            className={`absolute inset-0 z-[1] h-full w-full object-cover ${isReady ? "opacity-100" : "opacity-0"}`}
            src={getStreamUrl(fileId)}
            muted={muted}
            autoPlay
            playsInline
            onTimeUpdate={handleTimeUpdate}
            onPlaying={handleReady}
            onLoadedData={handleReady}
            onError={handleVideoError}
            data-testid="video-preview-player"
          />
          {isReady && (
            <>
              <button
                onClick={handleMuteToggle}
                className="absolute top-2 right-2 z-[2] rounded-full bg-black/60 p-1.5 text-white transition-opacity hover:bg-black/80"
                aria-label={muted ? "Unmute" : "Mute"}
              >
                {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
              </button>
              <div
                className="absolute bottom-0 left-0 right-0 z-[2] h-8 cursor-pointer group/seek"
                onMouseDown={handleSeekStart}
                onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}
              >
                <div className="absolute bottom-1.5 left-1 right-1 h-[3px] rounded-full bg-white/30 transition-[height] group-hover-only/seek:h-1.5">
                  <div
                    className="h-full rounded-full bg-accent"
                    style={{ width: `${progress * 100}%` }}
                  />
                </div>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
