/**
 * SPEC-CORE-213, SPEC-CORE-214 and SPEC-CORE-215 in a real browser: the press
 * tracker mounted as the root layout mounts it, the picture cards, the video
 * hover preview, the gallery, the Markdown file page, and the shell's panels.
 *
 * The tracker is looked up with a glob so this bundle still builds while the
 * module does not exist; an arrangement then simply has no tracker, and the
 * cases fail on what they measure.
 */

import {
  useEffect,
  useMemo,
  useState,
  type ComponentType,
  type ReactElement,
  type ReactNode,
} from "react";
import { NextIntlClientProvider } from "next-intl";

import { AddonSlotsProvider } from "@/components/AddonSlotsProvider";
import { AppShell } from "@/components/AppShell";
import { ClipboardProvider } from "@/components/ClipboardProvider";
import { CurrentDriveProvider } from "@/components/CurrentDriveProvider";
import { FileCard } from "@/components/FileCard";
import { ImageGallery } from "@/components/ImageGallery";
import { JustifiedFileCell } from "@/components/JustifiedFileCell";
import { MarkdownFileViewer } from "@/components/MarkdownFileViewer";
import { ProfileProvider, useProfile } from "@/components/ProfileProvider";
import { ShortcutsProvider } from "@/components/ShortcutsProvider";
import { SidebarProvider } from "@/components/SidebarProvider";
import { ToastProvider } from "@/components/ToastProvider";
import { TwoPaneLayout } from "@/components/folder/TwoPaneLayout";
import { treeYieldStore } from "@/lib/treeYieldStore";
import {
  CardFileMenuProvider,
  useCardFileMenu,
} from "@/components/appshell/CardFileMenu";
import { ReadingCard } from "@/components/readingapp/ReadingCard";
import { VideoCard } from "@/components/videoapp/VideoCard";
import ClipCard from "@/addons/knowledge/clipsapp/ClipCard";
import type { ShelfItem } from "@/lib/api";
import type { FileItem } from "@/types";
import enMessages from "@/messages-core/en.json";

import KnowledgeEditSection from "@/addons/knowledge/KnowledgeEditSection";
import knowledgeEn from "@/addons/knowledge/messages/en.json";
import {
  MarkdownChromeProvider,
  type MarkdownViewMode,
} from "@/lib/markdownChromeContext";

import {
  deepMerge,
  installFetch,
  installMedia,
  type Messages,
} from "./inspectorResponsive";

declare global {
  interface Window {
    __pressTrackerFound?: boolean;
    __batchCalls?: string[][];
    __batchDelayMs?: number;
    __batchHold?: boolean;
    __wikiDelayMs?: number;
    __batchAt?: number;
    __bodyAt?: number;
    __batchRelease?: () => void;
    __treeYieldStore?: typeof treeYieldStore;
    __editorOpen?: (fileId: string, mode: MarkdownViewMode) => void;
    __streamAt?: Record<string, number>;
    __batchTimes?: number[];
  }
}

const TRACKER_MODULES = import.meta.glob<Record<string, unknown>>(
  "../../src/components/PressTracker.tsx",
  {
    eager: true,
  },
);

function PressTrackerMount(): ReactElement | null {
  const mod = Object.values(TRACKER_MODULES)[0];
  const Tracker = (mod?.PressTracker ?? mod?.default) as
    ComponentType | undefined;
  window.__pressTrackerFound = Boolean(Tracker);
  return Tracker ? <Tracker /> : null;
}

const PARAMS = new URLSearchParams(location.search);
const DRIVE = "fixture";

function Intl({ children }: { children: ReactNode }): ReactElement {
  return (
    <NextIntlClientProvider locale="en" messages={enMessages}>
      {children}
    </NextIntlClientProvider>
  );
}

function file(overrides: Partial<FileItem> & { id: string }): FileItem {
  return {
    filename: `${overrides.id}.jpg`,
    title: overrides.id,
    description: "",
    drive: DRIVE,
    folder_path: "",
    file_type: "image",
    mime_type: "image/jpeg",
    thumbnail_url: `/api/files/${overrides.id}/thumbnail`,
    has_thumbnail: true,
    file_size: 1024,
    duration: null,
    image_width: 1200,
    image_height: 800,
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
    modified_at: null,
    ...overrides,
  } as FileItem;
}

/* ------------------------------------------------------------------ */
/* press-surface: plain elements carrying the variants under test       */
/* ------------------------------------------------------------------ */

