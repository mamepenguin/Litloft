"use client";

import { useTranslations } from "next-intl";
import { thumbnailSrc } from "@/lib/api";
import { formatDuration } from "@/lib/format";
import { filenameToTitle } from "@/lib/filenameTitle";
import { collectMatchTimestamps } from "@/lib/matchTimestamps";
import { MATCH_BADGE_STYLES, matchBadgeLabels } from "@/lib/matchBadges";
import type { FileItemWithMatch, MatchMeta } from "@/types";

function selectActiveBadgeKeys(meta: MatchMeta | undefined): string[] {
  if (!meta) return [];
  const keys: string[] = [];
  // filename and metadata are semantically close — collapse to one.
  if (meta.filename) keys.push("filename");
  else if (meta.metadata) keys.push("metadata");
  if (meta.path) keys.push("path");
  if (meta.transcript && meta.transcript.length > 0) keys.push("transcript");
  if (meta.clip_thumbnail) keys.push("clip_thumbnail");
  if (meta.clip && meta.clip.length > 0) keys.push("clip");
  if (meta.content) keys.push("content");
  if (meta.retrieval_keywords) keys.push("retrieval_keywords");
  return keys;
}

/**
 * The comparison goes through `filenameToTitle` rather than through the
 * stem: `kyoto.mp4` is titled "Kyoto", so comparing stems answers "no" for
 * every filename that starts with a lower-case letter.
 */
function secondLine(file: FileItemWithMatch): string | null {
  const folder = file.folder_path ? `${file.folder_path}/` : "";
  // The exact match is the row built without a file record, titled with
  // the raw filename, extension and all.
  const saysNothingNew =
    file.filename === file.title || filenameToTitle(file.filename) === file.title;
  return saysNothingNew ? folder || null : `${folder}${file.filename}`;
}

interface Props {
  file: FileItemWithMatch;
  onSelect: (url: string) => void;
  isSelected?: boolean;
}

export function MergedResultItem({ file, onSelect, isSelected = false }: Props) {
  const t = useTranslations("search");
  const meta = file.match_meta;

  const labels = matchBadgeLabels(t);

  const badgeKeys = selectActiveBadgeKeys(meta);
  const { shown: timestamps, overflow } = collectMatchTimestamps(meta);
  const matchedPages = meta?.matched_pages ?? [];
  const matchedSections = meta?.matched_sections ?? [];
  const subtitle = secondLine(file);

  return (
    <button
      type="button"
      data-testid="merged-result-item"
      data-file-id={file.id}
      onClick={() => onSelect(`/files/${file.id}`)}
      className={`flex w-full items-start gap-3 px-4 py-2.5 text-left transition-colors ${isSelected ? "bg-bg-elevated" : "hover:bg-bg-elevated"}`}
    >
      <img
        src={thumbnailSrc(file)}
        alt=""
        className="h-10 w-16 flex-shrink-0 rounded-lg bg-bg-elevated object-cover"
        onError={(e) => {
          e.currentTarget.style.display = "none";
        }}
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm text-text-primary">{file.title}</p>
        {subtitle && (
          <p className="truncate text-xs text-text-muted">{subtitle}</p>
        )}
        {badgeKeys.length > 0 && (
          <div className="mt-0.5 flex flex-wrap items-center gap-1">
            {badgeKeys.map((key) => (
              <span
                key={key}
                className={`inline-flex rounded-lg px-1.5 py-0.5 text-[10px] font-medium ${MATCH_BADGE_STYLES[key]}`}
              >
                {labels[key]}
              </span>
            ))}
          </div>
        )}
        {timestamps.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-0.5">
            {timestamps.map((ts) => (
              <span
                key={`${ts.kind}-${ts.seconds}`}
                role="button"
                tabIndex={0}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelect(`/files/${file.id}?t=${Math.floor(ts.seconds)}`);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.stopPropagation();
                    e.preventDefault();
                    onSelect(`/files/${file.id}?t=${Math.floor(ts.seconds)}`);
                  }
                }}
                data-testid="match-timestamp-pill"
                className="cursor-pointer rounded-lg px-1.5 py-0.5 text-[10px] font-medium text-text-muted transition-colors hover:bg-accent/10"
              >
                {formatDuration(ts.seconds)}
              </span>
            ))}
            {overflow > 0 && (
              <span className="px-1.5 py-0.5 text-[10px] text-text-muted">
                +{overflow}
              </span>
            )}
          </div>
        )}
        {matchedPages.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-0.5">
            {matchedPages.map((page) => (
              <span
                key={page}
                role="button"
                tabIndex={0}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelect(`/files/${file.id}?page=${page}`);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.stopPropagation();
                    e.preventDefault();
                    onSelect(`/files/${file.id}?page=${page}`);
                  }
                }}
                data-testid="match-page-pill"
                className="cursor-pointer rounded-lg px-1.5 py-0.5 text-[10px] font-medium text-text-muted transition-colors hover:bg-accent/10"
              >
                {t("matchedPages", { pages: page })}
              </span>
            ))}
          </div>
        )}
        {matchedSections.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-0.5">
            {matchedSections.map(({ section, title }) => (
              <span
                key={section}
                role="button"
                tabIndex={0}
                title={title ?? undefined}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelect(`/files/${file.id}?section=${section}`);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.stopPropagation();
                    e.preventDefault();
                    onSelect(`/files/${file.id}?section=${section}`);
                  }
                }}
                data-testid="match-section-pill"
                className="max-w-[12rem] cursor-pointer truncate rounded-lg px-1.5 py-0.5 text-[10px] font-medium text-text-muted transition-colors hover:bg-accent/10"
              >
                {title ?? t("matchedSectionNumber", { section })}
              </span>
            ))}
          </div>
        )}
      </div>
    </button>
  );
}
