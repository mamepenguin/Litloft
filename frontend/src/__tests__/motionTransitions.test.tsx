/**
 * SPEC-CORE-214 I7, the `transition-all` sites: the trash and missing grid
 * cells and the batch-rename mode buttons animate only colours, so nothing
 * there transitions `all`, `width`, `height`, `box-shadow` or `padding`.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { layoutTransitionClasses } from "./helpers/motionClasses";

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getThumbnailUrl: (id: string) => `/thumb/${id}`,
  batchRename: vi.fn().mockResolvedValue({ renamed: 0, results: [] }),
}));
vi.mock("@/hooks/useRelativeDate", () => ({
  useRelativeDate: () => () => "recently",
}));
vi.mock("@/lib/cardGrid", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/cardGrid")>();
  return { ...actual, useCardColumns: () => 4 };
});

import { TrashFileGrid } from "@/components/trash/TrashFileGrid";
import { MissingFileGrid } from "@/components/missing/MissingFileGrid";
import { BatchRenameDialog } from "@/components/BatchRenameDialog";
import { ShortcutsProvider } from "@/components/ShortcutsProvider";

afterEach(cleanup);

const files = ["Quarterly plan", "holiday.mp4", "notes.md"].map((title, i) => ({
  id: `f${i}`,
  filename: `${title}.bin`,
  title,
  description: "",
  drive: "main",
  folder_path: "",
  file_type: "document",
  mime_type: "application/pdf",
  thumbnail_url: "",
  has_thumbnail: false,
  file_size: 1024,
  duration: 0,
  liked_at: null,
  is_favorite: false,
  tags: [],
  subtitles: [],
  deleted_at: "2026-08-01T00:00:00Z",
  missing_since: "2026-08-01T00:00:00Z",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
})) as never[];

describe("SPEC-CORE-214 I7 grid cells animate only colours", () => {
  it.each([
    ["trash grid", () => <TrashFileGrid files={files} selectable onRestore={vi.fn()} onPurge={vi.fn()} />],
    ["missing grid", () => <MissingFileGrid files={files} selectable onPurge={vi.fn()} />],
  ])("the %s's cells carry no transition of all, width, height, box-shadow or padding", (_name, ui) => {
    const { container } = render(ui());
    expect(container.querySelectorAll("*").length).toBeGreaterThan(10);
    expect(layoutTransitionClasses(container)).toEqual([]);
  });
});

describe("SPEC-CORE-214 I7 the batch-rename mode buttons", () => {
  it("animate only colours", () => {
    render(
      <ShortcutsProvider>
        <BatchRenameDialog
          open
          files={[
            { id: "f1", filename: "photo_a.jpg" },
            { id: "f2", filename: "photo_b.jpg" },
          ]}
          onComplete={vi.fn()}
          onCancel={vi.fn()}
        />
      </ShortcutsProvider>,
    );
    const modes = ["Regex", "Prefix / Suffix", "Template"].map((label) =>
      screen.getByRole("button", { name: label }),
    );
    for (const mode of modes) {
      expect(mode).not.toBeNull();
      expect(layoutTransitionClasses(mode!)).toEqual([]);
    }
  });
});
