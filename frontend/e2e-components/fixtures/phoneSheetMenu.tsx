import {
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import { NextIntlClientProvider } from "next-intl";
import { Sparkles } from "lucide-react";

import { AddonSlotsProvider } from "@/components/AddonSlotsProvider";
import { ClipboardProvider } from "@/components/ClipboardProvider";
import { CurrentDriveProvider } from "@/components/CurrentDriveProvider";
import { FileDetailContent } from "@/components/FileDetailContent";
import { FileActionRow } from "@/components/FileDetail/FileActionRow";
import { FileMetaBlock } from "@/components/FileDetail/FileMetaBlock";
import {
  MobileInspectorSheet,
  SHEET_STATE_FULL,
  SHEET_STATE_HALF,
  SHEET_STATE_PEEK,
  type SheetState,
} from "@/components/MobileInspectorSheet";
import { PlayerLayerProvider } from "@/components/player/layer";
import { ShortcutsProvider } from "@/components/ShortcutsProvider";
import { SidebarProvider } from "@/components/SidebarProvider";
import { ToastProvider } from "@/components/ToastProvider";
import { useOfferFileAiAction } from "@/lib/fileAiActions";
import { seedFiles } from "@/lib/fileSeed";
import { halfSnapUnderPlayer } from "@/lib/sheetSnap";
import type { FileItem } from "@/types";
import enMessages from "@/messages-core/en.json";

import intelligenceEn from "../../src/addons/intelligence/messages/en.json";
import { deepMerge, type Messages, WEBM_BASE64 } from "./inspectorResponsive";

const QUERY = new URLSearchParams(location.search);
const DRIVE = "fixture";
const AI_OFFERS = Number(QUERY.get("ai") ?? 0);

const MESSAGES =
  AI_OFFERS > 0
    ? (deepMerge(
        enMessages as unknown as Messages,
        intelligenceEn as unknown as Messages,
      ) as unknown as typeof enMessages)
    : enMessages;

/** Stands in for the sections that offer a file's AI jobs. The first is running. */
function AiOffer({ fileId, index }: { fileId: string; index: number }): null {
  useOfferFileAiAction({
    fileId,
    id: `fixture.offer-${index}`,
    label: `AI action ${index + 1}`,
    icon: Sparkles,
    order: index,
    active: true,
    busy: index === 0,
    run: () => {
      document.body.dataset.aiRan = String(index + 1);
    },
  });
  return null;
}

function fileJson(overrides: Partial<FileItem> & { id: string }): FileItem {
  return {
    filename: `${overrides.id}.bin`,
    title: overrides.id,
    description: "",
    drive: DRIVE,
    folder_path: "Videos",
    file_type: "video",
    mime_type: "video/mp4",
    thumbnail_url: "",
    has_thumbnail: false,
    file_size: 4096,
    duration: 60,
    image_width: null,
    image_height: null,
    liked_at: null,
    is_favorite: false,
    tags: [],
    subtitles: [],
    deleted_at: null,
    missing_since: null,
    trust_tier: "verified",
    trust_reviewed_at: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  } as FileItem;
}

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function Providers({ children }: { children: ReactNode }): ReactElement {
  return (
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <ToastProvider>
        <CurrentDriveProvider>
          <SidebarProvider>
            <ShortcutsProvider>
              <AddonSlotsProvider>
                <ClipboardProvider>
                  <PlayerLayerProvider>{children}</PlayerLayerProvider>
                </ClipboardProvider>
              </AddonSlotsProvider>
            </ShortcutsProvider>
          </SidebarProvider>
        </CurrentDriveProvider>
      </ToastProvider>
    </NextIntlClientProvider>
  );
}

const SHEET_FILE = fileJson({
  id: "phonesheet01",
  filename: "clip.mp4",
  title: "Phone sheet clip",
  description: "A short description.",
});

let sheetFetchInstalled = false;

function installSheetFetch(): void {
  if (sheetFetchInstalled) return;
  sheetFetchInstalled = true;
  const nativeFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const path = url.split("?")[0];
    const method = (init?.method ?? "GET").toUpperCase();
    if (path.endsWith("/api/addons/status")) {
      return Promise.resolve(
        json({
          addons: {
            intelligence: { label: "Intelligence", icon: "sparkles" },
          },
          slots: {
            "file-actions-menu": [
              {
                id: "fixture-actions-menu",
                label: "Fixture actions",
                priority: 10,
                addonName: "intelligence",
              },
            ],
            ...(AI_OFFERS > 0 && {
              "file-detail-actions": [
                {
                  id: "fixture-ai-actions",
                  label: "AI",
                  priority: 10,
                  addonName: "intelligence",
                },
              ],
            }),
          },
        }),
      );
    }
    if (path.includes("/addon-policies")) {
      return Promise.resolve(json({ addons: {} }));
    }
    if (path.includes("/folders")) {
      return Promise.resolve(json([]));
    }
    const fileMatch = path.match(/\/api\/files\/([^/]+)(\/.*)?$/);
    if (fileMatch) {
      const rest = fileMatch[2] ?? "";
      if (rest === "/move" && QUERY.get("refusal") === "subtitle") {
        return Promise.resolve(
          json(
            {
              detail: {
                code: "subtitle_name_taken",
                names: ["holidays/2026/Fixture clip with a long name.en.vtt"],
              },
            },
            409,
          ),
        );
      }
      if (rest === "/rename" || rest === "/move" || (rest === "" && method === "DELETE")) {
        return Promise.resolve(json({ detail: "boom" }, 500));
      }
      if (rest === "" && method === "GET") {
        return Promise.resolve(json(SHEET_FILE));
      }
      return Promise.resolve(new Response(null, { status: 204 }));
    }
    if (path.endsWith("/api/drives")) return Promise.resolve(json([]));
    if (path.includes("/file_active_summary/")) {
      return Promise.resolve(json({ has_active_summary: false }));
    }
    return nativeFetch(input, init);
  };
}

