/**
 * SPEC-CORE-212: a PDF's Pages tab is in the inspector from file detail's first
 * frame, before the viewer has published anything about the document.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { Profiler } from "react";

import { FileDetailContent } from "../../FileDetailContent";
import {
  loaded,
  makeFile,
  publishedPdfState,
  relationMocks,
  setApiResponses,
  setViewport,
  slotMocks,
  usePolicyMock,
} from "./harness";

vi.mock("next/navigation", () => ({
  usePathname: () => "/drive/main",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("../../FilePreview", async () => ({
  FilePreview: (await import("./harness")).FilePreviewStub,
}));
vi.mock("../../ActiveSummaryHost", async () => ({
  ActiveSummaryHost: (await import("./harness")).ActiveSummaryHostStub,
}));
vi.mock("../related/RelatedPanel", async () => ({
  RelatedPanel: (await import("./harness")).RelatedPanelStub,
}));
vi.mock("../related/useFileRelations", async () => ({
  useFileRelations: (await import("./harness")).useFileRelationsStub,
}));

beforeEach(() => {
  relationMocks.value = [];
});
vi.mock("../../ExifSection", async () => ({
  ExifSection: (await import("./harness")).ExifSectionStub,
}));
vi.mock("../../AddonSlotsProvider", async () => ({
  useAddonSlots: (await import("./harness")).useAddonSlotsStub,
}));
vi.mock("../../AddonSlot", async () => {
  const harness = await import("./harness");
  return {
    AddonSlot: harness.AddonSlotStub,
    SlotEntryRenderer: harness.SlotEntryRendererStub,
  };
});
vi.mock("@/hooks/usePolicy", async () => ({
  usePolicy: (await import("./harness")).usePolicyMock,
}));
vi.mock("../../CommentSection", async () => ({
  CommentSection: (await import("./harness")).CommentSectionStub,
}));
// The real one pulls in react-pdf, whose worker needs a canvas jsdom has
// not got. What this suite asks is whether the tab exists, not what is
// drawn inside it; `usePdfState` is the real hook, so the condition that
// decides the tab is still the production one.
vi.mock("../pdf/PdfPagesTab", () => ({
  PdfPagesTab: () => <div data-testid="pdf-pages-tab" />,
}));

vi.mock("../../EditableTagChips", async () => ({
  EditableTagChips: (await import("./harness")).EditableTagChipsStub,
}));
vi.mock("../../FavoriteButton", async () => ({
  FavoriteButton: (await import("./harness")).FavoriteButtonStub,
}));
vi.mock("../../FileActions", async () => ({
  FileActions: (await import("./harness")).FileActionsStub,
}));
vi.mock("../../CastButton", async () => ({
  CastButton: (await import("./harness")).CastButtonStub,
}));
vi.mock("../../ChaptersPanel", async () => ({
  ChaptersPanel: (await import("./harness")).ChaptersPanelStub,
}));
const apiMocks = vi.hoisted(() => ({ getFile: vi.fn() }));
vi.mock("@/lib/api", () => ({
  getFile: apiMocks.getFile,
  getFileShared: (id: string) => apiMocks.getFile(id),
  recordFileView: vi.fn(),
  likeFile: vi.fn(),
  dislikeFile: vi.fn(),
  updateFile: vi.fn(),
}));
vi.mock("@/lib/recentlyPlayed", () => ({ addRecentlyPlayed: vi.fn() }));
vi.mock("../../SidebarProvider", async () => {
  const harness = await import("./harness");
  return {
    useSidebar: harness.useSidebarStub,
    useOverlaySidebar: harness.overlaySidebarSpy,
  };
});

const PDF = { mime_type: "application/pdf", file_type: "document" as const };

const tabs = () => screen.queryAllByRole("tab").map((tab) => tab.textContent?.trim());

beforeEach(() => {
  vi.clearAllMocks();
  usePolicyMock.mockReturnValue({ enabled: true, isLoading: false });
  slotMocks.occupied.clear();
  slotMocks.entries.clear();
  publishedPdfState.value = null;
  window.localStorage.clear();
  setViewport();
});

async function renderPdf(onFrame: () => void = () => {}) {
  setApiResponses(makeFile({ description: "Recorded on location.", folder_path: "Trips", ...PDF, has_chapters: false }));
  const utils = render(
    <Profiler id="file-detail" onRender={onFrame}>
      <FileDetailContent fileId="f1" drive="main" />
    </Profiler>,
  );
  await loaded();
  return utils;
}

describe("SPEC-CORE-212 the PDF's Pages tab", () => {
  it("SPEC-CORE-212 I8 is present before the document has loaded", async () => {
    await renderPdf();

    expect(tabs()).toContain("Pages");
  });

  it("SPEC-CORE-212 I8 is present in every frame that draws the inspector's tabs while the document has not loaded", async () => {
    const frames: string[][] = [];
    await renderPdf(() => frames.push(tabs()));

    const withTabs = frames.filter((t) => t.length > 0);
    expect(withTabs.length).toBeGreaterThan(0);
    for (const t of withTabs) expect(t).toContain("Pages");
  });
});
