import {
  act,
  within,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { useEffect, useRef, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PdfPreview } from "../PdfPreview";
import {
  MAX_RASTER_PIXELS,
  PDF_ZOOM_MODE_KEY,
  rasterPixelRatio,
} from "@/lib/pdfZoomMode";
import { PdfRasterCache, type Wants } from "@/lib/pdfRasterCache";
import { PdfCanvas } from "../pdf/PdfCanvas";
import { ShortcutsProvider } from "../ShortcutsProvider";
import { useProfile } from "../ProfileProvider";
import { getWatchProgress, saveWatchProgress } from "@/lib/api";
import { SPREAD_MODE_KEY } from "@/lib/spreadPreference";

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getWatchProgress: vi.fn(),
  saveWatchProgress: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../ProfileProvider", () => ({ useProfile: vi.fn() }));

/**
 * Answers a task later, never in the same turn as the page is drawn. Which of
 * the two lands first otherwise depends on the runner's load, so a test that
 * acts on the page before the document is ready passes on a fast machine and
 * fails on a busy one; here it fails every time. Wait with `documentReady()`.
 */
const preferencesAfterATask = () =>
  new Promise<unknown>((resolve) =>
    setTimeout(() => resolve(pdfDoc.viewerPreferences), 0),
  );

const pdfDoc = {
  numPages: 8,
  outline: null as unknown,
  getOutline: async () => pdfDoc.outline,
  getDestination: async (name: string) => pdfDoc.destinations[name] ?? null,
  getPageIndex: async (ref: unknown) => (ref as { index: number }).index,
  getPage: async (n: number) => ({ getViewport: () => ({ ...boxOf(n) }) }),
  viewerPreferences: null as unknown,
  getViewerPreferences: preferencesAfterATask,
  destinations: {} as Record<string, unknown>,
};

let pageRenders: number[] = [];

let pageWidths: number[] = [];

let pageRatios: number[] = [];

let pageRenderers: { renderMode?: string; customRenderer?: unknown }[] = [];

/** The page size the mocked document reports, in PDF points. */
let mockPageBox = { width: 595, height: 842 };
/** Per-page sizes, for a document whose pages differ. */
let boxOf: (n: number) => { width: number; height: number } = () => mockPageBox;

/** What react-pdf calls when a link inside the document names a page. */
let itemClick: ((item: { pageNumber: number }) => void) | undefined;
/** The document's load callback, for a load that lands after a render. */
let lastOnLoad: ((pdf: unknown) => void) | undefined;

vi.mock("react-pdf", () => ({
  pdfjs: { GlobalWorkerOptions: {} },
  Document: ({
    children,
    onLoadSuccess,
    onItemClick,
  }: {
    children: ReactNode;
    onLoadSuccess: (pdf: unknown) => void;
    onItemClick?: (item: { pageNumber: number }) => void;
  }) => {
    // react-pdf keeps the handler it was first given.
    const firstItemClick = useRef(onItemClick);
    itemClick = firstItemClick.current;
    lastOnLoad = onLoadSuccess;
    useEffect(() => {
      onLoadSuccess(pdfDoc);
    }, [onLoadSuccess]);
    return <div>{children}</div>;
  },
  Page: ({
    pageNumber,
    width,
    devicePixelRatio,
    renderMode,
    customRenderer,
    onLoadSuccess,
  }: {
    pageNumber: number;
    width: number;
    devicePixelRatio?: number;
    renderMode?: string;
    customRenderer?: unknown;
    onLoadSuccess?: (page: {
      getViewport: (o: { scale: number }) => { width: number; height: number };
    }) => void;
  }) => {
    pageRenders.push(pageNumber);
    pageWidths.push(width);
    pageRatios.push(devicePixelRatio ?? 1);
    pageRenderers.push({ renderMode, customRenderer });
    useEffect(() => {
      onLoadSuccess?.({
        getViewport: () => ({ ...boxOf(pageNumber) }),
      });
      // Reporting the page's own size does not depend on how wide it was
      // asked to draw, so the effect must not re-run when that changes —
      // it would set the same value back and loop.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pageNumber]);
    return <div data-pdf-page={pageNumber}>Selectable page {pageNumber}</div>;
  },
}));

let resizeCallbacks: ResizeObserverCallback[] = [];
let resizeTargets: Element[] = [];
class DrivableResizeObserver {
  private cb: ResizeObserverCallback;
  constructor(cb: ResizeObserverCallback) {
    this.cb = cb;
    resizeCallbacks.push(cb);
  }
  observe(target: Element) {
    resizeTargets.push(target);
  }
  unobserve() {}
  disconnect() {
    // A torn-down observer leaves the list: the viewer's `ToolbarMenu`
    // observes while it is open, and an append-only list would count that
    // forever.
    const at = resizeCallbacks.indexOf(this.cb);
    if (at !== -1) resizeCallbacks.splice(at, 1);
  }
}
/**
 * `height` is the usable height — the border box less `p-4` — because
 * that is what the viewer derives and what the fit arithmetic is written
 * against. `contentHeight` is the content box, which a horizontal
 * scrollbar shrinks *without* moving the border box; pass it to stage
 * that state and nothing else.
 */
function reportSize(rect: {
  width?: number;
  height?: number;
  contentHeight?: number;
  /** Stage a browser whose entries predate `borderBoxSize`. */
  omitBorderBox?: boolean;
}) {
  const cb = resizeCallbacks[0];
  if (!cb) throw new Error("the viewer registered no ResizeObserver");
  if (resizeCallbacks.length !== 1) {
    throw new Error(`expected one observer, found ${resizeCallbacks.length}`);
  }
  const usableHeight = rect.height ?? 0;
  act(() => {
    cb(
      [
        {
          contentRect: {
            width: rect.width ?? 0,
            height: rect.contentHeight ?? usableHeight,
          },
          borderBoxSize: rect.omitBorderBox
            ? undefined
            : [
                {
                  inlineSize: (rect.width ?? 0) + 32,
                  blockSize: usableHeight + 32,
                },
              ],
        },
      ] as unknown as ResizeObserverEntry[],
      {} as ResizeObserver,
    );
  });
}

/**
 * The page is drawn before the document's preferences have been read, and
 * full screen, its `f` key, the fetched page sizes and prefetching all wait
 * on those.
 */
async function documentReady() {
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Full screen" })).toBeEnabled(),
  );
}

beforeEach(() => {
  resizeCallbacks = [];
  resizeTargets = [];
  vi.stubGlobal("ResizeObserver", DrivableResizeObserver);
  pdfDoc.numPages = 8;
  pdfDoc.outline = null;
  pdfDoc.destinations = {};
  pdfDoc.viewerPreferences = null;
  pdfDoc.getViewerPreferences = preferencesAfterATask;
  pdfDoc.getOutline = async () => pdfDoc.outline;
  pageRenders = [];
  pageWidths = [];
  pageRatios = [];
  pageRenderers = [];
  boxOf = () => mockPageBox;
  mockPageBox = { width: 595, height: 842 };
  window.localStorage.clear();
  vi.mocked(useProfile).mockReturnValue({
    nickname: null,
    known: true, setNickname: vi.fn(),
    clearNickname: vi.fn(),
  });
});

describe("PdfPreview", () => {
  it("marks its outer box as the viewer's frame", () => {
    const { container } = render(<PdfPreview fileId="pdf123456789" title="Paper" />);
    expect(container.firstElementChild).toHaveAttribute("data-viewer-frame");
  });

  it("publishes the current page as the non-OCR fallback", async () => {
    const onDocumentCaptureController = vi.fn();
    render(
      <PdfPreview
        fileId="pdf123456789"
        title="Paper"
        initialPage={3}
        onDocumentCaptureController={onDocumentCaptureController}
      />,
    );

    await screen.findByText("Selectable page 3");
    const controller = onDocumentCaptureController.mock.calls.at(-1)?.[0];
    expect(controller?.getSnapshot()).toEqual({
      kind: "page",
      locator: { page: 3 },
    });

    fireEvent.click(
      screen.getByRole("button", { name: /pdfNextPage|Next page/ }),
    );
    await screen.findByText("Selectable page 4");
    expect(controller?.getSnapshot()).toEqual({
      kind: "page",
      locator: { page: 4 },
    });
  });

  it("publishes selected PDF text with the visible page", async () => {
    const onDocumentCaptureController = vi.fn();
    render(
      <PdfPreview
        fileId="pdf123456789"
        title="Paper"
        onDocumentCaptureController={onDocumentCaptureController}
      />,
    );
    const page = await screen.findByText("Selectable page 1");
    const range = document.createRange();
    range.selectNodeContents(page);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    fireEvent(document, new Event("selectionchange"));

    await waitFor(() => {
      const controller = onDocumentCaptureController.mock.calls.at(-1)?.[0];
      expect(controller?.getSnapshot()).toMatchObject({
        kind: "selection",
        quote: "Selectable page 1",
        locator: { page: 1 },
      });
    });
  });

  it("follows a citation jump when initialPage changes on the same file", async () => {
    const onDocumentCaptureController = vi.fn();
    const { rerender } = render(
      <PdfPreview
        fileId="pdf123456789"
        title="Paper"
        initialPage={2}
        onDocumentCaptureController={onDocumentCaptureController}
      />,
    );
    await screen.findByText("Selectable page 2");

    rerender(
      <PdfPreview
        fileId="pdf123456789"
        title="Paper"
        initialPage={5}
        onDocumentCaptureController={onDocumentCaptureController}
      />,
    );

    await screen.findByText("Selectable page 5");
    const controller = onDocumentCaptureController.mock.calls.at(-1)?.[0];
    expect(controller?.getSnapshot()).toEqual({
      kind: "page",
      locator: { page: 5 },
    });
  });
});

describe("PdfPreview page navigation", () => {
  const pageBox = () =>
    screen.getByLabelText("Page number") as HTMLInputElement;

  function renderViewer(
    props: Partial<React.ComponentProps<typeof PdfPreview>> = {},
  ) {
    return render(
      <ShortcutsProvider>
        <PdfPreview fileId="pdf123456789" title="Paper" {...props} />
      </ShortcutsProvider>,
    );
  }

  it("goes to a page typed into the box and confirmed with Enter", async () => {
    renderViewer();
    await screen.findByText("Selectable page 1");

    fireEvent.change(pageBox(), { target: { value: "5" } });
    fireEvent.keyDown(pageBox(), { key: "Enter" });

    expect(await screen.findByText("Selectable page 5")).toBeInTheDocument();
    expect(pageBox().value).toBe("5");
  });

  it("goes to a page confirmed by leaving the box", async () => {
    renderViewer();
    await screen.findByText("Selectable page 1");

    fireEvent.change(pageBox(), { target: { value: "4" } });
    fireEvent.blur(pageBox());

    expect(await screen.findByText("Selectable page 4")).toBeInTheDocument();
  });

  it("puts the box back rather than moving to an edge", async () => {
    renderViewer();
    await screen.findByText("Selectable page 1");

    for (const bad of ["0", "9", "abc", ""]) {
      fireEvent.change(pageBox(), { target: { value: bad } });
      fireEvent.blur(pageBox());
      expect(screen.getByText("Selectable page 1")).toBeInTheDocument();
      expect(pageBox().value).toBe("1");
    }
  });

  it("does not redraw the page while the number is being typed", async () => {
    renderViewer();
    await screen.findByText("Selectable page 1");
    const before = pageRenders.length;

    fireEvent.change(pageBox(), { target: { value: "2" } });
    fireEvent.change(pageBox(), { target: { value: "22" } });
    fireEvent.change(pageBox(), { target: { value: "225" } });

    expect(pageRenders.length).toBe(before);
  });

  it("turns pages with PageUp and PageDown", async () => {
    renderViewer();
    await screen.findByText("Selectable page 1");

    fireEvent.keyDown(document, { key: "PageDown" });
    expect(await screen.findByText("Selectable page 2")).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "PageUp" });
    expect(await screen.findByText("Selectable page 1")).toBeInTheDocument();
  });

  it("turns pages with the arrows, right to the next and left to the previous", async () => {
    renderViewer();
    await screen.findByText("Selectable page 1");

    fireEvent.keyDown(document, { key: "ArrowLeft" });
    expect(screen.getByText("Selectable page 1")).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "ArrowRight" });
    expect(await screen.findByText("Selectable page 2")).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "ArrowLeft" });
    expect(await screen.findByText("Selectable page 1")).toBeInTheDocument();
  });

  it("leaves the arrows to the caret while the number box has focus", async () => {
    renderViewer();
    await screen.findByText("Selectable page 1");

    pageBox().focus();
    fireEvent.keyDown(pageBox(), { key: "ArrowRight" });

    expect(screen.getByText("Selectable page 1")).toBeInTheDocument();
  });

  it("does not turn the page while the number box has focus", async () => {
    renderViewer();
    await screen.findByText("Selectable page 1");

    pageBox().focus();
    fireEvent.keyDown(pageBox(), { key: "PageDown" });

    expect(screen.getByText("Selectable page 1")).toBeInTheDocument();
  });

  it("sizes the box by the page count's digits", async () => {
    pdfDoc.numPages = 225;
    renderViewer();
    await screen.findByText("Selectable page 1");
    expect(pageBox().style.width).toBe("5ch");
  });

  it("publishes the document's outline, with a page per entry", async () => {
    pdfDoc.numPages = 225;
    pdfDoc.destinations = { intro: [{ index: 2 }] };
    pdfDoc.outline = [
      { title: "Introduction", dest: "intro", items: [] },
      { title: "Nowhere", dest: "missing", items: [] },
    ];
    const onPdfController = vi.fn();
    renderViewer({ onPdfController });

    await screen.findByText("Selectable page 1");
    const controller = onPdfController.mock.calls.at(-1)?.[0];
    await waitFor(() => {
      expect(controller.getState().outline).toEqual([
        { depth: 0, title: "Introduction", page: 3 },
        { depth: 0, title: "Nowhere", page: null },
      ]);
    });
    expect(controller.getState().numPages).toBe(225);
  });

  it("publishes an empty outline, not a missing one, for a PDF without one", async () => {
    const onPdfController = vi.fn();
    renderViewer({ onPdfController });
    await screen.findByText("Selectable page 1");

    const controller = onPdfController.mock.calls.at(-1)?.[0];
    // `null` means "not asked yet" and decides whether the tab can exist;
    // `[]` means the document answered and has none.
    await waitFor(() => expect(controller.getState().outline).toEqual([]));
  });

  it("answers even when the document cannot be asked", async () => {
    pdfDoc.getOutline = async () => {
      throw new Error("broken");
    };
    const onPdfController = vi.fn();
    renderViewer({ onPdfController });
    await screen.findByText("Selectable page 1");

    const controller = onPdfController.mock.calls.at(-1)?.[0];
    await waitFor(() => expect(controller.getState().outline).toEqual([]));
  });

  it("moves the page when the controller is asked to", async () => {
    const onPdfController = vi.fn();
    renderViewer({ onPdfController });
    await screen.findByText("Selectable page 1");

    const controller = onPdfController.mock.calls.at(-1)?.[0];
    act(() => controller.goToPage(6));
    expect(await screen.findByText("Selectable page 6")).toBeInTheDocument();

    act(() => controller.goToPage(99));
    expect(screen.getByText("Selectable page 6")).toBeInTheDocument();
  });
});

