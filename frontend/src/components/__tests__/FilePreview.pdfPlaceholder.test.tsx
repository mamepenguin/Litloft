/**
 * SPEC-CORE-212: before the PDF viewer's code has loaded, `FilePreview` draws a
 * still, empty box in the desk colour where the viewer will be.
 */

import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";

import { FilePreview } from "../FilePreview";
import type { FileItem } from "@/types";

vi.mock("@/lib/api", () => ({
  getStreamUrl: (id: string) => `/api/files/${id}/stream`,
  getDownloadUrl: (id: string) => `/api/files/${id}/stream?download=true`,
  getThumbnailUrl: (id: string) => `/api/files/${id}/thumbnail`,
  thumbnailSrc: (item: { id: string; thumbnail_url?: string | null }) =>
    item.thumbnail_url || `/api/files/${item.id}/thumbnail`,
  getPreviewTextUrl: (id: string) => `/api/files/${id}/preview-text`,
}));

// The viewer's code never arrives, so whatever is drawn is the placeholder.
vi.mock("../PdfPreview", () => new Promise(() => {}));

const pdf = (): FileItem =>
  ({
    id: "file-1",
    filename: "doc.pdf",
    title: "Doc",
    description: "",
    drive: "main",
    folder_path: "",
    file_type: "document",
    mime_type: "application/pdf",
    thumbnail_url: "",
    has_thumbnail: false,
    file_size: 1,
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
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    modified_at: null,
  }) as FileItem;

describe("SPEC-CORE-212 the PDF placeholder", () => {
  it("SPEC-CORE-212 I7 draws no pulse and no text while the viewer's code loads", async () => {
    const { container } = render(<FilePreview file={pdf()} />);
    await new Promise((r) => setTimeout(r, 0));

    expect(container.querySelectorAll(".animate-pulse")).toHaveLength(0);
    expect(container.textContent).toBe("");
  });

  it("SPEC-CORE-212 I7 draws the placeholder in the desk colour, not the card colour", async () => {
    const { container } = render(<FilePreview file={pdf()} />);
    await new Promise((r) => setTimeout(r, 0));

    expect(container.querySelector(".bg-bg-elevated")).not.toBeNull();
    expect(container.querySelector(".bg-bg-card")).toBeNull();
  });
});