function PhoneSheetArrangement(): ReactElement {
  installSheetFetch();
  const stateParam = QUERY.get("state");
  const initial: SheetState =
    stateParam === "half"
      ? SHEET_STATE_HALF
      : stateParam === "full"
        ? SHEET_STATE_FULL
        : SHEET_STATE_PEEK;
  const withPlayer = QUERY.get("player") !== "0";
  const editingInitially = QUERY.get("editing") === "1";
  const longContent = QUERY.get("content") !== "short";

  const [state, setState] = useState<SheetState>(initial);
  const [file, setFile] = useState<FileItem>(SHEET_FILE);
  const [editing, setEditing] = useState(editingInitially);
  const [editTitle, setEditTitle] = useState(SHEET_FILE.title);
  const [editDesc, setEditDesc] = useState(SHEET_FILE.description);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const addonSlotProps = useMemo(
    () => ({ fileId: file.id, drive: file.drive }),
    [file.id, file.drive],
  );

  const halfSnap = useMemo(() => {
    if (!withPlayer) return 0.5;
    return (
      halfSnapUnderPlayer({
        viewportHeight: window.innerHeight,
        playerBottom: 80 + 220,
      }) ?? 0.5
    );
  }, [withPlayer]);

  const actionRow = (compact: boolean) => (
    <FileActionRow
      file={file}
      onFileChange={setFile}
      onRefetch={() => {}}
      onStartEdit={() => setEditing(true)}
      videoRef={videoRef}
      addonSlotProps={addonSlotProps}
      compact={compact}
    />
  );

  return (
    <Providers>
      <div id="page" className="relative min-h-full bg-bg-primary">
        <div
          id="page-header"
          className="relative flex h-20 items-start gap-2 px-3 pt-2"
        >
          <a id="page-link" href="#page-link-clicked" className="text-sm text-accent">
            page link
          </a>
          <button
            type="button"
            id="page-button"
            data-clicks="0"
            onClick={(event) => {
              const el = event.currentTarget;
              el.dataset.clicks = String(Number(el.dataset.clicks) + 1);
            }}
            className="rounded-lg bg-bg-elevated px-2 py-1 text-sm"
          >
            page button
          </button>
        </div>
        <a
          id="mini-player"
          href="#mini-player-clicked"
          className="fixed right-3 top-2 z-10 rounded-lg bg-bg-card px-2 py-1 text-xs shadow"
        >
          mini player
        </a>
        {withPlayer && <div id="player" className="h-[220px] bg-black" />}
        <div className="h-[1200px]" aria-hidden="true" />
      </div>
      {Array.from({ length: AI_OFFERS }, (_, index) => (
        <AiOffer key={index} fileId={file.id} index={index} />
      ))}
      <MobileInspectorSheet
        state={state}
        onStateChange={setState}
        halfSnap={halfSnap}
        peek={
          <>
            <button
              type="button"
              id="peek-name"
              aria-label={enMessages.inspector.expandSheet}
              onClick={() => setState(SHEET_STATE_HALF)}
              className="flex min-w-0 flex-1 items-center gap-1 text-left text-sm font-semibold text-text-primary"
            >
              <span className="min-w-0 truncate">{file.title}</span>
            </button>
            {actionRow(true)}
          </>
        }
      >
        <div className="flex items-center gap-2 px-4 py-2">
          <a id="sheet-link" href="#sheet-link-clicked" className="text-sm text-accent">
            sheet link
          </a>
          <button
            type="button"
            id="sheet-button"
            data-clicks="0"
            onClick={(event) => {
              const el = event.currentTarget;
              el.dataset.clicks = String(Number(el.dataset.clicks) + 1);
            }}
            className="rounded-lg bg-bg-elevated px-2 py-1 text-sm"
          >
            sheet button
          </button>
        </div>
        <div className="px-4 pt-2">
          <FileMetaBlock
            file={file}
            editing={editing}
            editTitle={editTitle}
            editDesc={editDesc}
            saving={false}
            onEditTitleChange={setEditTitle}
            onEditDescChange={setEditDesc}
            onSave={() => {
              setFile((prev) => ({
                ...prev,
                title: editTitle,
                description: editDesc,
              }));
              setEditing(false);
            }}
            onCancelEdit={() => {
              setEditing(false);
              setEditTitle(file.title);
              setEditDesc(file.description);
            }}
            onStartEdit={() => setEditing(true)}
            onFileChange={setFile}
            onRefetch={() => {}}
            isTimedMedia={false}
            mediaController={null}
            videoRef={videoRef}
            addonSlotProps={addonSlotProps}
            tagChips={<div id="sheet-tags">tags</div>}
            inspector
          />
        </div>
        {longContent && <div className="h-[2000px]" aria-hidden="true" />}
      </MobileInspectorSheet>
    </Providers>
  );
}

