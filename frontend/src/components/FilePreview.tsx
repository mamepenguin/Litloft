"use client";

import {
  lazy,
  Suspense,
  useCallback,
  useRef,
  type Ref,
} from "react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { FileQuestion } from "lucide-react";
import type { FileItem } from "@/types";
import { getDownloadUrl } from "@/lib/api";
import { VideoPlayer } from "./VideoPlayer";
import { AudioPlayer } from "./AudioPlayer";
import { TextPreview, isTextPreviewable } from "./TextPreview";
import { MarkdownFileViewer } from "./MarkdownPreview";
import { HtmlPreview } from "./HtmlPreview";
import { ArchivePreview } from "./ArchivePreview";
import { EmptyState } from "@/components/EmptyState";
import { OfficeExcerpt } from "./OfficeExcerpt";
import { OfficePreview } from "./office/OfficePreview";
import { officeViewerFor } from "@/lib/officeFiles";
import LoftPlayer from "./loft/LoftPlayer";
import { PlayerSlot, usePlayerSessionBlocks } from "./player/layer";
import { formatFileSize } from "@/lib/format";
import { getStreamUrl, getThumbnailUrl, thumbnailSrc } from "@/lib/api";
import { playerKind } from "@/lib/playerKind";
import type { MediaController } from "@/lib/mediaController";
import type { DocumentCaptureController } from "@/lib/documentCapture";
import type { DocumentController } from "@/lib/documentController";
import type { PdfController } from "@/lib/pdfController";
import type { ArchiveController } from "@/lib/archiveController";
import { ImageCanvas } from "./ImageCanvas";
import { useFillHeight } from "@/hooks/useFillHeight";

/**
 * `react-pdf` pulls in `pdfjs-dist`, which touches `DOMMatrix` while its
 * module body evaluates. Node has no `DOMMatrix`, so a static import made
 * every `/drive/*` route throw during SSR and return HTTP 500.
 */
// The reader document holds foliate; this side only fetches and posts, but it
// is kept out of the first page load with the other document viewers.
const EpubPreview = dynamic(
  () => import("./epub/EpubPreview").then((m) => m.EpubPreview),
  { ssr: false },
);

const PdfPreview = lazy(async () => {
  const mod = await import("./PdfPreview");
  return { default: mod.PdfPreview };
});

