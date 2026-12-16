/**
 * SPEC-CORE-209 step 1: the drive page and the folder page remount their
 * listing whenever its subject changes, so every arrival goes through the
 * listing's mount path.
 */

import { clearAll } from "@/lib/shelfSnapshot";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render } from "@testing-library/react";
import { useEffect } from "react";

import DrivePage from "../page";
import FolderPage from "../[...path]/page";

const nav = vi.hoisted(() => ({
  params: { name: "main" } as Record<string, string | string[]>,
  search: new URLSearchParams(),
}));

vi.mock("next/navigation", () => ({
  useParams: () => nav.params,
  useSearchParams: () => nav.search,
}));

vi.mock("@/components/CurrentDriveProvider", () => ({
  useSetOverrideFolderPath: () => () => {},
}));

const life = vi.hoisted(() => ({ mounts: 0, unmounts: 0 }));

vi.mock("@/components/FolderBrowser", () => ({
  FolderBrowser: () => {
    useEffect(() => {
      life.mounts += 1;
      return () => {
        life.unmounts += 1;
      };
    }, []);
    return <div data-testid="listing" />;
  },
}));
vi.mock("@/components/DriveHome", () => ({ DriveHome: () => null }));
vi.mock("@/components/trash/TrashView", () => ({ TrashView: () => null }));
vi.mock("@/components/missing/MissingView", () => ({ MissingView: () => null }));
vi.mock("@/components/inbox", () => ({ InboxView: () => null }));

beforeEach(() => {
  life.mounts = 0;
  life.unmounts = 0;
});

/**
 * Mount the page at `from`, move it to `to`, render `to` once more, and report
 * how many listings were mounted: 2 means one remount for the move and none
 * for a render that changed nothing.
 */
function moveDrivePage(from: { drive?: string; query?: string }, to: { drive?: string; query?: string }) {
  nav.params = { name: from.drive ?? "main" };
  nav.search = new URLSearchParams(from.query ?? "");
  const view = render(<DrivePage />);
  nav.params = { name: to.drive ?? "main" };
  nav.search = new URLSearchParams(to.query ?? "");
  view.rerender(<DrivePage />);
  view.rerender(<DrivePage />);
  return life.mounts;
}

function moveFolderPage(from: { path: string[]; query?: string; drive?: string }, to: { path: string[]; query?: string; drive?: string }) {
  nav.params = { name: from.drive ?? "main", path: from.path };
  nav.search = new URLSearchParams(from.query ?? "");
  const view = render(<FolderPage />);
  nav.params = { name: to.drive ?? "main", path: to.path };
  nav.search = new URLSearchParams(to.query ?? "");
  view.rerender(<FolderPage />);
  view.rerender(<FolderPage />);
  return life.mounts;
}

beforeEach(() => {
  clearAll();
});

describe("SPEC-CORE-209 I6 the drive page remounts the listing on a drive, view or tag change", () => {
  it.each([
    ["the root to a view", {}, { query: "view=favorites" }],
    ["one view to another", { query: "view=favorites" }, { query: "view=liked" }],
    ["a view to the root", { query: "view=all" }, {}],
    ["the root to a tag", {}, { query: "tag=soup" }],
    ["one tag to another", { query: "tag=soup" }, { query: "tag=bread" }],
    ["a tag cleared", { query: "tag=soup" }, {}],
    ["another drive's root", { drive: "main" }, { drive: "other" }],
  ])("SPEC-CORE-209 remounts once when moving from %s", (_label, from, to) => {
    expect(moveDrivePage(from, to)).toBe(2);
    expect(life.unmounts).toBe(1);
  });
});

describe("SPEC-CORE-209 I6 the folder page remounts the listing on a drive, path or tag change", () => {
  it.each([
    ["one folder to another", { path: ["Photos"] }, { path: ["Videos"] }],
    ["a folder to its subfolder", { path: ["Photos"] }, { path: ["Photos", "2026"] }],
    ["a tag picked inside a folder", { path: ["Photos"] }, { path: ["Photos"], query: "tag=soup" }],
    ["a tag cleared inside a folder", { path: ["Photos"], query: "tag=soup" }, { path: ["Photos"] }],
    ["the same path in another drive", { path: ["Photos"] }, { path: ["Photos"], drive: "other" }],
  ])("SPEC-CORE-209 remounts once when moving from %s", (_label, from, to) => {
    expect(moveFolderPage(from, to)).toBe(2);
    expect(life.unmounts).toBe(1);
  });
});