const BASE = "bg-[rgb(200,200,200)] text-[rgb(0,0,0)]";
const BOX = "block w-40 h-12 my-2";

function PressSurfaceArrangement(): ReactElement {
  return (
    <div id="page" className="p-4">
      <PressTrackerMount />
      <div id="wrap" className="p-1">
        <button
          id="btn"
          type="button"
          className={`${BOX} ${BASE} hover:bg-[rgb(10,20,30)] transition-colors duration-150`}
          onClick={() => {
            const w = window as unknown as { __clicks: number };
            w.__clicks = (w.__clicks ?? 0) + 1;
          }}
        >
          button
        </button>
        <span id="sibling" className="block h-6">
          sibling
        </span>
      </div>
      <button
        id="fade"
        type="button"
        className={`${BOX} ${BASE} hover:bg-[rgb(10,20,30)] transition-opacity duration-150`}
      >
        fade
      </button>
      <button
        id="act"
        type="button"
        className={`${BOX} ${BASE} active:bg-[rgb(40,50,60)]`}
      >
        active
      </button>
      <button
        id="en"
        type="button"
        className={`${BOX} ${BASE} enabled:hover:bg-[rgb(10,20,30)]`}
      >
        enabled
      </button>
      <button
        id="dis"
        type="button"
        disabled
        className={`${BOX} ${BASE} enabled:hover:bg-[rgb(10,20,30)]`}
      >
        disabled
      </button>
      <div id="grp" className={`group ${BOX} ${BASE}`}>
        <span
          id="grp-title"
          className="text-[rgb(0,0,0)] group-hover:text-[rgb(200,0,0)]"
        >
          title
        </span>
        <span
          id="grp-reveal"
          className="opacity-0 group-hover-only:opacity-100"
        >
          reveal
        </span>
      </div>
      <div id="named" className={`group/card ${BOX} ${BASE}`}>
        <span
          id="named-title"
          className="text-[rgb(0,0,0)] group-hover/card:text-[rgb(200,0,0)]"
        >
          named
        </span>
      </div>
      <div id="scroller" className="h-32 overflow-auto border">
        <div id="row" className={`h-12 ${BASE} hover:bg-[rgb(10,20,30)]`}>
          row
        </div>
        <div className="h-96" />
      </div>
      <div id="other" className="h-32 overflow-auto border">
        <div className="h-96" />
      </div>
      <div id="ce" contentEditable suppressContentEditableWarning>
        <span
          id="ce-target"
          className={`${BOX} ${BASE} hover:bg-[rgb(10,20,30)]`}
        >
          editable
        </span>
      </div>
      <div className="cm-editor">
        <span
          id="cm-target"
          className={`${BOX} ${BASE} hover:bg-[rgb(10,20,30)]`}
        >
          codemirror
        </span>
      </div>
      <div data-press-ignore="">
        <span
          id="ign-target"
          className={`${BOX} ${BASE} hover:bg-[rgb(10,20,30)]`}
        >
          ignored
        </span>
      </div>
      <div className="markdown-body">
        <p>
          <a id="md-link" href="#md">
            a markdown link
          </a>
        </p>
      </div>
      <p>
        <a id="wiki" className="wiki-link wiki-resolved" href="#wiki">
          a resolved wiki link
        </a>
      </p>
      <button id="wb-toggle" type="button" className="workbench-toggle">
        workbench
      </button>
      <button
        id="wb-close"
        type="button"
        className="media-detail-workbench-close"
      >
        close
      </button>
      <div className="h-[200vh]" />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* press-cards: the picture cards                                      */
/* ------------------------------------------------------------------ */

function shelfItem(id: string, kind: "video" | "document"): ShelfItem {
  const video = kind === "video";
  return {
    ...file({
      id,
      filename: video ? `${id}.mp4` : `${id}.pdf`,
      title: video ? "A video card" : "A reading card",
      folder_path: "Shelf",
      file_type: video ? "video" : "document",
      mime_type: video ? "video/mp4" : "application/pdf",
      duration: video ? 120 : null,
      image_width: null,
      image_height: null,
    }),
  } as unknown as ShelfItem;
}

function AppCards(): ReactElement {
  const cards = useCardFileMenu({
    scope: "fixture",
    hasProfile: true,
    continueListKeys: [],
  });
  return (
    <CardFileMenuProvider value={cards.context}>
      <div data-card="video-card" className="w-64">
        <VideoCard
          item={shelfItem("vcard0000001", "video")}
          fileMenu={{ listKey: "grid" }}
        />
      </div>
      <div data-card="reading-card" className="w-40">
        <ReadingCard
          item={shelfItem("rcard0000001", "document")}
          drive={DRIVE}
          fileMenu={{ listKey: "grid" }}
        />
      </div>
      {cards.menu}
    </CardFileMenuProvider>
  );
}

function PressCardsArrangement(): ReactElement {
  return (
    <Intl>
      <ToastProvider>
        <ClipboardProvider>
          <ShortcutsProvider>
            <PressTrackerMount />
            <div className="flex flex-wrap items-start gap-8 p-6 text-text-primary">
              <div data-card="file-card" className="w-64">
                <FileCard
                  file={file({
                    id: "fcard0000001",
                    filename: "clip.mp4",
                    title: "A file card",
                    file_type: "video",
                    mime_type: "video/mp4",
                    duration: 125,
                    image_width: null,
                    image_height: null,
                  })}
                />
              </div>
              <div data-card="justified-cell" className="w-64">
                <JustifiedFileCell
                  file={file({ id: "jcell0000001", title: "A justified cell" })}
                />
              </div>
              <AppCards />
              <div data-card="clip-card" className="w-64">
                <ClipCard
                  file={file({
                    id: "clip00000001",
                    filename: "salmon-bowl.md",
                    title: "Salmon bowl",
                    file_type: "document",
                    mime_type: "text/markdown",
                  })}
                  cover={{
                    image_id: "clipimg00001",
                    image_url: null,
                    site: "a.com",
                  }}
                  dot
                  now={new Date("2026-11-18T09:00:00Z")}
                  showAge={false}
                />
              </div>
            </div>
          </ShortcutsProvider>
        </ClipboardProvider>
      </ToastProvider>
    </Intl>
  );
}

/* ------------------------------------------------------------------ */
/* video-preview: the hover preview inside a real card                 */
/* ------------------------------------------------------------------ */

function VideoPreviewArrangement(): ReactElement {
  return (
    <Intl>
      <ClipboardProvider>
        <PressTrackerMount />
        <div className="p-6">
          <div data-card="preview-card" className="w-72">
            <FileCard
              file={file({
                id: "vprev0000001",
                filename: "preview.mp4",
                title: "A previewed video",
                file_type: "video",
                mime_type: "video/mp4",
                duration: 95,
                image_width: null,
                image_height: null,
              })}
            />
          </div>
        </div>
      </ClipboardProvider>
    </Intl>
  );
}

/* ------------------------------------------------------------------ */
/* gallery-turn: the full-screen gallery over a drive listing           */
/* ------------------------------------------------------------------ */

export const GALLERY_IDS = [
  "gal000000001",
  "gal000000002",
  "gal000000003",
  "gal000000004",
];

let galleryFetchInstalled = false;
function installGalleryFetch(): void {
  if (galleryFetchInstalled) return;
  galleryFetchInstalled = true;
  const files = GALLERY_IDS.map((id, i) =>
    file({ id, title: `Gallery ${i + 1}`, filename: `gallery-${i + 1}.png` }),
  );
  const inner = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    if (/\/api\/drives\/[^/]+\/files/.test(url)) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            data: files,
            meta: { total: files.length, page: 1, limit: 500 },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    }
    return inner(input, init);
  };
}