function PdfPlaceholder({ fillCanvas }: { fillCanvas?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const fillHeight = useFillHeight(ref);
  return (
    <div
      ref={ref}
      data-viewer-frame
      className={`w-full overflow-hidden rounded-xl bg-bg-elevated ${
        fillCanvas ? "flex min-h-0 flex-col" : "h-[80vh]"
      }`}
      style={fillCanvas ? { height: fillHeight ?? 0 } : undefined}
      aria-hidden="true"
    />
  );
}

interface FilePreviewProps {
  file: FileItem;
  onEnded?: () => void;
  autoPlay?: boolean;
  videoRef?: Ref<HTMLVideoElement>;
  initialTime?: number;
  initialPage?: number;
  /** 1-based EPUB section number from `?section=`. */
  initialSection?: number;
  highlight?: string;
  /**
   * Stable identity is the caller's responsibility (use a setState
   * setter or a useCallback).
   */
  onMediaController?: (mc: MediaController | null) => void;
  onDocumentCaptureController?: (
    controller: DocumentCaptureController | null,
  ) => void;
  onPdfController?: (controller: PdfController | null) => void;
  onArchiveController?: (controller: ArchiveController | null) => void;
  onDocumentController?: (controller: DocumentController | null) => void;
  markdownReloadKey?: number;
  onMarkdownTagsSaved?: (tags: string[]) => void;
  /** The viewer takes the file page's canvas height. */
  fillCanvas?: boolean;
}

export function FilePreview({
  file,
  onEnded,
  autoPlay,
  videoRef,
  initialTime,
  initialPage,
  initialSection,
  highlight,
  onMediaController,
  onDocumentCaptureController,
  onPdfController,
  onArchiveController,
  onDocumentController,
  markdownReloadKey,
  onMarkdownTagsSaved,
  fillCanvas,
}: FilePreviewProps) {
  const t = useTranslations("file");
  const tc = useTranslations("common");
  const relayMc = useCallback(
    (mc: MediaController | null) => {
      onMediaController?.(mc);
    },
    [onMediaController],
  );

  const kind = playerKind(file);
  const posterUrl = file.has_thumbnail ? thumbnailSrc(file) : undefined;
  // A player kept alive from another file owns the only player until its
  // session is gone; an audio player may not read its progress before that.
  const blockedBySession = usePlayerSessionBlocks(file.id);

  if (kind === "loft") {
    return (
      <div className="-mx-4 -mt-4 bg-black md:mx-0 md:mt-0">
        <PlayerSlot
          fileId={file.id}
          kind="loft"
          initialTime={initialTime}
          drive={file.drive}
          folderPath={file.folder_path}
          title={file.title || file.filename}
          onMediaController={relayMc}
          onEnded={onEnded}
        >
          <LoftPlayer
            fileId={file.id}
            onMediaController={relayMc}
            initialTime={initialTime}
            durationHint={file.duration}
            posterUrl={posterUrl}
            onEnded={onEnded}
            mediaSessionMetadata={{
              title: file.title || file.filename,
              artist: file.folder_path || file.drive,
              artwork: [{ src: getThumbnailUrl(file.id) }],
            }}
          />
        </PlayerSlot>
      </div>
    );
  }

  if (kind === "video") {
    return (
      <div className="-mx-4 -mt-4 bg-black md:mx-0 md:mt-0">
        <PlayerSlot
          fileId={file.id}
          kind="video"
          initialTime={initialTime}
          autoPlay={autoPlay}
          drive={file.drive}
          folderPath={file.folder_path}
          title={file.title || file.filename}
          onMediaController={relayMc}
          onEnded={onEnded}
          videoRef={videoRef}
        >
          <VideoPlayer
            ref={videoRef}
            videoId={file.id}
            subtitles={file.subtitles}
            onEnded={onEnded}
            autoPlay={autoPlay}
            initialTime={initialTime}
            duration={file.duration}
            posterUrl={posterUrl}
            title={file.title || file.filename}
            subtitleText={file.folder_path || file.drive}
            onMediaController={relayMc}
          />
        </PlayerSlot>
      </div>
    );
  }

  if (file.file_type === "image") {
    return <ImageCanvas file={file} />;
  }

  if (kind === "audio") {
    if (blockedBySession) return null;
    return (
      <AudioPlayer
        file={file}
        onEnded={onEnded}
        autoPlay={autoPlay}
        onMediaController={onMediaController}
      />
    );
  }

  if (file.mime_type === "text/markdown") {
    return (
      <MarkdownFileViewer
        fileId={file.id}
        editable={{
          mime_type: file.mime_type,
          filename: file.filename,
          drive: file.drive,
          folder_path: file.folder_path,
        }}
        externalReloadKey={markdownReloadKey}
        onTagsSaved={onMarkdownTagsSaved}
        highlight={highlight}
        onDocumentCaptureController={onDocumentCaptureController}
      />
    );
  }

  if (file.mime_type === "text/html") {
    return <HtmlPreview fileId={file.id} />;
  }

  if (file.mime_type === "application/pdf") {
    if (typeof window === "undefined") {
      return <PdfPlaceholder fillCanvas={fillCanvas} />;
    }
    return (
      <Suspense fallback={<PdfPlaceholder fillCanvas={fillCanvas} />}>
        <PdfPreview
          fileId={file.id}
          title={file.title || file.filename}
          initialPage={initialPage}
          onDocumentCaptureController={onDocumentCaptureController}
          onPdfController={onPdfController}
          onDocumentController={onDocumentController}
          fillCanvas={fillCanvas}
          documentSlotProps={{
            fileId: file.id,
            drive: file.drive,
            filename: file.filename,
            fileType: file.file_type,
          }}
        />
      </Suspense>
    );
  }

  if (file.mime_type === "application/epub+zip") {
    // The reader opens once per mount, so a new section needs a new one.
    return (
      <EpubPreview
        key={`${file.id}:${initialSection ?? ""}`}
        file={file}
        initialSection={initialSection}
        onDocumentController={onDocumentController}
      />
    );
  }

  if (file.file_type === "archive") {
    return (
      <ArchivePreview
        fileId={file.id}
        onArchiveController={onArchiveController}
        fillCanvas={fillCanvas}
      />
    );
  }

  if (isTextPreviewable(file.mime_type, file.filename)) {
    return (
      <TextPreview
        fileId={file.id}
        fileSize={file.file_size}
        filename={file.filename}
        highlight={highlight}
        onDocumentCaptureController={onDocumentCaptureController}
      />
    );
  }

  const officeViewer = officeViewerFor(file);
  if (officeViewer) {
    return (
      <OfficePreview
        file={file}
        viewer={officeViewer}
        fillCanvas={fillCanvas}
      />
    );
  }

  return (
    <div className="w-full rounded-xl bg-bg-card">
      <EmptyState
        icon={FileQuestion}
        title={t("noPreview")}
        description={`${file.filename} · ${formatFileSize(file.file_size)}`}
        primaryAction={{ label: tc("download"), href: getDownloadUrl(file.id), download: true }}
        secondaryActions={[{ label: t("openInNewTab"), href: getStreamUrl(file.id), newTab: true }]}
      />
      <OfficeExcerpt
        fileId={file.id}
        mimeType={file.mime_type}
        fileSize={file.file_size}
        missing={file.missing_since !== null}
      />
    </div>
  );
}
