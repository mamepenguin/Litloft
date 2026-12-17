import { describe, it, expect, vi, afterEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  cleanup,
  waitFor,
} from "@testing-library/react";
import { useState } from "react";
import { createPortal } from "react-dom";

import { FileActions } from "@/components/FileActions";
import { ShortcutsProvider } from "../ShortcutsProvider";
import type { FileItem } from "@/types";

const SLOT = "file-actions-menu";
const ENTRY = {
  id: "dialog-row",
  label: "Dialog row",
  priority: 10,
  addonName: "knowledge",
};

vi.mock("@/components/AddonSlotsProvider", () => ({
  useAddonSlots: () => ({
    addons: {},
    slots: { [SLOT]: [ENTRY] },
    loading: false,
    getSlotEntries: (id: string) => (id === SLOT ? [ENTRY] : []),
    hasSlot: (id: string) => id === SLOT,
  }),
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
}));

let mounts = 0;

function DialogRow({
  onDialogOpenChange,
  onRequestClose,
}: {
  onDialogOpenChange: (open: boolean) => void;
  onRequestClose: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [mountId] = useState(() => ++mounts);
  return (
    <>
      <button
        role="menuitem"
        data-mount={mountId}
        onClick={() => {
          setOpen(true);
          onDialogOpenChange(true);
        }}
      >
        Create note
      </button>
      {open &&
        createPortal(
          <div role="dialog">
            <input aria-label="note title" />
            <button type="button" onClick={onRequestClose}>
              Close addon dialog
            </button>
          </div>,
          document.body,
        )}
    </>
  );
}

vi.mock("@/addons/knowledge/slots.ts", () => ({
  slotComponents: { "dialog-row": DialogRow },
}));

const file = {
  id: "file-1",
  filename: "clip.mp4",
  title: "Clip",
  description: "",
  drive: "main",
  folder_path: "videos",
  file_type: "video",
  mime_type: "video/mp4",
  thumbnail_url: "",
  has_thumbnail: false,
  file_size: 1000,
  duration: 60,
  image_width: null,
  image_height: null,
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
} as unknown as FileItem;

function stubMatchMedia(): void {
  vi.stubGlobal(
    "matchMedia",
    (query: string) =>
      ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList,
  );
}

afterEach(() => {
  cleanup();
  mounts = 0;
  vi.unstubAllGlobals();
});

const WIDTHS = [
  { width: 375, name: "phone" },
  { width: 1024, name: "desktop" },
] as const;

describe("SPEC-CORE-216 I5 a dialog opened from an addon row in the file menu", () => {
  for (const { width, name } of WIDTHS) {
    it(`keeps the row mounted and the menu open at ${name} width until onRequestClose`, async () => {
      stubMatchMedia();
      vi.stubGlobal("innerWidth", width);
      render(
        <ShortcutsProvider>
          <FileActions
            file={file}
            addonProps={{ fileId: file.id, drive: file.drive }}
          />
        </ShortcutsProvider>,
      );

      const trigger = screen.getByRole("button", { name: "File actions" });
      fireEvent.click(trigger);
      const row = await screen.findByRole("menuitem", { name: "Create note" });
      expect(row.dataset.mount).toBe("1");

      fireEvent.click(row);
      await waitFor(() => expect(screen.getByRole("dialog")).toBeInTheDocument());
      expect(screen.getByRole("menuitem", { name: "Create note" })).toBe(row);
      expect(row.dataset.mount).toBe("1");

      fireEvent.pointerDown(screen.getByLabelText("note title"), { button: 0 });
      expect(screen.getByRole("menu")).toBeInTheDocument();
      expect(screen.getByRole("dialog")).toBeInTheDocument();

      fireEvent.keyDown(document, { key: "Escape" });
      expect(screen.getByRole("menu")).toBeInTheDocument();
      expect(screen.getByRole("dialog")).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Close addon dialog" }));
      await waitFor(() =>
        expect(screen.queryByRole("menu")).not.toBeInTheDocument(),
      );
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(trigger).toHaveFocus();
    });
  }
});