function GalleryArrangement(): ReactElement {
  installGalleryFetch();
  return (
    <Intl>
      <ShortcutsProvider>
        <ImageGallery
          open
          file={file({
            id: GALLERY_IDS[0],
            title: "Gallery 1",
            filename: "gallery-1.png",
          })}
          onClose={() => {}}
        />
      </ShortcutsProvider>
    </Intl>
  );
}

/* ------------------------------------------------------------------ */
/* markdown-sizes: the Markdown file page                              */
/* ------------------------------------------------------------------ */

export const MD_PAGE = "mdpage000001";
export const MD_IMAGES = ["mdimg0000001", "mdimg0000002"];
export const MD_SIZES: Record<string, [number, number]> = {
  mdimg0000001: [1200, 600],
  mdimg0000002: [400, 800],
};

const MD_BODY = [
  "# A note with pictures",
  "",
  "Before the first picture.",
  "",
  `![first](loft://${MD_IMAGES[0]})`,
  "",
  "AFTER-FIRST paragraph that follows the first picture.",
  "",
  `![second](loft://${MD_IMAGES[1]})`,
  "",
  "AFTER-SECOND paragraph that follows the second picture.",
  "",
  "A [[Linked note]] to resolve.",
  "",
  ...Array.from(
    { length: 60 },
    (_, i) => `Filler paragraph ${i + 1} so the page scrolls.\n`,
  ),
].join("\n");

