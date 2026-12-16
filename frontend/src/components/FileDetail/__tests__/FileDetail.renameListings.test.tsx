import { createRef } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { FileActionRow } from "../FileActionRow";
import { FileActions } from "../../FileActions";
import { ShortcutsProvider } from "../../ShortcutsProvider";
import { useFileDetailData } from "../hooks/useFileDetailData";
import {
  loadListSnapshot,
  loadMemorySnapshot,
  saveListSnapshot,
} from "@/lib/listSnapshot";
import type { FileItem } from "@/types";

const api = vi.hoisted(() => ({
  deleteFile: vi.fn(),
  getDownloadUrl: (id: string) => `/api/files/${id}/stream?download=true`,
  getFile: vi.fn(),
  getFileShared: vi.fn(),
  moveFile: vi.fn(),
  recordFileView: vi.fn().mockResolvedValue(undefined),
  renameFile: vi.fn(),
  updateFile: vi.fn(),
}));

vi.mock("@/lib/api", () => api);
vi.mock("@/components/ClipboardProvider", () => ({
  useClipboard: () => ({
    clipboard: null,
    copy: vi.fn(),
    cut: vi.fn(),
    paste: vi.fn(),
    clear: vi.fn(),
    isCut: () => false,
  }),
}));
vi.mock("@/components/SidebarProvider", () => ({
  useSidebar: () => ({ requestRefresh: vi.fn() }),
}));
vi.mock("@/components/ToastProvider", () => ({
  useToast: () => ({ error: vi.fn(), success: vi.fn(), info: vi.fn() }),
}));
vi.mock("../../RenameDialog", () => ({
  RenameDialog: ({
    open,
    onRename,
  }: {
    open: boolean;
    onRename: (name: string) => void;
  }) =>
    open ? (
      <button onClick={() => onRename("renamed.md")}>Confirm rename</button>
    ) : null,
}));
vi.mock("../../ConfirmDialog", () => ({ ConfirmDialog: () => null }));
vi.mock("../../MoveDialog", () => ({ MoveDialog: () => null }));
vi.mock("../../CollectionPicker", () => ({ CollectionPicker: () => null }));
vi.mock("../../AddonSlot", () => ({
  AddonSlot: () => null,
  SlotEntryRenderer: () => null,
}));
vi.mock("../../FavoriteButton", () => ({ FavoriteButton: () => null }));
vi.mock("../../LikeButton", () => ({ LikeButton: () => null }));
vi.mock("../../TrustTierControl", () => ({ TrustTierControl: () => null }));
vi.mock("../../CastButton", () => ({ CastButton: () => null }));

function makeFile(overrides: Partial<FileItem> = {}): FileItem {
  return {
    image_width: null,
    image_height: null,
    id: "file-1",
    filename: "note.md",
    title: "Note",
    description: "",
    drive: "main",
    folder_path: "notes",
    file_type: "document",
    mime_type: "text/markdown",
    thumbnail_url: "",
    has_thumbnail: false,
    file_size: 100,
    duration: null,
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
    ...overrides,
  };
}

function saveTwoDrives() {
  const filters = {
    sort: "created_at" as const,
    order: "desc" as const,
    typeFilter: null,
    viewMode: "grid" as const,
  };
  saveListSnapshot({
    key: "main|notes||",
    scrollY: 100,
    pagesLoaded: 1,
    items: [makeFile()],
    total: 1,
    folders: [],
    filters,
  });
  saveListSnapshot({
    key: "other|notes||",
    scrollY: 200,
    pagesLoaded: 1,
    items: [makeFile({ drive: "other", id: "other-1" })],
    total: 1,
    folders: [],
    filters,
  });
}

function DetailActionRow() {
  const data = useFileDetailData("file-1");
  if (!data.file) return null;
  return (
    <FileActionRow
      file={data.file}
      onFileChange={data.setFile}
      onRefetch={data.refetch}
      onStartEdit={data.startEditing}
      onRenamed={data.onRenamed}
      videoRef={createRef<HTMLVideoElement>()}
      addonSlotProps={{}}
    />
  );
}

function renameFromMenu() {
  fireEvent.click(screen.getByLabelText("File actions"));
  fireEvent.click(screen.getByRole("menuitem", { name: /^Rename$/ }));
  fireEvent.click(screen.getByText("Confirm rename"));
}

describe("renaming from the file detail's File actions menu", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
    const original = makeFile();
    const renamed = makeFile({ filename: "renamed.md", title: "renamed" });
    api.getFileShared.mockResolvedValue(original);
    api.getFile.mockResolvedValue(renamed);
    api.renameFile.mockResolvedValue(renamed);
    saveTwoDrives();
  });

  it("clears saved listings for the file's drive and no other", async () => {
    render(
      <ShortcutsProvider>
        <DetailActionRow />
      </ShortcutsProvider>,
    );
    await waitFor(() =>
      expect(screen.getByLabelText("File actions")).toBeInTheDocument(),
    );

    renameFromMenu();

    await waitFor(() => expect(api.renameFile).toHaveBeenCalled());
    expect(window.sessionStorage.getItem("hv_list_snapshot")).toBeNull();
    expect(loadMemorySnapshot("main|notes||")).toBeNull();
    expect(loadMemorySnapshot("other|notes||")).not.toBeNull();
  });

  it("leaves saved listings alone when FileActions is used outside file detail", async () => {
    render(
      <ShortcutsProvider>
        <FileActions file={makeFile()} />
      </ShortcutsProvider>,
    );

    renameFromMenu();

    await waitFor(() => expect(api.renameFile).toHaveBeenCalled());
    expect(loadListSnapshot("other|notes||")).not.toBeNull();
    expect(loadMemorySnapshot("main|notes||")).not.toBeNull();
  });
});