const KIND_FILES = {
  audio: fileJson({
    id: "psmaudio0001",
    filename: "song.webm",
    title: "Phone audio",
    file_type: "audio",
    mime_type: "audio/webm",
    duration: 3,
  }),
  image: fileJson({
    id: "psmimage0001",
    filename: "photo.png",
    title: "Phone image",
    file_type: "image",
    mime_type: "image/png",
    duration: null,
    image_width: 640,
    image_height: 480,
  }),
  note: fileJson({
    id: "psmnote00001",
    filename: "meeting.md",
    title: "Phone note",
    file_type: "document",
    mime_type: "text/markdown",
    duration: null,
  }),
  other: fileJson({
    id: "psmother0001",
    filename: "payload.bin",
    title: "Phone other",
    file_type: "other",
    mime_type: "application/octet-stream",
    duration: null,
  }),
} as const;

type Kind = keyof typeof KIND_FILES;
const ACTIVE_KIND: Kind =
  QUERY.get("kind") !== null && QUERY.get("kind")! in KIND_FILES
    ? (QUERY.get("kind") as Kind)
    : "audio";
const ACTIVE_FILE = KIND_FILES[ACTIVE_KIND];

const NOTE_BODY = "# Meeting notes\n\nFirst point.\n\nSecond point.\n";
const IMAGE_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lL3q8QAAAABJRU5ErkJggg==";

let fileFetchInstalled = false;

