/**
 * SPEC-CORE-214 I7: the upload progress bar's fill is drawn at the track's
 * width and scaled with `scaleX(fraction)`, never narrowed with a percentage
 * width.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render } from "@testing-library/react";
import type { ComponentType } from "react";

vi.mock("@/lib/api", async () => (await import("@/__tests__/helpers/uploadApiMock")).apiMock());
vi.mock("@/hooks/useWebSocket", () => ({ useWebSocket: () => null }));

import { mockedApi } from "@/__tests__/helpers/uploadApiMock";
import { deferred, dropOn, flush, initResult } from "@/__tests__/helpers/uploadQueue";
import { percentWidths, scaleXFills } from "./helpers/motionClasses";

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetModules();
  vi.clearAllMocks();
  localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("SPEC-CORE-214 I7 the upload progress bar", () => {
  it("fills an upload partway through with a scaleX between 0 and 1 and no fill narrower than its track", async () => {
    const api = await mockedApi();
    const [{ UploadProgress }, { UploadZone }] = await Promise.all([
      import("@/components/UploadProgress"),
      import("@/components/UploadZone"),
    ]);
    const Drawer = UploadProgress as unknown as ComponentType;
    api.initUpload.mockResolvedValue(initResult("upload-1", 4));
    const held = deferred<unknown>();
    api.uploadChunk.mockResolvedValueOnce({}).mockReturnValue(held.promise);

    const view = render(
      <>
        <UploadZone drive="main" folderPath="films">
          <div />
        </UploadZone>
        <Drawer />
      </>,
    );
    await dropOn(view.container, [new File(["x".repeat(4096)], "a.bin")]);
    await flush(20);

    const partial = percentWidths(view.container).filter((w) => w !== "100%");
    const fills = scaleXFills(view.container);
    held.resolve({});

    expect(partial).toEqual([]);
    expect(fills.some((f) => f > 0 && f < 1)).toBe(true);
  });
});
