/**
 * SPEC-CORE-219 acceptance: removing one file from a collection page.
 * The page is the real `CollectionDetail` with the real grid, list, context
 * menu and items pane; requests are answered by a small in-test server.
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

const fileView = vi.hoisted(() => ({ mounts: 0 }));
vi.mock("@/components/folder/RightPaneFile", async () => {
  const React = await import("react");
  return {
    RightPaneFile: ({ fileId }: { fileId: string }) => {
      React.useEffect(() => {
        fileView.mounts += 1;
      }, []);
      return React.createElement("div", {
        "data-testid": "file-view",
        "data-file": fileId,
      });
    },
  };
});

import { CollectionDetail } from "../CollectionDetail";
import { ShortcutsProvider } from "../ShortcutsProvider";
import { installWideMatchMedia, createServer, json, makeFile } from "./helpers/collectionRemoveServer";

const COLLECTION_NAME = "Road Trip";
const REMOVE_ACCESSIBLE = "Remove from collection";
const ERROR_REMOVE = "Could not remove from the collection";
const MOVE_TO_TRASH = "Move to Trash";
const DETAIL = /^\/api\/drives\/main\/collections\/c1$/;
const REMOVE = /^\/api\/drives\/main\/collections\/c1\/items\/remove$/;

let server: ReturnType<typeof createServer>;

function seed() {
  server = createServer({
    collections: [
      {
        id: "c1",
        name: COLLECTION_NAME,
        files: [makeFile("a1"), makeFile("b2"), makeFile("c3")],
      },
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
const pane = () => document.querySelector("aside") as HTMLElement;

async function loadPage() {
  const view = page();
  await screen.findByRole("heading", { name: COLLECTION_NAME });
  await waitFor(() => expect(within(content()).getByText("File a1")).toBeInTheDocument());
  return view;
}

function switchToList() {
  fireEvent.click(screen.getByRole("button", { name: "List view" }));
}

async function openFileMenu(mode: "grid" | "list", title: string) {
  if (mode === "list") switchToList();
  await waitFor(() => expect(within(content()).getByText(title)).toBeInTheDocument());
  if (mode === "grid") {
    fireEvent.contextMenu(within(content()).getByText(title), {
      clientX: 40,
      clientY: 40,
    });
  } else {
    fireEvent.click(
      within(content()).getByRole("button", { name: `Actions for ${title}` }),
    );
  }
  await screen.findByRole("menuitem", { name: "Move to Trash" });
}

function paneRemove(title: string) {
  const row = within(pane())
    .getAllByText(title)
    .map((el) => el.closest("li"))
    .find((el): el is HTMLLIElement => el !== null)!;
  return within(row).getByRole("button", { name: REMOVE_ACCESSIBLE });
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
  fileView.mounts = 0;
  seed();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  treeEnabledStore.reset();
});

describe("SPEC-CORE-219 the menu row and the pane button", () => {
  it.each(["grid", "list"] as const)(
    "SPEC-CORE-219 I7 the menu row is directly above Move to Trash on a %s",
    async (mode) => {
      await loadPage();
      await openFileMenu(mode, "File a1");

      const labels = screen
        .getAllByRole("menuitem")
        .map((el) => (el.textContent ?? "").trim());
      const remove = labels.indexOf(REMOVE_ACCESSIBLE);
      const trash = labels.indexOf(MOVE_TO_TRASH);
      expect(remove).toBeGreaterThanOrEqual(0);
      expect(remove).toBe(trash - 1);
    },
  );

  it.each(["menu-grid", "menu-list", "pane"] as const)(
    "SPEC-CORE-219 choosing %s sends the file id to the new endpoint, drops it from grid/list, pane and count, and does not redraw from the answer",
    async (trigger) => {
      await loadPage();
      const staleBody = server.body("c1")!;
      server.on("POST", REMOVE, () => json(staleBody));

      if (trigger === "pane") {
        fireEvent.click(paneRemove("File a1"));
      } else {
        const mode = trigger === "menu-grid" ? "grid" : "list";
        await openFileMenu(mode, "File a1");
        fireEvent.click(screen.getByRole("menuitem", { name: REMOVE_ACCESSIBLE }));
        expect(screen.queryByRole("menuitem")).toBeNull();
      }

      await waitFor(() => expect(server.callsTo("POST", REMOVE)).toHaveLength(1));
      const call = server.callsTo("POST", REMOVE)[0];
      expect(call.body).toEqual({ file_ids: ["a1"] });
      expect(within(content()).queryByText("File a1")).toBeNull();
      expect(within(pane()).queryByText("File a1")).toBeNull();
      expect(within(content()).getByText("File b2")).toBeInTheDocument();
      expect(within(pane()).getByText("File b2")).toBeInTheDocument();
      expect(screen.getByText("2 items")).toBeInTheDocument();
      expect(server.callsTo("DELETE", /\/items\/\d+$/)).toEqual([]);

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
      expect(within(content()).queryByText("File a1")).toBeNull();
    },
  );

  it("SPEC-CORE-219 I9 the menu row and pane button share ListMinus and the accessible name, and neither is the bin", async () => {
    await loadPage();
    const paneButton = paneRemove("File a1");
    await openFileMenu("grid", "File a1");
    const menuRow = screen.getByRole("menuitem", { name: REMOVE_ACCESSIBLE });

    expect(paneButton).toHaveAccessibleName(REMOVE_ACCESSIBLE);
    expect(menuRow).toHaveAccessibleName(REMOVE_ACCESSIBLE);
    expect(iconClassOf(paneButton)).toBe("lucide-list-minus");
    expect(iconClassOf(menuRow)).toBe("lucide-list-minus");
    expect(iconClassOf(paneButton)).not.toMatch(/lucide-trash/);
    expect(iconClassOf(menuRow)).not.toMatch(/lucide-trash/);
    expect(paneButton.className).not.toMatch(/(?:hover:)?text-danger/);
  });

  it("SPEC-CORE-219 I9 the pane button keeps its place in the row after another file is removed", async () => {
    await loadPage();
    const before = paneRemove("File b2");
    expect(within(before.closest("li")!).getByRole("button", { name: "Move up" })).toBeInTheDocument();
    expect(within(before.closest("li")!).getByRole("button", { name: "Move down" })).toBeInTheDocument();

    server.on("POST", REMOVE, () => undefined);
    fireEvent.click(paneRemove("File a1"));
    await waitFor(() => expect(server.callsTo("POST", REMOVE)).toHaveLength(1));
    expect(paneRemove("File b2")).toBeInTheDocument();
  });
});

describe("SPEC-CORE-219 single removal failures", () => {
  it.each(["re-read succeeds", "re-read fails"] as const)(
    "SPEC-CORE-219 a failed single removal shows a toast and puts the item back in its old place whether or not the %s",
    async (readOutcome) => {
      await loadPage();
      server.on("POST", REMOVE, () => json({ detail: "boom" }, 500));
      if (readOutcome === "re-read fails") {
        server.on("GET", DETAIL, () => json({ detail: "boom" }, 500));
      }
      const readsBefore = server.callsTo("GET", DETAIL).length;

      await openFileMenu("grid", "File a1");
      fireEvent.click(screen.getByRole("menuitem", { name: REMOVE_ACCESSIBLE }));

      await waitFor(() => expect(server.callsTo("POST", REMOVE)).toHaveLength(1));
      await waitFor(() =>
        expect(toast.error.mock.calls.map((call) => call[0])).toContain(ERROR_REMOVE),
      );
      await waitFor(() =>
        expect(server.callsTo("GET", DETAIL).length).toBeGreaterThan(readsBefore),
      );
      await waitFor(() =>
        expect(within(content()).getByText("File a1")).toBeInTheDocument(),
      );
      expect(within(pane()).getByText("File a1")).toBeInTheDocument();
      expect(screen.getByText("3 items")).toBeInTheDocument();
      const text = content().textContent ?? "";
      expect(text.indexOf("File a1")).toBeLessThan(text.indexOf("File b2"));
      expect(text.indexOf("File b2")).toBeLessThan(text.indexOf("File c3"));
    },
  );

  it("SPEC-CORE-219 a failed single removal after a reorder keeps the new order when the re-read fails", async () => {
    await loadPage();
    server.on("PUT", /\/collections\/c1\/items\/reorder$/, () => json(server.body("c1")));
    fireEvent.click(
      within(paneRemove("File c3").closest("li")!).getByRole("button", { name: "Move up" }),
    );
    await waitFor(() => {
      const text = content().textContent ?? "";
      expect(text.indexOf("File c3")).toBeLessThan(text.indexOf("File b2"));
    });
    server.on("POST", REMOVE, () => json({ detail: "boom" }, 500));
    server.on("GET", DETAIL, () => json({ detail: "boom" }, 500));

    fireEvent.click(paneRemove("File c3"));

    await waitFor(() =>
      expect(toast.error.mock.calls.map((call) => call[0])).toContain(ERROR_REMOVE),
    );
    await waitFor(() =>
      expect(within(content()).getByText("File c3")).toBeInTheDocument(),
    );
    const text = content().textContent ?? "";
    expect(text.indexOf("File a1")).toBeLessThan(text.indexOf("File c3"));
    expect(text.indexOf("File c3")).toBeLessThan(text.indexOf("File b2"));
  });

  it("SPEC-CORE-219 two overlapping removals that both fail put both files back in order when the re-read fails", async () => {
    await loadPage();
    server.on("POST", REMOVE, () => json({ detail: "boom" }, 500));
    server.on("GET", DETAIL, () => json({ detail: "boom" }, 500));

    fireEvent.click(paneRemove("File a1"));
    fireEvent.click(paneRemove("File b2"));

    await waitFor(() => expect(screen.getByText("3 items")).toBeInTheDocument());
    const text = content().textContent ?? "";
    expect(text.indexOf("File a1")).toBeLessThan(text.indexOf("File b2"));
    expect(text.indexOf("File b2")).toBeLessThan(text.indexOf("File c3"));
  });

  it("SPEC-CORE-219 a failed single removal keeps the open file mounted", async () => {
    nav.state.params = new URLSearchParams("file=a1");
    page();
    await waitFor(() =>
      expect(screen.getByTestId("file-view")).toHaveAttribute("data-file", "a1"),
    );
    await waitFor(() =>
      expect(within(pane()).getByText("File a1")).toBeInTheDocument(),
    );
    const mountsBefore = fileView.mounts;
    server.on("POST", REMOVE, () => json({ detail: "boom" }, 500));

    fireEvent.click(paneRemove("File a1"));

    await waitFor(() => expect(server.callsTo("POST", REMOVE)).toHaveLength(1));
    await waitFor(() =>
      expect(toast.error.mock.calls.map((call) => call[0])).toContain(ERROR_REMOVE),
    );
    expect(fileView.mounts).toBe(mountsBefore);
    expect(screen.getByTestId("file-view")).toHaveAttribute("data-file", "a1");
    expect(nav.state.params.get("file")).toBe("a1");
  });
});

describe("SPEC-CORE-219 I7 the shared menu keeps its rows outside the collection page", () => {
  it("SPEC-CORE-219 a FileContextMenu rendered as other pages render it has no Remove from collection and the same rows in the same order", async () => {
    const { FileContextMenu } = await import("../FileContextMenu");
    const target: FileItem = makeFile("zz");
    render(
      <ShortcutsProvider>
        <FileContextMenu
          open
          position={{ x: 10, y: 10 }}
          target={target}
          onClose={vi.fn()}
          onUpdate={vi.fn()}
          onRemoveFromContinue={async () => {}}
          onRemoveFromHistory={async () => {}}
        />
      </ShortcutsProvider>,
    );

    expect(
      screen.getAllByRole("menuitem").map((el) => (el.textContent ?? "").trim()),
    ).toEqual([
      "Download",
      "Add to collection",
      "Copy",
      "Cut",
      "Copy ID",
      "Rename",
      "Move",
      "Remove from Continue",
      "Remove from history",
      "Move to Trash",
    ]);
    expect(screen.queryByRole("menuitem", { name: REMOVE_ACCESSIBLE })).toBeNull();
  });
});