describe("PdfPreview, the page box under pressure", () => {
  const pageBox = () =>
    screen.getByLabelText("Page number") as HTMLInputElement;

  function renderViewer(
    props: Partial<React.ComponentProps<typeof PdfPreview>> = {},
  ) {
    return render(
      <ShortcutsProvider>
        <PdfPreview fileId="pdf123456789" title="Paper" {...props} />
      </ShortcutsProvider>,
    );
  }

  it("abandons the draft on Escape rather than committing it", async () => {
    renderViewer();
    await screen.findByText("Selectable page 1");

    pageBox().focus();
    fireEvent.change(pageBox(), { target: { value: "5" } });
    fireEvent.keyDown(pageBox(), { key: "Escape" });

    // `blur()` re-enters React's `onBlur` synchronously, and the handler
    // there closes over the draft from before the state update.
    expect(screen.getByText("Selectable page 1")).toBeInTheDocument();
    expect(pageBox().value).toBe("1");
  });

  it("leaves an IME's confirming Enter to the IME", async () => {
    renderViewer();
    await screen.findByText("Selectable page 1");

    pageBox().focus();
    fireEvent.change(pageBox(), { target: { value: "5" } });
    fireEvent.keyDown(pageBox(), { key: "Enter", isComposing: true });
    expect(screen.getByText("Selectable page 1")).toBeInTheDocument();

    // The keystroke that *ends* the conversion arrives afterwards looking
    // exactly like a bare press.
    fireEvent.compositionEnd(pageBox());
    fireEvent.keyDown(pageBox(), { key: "Enter" });
    expect(screen.getByText("Selectable page 1")).toBeInTheDocument();
    expect(document.activeElement).not.toBe(document.body);
  });

  it("still takes a deliberate Enter after a conversion has ended", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderViewer();
    await screen.findByText("Selectable page 1");

    fireEvent.change(pageBox(), { target: { value: "5" } });
    fireEvent.compositionEnd(pageBox());
    // Past the grace window: someone who chose a candidate with the mouse and
    // then reached for the keyboard takes far longer than this.
    vi.advanceTimersByTime(200);
    fireEvent.keyDown(pageBox(), { key: "Enter" });
    vi.useRealTimers();

    expect(await screen.findByText("Selectable page 5")).toBeInTheDocument();
  });

  it("does not leave a draft standing over a page that moved underneath it", async () => {
    const onPdfController = vi.fn();
    renderViewer({ onPdfController });
    await screen.findByText("Selectable page 1");

    fireEvent.change(pageBox(), { target: { value: "9" } });
    const controller = onPdfController.mock.calls.at(-1)?.[0];
    act(() => controller.goToPage(3));

    expect(await screen.findByText("Selectable page 3")).toBeInTheDocument();
    expect(pageBox().value).toBe("3");
  });

  it("stops describing the previous document when the file changes", async () => {
    pdfDoc.numPages = 225;
    pdfDoc.outline = [{ title: "Part I", dest: "a", items: [] }];
    pdfDoc.destinations = { a: [{ index: 0 }] };
    const onPdfController = vi.fn();
    const { rerender } = render(
      <ShortcutsProvider>
        <PdfPreview
          fileId="pdfaaaaaaaaa"
          title="A"
          onPdfController={onPdfController}
        />
      </ShortcutsProvider>,
    );
    await screen.findByText("Selectable page 1");
    const controller = onPdfController.mock.calls.at(-1)?.[0];
    await waitFor(() => expect(controller.getState().numPages).toBe(225));

    // The mount is reused across files — the `[fileId]` resets exist for
    // that reason.
    rerender(
      <ShortcutsProvider>
        <PdfPreview
          fileId="pdfbbbbbbbbb"
          title="B"
          onPdfController={onPdfController}
        />
      </ShortcutsProvider>,
    );
    expect(controller.getState().numPages).toBe(0);
    expect(controller.getState().outline).toBeNull();
    expect(screen.queryByText(/Selectable page/)).toBeNull();
    controller.goToPage(121);
    act(() => lastOnLoad!(pdfDoc));
    expect(await screen.findByText("Selectable page 1")).toBeInTheDocument();
  });
});

