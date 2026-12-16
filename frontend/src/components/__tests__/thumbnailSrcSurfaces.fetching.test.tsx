/**
 * SPEC-CORE-207 I3 for the surfaces that load their items or hand the
 * thumbnail to a player: the file preview's poster, the duplicates list and
 * the inbox rows.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";

import type { DuplicatesResponse, FileItem } from "@/types";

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
    drive: "media",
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

const api = vi.hoisted(() => ({
  getDrives: vi.fn(),
  getDuplicates: vi.fn(),
}));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getDrives: (...args: unknown[]) => api.getDrives(...args),
  getDuplicates: (...args: unknown[]) => api.getDuplicates(...args),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/drive/media",
  useParams: () => ({ name: "media" }),
  useSearchParams: () => new URLSearchParams("view=inbox"),
}));

vi.mock("../VideoPlayer", () => ({
  VideoPlayer: ({ videoId, posterUrl }: { videoId: string; posterUrl?: string }) => (
    <div data-testid="video-player" data-poster={posterUrl ?? ""}>
      {videoId}
    </div>
  ),
}));
vi.mock("../loft/LoftPlayer", () => ({
  default: ({ fileId, posterUrl }: { fileId: string; posterUrl?: string }) => (
    <div data-testid="loft-player" data-poster={posterUrl ?? ""}>
      {fileId}
    </div>
  ),
}));
vi.mock("../AddonSlot", () => ({ AddonSlot: () => null }));

vi.mock("@/hooks/useIsMobile", () => ({ useIsMobile: () => false }));
vi.mock("@/components/player/hooks/usePointerMode", () => ({
  usePointerMode: () => "fine" as const,
}));
vi.mock("@/components/UploadZone", () => ({
  UploadZone: ({ children }: { children?: ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/FileContextMenu", () => ({ FileContextMenu: () => null }));
vi.mock("@/components/inbox/useInboxStages", () => ({ useInboxStages: () => ({}) }));
vi.mock("@/components/SelectionBar", () => ({ SelectionBar: () => null }));

const inbox = vi.hoisted(() => ({ files: [] as Record<string, unknown>[] }));
vi.mock("@/components/inbox/useInboxData", () => ({
  useInboxData: () => {
    const items = inbox.files.map((file) => ({
      file,
      arrived_at: "2026-11-17T10:00:00Z",
      source: "upload",
      source_i18n_key: "inbox.sourceUpload",
    }));
    return {
      items,
      visibleItems: items,
      openCount: items.length,
      loading: false,
      loadingMore: false,
      sentinelRef: { current: null },
      reload: vi.fn(),
      hide: vi.fn(),
      restoreHidden: vi.fn(),
      settle: vi.fn(),
    };
  },
}));

import { FilePreview } from "../FilePreview";
import { DuplicatesSection } from "../DuplicatesSection";
import { InboxView } from "../inbox/InboxView";

function thumbnailRequests(id: string): string[] {
  const urls: string[] = [];
  for (const el of document.querySelectorAll<HTMLElement>("*")) {
    for (const attr of ["src", "poster", "data-poster"]) {
      const v = el.getAttribute(attr);
      if (v) urls.push(v);
    }
    const bg = el.style?.backgroundImage ?? "";
    for (const m of bg.matchAll(/url\(["']?([^"')]+)["']?\)/g)) urls.push(m[1]);
  }
  return urls.filter((u) => u.startsWith(plain(id)));
}

const expectOnlyVersioned = (id: string) => {
  const seen = thumbnailRequests(id);
  expect(seen.length).toBeGreaterThan(0);
  expect([...new Set(seen)]).toEqual([versioned(id)]);
};

beforeEach(() => {
  api.getDrives.mockResolvedValue([{ name: "media", protected: false }]);
  api.getDuplicates.mockResolvedValue({ groups: [], total_groups: 0, total_wasted_bytes: 0 });
  inbox.files = [];
});

describe("SPEC-CORE-207 I3 surfaces that load or hand on a thumbnail", () => {
  it.each([
    ["video-player", { file_type: "video", mime_type: "video/mp4", filename: "fp.mp4" }],
    [
      "loft-player",
      { file_type: "video", mime_type: "application/vnd.litloft.loft+json", filename: "fp.loft" },
    ],
  ] as const)("SPEC-CORE-207 I3 FilePreview gives %s the item's thumbnail_url as its poster", (testId, kind) => {
    render(<FilePreview file={makeFile("fp", kind as Partial<FileItem>)} />);
    expect(screen.getByTestId(testId)).toHaveAttribute("data-poster", versioned("fp"));
  });

  it("SPEC-CORE-207 I3 DuplicatesSection", async () => {
    const response: DuplicatesResponse = {
      groups: [
        {
          hash: "abc",
          total_size: 2048,
          files: [
            makeFile("dup1", { filename: "photo.jpg", folder_path: "/a" }),
            makeFile("dup2", { filename: "photo.jpg", folder_path: "/b" }),
          ],
        },
      ],
      total_groups: 1,
      total_wasted_bytes: 1024,
    } as DuplicatesResponse;
    api.getDuplicates.mockResolvedValue(response);

    render(<DuplicatesSection />);
    await screen.findByRole("option", { name: "media" });
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "media" } });
    fireEvent.click(await screen.findByText("photo.jpg"));

    await waitFor(() => expect(thumbnailRequests("dup1").length).toBeGreaterThan(0));
    expectOnlyVersioned("dup1");
    expectOnlyVersioned("dup2");
  });

  it("SPEC-CORE-207 I3 InboxRow", () => {
    inbox.files = [
      makeFile("in1", { file_type: "video", mime_type: "video/mp4", filename: "in1.mp4" }) as unknown as Record<
        string,
        unknown
      >,
    ];
    render(<InboxView driveName="media" />);
    expectOnlyVersioned("in1");
  });
});
