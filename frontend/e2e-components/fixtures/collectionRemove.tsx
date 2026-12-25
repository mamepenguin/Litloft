/**
 * The real collection page for the selection-bar geometry fixture, on a drive
 * whose collection requests are answered in the fixture.
 */

import type { ReactElement, ReactNode } from "react";
import { NextIntlClientProvider } from "next-intl";

import { ClipboardProvider } from "@/components/ClipboardProvider";
import { CollectionDetail } from "@/components/CollectionDetail";
import { CurrentDriveProvider } from "@/components/CurrentDriveProvider";
import { ProfileProvider } from "@/components/ProfileProvider";
import { ShortcutsProvider } from "@/components/ShortcutsProvider";
import { SidebarProvider } from "@/components/SidebarProvider";
import { ToastProvider } from "@/components/ToastProvider";
import enMessages from "@/messages-core/en.json";
import jaMessages from "@/messages-core/ja.json";
import type { FileItem } from "@/types";

const DRIVE = "fixture";
const COLLECTION_ID = "colrm0000001";

function file(id: string, title: string): FileItem {
  return {
    image_width: null,
    image_height: null,
    id,
    filename: `${id}.pdf`,
    title,
    description: "",
    drive: DRIVE,
    folder_path: "",
    file_type: "document",
    mime_type: "application/pdf",
    thumbnail_url: "",
    has_thumbnail: false,
    file_size: 1024,
    duration: null,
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
  };
}

const FILES = [file("fil000000001", "File one"), file("fil000000002", "File two"), file("fil000000003", "File three")];
let items = FILES.map((entry, index) => ({ id: index + 1, position: index, file: entry }));

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

let fetchInstalled = false;
function installFetch() {
  if (fetchInstalled) return;
  fetchInstalled = true;
  const fallThrough = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const path = url.split("?")[0];
    const method = (init?.method ?? "GET").toUpperCase();
    if (!path.startsWith(`/api/drives/${DRIVE}/`) && !path.startsWith("/api/files/")) {
      return fallThrough(input, init);
    }
    if (path.includes("/api/addons/status")) {
      return Promise.resolve(json({ addons: {}, slots: {} }));
    }
    if (path === `/api/drives/${DRIVE}/collections/${COLLECTION_ID}` && method === "GET") {
      return Promise.resolve(
        json({
          id: COLLECTION_ID,
          name: "Collection",
          description: null,
          drive: DRIVE,
          on_home: false,
          items,
          created_at: "2026-01-01T00:00:00Z",
          updated_at: "2026-01-01T00:00:00Z",
        }),
      );
    }
    if (path === `/api/drives/${DRIVE}/collections` && method === "GET") {
      return Promise.resolve(
        json([
          {
            id: COLLECTION_ID,
            name: "Collection",
            description: null,
            drive: DRIVE,
            item_count: items.length,
            first_file_id: items[0]?.file.id ?? null,
            created_at: "2026-01-01T00:00:00Z",
            updated_at: "2026-01-01T00:00:00Z",
          },
        ]),
      );
    }
    if (path === `/api/drives/${DRIVE}/collections/${COLLECTION_ID}/items/remove` && method === "POST") {
      const body = JSON.parse(String(init?.body ?? "{}")) as { file_ids?: string[] };
      const ids = new Set(body.file_ids ?? []);
      items = items.filter((entry) => !ids.has(entry.file.id));
      return Promise.resolve(
        json({
          id: COLLECTION_ID,
          name: "Collection",
          description: null,
          drive: DRIVE,
          on_home: false,
          items,
          created_at: "2026-01-01T00:00:00Z",
          updated_at: "2026-01-01T00:00:00Z",
        }),
      );
    }
    if (path.startsWith(`/api/files/`) && method === "GET") {
      const id = path.split("/")[3];
      const found = FILES.find((entry) => entry.id === id);
      return Promise.resolve(found ? json(found) : json({ detail: "Not found" }, 404));
    }
    return Promise.resolve(json([]));
  };
}

function Providers({ locale, children }: { locale: "en" | "ja"; children: ReactNode }): ReactElement {
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={locale === "ja" ? jaMessages : enMessages}
    >
      <ToastProvider>
        <ProfileProvider>
          <CurrentDriveProvider>
            <ClipboardProvider>
              <SidebarProvider>
                <ShortcutsProvider>{children}</ShortcutsProvider>
              </SidebarProvider>
            </ClipboardProvider>
          </CurrentDriveProvider>
        </ProfileProvider>
      </ToastProvider>
    </NextIntlClientProvider>
  );
}

function CollectionRemovePage({ locale }: { locale: "en" | "ja" }): ReactElement {
  installFetch();
  return (
    <Providers locale={locale}>
      <div className="min-h-screen bg-bg-primary">
        <CollectionDetail drive={DRIVE} collectionId={COLLECTION_ID} />
      </div>
    </Providers>
  );
}

export const COLLECTION_REMOVE_ARRANGEMENTS: Record<string, () => ReactElement> = {
  "collection-remove-en": () => <CollectionRemovePage locale="en" />,
  "collection-remove-ja": () => <CollectionRemovePage locale="ja" />,
};