describe("PdfPreview, the page keys' scope", () => {
  function renderViewer() {
    return render(
      <ShortcutsProvider>
        <div>
          <PdfPreview fileId="pdf123456789" title="Paper" />
          <button type="button">Elsewhere on the page</button>
        </div>
      </ShortcutsProvider>,
    );
  }

  it("turns pages while nothing else is focused", async () => {
    renderViewer();
    await screen.findByText("Selectable page 1");
    fireEvent.keyDown(document, { key: "PageDown" });
    expect(await screen.findByText("Selectable page 2")).toBeInTheDocument();
  });

  it("leaves the key alone once focus is somewhere else", async () => {
    // `ShortcutsProvider` calls `preventDefault` on every match, so an
    // unscoped binding stops `PageDown` scrolling anything else.
    renderViewer();
    await screen.findByText("Selectable page 1");

    // In `act`, because focusing schedules the state change that pops the
    // shortcut context, and the provider's listener reads a ref that the
    // effect updates. Outside `act` the keydown can beat the pop.
    act(() => {
      screen.getByRole("button", { name: "Elsewhere on the page" }).focus();
    });
    fireEvent.keyDown(document, { key: "PageDown" });

    expect(screen.getByText("Selectable page 1")).toBeInTheDocument();
  });

  it("leaves the arrows alone once focus is somewhere else", async () => {
    renderViewer();
    await screen.findByText("Selectable page 1");
    act(() => {
      screen.getByRole("button", { name: "Elsewhere on the page" }).focus();
    });
    fireEvent.keyDown(document, { key: "ArrowRight" });

    expect(screen.getByText("Selectable page 1")).toBeInTheDocument();
  });

  it("takes the key back when focus returns to the viewer", async () => {
    renderViewer();
    await screen.findByText("Selectable page 1");
    act(() => {
      screen.getByRole("button", { name: "Elsewhere on the page" }).focus();
    });
    act(() => {
      (screen.getByLabelText("Next page") as HTMLElement).focus();
    });

    fireEvent.keyDown(document, { key: "PageDown" });
    expect(await screen.findByText("Selectable page 2")).toBeInTheDocument();
  });

  it("resolves a destination that names its page outright", async () => {
    // pdf.js hands back a page *reference* for most documents and a 0-based
    // page *index* for some; `getPageIndex` throws on the second.
    pdfDoc.numPages = 30;
    pdfDoc.destinations = { intro: [4] };
    pdfDoc.outline = [{ title: "Introduction", dest: "intro", items: [] }];
    const onPdfController = vi.fn();
    render(
      <ShortcutsProvider>
        <PdfPreview
          fileId="pdf123456789"
          title="Paper"
          onPdfController={onPdfController}
        />
      </ShortcutsProvider>,
    );
    await screen.findByText("Selectable page 1");

    const controller = onPdfController.mock.calls.at(-1)?.[0];
    await waitFor(() =>
      expect(controller.getState().outline).toEqual([
        { depth: 0, title: "Introduction", page: 5 },
      ]),
    );
  });
});

