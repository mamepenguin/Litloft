/**
 * The real `AppShell` around the real file pages and the real listing, on the
 * stub router, for the mini player that keeps a playing video after its page
 * is left (SPEC-CORE-198). The case moves between screens with
 * `__fixtureNavigate`; with `__fixtureFollowPushes` set, a `router.push` the
 * app makes is followed as well.
 *
 * `/drive/fixture?file=…` is a file page, `/drive/fixture` the listing (with
 * `select=1` the real `SelectionBar` holding the first video), and `/admin`
 * a page outside the drive.
 */

import type { ReactElement, ReactNode } from "react";
import { useEffect } from "react";
import { NextIntlClientProvider } from "next-intl";
import { usePathname, useSearchParams } from "next/navigation";

import { AddonSlotsProvider } from "@/components/AddonSlotsProvider";
import { AppShell } from "@/components/AppShell";
import { ClipboardProvider } from "@/components/ClipboardProvider";
import { CurrentDriveProvider } from "@/components/CurrentDriveProvider";
import { DismissScrim } from "@/components/DismissScrim";
import { ProfileProvider } from "@/components/ProfileProvider";
import { SelectionBar } from "@/components/SelectionBar";
import { ShortcutsProvider } from "@/components/ShortcutsProvider";
import { SidebarProvider } from "@/components/SidebarProvider";
import { ToastProvider, useToast } from "@/components/ToastProvider";
import { UploadProgress } from "@/components/UploadProgress";
import { TwoPaneLayout } from "@/components/folder/TwoPaneLayout";
import { useUpload } from "@/hooks/useUpload";
import { seedFiles } from "@/lib/fileSeed";
import type { FileItem } from "@/types";
import enMessages from "@/messages-core/en.json";
import jaMessages from "@/messages-core/ja.json";

import { installFetch, installMedia, VIDEO_ID } from "./inspectorResponsive";

const DRIVE = "fixture";

/** A second video, seeded, so its page opens from the list's copy at once. */
export const MINI_BOX_OTHER_VIDEO_ID = "mbvideo00002";
/** An audio file: a player page that is not boxable. */
export const MINI_BOX_AUDIO_ID = "mbaudio00001";
/** A video whose record is answered only on `__releaseLate()`, and never seeded. */
export const MINI_BOX_LATE_VIDEO_ID = "mblate000001";
/** Never answered and never seeded: its page stays loading. */
export const MINI_BOX_PENDING_ID = "mbpend000001";
/** Answered with 404. */
export const MINI_BOX_MISSING_ID = "mbmiss000001";
/** A video with an empty title, seeded. */
export const MINI_BOX_UNTITLED_ID = "mbuntitled01";

declare global {
  interface Window {
    __releaseLate?: () => void;
    /** How the next trash call answers: `ok`, `refused` (A in `errors`) or `fail` (HTTP 500). */
    __trashAnswer?: "ok" | "refused" | "fail";
    /** Starts one upload into the drive's root; the case decides whether its request ever answers. */
    __startUpload?: () => void;
    /** What the page posted to the stub shell, in order. */
    __shellPosted?: Record<string, unknown>[];
    /** Delivers a message as the shell would. */
    __shellSend?: (message: Record<string, unknown>) => void;
    /** Taps on the fixture's dismiss-scrim popup. */
    __overlayTaps?: number;
    __scrimDismissed?: number;
    __litloftShell?: { version?: number };
    webkit?: unknown;
    __toast?: ReturnType<typeof useToast>;
  }
}

/**
 * The page half of a version-5 shell. The native side is not here: this
 * answers a load with a playing file and records what the page sends.
 */
type Receiver = Window & { __litloft?: { receive(payload: unknown): void } };
const receiver = () => window as Receiver;

function installShell(version: number): void {
  if (window.__litloftShell) return;
  window.__litloftShell = { version };
  const posted: Record<string, unknown>[] = [];
  window.__shellPosted = posted;
  window.__shellSend = (message) => receiver().__litloft?.receive(message);
  window.webkit = {
    messageHandlers: {
      litloft: {
        postMessage(body: unknown) {
          const message = body as Record<string, unknown>;
          posted.push(message);
          if (message.type !== "media.load") return;
          const loadId = message.loadId;
          window.setTimeout(() => {
            receiver().__litloft?.receive({
              type: "media.state",
              loadId,
              status: "ready",
              seekId: null,
              time: 1,
              duration: 3,
              paused: false,
              rate: 1,
              volume: 1,
              buffered: 3,
              ended: false,
              waiting: false,
              pip: false,
              pipPossible: true,
              videoWidth: 1920,
              videoHeight: 1080,
            });
          }, 0);
        },
      },
    },
  };
}