function installFileFetch(): void {
  if (fileFetchInstalled) return;
  fileFetchInstalled = true;
  seedFiles(Object.values(KIND_FILES).map((entry) => ({ ...entry })));
  const nativeFetch = window.fetch.bind(window);
  const webmBytes = Uint8Array.from(atob(WEBM_BASE64), (c) => c.charCodeAt(0));
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const path = url.split("?")[0];
    const method = (init?.method ?? "GET").toUpperCase();
    if (path.endsWith("/api/addons/status")) {
      return Promise.resolve(json({ addons: {}, slots: {} }));
    }
    if (path.includes("/addon-policies")) {
      return Promise.resolve(json({ addons: {} }));
    }
    if (path.endsWith("/api/drives")) return Promise.resolve(json([]));
    if (path.includes("/folders")) return Promise.resolve(json([]));
    if (path.includes("/file_active_summary/")) {
      return Promise.resolve(json({ has_active_summary: false }));
    }
    const fileMatch = path.match(/\/api\/files\/([^/]+)(\/.*)?$/);
    if (fileMatch) {
      const id = decodeURIComponent(fileMatch[1]);
      const rest = fileMatch[2] ?? "";
      const entry = Object.values(KIND_FILES).find((file) => file.id === id);
      if (rest === "" && method === "GET" && entry) {
        return Promise.resolve(json(entry));
      }
      if (rest === "/stream" && entry) {
        if (entry.id === KIND_FILES.note.id) {
          return Promise.resolve(
            new Response(NOTE_BODY, {
              status: 200,
              headers: { "Content-Type": "text/markdown", ETag: '"v1"' },
            }),
          );
        }
        if (entry.id === KIND_FILES.audio.id) {
          return Promise.resolve(
            new Response(webmBytes, {
              status: 200,
              headers: { "Content-Type": "audio/webm" },
            }),
          );
        }
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      if (rest === "/progress") {
        if (method === "POST") return Promise.resolve(new Response(null, { status: 204 }));
        return Promise.resolve(
          json({ position: 0, duration: entry?.duration ?? 0 }),
        );
      }
      if (rest === "/relations") return Promise.resolve(json({ relations: [] }));
      if (rest === "/comments") {
        return Promise.resolve(json({ comments: [], total: 0 }));
      }
      if (rest === "/chapters") return Promise.resolve(json({ chapters: [] }));
      if (rest === "/neighbors") {
        return Promise.resolve(
          json({ prev_id: null, next_id: null, position: null, total: null }),
        );
      }
      if (rest === "/wiki-resolutions") return Promise.resolve(json({}));
      return Promise.resolve(new Response(null, { status: 204 }));
    }
    return nativeFetch(input, init);
  };
}

let fileMediaInstalled = false;

function installFileMedia(): void {
  if (fileMediaInstalled) return;
  fileMediaInstalled = true;
  const bytes = Uint8Array.from(atob(WEBM_BASE64), (c) => c.charCodeAt(0));
  const audioUrl = URL.createObjectURL(new Blob([bytes], { type: "audio/webm" }));
  const audioStream = `/api/files/${KIND_FILES.audio.id}/stream`;
  const imageStream = `/api/files/${KIND_FILES.image.id}/stream`;

  const map = (value: unknown): unknown => {
    if (typeof value !== "string") return value;
    if (value.includes(audioStream)) return audioUrl;
    if (value.includes(imageStream)) return IMAGE_DATA_URL;
    return value;
  };

  const mediaDescriptor = Object.getOwnPropertyDescriptor(
    HTMLMediaElement.prototype,
    "src",
  );
  if (mediaDescriptor?.set) {
    Object.defineProperty(HTMLMediaElement.prototype, "src", {
      ...mediaDescriptor,
      set(value: string) {
        mediaDescriptor.set!.call(this, map(value) as string);
      },
    });
  }
  const imageDescriptor = Object.getOwnPropertyDescriptor(
    HTMLImageElement.prototype,
    "src",
  );
  if (imageDescriptor?.set) {
    Object.defineProperty(HTMLImageElement.prototype, "src", {
      ...imageDescriptor,
      set(value: string) {
        imageDescriptor.set!.call(this, map(value) as string);
      },
    });
  }
  const nativeSetAttribute = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function (name, value) {
    return nativeSetAttribute.call(this, name, map(value) as string);
  };
}

function PhoneFileArrangement(): ReactElement {
  installFileFetch();
  installFileMedia();
  return (
    <Providers>
      <div className="h-[100dvh]">
        <FileDetailContent fileId={ACTIVE_FILE.id} drive={DRIVE} />
      </div>
    </Providers>
  );
}

export const PHONE_SHEET_MENU_ARRANGEMENTS: Record<string, () => ReactElement> = {
  "phone-sheet": PhoneSheetArrangement,
  "phone-file": PhoneFileArrangement,
};
