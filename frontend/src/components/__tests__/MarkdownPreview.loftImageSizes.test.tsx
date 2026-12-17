/**
 * SPEC-CORE-215: a loft image in any `MarkdownPreview` takes its stored size
 * from `POST /api/files/batch/get`, without waiting for it.
 *
 * The size map lives for the tab, so every case uses ids no other case uses.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactElement } from "react";

import { MarkdownPreview } from "@/components/MarkdownPreview";

const MESSAGES = { text: { loading: "Loading...", loadFailed: "Failed {error}" } };

function ui(source: string): ReactElement {
  return (
    <NextIntlClientProvider locale="en" messages={MESSAGES}>
      <MarkdownPreview source={source} />
    </NextIntlClientProvider>
  );
}

let prefixCounter = 0;
/** Twelve characters, unique to the case. */
function ids(count: number): string[] {
  const prefix = `s${String(++prefixCounter).padStart(3, "0")}`;
  return Array.from({ length: count }, (_, i) => `${prefix}${String(i).padStart(8, "0")}`);
}

const loft = (id: string) => `![${id}](loft://${id})`;

interface BatchCall {
  ids: string[];
  resolve: (files: Array<Record<string, unknown>>) => void;
  fail: () => void;
}

let calls: BatchCall[] = [];
let otherFetches: string[] = [];

function idsOf(body: unknown): string[] {
  if (typeof body !== "string") return [];
  const parsed = JSON.parse(body) as unknown;
  if (Array.isArray(parsed)) return parsed as string[];
  for (const value of Object.values(parsed as Record<string, unknown>)) {
    if (Array.isArray(value)) return value as string[];
  }
  return [];
}

