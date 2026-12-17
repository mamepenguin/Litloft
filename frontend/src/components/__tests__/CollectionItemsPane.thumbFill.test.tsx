/**
 * SPEC-CORE-215: a queue thumbnail's box shows a fill until its picture is
 * drawn, so the row is not an empty hole while the thumbnail loads.
 */

import { describe, it, expect, vi } from "vitest";
import { render } from "@testing-library/react";

import { CollectionItemsPane } from "../CollectionItemsPane";
import type { CollectionItemEntry, FileItem } from "@/types";

vi.mock("@/hooks/useSelectedFile", () => ({
  useSelectedFile: () => ({ fileId: null, selectFile: vi.fn(), clearFile: vi.fn() }),
}));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getThumbnailUrl: (id: string) => `/api/files/${id}/thumbnail`,
}));

function makeFile(id: string): FileItem {
  return {
    image_width: 1200,
    image_height: 800,
    id,
    filename: `${id}.jpg`,
    title: `File ${id}`,
    description: "",
    drive: "main",
    folder_path: "",
    file_type: "image",
    mime_type: "image/jpeg",
    thumbnail_url: `/api/files/${id}/thumbnail`,
    has_thumbnail: true,
    file_size: 100,
    duration: null,
    liked_at: null,
    is_favorite: false,
    tags: [],
    subtitles: [],
    deleted_at: null,
    missing_since: null,
    trust_tier: "verified",
    trust_reviewed_at: null,
    created_at: "",
    updated_at: "",
    modified_at: null,
  };
}

const items: CollectionItemEntry[] = [
  { id: 1, position: 0, file: makeFile("a") },
  { id: 2, position: 1, file: makeFile("b") },
];

describe("SPEC-CORE-215 the collection queue thumbnails", () => {
  it("draws each thumbnail in a box with the bg-bg-elevated fill before its picture loads", () => {
    const { container } = render(
      <CollectionItemsPane items={items} onMoveUp={vi.fn()} onMoveDown={vi.fn()} onRemove={vi.fn()} />,
    );
    const thumbs = [...container.querySelectorAll<HTMLImageElement>('img[src*="/thumbnail"]')];
    expect(thumbs).toHaveLength(2);
    for (const img of thumbs) {
      const filled =
        img.classList.contains("bg-bg-elevated") ||
        (img.parentElement?.classList.contains("bg-bg-elevated") ?? false);
      expect(filled, img.getAttribute("src") ?? "").toBe(true);
    }
  });
});
