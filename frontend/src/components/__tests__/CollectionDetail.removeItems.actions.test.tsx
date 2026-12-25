/**
 * SPEC-CORE-220 acceptance: Tag, Collection, Move and Move to Trash from the
 * collection page's selection bar, and the re-reads that follow. The page is
 * the real `CollectionDetail` with the real grid, list, context menu, items
 * pane, selection bar, picker and move dialog.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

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
vi.mock("@/components/folder/RightPaneFile", () => ({
  RightPaneFile: () => null,
}));

import { CollectionDetail } from "../CollectionDetail";
import { ShortcutsProvider } from "../ShortcutsProvider";
import { installWideMatchMedia, createServer, deferred, json, makeFile } from "./helpers/collectionRemoveServer";

const COLLECTION_NAME = "Road Trip";
const REMOVE_ACCESSIBLE = "Remove from collection";
const SELECTION_MODE = "Selection mode";
const DETAIL = /^\/api\/drives\/main\/collections\/c1$/;
const REMOVE = /^\/api\/drives\/main\/collections\/c1\/items\/remove$/;
const TAGS = /^\/api\/files\/batch\/tags$/;
const MOVE = /^\/api\/files\/batch\/move$/;
const DELETE_BATCH = /^\/api\/files\/batch\/delete$/;
const ADD_C2 = /^\/api\/drives\/main\/collections\/c2\/items$/;
const LEFT_OUT = (count: number) =>
  `${count} missing or trashed files were left out`;
const NOT_MOVED = (count: number) =>
  `${count} ${count === 1 ? "file" : "files"} could not be moved`;
const PICKER_ERROR = "Could not add to the collection";

let server: ReturnType<typeof createServer>;

function seed(files: FileItem[] = [makeFile("a1"), makeFile("b2"), makeFile("c3")]) {
  server = createServer({
    collections: [
      { id: "c1", name: COLLECTION_NAME, files },
      { id: "c2", name: "Destination", files: [] },
    ],
  });
  vi.stubGlobal("fetch", server.fetch);
}

function page() {
  return render(
    <ShortcutsProvider>
      <CollectionDetail drive="main" collectionId="c1" />
    </ShortcutsProvider>,
  );
}

const content = () =>
  document.querySelector("section[data-listing-scroller]") as HTMLElement;

async function loadPage(first = "File a1") {
  page();
  await screen.findByRole("heading", { name: COLLECTION_NAME });
  if (first) {
    await waitFor(() =>
      expect(within(content()).getByText(first)).toBeInTheDocument(),
    );
  }
}

function headerMore() {
  return screen.getByRole("button", {
    name: `More actions for ${COLLECTION_NAME}`,
  });
}

async function enterSelectionMode() {
  fireEvent.click(headerMore());
  fireEvent.click(await screen.findByRole("menuitem", { name: SELECTION_MODE }));
  await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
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

async function selectAllFromFirst(totalSelected: number) {
  const first = within(content()).getAllByText(/^File /)[0];
  fireEvent.click(first, { metaKey: true });
  await waitFor(() =>
    expect(screen.queryByText(/^\d+ selected$/)).not.toBeNull(),
  );
  fireEvent.click(barButton("Select all"));
  await waitFor(() =>
    expect(screen.getByText(`${totalSelected} selected`)).toBeInTheDocument(),
  );
}

function expectedIdList(count: number) {
  return Array.from({ length: count }, (_, i) => `e${String(i + 1).padStart(3, "0")}`);
}

function eligibleFiles(count: number) {
  return expectedIdList(count).map((id) => makeFile(id));
}

function toastTexts(): string[] {
  return [toast.error, toast.success, toast.info].flatMap((fn) =>
    fn.mock.calls.map((call) => String(call[0])),
  );
}

function idsOf(action: "tag" | "move" | "trash" | "collection", call: { body: unknown }) {
  const body = call.body as Record<string, unknown>;
  if (action === "tag" || action === "move" || action === "trash") {
    return body.ids as string[];
  }
  return body.file_ids as string[];
}

async function gateFirst(
  method: string,
  path: RegExp,
): Promise<() => void> {
  let release: () => void = () => {};
  let gated = false;
  server.on(method, path, async () => {
    if (gated) return undefined;
    gated = true;
    const gate = deferred<void>();
    release = () => gate.resolve();
    await gate.promise;
    return undefined;
  });
  return () => release();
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
  cleanup();
  vi.unstubAllGlobals();
  treeEnabledStore.reset();
});

describe("SPEC-CORE-220 I11 the four filtered actions on the collection bar", () => {
  it.each([
    { action: "tag", method: "PUT", path: TAGS },
    { action: "collection", method: "POST", path: ADD_C2 },
    { action: "move", method: "PUT", path: MOVE },
    { action: "trash", method: "POST", path: DELETE_BATCH },
  ] as const)(
    "SPEC-CORE-220 I11 $action excludes Missing and trashed files, sends at most 100 ids per request one after another, reaches every other selected file, and reports the left-out count once",
    async ({ action, method, path }) => {
      const files = [
        ...eligibleFiles(102),
        makeFile("m1", { missing_since: "2026-01-01T00:00:00Z" }),
        makeFile("t1", { deleted_at: "2026-01-01T00:00:00Z" }),
      ];
      seed(files);
      await loadPage("File e001");
      await selectAllFromFirst(104);
      const release = await gateFirst(method, path);

      if (action === "tag") {
        fireEvent.click(actionButton("tag"));
        fireEvent.change(screen.getByPlaceholderText("tag1, tag2..."), {
          target: { value: "x" },
        });
        fireEvent.click(within(bar()).getByRole("button", { name: "Apply" }));
      } else if (action === "move") {
        fireEvent.click(actionButton("move"));
        await screen.findByRole("heading", { name: "Select destination" });
        expect(screen.getByText("(Root)")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Move here" })).toBeDisabled();
        fireEvent.click(screen.getByRole("button", { name: "Archive" }));
        fireEvent.click(screen.getByRole("button", { name: "Move here" }));
      } else if (action === "trash") {
        fireEvent.click(actionButton("trash"));
        const dialog = (await screen.findByRole("heading", { name: "Move to Trash" }))
          .closest('[aria-modal="true"]') as HTMLElement;
        expect(dialog).toHaveTextContent("Move 102 files to trash?");
        fireEvent.click(within(dialog).getByRole("button", { name: "Move to Trash" }));
      } else {
        fireEvent.click(actionButton("collection"));
        await screen.findByRole("heading", { name: "Add to collection" });
        fireEvent.click(screen.getByRole("button", { name: /Destination/ }));
      }

      await waitFor(() => expect(server.callsTo(method, path)).toHaveLength(1));
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(server.callsTo(method, path)).toHaveLength(1);

      await act(async () => {
        release();
      });
      await waitFor(() => expect(server.callsTo(method, path)).toHaveLength(2));

      const calls = server.callsTo(method, path);
      const chunks = calls.map((call) => idsOf(action, call));
      expect(chunks.map((chunk) => chunk.length)).toEqual([100, 2]);
      expect(chunks.flat()).toEqual(expectedIdList(102));
      for (const chunk of chunks) {
        expect(chunk).not.toContain("m1");
        expect(chunk).not.toContain("t1");
        expect(chunk.length).toBeLessThanOrEqual(100);
      }
      await waitFor(() =>
        expect(toastTexts().filter((text) => text === LEFT_OUT(2))).toHaveLength(1),
      );
      if (action === "collection") {
        await waitFor(() =>
          expect(screen.queryByRole("heading", { name: "Add to collection" })).toBeNull(),
        );
        expect(screen.getByText("104 selected")).toBeInTheDocument();
      } else {
        await waitFor(() => expect(selectionBar()).toBeNull());
      }
      if (action === "move") {
        await waitFor(() =>
          expect(server.callsTo("GET", DETAIL).length).toBeGreaterThan(1),
        );
      }
      if (action === "trash") {
        expect(within(content()).getByText("File e001")).toBeInTheDocument();
        await waitFor(() =>
          expect(server.callsTo("GET", DETAIL).length).toBeGreaterThan(1),
        );
      }
    },
  );

  it("SPEC-CORE-205 I8 [SPEC-CORE-220] a tag run with refused files keeps exactly the refused file selected, closes the field and reports the left-out files separately", async () => {
    const files = [
      makeFile("a1"),
      makeFile("b2"),
      makeFile("c3"),
      makeFile("m1", { missing_since: "2026-01-01T00:00:00Z" }),
      makeFile("t1", { deleted_at: "2026-01-01T00:00:00Z" }),
    ];
    seed(files);
    await loadPage("File a1");
    await enterSelectionMode();
    select("File a1");
    await waitFor(() => expect(screen.getByText("1 selected")).toBeInTheDocument());
    fireEvent.click(barButton("Select all"));
    await waitFor(() => expect(screen.getByText("5 selected")).toBeInTheDocument());
    server.on("PUT", TAGS, () =>
      json({ updated: 2, errors: [{ id: "b2", error: "unreadable frontmatter" }] }),
    );

    fireEvent.click(actionButton("tag"));
    fireEvent.change(screen.getByPlaceholderText("tag1, tag2..."), {
      target: { value: "x" },
    });
    fireEvent.click(within(bar()).getByRole("button", { name: "Apply" }));

    await waitFor(() =>
      expect(toastTexts().filter((text) => text === LEFT_OUT(2))).toHaveLength(1),
    );
    expect(toastTexts()).toContain("1 files were not tagged");
    expect(server.callsTo("PUT", TAGS)[0].body).toMatchObject({
      ids: ["a1", "b2", "c3"],
    });
    expect(screen.queryByPlaceholderText("tag1, tag2...")).toBeNull();
    await waitFor(() => expect(screen.getByText("1 selected")).toBeInTheDocument());

    fireEvent.click(barButton(REMOVE_ACCESSIBLE));
    const dialog = (await screen.findByRole("heading", { name: REMOVE_ACCESSIBLE }))
      .closest('[aria-modal="true"]') as HTMLElement;
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(server.callsTo("POST", REMOVE)).toHaveLength(1));
    expect(server.callsTo("POST", REMOVE)[0].body).toEqual({ file_ids: ["b2"] });
  });

  it("SPEC-CORE-220 a tag request that fails part way keeps the field open and the selection unchanged, and applying again succeeds", async () => {
    seed(
      Array.from({ length: 101 }, (_, i) =>
        makeFile(`f${String(i).padStart(3, "0")}`),
      ),
    );
    await loadPage("File f000");
    await enterSelectionMode();
    select("File f000");
    await waitFor(() => expect(screen.getByText("1 selected")).toBeInTheDocument());
    fireEvent.click(barButton("Select all"));
    await waitFor(() => expect(screen.getByText("101 selected")).toBeInTheDocument());
    let calls = 0;
    server.on("PUT", TAGS, () => {
      calls += 1;
      return calls === 2 ? json({ detail: "boom" }, 500) : undefined;
    });

    fireEvent.click(actionButton("tag"));
    const field = screen.getByPlaceholderText("tag1, tag2...") as HTMLInputElement;
    fireEvent.change(field, { target: { value: "x" } });
    fireEvent.click(within(bar()).getByRole("button", { name: "Apply" }));

    await waitFor(() => expect(server.callsTo("PUT", TAGS)).toHaveLength(2));
    expect(screen.getByPlaceholderText("tag1, tag2...")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("tag1, tag2...")).toHaveValue("x");
    expect(screen.getByText("101 selected")).toBeInTheDocument();
    expect(server.callsTo("PUT", TAGS).map((call) => (call.body as { ids: string[] }).ids.length)).toEqual([
      100, 1,
    ]);

    fireEvent.click(within(bar()).getByRole("button", { name: "Apply" }));

    await waitFor(() => expect(server.callsTo("PUT", TAGS)).toHaveLength(4));
    await waitFor(() => expect(selectionBar()).toBeNull());
    expect(
      server.callsTo("PUT", TAGS).every((call) => (call.body as { ids: string[] }).ids.length <= 100),
    ).toBe(true);
    const allSent = server
      .callsTo("PUT", TAGS)
      .flatMap((call) => (call.body as { ids: string[] }).ids);
    expect(new Set(allSent).size).toBe(101);
  });

  it("SPEC-CORE-220 trash partial: shows the existing message, keeps the failed file selected, and does not drop trashed rows", async () => {
    seed([
      makeFile("a1"),
      makeFile("b2"),
      makeFile("m1", { missing_since: "2026-01-01T00:00:00Z" }),
      makeFile("t1", { deleted_at: "2026-01-01T00:00:00Z" }),
    ]);
    await loadPage("File a1");
    await enterSelectionMode();
    select("File a1");
    await waitFor(() => expect(screen.getByText("1 selected")).toBeInTheDocument());
    fireEvent.click(barButton("Select all"));
    await waitFor(() => expect(screen.getByText("4 selected")).toBeInTheDocument());
    server.on("POST", DELETE_BATCH, () =>
      json({ deleted: 1, errors: [{ id: "b2", error: "locked" }] }),
    );
    const readsBefore = server.callsTo("GET", DETAIL).length;
    const readGate = deferred<void>();
    let holdRead = true;
    server.on("GET", DETAIL, async () => {
      if (!holdRead) return undefined;
      holdRead = false;
      await readGate.promise;
      return undefined;
    });

    fireEvent.click(actionButton("trash"));
    const dialog = (await screen.findByRole("heading", { name: "Move to Trash" }))
      .closest('[aria-modal="true"]') as HTMLElement;
    expect(dialog).toHaveTextContent("Move 2 files to trash?");
    fireEvent.click(within(dialog).getByRole("button", { name: "Move to Trash" }));

    await waitFor(() =>
      expect(screen.getByText("1 processed; 1 could not be processed.")).toBeInTheDocument(),
    );
    expect(toastTexts().filter((text) => text === LEFT_OUT(2))).toHaveLength(1);
    expect(within(content()).getByText("File a1")).toBeInTheDocument();
    expect(within(content()).getByText("File b2")).toBeInTheDocument();
    expect(screen.getByText("1 selected")).toBeInTheDocument();
    await waitFor(() =>
      expect(server.callsTo("GET", DETAIL).length).toBeGreaterThan(readsBefore),
    );
    await act(async () => {
      readGate.resolve();
    });

    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Move to Trash" })).toBeNull());
    fireEvent.click(barButton(REMOVE_ACCESSIBLE));
    const remove = (await screen.findByRole("heading", { name: REMOVE_ACCESSIBLE }))
      .closest('[aria-modal="true"]') as HTMLElement;
    fireEvent.click(within(remove).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(server.callsTo("POST", REMOVE)).toHaveLength(1));
    expect(server.callsTo("POST", REMOVE)[0].body).toEqual({ file_ids: ["b2"] });
  });

  it("SPEC-CORE-220 trash stopped: shows the existing message, keeps the unconfirmed files selected, and does not drop trashed rows", async () => {
    const files = [
      ...Array.from({ length: 102 }, (_, i) =>
        makeFile(`f${String(i).padStart(3, "0")}`),
      ),
      makeFile("m1", { missing_since: "2026-01-01T00:00:00Z" }),
      makeFile("t1", { deleted_at: "2026-01-01T00:00:00Z" }),
    ];
    seed(files);
    await loadPage("File f000");
    await enterSelectionMode();
    select("File f000");
    await waitFor(() => expect(screen.getByText("1 selected")).toBeInTheDocument());
    fireEvent.click(barButton("Select all"));
    await waitFor(() => expect(screen.getByText("104 selected")).toBeInTheDocument());
    let calls = 0;
    server.on("POST", DELETE_BATCH, () => {
      calls += 1;
      return calls === 2 ? json({ detail: "boom" }, 500) : undefined;
    });
    const readGate = deferred<void>();
    let holdRead = true;
    server.on("GET", DETAIL, async () => {
      if (!holdRead) return undefined;
      holdRead = false;
      await readGate.promise;
      return undefined;
    });

    fireEvent.click(actionButton("trash"));
    const dialog = (await screen.findByRole("heading", { name: "Move to Trash" }))
      .closest('[aria-modal="true"]') as HTMLElement;
    expect(dialog).toHaveTextContent("Move 102 files to trash?");
    fireEvent.click(within(dialog).getByRole("button", { name: "Move to Trash" }));

    await waitFor(() =>
      expect(
        screen.getByText("Stopped after 100 processed. 2 files remain selected."),
      ).toBeInTheDocument(),
    );
    expect(toastTexts().filter((text) => text === LEFT_OUT(2))).toHaveLength(1);
    expect(within(content()).getByText("File f000")).toBeInTheDocument();
    expect(screen.getByText("2 selected")).toBeInTheDocument();
    await act(async () => {
      readGate.resolve();
    });

    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Move to Trash" })).toBeNull());
    fireEvent.click(barButton(REMOVE_ACCESSIBLE));
    const remove = (await screen.findByRole("heading", { name: REMOVE_ACCESSIBLE }))
      .closest('[aria-modal="true"]') as HTMLElement;
    fireEvent.click(within(remove).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(server.callsTo("POST", REMOVE)).toHaveLength(1));
    const ids = (server.callsTo("POST", REMOVE)[0].body as { file_ids: string[] }).file_ids;
    expect([...ids].sort()).toEqual(["f100", "f101"]);
  });
});

describe("SPEC-CORE-220 I12 Move failures and the collection picker", () => {
  it("SPEC-CORE-220 I12 refused moves close the dialog, re-read the page, keep exactly the refused files selected and show one not-moved toast without the subtitle toast", async () => {
    seed([
      makeFile("a1"),
      makeFile("b2"),
      makeFile("m1", { missing_since: "2026-01-01T00:00:00Z" }),
      makeFile("t1", { deleted_at: "2026-01-01T00:00:00Z" }),
    ]);
    await loadPage("File a1");
    await enterSelectionMode();
    select("File a1");
    await waitFor(() => expect(screen.getByText("1 selected")).toBeInTheDocument());
    fireEvent.click(barButton("Select all"));
    await waitFor(() => expect(screen.getByText("4 selected")).toBeInTheDocument());
    server.on("PUT", MOVE, () =>
      json({
        moved: 0,
        errors: [
          { id: "a1", error: "name_taken" },
          { id: "b2", error: "subtitle_conflict" },
        ],
        sidecar_errors: [],
      }),
    );
    const readsBefore = server.callsTo("GET", DETAIL).length;

    fireEvent.click(actionButton("move"));
    await screen.findByRole("heading", { name: "Select destination" });
    expect(screen.getByText("(Root)")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Move here" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Archive" }));
    fireEvent.click(screen.getByRole("button", { name: "Move here" }));

    await waitFor(() =>
      expect(screen.queryByRole("heading", { name: "Select destination" })).toBeNull(),
    );
    await waitFor(() =>
      expect(toastTexts().filter((text) => text === NOT_MOVED(2))).toHaveLength(1),
    );
    expect(toastTexts().filter((text) => text === LEFT_OUT(2))).toHaveLength(1);
    expect(toastTexts().some((text) => text.includes("because of a subtitle"))).toBe(false);
    await waitFor(() =>
      expect(server.callsTo("GET", DETAIL).length).toBeGreaterThan(readsBefore),
    );
    await waitFor(() => expect(screen.getByText("2 selected")).toBeInTheDocument());

    fireEvent.click(barButton(REMOVE_ACCESSIBLE));
    const dialog = (await screen.findByRole("heading", { name: REMOVE_ACCESSIBLE }))
      .closest('[aria-modal="true"]') as HTMLElement;
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(server.callsTo("POST", REMOVE)).toHaveLength(1));
    const ids = (server.callsTo("POST", REMOVE)[0].body as { file_ids: string[] }).file_ids;
    expect([...ids].sort()).toEqual(["a1", "b2"]);
  });

  it("SPEC-CORE-220 I12 pressing Move here again while the files are moving sends nothing and reports no failure", async () => {
    seed();
    await loadPage();
    await enterSelectionMode();
    select("File a1");
    await waitFor(() => expect(screen.getByText("1 selected")).toBeInTheDocument());
    const release = await gateFirst("PUT", MOVE);
    fireEvent.click(actionButton("move"));
    await screen.findByRole("heading", { name: "Select destination" });
    fireEvent.click(screen.getByRole("button", { name: "Archive" }));
    const moveHere = screen.getByRole("button", { name: "Move here" });
    fireEvent.click(moveHere);
    await waitFor(() => expect(server.callsTo("PUT", MOVE)).toHaveLength(1));

    fireEvent.click(moveHere);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(server.callsTo("PUT", MOVE)).toHaveLength(1);

    await act(async () => release());
    await waitFor(() => expect(selectionBar()).toBeNull());
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("SPEC-CORE-220 a move that leaves subtitle files behind names them", async () => {
    seed();
    await loadPage();
    await enterSelectionMode();
    select("File a1");
    await waitFor(() => expect(screen.getByText("1 selected")).toBeInTheDocument());
    server.on("PUT", MOVE, () =>
      json({ moved: 1, errors: [], sidecar_errors: ["movie.ja.srt"] }),
    );
    fireEvent.click(actionButton("move"));
    await screen.findByRole("heading", { name: "Select destination" });
    fireEvent.click(screen.getByRole("button", { name: "Archive" }));
    fireEvent.click(screen.getByRole("button", { name: "Move here" }));

    await waitFor(() =>
      expect(toastTexts().some((text) => text.includes("movie.ja.srt"))).toBe(true),
    );
    expect(selectionBar()).toBeNull();
  });

  it.each([
    ["leaving the mode", "refused"],
    ["leaving the mode", "done"],
    ["choosing other files", "refused"],
    ["choosing other files", "done"],
  ] as const)(
    "SPEC-CORE-220 I8 after %s during a tag run, its answer (%s) leaves the new selection alone",
    async (change, outcome) => {
      seed();
      await loadPage();
      await enterSelectionMode();
      select("File a1");
      await waitFor(() => expect(screen.getByText("1 selected")).toBeInTheDocument());
      const answer = deferred<Response>();
      server.on("PUT", TAGS, () => answer.promise);
      fireEvent.click(actionButton("tag"));
      fireEvent.change(screen.getByPlaceholderText("tag1, tag2..."), {
        target: { value: "x" },
      });
      fireEvent.click(barButton("Apply"));
      await waitFor(() => expect(server.callsTo("PUT", TAGS)).toHaveLength(1));

      if (change === "leaving the mode") {
        await enterSelectionMode();
        await waitFor(() => expect(selectionBar()).toBeNull());
        fireEvent.click(within(content()).getByText("File b2"), { metaKey: true });
      } else {
        select("File a1");
        select("File b2");
      }
      select("File c3");
      await waitFor(() => expect(screen.getByText("2 selected")).toBeInTheDocument());

      await act(async () => {
        answer.resolve(
          json({
            updated: 0,
            errors: outcome === "refused" ? [{ id: "a1", error: "no" }] : [],
          }),
        );
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
      expect(screen.getByText("2 selected")).toBeInTheDocument();
    },
  );

  it("SPEC-CORE-220 while a tag run is out the bar's controls are disabled and a second Enter sends nothing", async () => {
    seed([makeFile("a1"), makeFile("m1", { missing_since: "2026-01-01T00:00:00Z" })]);
    await loadPage();
    await enterSelectionMode();
    select("File a1");
    select("File m1");
    await waitFor(() => expect(screen.getByText("2 selected")).toBeInTheDocument());
    const release = await gateFirst("PUT", TAGS);
    fireEvent.click(actionButton("tag"));
    const field = screen.getByPlaceholderText("tag1, tag2...");
    fireEvent.change(field, { target: { value: "x" } });
    fireEvent.keyDown(field, { key: "Enter" });
    fireEvent.keyDown(field, { key: "Enter" });
    await waitFor(() => expect(server.callsTo("PUT", TAGS)).toHaveLength(1));

    for (const button of within(bar()).getAllByRole("button")) {
      expect(button).toBeDisabled();
    }

    await act(async () => release());
    await waitFor(() => expect(selectionBar()).toBeNull());
    expect(server.callsTo("PUT", TAGS)).toHaveLength(1);
    expect(toastTexts().filter((text) => text.includes("left out"))).toHaveLength(1);
  });

  it("SPEC-CORE-220 Enter in the tag field does nothing while only Missing files are selected", async () => {
    seed([makeFile("a1"), makeFile("m1", { missing_since: "2026-01-01T00:00:00Z" })]);
    await loadPage();
    await enterSelectionMode();
    select("File a1");
    select("File m1");
    await waitFor(() => expect(screen.getByText("2 selected")).toBeInTheDocument());
    fireEvent.click(actionButton("tag"));
    const field = screen.getByPlaceholderText("tag1, tag2...");
    fireEvent.change(field, { target: { value: "x" } });
    select("File a1");
    await waitFor(() => expect(screen.getByText("1 selected")).toBeInTheDocument());

    fireEvent.keyDown(field, { key: "Enter" });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(server.callsTo("PUT", TAGS)).toEqual([]);
    expect(screen.getByText("1 selected")).toBeInTheDocument();
  });

  it("SPEC-CORE-220 I12 files not reached because a later move request failed stay selected and their count is shown", async () => {
    seed(Array.from({ length: 101 }, (_, i) => makeFile(`f${String(i).padStart(3, "0")}`)));
    await loadPage("File f000");
    await enterSelectionMode();
    select("File f000");
    await waitFor(() => expect(screen.getByText("1 selected")).toBeInTheDocument());
    fireEvent.click(barButton("Select all"));
    await waitFor(() => expect(screen.getByText("101 selected")).toBeInTheDocument());
    let calls = 0;
    server.on("PUT", MOVE, () => {
      calls += 1;
      return calls === 2 ? json({ detail: "boom" }, 500) : undefined;
    });

    fireEvent.click(actionButton("move"));
    await screen.findByRole("heading", { name: "Select destination" });
    fireEvent.click(screen.getByRole("button", { name: "Archive" }));
    fireEvent.click(screen.getByRole("button", { name: "Move here" }));

    await waitFor(() =>
      expect(screen.queryByRole("heading", { name: "Select destination" })).toBeNull(),
    );
    await waitFor(() =>
      expect(toastTexts().filter((text) => text === NOT_MOVED(1))).toHaveLength(1),
    );
    expect(toastTexts().some((text) => text.includes("because of a subtitle"))).toBe(false);
    await waitFor(() => expect(screen.getByText("1 selected")).toBeInTheDocument());

    fireEvent.click(barButton(REMOVE_ACCESSIBLE));
    const dialog = (await screen.findByRole("heading", { name: REMOVE_ACCESSIBLE }))
      .closest('[aria-modal="true"]') as HTMLElement;
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(server.callsTo("POST", REMOVE)).toHaveLength(1));
    expect(server.callsTo("POST", REMOVE)[0].body).toEqual({ file_ids: ["f100"] });
  });

  it("SPEC-CORE-220 adding to a collection fails on the collection page: the picker stays open with the error line, and choosing the collection again adds the files", async () => {
    seed([makeFile("a1"), makeFile("b2")]);
    await loadPage("File a1");
    await enterSelectionMode();
    select("File a1");
    await waitFor(() => expect(screen.getByText("1 selected")).toBeInTheDocument());
    fireEvent.click(barButton("Select all"));
    await waitFor(() => expect(screen.getByText("2 selected")).toBeInTheDocument());
    let calls = 0;
    server.on("POST", ADD_C2, () => {
      calls += 1;
      return calls === 1 ? json({ detail: "boom" }, 500) : undefined;
    });

    fireEvent.click(actionButton("collection"));
    await screen.findByRole("heading", { name: "Add to collection" });
    fireEvent.click(screen.getByRole("button", { name: /Destination/ }));

    await waitFor(() => expect(screen.getByText(PICKER_ERROR)).toBeInTheDocument());
    expect(server.collection("c2")!.items).toHaveLength(0);
    expect(screen.getByText("2 selected")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Destination/ }));
    await waitFor(() =>
      expect(screen.queryByRole("heading", { name: "Add to collection" })).toBeNull(),
    );
    expect(
      server.collection("c2")!.items.map((item) => item.file.id).sort(),
    ).toEqual(["a1", "b2"]);
    expect(screen.getByText("2 selected")).toBeInTheDocument();
  });
});

describe("SPEC-CORE-220 re-reads", () => {
  it("SPEC-CORE-220 the bar's re-read failure keeps the old items", async () => {
    seed([makeFile("a1"), makeFile("b2"), makeFile("c3")]);
    await loadPage("File a1");
    await enterSelectionMode();
    select("File a1");
    await waitFor(() => expect(screen.getByText("1 selected")).toBeInTheDocument());
    server.on("GET", DETAIL, () => json({ detail: "boom" }, 500));

    fireEvent.click(actionButton("tag"));
    fireEvent.change(screen.getByPlaceholderText("tag1, tag2..."), {
      target: { value: "x" },
    });
    fireEvent.click(within(bar()).getByRole("button", { name: "Apply" }));

    await waitFor(() => expect(selectionBar()).toBeNull());
    await waitFor(() => expect(server.callsTo("GET", DETAIL).length).toBeGreaterThan(1));
    expect(within(content()).getByText("File a1")).toBeInTheDocument();
    expect(within(content()).getByText("File b2")).toBeInTheDocument();
    expect(within(content()).getByText("File c3")).toBeInTheDocument();
    expect(screen.queryByText("Collection not found")).toBeNull();
    expect(document.querySelector(".animate-spin")).toBeNull();
  });

  it.each(["rename", "move", "trash"] as const)(
    "SPEC-CORE-220 %s from a file's own menu keeps the full load with its spinner",
    async (action) => {
      seed([makeFile("a1"), makeFile("b2"), makeFile("c3")]);
      await loadPage("File a1");
      const read = deferred<Response>();
      let holdRead = false;
      server.on("GET", DETAIL, () => {
        if (!holdRead) return undefined;
        holdRead = false;
        return read.promise;
      });
      const readsBefore = server.callsTo("GET", DETAIL).length;

      fireEvent.contextMenu(within(content()).getByText("File a1"), {
        clientX: 40,
        clientY: 40,
      });
      await screen.findByRole("menuitem", { name: "Move to Trash" });
      holdRead = true;
      if (action === "rename") {
        fireEvent.click(screen.getByRole("menuitem", { name: "Rename" }));
        const input = (await screen.findByPlaceholderText("New name")) as HTMLInputElement;
        fireEvent.change(input, { target: { value: "renamed.pdf" } });
        fireEvent.click(screen.getByRole("button", { name: "Change" }));
      } else if (action === "move") {
        fireEvent.click(screen.getByRole("menuitem", { name: "Move" }));
        await screen.findByRole("heading", { name: "Select destination" });
        fireEvent.click(await screen.findByRole("button", { name: "Archive" }));
        fireEvent.click(screen.getByRole("button", { name: "Move here" }));
      } else {
        fireEvent.click(screen.getByRole("menuitem", { name: "Move to Trash" }));
        const dialog = (await screen.findByRole("heading", { name: "Move to Trash" }))
          .closest('[aria-modal="true"]') as HTMLElement;
        fireEvent.click(within(dialog).getByRole("button", { name: "Move to Trash" }));
      }

      await waitFor(() =>
        expect(server.callsTo("GET", DETAIL).length).toBeGreaterThan(readsBefore),
      );
      expect(document.querySelector(".animate-spin")).not.toBeNull();
      await act(async () => {
        read.resolve(json(server.body("c1")!));
      });
      await waitFor(() =>
        expect(within(content()).getByText("File a1")).toBeInTheDocument(),
      );
      expect(document.querySelector(".animate-spin")).toBeNull();
    },
  );
});
