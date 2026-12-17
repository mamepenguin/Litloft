import { useRelativeDate } from "@/hooks/useRelativeDate";
import { memo, type ReactNode } from "react";
import type { FileItem, WatchProgress, WatchedRange } from "@/types";
import { formatDuration } from "@/lib/format";
import { thumbnailSrc } from "@/lib/api";
import { useFileCardLink } from "@/hooks/useFileCardLink";
import { CardProgress } from "./CardProgress";
import { useClipboard } from "./ClipboardProvider";
import { FavoriteButton } from "./FavoriteButton";
import { TagList } from "./TagList";
import { FileTypeIcon } from "./FileTypeIcon";
import { VideoPreview } from "./VideoPreview";
import { TextThumbnail } from "./TextThumbnail";
import { hasKnownLength, primaryMetaText } from "@/lib/primaryMeta";
import { hasThumbnail, showsTextExcerpt } from "@/lib/textExcerpt";

const HEART_HIDE =
  "opacity-0 group-hover-only:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100";

function FileCardImpl({
  file,
  onFavoriteToggle,
  onContextMenu,
  onTouchStart,
  onTouchEnd,
  onTouchMove,
  selectable,
  selected,
  onSelect,
  onMetaSelect,
  onShiftSelect,
  sortQuery,
  appCardMenu = false,
  showExtensionBadge = true,
  draggable,
  isDragging,
  onDragStart,
  onDragEnd,
  watchProgress,
  watchedRanges,
  matchOverlay,
}: {
  file: FileItem;
  onFavoriteToggle?: (file: FileItem) => void;
  onContextMenu?: (e: React.MouseEvent, file: FileItem) => void;
  onTouchStart?: (e: React.TouchEvent, file: FileItem) => void;
  onTouchEnd?: (e: React.TouchEvent) => void;
  onTouchMove?: (e: React.TouchEvent) => void;
  selectable?: boolean;
  selected?: boolean;
  onSelect?: (id: string) => void;
  onMetaSelect?: (id: string) => void;
  onShiftSelect?: (id: string) => void;
  sortQuery?: string;
  /** The app card menu's press: no text selection on the card. */
  appCardMenu?: boolean;
  /**
   * Resolved once by the grid and handed down as a plain boolean. Defaults
   * to drawing it: the drive-home rows render cards directly and are mixed
   * by construction.
   */
  showExtensionBadge?: boolean;
  draggable?: boolean;
  isDragging?: boolean;
  onDragStart?: (e: React.DragEvent, file: FileItem) => void;
  onDragEnd?: (e: React.DragEvent) => void;
  watchProgress?: WatchProgress;
  watchedRanges?: WatchedRange[];
  matchOverlay?: ReactNode;
}) {
  const formatRelativeDate = useRelativeDate();
  const clipboard = useClipboard();
  const primaryText = primaryMetaText(file);
  const isCutFile = clipboard.isCut(file.id);
  const { Wrapper, wrapperProps } = useFileCardLink({
    file,
    selectable,
    onSelect,
    onMetaSelect,
    onShiftSelect,
    sortQuery,
  });
  const drawsThumbnail = hasThumbnail(file);
  const drawsExcerpt = showsTextExcerpt(file);

  return (
    <div
      className={`relative${isDragging ? " opacity-40" : ""}${isCutFile ? " opacity-50" : ""}${draggable ? " select-none" : ""}`}
      draggable={draggable}
      onDragStart={onDragStart ? (e) => onDragStart(e, file) : undefined}
      onDragEnd={onDragEnd}
    >
      {selectable && (
        <div
          className="absolute top-2 left-2 z-10 opacity-100 transition-opacity"
        >
          <div
            className={`flex h-5 w-5 items-center justify-center rounded-lg border-2 transition-colors pointer-events-none ${
              selected
                ? "border-accent bg-accent text-white"
                : "border-text-muted/50 bg-black/40"
            }`}
            aria-hidden
          >
            {selected && (
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                <path d="M2 6L5 9L10 3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            )}
          </div>
        </div>
      )}
      <Wrapper
        {...wrapperProps as any}
        className={`group block rounded-2xl overflow-hidden shadow-card transition-colors duration-200 ease-out ${
          selectable
            ? "cursor-pointer select-none"
            : appCardMenu
              ? "select-none [-webkit-touch-callout:none]"
              : ""
        } ${selected ? "ring-2 ring-accent" : ""}`}
        onContextMenu={selectable || !onContextMenu ? undefined : (e: React.MouseEvent) => onContextMenu(e, file)}
        onTouchStart={selectable || !onTouchStart ? undefined : (e: React.TouchEvent) => onTouchStart(e, file)}
        onTouchEnd={selectable ? undefined : onTouchEnd}
        onTouchMove={selectable ? undefined : onTouchMove}
      >
        <div
          data-file-thumb=""
          className="relative aspect-video bg-bg-elevated rounded-2xl overflow-hidden"
        >
          {drawsThumbnail ? (
            <img
              src={thumbnailSrc(file)}
              alt={file.title}
              className="h-full w-full object-cover"
              loading="lazy"
              draggable="false"
            />
          ) : drawsExcerpt ? (
            <TextThumbnail file={file} />
          ) : (
            <div className="flex h-full w-full items-center justify-center">
              <FileTypeIcon fileType={file.file_type} size={48} className="text-text-muted" />
            </div>
          )}
          <span
            aria-hidden="true"
            className="picture-card-press-layer pointer-events-none absolute inset-0 opacity-0 group-active:opacity-100"
          />
          {file.file_type === "video" && (
            <VideoPreview fileId={file.id} />
          )}
          {hasKnownLength(file) && (
            <span className="absolute bottom-2 right-2 rounded-lg bg-black/70 px-1.5 py-0.5 text-xs font-medium text-white">
              {formatDuration(file.duration)}
            </span>
          )}
          {showExtensionBadge && file.file_type !== "video" && file.file_type !== "audio" && file.filename.includes(".") && (
            <span className="absolute bottom-2 right-2 rounded-lg bg-black/70 px-1.5 py-0.5 text-[10px] font-medium uppercase text-white">
              {file.filename.split(".").pop()}
            </span>
          )}
          {onFavoriteToggle && (
            <div className={`absolute top-2 right-2 ${file.is_favorite ? "opacity-100" : HEART_HIDE} transition-opacity`}>
              <FavoriteButton
                fileId={file.id}
                isFavorite={file.is_favorite}
                onToggle={onFavoriteToggle}
                entityName={file.title}
              />
            </div>
          )}
          {watchProgress && watchProgress.duration > 0 && (
            <CardProgress
              position={watchProgress.position}
              duration={watchProgress.duration}
              ranges={watchedRanges}
              trackClassName="h-[3px] bg-white/20"
              fillClassName="bg-accent"
            />
          )}
        </div>
        <div className="p-3">
          <span className="line-clamp-2 text-sm font-semibold text-text-primary">
            {file.title}
          </span>
          <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-text-muted">
            {primaryText !== null && (
              <>
                <span className="tabular-nums">{primaryText}</span>
                <span className="opacity-40">·</span>
              </>
            )}
            <span className="tabular-nums">{formatRelativeDate(file.created_at)}</span>
            {file.tags.length > 0 && (
              <>
                <span className="opacity-40">·</span>
                <TagList tags={file.tags} maxVisible={2} />
              </>
            )}
          </div>
          {matchOverlay && (
            <div
              className="mt-2 border-t border-bg-border pt-2"
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => e.stopPropagation()}
              role="presentation"
            >
              {matchOverlay}
            </div>
          )}
        </div>
      </Wrapper>
    </div>
  );
}

/**
 * Memoized. Every prop must therefore be either a per-file primitive or
 * a referentially stable callback — a predicate like
 * `isSelected: (id) => boolean` or a `string[]` of dragged ids defeats
 * this entirely, because its identity changes whenever the selection or
 * drag state changes and so every card's props change with it.
 */
export const FileCard = memo(FileCardImpl);