beforeEach(() => {
  calls = [];
  otherFetches = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.includes("/api/files/batch/get")) {
        return new Promise<Response>((resolve) => {
          calls.push({
            ids: idsOf(init?.body),
            resolve: (files) =>
              resolve(
                new Response(JSON.stringify(files), {
                  status: 200,
                  headers: { "Content-Type": "application/json" },
                }),
              ),
            fail: () =>
              resolve(
                new Response(JSON.stringify({ detail: "down" }), {
                  status: 500,
                  headers: { "Content-Type": "application/json" },
                }),
              ),
          });
        });
      }
      otherFetches.push(url);
      return Promise.resolve(new Response("{}", { status: 404 }));
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function sized(id: string, width: number, height: number) {
  return { id, image_width: width, image_height: height };
}

function imgFor(container: HTMLElement, id: string): HTMLImageElement {
  const img = container.querySelector<HTMLImageElement>(`img[src*="/api/files/${id}/"]`);
  if (!img) throw new Error(`no <img> for ${id}`);
  return img;
}

function hasFill(img: HTMLImageElement): boolean {
  return (
    img.classList.contains("bg-bg-elevated") ||
    (img.parentElement?.classList.contains("bg-bg-elevated") ?? false)
  );
}

const requested = () => calls.flatMap((c) => c.ids);

describe("SPEC-CORE-215 the loft size lookup", () => {
  it("asks for each id once, in chunks of at most 100 sent together: 101 ids and a repeat make two requests", async () => {
    const all = ids(101);
    const source = [...all.map(loft), loft(all[0])].join("\n\n");

    render(ui(source));

    await waitFor(() => expect(calls).toHaveLength(2));
    // Both are in flight before either is answered.
    for (const call of calls) expect(call.ids.length).toBeLessThanOrEqual(100);
    expect([...requested()].sort()).toEqual([...all].sort());
  });

  it("sends exactly one request for 100 ids", async () => {
    const all = ids(100);
    render(ui(all.map(loft).join("\n\n")));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].ids).toHaveLength(100);
  });

  it("draws the images at once, then sets the stored size and the fill on the same <img> when the answer arrives", async () => {
    const [a, b] = ids(2);
    const { container } = render(ui(`${loft(a)}\n\nbetween\n\n${loft(b)}`));

    const before = imgFor(container, a);
    expect(before.hasAttribute("width")).toBe(false);
    await waitFor(() => expect(calls).toHaveLength(1));

    calls[0].resolve([sized(a, 640, 480), sized(b, 300, 900)]);

    await waitFor(() => expect(imgFor(container, a).getAttribute("width")).toBe("640"));
    expect(imgFor(container, a)).toBe(before);
    expect(imgFor(container, a).getAttribute("height")).toBe("480");
    expect(imgFor(container, b).getAttribute("width")).toBe("300");
    expect(imgFor(container, b).getAttribute("height")).toBe("900");
    expect(hasFill(imgFor(container, a))).toBe(true);
  });

  it("draws a known size in the first render of a rebuilt body, without asking again", async () => {
    const [a] = ids(1);
    const { container, rerender } = render(ui(loft(a)));
    await waitFor(() => expect(calls).toHaveLength(1));
    calls[0].resolve([sized(a, 1200, 800)]);
    await waitFor(() => expect(imgFor(container, a).getAttribute("width")).toBe("1200"));

    rerender(ui(`# A new heading\n\n${loft(a)}`));

    const rebuilt = imgFor(container, a);
    expect(rebuilt.getAttribute("width")).toBe("1200");
    expect(rebuilt.getAttribute("height")).toBe("800");
    expect(hasFill(rebuilt)).toBe(true);
    expect(calls).toHaveLength(1);
  });

  it("draws a size already in the map in the very first render of another preview", async () => {
    const [a] = ids(1);
    const first = render(ui(loft(a)));
    await waitFor(() => expect(calls).toHaveLength(1));
    calls[0].resolve([sized(a, 500, 250)]);
    await waitFor(() => expect(imgFor(first.container, a).getAttribute("width")).toBe("500"));
    first.unmount();

    const { container } = render(ui(loft(a)));

    expect(imgFor(container, a).getAttribute("width")).toBe("500");
    expect(imgFor(container, a).getAttribute("height")).toBe("250");
    expect(calls).toHaveLength(1);
  });

  it("stores an omitted id and a file with no image size as 'no size', and never asks for them again in the tab", async () => {
    const [omitted, noSize, sizedId] = ids(3);
    const first = render(ui([omitted, noSize, sizedId].map(loft).join("\n\n")));
    await waitFor(() => expect(calls).toHaveLength(1));
    calls[0].resolve([
      { id: noSize, image_width: null, image_height: null },
      sized(sizedId, 10, 20),
    ]);
    await waitFor(() => expect(imgFor(first.container, sizedId).getAttribute("width")).toBe("10"));
    expect(imgFor(first.container, omitted).hasAttribute("width")).toBe(false);
    expect(imgFor(first.container, noSize).hasAttribute("width")).toBe(false);
    first.unmount();

    const { container } = render(ui([omitted, noSize].map(loft).join("\n\n")));
    await new Promise((r) => setTimeout(r, 50));

    expect(calls).toHaveLength(1);
    expect(imgFor(container, omitted).hasAttribute("width")).toBe(false);
  });

  it("does not store the ids of a failed request: a later preview asks again, the same mounted preview does not", async () => {
    const [a] = ids(1);
    const { container, rerender, unmount } = render(ui(loft(a)));
    await waitFor(() => expect(calls).toHaveLength(1));
    calls[0].fail();
    await new Promise((r) => setTimeout(r, 50));
    expect(imgFor(container, a).hasAttribute("width")).toBe(false);

    rerender(ui(`rebuilt\n\n${loft(a)}`));
    await new Promise((r) => setTimeout(r, 50));
    expect(calls).toHaveLength(1);
    unmount();

    render(ui(loft(a)));
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1].ids).toEqual([a]);
  });

  it("does not repeat a request already in flight for an id", async () => {
    const [a] = ids(1);
    const one = render(ui(loft(a)));
    const two = render(ui(loft(a)));
    await waitFor(() => expect(calls).toHaveLength(1));
    await new Promise((r) => setTimeout(r, 50));
    expect(calls).toHaveLength(1);

    calls[0].resolve([sized(a, 77, 33)]);

    await waitFor(() => expect(imgFor(two.container, a).getAttribute("width")).toBe("77"));
    expect(imgFor(one.container, a).getAttribute("width")).toBe("77");
  });

  it("asks only for the loft ids, and draws an external image beside them as today", async () => {
    const [a] = ids(1);
    const { container } = render(ui(`${loft(a)}\n\n![ext](https://example.com/x.jpg)`));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].ids).toEqual([a]);
    calls[0].resolve([sized(a, 40, 30)]);
    await waitFor(() => expect(imgFor(container, a).getAttribute("width")).toBe("40"));

    const external = container.querySelector<HTMLImageElement>('img[src="https://example.com/x.jpg"]');
    expect(external).not.toBeNull();
    expect(external!.hasAttribute("width")).toBe(false);
    expect(external!.hasAttribute("height")).toBe(false);
  });
});
