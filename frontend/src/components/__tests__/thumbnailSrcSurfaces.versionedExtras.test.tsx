/**
 * SPEC-CORE-207 I3: versioned thumbnail URLs for RelatedFileRow,
 * PropertiesPanel and PassageList, where the item carries one.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { render, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";

import type { FileItem } from "@/types";
import type { FileRelationItem, RelatedFileSummary } from "@/lib/api";
import type { PassageGroup } from "@/lib/searchPassages";
import type { SearchPassage } from "@/lib/searchMerge";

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

vi.mock("@/components/AddonSlot", () => ({ AddonSlot: () => null }));

import { PropertiesPanel } from "../PropertiesPanel";
import { RelatedPanel } from "../FileDetail/related/RelatedPanel";
import { PassageList } from "../search/PassageList";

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

function thumbnailRequests(id: string): string[] {
  const urls: string[] = [];
  for (const el of document.querySelectorAll<HTMLElement>("*")) {
    for (const attr of ["src", "poster", "data-poster"]) {
      const value = el.getAttribute(attr);
      if (value) urls.push(value);
    }
    const bg = el.style?.backgroundImage ?? "";
    for (const match of bg.matchAll(/url\(["']?([^"')]+)["']?\)/g)) urls.push(match[1]);
  }
  return urls.filter((url) => url.startsWith(plain(id)));
}

function expectOnlyVersioned(id: string) {
  const seen = thumbnailRequests(id);
  expect(seen.length).toBeGreaterThan(0);
  expect([...new Set(seen)]).toEqual([versioned(id)]);
}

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
        file: file as unknown as RelatedFileSummary,
      } as unknown as FileRelationItem,
    ]}
    addonSlotProps={{ fileId: "f1" }}
  />
);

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
            makeFile(id, {
              file_type: "video",
              mime_type: "video/mp4",
              filename: `name-${id}.mp4`,
              thumbnail_url: thumbnailUrl(id),
            }),
          ),
      });
    }),
  );

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("SPEC-CORE-207 I3 versioned thumbnail surfaces", () => {
  it("SPEC-CORE-207 RelatedFileRow", () => {
    render(
      relatedPanel(
        makeFile("relv", {
          file_type: "video",
          mime_type: "video/mp4",
          filename: "relv.mp4",
        }),
      ),
    );
    expectOnlyVersioned("relv");
  });

  it("SPEC-CORE-207 PropertiesPanel", async () => {
    stubFileFetch((id) => versioned(id));
    render(<PropertiesPanel frontmatter={{ source_file_ids: ["srcv"] }} />);

    await waitFor(() => expect(thumbnailRequests("srcv").length).toBeGreaterThan(0));
    expectOnlyVersioned("srcv");
  });

  it("SPEC-CORE-207 PassageList", () => {
    const file = makeFile("padv", {
      file_type: "video",
      mime_type: "video/mp4",
      filename: "padv.mp4",
    });
    const passage: SearchPassage = {
      kind: "utterance",
      start: 1,
      end: 2,
      page: null,
      section: null,
      section_title: null,
      chunk_index: 0,
      text: "matched text",
      score: 1,
      keyword: false,
      highlight_terms: [],
      frame_url: null,
    };
    const group: PassageGroup = {
      fileId: file.id,
      filename: file.filename,
      fileType: file.file_type,
      file,
      bestScore: passage.score,
      passages: [passage],
    };
    render(<PassageList state="listed" groups={[group]} filesCount={1} />);
    expectOnlyVersioned("padv");
  });
});
