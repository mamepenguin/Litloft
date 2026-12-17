/**
 * SPEC-CORE-215: the full-screen gallery turns its index at once and keeps
 * drawing the previous face until the new face has decoded, for at most
 * 500 ms after the newest turn.
 *
 * `decode()` is answered per file by the case. The spinner of the slow-decode
 * fallback is measured in the browser suite: jsdom loads no picture, so the
 * gallery's own loading state is never visible here.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

import { ImageGallery } from "../ImageGallery";
import { ShortcutsProvider } from "../ShortcutsProvider";
import type { FileItem } from "@/types";
import { installPointerEvent } from "@/test/pointerEvent";
import { SPREAD_MODE_KEY } from "@/lib/spreadPreference";

installPointerEvent();

vi.mock("@/lib/api", () => ({
  getDriveFiles: vi.fn(),
  getStreamUrl: (id: string) => `/api/files/${id}/stream`,
}));

import { getDriveFiles } from "@/lib/api";
const mockGetDriveFiles = vi.mocked(getDriveFiles);

function makeImage(id: string, title: string): FileItem {
  return {
    image_width: 1200,
    image_height: 800,
    id,
    filename: `${title}.jpg`,
    title,
    description: "",
    drive: "photos",
    folder_path: "vacation",
    file_type: "image",
    mime_type: "image/jpeg",
    thumbnail_url: `/api/files/${id}/thumbnail`,
    has_thumbnail: false,
    file_size: 500000,
    duration: null,
    liked_at: null,
    is_favorite: false,
    tags: [],
    subtitles: [],
    deleted_at: null,
    missing_since: null,
    trust_tier: "verified",
    trust_reviewed_at: null,
    created_at: "2026-03-20T10:00:00",
    updated_at: "2026-03-20T10:00:00",
    modified_at: null,
  };
}

const images = [
  makeImage("img1", "Photo 1"),
  makeImage("img2", "Photo 2"),
  makeImage("img3", "Photo 3"),
  makeImage("img4", "Photo 4"),
];

interface Pending {
  promise: Promise<void>;
  resolve: () => void;
  reject: () => void;
}

let decodes = new Map<string, Pending>();

function pendingFor(id: string): Pending {
  let entry = decodes.get(id);
  if (!entry) {
    let resolve!: () => void;
    let reject!: () => void;
    const promise = new Promise<void>((res, rej) => {
      resolve = res;
      reject = () => rej(new DOMException("decode failed", "EncodingError"));
    });
    promise.catch(() => {});
    entry = { promise, resolve, reject };
    decodes.set(id, entry);
  }
  return entry;
}

function idOfSrc(src: string): string {
  return src.match(/\/api\/files\/([^/]+)\//)?.[1] ?? src;
}

let nativeDecode: PropertyDescriptor | undefined;

beforeEach(() => {
  vi.useFakeTimers();
  decodes = new Map();
  mockGetDriveFiles.mockResolvedValue({
    data: images,
    meta: { total: images.length, page: 1, limit: 500 },
  });
  localStorage.removeItem(SPREAD_MODE_KEY);
  nativeDecode = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "decode");
  Object.defineProperty(HTMLImageElement.prototype, "decode", {
    configurable: true,
    value(this: HTMLImageElement) {
      return pendingFor(idOfSrc(this.src)).promise;
    },
  });
});

afterEach(() => {
  if (nativeDecode) Object.defineProperty(HTMLImageElement.prototype, "decode", nativeDecode);
  else delete (HTMLImageElement.prototype as { decode?: unknown }).decode;
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.removeItem(SPREAD_MODE_KEY);
});

/** The pictures the frame draws, by file id. */
function drawn(): string[] {
  return [...document.querySelectorAll<HTMLImageElement>("[data-face] img")].map((img) =>
    idOfSrc(img.getAttribute("src") ?? ""),
  );
}

async function opened(): Promise<void> {
  render(
    <ShortcutsProvider>
      <ImageGallery open file={images[0]} onClose={vi.fn()} />
    </ShortcutsProvider>,
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(50);
  });
  pendingFor("img1").resolve();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(50);
  });
  expect(drawn()).toEqual(["img1"]);
}

function turnNext(): void {
  act(() => {
    document.dispatchEvent(new Event("pointermove", { bubbles: true }));
  });
  fireEvent.keyDown(document, { key: "ArrowRight" });
}

async function settle(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe("SPEC-CORE-215 the gallery turns to a decoded page", () => {
  it("moves the counter and title at once, keeps drawing the previous page, and draws the new one when it decodes", async () => {
    await opened();

    turnNext();

    expect(screen.getByText("2 / 4")).toBeInTheDocument();
    expect(screen.getByText("Photo 2")).toBeInTheDocument();
    expect(drawn()).toEqual(["img1"]);

    await settle(100);
    expect(drawn()).toEqual(["img1"]);

    pendingFor("img2").resolve();
    await settle(0);

    expect(drawn()).toEqual(["img2"]);
  });

  it("retargets the wait to the newest page when turned again, and ignores the older page's decode", async () => {
    await opened();

    turnNext();
    await settle(50);
    turnNext();

    expect(screen.getByText("3 / 4")).toBeInTheDocument();
    pendingFor("img2").resolve();
    await settle(0);
    expect(drawn()).toEqual(["img1"]);

    pendingFor("img3").resolve();
    await settle(0);
    expect(drawn()).toEqual(["img3"]);
  });

  it("falls back to drawing the newest page 500 ms after its turn, and a second turn restarts that clock", async () => {
    await opened();

    turnNext();
    await settle(400);
    expect(drawn()).toEqual(["img1"]);

    turnNext();
    await settle(400);
    expect(drawn()).toEqual(["img1"]);

    await settle(150);
    expect(drawn()).toEqual(["img3"]);
  });

  it("draws the new page at once when its decode is rejected", async () => {
    await opened();

    turnNext();
    expect(drawn()).toEqual(["img1"]);

    pendingFor("img2").reject();
    await settle(0);

    expect(drawn()).toEqual(["img2"]);
  });
});
