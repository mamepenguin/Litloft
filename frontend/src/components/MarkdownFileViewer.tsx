"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import {
  getStreamUrl,
  getWikiResolutions,
  type WikiResolveResult,
} from "@/lib/api";
import { MarkdownPreview, loftImageIdsInMarkdown } from "@/components/MarkdownPreview";
import {
  readLoftImageSize,
  requestLoftImageSizes,
} from "@/lib/loftImageSizes";
import { FindTextBodyProvider } from "@/components/FileDetail/find/FindContext";
import { TextScrollFileIdContext } from "@/lib/textScrollProgress";
import { HighlightFileContext } from "@/lib/highlightStore";
import type { DocumentCaptureController } from "@/lib/documentCapture";

const LOFT_SIZE_WAIT_MS = 800;

/**
 * The resolutions fetch is intentionally decoupled from the body fetch —
 * the preview renders immediately with the body and links flip from
 * the pessimistic "unresolved" default to their real state once the
 * resolutions request returns.
 */
export function MarkdownFileViewer({
  fileId,
  editable,
  externalReloadKey,
  onTagsSaved,
  highlight,
  onDocumentCaptureController,
}: {
  fileId: string;
  editable?: {
    mime_type: string;
    filename: string;
    drive: string;
    folder_path: string;
  };
  externalReloadKey?: number;
  /**
   * The parent is responsible for bumping ``externalReloadKey`` and
   * refreshing any sibling state.
   */
  onTagsSaved?: (tags: string[]) => void;
  highlight?: string;
  onDocumentCaptureController?: (
    controller: DocumentCaptureController | null,
  ) => void;
}) {
  const t = useTranslations("text");
  const [source, setSource] = useState<string | null>(null);
  const [sourceFileId, setSourceFileId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [wikiResolution, setWikiResolution] = useState<
    Record<string, WikiResolveResult> | undefined
  >(undefined);

  useEffect(() => {
    let cancelled = false;
    async function waitForLoftImageSizes(text: string) {
      const unknown = loftImageIdsInMarkdown(text).filter(
        (id) => readLoftImageSize(id) === undefined,
      );
      if (unknown.length === 0) return;
      await new Promise<void>((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve();
        };
        const timer = setTimeout(finish, LOFT_SIZE_WAIT_MS);
        requestLoftImageSizes(unknown).then(finish, finish);
      });
    }
    fetch(getStreamUrl(fileId), { credentials: "include" })
      .then((res) => {
        if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
        return res.text();
      })
      .then(async (text) => {
        if (cancelled) return;
        await waitForLoftImageSizes(text);
        if (cancelled) return;
        setSource(text);
        setSourceFileId(fileId);
      })
      .catch((err) => {
        if (!cancelled)
          setError(err instanceof Error ? err.message : "Failed to load");
      });
    return () => {
      cancelled = true;
    };
  }, [fileId, externalReloadKey]);

  useEffect(() => {
    let cancelled = false;
    setWikiResolution(undefined);
    getWikiResolutions(fileId)
      .then((map) => {
        if (!cancelled) setWikiResolution(map);
      })
      .catch(() => {
        if (!cancelled) setWikiResolution(undefined);
      });
    return () => {
      cancelled = true;
    };
  }, [fileId, externalReloadKey]);

  if (error) {
    return (
      <div className="flex w-full items-center justify-center rounded-xl bg-bg-card py-16">
        <p className="text-sm text-danger">{t("loadFailed", { error })}</p>
      </div>
    );
  }

  if (source === null) {
    return (
      <div className="flex w-full items-center justify-center rounded-xl bg-bg-card py-16">
        <p className="text-sm text-text-muted">{t("loading")}</p>
      </div>
    );
  }

  const edit = editable
    ? {
        id: fileId,
        mime_type: editable.mime_type,
        filename: editable.filename,
        drive: editable.drive,
        folder_path: editable.folder_path,
      }
    : undefined;

  return (
    <TextScrollFileIdContext.Provider
      value={error === null && sourceFileId === fileId ? fileId : null}
    >
      <HighlightFileContext.Provider
        value={error === null && sourceFileId === fileId ? fileId : null}
      >
        <FindTextBodyProvider>
          <MarkdownPreview
            source={source}
            editable={edit}
            onTagsSaved={onTagsSaved}
            highlight={highlight}
            wikiResolution={wikiResolution}
            onDocumentCaptureController={onDocumentCaptureController}
          />
        </FindTextBodyProvider>
      </HighlightFileContext.Provider>
    </TextScrollFileIdContext.Provider>
  );
}
