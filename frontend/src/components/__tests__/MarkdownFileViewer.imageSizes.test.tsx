/**
 * SPEC-CORE-215: the Markdown file page holds a fetched body back until the
 * sizes of its loft images are known, for at most 800 ms, so the body is
 * first drawn with every known image box at its final size.
 *
 * The size map lives for the tab, so every case uses ids no other case uses.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactElement } from "react";

import { MarkdownFileViewer } from "@/components/MarkdownPreview";

const MESSAGES = { text: { loading: "Loading...", loadFailed: "Failed {error}" } };

function ui(fileId: string, reloadKey = 0): ReactElement {
  return (
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <MarkdownFileViewer fileId={fileId} externalReloadKey={reloadKey} />
    </NextIntlClientProvider>
  );
}

let counter = 0;
function freshId(tag: string): string {
  return `${tag}${String(++counter).padStart(12 - tag.length, "0")}`;
}

const loft = (id: string) => `![${id}](loft://${id})`;

interface BatchCall {
  ids: string[];
  resolve: (files: Array<Record<string, unknown>>) => void;
  fail: () => void;
}

let calls: BatchCall[] = [];
let bodies: Record<string, string> = {};

function idsOf(body: unknown): string[] {
  if (typeof body !== "string") return [];
  const parsed = JSON.parse(body) as unknown;
  if (Array.isArray(parsed)) return parsed as string[];
  for (const value of Object.values(parsed as Record<string, unknown>)) {
    if (Array.isArray(value)) return value as string[];
  }
  return [];
}

const jsonResponse = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" },
  });

beforeEach(() => {
  calls = [];
  bodies = {};
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.includes("/api/files/batch/get")) {
        return new Promise<Response>((resolve) => {
          calls.push({
            ids: idsOf(init?.body),
            resolve: (files) => resolve(jsonResponse(files)),
            fail: () => resolve(jsonResponse({ detail: "down" }, 500)),
          });
        });
      }
      if (url.includes("/wiki-resolutions")) return Promise.resolve(jsonResponse({ resolutions: {} }));
      if (url.includes("/tags")) return Promise.resolve(jsonResponse([]));
      const stream = url.match(/\/api\/files\/([^/]+)\/stream/);
      if (stream && bodies[stream[1]] !== undefined) {
        return Promise.resolve(
          new Response(bodies[stream[1]], { status: 200, headers: { "content-type": "text/plain" } }),
        );
      }
      return Promise.resolve(jsonResponse({ detail: "not in the case" }, 404));
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function bodyImg(container: HTMLElement, id: string): HTMLImageElement | null {
  return container.querySelector<HTMLImageElement>(`.markdown-body img[src*="/api/files/${id}/"]`);
}

async function learnSize(id: string, width: number, height: number): Promise<void> {
  const page = freshId("learn");
  bodies[page] = loft(id);
  const view = render(ui(page));
  await waitFor(() => expect(calls.some((c) => c.ids.includes(id))).toBe(true));
  calls.find((c) => c.ids.includes(id))!.resolve([{ id, image_width: width, image_height: height }]);
  await waitFor(() => expect(bodyImg(view.container, id)?.getAttribute("width")).toBe(String(width)));
  view.unmount();
}

describe("SPEC-CORE-215 the Markdown file page waits for its loft image sizes", () => {
  it("keeps the loading card while the lookup is out, then draws the body with each image at its stored size", async () => {
    const page = freshId("page");
    const image = freshId("imag");
    bodies[page] = `# Title\n\n${loft(image)}\n\nText after the picture.`;

    const { container } = render(ui(page));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].ids).toEqual([image]);
    await sleep(300);
    expect(screen.getByText("Loading...")).toBeInTheDocument();
    expect(container.querySelector(".markdown-body")).toBeNull();

    calls[0].resolve([{ id: image, image_width: 1600, image_height: 900 }]);

    await waitFor(() => expect(bodyImg(container, image)).not.toBeNull());
    expect(bodyImg(container, image)!.getAttribute("width")).toBe("1600");
    expect(bodyImg(container, image)!.getAttribute("height")).toBe("900");
  });

  it("draws the body unsized at 800 ms when the lookup has not answered, and a late answer sizes the image already drawn", async () => {
    const page = freshId("page");
    const image = freshId("imag");
    bodies[page] = `${loft(image)}\n\nAfter.`;

    const { container } = render(ui(page));
    await waitFor(() => expect(calls).toHaveLength(1));
    const askedAt = performance.now();

    await sleep(500);
    expect(container.querySelector(".markdown-body")).toBeNull();

    await waitFor(() => expect(bodyImg(container, image)).not.toBeNull(), { timeout: 2000 });
    expect(performance.now() - askedAt).toBeLessThan(1100);
    const drawn = bodyImg(container, image)!;
    expect(drawn.hasAttribute("width")).toBe(false);

    calls[0].resolve([{ id: image, image_width: 320, image_height: 240 }]);

    await waitFor(() => expect(bodyImg(container, image)!.getAttribute("width")).toBe("320"));
    expect(bodyImg(container, image)).toBe(drawn);
    expect(drawn.getAttribute("height")).toBe("240");
  });

  it("draws the body unsized as soon as the lookup fails", async () => {
    const page = freshId("page");
    const image = freshId("imag");
    bodies[page] = loft(image);

    const { container } = render(ui(page));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(container.querySelector(".markdown-body")).toBeNull();

    calls[0].fail();

    await waitFor(() => expect(bodyImg(container, image)).not.toBeNull(), { timeout: 300 });
    expect(bodyImg(container, image)!.hasAttribute("width")).toBe(false);
  });

  it("sends nothing and waits for nothing when every loft size is known, or the body has no loft image", async () => {
    const image = freshId("imag");
    await learnSize(image, 200, 100);
    const before = calls.length;

    const known = freshId("page");
    bodies[known] = `${loft(image)}\n\nKnown.`;
    const first = render(ui(known));
    await waitFor(() => expect(bodyImg(first.container, image)).not.toBeNull(), { timeout: 300 });
    expect(bodyImg(first.container, image)!.getAttribute("width")).toBe("200");
    first.unmount();

    const plain = freshId("page");
    bodies[plain] = "# Plain\n\n![ext](https://example.com/p.jpg)";
    const second = render(ui(plain));
    await waitFor(() => expect(second.container.querySelector(".markdown-body")).not.toBeNull(), {
      timeout: 300,
    });

    expect(calls.length).toBe(before);
  });

  it("keeps the previous body on screen while a reload's new images are looked up, then draws the new body sized", async () => {
    const page = freshId("page");
    const image = freshId("imag");
    bodies[page] = "First version of the note.";

    const { container, rerender } = render(ui(page, 0));
    await waitFor(() => expect(screen.getByText("First version of the note.")).toBeInTheDocument());

    bodies[page] = `Second version.\n\n${loft(image)}`;
    rerender(ui(page, 1));

    await waitFor(() => expect(calls).toHaveLength(1));
    await sleep(100);
    expect(screen.getByText("First version of the note.")).toBeInTheDocument();
    expect(screen.queryByText("Loading...")).toBeNull();

    calls[0].resolve([{ id: image, image_width: 64, image_height: 48 }]);

    await waitFor(() => expect(screen.getByText("Second version.")).toBeInTheDocument());
    expect(bodyImg(container, image)!.getAttribute("width")).toBe("64");
    expect(bodyImg(container, image)!.getAttribute("height")).toBe("48");
  });

  it("keeps the previous file's body on screen while the next file's images are looked up", async () => {
    const first = freshId("page");
    const second = freshId("page");
    const image = freshId("imag");
    bodies[first] = "The first file.";
    bodies[second] = `The second file.\n\n${loft(image)}`;

    const { container, rerender } = render(ui(first));
    await waitFor(() => expect(screen.getByText("The first file.")).toBeInTheDocument());

    rerender(ui(second));
    await waitFor(() => expect(calls).toHaveLength(1));
    await sleep(100);
    expect(screen.getByText("The first file.")).toBeInTheDocument();

    calls[0].resolve([{ id: image, image_width: 90, image_height: 60 }]);
    await waitFor(() => expect(screen.getByText("The second file.")).toBeInTheDocument());
    expect(bodyImg(container, image)!.getAttribute("width")).toBe("90");
  });
});
