/**
 * SPEC-CORE-212: the PDF viewer's desk shows nothing until the opening page is
 * drawn, opens on the resume page without drawing page 1 first, and empties
 * when another file is opened in the same viewer.
 *
 * `react-pdf` is replaced by a stand-in that keeps its contract: `Document`
 * renders its `loading` prop (by default "Loading PDF…") until the document has
 * loaded, and `Page` renders its `loading` prop (by default "Loading page…")
 * until the page has loaded.
 */

import { act, render, screen } from "@testing-library/react";
import { useEffect, useState, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PdfPreview } from "../PdfPreview";
import { ShortcutsProvider } from "../ShortcutsProvider";
import { useProfile } from "../ProfileProvider";
import { getWatchProgress } from "@/lib/api";
import messages from "@/messages-core/en.json";

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getWatchProgress: vi.fn(),
  saveWatchProgress: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../ProfileProvider", () => ({ useProfile: vi.fn() }));

const pdfDoc = {
  numPages: 8,
  getOutline: async () => null,
  getDestination: async () => null,
  getPageIndex: async () => 0,
  getPage: async () => ({ getViewport: () => ({ width: 595, height: 842 }) }),
  getViewerPreferences: async () => null,
};

const docs = vi.hoisted(() => ({
  mode: "auto" as "auto" | "hold",
  pending: [] as Array<() => void>,
}));

let pageRenders: number[] = [];

type Slot = ReactNode | (() => ReactNode);
const slot = (value: Slot | undefined, fallback: string) =>
  value === undefined ? fallback : typeof value === "function" ? value() : value;

vi.mock("react-pdf", () => ({
  pdfjs: { GlobalWorkerOptions: {} },
  Document: ({
    file,
    children,
    loading,
    onLoadSuccess,
  }: {
    file: unknown;
    children: ReactNode;
    loading?: Slot;
    onLoadSuccess?: (pdf: unknown) => void;
  }) => {
    const [loadedFile, setLoadedFile] = useState<unknown>(null);
    useEffect(() => {
      const load = () => {
        setLoadedFile(file);
        onLoadSuccess?.(pdfDoc);
      };
      if (docs.mode === "auto") load();
      else docs.pending.push(load);
      // The document loads once per file, as react-pdf does.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [file]);
    return <div>{loadedFile === file ? children : slot(loading, "Loading PDF…")}</div>;
  },
  Page: ({
    pageNumber,
    loading,
    onLoadSuccess,
  }: {
    pageNumber: number;
    loading?: Slot;
    onLoadSuccess?: (page: unknown) => void;
  }) => {
    pageRenders.push(pageNumber);
    const [ready, setReady] = useState(false);
    useEffect(() => {
      onLoadSuccess?.({ getViewport: () => ({ width: 595, height: 842 }) });
      setReady(true);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pageNumber]);
    return <div data-pdf-page={pageNumber}>{ready ? `Selectable page ${pageNumber}` : slot(loading, "Loading page…")}</div>;
  },
}));

class QuietResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const LOADING_TEXT = /Loading (PDF|page)|Loading\.\.\./;

async function flush(rounds = 10) {
  for (let i = 0; i < rounds; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
  }
}

function viewer(fileId: string, initialPage?: number) {
  return (
    <ShortcutsProvider>
      <PdfPreview fileId={fileId} title="Paper" initialPage={initialPage} />
    </ShortcutsProvider>
  );
}

const drawnPages = () =>
  screen
    .queryAllByText(/^Selectable page \d+$/)
    .filter((el) => !el.closest("[role=dialog]"))
    .map((el) => el.textContent);

function withProfile(nickname: string | null) {
  vi.mocked(useProfile).mockReturnValue({ nickname, known: true, setNickname: vi.fn(), clearNickname: vi.fn() });
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", QuietResizeObserver);
  docs.mode = "auto";
  docs.pending = [];
  pageRenders = [];
  window.localStorage.clear();
  withProfile(null);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("SPEC-CORE-212 the desk before the opening page", () => {
  it("SPEC-CORE-212 I7 shows no loading text while the document loads", async () => {
    docs.mode = "hold";
    render(viewer("pdfaaaaaaaa1"));
    await flush();

    expect(document.body.textContent).not.toMatch(LOADING_TEXT);
    expect(document.body.textContent).not.toContain(messages.file.pdfLoading);
    expect(drawnPages()).toEqual([]);
  });

  it("SPEC-CORE-212 I7 with a profile, draws no page until the resume read answers, then the resume page alone", async () => {
    withProfile("kaori");
    let answer!: (value: { position: number; duration: number }) => void;
    vi.mocked(getWatchProgress).mockReturnValue(new Promise((res) => (answer = res)));
    render(viewer("pdfaaaaaaaa2"));
    await flush();

    expect(drawnPages()).toEqual([]);
    expect(pageRenders).toEqual([]);
    expect(document.body.textContent).not.toMatch(LOADING_TEXT);

    await act(async () => answer({ position: 5, duration: 8 }));
    await flush();

    expect(drawnPages()).toEqual(["Selectable page 5"]);
    expect(pageRenders).not.toContain(1);
  });

  it("SPEC-CORE-212 I7 a resume read that fails opens page 1", async () => {
    withProfile("kaori");
    let fail!: (e: unknown) => void;
    vi.mocked(getWatchProgress).mockReturnValue(new Promise((_res, rej) => (fail = rej)));
    render(viewer("pdfaaaaaaaa4"));
    await flush();
    expect(drawnPages()).toEqual([]);

    await act(async () => fail(new Error("down")));
    await flush();

    expect(drawnPages()).toEqual(["Selectable page 1"]);
  });
});

describe("SPEC-CORE-212 another file in the same viewer", () => {
  it("SPEC-CORE-212 I7 empties the desk until the new file's opening page is drawn", async () => {
    const view = render(viewer("pdfaaaaaaaa5"));
    await flush();
    expect(drawnPages()).toEqual(["Selectable page 1"]);

    docs.mode = "hold";
    view.rerender(viewer("pdfbbbbbbbb5"));
    await flush();

    expect(drawnPages()).toEqual([]);
    expect(document.body.textContent).not.toMatch(LOADING_TEXT);

    await act(async () => {
      for (const load of docs.pending.splice(0)) load();
    });
    await flush();
    expect(drawnPages()).toEqual(["Selectable page 1"]);
  });
});
