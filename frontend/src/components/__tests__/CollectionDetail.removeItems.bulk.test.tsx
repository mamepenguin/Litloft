/**
 * SPEC-CORE-220 acceptance: selection mode, the selection bar and bulk
 * removal on the collection page. The page is the real `CollectionDetail`
 * with the real grid, list, context menu, items pane and selection bar;
 * requests are answered by a small in-test server.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { REQUEST_TIMEOUT_MS } from "@/lib/batchChunks";
import { emitCollectionChanged } from "@/lib/collectionChanged";
import { _resetFileSeedForTests } from "@/lib/fileSeed";
import { treeEnabledStore } from "@/lib/treeEnabledStore";
import type { FileItem } from "@/types";

const nav = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  const state = {
    pathname: "/drive/main/collections/c1",
    params: new URLSearchParams(),
  };
  const history: string[] = [];
  const emit = () => {
    for (const listener of listeners) listener();
  };
  const go = (target: string) => {
    const url = new URL(target, "http://localhost");
    state.pathname = url.pathname;
    state.params = new URLSearchParams(url.search);
    emit();
  };
  return {
    state,
    listeners,
    history,
    go,
    router: {
      push: (target: string) => {
        nav.history.push(target);
        go(target);
      },
      replace: (target: string) => {
        nav.history.push(target);
        go(target);
      },
      back: () => {},
      forward: () => {},
      refresh: () => {},
      prefetch: () => {},
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    reset() {
      state.pathname = "/drive/main/collections/c1";
      state.params = new URLSearchParams();
      history.length = 0;
    },
  };
});

vi.mock("next/navigation", async () => {
  const React = await import("react");
  return {
    useRouter: () => nav.router,
    usePathname: () => React.useSyncExternalStore(nav.subscribe, () => nav.state.pathname),
    useSearchParams: () =>
      React.useSyncExternalStore(nav.subscribe, () => nav.state.params),
    useParams: () => ({ name: "main", id: "c1" }),
  };
});

const toast = vi.hoisted(() => ({
  error: vi.fn(),
  success: vi.fn(),
  info: vi.fn(),
}));
vi.mock("@/components/ToastProvider", () => ({
  useToast: () => toast,
  ToastProvider: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/components/CurrentDriveProvider", () => ({
  useSetOverrideDrive: () => vi.fn(),
  useCurrentDrive: () => "main",
}));
vi.mock("@/components/ClipboardProvider", () => ({
  useClipboard: () => ({
    clipboard: null,
    copy: vi.fn(),
    cut: vi.fn(),
    paste: vi.fn(),
    clear: vi.fn(),
    isCut: () => false,
  }),
  ClipboardProvider: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/components/AddonSlot", () => ({ AddonSlot: () => null }));
vi.mock("@/components/folder/FolderTreePane", () => ({
  FolderTreePane: () => <div data-testid="tree-pane" />,
}));
vi.mock("@/components/SidebarProvider", async (orig) => ({
  ...(await orig<object>()),
  useOverlaySidebarWhen: () => {},
}));
vi.mock("@/components/ImageGallery", () => ({ ImageGallery: () => null }));
vi.mock("@/components/ProfileProvider", () => ({
  useProfile: () => ({
    nickname: null,
    setNickname: vi.fn(),
    clearNickname: vi.fn(),
  }),
}));
vi.mock("@/components/folder/RightPaneFile", async () => {
  const React = await import("react");
  return {
    RightPaneFile: ({ fileId }: { fileId: string }) =>
      React.createElement("div", {
        "data-testid": "file-view",
        "data-file": fileId,
      }),
  };
});

import { CollectionDetail } from "../CollectionDetail";
import { ShortcutsProvider } from "../ShortcutsProvider";
import { installWideMatchMedia, createServer, deferred, json, makeFile } from "./helpers/collectionRemoveServer";

const COLLECTION_NAME = "Road Trip";
const REMOVE_ACCESSIBLE = "Remove from collection";
const REMOVE_VISIBLE = "Remove";
const ERROR_REMOVE = "Could not remove from the collection";
const SELECTION_MODE = "Selection mode";
const MOVE_TO_TRASH = "Move to Trash";
const DETAIL = /^\/api\/drives\/main\/collections\/c1$/;
const REMOVE = /^\/api\/drives\/main\/collections\/c1\/items\/remove$/;

let server: ReturnType<typeof createServer>;

function defaultFiles() {
  return [makeFile("a1"), makeFile("b2"), makeFile("c3")];
}

function seed(files: FileItem[] = defaultFiles()) {
  server = createServer({
    collections: [{ id: "c1", name: COLLECTION_NAME, files }],
  });
  vi.stubGlobal("fetch", server.fetch);
}

function page(collectionId = "c1") {
  return render(
    <ShortcutsProvider>
      <CollectionDetail drive="main" collectionId={collectionId} />
    </ShortcutsProvider>,
  );
}

const content = () =>
  document.querySelector("section[data-listing-scroller]") as HTMLElement;
const pane = () => document.querySelector("aside") as HTMLElement;

async function loadPage(collectionId = "c1", first = "File a1") {
  const view = page(collectionId);
  await screen.findByRole("heading", { name: COLLECTION_NAME });
  if (first) {
    await waitFor(() =>
      expect(within(content()).getByText(first)).toBeInTheDocument(),
    );
  }
  return view;
}

function switchToList() {
  fireEvent.click(screen.getByRole("button", { name: "List view" }));
}

function headerMore() {
  return screen.getByRole("button", {
    name: `More actions for ${COLLECTION_NAME}`,
  });
}

async function openHeaderMenu() {
  fireEvent.click(headerMore());
  return await screen.findByRole("menu");
}

function closeMenu(menu: HTMLElement) {
  fireEvent.keyDown(menu, { key: "Escape" });
}

async function enterSelectionMode() {
  await openHeaderMenu();
  fireEvent.click(await screen.findByRole("menuitem", { name: SELECTION_MODE }));
  await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
}

async function selectionModeIsActive(): Promise<boolean | null> {
  const menu = await openHeaderMenu();
  const row = within(menu).queryByRole("menuitem", { name: SELECTION_MODE });
  const value = row ? row.getAttribute("aria-pressed") === "true" : null;
  closeMenu(menu);
  await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  return value;
}

function selectionBar(): HTMLElement | null {
  const count = screen.queryByText(/^\d+ selected$/);
  if (!count) return null;
  let el = count.parentElement;
  while (el && el !== document.body) {
    const hasRemove = within(el)
      .queryAllByRole("button", { name: REMOVE_ACCESSIBLE })
      .some((button) => !button.closest("aside"));
    const hasTagField =
      within(el).queryByPlaceholderText("tag1, tag2...") !== null;
    if (hasRemove || hasTagField) return el;
    el = el.parentElement;
  }
  return null;
}

function bar() {
  const card = selectionBar();
  if (!card) throw new Error("selection bar is not shown");
  return card;
}

const ACTION_NAMES = {
  remove: ["Remove from collection", "Remove"],
  tag: ["Tagging", "Tag"],
  collection: ["Add to collection", "Collection"],
  move: ["Move"],
  trash: ["Move to Trash"],
} as const;

type ActionName = keyof typeof ACTION_NAMES;

function buttonLabel(el: HTMLElement) {
  return el.getAttribute("aria-label") ?? (el.textContent ?? "").trim();
}

function actionButtonOrNull(action: ActionName) {
  return (
    within(bar())
      .queryAllByRole("button")
      .find((el) => (ACTION_NAMES[action] as readonly string[]).includes(buttonLabel(el))) ??
    null
  );
}

function actionButton(action: ActionName) {
  const button = actionButtonOrNull(action);
  if (!button) throw new Error(`no ${action} button in the selection bar`);
  return button;
}

function barButton(name: string) {
  return within(bar()).getByRole("button", { name });
}

function select(title: string) {
  fireEvent.click(within(content()).getByText(title));
}

function metaSelect(title: string, key: "metaKey" | "ctrlKey" = "metaKey") {
  fireEvent.click(within(content()).getByText(title), { [key]: true });
}

function shiftSelect(title: string) {
  fireEvent.click(within(content()).getByText(title), { shiftKey: true });
}

async function selectAll() {
  fireEvent.click(barButton("Select all"));
}

async function openFileMenu(mode: "grid" | "list", title: string) {
  if (mode === "list") switchToList();
  await waitFor(() => expect(within(content()).getByText(title)).toBeInTheDocument());
  fireEvent.contextMenu(within(content()).getByText(title), {
    clientX: 40,
    clientY: 40,
  });
  await screen.findByRole("menuitem", { name: "Move to Trash" });
}

async function openRemoveDialog() {
  fireEvent.click(barButton(REMOVE_ACCESSIBLE));
  const heading = await screen.findByRole("heading", { name: REMOVE_ACCESSIBLE });
  return heading.closest('[aria-modal="true"]') as HTMLElement;
}

function removeDialog() {
  const heading = screen.queryByRole("heading", { name: REMOVE_ACCESSIBLE });
  return heading?.closest('[aria-modal="true"]') as HTMLElement | null | undefined;
}

function confirmRemove(dialog: HTMLElement) {
  fireEvent.click(within(dialog).getByRole("button", { name: REMOVE_VISIBLE }));
}

function expectedRemoveMessage(count: number) {
  return `Remove ${count} ${count === 1 ? "file" : "files"} from this collection? The files themselves are not deleted.`;
}

function toastTexts(): string[] {
  return [toast.error, toast.success, toast.info].flatMap((fn) =>
    fn.mock.calls.map((call) => String(call[0])),
  );
}

function iconClassOf(el: Element) {
  return (
    (el.querySelector("svg")?.getAttribute("class") ?? "")
      .split(/\s+/)
      .filter((name) => name.startsWith("lucide-") && name !== "lucide-icon")[0] ?? ""
  );
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  nav.reset();
  treeEnabledStore.reset();
  treeEnabledStore.set("main", true);
  _resetFileSeedForTests();
  installWideMatchMedia();
  toast.error.mockReset();
  toast.success.mockReset();
  toast.info.mockReset();
  seed();
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
  vi.unstubAllGlobals();
  treeEnabledStore.reset();
});

describe("SPEC-CORE-220 entering and leaving selection mode", () => {
  it("SPEC-CORE-220 Selection mode is drawn first in the collection menu and is marked active while the mode is on", async () => {
    await loadPage();
    const menu = await openHeaderMenu();
    const rows = within(menu).getAllByRole("menuitem");
    expect((rows[0].textContent ?? "").trim()).toBe(SELECTION_MODE);
    expect(rows[0].getAttribute("aria-pressed")).not.toBe("true");
    closeMenu(menu);
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());

    await enterSelectionMode();
    expect(await selectionModeIsActive()).toBe(true);
    expect(screen.queryByText(/^\d+ selected$/)).toBeNull();

    await openHeaderMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: SELECTION_MODE }));
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(await selectionModeIsActive()).toBe(false);
  });

  it("SPEC-CORE-220 Selection mode is not drawn when the collection has no items", async () => {
    seed([]);
    await loadPage("c1", "");
    expect(await screen.findByText("Nothing in this collection yet")).toBeInTheDocument();
    const menu = await openHeaderMenu();
    expect(within(menu).queryByRole("menuitem", { name: SELECTION_MODE })).toBeNull();
    expect(within(menu).getByRole("menuitem", { name: "Delete collection" })).toBeInTheDocument();
    closeMenu(menu);
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    cleanup();

    seed();
    await loadPage();
    const populated = await openHeaderMenu();
    expect(
      within(populated).getByRole("menuitem", { name: SELECTION_MODE }),
    ).toBeInTheDocument();
  });

  it.each([
    ["grid", "metaKey"],
    ["grid", "ctrlKey"],
    ["list", "metaKey"],
    ["list", "ctrlKey"],
  ] as const)(
    "SPEC-CORE-220 Cmd/Ctrl+click on a %s card enters selection mode and selects that file (%s)",
    async (mode, key) => {
      await loadPage();
      if (mode === "list") switchToList();
      metaSelect("File a1", key);

      await waitFor(() => expect(screen.getByText("1 selected")).toBeInTheDocument());
      expect(nav.state.params.get("file")).toBeNull();
      select("File b2");
      await waitFor(() => expect(screen.getByText("2 selected")).toBeInTheDocument());
      expect(nav.state.params.get("file")).toBeNull();
    },
  );

  it("SPEC-CORE-220 in selection mode a click toggles, Shift+click selects the range in the collection order, and the file menu is not offered", async () => {
    await loadPage();
    await enterSelectionMode();
    select("File a1");
    await waitFor(() => expect(screen.getByText("1 selected")).toBeInTheDocument());
    shiftSelect("File c3");
    await waitFor(() => expect(screen.getByText("3 selected")).toBeInTheDocument());
    select("File b2");
    await waitFor(() => expect(screen.getByText("2 selected")).toBeInTheDocument());

    fireEvent.contextMenu(within(content()).getByText("File a1"), {
      clientX: 40,
      clientY: 40,
    });
    expect(screen.queryByRole("menuitem")).toBeNull();
    expect(screen.queryByRole("menuitem", { name: MOVE_TO_TRASH })).toBeNull();
  });

  it("SPEC-CORE-220 selecting a file shows the bar, unticking the last file hides the bar but keeps selection mode", async () => {
    await loadPage();
    await enterSelectionMode();
    expect(selectionBar()).toBeNull();
    select("File a1");
    await waitFor(() => expect(screen.getByText("1 selected")).toBeInTheDocument());
    select("File a1");
    await waitFor(() => expect(screen.queryByText(/^\d+ selected$/)).toBeNull());
    expect(await selectionModeIsActive()).toBe(true);
  });

  it("SPEC-CORE-220 the bar's × exits selection mode and drops the selection", async () => {
    await loadPage();
    await enterSelectionMode();
    select("File a1");
    await waitFor(() => expect(screen.getByText("1 selected")).toBeInTheDocument());

    fireEvent.click(barButton("Deselect"));

    await waitFor(() => expect(selectionBar()).toBeNull());
    expect(await selectionModeIsActive()).toBe(false);
  });

  it("SPEC-CORE-220 choosing Selection mode again from the menu exits and drops the selection", async () => {
    await loadPage();
    await enterSelectionMode();
    select("File a1");
    await waitFor(() => expect(screen.getByText("1 selected")).toBeInTheDocument());

    await openHeaderMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: SELECTION_MODE }));

    await waitFor(() => expect(selectionBar()).toBeNull());
    expect(await selectionModeIsActive()).toBe(false);
  });

  it("SPEC-CORE-220 switching between grid and list keeps the selection", async () => {
    await loadPage();
    await enterSelectionMode();
    select("File a1");
    await waitFor(() => expect(screen.getByText("1 selected")).toBeInTheDocument());

    switchToList();
    expect(screen.getByText("1 selected")).toBeInTheDocument();
    const dialog = await openRemoveDialog();
    expect(dialog).toHaveTextContent(expectedRemoveMessage(1));
  });
});

describe("SPEC-CORE-220 the selection bar", () => {
  it("SPEC-CORE-220 the bar offers Remove, Tag, Collection, Move and Move to Trash in that order; Remove's accessible name is Remove from collection", async () => {
    await loadPage();
    await enterSelectionMode();
    select("File a1");
    await waitFor(() => expect(screen.getByText("1 selected")).toBeInTheDocument());

    const order = within(bar())
      .getAllByRole("button")
      .map((el) => {
        const label = buttonLabel(el);
        return (
          (Object.keys(ACTION_NAMES) as ActionName[]).find((action) =>
            (ACTION_NAMES[action] as readonly string[]).includes(label),
          ) ?? null
        );
      })
      .filter((action): action is ActionName => action !== null);
    expect(order).toEqual(["remove", "tag", "collection", "move", "trash"]);
    expect(barButton(REMOVE_ACCESSIBLE)).toHaveAccessibleName(REMOVE_ACCESSIBLE);
    expect(barButton(REMOVE_ACCESSIBLE).textContent?.trim()).toBe(REMOVE_VISIBLE);
  });

  it("SPEC-CORE-220 I9 the menu row, the pane's button and the bar's button draw ListMinus with the same accessible name, and none is the bin", async () => {
    await loadPage();
    const paneButton = within(pane()).getAllByRole("button", {
      name: REMOVE_ACCESSIBLE,
    })[0];
    await openFileMenu("grid", "File b2");
    const menuRow = screen.getByRole("menuitem", { name: REMOVE_ACCESSIBLE });
    const menuIcon = iconClassOf(menuRow);
    fireEvent.keyDown(document.body, { key: "Escape" });
    await waitFor(() => expect(screen.queryAllByRole("menuitem")).toHaveLength(0));
    metaSelect("File a1");
    await waitFor(() => expect(screen.getByText("1 selected")).toBeInTheDocument());
    const barButtonEl = barButton(REMOVE_ACCESSIBLE);
    const paneButtonAfter = within(pane()).getAllByRole("button", {
      name: REMOVE_ACCESSIBLE,
    })[0];

    expect(barButtonEl).toHaveAccessibleName(REMOVE_ACCESSIBLE);
    expect(paneButtonAfter).toHaveAccessibleName(REMOVE_ACCESSIBLE);
    expect(menuRow).toHaveAccessibleName(REMOVE_ACCESSIBLE);
    expect([iconClassOf(barButtonEl), iconClassOf(paneButtonAfter), menuIcon]).toEqual([
      "lucide-list-minus",
      "lucide-list-minus",
      "lucide-list-minus",
    ]);
    for (const icon of [iconClassOf(barButtonEl), iconClassOf(paneButtonAfter), menuIcon]) {
      expect(icon).not.toMatch(/lucide-trash/);
    }
    expect(paneButton).toBeTruthy();
    expect(paneButtonAfter.className).not.toMatch(/(?:hover:)?text-danger/);
  });

  it("SPEC-CORE-220 when only Missing and trashed files are selected the four filters are disabled and Remove stays enabled", async () => {
    seed([
      makeFile("m1", { missing_since: "2026-01-01T00:00:00Z" }),
      makeFile("t1", { deleted_at: "2026-01-01T00:00:00Z" }),
      makeFile("a1"),
    ]);
    await loadPage();
    await enterSelectionMode();
    select("File m1");
    select("File t1");
    await waitFor(() => expect(screen.getByText("2 selected")).toBeInTheDocument());

    expect(actionButton("tag")).toBeDisabled();
    expect(actionButton("collection")).toBeDisabled();
    expect(actionButton("move")).toBeDisabled();
    expect(actionButton("trash")).toBeDisabled();
    expect(barButton(REMOVE_ACCESSIBLE)).not.toBeDisabled();
  });

  it("SPEC-CORE-220 while the tag field is open the row holds only the field with Apply and ×; closing brings the actions back", async () => {
    await loadPage();
    await enterSelectionMode();
    select("File a1");
    await waitFor(() => expect(screen.getByText("1 selected")).toBeInTheDocument());

    fireEvent.click(actionButton("tag"));
    expect(screen.getByPlaceholderText("tag1, tag2...")).toBeInTheDocument();
    expect(within(bar()).getByRole("button", { name: "Apply" })).toBeInTheDocument();
    expect(within(bar()).getByRole("button", { name: "Cancel" })).toBeInTheDocument();
    for (const action of ["remove", "collection", "move", "trash"] as const) {
      expect(actionButtonOrNull(action)).toBeNull();
    }

    fireEvent.click(within(bar()).getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(screen.queryByPlaceholderText("tag1, tag2...")).toBeNull(),
    );
    expect(barButton(REMOVE_ACCESSIBLE)).toBeInTheDocument();
    expect(actionButton("tag")).toBeInTheDocument();
    expect(actionButton("collection")).toBeInTheDocument();
    expect(actionButton("move")).toBeInTheDocument();
    expect(actionButton("trash")).toBeInTheDocument();
  });

  it("SPEC-CORE-220 I7 a SelectionBar rendered as other pages render it has no Remove from collection and its actions are unchanged in order", async () => {
    const { SelectionBar } = await import("../SelectionBar");
    render(
      <SelectionBar
        count={1}
        selectedIds={new Set(["a1"])}
        totalCount={3}
        drive="main"
        currentPath=""
        onSelectAll={vi.fn()}
        onClear={vi.fn()}
        onComplete={vi.fn()}
      />,
    );
    const names = screen
      .getAllByRole("button")
      .map((el) => el.getAttribute("aria-label") ?? (el.textContent ?? "").trim());
    expect(names.filter((name) =>
      [
        "Tagging",
        "Rename",
        "Add to collection",
        "Copy",
        "Cut",
        "Move",
        MOVE_TO_TRASH,
      ].includes(name),
    )).toEqual([
      "Tagging",
      "Rename",
      "Add to collection",
      "Copy",
      "Cut",
      "Move",
      MOVE_TO_TRASH,
    ]);
    expect(screen.queryByRole("button", { name: REMOVE_ACCESSIBLE })).toBeNull();
  });
});

describe("SPEC-CORE-220 bulk removal", () => {
  it.each([1, 2])(
    "SPEC-CORE-220 Remove opens a confirmation stating how many files leave and that the files themselves are not deleted (%i selected)",
    async (count) => {
      await loadPage();
      await enterSelectionMode();
      select("File a1");
      if (count === 2) select("File b2");
      await waitFor(() =>
        expect(screen.getByText(`${count} selected`)).toBeInTheDocument(),
      );

      const dialog = await openRemoveDialog();

      expect(dialog).toHaveTextContent(expectedRemoveMessage(count));
      const confirm = within(dialog).getByRole("button", { name: REMOVE_VISIBLE });
      expect(confirm).not.toBeDisabled();
      expect(confirm.className).not.toMatch(/\b(?:bg|text)-danger\b/);
      expect(server.callsTo("POST", REMOVE)).toEqual([]);
    },
  );

  it("SPEC-CORE-220 confirming sends one request with the selected file ids, closes the dialog, shows the returned collection and ends selection mode", async () => {
    await loadPage();
    await enterSelectionMode();
    select("File a1");
    select("File b2");
    await waitFor(() => expect(screen.getByText("2 selected")).toBeInTheDocument());
    const dialog = await openRemoveDialog();
    server.on("POST", REMOVE, () => {
      server.removeItem("c1", "a1");
      server.removeItem("c1", "b2");
      server.addItem("c1", makeFile("d4"));
      return undefined;
    });

    confirmRemove(dialog);

    await waitFor(() => expect(server.callsTo("POST", REMOVE)).toHaveLength(1));
    const call = server.callsTo("POST", REMOVE)[0];
    expect(call.body).toEqual({ file_ids: ["a1", "b2"] });
    await waitFor(() => expect(removeDialog()).toBeFalsy());
    expect(selectionBar()).toBeNull();
    expect(within(content()).queryByText("File a1")).toBeNull();
    expect(within(content()).queryByText("File b2")).toBeNull();
    expect(within(content()).getByText("File d4")).toBeInTheDocument();
    expect(within(pane()).getByText("File d4")).toBeInTheDocument();
    expect(screen.getByText("2 items")).toBeInTheDocument();
    expect(await selectionModeIsActive()).toBe(false);
    select("File c3");
    await waitFor(() => expect(nav.state.params.get("file")).toBe("c3"));
  });

  it("SPEC-CORE-220 Remove acts on Missing and trashed selected files too", async () => {
    seed([
      makeFile("a1"),
      makeFile("m1", { missing_since: "2026-01-01T00:00:00Z" }),
      makeFile("t1", { deleted_at: "2026-01-01T00:00:00Z" })
    ]);
    await loadPage();
    await enterSelectionMode();
    select("File a1");
    await waitFor(() => expect(screen.getByText("1 selected")).toBeInTheDocument());
    await selectAll();
    await waitFor(() => expect(screen.getByText("3 selected")).toBeInTheDocument());
    const dialog = await openRemoveDialog();
    expect(dialog).toHaveTextContent(expectedRemoveMessage(3));

    confirmRemove(dialog);

    await waitFor(() => expect(server.callsTo("POST", REMOVE)).toHaveLength(1));
    const ids = (server.callsTo("POST", REMOVE)[0].body as { file_ids: string[] }).file_ids;
    expect([...ids].sort()).toEqual(["a1", "m1", "t1"]);
  });

  it("SPEC-CORE-220 one bulk removal of more than 100 files is one request", async () => {
    const files = Array.from({ length: 101 }, (_, i) =>
      makeFile(`f${String(i).padStart(3, "0")}`),
    );
    seed(files);
    await loadPage("c1", "File f000");
    await enterSelectionMode();
    select("File f000");
    await waitFor(() => expect(screen.getByText("1 selected")).toBeInTheDocument());
    await selectAll();
    await waitFor(() => expect(screen.getByText("101 selected")).toBeInTheDocument());
    const dialog = await openRemoveDialog();
    expect(dialog).toHaveTextContent(expectedRemoveMessage(101));

    confirmRemove(dialog);

    await waitFor(() => expect(server.callsTo("POST", REMOVE)).toHaveLength(1));
    const ids = (server.callsTo("POST", REMOVE)[0].body as { file_ids: string[] }).file_ids;
    expect(ids).toHaveLength(101);
  });

  it.each(["Cancel", "Close", "backdrop", "Escape"] as const)(
    "SPEC-CORE-220 %s on the confirmation leaves the selection unchanged and sends nothing",
    async (dismissal) => {
      await loadPage();
      await enterSelectionMode();
      select("File a1");
      select("File b2");
      await waitFor(() => expect(screen.getByText("2 selected")).toBeInTheDocument());
      const dialog = await openRemoveDialog();

      if (dismissal === "Cancel") {
        fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
      } else if (dismissal === "Close") {
        fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
      } else if (dismissal === "backdrop") {
        fireEvent.click(dialog.previousElementSibling as HTMLElement);
      } else {
        fireEvent.keyDown(document.body, { key: "Escape" });
      }

      await waitFor(() => expect(removeDialog()).toBeFalsy());
      expect(server.callsTo("POST", REMOVE)).toEqual([]);
      expect(screen.getByText("2 selected")).toBeInTheDocument();
      expect(await selectionModeIsActive()).toBe(true);
    },
  );

  it("SPEC-CORE-220 while removing, dismissing does nothing and a second confirm sends nothing", async () => {
    await loadPage();
    await enterSelectionMode();
    select("File a1");
    select("File b2");
    await waitFor(() => expect(screen.getByText("2 selected")).toBeInTheDocument());
    const dialog = await openRemoveDialog();
    const pending = deferred<Response>();
    server.on("POST", REMOVE, () => pending.promise);

    confirmRemove(dialog);
    await waitFor(() => expect(server.callsTo("POST", REMOVE)).toHaveLength(1));

    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    fireEvent.click(dialog.previousElementSibling as HTMLElement);
    fireEvent.keyDown(document.body, { key: "Escape" });
    confirmRemove(dialog);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(server.callsTo("POST", REMOVE)).toHaveLength(1);
    expect(removeDialog()).toBeTruthy();

    server.removeItem("c1", "a1");
    server.removeItem("c1", "b2");
    await act(async () => {
      pending.resolve(json(server.body("c1")!));
    });
    await waitFor(() => expect(removeDialog()).toBeFalsy());
    expect(selectionBar()).toBeNull();
  });

  it("SPEC-CORE-220 a failed bulk removal keeps the dialog open with the error, re-reads, keeps files selected and retries them", async () => {
    await loadPage();
    await enterSelectionMode();
    select("File a1");
    select("File b2");
    await waitFor(() => expect(screen.getByText("2 selected")).toBeInTheDocument());
    const dialog = await openRemoveDialog();
    let attempts = 0;
    server.on("POST", REMOVE, () => {
      attempts += 1;
      return attempts === 1 ? json({ detail: "boom" }, 500) : undefined;
    });
    const readsBefore = server.callsTo("GET", DETAIL).length;

    confirmRemove(dialog);

    await waitFor(() =>
      expect(screen.getByText(ERROR_REMOVE)).toBeInTheDocument(),
    );
    await waitFor(() =>
      expect(server.callsTo("GET", DETAIL).length).toBeGreaterThan(readsBefore),
    );
    expect(server.callsTo("POST", REMOVE)).toHaveLength(1);
    expect(screen.getByText("2 selected")).toBeInTheDocument();
    expect(within(content()).getByText("File a1")).toBeInTheDocument();
    expect(within(content()).getByText("File b2")).toBeInTheDocument();
    expect(removeDialog()).toBeTruthy();

    confirmRemove(removeDialog()!);

    await waitFor(() => expect(server.callsTo("POST", REMOVE)).toHaveLength(2));
    expect(server.callsTo("POST", REMOVE)[1].body).toEqual({ file_ids: ["a1", "b2"] });
    await waitFor(() => expect(removeDialog()).toBeFalsy());
    expect(selectionBar()).toBeNull();
  });

  it("SPEC-CORE-220 when the re-read after a failure shows only some of the files left, the dialog counts and retries those", async () => {
    await loadPage();
    await enterSelectionMode();
    select("File a1");
    select("File b2");
    await waitFor(() => expect(screen.getByText("2 selected")).toBeInTheDocument());
    const dialog = await openRemoveDialog();
    let attempts = 0;
    server.on("POST", REMOVE, () => {
      attempts += 1;
      if (attempts > 1) return undefined;
      server.removeItem("c1", "a1");
      return json({ detail: "boom" }, 500);
    });

    confirmRemove(dialog);

    await waitFor(() => expect(screen.getByText("1 selected")).toBeInTheDocument());
    expect(screen.getByText(ERROR_REMOVE)).toBeInTheDocument();
    expect(screen.getByText(expectedRemoveMessage(1))).toBeInTheDocument();

    confirmRemove(removeDialog()!);
    await waitFor(() => expect(server.callsTo("POST", REMOVE)).toHaveLength(2));
    expect(server.callsTo("POST", REMOVE)[1].body).toEqual({ file_ids: ["b2"] });
  });

  it("SPEC-CORE-220 a late re-read after a failure leaves a dialog opened since for other files alone", async () => {
    await loadPage();
    await enterSelectionMode();
    select("File a1");
    await waitFor(() => expect(screen.getByText("1 selected")).toBeInTheDocument());
    const first = await openRemoveDialog();
    let attempts = 0;
    server.on("POST", REMOVE, () => {
      attempts += 1;
      return attempts === 1 ? json({ detail: "boom" }, 500) : undefined;
    });
    const reread = deferred<Response | undefined>();
    server.on("GET", DETAIL, () => reread.promise);
    confirmRemove(first);
    await waitFor(() => expect(screen.getByText(ERROR_REMOVE)).toBeInTheDocument());
    fireEvent.click(within(first).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(removeDialog()).toBeFalsy());

    select("File a1");
    select("File b2");
    select("File c3");
    await waitFor(() => expect(screen.getByText("2 selected")).toBeInTheDocument());
    await openRemoveDialog();
    await act(async () => {
      reread.resolve(undefined);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(screen.getByText(expectedRemoveMessage(2))).toBeInTheDocument();
    confirmRemove(removeDialog()!);
    await waitFor(() => expect(server.callsTo("POST", REMOVE)).toHaveLength(2));
    expect(server.callsTo("POST", REMOVE)[1].body).toEqual({ file_ids: ["b2", "c3"] });
  });

  it("SPEC-CORE-220 I6 a re-read during a bulk removal that then fails leaves the files shown and selected", async () => {
    await loadPage();
    await enterSelectionMode();
    select("File a1");
    select("File b2");
    await waitFor(() => expect(screen.getByText("2 selected")).toBeInTheDocument());
    const dialog = await openRemoveDialog();
    const pending = deferred<Response>();
    server.on("POST", REMOVE, () => pending.promise);
    confirmRemove(dialog);
    await waitFor(() => expect(server.callsTo("POST", REMOVE)).toHaveLength(1));

    const reads = server.callsTo("GET", DETAIL).length;
    act(() => emitCollectionChanged({ drive: "main", collectionId: "c1" }));
    await waitFor(() => expect(server.callsTo("GET", DETAIL).length).toBe(reads + 1));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    server.on("GET", DETAIL, () => json({ detail: "boom" }, 500));
    await act(async () => {
      pending.resolve(json({ detail: "boom" }, 500));
    });
    await waitFor(() => expect(screen.getByText(ERROR_REMOVE)).toBeInTheDocument());
    expect(screen.getByText("2 selected")).toBeInTheDocument();
    expect(within(content()).getByText("File a1")).toBeInTheDocument();
    expect(within(content()).getByText("File b2")).toBeInTheDocument();
  });

  it("SPEC-CORE-220 a bulk removal with no answer within REQUEST_TIMEOUT_MS fails the same way and can retry", async () => {
    await loadPage();
    await enterSelectionMode();
    select("File a1");
    select("File b2");
    await waitFor(() => expect(screen.getByText("2 selected")).toBeInTheDocument());
    const dialog = await openRemoveDialog();
    let attempts = 0;
    server.on("POST", REMOVE, () => {
      attempts += 1;
      return attempts === 1 ? new Promise<Response>(() => {}) : undefined;
    });
    vi.useFakeTimers();

    confirmRemove(dialog);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(server.callsTo("POST", REMOVE)).toHaveLength(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
      await Promise.resolve();
    });
    vi.useRealTimers();

    await waitFor(() =>
      expect(screen.getByText(ERROR_REMOVE)).toBeInTheDocument(),
    );
    expect(server.callsTo("GET", DETAIL).length).toBeGreaterThan(1);
    expect(screen.getByText("2 selected")).toBeInTheDocument();

    confirmRemove(removeDialog()!);
    await waitFor(() => expect(server.callsTo("POST", REMOVE)).toHaveLength(2));
    await waitFor(() => expect(removeDialog()).toBeFalsy());
  });

  it("SPEC-CORE-220 when the collection was deleted elsewhere the removal and re-read fail and the dialog keeps its error", async () => {
    await loadPage();
    await enterSelectionMode();
    select("File a1");
    select("File b2");
    await waitFor(() => expect(screen.getByText("2 selected")).toBeInTheDocument());
    const dialog = await openRemoveDialog();
    server.on("POST", REMOVE, () => json({ detail: "boom" }, 500));
    server.on("GET", DETAIL, () => json({ detail: "Not found" }, 404));

    confirmRemove(dialog);

    await waitFor(() => expect(screen.getByText(ERROR_REMOVE)).toBeInTheDocument());
    await waitFor(() => expect(server.callsTo("GET", DETAIL).length).toBeGreaterThan(1));
    expect(screen.getByText(ERROR_REMOVE)).toBeInTheDocument();
    expect(removeDialog()).toBeTruthy();
    expect(within(content()).getByText("File a1")).toBeInTheDocument();
  });

  it("SPEC-CORE-220 files removed on another device are ignored and the rest are removed as a success", async () => {
    await loadPage();
    await enterSelectionMode();
    select("File a1");
    select("File b2");
    await waitFor(() => expect(screen.getByText("2 selected")).toBeInTheDocument());
    const dialog = await openRemoveDialog();
    server.removeItem("c1", "a1");

    confirmRemove(dialog);

    await waitFor(() => expect(server.callsTo("POST", REMOVE)).toHaveLength(1));
    await waitFor(() => expect(removeDialog()).toBeFalsy());
    expect(selectionBar()).toBeNull();
    expect(within(content()).queryByText("File a1")).toBeNull();
    expect(within(content()).queryByText("File b2")).toBeNull();
    expect(within(content()).getByText("File c3")).toBeInTheDocument();
    expect(toastTexts()).not.toContain(ERROR_REMOVE);
  });

  it("SPEC-CORE-220 when the re-read shows none of the files left, the dialog closes and selection mode ends", async () => {
    await loadPage();
    await enterSelectionMode();
    select("File a1");
    select("File b2");
    await waitFor(() => expect(screen.getByText("2 selected")).toBeInTheDocument());
    const dialog = await openRemoveDialog();
    server.on("POST", REMOVE, () => {
      server.removeItem("c1", "a1");
      server.removeItem("c1", "b2");
      return json({ detail: "boom" }, 500);
    });

    confirmRemove(dialog);

    await waitFor(() => expect(removeDialog()).toBeFalsy());
    await waitFor(() => expect(selectionBar()).toBeNull());
    expect(await selectionModeIsActive()).toBe(false);
    expect(within(content()).queryByText("File a1")).toBeNull();
    expect(within(content()).queryByText("File b2")).toBeNull();
    expect(within(content()).getByText("File c3")).toBeInTheDocument();
  });

  it.each(["Cancel", "Close", "backdrop", "Escape"] as const)(
    "SPEC-CORE-220 after an error %s closes the dialog keeping the selection, and reopening shows no earlier error",
    async (dismissal) => {
      await loadPage();
      await enterSelectionMode();
      select("File a1");
      await waitFor(() => expect(screen.getByText("1 selected")).toBeInTheDocument());
      const dialog = await openRemoveDialog();
      let attempts = 0;
      server.on("POST", REMOVE, () => {
        attempts += 1;
        return attempts === 1 ? json({ detail: "boom" }, 500) : undefined;
      });
      confirmRemove(dialog);
      await waitFor(() => expect(screen.getByText(ERROR_REMOVE)).toBeInTheDocument());

      const open = removeDialog()!;
      if (dismissal === "Cancel") {
        fireEvent.click(within(open).getByRole("button", { name: "Cancel" }));
      } else if (dismissal === "Close") {
        fireEvent.click(within(open).getByRole("button", { name: "Close" }));
      } else if (dismissal === "backdrop") {
        fireEvent.click(open.previousElementSibling as HTMLElement);
      } else {
        fireEvent.keyDown(document.body, { key: "Escape" });
      }

      await waitFor(() => expect(removeDialog()).toBeFalsy());
      expect(screen.getByText("1 selected")).toBeInTheDocument();
      await openRemoveDialog();
      expect(screen.queryByText(ERROR_REMOVE)).toBeNull();
      expect(server.callsTo("POST", REMOVE)).toHaveLength(1);
    },
  );
});

describe("SPEC-CORE-220 I8 and the exits from selection mode", () => {
  it("SPEC-CORE-220 a selected file that leaves the collection by another path leaves the selection, and the last one leaving leaves no bar but the mode on", async () => {
    await loadPage();
    await enterSelectionMode();
    select("File a1");
    select("File b2");
    await waitFor(() => expect(screen.getByText("2 selected")).toBeInTheDocument());

    server.removeItem("c1", "a1");
    act(() => emitCollectionChanged({ drive: "main", collectionId: "c1" }));
    await waitFor(() => expect(screen.getByText("1 selected")).toBeInTheDocument());
    expect(within(content()).queryByText("File a1")).toBeNull();

    server.removeItem("c1", "b2");
    act(() => emitCollectionChanged({ drive: "main", collectionId: "c1" }));
    await waitFor(() => expect(selectionBar()).toBeNull());
    expect(await selectionModeIsActive()).toBe(true);
    select("File c3");
    await waitFor(() => expect(screen.getByText("1 selected")).toBeInTheDocument());
  });

  it("SPEC-CORE-220 opening a file ends selection mode and drops the selection", async () => {
    await loadPage();
    await enterSelectionMode();
    select("File a1");
    await waitFor(() => expect(screen.getByText("1 selected")).toBeInTheDocument());

    fireEvent.click(within(pane()).getByRole("button", { name: /File b2$/ }));
    await waitFor(() => expect(nav.state.params.get("file")).toBe("b2"));

    act(() => nav.router.replace("/drive/main/collections/c1"));
    await waitFor(() =>
      expect(within(content()).getByText("File a1")).toBeInTheDocument(),
    );
    expect(selectionBar()).toBeNull();
    expect(await selectionModeIsActive()).toBe(false);
    select("File a1");
    await waitFor(() => expect(nav.state.params.get("file")).toBe("a1"));
  });

  it("SPEC-CORE-220 going to another collection ends selection mode and drops the selection", async () => {
    const view = await loadPage();
    await enterSelectionMode();
    select("File a1");
    await waitFor(() => expect(screen.getByText("1 selected")).toBeInTheDocument());
    server.addCollection("c2", {
      name: COLLECTION_NAME,
      files: [makeFile("x1"), makeFile("y2")],
    });
    view.rerender(
      <ShortcutsProvider>
        <CollectionDetail drive="main" collectionId="c2" />
      </ShortcutsProvider>,
    );
    await waitFor(() => expect(within(content()).getByText("File x1")).toBeInTheDocument());
    expect(selectionBar()).toBeNull();
    expect(await selectionModeIsActive()).toBe(false);
    select("File x1");
    await waitFor(() => expect(nav.state.params.get("file")).toBe("x1"));
  });

  it("SPEC-CORE-220 leaving the page ends selection mode and drops the selection", async () => {
    const view = await loadPage();
    await enterSelectionMode();
    select("File a1");
    await waitFor(() => expect(screen.getByText("1 selected")).toBeInTheDocument());
    view.unmount();

    await loadPage();
    expect(selectionBar()).toBeNull();
    expect(await selectionModeIsActive()).toBe(false);
  });

  it("SPEC-CORE-220 the collection becoming empty ends selection mode", async () => {
    seed([makeFile("a1")]);
    await loadPage();
    await enterSelectionMode();
    select("File a1");
    await waitFor(() => expect(screen.getByText("1 selected")).toBeInTheDocument());
    const dialog = await openRemoveDialog();

    confirmRemove(dialog);

    await waitFor(() =>
      expect(screen.getByText("Nothing in this collection yet")).toBeInTheDocument(),
    );
    expect(selectionBar()).toBeNull();
    expect(removeDialog()).toBeFalsy();
    const menu = await openHeaderMenu();
    expect(within(menu).queryByRole("menuitem", { name: SELECTION_MODE })).toBeNull();
  });
});

describe("SPEC-CORE-220 overlapping answers", () => {
  it("SPEC-CORE-220 I2 two overlapping removals never draw either file again", async () => {
    await loadPage();
    const staleBody = server.body("c1")!;
    const perFile = new Map<string, ReturnType<typeof deferred<Response>>>();
    server.on("POST", REMOVE, (call) => {
      const id = (call.body as { file_ids: string[] }).file_ids[0];
      const gate = deferred<Response>();
      perFile.set(id, gate);
      return gate.promise;
    });

    await openFileMenu("grid", "File a1");
    fireEvent.click(screen.getByRole("menuitem", { name: REMOVE_ACCESSIBLE }));
    await waitFor(() => expect(perFile.has("a1")).toBe(true));
    await waitFor(() => expect(within(content()).queryByText("File a1")).toBeNull());

    await openFileMenu("grid", "File b2");
    fireEvent.click(screen.getByRole("menuitem", { name: REMOVE_ACCESSIBLE }));
    await waitFor(() => expect(perFile.has("b2")).toBe(true));
    await waitFor(() => expect(within(content()).queryByText("File b2")).toBeNull());

    server.removeItem("c1", "a1");
    await act(async () => {
      perFile.get("a1")!.resolve(json(server.body("c1")!));
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(within(content()).queryByText("File a1")).toBeNull();
    expect(within(content()).queryByText("File b2")).toBeNull();
    expect(within(content()).getByText("File c3")).toBeInTheDocument();

    server.removeItem("c1", "b2");
    await act(async () => {
      perFile.get("b2")!.resolve(json(staleBody));
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(within(content()).queryByText("File a1")).toBeNull();
    expect(within(content()).queryByText("File b2")).toBeNull();
    expect(within(content()).getByText("File c3")).toBeInTheDocument();
  });

  it("SPEC-CORE-220 a re-read that started before a removal answered does not draw the removed file again", async () => {
    await loadPage();
    const oldBody = server.body("c1")!;
    const oldRead = deferred<Response>();
    let holdRead = true;
    server.on("GET", DETAIL, () => {
      if (!holdRead) return undefined;
      holdRead = false;
      return oldRead.promise;
    });
    const removal = deferred<Response>();
    server.on("POST", REMOVE, () => removal.promise);
    const readsBefore = server.callsTo("GET", DETAIL).length;

    act(() => emitCollectionChanged({ drive: "main", collectionId: "c1" }));
    await waitFor(() =>
      expect(server.callsTo("GET", DETAIL)).toHaveLength(readsBefore + 1),
    );
    await openFileMenu("grid", "File a1");
    fireEvent.click(screen.getByRole("menuitem", { name: REMOVE_ACCESSIBLE }));
    await waitFor(() => expect(server.callsTo("POST", REMOVE)).toHaveLength(1));
    await waitFor(() => expect(within(content()).queryByText("File a1")).toBeNull());

    server.removeItem("c1", "a1");
    await act(async () => {
      removal.resolve(json(server.body("c1")!));
    });
    await act(async () => {
      oldRead.resolve(json(oldBody));
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(within(content()).queryByText("File a1")).toBeNull();
    expect(within(content()).getByText("File b2")).toBeInTheDocument();
  });

  it("SPEC-CORE-220 an answer that arrives after the viewer went to another collection is not applied to that one", async () => {
    server.addCollection("c2", {
      name: COLLECTION_NAME,
      files: [makeFile("x1"), makeFile("y2")],
    });
    const view = await loadPage();
    const staleBody = server.body("c1")!;
    const removal = deferred<Response>();
    server.on("POST", REMOVE, () => removal.promise);

    await openFileMenu("grid", "File a1");
    fireEvent.click(screen.getByRole("menuitem", { name: REMOVE_ACCESSIBLE }));
    await waitFor(() => expect(server.callsTo("POST", REMOVE)).toHaveLength(1));

    view.rerender(
      <ShortcutsProvider>
        <CollectionDetail drive="main" collectionId="c2" />
      </ShortcutsProvider>,
    );
    await waitFor(() =>
      expect(within(content()).getByText("File x1")).toBeInTheDocument(),
    );

    await act(async () => {
      removal.resolve(json(staleBody));
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(within(content()).getByText("File x1")).toBeInTheDocument();
    expect(within(content()).getByText("File y2")).toBeInTheDocument();
    expect(within(content()).queryByText("File a1")).toBeNull();
    expect(within(content()).queryByText("File b2")).toBeNull();
  });
});
