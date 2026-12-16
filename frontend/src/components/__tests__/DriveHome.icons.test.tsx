import { clearAll } from "@/lib/shelfSnapshot";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

vi.mock("@/lib/api", () => ({
  getDriveFiles: () => Promise.resolve({ data: [], meta: { total: 0, page: 1, limit: 12 } }),
  getWatchHistory: () => Promise.resolve([]),
  getHomeShortcuts: () => Promise.resolve([]),
  getInboxCount: () => Promise.resolve(0),
}));

vi.mock("../AddonSlotsProvider", () => ({
  useAddonSlots: () => ({
    addons: {},
    catalogueDrive: "main",
    slots: {},
    loading: false,
    getSlotEntries: () => [],
    hasSlot: () => false,
  }),
}));

vi.mock("../PageHeader", () => ({ PageHeader: () => <div /> }));

vi.mock("../ProfileProvider", () => ({
  useProfile: () => ({ known: true, nickname: "viewer", setNickname: vi.fn(), clearNickname: vi.fn() }),
}));

function SectionStandIn({ title, icon }: { title?: string; icon?: ReactNode }) {
  return <section aria-label={title ?? "Continue"}>{icon}</section>;
}

vi.mock("../ContinueWatchingSection", () => ({ ContinueWatchingSection: SectionStandIn }));
vi.mock("../CarouselSection", () => ({ CarouselSection: SectionStandIn }));

import { DriveHome } from "../DriveHome";

beforeEach(() => {
  clearAll();
});

describe("DriveHome section icons", () => {
  it("draws Recently Viewed as a history mark and Recently Added as a new file", async () => {
    render(<DriveHome driveName="main" />);
    const iconOf = async (label: string) =>
      (await screen.findByRole("region", { name: label })).querySelector("svg")?.getAttribute("class");
    expect(await iconOf("Recently Viewed")).toContain("lucide-history");
    expect(await iconOf("Recently Added")).toContain("lucide-file-plus");
  });
});
