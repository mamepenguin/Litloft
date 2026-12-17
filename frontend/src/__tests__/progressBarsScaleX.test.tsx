/**
 * SPEC-CORE-214 I7: a progress bar's fill is drawn at the track's width and
 * scaled with `scaleX(fraction)`, never sized with a percentage width.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { percentWidths, scaleXFills } from "./helpers/motionClasses";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/admin",
}));
vi.mock("@/components/AddonSlot", () => ({ AddonSlot: () => null }));
vi.mock("@/components/DuplicatesSection", () => ({ DuplicatesSection: () => null }));
vi.mock("@/hooks/useWebSocket", () => ({ useWebSocket: () => null }));
vi.mock("@/components/FolderPicker", () => ({
  FolderPicker: () => <div data-testid="folder-picker" />,
}));

const mockGetDashboard = vi.fn();
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getDashboard: (...args: unknown[]) => mockGetDashboard(...args),
}));

import AdminDashboardPage from "@/app/admin/page";
import { MarkdownImagesPresenter } from "@/app/admin/markdown-images/MarkdownImagesPresenter";
import type { MarkdownImageImportJob } from "@/lib/markdownImageImport";

afterEach(cleanup);

describe("SPEC-CORE-214 I7 the admin usage bar", () => {
  it("fills a quarter-used filesystem with scaleX(0.25) and no percentage width", async () => {
    mockGetDashboard.mockResolvedValue({
      drives: [
        {
          name: "Media",
          file_count: 1,
          file_types: { video: 1 },
          readonly: false,
          is_scanning: false,
          last_scanned_at: null,
        },
      ],
      system: {
        total_files: 1,
        trash_count: 0,
        db_size_bytes: 1,
        thumbnail_cache_bytes: 1,
        converted_cache_bytes: 1,
        upload_temp_bytes: 1,
        uptime_seconds: 60,
        filesystems: [
          { mount_label: "data", total_bytes: 4000, used_bytes: 1000, free_bytes: 3000, drives: ["Media"] },
        ],
      },
    });

    const { container } = render(<AdminDashboardPage />);
    await screen.findAllByRole("heading", { level: 3 });

    expect(percentWidths(container)).not.toContain("25%");
    expect(scaleXFills(container).some((f) => Math.abs(f - 0.25) < 1e-6)).toBe(true);
  });
});

describe("SPEC-CORE-214 I7 the markdown-images progress bar", () => {
  it("fills a job a quarter done with scaleX(0.25) and no percentage width", () => {
    const job = {
      job_id: "job-1",
      analysis_id: "analysis-1",
      drive: "recipes",
      allowed_hosts: ["images.example.com"],
      state: "running",
      total: 8,
      processed: 2,
      succeeded: 2,
      reused: 0,
      skipped: 0,
      conflicts: 0,
      failed: 0,
      current_file: "a.md",
      recent_errors: [],
      results: [],
    } as unknown as MarkdownImageImportJob;

    const { container } = render(
      <MarkdownImagesPresenter
        drives={[{ name: "recipes", protected: false, file_count: 1000 }]}
        drive="recipes"
        folderPath=""
        recursive
        analysis={null}
        selectedHosts={new Set<string>()}
        job={job}
        loading={false}
        error={null}
        onDriveChange={vi.fn()}
        onFolderPathChange={vi.fn()}
        onRecursiveChange={vi.fn()}
        onAnalyze={vi.fn()}
        onHostToggle={vi.fn()}
        onImport={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    expect(percentWidths(container)).not.toContain("25%");
    expect(scaleXFills(container).some((f) => Math.abs(f - 0.25) < 1e-6)).toBe(true);
  });
});
