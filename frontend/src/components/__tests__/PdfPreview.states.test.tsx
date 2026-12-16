import { useEffect, useRef, type ReactNode } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PdfPreview } from "../PdfPreview";
import { ShortcutsProvider } from "../ShortcutsProvider";
import messages from "@/messages-core/en.json";

vi.mock("../ProfileProvider", () => ({
  useProfile: () => ({
    nickname: null,
    setNickname: vi.fn(),
    clearNickname: vi.fn(),
  }),
}));

const state = vi.hoisted(() => ({
  loadFailed: false,
}));

const pdfDoc = {
  numPages: 8,
  getOutline: async () => null,
  getDestination: async () => null,
  getPageIndex: async () => 0,
  getPage: async () => ({ getViewport: () => ({ width: 595, height: 842 }) }),
  getViewerPreferences: async () => null,
};

vi.mock("react-pdf", () => ({
  pdfjs: { GlobalWorkerOptions: {} },
  Document: ({
    children,
    error,
    onLoadSuccess,
    onLoadError,
  }: {
    children: ReactNode;
    error?: ReactNode;
    onLoadSuccess?: (pdf: unknown) => void;
    onLoadError?: (error: Error) => void;
  }) => {
    const callbacks = useRef({ onLoadSuccess, onLoadError });
    callbacks.current = { onLoadSuccess, onLoadError };
    useEffect(() => {
      if (state.loadFailed) callbacks.current.onLoadError?.(new Error("bad pdf"));
      else callbacks.current.onLoadSuccess?.(pdfDoc);
    }, []);
    if (state.loadFailed) return <div>{error}</div>;
    return <div>{children}</div>;
  },
  Page: ({
    pageNumber,
    loading,
    canvasBackground,
  }: {
    pageNumber: number;
    loading?: ReactNode;
    canvasBackground?: string;
  }) => {
    return (
      <div
        className="react-pdf__Page"
        data-pdf-page={pageNumber}
        style={{ backgroundColor: canvasBackground || "white" }}
      >
        {loading === undefined ? "Loading page…" : loading}
      </div>
    );
  },
}));

beforeEach(() => {
  state.loadFailed = false;
  window.localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the PDF desk states", () => {
  it("draws no loading text and no white page box while the opening page's raster is pending", async () => {
    const { container } = render(
      <ShortcutsProvider>
        <PdfPreview fileId="pdf123456789" title="Paper" />
      </ShortcutsProvider>,
    );

    const page = await waitFor(() => {
      const node = container.querySelector<HTMLElement>(".react-pdf__Page");
      expect(node).not.toBeNull();
      return node!;
    });

    expect(page.textContent).toBe("");
    expect(document.body.textContent).not.toMatch(/Loading (PDF|page)/);
    expect(page.style.backgroundColor).toBe("transparent");
  });

  it("shows the load-failed text on the desk and reports the failure", async () => {
    state.loadFailed = true;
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

    expect(await screen.findByText(messages.file.pdfLoadFailed)).toBeInTheDocument();
    await act(async () => {});
    const controller = onPdfController.mock.calls.at(-1)?.[0];
    await waitFor(() => expect(controller.getState().loadFailed).toBe(true));
  });
});
