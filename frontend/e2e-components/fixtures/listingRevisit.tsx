/**
 * The real FolderBrowser inside a real scrolling section, with the listing
 * API answered from memory. The page drives it through `window`:
 *
 * - `__listingShow(folder)` mounts the listing for `folder` (a new mount for
 *   every call, as a route change does), or nothing for `null`;
 * - `__listingHold(true)` holds every listing answer until `__listingHold(false)`;
 * - `__listingSetFiles(folder, ids)` changes what the folder answers with;
 * - `__listingEvent()` sends a structure event for the drive.
 */

import { useEffect, useRef, useState, type ReactElement } from "react";
import { flushSync } from "react-dom";
import { NextIntlClientProvider } from "next-intl";

import enMessages from "@/messages-core/en.json";
import { ClipboardProvider } from "@/components/ClipboardProvider";
import { ProfileProvider } from "@/components/ProfileProvider";
import { ToastProvider } from "@/components/ToastProvider";
import { CurrentDriveProvider } from "@/components/CurrentDriveProvider";
import { FolderBrowser } from "@/components/FolderBrowser";
import { WebSocketContext } from "@/components/WebSocketProvider";
import { ScrollContainerContext } from "@/lib/scrollContainer";
import type { WebSocketEvent } from "@/types";

export const LISTING_DRIVE = "fixture";
export const ROWS_PER_FOLDER = 30;

declare global {
  interface Window {
    __listingShow?: (folder: string | null) => void;
    __listingHold?: (hold: boolean) => void;
    __listingSetFiles?: (folder: string, ids: string[]) => void;
    __listingEvent?: () => void;
    __listingRequests?: string[];
  }
}

function file(id: string, folder: string): Record<string, unknown> {
  return {
    id,
    filename: `${id}.md`,
    title: `Title ${id}`,
    description: "",
    drive: LISTING_DRIVE,
    folder_path: folder,
    file_type: "document",
    mime_type: "text/markdown",
    thumbnail_url: "",
    has_thumbnail: false,
    file_size: 1024,
    duration: null,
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
    created_at: "2026-01-01T00:00:00",
    updated_at: "2026-01-01T00:00:00",
    modified_at: null,
  };
}

const filesByFolder = new Map<string, string[]>();
const idsFor = (folder: string) =>
  filesByFolder.get(folder) ?? Array.from({ length: ROWS_PER_FOLDER }, (_, i) => `${folder}-${i}`);

let holding = false;
const held: (() => void)[] = [];

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });

function installFetch(): void {
  window.__listingRequests = [];
  window.fetch = (input: RequestInfo | URL) => {
    const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(raw, "http://fixture.invalid");
    const answerWith = (body: () => unknown): Promise<Response> => {
      window.__listingRequests!.push(`${url.pathname}${url.search}`);
      if (!holding) return Promise.resolve(json(body()));
      return new Promise((resolve) => held.push(() => resolve(json(body()))));
    };
    if (url.pathname === `/api/drives/${LISTING_DRIVE}/files`) {
      const folder = url.searchParams.get("path") ?? "";
      const limit = Number(url.searchParams.get("limit") ?? "30");
      return answerWith(() => {
        const items = idsFor(folder).map((id) => file(id, folder));
        return { data: items.slice(0, limit), meta: { total: items.length, page: 1, limit } };
      });
    }
    if (url.pathname === `/api/drives/${LISTING_DRIVE}/folders`) return answerWith(() => []);
    return Promise.resolve(json([]));
  };
}

export function ListingRevisitArrangement(): ReactElement {
  const scrollRef = useRef<HTMLElement | null>(null);
  const [folder, setFolder] = useState<string | null>(null);
  const [mountId, setMountId] = useState(0);
  const [lastEvent, setLastEvent] = useState<WebSocketEvent | null>(null);

  useEffect(() => {
    installFetch();
    window.__listingShow = (next) =>
      flushSync(() => {
        setFolder(next);
        setMountId((n) => n + 1);
      });
    window.__listingHold = (hold) => {
      holding = hold;
      if (!hold) for (const release of held.splice(0)) release();
    };
    window.__listingSetFiles = (f, ids) => {
      filesByFolder.set(f, ids);
    };
    window.__listingEvent = () =>
      setLastEvent({ event: "drive.structure_changed", data: { drive: LISTING_DRIVE } });
  }, []);

  return (
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <ProfileProvider>
        <ToastProvider>
          <ClipboardProvider>
            <CurrentDriveProvider>
              <WebSocketContext.Provider value={{ lastEvent, connected: true }}>
                <ScrollContainerContext.Provider value={scrollRef}>
                  {folder !== null && (
                    <section
                      id="listing-scroller"
                      ref={scrollRef}
                      className="bg-bg-primary"
                      style={{ height: "480px", overflowY: "auto" }}
                    >
                      <FolderBrowser key={mountId} driveName={LISTING_DRIVE} folderPath={folder} />
                    </section>
                  )}
                </ScrollContainerContext.Provider>
              </WebSocketContext.Provider>
            </CurrentDriveProvider>
          </ClipboardProvider>
        </ToastProvider>
      </ProfileProvider>
    </NextIntlClientProvider>
  );
}