describe("PdfPreview zoom modes", () => {
  function renderViewer() {
    return render(
      <ShortcutsProvider>
        <PdfPreview fileId="pdf123456789" title="Paper" />
      </ShortcutsProvider>,
    );
  }

  const menu = () => screen.getByRole("button", { name: /Zoom mode/ });
  const modeRow = (name: string) =>
    screen.getByRole("menuitemradio", { name: new RegExp(name, "i") });
  const lastWidth = () => pageWidths[pageWidths.length - 1];

  it("opens the mode menu outside the player box on a phone", async () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query === "(max-width: 639.98px)",
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia;
    try {
      const { container } = renderViewer();
      await screen.findByText("Selectable page 1");
      fireEvent.click(menu());
      const panel = screen.getByRole("menu");
      expect(panel.parentElement).toBe(document.body);
      expect(container.contains(panel)).toBe(false);
    } finally {
      window.matchMedia = original;
    }
  });

  it("offers exactly three modes, with fit width on", async () => {
    renderViewer();
    await screen.findByText("Selectable page 1");

    fireEvent.click(menu());
    const rows = screen
      .getAllByRole("menuitemradio")
      .map((row) => row.textContent?.trim());
    expect(rows).toEqual(["Fit width", "Whole page", "Actual size"]);
    expect(modeRow("Fit width")).toHaveAttribute("aria-checked", "true");
  });

  it("names the mode that is on, on the control itself", async () => {
    renderViewer();
    await screen.findByText("Selectable page 1");
    expect(menu()).toHaveTextContent("Fit width");

    fireEvent.click(menu());
    fireEvent.click(modeRow("Actual size"));
    expect(menu()).toHaveTextContent("Actual size");
  });

  it("draws actual size at 96 pixels to the inch", async () => {
    renderViewer();
    await screen.findByText("Selectable page 1");

    fireEvent.click(menu());
    fireEvent.click(modeRow("Actual size"));
    // A4: 595pt x 96/72.
    expect(lastWidth()).toBeCloseTo(595 * (96 / 72), 5);
  });

  it("puts the zoom back to 100% when the mode changes", async () => {
    renderViewer();
    await screen.findByText("Selectable page 1");

    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(screen.getByText("125%")).toBeInTheDocument();

    fireEvent.click(menu());
    fireEvent.click(modeRow("Whole page"));
    expect(screen.getByText("100%")).toBeInTheDocument();
  });

  it("leaves the mode alone when the zoom changes", async () => {
    renderViewer();
    await screen.findByText("Selectable page 1");

    fireEvent.click(menu());
    fireEvent.click(modeRow("Actual size"));
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));

    expect(menu()).toHaveTextContent("Actual size");
    expect(screen.getByText("125%")).toBeInTheDocument();
    expect(lastWidth()).toBeCloseTo(595 * (96 / 72) * 1.25, 5);
  });

  it("remembers the mode across a remount", async () => {
    const first = renderViewer();
    await screen.findByText("Selectable page 1");
    fireEvent.click(menu());
    fireEvent.click(modeRow("Whole page"));
    first.unmount();

    renderViewer();
    await screen.findByText("Selectable page 1");
    expect(menu()).toHaveTextContent("Whole page");
  });

  it("centres the page only while it fits", async () => {
    // A flex container centres an overflowing child by pushing half the
    // overflow past its *start* edge, where there is nothing to scroll
    // to. `safe center` falls back to `start` exactly when the child does
    // not fit.
    renderViewer();
    await screen.findByText("Selectable page 1");
    const box = document.querySelector(".overflow-auto")!;
    expect(box.className).toContain("[justify-content:safe_center]");
    // And not alongside plain `justify-center`, which would win or lose
    // on stylesheet order rather than on intent.
    expect(box.className).not.toMatch(/(^|\s)justify-center(\s|$)/);
  });

  it("hands <Page> the width the fit function computed", async () => {
    renderViewer();
    await screen.findByText("Selectable page 1");
    expect(pageWidths.length).toBeGreaterThan(0);
    expect(lastWidth()).toBe(800);

    // `contentRect` is the content box already — no hand subtraction.
    reportSize({ width: 2032, height: 574 });
    expect(lastWidth()).toBe(900);

    reportSize({ width: 532, height: 574 });
    expect(lastWidth()).toBe(532);
  });

  it("budgets the raster rather than the layout on a very large page", async () => {
    // A0 at 200% on a DPR-2 screen is a canvas allocation Safari refuses,
    // after which the page paints blank with nothing thrown.
    Object.defineProperty(window, "devicePixelRatio", {
      value: 2,
      configurable: true,
    });
    mockPageBox = { width: 2384, height: 3370 };
    renderViewer();
    await screen.findByText("Selectable page 1");

    fireEvent.click(menu());
    fireEvent.click(modeRow("Actual size"));
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));

    const w = lastWidth();
    const ratio = pageRatios[pageRatios.length - 1];
    // Still 2384pt x 96/72 x 1.5 — the layout kept its promise.
    expect(w).toBeCloseTo(2384 * (96 / 72) * 1.5, 3);
    expect(ratio).toBeLessThan(2);
    const h = w * (3370 / 2384);
    expect(w * ratio * (h * ratio)).toBeLessThanOrEqual(MAX_RASTER_PIXELS + 1);
  });

  it("renders an ordinary page at the display's own ratio", () => {
    expect(
      rasterPixelRatio({ cssWidth: 794, cssHeight: 1123, devicePixelRatio: 2 }),
    ).toBe(2);
  });

  it("sizes a whole page from the box it is in, padding already excluded", async () => {
    // `contentRect` is the content box and this observer watches the
    // padded box itself, so `p-4` is not subtracted again.
    renderViewer();
    await screen.findByText("Selectable page 1");

    fireEvent.click(menu());
    fireEvent.click(modeRow("Whole page"));
    reportSize({ width: 900, height: 574 });

    // A4: the width at which 574px of height is exactly filled.
    expect(lastWidth()).toBeCloseTo(574 * (595 / 842), 3);
  });

  it("measures the scroll box itself, not the root that contains it", async () => {
    // The root has no padding of its own and does not narrow when the
    // box's scrollbar appears.
    renderViewer();
    await screen.findByText("Selectable page 1");

    expect(resizeTargets).toHaveLength(1);
    expect(resizeTargets[0]).toBe(document.querySelector(".overflow-auto"));
  });

  it("reserves the scrollbar's gutter on both edges of the scroll box", async () => {
    // Without a reservation a classic vertical scrollbar takes its width
    // out of `contentRect.width` as it appears, and `fit-width` oscillates.
    // `both-edges` rather than plain `stable`: "whole page" draws no
    // vertical scrollbar, so a one-sided reservation would centre it off true.
    renderViewer();
    await screen.findByText("Selectable page 1");

    const box = document.querySelector(".overflow-auto")!;
    expect(box.className).toMatch(/\[scrollbar-gutter:stable_both-edges\]/);
  });

  it("keeps the box's padding class in step with the fallback that names it", async () => {
    // The padding is read off the element, except where nothing computes
    // styles, where a `32` stands in for `p-4`.
    renderViewer();
    await screen.findByText("Selectable page 1");

    const box = document.querySelector(".overflow-auto")!;
    expect(box.className).toMatch(/(^|\s)p-4(\s|$)/);
  });

  it("takes the padding from the element, not from a constant", async () => {
    // `p-4` is `1rem`, so a reader whose browser default font size is
    // 20px has 40px of padding, not 32.
    renderViewer();
    await screen.findByText("Selectable page 1");

    const box = document.querySelector(".overflow-auto") as HTMLElement;
    box.style.paddingTop = "20px";
    box.style.paddingBottom = "20px";

    fireEvent.click(menu());
    fireEvent.click(modeRow("Whole page"));
    // The fake's border box is `height + 32`; the usable height is that
    // less the 40px actually on the element.
    reportSize({ width: 900, height: 574 });

    expect(lastWidth()).toBeCloseTo((606 - 40) * (595 / 842), 3);
  });

  it("falls back to the content box where entries carry no border box", async () => {
    // `borderBoxSize` postdates `ResizeObserver`, so the `typeof
    // ResizeObserver` guard does not cover it.
    renderViewer();
    await screen.findByText("Selectable page 1");

    fireEvent.click(menu());
    fireEvent.click(modeRow("Whole page"));
    reportSize({ width: 900, contentHeight: 574, omitBorderBox: true });

    expect(lastWidth()).toBeCloseTo(574 * (595 / 842), 3);
  });

  it("keeps a whole page the same size when a horizontal scrollbar appears", async () => {
    // The height comes from the border box for this reason. A horizontal
    // scrollbar takes its thickness out of the *content* box only, and
    // `fit-page` turns height into width: were the height read from
    // there, a narrower page would retire the scrollbar, the height would
    // grow back, and the page would flicker between two widths forever.
    renderViewer();
    await screen.findByText("Selectable page 1");

    fireEvent.click(menu());
    fireEvent.click(modeRow("Whole page"));
    reportSize({ width: 900, height: 574 });
    const settled = lastWidth();

    // Same element, same 80vh: only the content box shrank.
    reportSize({ width: 900, height: 574, contentHeight: 559 });
    expect(lastWidth()).toBe(settled);
  });
});