function fileJson(overrides: Partial<FileItem> & { id: string }): FileItem {
  return {
    filename: `${overrides.id}.webm`,
    title: overrides.id,
    description: "",
    drive: DRIVE,
    folder_path: "",
    file_type: "video",
    mime_type: "video/webm",
    thumbnail_url: "",
    has_thumbnail: false,
    file_size: 4096,
    duration: 3,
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

const OTHER_VIDEO = fileJson({
  id: MINI_BOX_OTHER_VIDEO_ID,
  filename: "second.webm",
  title: "Second clip",
});
const AUDIO = fileJson({
  id: MINI_BOX_AUDIO_ID,
  filename: "song.webm",
  title: "Fixture song",
  file_type: "audio",
  mime_type: "audio/webm",
});
const LATE_VIDEO = fileJson({
  id: MINI_BOX_LATE_VIDEO_ID,
  filename: "late.webm",
  title: "Late clip",
});

const UNTITLED_VIDEO = fileJson({
  id: MINI_BOX_UNTITLED_ID,
  filename: "untitled-clip.webm",
  title: "",
});

const SEEDED: Record<string, FileItem> = {
  [MINI_BOX_OTHER_VIDEO_ID]: OTHER_VIDEO,
  [MINI_BOX_UNTITLED_ID]: UNTITLED_VIDEO,
  [MINI_BOX_AUDIO_ID]: AUDIO,
};

/** Every stream the fixture plays is the first video's clip. */
const STREAMED = [MINI_BOX_OTHER_VIDEO_ID, MINI_BOX_AUDIO_ID, MINI_BOX_LATE_VIDEO_ID, MINI_BOX_UNTITLED_ID];

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

let installed = false;

function install(): void {
  if (installed) return;
  installed = true;
  installFetch();
  installMedia();
  seedFiles(Object.values(SEEDED));

  const lateWaiters: (() => void)[] = [];
  window.__releaseLate = () => {
    for (const release of lateWaiters.splice(0)) release();
  };

  const inner = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const path = url.split("?")[0];
    const method = (init?.method ?? "GET").toUpperCase();

    if (path.endsWith("/api/files/batch/delete") || path.endsWith("/api/files/batch/purge")) {
      const answer = window.__trashAnswer ?? "ok";
      const key = path.endsWith("/delete") ? "deleted" : "purged";
      if (answer === "fail") return Promise.resolve(json({ detail: "boom" }, 500));
      if (answer === "refused") {
        return Promise.resolve(json({ [key]: 0, errors: [{ id: VIDEO_ID, error: "refused" }] }));
      }
      return Promise.resolve(json({ [key]: 1, errors: [] }));
    }
    const fileMatch = path.match(/\/api\/files\/([^/]+)(\/.*)?$/);
    if (fileMatch) {
      const id = decodeURIComponent(fileMatch[1]);
      const rest = fileMatch[2] ?? "";
      if (rest === "" && method === "DELETE") {
        const answer = window.__trashAnswer ?? "ok";
        if (answer !== "ok") return Promise.resolve(json({ detail: "boom" }, 500));
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      if (id === MINI_BOX_PENDING_ID) return new Promise<Response>(() => {});
      if (id === MINI_BOX_MISSING_ID) return Promise.resolve(json({ detail: "Not found" }, 404));
      if (id === MINI_BOX_LATE_VIDEO_ID && rest === "") {
        return new Promise<Response>((resolve) => {
          lateWaiters.push(() => resolve(json(LATE_VIDEO)));
        });
      }
      if (rest === "/neighbors") {
        if ((window as unknown as { __fixtureNeighbours?: boolean }).__fixtureNeighbours) {
          return Promise.resolve(
            json({
              prev_id: MINI_BOX_OTHER_VIDEO_ID,
              next_id: MINI_BOX_OTHER_VIDEO_ID,
              position: 1,
              total: 3,
            }),
          );
        }
        return Promise.resolve(json({ prev_id: null, next_id: null }));
      }
      const file = SEEDED[id] ?? (id === MINI_BOX_LATE_VIDEO_ID ? LATE_VIDEO : undefined);
      if (file) {
        if (rest === "") return Promise.resolve(json(file));
        if (rest === "/progress" && method === "GET") {
          return Promise.resolve(json({ position: 0, duration: 0 }));
        }
        if (rest === "/relations") return Promise.resolve(json({ relations: [] }));
        if (rest === "/comments") return Promise.resolve(json({ comments: [], total: 0 }));
        if (rest === "/chapters") return Promise.resolve(json({ chapters: [] }));
        return Promise.resolve(new Response(null, { status: 204 }));
      }
    }
    if (path.endsWith("/api/drives")) return Promise.resolve(json([]));
    return inner(input, init);
  };

  const descriptor = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "src");
  const firstStream = `/api/files/${VIDEO_ID}/stream`;
  const mapped = (value: unknown): unknown => {
    if (typeof value !== "string") return value;
    for (const id of STREAMED) {
      if (value.includes(`/api/files/${id}/stream`)) return firstStream;
    }
    return value;
  };
  if (descriptor?.set) {
    Object.defineProperty(HTMLMediaElement.prototype, "src", {
      ...descriptor,
      set(value: string) {
        descriptor.set!.call(this, mapped(value) as string);
      },
    });
  }
  const nativeSetAttribute = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function (name, value) {
    return nativeSetAttribute.call(this, name, mapped(value) as string);
  };
}

function UploadStarter(): null {
  const { addFiles } = useUpload();
  window.__startUpload = () =>
    addFiles(DRIVE, "", [new File([new Uint8Array(64 * 1024)], "upload.bin")]);
  return null;
}

function ExposeToast(): null {
  const toast = useToast();
  useEffect(() => {
    window.__toast = toast;
  }, [toast]);
  return null;
}

const LOCALE = new URLSearchParams(location.search).get("locale") === "ja" ? "ja" : "en";

function Shell({ children }: { children: ReactNode }): ReactElement {
  return (
    <NextIntlClientProvider locale={LOCALE} messages={LOCALE === "ja" ? jaMessages : enMessages}>
      <ToastProvider>
        <ExposeToast />
        <ProfileProvider>
          <CurrentDriveProvider>
            <AddonSlotsProvider>
              <ClipboardProvider>
                <SidebarProvider>
                  <ShortcutsProvider>
                    <AppShell>{children}</AppShell>
                    <UploadProgress />
                    <UploadStarter />
                  </ShortcutsProvider>
                </SidebarProvider>
              </ClipboardProvider>
            </AddonSlotsProvider>
          </CurrentDriveProvider>
        </ProfileProvider>
      </ToastProvider>
    </NextIntlClientProvider>
  );
}

function Listing(): ReactElement {
  const query = useSearchParams();
  return (
    <div data-testid="fixture-listing" className="p-4 text-sm">
      Listing
      {query.get("select") === "1" && (
        <SelectionBar
          count={1}
          selectedIds={new Set([VIDEO_ID])}
          totalCount={3}
          drive={DRIVE}
          currentPath=""
          onSelectAll={() => {}}
          onClear={() => {}}
          onComplete={() => {}}
        />
      )}
      {query.get("scrim") === "1" && (
        <DismissScrim
          data-testid="shell-scrim"
          onDismiss={() => {
            window.__scrimDismissed = (window.__scrimDismissed ?? 0) + 1;
          }}
        >
          {/* Where the native box sits: a tap there must reach the overlay. */}
          <div
            data-testid="shell-overlay-popup"
            onClick={() => {
              window.__overlayTaps = (window.__overlayTaps ?? 0) + 1;
            }}
            className="fixed bottom-4 right-4 h-[180px] w-[320px] bg-black/40 text-white"
          >
            A menu
          </div>
        </DismissScrim>
      )}
    </div>
  );
}

function Route(): ReactElement {
  install();
  const shell = new URLSearchParams(location.search).get("shell");
  if (shell) installShell(Number(shell));
  const pathname = usePathname();
  if (!pathname.startsWith(`/drive/${DRIVE}`)) {
    return (
      <Shell>
        <div data-testid="fixture-other-page" className="p-4 text-sm">
          Settings page
        </div>
      </Shell>
    );
  }
  return (
    <Shell>
      <div data-testid="page-content" className="h-below-header">
        <TwoPaneLayout drive={DRIVE} folderPath="" leftPane={<div className="p-2 text-sm">Tree</div>}>
          <Listing />
        </TwoPaneLayout>
      </div>
    </Shell>
  );
}

{
  const query = new URLSearchParams(location.search);
  const id = query.get("arrangement") ?? location.hash.slice(1);
  if (id === "mini-box") {
    window.__fixturePathname = query.get("path") ?? `/drive/${DRIVE}`;
    window.__fixtureSearchParams = new URLSearchParams(query.get("query") ?? `file=${VIDEO_ID}`);
  }
}

export const MINI_PLAYER_BOX_ARRANGEMENTS: Record<string, () => ReactElement> = {
  "mini-box": Route,
};
