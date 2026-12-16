import { clearAll } from "@/lib/shelfSnapshot";
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, cleanup, screen, fireEvent } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { stripComments } from "./helpers/sourceScan";

import { DriveHome } from "@/components/DriveHome";
import { EmptyState } from "@/components/EmptyState";
import { FolderBrowser } from "@/components/FolderBrowser";
import { FolderToolbar } from "@/components/folder/FolderToolbar";
import { SelectionBar } from "@/components/SelectionBar";
import type { FileItem } from "@/types";
import { accentFills } from "./helpers/accentFills";

/**
 * Stubbed, and it costs this file a blind spot worth naming: an addon
 * contributing a control to a core screen spends from the same budget.
 * The folder toolbar no longer offers a place on the bar for one, but
 * other screens do, and what those addons draw is their choice rather
 * than this file's guarantee.
 *
 * The stub is not a shortcut. `frontend/src/addons/*` is a gitignored
 * link tree over the `addons/*` submodules, built by `setup-addons.sh`
 * (`.github/workflows/ci.yml`), so a core assertion
 * about an addon's pixels would pass or fail on what a checkout happens
 * to hold — the failure `button-adoption.test.ts` was already fixed for
 * once. Addon-owned screens are counted in the addon's own repository
 * instead.
 */
vi.mock("@/components/AddonSlot", () => ({ AddonSlot: () => null }));