describe("PdfPreview full screen", () => {
  const pageBox = () =>
    screen.getAllByLabelText("Page number")[0] as HTMLInputElement;

  function renderViewer() {
    return render(
      <ShortcutsProvider>
        <PdfPreview fileId="pdf123456789" title="Paper" initialPage={3} />
      </ShortcutsProvider>,
    );
  }

  it("opens on the page in view and hands back the page it closed on", async () => {
    renderViewer();
    await screen.findByText("Selectable page 3");
    await documentReady();

    fireEvent.click(screen.getByRole("button", { name: "Full screen" }));
    const dialog = await screen.findByRole("dialog");
    // The full-screen frame is the observer registered last.
    act(() => {
      resizeCallbacks[resizeCallbacks.length - 1](
        [{ contentRect: { width: 1000, height: 800 } }] as unknown as ResizeObserverEntry[],
        {} as ResizeObserver,
      );
    });
    await act(async () => {});
    expect(within(dialog).getByText("Selectable page 3")).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "ArrowRight" });
    expect(within(dialog).getByText("Selectable page 4")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(pageBox().value).toBe("4");
    expect(await screen.findByText("Selectable page 4")).toBeInTheDocument();
  });

  it("opens with f", async () => {
    renderViewer();
    await screen.findByText("Selectable page 3");
    await documentReady();
    await act(async () => {});
    fireEvent.keyDown(document, { key: "f" });
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("closes when the file changes, and stays closed on the next one", async () => {
    const { rerender } = renderViewer();
    await screen.findByText("Selectable page 3");
    await documentReady();
    fireEvent.click(screen.getByRole("button", { name: "Full screen" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    rerender(
      <ShortcutsProvider>
        <PdfPreview fileId="other1234567" title="Other" initialPage={1} />
      </ShortcutsProvider>,
    );
    // Until the next file's document arrives there is nothing to open: the
    // previous one is being torn down.
    expect(screen.getByRole("button", { name: "Full screen" })).toBeDisabled();
    fireEvent.keyDown(document, { key: "f" });
    expect(screen.queryByRole("dialog")).toBeNull();
    act(() => lastOnLoad!(pdfDoc));
    await screen.findByText("Selectable page 1");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("follows a link inside the document to its page, inline and in full screen", async () => {
    renderViewer();
    await screen.findByText("Selectable page 3");
    act(() => itemClick!({ pageNumber: 5 }));
    expect(pageBox().value).toBe("5");
    await documentReady();

    fireEvent.click(screen.getByRole("button", { name: "Full screen" }));
    const dialog = await screen.findByRole("dialog");
    act(() => {
      resizeCallbacks[resizeCallbacks.length - 1](
        [{ contentRect: { width: 1000, height: 800 } }] as unknown as ResizeObserverEntry[],
        {} as ResizeObserver,
      );
    });
    act(() => itemClick!({ pageNumber: 7 }));
    await act(async () => {});
    expect(within(dialog).getByText("Selectable page 7")).toBeInTheDocument();
  });

  it("follows a link inline again after the full-screen viewer has closed", async () => {
    renderViewer();
    await screen.findByText("Selectable page 3");
    await documentReady();
    fireEvent.click(screen.getByRole("button", { name: "Full screen" }));
    await screen.findByRole("dialog");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    act(() => itemClick!({ pageNumber: 6 }));
    expect(pageBox().value).toBe("6");
  });

  it("opens a document that reads right to left the way it reads", async () => {
    pdfDoc.viewerPreferences = { Direction: "R2L" };
    window.localStorage.setItem("image-viewer:spread-mode", "true");
    renderViewer();
    await screen.findByText("Selectable page 3");
    await documentReady();
    fireEvent.click(screen.getByRole("button", { name: "Full screen" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("button", { name: "Reading direction" })).toHaveTextContent("RTL");
  });

  it("does not offer the previous file's document once its preferences arrive late", async () => {
    let answer!: (prefs: unknown) => void;
    pdfDoc.getViewerPreferences = () =>
      new Promise((resolve) => {
        answer = resolve;
      });
    const { rerender } = renderViewer();
    await screen.findByText("Selectable page 3");
    rerender(
      <ShortcutsProvider>
        <PdfPreview fileId="other1234567" title="Other" initialPage={1} />
      </ShortcutsProvider>,
    );
    await act(async () => answer(null));
    expect(screen.getByRole("button", { name: "Full screen" })).toBeDisabled();
  });

  it("waits for the document's preferences before it can open", async () => {
    let answer!: (prefs: unknown) => void;
    pdfDoc.getViewerPreferences = () =>
      new Promise((resolve) => {
        answer = resolve;
      });
    renderViewer();
    await screen.findByText("Selectable page 3");
    expect(screen.getByRole("button", { name: "Full screen" })).toBeDisabled();
    fireEvent.keyDown(document, { key: "f" });
    expect(screen.queryByRole("dialog")).toBeNull();
    await act(async () => answer({ Direction: "R2L" }));
    expect(screen.getByRole("button", { name: "Full screen" })).toBeEnabled();
  });

  it("still opens a document whose preferences cannot be read", async () => {
    for (const failing of [
      () => Promise.reject(new Error("broken")),
      () => {
        throw new Error("broken");
      },
    ]) {
      pdfDoc.getViewerPreferences = failing as () => Promise<unknown>;
      const { unmount } = renderViewer();
      await screen.findByText("Selectable page 3");
      await documentReady();
      unmount();
    }
  });
});

describe("PdfPreview raster cache", () => {
  function renderViewer(
    props: Partial<React.ComponentProps<typeof PdfPreview>> = {},
  ) {
    return render(
      <ShortcutsProvider>
        <PdfPreview fileId="pdf123456789" title="Paper" {...props} />
      </ShortcutsProvider>,
    );
  }
  function inlineWants(spy: ReturnType<typeof vi.spyOn>): Wants {
    const calls = spy.mock.calls.filter(([owner]) => owner === "inline");
    return calls[calls.length - 1][1] as Wants;
  }

  beforeEach(() => {
    vi.stubGlobal("devicePixelRatio", 2);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("draws the page through the cache's renderer", async () => {
    renderViewer();
    await screen.findByText("Selectable page 1");
    expect(pageRenderers[pageRenderers.length - 1]).toEqual({
      renderMode: "custom",
      customRenderer: PdfCanvas,
    });
  });

  /**
   * The first draw of `page` after a turn: a later redraw at the right size
   * still means the prefetched raster was not used.
   */
  function firstDrawnScale(page: number, since: number) {
    const at = pageRenders.indexOf(page, since);
    return (pageWidths[at] / boxOf(page).width) * pageRatios[at];
  }

  async function turnAndCompare(
    want: ReturnType<typeof vi.spyOn>,
    from: number,
  ) {
    const wants = inlineWants(want);
    expect(wants.visiblePages).toEqual([from]);
    expect(wants.prefetch!.map((r) => r.pageNumber)).toEqual([from + 1, from - 1]);
    const since = pageRenders.length;
    fireEvent.keyDown(document, { key: "PageDown" });
    await screen.findByText(`Selectable page ${from + 1}`);
    expect(wants.prefetch![0].renderScale).toBeCloseTo(
      firstDrawnScale(from + 1, since),
      4,
    );
  }

  it("prefetches the next then the previous page at the size a turn draws them", async () => {
    const want = vi.spyOn(PdfRasterCache.prototype, "want");
    renderViewer({ initialPage: 3 });
    await screen.findByText("Selectable page 3");
    await documentReady();
    reportSize({ width: 800, height: 600 });
    await act(async () => {});
    await turnAndCompare(want, 3);
  });

  it("prefetches at the zoom the reader has set, which a turn keeps", async () => {
    const want = vi.spyOn(PdfRasterCache.prototype, "want");
    renderViewer({ initialPage: 3 });
    await screen.findByText("Selectable page 3");
    await documentReady();
    reportSize({ width: 800, height: 600 });
    await act(async () => {});
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    await act(async () => {});
    await turnAndCompare(want, 3);
  });

  it("prefetches a page of another size at that page's own size", async () => {
    localStorage.setItem(PDF_ZOOM_MODE_KEY, "fit-page");
    boxOf = (n) => (n === 4 ? { width: 842, height: 595 } : mockPageBox);
    const want = vi.spyOn(PdfRasterCache.prototype, "want");
    renderViewer({ initialPage: 3 });
    await screen.findByText("Selectable page 3");
    await documentReady();
    reportSize({ width: 800, height: 600 });
    await act(async () => {});
    try {
      await turnAndCompare(want, 3);
    } finally {
      localStorage.removeItem(PDF_ZOOM_MODE_KEY);
    }
  });

  it("prefetches a page too large for the pixel budget at the budgeted size", async () => {
    localStorage.setItem(PDF_ZOOM_MODE_KEY, "actual");
    boxOf = () => ({ width: 2384, height: 3370 });
    const want = vi.spyOn(PdfRasterCache.prototype, "want");
    renderViewer({ initialPage: 3 });
    await screen.findByText("Selectable page 3");
    await documentReady();
    reportSize({ width: 800, height: 600 });
    await act(async () => {});
    try {
      expect(pageRatios[pageRatios.length - 1]).toBeLessThan(2);
      await turnAndCompare(want, 3);
    } finally {
      localStorage.removeItem(PDF_ZOOM_MODE_KEY);
    }
  });

  it("keeps only the page it shows while full screen is open", async () => {
    const want = vi.spyOn(PdfRasterCache.prototype, "want");
    renderViewer({ initialPage: 3 });
    await screen.findByText("Selectable page 3");
    await documentReady();

    fireEvent.click(screen.getByRole("button", { name: "Full screen" }));
    await screen.findByRole("dialog");
    await act(async () => {});

    expect(inlineWants(want)).toEqual({ visiblePages: [3], prefetch: [] });
  });

  it("drops the document's rasters when the viewer goes", async () => {
    const clear = vi.spyOn(PdfRasterCache.prototype, "clear");
    const { unmount } = renderViewer();
    await screen.findByText("Selectable page 1");
    await documentReady();
    unmount();
    expect(clear).toHaveBeenCalled();
  });
});

describe("PdfPreview resume", () => {
  const FILE = "pdf123456789";
  const onPdfController = vi.fn();
  const pageBox = () =>
    screen.getAllByLabelText("Page number")[0] as HTMLInputElement;

  function seed(progress?: number) {
    window.localStorage.setItem(
      "recently-played",
      JSON.stringify([{ fileId: FILE, timestamp: 1, progress, duration: 8 }]),
    );
  }
  const storedPage = () =>
    JSON.parse(window.localStorage.getItem("recently-played")!)[0].progress;

  function renderPreview(initialPage?: number) {
    return render(
      <ShortcutsProvider>
        <PdfPreview fileId={FILE} title="Paper" initialPage={initialPage} />
      </ShortcutsProvider>,
    );
  }

  it("opens on the page read last", async () => {
    seed(5);
    renderPreview();
    expect(await screen.findByText("Selectable page 5")).toBeInTheDocument();
    expect(pageBox().value).toBe("5");
  });

  it("opens a finished document at page 1", async () => {
    seed(8);
    const { unmount } = renderPreview();
    await screen.findByText("Selectable page 1");
    await act(async () => {});
    expect(pageBox().value).toBe("1");
    unmount();
    expect(storedPage()).toBe(8);
  });

  it("opens on a requested page over the page read last", async () => {
    seed(5);
    const { unmount } = renderPreview(3);
    await screen.findByText("Selectable page 3");
    await act(async () => {});
    expect(pageBox().value).toBe("3");
    unmount();
    expect(storedPage()).toBe(5);
  });

  it("records nothing for a requested page past the end", async () => {
    seed(5);
    const { unmount } = renderPreview(20);
    await act(async () => {});
    // In a browser the document arrives after mount, and is clamped then.
    act(() => lastOnLoad!(pdfDoc));
    await screen.findByText("Selectable page 8");
    await act(async () => {});
    unmount();
    expect(storedPage()).toBe(5);
  });

  it("records the page turned to", async () => {
    seed();
    const { unmount } = renderPreview();
    await screen.findByText("Selectable page 1");
    await act(async () => {});
    fireEvent.keyDown(document, { key: "PageDown" });
    fireEvent.keyDown(document, { key: "PageDown" });
    await screen.findByText("Selectable page 3");
    unmount();
    expect(storedPage()).toBe(3);
  });

  it.each([
    [
      "typed into the page box",
      () => {
        const box = pageBox();
        fireEvent.change(box, { target: { value: "4" } });
        fireEvent.keyDown(box, { key: "Enter" });
      },
    ],
    ["followed from a link", () => act(() => itemClick!({ pageNumber: 4 }))],
    [
      "turned to with the arrow",
      () => {
        for (let i = 0; i < 3; i++) fireEvent.keyDown(document, { key: "ArrowRight" });
      },
    ],
    [
      "asked for by the controller",
      () => {
        const controller = onPdfController.mock.calls.at(-1)?.[0];
        act(() => controller.goToPage(4));
      },
    ],
  ])("records a page %s", async (_label, move) => {
    seed();
    const { unmount } = render(
      <ShortcutsProvider>
        <PdfPreview fileId={FILE} title="Paper" onPdfController={onPdfController} />
      </ShortcutsProvider>,
    );
    await screen.findByText("Selectable page 1");
    await act(async () => {});
    move();
    await screen.findByText("Selectable page 4");
    unmount();
    expect(storedPage()).toBe(4);
  });

  it("records a page turned in full screen without closing it", async () => {
    seed();
    const { unmount } = renderPreview();
    await screen.findByText("Selectable page 1");
    await documentReady();
    fireEvent.click(screen.getByRole("button", { name: "Full screen" }));
    const dialog = await screen.findByRole("dialog");
    act(() => {
      resizeCallbacks[resizeCallbacks.length - 1](
        [{ contentRect: { width: 1000, height: 800 } }] as unknown as ResizeObserverEntry[],
        {} as ResizeObserver,
      );
    });
    await act(async () => {});
    fireEvent.keyDown(document, { key: "ArrowRight" });
    fireEvent.keyDown(document, { key: "ArrowRight" });
    expect(within(dialog).getByText("Selectable page 3")).toBeInTheDocument();
    unmount();
    expect(storedPage()).toBe(3);
  });

  function openFullscreen() {
    fireEvent.click(screen.getByRole("button", { name: "Full screen" }));
    const dialog = screen.getByRole("dialog");
    act(() => {
      resizeCallbacks[resizeCallbacks.length - 1](
        [{ contentRect: { width: 1000, height: 800 } }] as unknown as ResizeObserverEntry[],
        {} as ResizeObserver,
      );
    });
    return dialog;
  }

  const inlinePages = () =>
    screen
      .getAllByText(/^Selectable page \d+$/)
      .filter((el) => !el.closest("[role=dialog]"))
      .map((el) => el.textContent);

  it("leaves the inline page where it was while full screen turns", async () => {
    seed();
    renderPreview();
    await screen.findByText("Selectable page 1");
    await documentReady();
    const dialog = openFullscreen();
    await act(async () => {});
    fireEvent.keyDown(document, { key: "ArrowRight" });
    fireEvent.keyDown(document, { key: "ArrowRight" });
    expect(within(dialog).getByText("Selectable page 3")).toBeInTheDocument();
    await act(async () => {});
    expect(inlinePages()).toEqual(["Selectable page 1"]);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(await screen.findByText("Selectable page 3")).toBeInTheDocument();
  });

  it("takes the page read last into full screen once it arrives", async () => {
    vi.mocked(useProfile).mockReturnValue({
      nickname: "kaori",
      known: true, setNickname: vi.fn(),
      clearNickname: vi.fn(),
    });
    vi.mocked(getWatchProgress).mockClear();
    let resolve!: (value: { position: number; duration: number }) => void;
    vi.mocked(getWatchProgress).mockReturnValue(
      new Promise((res) => {
        resolve = res;
      }),
    );
    renderPreview();
    await act(async () => {});
    expect(getWatchProgress).toHaveBeenCalledWith(FILE);
    expect(screen.queryByText(/Selectable page/)).toBeNull();
    expect(
      screen.getByRole("button", { name: "Full screen" }),
    ).toBeDisabled();

    await act(async () => resolve({ position: 5, duration: 8 }));
    expect(await screen.findByText("Selectable page 5")).toBeInTheDocument();
    await documentReady();
    const dialog = openFullscreen();
    expect(within(dialog).getByText("Selectable page 5")).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(await screen.findByText("Selectable page 5")).toBeInTheDocument();
    expect(pageBox().value).toBe("5");
  });

  function withSlowRead() {
    vi.mocked(useProfile).mockReturnValue({
      nickname: "kaori",
      known: true, setNickname: vi.fn(),
      clearNickname: vi.fn(),
    });
    vi.mocked(saveWatchProgress).mockReset().mockResolvedValue(undefined);
    let resolve!: (value: { position: number; duration: number }) => void;
    vi.mocked(getWatchProgress).mockReturnValue(
      new Promise((res) => {
        resolve = res;
      }),
    );
    const land = (position: number) =>
      act(async () => resolve({ position, duration: 8 }));
    return Object.assign(land, {
      now: (position: number) => resolve({ position, duration: 8 }),
    });
  }

  it("records nothing when ?page= changes on the open file", async () => {
    seed(5);
    const { rerender, unmount } = renderPreview(2);
    await screen.findByText("Selectable page 2");
    rerender(
      <ShortcutsProvider>
        <PdfPreview fileId={FILE} title="Paper" initialPage={6} />
      </ShortcutsProvider>,
    );
    await screen.findByText("Selectable page 6");
    unmount();
    expect(storedPage()).toBe(5);
  });

  it("records nothing when a restore in full screen lands on a pair", async () => {
    localStorage.setItem(SPREAD_MODE_KEY, "true");
    const resolveRead = withSlowRead();
    const { unmount } = renderPreview();
    expect(screen.queryByText(/Selectable page/)).toBeNull();

    await resolveRead(5);
    await screen.findByText("Selectable page 5");
    await documentReady();
    const dialog = openFullscreen();
    await act(async () => {});
    expect(within(dialog).getByText("Selectable page 4")).toBeInTheDocument();
    expect(within(dialog).getByText("Selectable page 5")).toBeInTheDocument();
    unmount();
    expect(saveWatchProgress).not.toHaveBeenCalled();
  });

  it("keeps a page turned before full screen opened over the restored page", async () => {
    const resolveRead = withSlowRead();
    const { unmount } = renderPreview();
    expect(screen.queryByText(/Selectable page/)).toBeNull();

    await resolveRead(5);
    await screen.findByText("Selectable page 5");
    await documentReady();
    fireEvent.keyDown(document, { key: "PageDown" });
    await screen.findByText("Selectable page 6");
    const dialog = openFullscreen();
    await act(async () => {});
    expect(within(dialog).getByText("Selectable page 6")).toBeInTheDocument();
    unmount();
    expect(saveWatchProgress).toHaveBeenCalledWith(FILE, 6, 8);
    expect(saveWatchProgress).toHaveBeenCalledTimes(1);
  });

  it("records the last page", async () => {
    seed();
    const { unmount } = renderPreview(7);
    await screen.findByText("Selectable page 7");
    await act(async () => {});
    fireEvent.keyDown(document, { key: "PageDown" });
    await screen.findByText("Selectable page 8");
    unmount();
    expect(storedPage()).toBe(8);
  });

  it("records nothing for a key that moves past the last page", async () => {
    seed(5);
    const { unmount } = renderPreview(8);
    await act(async () => {});
    act(() => lastOnLoad!(pdfDoc));
    await screen.findByText("Selectable page 8");
    await act(async () => {});
    fireEvent.keyDown(document, { key: "PageDown" });
    await act(async () => {});
    unmount();
    expect(storedPage()).toBe(5);
  });

  it("records nothing for the page already shown typed into the box", async () => {
    seed(5);
    const { unmount } = renderPreview(3);
    await screen.findByText("Selectable page 3");
    await act(async () => {});
    const box = pageBox();
    fireEvent.change(box, { target: { value: "3" } });
    fireEvent.keyDown(box, { key: "Enter" });
    await act(async () => {});
    unmount();
    expect(storedPage()).toBe(5);
  });

  it("still restores after a key that moves before the first page", async () => {
    const resolveRead = withSlowRead();
    renderPreview();
    await act(async () => {});
    expect(screen.queryByText(/Selectable page/)).toBeNull();
    fireEvent.keyDown(document, { key: "PageUp" });
    await resolveRead(5);
    expect(await screen.findByText("Selectable page 5")).toBeInTheDocument();
  });

  it("turns from the restored page on a key pressed as soon as it is drawn", async () => {
    const resolveRead = withSlowRead();
    const { unmount } = renderPreview();
    expect(screen.queryByText(/Selectable page/)).toBeNull();
    // Pressed between the restore's commit and its passive effects, where
    // the shortcut handlers are swapped in.
    const observer = new MutationObserver(() => {
      if (!screen.queryByText("Selectable page 5")) return;
      observer.disconnect();
      fireEvent.keyDown(document, { key: "PageDown" });
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    await resolveRead(5);
    await waitFor(() =>
      expect(screen.getByText("Selectable page 6")).toBeInTheDocument(),
    );
    observer.disconnect();
    await waitFor(() => expect(pageBox().value).not.toBe("5"));
    expect(pageBox().value).toBe("6");
    unmount();
    expect(saveWatchProgress).toHaveBeenLastCalledWith(FILE, 6, 8);
  });

  it("records a link followed in full screen", async () => {
    seed();
    const { unmount } = renderPreview();
    await screen.findByText("Selectable page 1");
    await documentReady();
    const dialog = openFullscreen();
    await act(async () => {});
    act(() => itemClick!({ pageNumber: 6 }));
    await act(async () => {});
    expect(within(dialog).getByText("Selectable page 6")).toBeInTheDocument();
    expect(inlinePages()).toEqual(["Selectable page 1"]);
    unmount();
    expect(storedPage()).toBe(6);
  });

  it("still restores after a link to the page already shown, then opens full screen on it", async () => {
    const resolveRead = withSlowRead();
    renderPreview();
    expect(screen.queryByText(/Selectable page/)).toBeNull();
    await resolveRead(5);
    await screen.findByText("Selectable page 5");
    await documentReady();
    act(() => itemClick!({ pageNumber: 5 }));
    const dialog = openFullscreen();
    expect(within(dialog).getByText("Selectable page 5")).toBeInTheDocument();
  });

  it("restores inline once full screen has been opened and closed", async () => {
    const resolveRead = withSlowRead();
    renderPreview();
    expect(screen.queryByText(/Selectable page/)).toBeNull();
    await resolveRead(5);
    await screen.findByText("Selectable page 5");
    await documentReady();
    openFullscreen();
    await act(async () => {});
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();

    expect(await screen.findByText("Selectable page 5")).toBeInTheDocument();
    expect(pageBox().value).toBe("5");
  });
});