let mdFetchInstalled = false;
function installMarkdownFetch(): void {
  if (mdFetchInstalled) return;
  mdFetchInstalled = true;
  window.__batchCalls = [];
  const inner = window.fetch.bind(window);
  const json = (value: unknown, status = 200) =>
    new Response(JSON.stringify(value), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  const later = <T,>(ms: number, value: () => T) =>
    new Promise<T>((resolve) => setTimeout(() => resolve(value()), ms));

  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    if (url.includes("/api/files/batch/get")) {
      const parsed = JSON.parse(String(init?.body ?? "{}")) as unknown;
      const ids = Array.isArray(parsed)
        ? (parsed as string[])
        : ((Object.values(parsed as Record<string, unknown>).find(
            Array.isArray,
          ) as string[]) ?? []);
      window.__batchCalls!.push(ids);
      window.__batchAt ??= performance.now();
      const answer = () =>
        json(
          ids
            .filter((id) => MD_SIZES[id])
            .map((id) => ({
              ...file({ id }),
              image_width: MD_SIZES[id][0],
              image_height: MD_SIZES[id][1],
            })),
        );
      if (window.__batchHold) {
        return new Promise<Response>((resolve) => {
          window.__batchRelease = () => resolve(answer());
        });
      }
      return later(window.__batchDelayMs ?? 300, answer);
    }
    if (url.includes(`/api/files/${MD_PAGE}/wiki-resolutions`)) {
      return later(window.__wikiDelayMs ?? 0, () =>
        json({
          resolutions: {
            "Linked note": { kind: "resolved", file_id: "linked000001" },
          },
        }),
      );
    }
    if (url.includes(`/api/files/${MD_PAGE}/stream`)) {
      window.__bodyAt = performance.now();
      return Promise.resolve(new Response(MD_BODY, { status: 200 }));
    }
    if (url.includes(`/api/files/${MD_PAGE}/progress`)) {
      if ((init?.method ?? "GET").toUpperCase() === "POST") {
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      const stored = Number(PARAMS.get("stored") ?? 0);
      return Promise.resolve(json({ position: stored, duration: stored === 0 ? 0 : 1000 }));
    }
    return inner(input, init);
  };
}

/** The viewer restores a reading position only for a named viewer, read before it renders. */
function ProfileGate({ children }: { children: ReactNode }): ReactElement {
  const { nickname, setNickname } = useProfile();
  useEffect(() => {
    if (nickname !== "kaori") setNickname("kaori");
  }, [nickname, setNickname]);
  return <>{nickname === "kaori" ? children : null}</>;
}

function MarkdownSizesArrangement(): ReactElement {
  window.__batchDelayMs = Number(PARAMS.get("batchDelay") ?? 300);
  window.__batchHold = PARAMS.get("batch") === "hold";
  window.__wikiDelayMs = Number(PARAMS.get("wikiDelay") ?? 0);
  installMarkdownFetch();
  return (
    <Intl>
      <ProfileProvider>
        <ProfileGate>
          <main
            data-scroll-host
            style={{ height: "100vh", overflow: "auto", padding: 24 }}
          >
            <MarkdownFileViewer fileId={MD_PAGE} />
          </main>
        </ProfileGate>
      </ProfileProvider>
    </Intl>
  );
}

/* ------------------------------------------------------------------ */
/* editor-sizes: knowledge's Editor in the file-detail slot            */
/* ------------------------------------------------------------------ */

export const ED_NOTES = {
  pics: "ednpics00001",
  same: "ednsame00001",
  start: "ednstart0001",
  none: "ednnone00001",
  text: "ednplaintxt1",
};
export const ED_SIZES: Record<string, [number, number]> = {
  edimg0000001: [1200, 600],
  edimg0000002: [400, 800],
};
const ED_IMAGES = Object.keys(ED_SIZES);

const ED_FILLER = Array.from(
  { length: 40 },
  (_, i) => `Filler paragraph ${i + 1} so the note scrolls.\n`,
);

const ED_DOCS: Record<string, { body: string; mime: string; filename: string }> = {
  [ED_NOTES.pics]: {
    mime: "text/markdown",
    filename: "pictures.md",
    body: [
      "# A note with pictures",
      "",
      "Before the first picture.",
      "",
      `![first](loft://${ED_IMAGES[0]})`,
      "",
      "AFTER-FIRST paragraph that follows the first picture.",
      "",
      `![second](loft://${ED_IMAGES[1]})`,
      "",
      "AFTER-SECOND paragraph that follows the second picture.",
      "",
      ...ED_FILLER,
    ].join("\n"),
  },
  [ED_NOTES.same]: {
    mime: "text/markdown",
    filename: "same-pictures.md",
    body: [
      "SAME-MARK the same pictures again.",
      "",
      `![first](loft://${ED_IMAGES[0]})`,
      "",
      `![second](loft://${ED_IMAGES[1]})`,
    ].join("\n"),
  },
  [ED_NOTES.start]: {
    mime: "text/markdown",
    filename: "start.md",
    body: "START-MARK a note without pictures to start from.",
  },
  [ED_NOTES.none]: {
    mime: "text/markdown",
    filename: "none.md",
    body: "NONE-MARK a note without pictures.",
  },
  [ED_NOTES.text]: {
    mime: "text/plain",
    filename: "plain.txt",
    body: `TXT-MARK a plain-text document naming loft://${ED_IMAGES[0]}\n![x](loft://${ED_IMAGES[1]})`,
  },
};

let editorFetchInstalled = false;
function installEditorFetch(): void {
  if (editorFetchInstalled) return;
  editorFetchInstalled = true;
  window.__batchCalls = [];
  window.__batchTimes = [];
  window.__streamAt = {};
  const hold = PARAMS.get("batch") === "hold";
  const delay = Number(PARAMS.get("batchDelay") ?? 300);
  const inner = window.fetch.bind(window);
  const json = (value: unknown, status = 200) =>
    new Response(JSON.stringify(value), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    if (url.includes("/api/files/batch/get")) {
      const parsed = JSON.parse(String(init?.body ?? "{}")) as unknown;
      const ids = Array.isArray(parsed)
        ? (parsed as string[])
        : ((Object.values(parsed as Record<string, unknown>).find(
            Array.isArray,
          ) as string[]) ?? []);
      window.__batchCalls!.push(ids);
      window.__batchTimes!.push(performance.now());
      const answer = () =>
        json(
          ids
            .filter((id) => ED_SIZES[id])
            .map((id) => ({
              ...file({ id }),
              image_width: ED_SIZES[id][0],
              image_height: ED_SIZES[id][1],
            })),
        );
      if (hold) return new Promise<Response>(() => {});
      return new Promise<Response>((resolve) =>
        setTimeout(() => resolve(answer()), delay),
      );
    }
    if (url.includes("/addon-policies")) {
      return Promise.resolve(
        json({
          addons: { knowledge: { default: true, features: { editor: true } } },
        }),
      );
    }
    if (url.includes("/wiki-resolutions")) {
      return Promise.resolve(json({ resolutions: {} }));
    }
    const stream = url.match(/\/api\/files\/([^/?]+)\/stream/);
    if (stream && ED_DOCS[stream[1]]) {
      window.__streamAt![stream[1]] = performance.now();
      return Promise.resolve(
        new Response(ED_DOCS[stream[1]].body, {
          status: 200,
          headers: { etag: '"e1"' },
        }),
      );
    }
    const meta = url.match(/\/api\/files\/([^/?]+)$/);
    if (meta && ED_DOCS[meta[1]]) {
      const doc = ED_DOCS[meta[1]];
      return Promise.resolve(
        json({
          id: meta[1],
          mime_type: doc.mime,
          filename: doc.filename,
          folder_path: "",
        }),
      );
    }
    return inner(input, init);
  };
}

const EDITOR_MESSAGES = deepMerge(
  enMessages as unknown as Messages,
  knowledgeEn as unknown as Messages,
);

function EditorSizesHost(): ReactElement {
  const [state, setState] = useState<{ fileId: string; mode: MarkdownViewMode }>(() => ({
    fileId: PARAMS.get("file") ?? ED_NOTES.pics,
    mode: (PARAMS.get("mode") as MarkdownViewMode | null) ?? "preview",
  }));
  window.__editorOpen = (fileId, mode) => setState({ fileId, mode });
  const value = useMemo(
    () => ({
      viewMode: state.mode,
      setViewMode: (mode: MarkdownViewMode) =>
        setState((current) => ({ ...current, mode })),
      publishSaveState: () => undefined,
      isMobile: false,
    }),
    [state.mode],
  );
  return (
    <MarkdownChromeProvider value={value}>
      <main
        data-scroll-host
        style={{ height: "100vh", overflow: "auto", padding: 24 }}
      >
        <KnowledgeEditSection
          fileId={state.fileId}
          drive={DRIVE}
          plainTextDocument={ED_DOCS[state.fileId]?.mime === "text/plain"}
        />
      </main>
    </MarkdownChromeProvider>
  );
}

function EditorSizesArrangement(): ReactElement {
  installFetch();
  installEditorFetch();
  return (
    <NextIntlClientProvider locale="en" messages={EDITOR_MESSAGES}>
      <ToastProvider>
        <ClipboardProvider>
          <ShortcutsProvider>
            <EditorSizesHost />
          </ShortcutsProvider>
        </ClipboardProvider>
      </ToastProvider>
    </NextIntlClientProvider>
  );
}

/* ------------------------------------------------------------------ */
/* panel-motion: the shell's sidebar and the tree beside a 300-file grid, */
/* or beside the file page named by `?query=file=…`                      */
/* ------------------------------------------------------------------ */

if ((PARAMS.get("arrangement") ?? location.hash.slice(1)) === "panel-motion") {
  window.__fixturePathname = `/drive/${DRIVE}`;
  window.__fixtureSearchParams = new URLSearchParams(PARAMS.get("query") ?? "");
  window.__treeYieldStore = treeYieldStore;
}

let panelFetchInstalled = false;
function installPanelFetch(): void {
  if (panelFetchInstalled) return;
  panelFetchInstalled = true;
  installFetch();
  installMedia();
  const inner = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    if (url.split("?")[0].endsWith("/api/drives")) {
      return Promise.resolve(
        new Response("[]", {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    }
    return inner(input, init);
  };
}

function TreeStub(): ReactElement {
  return (
    <div data-testid="fixture-tree" className="p-2 text-sm">
      {Array.from({ length: 40 }, (_, i) => (
        <div key={i}>Folder {i + 1}</div>
      ))}
    </div>
  );
}

function PanelMotionArrangement(): ReactElement {
  installPanelFetch();
  return (
    <Intl>
      <ToastProvider>
        <ProfileProvider>
          <CurrentDriveProvider>
            <AddonSlotsProvider>
              <ClipboardProvider>
                <SidebarProvider>
                  <ShortcutsProvider>
                    <AppShell>
                      <div
                        data-testid="page-content"
                        className="h-below-header"
                      >
                        <TwoPaneLayout
                          drive={DRIVE}
                          folderPath=""
                          leftPane={<TreeStub />}
                        >
                          <div
                            data-testid="fixture-listing"
                            className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-3 p-4"
                          >
                            {Array.from({ length: 300 }, (_, i) => (
                              <div
                                key={i}
                                className="aspect-video bg-bg-card text-xs"
                              >
                                File {i + 1}
                              </div>
                            ))}
                          </div>
                        </TwoPaneLayout>
                      </div>
                    </AppShell>
                  </ShortcutsProvider>
                </SidebarProvider>
              </ClipboardProvider>
            </AddonSlotsProvider>
          </CurrentDriveProvider>
        </ProfileProvider>
      </ToastProvider>
    </Intl>
  );
}

function ReadyWhenMounted({ children }: { children: ReactNode }): ReactElement {
  useEffect(() => {
    document.body.dataset.pressMotion = "1";
  }, []);
  return <>{children}</>;
}

export const PRESS_MOTION_ARRANGEMENTS: Record<string, () => ReactElement> = {
  "press-surface": () => (
    <ReadyWhenMounted>
      <PressSurfaceArrangement />
    </ReadyWhenMounted>
  ),
  "press-cards": () => (
    <ReadyWhenMounted>
      <PressCardsArrangement />
    </ReadyWhenMounted>
  ),
  "video-preview": () => (
    <ReadyWhenMounted>
      <VideoPreviewArrangement />
    </ReadyWhenMounted>
  ),
  "gallery-turn": GalleryArrangement,
  "markdown-sizes": MarkdownSizesArrangement,
  "panel-motion": PanelMotionArrangement,
  "editor-sizes": EditorSizesArrangement,
};
