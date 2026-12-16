/**
 * SPEC-CORE-207 I3: every surface that draws a file item's thumbnail asks for
 * the URL the server put on the item, so a card and the detail opened from it
 * request the same, cacheable URL.
 */

import { describe, it, expect, vi, beforeAll, afterEach } from "vitest";
import { render, waitFor } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";

import type { CollectionItemEntry, FileItem, FileItemWithMatch } from "@/types";
import type { FileRelationItem, ShelfItem } from "@/lib/api";

beforeAll(() => {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
      root = null;
      rootMargin = "";
      thresholds = [];
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
      root = null;
      rootMargin = "";
      thresholds = [];
    },
  );
});

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: { children: ReactNode; href: string; [key: string]: unknown }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/drive/main",
  useParams: () => ({ name: "main" }),
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));

vi.mock("@/components/ClipboardProvider", () => ({
  ClipboardProvider: ({ children }: { children: ReactNode }) => children,
  useClipboard: () => ({
    clipboard: null,
    copy: vi.fn(),
    cut: vi.fn(),
    paste: vi.fn(),
    clear: vi.fn(),
    isCut: () => false,
  }),
}));

vi.mock("@/hooks/useSelectedFile", () => ({
  useSelectedFile: () => ({ fileId: null, selectFile: vi.fn(), clearFile: vi.fn() }),
}));

vi.mock("@/components/FileDetail/FileActionRow", () => ({ FileActionRow: () => null }));
vi.mock("@/components/AddonSlot", () => ({ AddonSlot: () => null }));

import { FileCard } from "../FileCard";
import { JustifiedFileCell } from "../JustifiedFileCell";
import { FileListRow } from "../FileListRow";
import { TrashFileGrid } from "../trash/TrashFileGrid";
import { TrashFileList } from "../trash/TrashFileList";
import { MissingFileGrid } from "../missing/MissingFileGrid";
import { MissingFileList } from "../missing/MissingFileList";
import { CollectionItemsPane } from "../CollectionItemsPane";
import { ImageCanvas } from "../ImageCanvas";
import { PropertiesPanel } from "../PropertiesPanel";
import { VideoCard } from "../videoapp/VideoCard";
import { ReadingCard } from "../readingapp/ReadingCard";
import { MergedResultItem } from "../search/MergedResultItem";
import { RelatedPanel } from "../FileDetail/related/RelatedPanel";

const versioned = (id: string) => `/api/files/${id}/thumbnail?v=tok-${id}`;
const plain = (id: string) => `/api/files/${id}/thumbnail`;

function makeFile(id: string, overrides: Partial<FileItem> = {}): FileItem {
  return {
    image_width: 1600,
    image_height: 1200,
    id,
    filename: `${id}.jpg`,
    title: `Title ${id}`,
    description: "",
    drive: "main",
    folder_path: "",
    file_type: "image",
    mime_type: "image/jpeg",
    thumbnail_url: versioned(id),
    has_thumbnail: true,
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
    ...overrides,
  };
}

/** Every URL the rendered tree would make the browser fetch for `id`'s thumbnail. */
function thumbnailRequests(id: string): string[] {
  const urls: string[] = [];
  const add = (value: string | null | undefined) => {
    if (value) urls.push(value);
  };
  for (const el of document.querySelectorAll<HTMLElement>("*")) {
    add(el.getAttribute("src"));
    add(el.getAttribute("poster"));
    add(el.getAttribute("data-poster"));
    for (const part of (el.getAttribute("srcset") ?? "").split(",")) add(part.trim().split(/\s+/)[0]);
    const bg = el.style?.backgroundImage ?? "";
    for (const m of bg.matchAll(/url\(["']?([^"')]+)["']?\)/g)) add(m[1]);
  }
  return urls.filter((u) => u.startsWith(plain(id)));
}

function expectOnly(id: string, url: string) {
  const seen = thumbnailRequests(id);
  expect(seen.length).toBeGreaterThan(0);
  expect([...new Set(seen)]).toEqual([url]);
}

const expectOnlyVersioned = (id: string) => expectOnly(id, versioned(id));

const noop = () => {};

const VIDEO: Partial<FileItem> = { file_type: "video", mime_type: "video/mp4", duration: 600 };

