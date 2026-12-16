import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";

import { ClipboardProvider } from "@/components/ClipboardProvider";
import { ToastProvider } from "@/components/ToastProvider";
import {
  CardFileMenuProvider,
  useCardFileMenu,
} from "@/components/appshell/CardFileMenu";
import { VideoCard, type VideoCardMenu } from "@/components/videoapp/VideoCard";
import type { ShelfItemAction } from "@/lib/addons";
import {
  clearAll,
  readShelfSnapshot,
  shelfMemoryGeneration,
  writeShelfSnapshot,
} from "@/lib/shelfSnapshot";
import enMessages from "@/messages-core/en.json";
import type { ShelfItem } from "@/lib/api";

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: { children: ReactNode; href: string; [key: string]: unknown }) => (
    <a href={href} {...props}>{children}</a>
  ),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));
vi.mock("@/components/ConfirmDialog", () => ({ ConfirmDialog: () => null }));
vi.mock("@/components/CollectionPicker", () => ({ CollectionPicker: () => null }));

const item: ShelfItem = {
  id: "r1",
  filename: "r1.mp4",
  title: "Vid r1",
  description: "",
  drive: "d",
  folder_path: "",
  file_type: "video",
  mime_type: "video/mp4",
  thumbnail_url: "",
  has_thumbnail: false,
  file_size: 1,
  duration: 120,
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
  modified_at: null,
};

function Host({
  actions,
  onRemoved,
  onRestored,
}: {
  actions: ShelfItemAction[];
  onRemoved: () => void;
  onRestored: () => void;
}) {
  const cards = useCardFileMenu({ scope: "page", hasProfile: true });
  const menu: VideoCardMenu = {
    actions,
    viewer: "alice",
    isSameViewer: () => true,
    onRemoved,
    onRestored,
  };
  const items = cards.filter("page", [item]);
  return (
    <CardFileMenuProvider value={cards.context}>
      {items.map((entry) => (
        <VideoCard key={entry.id} item={entry} menu={menu} fileMenu={{ listKey: "page" }} />
      ))}
      {cards.menu}
    </CardFileMenuProvider>
  );
}

async function openMenu() {
  const text = screen.getByText("Vid r1");
  await act(async () => {
    fireEvent.contextMenu(text);
  });
  return screen.findByRole("menuitem", { name: "Not interested" });
}

async function choose(row: HTMLElement) {
  await act(async () => {
    fireEvent.pointerDown(row);
    fireEvent.click(row);
  });
}

beforeEach(() => {
  clearAll();
  writeShelfSnapshot("home", "media|Alice", { marker: 1 }, shelfMemoryGeneration());
});

afterEach(() => {
  clearAll();
});

describe("item-action memory clearing", () => {
  it("clears shelf memory when the action succeeds and again when its undo succeeds", async () => {
    const undo = vi.fn(async () => {});
    const run = vi.fn(async () => ({ message: "Removed from your picks", undo }));
    const onRemoved = vi.fn();
    const onRestored = vi.fn();
    render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <ToastProvider>
          <ClipboardProvider>
            <Host
              actions={[{ id: "not-interested", label: "Not interested", run }]}
              onRemoved={onRemoved}
              onRestored={onRestored}
            />
          </ClipboardProvider>
        </ToastProvider>
      </NextIntlClientProvider>,
    );

    await choose(await openMenu());
    expect(run).toHaveBeenCalledWith("r1");
    expect(onRemoved).toHaveBeenCalled();
    expect(readShelfSnapshot("home", "media|Alice")).toBeUndefined();

    writeShelfSnapshot("home", "media|Alice", { marker: 2 }, shelfMemoryGeneration());
    const undoButton = await screen.findByRole("button", { name: "Undo" });
    await act(async () => {
      fireEvent.click(undoButton);
    });
    expect(undo).toHaveBeenCalled();
    expect(onRestored).toHaveBeenCalled();
    expect(readShelfSnapshot("home", "media|Alice")).toBeUndefined();
  });

  it("clears nothing when the action fails", async () => {
    const run = vi.fn(async () => {
      throw new Error("down");
    });
    render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <ToastProvider>
          <ClipboardProvider>
            <Host
              actions={[{ id: "not-interested", label: "Not interested", run }]}
              onRemoved={vi.fn()}
              onRestored={vi.fn()}
            />
          </ClipboardProvider>
        </ToastProvider>
      </NextIntlClientProvider>,
    );

    await choose(await openMenu());
    expect(run).toHaveBeenCalledWith("r1");
    expect(readShelfSnapshot("home", "media|Alice")).toEqual({ marker: 1 });
  });

  it("clears nothing when its undo fails", async () => {
    const undo = vi.fn(async () => {
      throw new Error("down");
    });
    const run = vi.fn(async () => ({ message: "Removed from your picks", undo }));
    render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <ToastProvider>
          <ClipboardProvider>
            <Host
              actions={[{ id: "not-interested", label: "Not interested", run }]}
              onRemoved={vi.fn()}
              onRestored={vi.fn()}
            />
          </ClipboardProvider>
        </ToastProvider>
      </NextIntlClientProvider>,
    );

    await choose(await openMenu());
    expect(readShelfSnapshot("home", "media|Alice")).toBeUndefined();

    writeShelfSnapshot("home", "media|Alice", { marker: 3 }, shelfMemoryGeneration());
    const undoButton = await screen.findByRole("button", { name: "Undo" });
    await act(async () => {
      fireEvent.click(undoButton);
    });
    expect(undo).toHaveBeenCalled();
    expect(readShelfSnapshot("home", "media|Alice")).toEqual({ marker: 3 });
  });
});
