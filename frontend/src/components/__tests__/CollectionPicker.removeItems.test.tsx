/**
 * SPEC-CORE-220 acceptance for `CollectionPicker`: batches of 100, the
 * chooser's error line and retrying after a create. Requests are answered by
 * a small in-test server.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import { CollectionPicker } from "../CollectionPicker";
import { createServer, deferred, json } from "./helpers/collectionRemoveServer";

const LIST = /^\/api\/drives\/main\/collections$/;
const ADD = /^\/api\/drives\/main\/collections\/([^/]+)\/items$/;
const PICKER_ERROR = "Could not add to the collection";

let server: ReturnType<typeof createServer>;

function idsOf(n: number) {
  return Array.from({ length: n }, (_, i) => `f${String(i).padStart(4, "0")}`);
}

function seed() {
  server = createServer({
    collections: [{ id: "c1", name: "Trip", files: [] }],
  });
  vi.stubGlobal("fetch", server.fetch);
}

function openPicker(fileIds: string[], onClose = vi.fn()) {
  render(
    <CollectionPicker
      open
      drive="main"
      fileIds={fileIds}
      onClose={onClose}
    />,
  );
  return onClose;
}

async function chooseTrip() {
  await screen.findByRole("button", { name: /Trip/ });
  fireEvent.click(screen.getByRole("button", { name: /Trip/ }));
}

async function gateFirst(): Promise<() => void> {
  let release: () => void = () => {};
  let gated = false;
  server.on("POST", ADD, async () => {
    if (gated) return undefined;
    gated = true;
    const gate = deferred<void>();
    release = () => gate.resolve();
    await gate.promise;
    return undefined;
  });
  return () => release();
}

beforeEach(() => {
  server = undefined as unknown as ReturnType<typeof createServer>;
  seed();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("SPEC-CORE-220 CollectionPicker batches of 100", () => {
  it.each([
    [100, [100]],
    [101, [100, 1]],
    [250, [100, 100, 50]],
  ])("SPEC-CORE-220 %i files are sent as requests of %j ids in order and close the picker", async (count, sizes) => {
    const fileIds = idsOf(count);
    const onClose = openPicker(fileIds);
    await chooseTrip();

    await waitFor(() => expect(server.callsTo("POST", ADD)).toHaveLength(sizes.length));
    const chunks = server
      .callsTo("POST", ADD)
      .map((call) => (call.body as { file_ids: string[] }).file_ids);
    expect(chunks.map((chunk) => chunk.length)).toEqual(sizes);
    expect(chunks.flat()).toEqual(fileIds);
    for (const chunk of chunks) expect(chunk.length).toBeLessThanOrEqual(100);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(server.collection("c1")!.items.map((item) => item.file.id)).toEqual(fileIds);
  });

  it("SPEC-CORE-220 the batches are sent one after another", async () => {
    const fileIds = idsOf(101);
    const onClose = openPicker(fileIds);
    const release = await gateFirst();
    await chooseTrip();

    await waitFor(() => expect(server.callsTo("POST", ADD)).toHaveLength(1));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(server.callsTo("POST", ADD)).toHaveLength(1);
    expect(onClose).not.toHaveBeenCalled();

    await act(async () => {
      release();
    });
    await waitFor(() => expect(server.callsTo("POST", ADD)).toHaveLength(2));
    expect(
      server
        .callsTo("POST", ADD)
        .map((call) => (call.body as { file_ids: string[] }).file_ids.length),
    ).toEqual([100, 1]);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it.each([1, 2])(
    "SPEC-CORE-220 when add request %i fails the picker stays open with the error line, and choosing the collection again adds the rest",
    async (failAt) => {
      const fileIds = idsOf(150);
      let adds = 0;
      server.on("POST", ADD, () => {
        adds += 1;
        return adds === failAt ? json({ detail: "boom" }, 500) : undefined;
      });
      const onClose = openPicker(fileIds);
      await chooseTrip();

      await waitFor(() => expect(screen.getByText(PICKER_ERROR)).toBeInTheDocument());
      expect(onClose).not.toHaveBeenCalled();
      expect(
        server
          .callsTo("POST", ADD)
          .every((call) => (call.body as { file_ids: string[] }).file_ids.length <= 100),
      ).toBe(true);

      fireEvent.click(screen.getByRole("button", { name: /Trip/ }));

      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
      expect(server.collection("c1")!.items).toHaveLength(150);
      expect(
        server
          .callsTo("POST", ADD)
          .every((call) => (call.body as { file_ids: string[] }).file_ids.length <= 100),
      ).toBe(true);
    },
  );
});

describe("SPEC-CORE-220 CollectionPicker after creating a collection", () => {
  it("SPEC-CORE-220 pressing Create again after an add failure adds to the collection it created instead of creating another", async () => {
    const fileIds = idsOf(120);
    let adds = 0;
    server.on("POST", ADD, () => {
      adds += 1;
      return adds === 2 ? json({ detail: "boom" }, 500) : undefined;
    });
    const onClose = openPicker(fileIds);
    await screen.findByRole("button", { name: /Trip/ });
    fireEvent.click(screen.getByText("New collection"));
    const input = await screen.findByPlaceholderText("New collection name...");
    fireEvent.change(input, { target: { value: "Reading" } });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));

    await waitFor(() => expect(screen.getByText(PICKER_ERROR)).toBeInTheDocument());
    expect(onClose).not.toHaveBeenCalled();
    const created = server.callsTo("POST", LIST);
    expect(created).toHaveLength(1);
    const createdId = [...server.collections.keys()].find((id) => id !== "c1")!;
    expect(createdId).toBeTruthy();
    expect(await screen.findByDisplayValue("Reading")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Create" }));

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(server.callsTo("POST", LIST)).toHaveLength(1);
    const addCalls = server.callsTo("POST", ADD);
    expect(addCalls.length).toBeGreaterThanOrEqual(3);
    for (const call of addCalls) {
      expect(call.path).toBe(`/api/drives/main/collections/${createdId}/items`);
      expect((call.body as { file_ids: string[] }).file_ids.length).toBeLessThanOrEqual(100);
    }
    expect(server.collection(createdId)!.items).toHaveLength(120);
  });

  it("SPEC-CORE-220 pressing Create with another name after an add failure creates that collection", async () => {
    let adds = 0;
    server.on("POST", ADD, () => {
      adds += 1;
      return adds === 1 ? json({ detail: "boom" }, 500) : undefined;
    });
    const onClose = openPicker(idsOf(2));
    await screen.findByRole("button", { name: /Trip/ });
    fireEvent.click(screen.getByText("New collection"));
    const input = await screen.findByPlaceholderText("New collection name...");
    fireEvent.change(input, { target: { value: "Reading" } });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    await waitFor(() => expect(screen.getByText(PICKER_ERROR)).toBeInTheDocument());

    fireEvent.change(input, { target: { value: "Books" } });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    const books = [...server.collections.values()].find((coll) => coll.name === "Books");
    expect(books?.items).toHaveLength(2);
  });
});