const stubFileFetch = (thumbnailUrl: (id: string) => string) =>
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) => {
      const id = url.match(/\/files\/([^/?]+)/)?.[1] ?? "?";
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve(
            makeFile(id, { ...VIDEO, filename: `name-${id}.mp4`, thumbnail_url: thumbnailUrl(id) }),
          ),
      });
    }),
  );

const relatedPanel = (file: FileItem) => (
  <RelatedPanel
    relations={[
      {
        relation_id: 1,
        kind: "related",
        direction: "outgoing",
        origin: "internal",
        created_at: "2026-09-15T00:00:00Z",
        created_by: null,
        file,
      } as unknown as FileRelationItem,
    ]}
    addonSlotProps={{ fileId: "f1" }}
  />
);

const CASES: [string, string, () => ReactElement][] = [
  ["FileCard", "card", () => <FileCard file={makeFile("card")} />],
  ["JustifiedFileCell", "cell", () => <JustifiedFileCell file={makeFile("cell")} />],
  ["FileListRow", "row", () => <FileListRow file={makeFile("row")} />],
  [
    "TrashFileGrid",
    "tg",
    () => (
      <TrashFileGrid
        files={[makeFile("tg", { deleted_at: "2026-01-01T00:00:00Z" })]}
        onRestore={noop}
        onPurge={noop}
      />
    ),
  ],
  [
    "TrashFileList",
    "tl",
    () => (
      <TrashFileList
        files={[makeFile("tl", { deleted_at: "2026-01-01T00:00:00Z" })]}
        onRestore={noop}
        onPurge={noop}
      />
    ),
  ],
  [
    "MissingFileGrid",
    "mg",
    () => <MissingFileGrid files={[makeFile("mg", { missing_since: "2026-01-01T00:00:00Z" })]} onPurge={noop} />,
  ],
  [
    "MissingFileList",
    "ml",
    () => <MissingFileList files={[makeFile("ml", { missing_since: "2026-01-01T00:00:00Z" })]} onPurge={noop} />,
  ],
  [
    "CollectionItemsPane",
    "ci",
    () => (
      <CollectionItemsPane
        items={[{ id: 1, position: 0, file: makeFile("ci") } as CollectionItemEntry]}
        onMoveUp={noop}
        onMoveDown={noop}
        onRemove={noop}
      />
    ),
  ],
  ["ImageCanvas", "canvas", () => <ImageCanvas file={makeFile("canvas")} />],
  [
    "VideoCard",
    "vc",
    () => (
      <VideoCard
        item={makeFile("vc", { file_type: "video", mime_type: "video/mp4", filename: "vc.mp4", duration: 120 }) as ShelfItem}
        byline="byline"
      />
    ),
  ],
  [
    "ReadingCard",
    "rc",
    () => (
      <ReadingCard
        item={makeFile("rc", { file_type: "document", mime_type: "application/pdf", filename: "rc.pdf" }) as ShelfItem}
        drive="main"
      />
    ),
  ],
  [
    "MergedResultItem",
    "mr",
    () => (
      <MergedResultItem
        file={{ ...makeFile("mr"), match_meta: { filename: { score: 1 } } } as FileItemWithMatch}
        onSelect={noop}
      />
    ),
  ],
];

describe("SPEC-CORE-207 I3 a file item's thumbnail is requested at the URL the item carries", () => {
  it.each(CASES)("SPEC-CORE-207 I3 %s", (_name, id, mount) => {
    render(mount());
    expectOnlyVersioned(id);
  });
});

describe("SPEC-CORE-207 step 3 an item without a thumbnail_url falls back to the plain per-id URL", () => {
  it("SPEC-CORE-207 RelatedFileRow", () => {
    render(relatedPanel(makeFile("rel0", { thumbnail_url: "" })));
    expectOnly("rel0", plain("rel0"));
  });

  it("SPEC-CORE-207 PropertiesPanel", async () => {
    stubFileFetch(() => "");
    render(<PropertiesPanel frontmatter={{ source_file_ids: ["src0"] }} />);

    await waitFor(() => expect(thumbnailRequests("src0").length).toBeGreaterThan(0));
    expectOnly("src0", plain("src0"));
  });
});