// Everything below is scaffolding for the drive root: it needs a router, a
// data source and a grid before it will draw its toolbar at all. `Button`
// and `AddButton` are deliberately real — they are what is being measured.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/drive/main",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({ name: "main" }),
}));
vi.mock("next/link", () => ({
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  default: ({ children, ...props }: any) => <a {...props}>{children}</a>,
}));
vi.mock("@/components/UploadZone", () => ({
  UploadZone: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/SortButton", () => ({ SortButton: () => <button>sort</button> }));
vi.mock("@/components/TreeToggle", () => ({ TreeToggle: () => <button>tree</button> }));
vi.mock("@/components/FileGrid", () => ({ FileGrid: () => <div data-testid="grid" /> }));
vi.mock("@/components/FileList", () => ({ FileList: () => <div data-testid="list" /> }));

// Module-level and mutable, so it carries between `describe` blocks unless
// something puts it back. `mockProfile` above is the same shape and this
// file already learned that lesson from it, so the reset is global rather
// than per-describe: a block that never mentions the clipboard is exactly
// the one that will not think to reset it.
const mockClipboard: { clipboard: unknown } = { clipboard: null };
vi.mock("@/components/ClipboardProvider", () => ({
  useClipboard: () => ({ ...mockClipboard, clear: vi.fn(), copy: vi.fn(), cut: vi.fn(), paste: vi.fn(), isCut: () => false }),
}));
// The drive root's own screen is `DriveHome`; the listing of its children
// is the Library screen, which is a different screen with a budget of its
// own. Both are asserted in this file, each by rendering itself.
//
// **`useProfile` is not ambient, and stubbing it hides a state.**
// `hasProfile` gates both watch-history rows out of the tree, and their
// cards draw a `bg-accent` progress bar, so a nickname plus one
// half-watched file is a screen this file would otherwise never render —
// the failure the `SCREENS` docblock warns about. `mockProfile` is
// mutable and the last case below sets it.
const mockProfile = { known: true, nickname: null as string | null };
vi.mock("@/components/ProfileProvider", () => ({
  useProfile: () => ({ known: true,
    nickname: mockProfile.nickname,
    setNickname: vi.fn(),
    clearNickname: vi.fn(),
  }),
}));
vi.mock("@/components/SidebarProvider", () => ({
  useSidebar: () => ({ isOpen: false, toggle: vi.fn(), close: vi.fn(), refreshKey: 0, requestRefresh: vi.fn() }),
}));
vi.mock("@/hooks/useDragAndDrop", () => ({
  useDragAndDrop: () => ({
    dragState: { isDragging: false, draggedFolderPath: null, draggedFileIdSet: new Set() },
    handleDragStart: vi.fn(),
    handleFolderDragStart: vi.fn(),
    handleDragEnd: vi.fn(),
    getDropTargetProps: vi.fn(),
    isDropTarget: () => false,
    isDropDisabled: () => false,
  }),
}));
vi.mock("@/components/ConfirmDialog", () => ({ ConfirmDialog: () => null }));
vi.mock("@/components/MoveDialog", () => ({ MoveDialog: () => null }));
vi.mock("@/components/CollectionPicker", () => ({ CollectionPicker: () => null }));
vi.mock("@/components/BatchRenameDialog", () => ({ BatchRenameDialog: () => null }));

const mockGetDriveFiles = vi.fn();
const mockGetWatchHistory = vi.fn();
vi.mock("@/lib/api", () => {
  class ApiStatusError extends Error {
    constructor(readonly status: number, message: string) {
      super(message);
      this.name = "ApiStatusError";
    }
  }
  return {
    ApiStatusError,
    getDriveFiles: (...args: unknown[]) => mockGetDriveFiles(...args),
    getFolders: vi.fn().mockResolvedValue([]),
    getPins: vi.fn().mockResolvedValue([]),
    getWatchHistory: (...args: unknown[]) => mockGetWatchHistory(...args),
    getHomeShortcuts: vi.fn().mockResolvedValue([]),
    addPin: vi.fn(),
    removePin: vi.fn(),
    deleteFile: vi.fn(),
    renameFile: vi.fn(),
    moveFile: vi.fn(),
    getThumbnailUrl: (id: string) => `/api/files/${id}/thumbnail`,
    thumbnailSrc: (item: { id: string; thumbnail_url?: string | null }) => item.thumbnail_url || `/api/files/${item.id}/thumbnail`,
    getDownloadUrl: (id: string) => `/api/files/${id}/stream?download=true`,
    getStreamUrl: (id: string) => `/api/files/${id}/stream`,
    scanDrive: vi.fn(),
    createFolder: vi.fn(),
    batchDelete: vi.fn(),
    batchGetFiles: vi.fn(),
    batchMove: vi.fn(),
    batchPurge: vi.fn(),
    batchRestore: vi.fn(),
    batchTag: vi.fn(),
  };
});

function playableFile(): FileItem {
  return {
    image_width: null,
    image_height: null,
    id: "f1", filename: "a.mp4", title: "a", description: "", drive: "main",
    folder_path: "", file_type: "video", mime_type: "video/mp4",
    thumbnail_url: "", has_thumbnail: false, file_size: 1, duration: 10,
    liked_at: null, is_favorite: false, tags: [], subtitles: [],
    deleted_at: null, missing_since: null, trust_tier: "verified",
    trust_reviewed_at: null, created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    modified_at: null,
  };
}

const folderProps = {
  isSpecialView: false,
  isWriteDestination: true,
  tagFilter: null,
  hasPlayableFiles: false,
  sort: "created_at" as const,
  order: "desc" as const,
  typeFilter: null,
  total: 42,
  selectable: false,
  scanning: false,
  creatingFolder: false,
  newFolderName: "",
  folderError: null,
  fileIds: ["file-1"],
  drive: "test-drive",
  viewMode: "grid" as const,
  onSortChange: vi.fn(),
  onTypeFilterChange: vi.fn(),
  onTrustFilterChange: vi.fn(),
  onViewChange: vi.fn(),
  onToggleSelectable: vi.fn(),
  onScan: vi.fn(),
  onPlayAll: vi.fn(),
  onSetCreatingFolder: vi.fn(),
  onSetNewFolderName: vi.fn(),
  onSetFolderError: vi.fn(),
  onCreateFolder: vi.fn(),
  onReshuffle: vi.fn(),
};

/**
 * Every core screen under the budget, and the file that asserts it.
 *
 * Two of them are rendered below, where the setup is cheap. The rest are
 * asserted in their own test files, because reproducing a screen's mocks
 * in a second place is how two copies of a screen's setup start
 * disagreeing — `TrashView` alone needs eight. **A list of screens is
 * prose unless something checks it**, so this is a table rather than a
 * comment: each entry names a file, and that file must pass `accentFills`
 * to an `expect`, and must not have disabled itself with `.skip` or
 * narrowed itself with `.only`.
 *
 * **What this cannot prove.** It reads source; it does not watch the
 * assertion run. A named file that keeps the call but renders the wrong
 * thing satisfies it — a file could pass `accentFills` a screen other
 * than the one its row names, or the same screen in a state it never
 * reaches, and this table would not know. The one hole that was
 * demonstrated — an assertion against a freshly created `<div>` — is
 * closed inside `accentFills`, which now refuses an empty root. The rest
 * is what review is for, and saying so here is cheaper than a claim that
 * reads stronger than the check.
 *
 * Ask, Find and Media Import are absent and are not omissions: they are
 * addon-owned pages, `frontend/src/addons/*` is a gitignored link tree that
 * `setup-addons.sh` materialises, and a core assertion about them passes
 * or fails on what a checkout happens to hold. They are counted in their
 * own repositories, in C1 and C2a — where the work is real, since Ask and
 * Find are accent-filled today (`intelligence/frontend/Page.tsx`,
 * `pages/find.tsx`).
 */
const SCREENS: ReadonlyArray<{ screen: string; assertedIn: string }> = [
  { screen: "root drive picker", assertedIn: "src/app/__tests__/page.test.tsx" },
  { screen: "admin dashboard", assertedIn: "src/app/admin/__tests__/AdminDashboard.test.tsx" },
  {
    screen: "admin markdown-images",
    assertedIn: "src/app/admin/markdown-images/__tests__/MarkdownImagesPresenter.test.tsx",
  },
  // Three files, because this screen is assembled from three components
  // and the page-level test mocks them out to measure its own chrome. A
  // row naming one file would say the whole screen is measured there, and
  // it is not — the ledger is what another author reads.
  { screen: "admin settings — chrome", assertedIn: "src/app/admin/settings/__tests__/SettingsPage.test.tsx" },
  { screen: "admin settings — drives", assertedIn: "src/app/admin/settings/__tests__/DrivesSection.test.tsx" },
  { screen: "admin settings — passwords", assertedIn: "src/app/admin/settings/__tests__/PasswordsSection.test.tsx" },
  { screen: "personal settings", assertedIn: "src/app/settings/__tests__/page.test.tsx" },
  { screen: "folder toolbar", assertedIn: "src/__tests__/accent-budget.test.tsx" },
  { screen: "drive root", assertedIn: "src/__tests__/accent-budget.test.tsx" },
  // A screen of its own, not a section of the one above: the drive home
  // and the listing of the drive root's children are two pages, and a
  // budget is per screen.
  { screen: "Library root", assertedIn: "src/__tests__/accent-budget.test.tsx" },
  { screen: "selection bar over a folder", assertedIn: "src/__tests__/accent-budget.test.tsx" },
  { screen: "trash", assertedIn: "src/components/__tests__/TrashMissingHeader.test.tsx" },
  { screen: "missing", assertedIn: "src/components/__tests__/TrashMissingHeader.test.tsx" },
  { screen: "collection", assertedIn: "src/components/__tests__/CollectionDetail.test.tsx" },
  { screen: "empty folder", assertedIn: "src/__tests__/accent-budget.test.tsx" },
  { screen: "file detail — no preview", assertedIn: "src/components/__tests__/FilePreview.test.tsx" },
  { screen: "search modal", assertedIn: "src/components/__tests__/GlobalSearch.test.tsx" },
];

/**
 * The classifier, pinned directly.
 *
 * Reaching it only through a rendered screen means the table below is
 * whatever the screens happen to use, and every wrong entry two earlier
 * drafts had was a variant no screen used yet.
 */
beforeEach(() => {
  mockClipboard.clipboard = null;
});

beforeEach(() => {
  clearAll();
});

describe("what counts as a fill at rest", () => {
  const has = (token: string) => {
    const el = document.createElement("div");
    el.setAttribute("class", token);
    const box = document.createElement("div");
    box.appendChild(el);
    return accentFills(box).length === 1;
  };

  it.each([
    // Plain, and variants that change nothing about being at rest.
    "bg-accent",
    "bg-accent-cta",
    "sm:bg-accent",
    "dark:bg-accent",
    "print:bg-accent",
    // Resting states that earlier drafts skipped. `enabled:` is the
    // complement of `disabled:` and is this repo's own idiom
    // (`Button.tsx` writes `enabled:hover:`); `disabled:bg-accent` is the
    // defect DESIGN.md §6 names; the `aria-`/`data-` families are mostly
    // selected-state, which §2.2 asks to be a border and not a fill.
    "enabled:bg-accent",
    "disabled:bg-accent",
    "visited:bg-accent",
    "target:bg-accent",
    "aria-selected:bg-accent",
    "aria-current:bg-accent",
    "aria-pressed:bg-accent",
    "data-[state=active]:bg-accent",
    "data-[theme=dark]:bg-accent",
    // Paints when the pointer is away — the resting half of a hover pair.
    "not-hover:bg-accent",
    // Relayed *resting* states, which the relay prefixes must not swallow.
    "group-data-[state=active]:bg-accent",
    "data-[state=hover]:bg-accent",
    // The row that makes the absent bracket-stripping step load-bearing:
    // with it, this reduces to `hover` and a resting fill goes unseen.
    "group-hover[x]:bg-accent",
    "peer-checked:bg-accent",
    "group-aria-selected:bg-accent",
  ])("counts %s", (token) => expect(has(token)).toBe(true));

  it.each([
    "hover:bg-accent",
    "focus:bg-accent",
    "focus-visible:bg-accent",
    "focus-within:bg-accent",
    "active:bg-accent",
    "group-hover:bg-accent",
    "peer-focus:bg-accent",
    "group-active:bg-accent",
    "has-hover:bg-accent",
    "in-hover:bg-accent",
    // Relays compose, so the prefix is stripped as many times as it is
    // written.
    "group-has-hover:bg-accent",
    // A named group or peer. Standard syntax, and the name used to make
    // the variant unrecognisable — a hover fill failing a build.
    "group-hover/sidebar:bg-accent",
    "peer-focus/email:bg-accent",
    // One interaction anywhere in the chain is enough.
    "sm:hover:bg-accent",
    "dark:group-hover:bg-accent",
  ])("does not count %s", (token) => expect(has(token)).toBe(false));

  it.each([
    "bg-accent/10",
    "bg-accent-hover",
    "bg-accent-teal",
    "border-accent",
    "text-accent",
  ])("does not count %s, which is not this fill at all", (token) =>
    expect(has(token)).toBe(false),
  );
});

describe("accent budget", () => {
  afterEach(cleanup);

  it("covers seventeen core screens, and each one somewhere that runs", () => {
    expect(SCREENS.map((s) => s.screen)).toEqual([
      "root drive picker",
      "admin dashboard",
      "admin markdown-images",
      "admin settings — chrome",
      "admin settings — drives",
      "admin settings — passwords",
      "personal settings",
      "folder toolbar",
      "drive root",
      "Library root",
      "selection bar over a folder",
      "trash",
      "missing",
      "collection",
      "empty folder",
      "file detail — no preview",
      "search modal",
    ]);
    const root = resolve(__dirname, "..", "..");
    for (const { screen: name, assertedIn } of SCREENS) {
      const source = stripComments(readFileSync(resolve(root, assertedIn), "utf8"));
      expect(
        /expect\(\s*accentFills\(/.test(source),
        `${name}: ${assertedIn} never passes accentFills to an expect`,
      ).toBe(true);
      // Not `\.(skip|only)\s*\(`: `it.skipIf(true)(...)` has `If` between
      // the name and the parenthesis, and slipped through while disabling
      // one of the two screen assertions. Anything whose name *starts*
      // skip / only / runIf / todo counts.
      expect(
        /\.(skip|only|runIf|todo)[A-Za-z]*\s*[(<]/.test(source),
        `${name}: ${assertedIn} disables or narrows its own tests`,
      ).toBe(false);
    }
  });

  describe("folder toolbar", () => {
    // The toolbar draws its left group twice, once for each breakpoint, and
    // only one is visible — jsdom applies no stylesheet, so both are in the
    // tree. Counting distinct labels rather than nodes is what makes "one
    // fill" mean one control instead of one element.
    const fillLabels = (root: HTMLElement) =>
      [...new Set(accentFills(root).map((el) => el.textContent?.trim() ?? ""))];

    it("spends its one fill on Add, in an ordinary folder", () => {
      const { container } = render(<FolderToolbar {...folderProps} />);
      expect(fillLabels(container)).toEqual(["Add"]);
    });

    it("still spends only one when the folder can be played", () => {
      // Play is a first-class action here and stays exposed (hako
      // `55N_yML35Q2jdVBsCxc06`), so this is the case where a second fill
      // used to appear.
      const { container } = render(
        <FolderToolbar {...folderProps} hasPlayableFiles />,
      );
      expect(screen.getAllByRole("button", { name: "Play" }).length).toBeGreaterThan(0);
      expect(fillLabels(container)).toEqual(["Add"]);
    });

    it("still spends only one while a folder is being named", () => {
      // The inline Create button was a second fill, on the bar at the same
      // time as Add. Named rather than counted: `<= 1` would pass just as
      // well if Create were the one that survived and Add had lost its fill.
      const { container } = render(
        <FolderToolbar {...folderProps} creatingFolder />,
      );
      expect(fillLabels(container)).toEqual(["Add"]);
    });

    /**
     * The empty folder, where the toolbar and the empty state are on
     * screen together.
     *
     * This file used to stub `EmptyState` to an empty `<div>`, so the one
     * screen where a second fill could appear was the one screen it could
     * not see — and the first version of D4 put a filled "Add files" there,
     * beside the toolbar's Add.
     */
    it("still spends only one when the folder is empty", () => {
      const { container } = render(
        <>
          <FolderToolbar {...folderProps} />
          <EmptyState
            variant="no-files"
            secondaryActions={[
              { label: "Add files", onClick: () => undefined },
              { label: "New note", onClick: () => undefined },
            ]}
          />
        </>,
      );
      expect(screen.getByRole("button", { name: "Add files" })).toBeInTheDocument();
      expect(fillLabels(container)).toEqual(["Add"]);
    });

    it("still spends only one when a tag filter matched nothing", () => {
      const { container } = render(
        <>
          <FolderToolbar {...folderProps} />
          <EmptyState
            variant="no-tag-matches"
            secondaryActions={[{ label: "Search the whole drive", href: "/drive/family?tag=x" }]}
          />
        </>,
      );
      expect(screen.getByRole("link", { name: "Search the whole drive" })).toBeInTheDocument();
      expect(fillLabels(container)).toEqual(["Add"]);
    });

    it("spends none in search mode, where nothing can be added", () => {
      const { container } = render(
        <FolderToolbar {...folderProps} isSearch isWriteDestination={false} />,
      );
      expect(accentFills(container)).toHaveLength(0);
    });

    it("still spends only one with the selection bar up", () => {
      // The bar floats over the folder, so its own Apply button is on the
      // same screen as Add. It was a second fill.
      const { container } = render(
        <>
          <FolderToolbar {...folderProps} />
          <SelectionBar
            count={2}
            selectedIds={new Set(["a", "b"])}
            totalCount={5}
            drive="test-drive"
            currentPath=""
            onSelectAll={vi.fn()}
            onClear={vi.fn()}
            onComplete={vi.fn()}
          />
        </>,
      );
      fireEvent.click(screen.getByLabelText("Tagging"));
      expect(screen.getByText("Apply")).toBeInTheDocument();
      expect(fillLabels(container)).toEqual(["Add"]);
    });

    it("spends none in an empty special view", () => {
      const { container } = render(
        <FolderToolbar
          {...folderProps}
          isSpecialView
          isWriteDestination={false}
          total={0}
          folderCount={0}
        />,
      );
      expect(accentFills(container)).toHaveLength(0);
    });
  });
});

describe("accent budget — Library root", () => {
  // The screen, not its toolbar. A bare `FolderToolbar` answers the same
  // for every `folderPath`, so a case rendering one cannot tell this
  // screen from a folder and duplicates the folder-toolbar cases above
  // exactly — every mutation kills the pair together. `FolderBrowser`
  // brings the things that are only on a screen: the page header's
  // actions, the clipboard banner, the selection bar.
  beforeEach(() => {
    mockGetDriveFiles.mockReset();
    mockGetDriveFiles.mockResolvedValue({ data: [playableFile()], meta: { total: 1 } });
    localStorage.clear();
  });
  afterEach(cleanup);

  const fillLabels = (root: HTMLElement) =>
    [...new Set(accentFills(root).map((el) => el.textContent?.trim() ?? ""))];

  it("spends its one fill on Add", async () => {
    const { container } = render(<FolderBrowser driveName="main" folderPath="" view="library" />);
    await screen.findAllByRole("button", { name: "Add" });
    // Counted as well as named, so a second fill drawn with the same label
    // cannot hide behind the set below.
    expect(accentFills(container)).toHaveLength(1);
    expect(fillLabels(container)).toEqual(["Add"]);
  });

  it("spends two while the clipboard is full, which §2.2 does not allow", () => {
    // **This records a defect, not a rule.** `Paste here` is drawn
    // `variant="primary"` (`FolderBrowser.tsx:742-749`), so while the
    // clipboard is non-empty every folder screen — the Library root and
    // any path alike — carries a second resting fill beside Add.
    //
    // **Where it gets decided**: the stage 4 design pass, in a real
    // browser, alongside the other things only a viewer can judge. Not
    // here, and not by whoever next reads this file.
    //
    // Not introduced here: the banner has drawn it since clipboard
    // operations landed, and no case could see it because this file
    // rendered toolbars rather than screens and its clipboard was always
    // null. It is pinned rather than fixed because which of the two
    // should keep the fill is a DESIGN.md §2.2 decision over every folder
    // screen, not a consequence of moving a listing.
    //
    // So this case goes **red when the defect is fixed**, on purpose:
    // whoever fixes it updates the expectation deliberately instead of
    // finding a green suite over a screen that lost its second fill.
    mockClipboard.clipboard = { fileIds: ["f1"], drive: "main", path: "recipes", mode: "copy" };
    const { container } = render(<FolderBrowser driveName="main" folderPath="" view="library" />);
    expect(fillLabels(container)).toEqual(["Add", "Paste here"]);
  });

  it("spends two at a named folder as well, which is what makes it general", () => {
    // The claim above is about *every* folder screen, and one screen
    // cannot hold it: a partial fix gating the banner on
    // `folderPath === ""` would leave the root case red-on-fix and this
    // one silently wrong. Both ends of the population, declared.
    mockClipboard.clipboard = { fileIds: ["f1"], drive: "main", path: "other", mode: "copy" };
    const { container } = render(<FolderBrowser driveName="main" folderPath="recipes" />);
    expect(fillLabels(container)).toEqual(["Add", "Paste here"]);
  });
});

describe("accent budget — drive root", () => {
  beforeEach(() => {
    mockGetDriveFiles.mockReset();
    mockGetDriveFiles.mockResolvedValue({ data: [playableFile()], meta: { total: 1 } });
    mockGetWatchHistory.mockReset();
    mockGetWatchHistory.mockResolvedValue([]);
    mockProfile.nickname = null;
  });
  afterEach(cleanup);

  it("spends its one fill on Add, with content rows on screen", async () => {
    const { container } = render(<DriveHome driveName="main" />);
    // A row's heading is drawn while it is still loading, so it says
    // nothing about whether anything arrived. The count on `See all` is
    // only known once the batch has settled, which is the state where a
    // second fill could appear — waiting on the request that starts it
    // would assert over an empty page (detector rule 3).
    // Two: the rows that carry a count are Recently added and Favourites.
    // `not.toHaveLength(0)` here would stay green if one of them stopped
    // drawing at all (detector rule 1).
    expect(await screen.findAllByText(/See all \(1\)/)).toHaveLength(2);
    // Not de-duplicated: collapsing equal labels throws away the
    // multiplicity, which is the property.
    expect(accentFills(container).map((el) => el.textContent?.trim() ?? "")).toEqual(["Add"]);
  });

  it("puts Add in the header", async () => {
    render(<DriveHome driveName="main" />);
    const add = await screen.findByRole("button", { name: "Add" });
    expect(add.closest("header")).not.toBeNull();
  });

  it("still spends one on Add when there is nothing to show", async () => {
    // The two states that draw a call to action of their own into the
    // page body, where the header's Add is already the screen's one
    // fill. Neither of them is on screen in the cases above.
    mockGetDriveFiles.mockResolvedValue({ data: [], meta: { total: 0 } });

    const { container } = render(<DriveHome driveName="main" />);
    await screen.findByRole("link", { name: "Open Library" });

    // Not de-duplicated: collapsing equal labels throws away the
    // multiplicity, which is the property.
    expect(accentFills(container).map((el) => el.textContent?.trim() ?? "")).toEqual(["Add"]);
  });

  it("still spends one on Add when nothing could be fetched", async () => {
    mockGetDriveFiles.mockRejectedValue(new Error("network"));

    const { container } = render(<DriveHome driveName="main" />);
    await screen.findByRole("button", { name: "Try again" });

    // Not de-duplicated: collapsing equal labels throws away the
    // multiplicity, which is the property.
    expect(accentFills(container).map((el) => el.textContent?.trim() ?? "")).toEqual(["Add"]);
  });

  it("still spends one on Add with a half-watched row on screen", async () => {
    // The state a viewer with a nickname sees most of the time, and the
    // one the old mock made unreachable. A watch-progress bar is a
    // resting `bg-accent`, so `accentFills` counts it — and it should:
    // this is not an exception carved out of the rule but a mark rather
    // than a control. What the budget is about is how many things ask to
    // be the screen's subject, and the way to tell them apart here is
    // that a mark carries no name and is sized by an inline width.
    mockProfile.nickname = "Alice";
    mockGetWatchHistory.mockResolvedValue([
      { ...playableFile(), watch_progress: { position: 30, duration: 120 } },
    ]);

    const { container } = render(<DriveHome driveName="main" />);
    await screen.findByRole("button", { name: "Add" });
    await screen.findByText("Continue");

    const fills = accentFills(container);
    const controls = fills.filter((el) => el.textContent?.trim());
    expect(controls.map((el) => el.textContent!.trim())).toEqual(["Add"]);

    const marks = fills.filter((el) => !el.textContent?.trim());
    // Two rows read the same history: Continue watching and Recently
    // played. Both draw the bar, and neither is a control.
    expect(marks.length).toBe(2);
    for (const mark of marks) {
      expect((mark as HTMLElement).style.width).not.toBe("");
    }
  });

});
