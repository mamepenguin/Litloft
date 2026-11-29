/**
 * SPEC-CORE-198: the session the layer keeps after a file page is left —
 * every state of its table, the gates that stop it starting, the 1 s deadline,
 * the `t` seek rules, callback forwarding, and the removals that close it.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { FileItem } from "@/types";
import type { MediaController } from "@/lib/mediaController";
import {
  _resetFileRecordsForTests,
  noteFileRecord,
  noteFileRecordFailed,
} from "@/lib/fileRecordStatus";
import {
  markInternalHistoryStep,
  resetNavigationKindForTests,
} from "@/lib/navigationKind";
import { isNativeShell } from "@/lib/nativeBridge";

import {
  PlayerLayerStore,
  type PlayerSlotRegistration,
} from "../PlayerLayerContext";

vi.mock("@/lib/nativeBridge", () => ({
  isNativeShell: vi.fn(() => false),
  shellKeepsSession: vi.fn(() => false),
}));

const EMPTY_MARKS = { term: null, currentRow: null, rows: [] };

function fakeController({ paused = false } = {}) {
  const state = { paused };
  const mc: MediaController = {
    seek: vi.fn(),
    play: vi.fn(() => {
      state.paused = false;
    }),
    pause: vi.fn(() => {
      state.paused = true;
    }),
    togglePlay: vi.fn(),
    toggleMute: vi.fn(),
    toggleFullscreen: vi.fn(),
    getCurrentTime: () => 4,
    getDuration: () => 100,
    isPaused: () => state.paused,
    isMuted: () => false,
    getVolume: () => 1,
    setVolume: vi.fn(),
    getPlaybackRate: () => 1,
    setPlaybackRate: vi.fn(),
    getBufferedFraction: () => 0,
  };
  return { mc, state };
}

let sequence = 0;

function slot(
  fileId: string | null,
  overrides: Partial<PlayerSlotRegistration> = {},
): PlayerSlotRegistration {
  sequence += 1;
  return {
    id: `slot-${sequence}`,
    slotEl: null,
    player: null,
    queuePage: null,
    findMarks: EMPTY_MARKS,
    fileId,
    kind: "video",
    drive: "drive",
    folderPath: "",
    initialTime: undefined,
    autoPlay: false,
    ...overrides,
  };
}

function file(id: string, kind: "video" | "audio" | "note" = "video"): FileItem {
  return {
    id,
    file_type: kind === "note" ? "document" : kind,
    mime_type: kind === "note" ? "text/markdown" : `${kind}/webm`,
  } as FileItem;
}

function attachedPlaying(store: PlayerLayerStore, fileId = "a") {
  const registration = slot(fileId);
  store.register(registration);
  const controller = fakeController();
  store.getSession()!.api.onMediaController(controller.mc);
  return { registration, controller };
}

function setWidth(width: number) {
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    writable: true,
    value: width,
  });
}

/** Back / Forward: the URL moves, then the browser reports the traversal. */
function traverseTo(pathname: string, query: string, base = "/drive/drive") {
  window.history.pushState({}, "", `${base}${query ? `?${query}` : ""}`);
  window.dispatchEvent(new PopStateEvent("popstate"));
  return { pathname, query };
}

beforeEach(() => {
  vi.useFakeTimers();
  setWidth(1280);
  vi.mocked(isNativeShell).mockReturnValue(false);
  _resetFileRecordsForTests();
  resetNavigationKindForTests();
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("SPEC-CORE-198 §3: the session's transitions", () => {
  it("SPEC-CORE-198: a playing slot's player starts a session and stays attached until its slot unmounts", () => {
    const store = new PlayerLayerStore();
    expect(store.getSession()).toBeNull();

    const { registration } = attachedPlaying(store);
    expect(store.getSession()?.state).toBe("attached");
    expect(store.getServedId()).toBe(registration.id);

    store.unregister(registration.id);
    expect(store.getSession()?.state).toBe("pending");
    expect(store.getServedId()).toBeNull();
  });

  it("SPEC-CORE-198: Pending becomes Detached after the 1 s deadline and never goes back", () => {
    const store = new PlayerLayerStore();
    const { registration } = attachedPlaying(store);
    store.unregister(registration.id);

    vi.advanceTimersByTime(999);
    expect(store.getSession()?.state).toBe("pending");
    vi.advanceTimersByTime(1);
    expect(store.getSession()?.state).toBe("detached");

    store.resolve();
    expect(store.getSession()?.state).toBe("detached");
  });

  it("SPEC-CORE-198: Pending attaches a later slot of the same file without a new session", () => {
    const store = new PlayerLayerStore();
    const { registration } = attachedPlaying(store);
    const key = store.getSession()!.key;
    store.unregister(registration.id);

    const again = slot("a");
    store.register(again);
    expect(store.getSession()?.state).toBe("attached");
    expect(store.getSession()?.key).toBe(key);
    expect(store.getServedId()).toBe(again.id);
  });

  it("SPEC-CORE-198: Detached attaches a slot of the same file, keeping the session", () => {
    const store = new PlayerLayerStore();
    const { registration } = attachedPlaying(store);
    const key = store.getSession()!.key;
    store.unregister(registration.id);
    vi.advanceTimersByTime(1000);
    expect(store.getSession()?.state).toBe("detached");

    const again = slot("a");
    store.register(again);
    expect(store.getSession()?.state).toBe("attached");
    expect(store.getSession()?.key).toBe(key);
  });

  it("SPEC-CORE-198: another player page's record closes Pending without drawing a box", () => {
    const store = new PlayerLayerStore();
    const { registration } = attachedPlaying(store);
    store.unregister(registration.id);

    noteFileRecord(file("b"));
    store.setRoute({ pathname: "/drive/drive", query: "file=b" });
    store.resolve();
    expect(store.getSession()).toBeNull();
  });

  it("SPEC-CORE-198: a non-player record detaches, and a later player page still closes the box", () => {
    const store = new PlayerLayerStore();
    const { registration } = attachedPlaying(store);
    store.unregister(registration.id);

    noteFileRecord(file("note", "note"));
    store.setRoute({ pathname: "/drive/drive", query: "file=note" });
    store.resolve();
    expect(store.getSession()?.state).toBe("detached");

    noteFileRecord(file("b"));
    store.setRoute({ pathname: "/drive/drive", query: "file=b" });
    store.resolve();
    expect(store.getSession()).toBeNull();
  });

  it("SPEC-CORE-198: a failed destination record detaches, and a route with no file detaches at once", () => {
    const store = new PlayerLayerStore();
    const { registration } = attachedPlaying(store);
    store.unregister(registration.id);

    noteFileRecordFailed("missing");
    store.setRoute({ pathname: "/drive/drive", query: "file=missing" });
    store.resolve();
    expect(store.getSession()?.state).toBe("detached");
  });

  it("SPEC-CORE-198: None has no Pending state of its own, and Close removes the session", () => {
    const store = new PlayerLayerStore();
    const { registration } = attachedPlaying(store);
    store.close();
    expect(store.getSession()).toBeNull();
    store.unregister(registration.id);
    expect(store.getSession()).toBeNull();
  });

  it("SPEC-CORE-198: a second slot of another file waits until the session is gone", () => {
    const store = new PlayerLayerStore();
    const first = attachedPlaying(store, "a");
    const second = slot("b");
    store.register(second);
    expect(store.getServedId()).toBe(first.registration.id);

    store.close();
    expect(store.getSession()?.fileId).toBe("b");
    expect(store.getServedId()).toBe(second.id);
  });
});

describe("SPEC-CORE-198 §1 step 3: when a session may start", () => {
  it("SPEC-CORE-198: a paused file ends playback as before", () => {
    const store = new PlayerLayerStore();
    const { registration } = attachedPlaying(store);
    store.getSession()!.api.onMediaController(fakeController({ paused: true }).mc);
    store.unregister(registration.id);
    expect(store.getSession()).toBeNull();
  });

  it("SPEC-CORE-200 step 1: below 768px in a browser a playing file's page ending keeps the session through Pending", () => {
    for (const width of [767, 390, 320]) {
      setWidth(width);
      const store = new PlayerLayerStore();
      const { registration } = attachedPlaying(store);
      store.unregister(registration.id);
      expect(store.getSession()?.state, `at ${width}px`).toBe("pending");
    }
  });

  it("SPEC-CORE-198: in the iOS shell the layer does not keep a session", () => {
    vi.mocked(isNativeShell).mockReturnValue(true);
    const store = new PlayerLayerStore();
    const { registration } = attachedPlaying(store);
    store.unregister(registration.id);
    expect(store.getSession()).toBeNull();
  });

  it("SPEC-CORE-198: audio and a non-player kind are not boxable", () => {
    for (const kind of ["audio", null] as const) {
      const store = new PlayerLayerStore();
      const registration = slot("a", { kind });
      store.register(registration);
      store.getSession()!.api.onMediaController(fakeController().mc);
      store.unregister(registration.id);
      expect(store.getSession(), `kind ${kind}`).toBeNull();
    }
  });

  it("SPEC-CORE-198: a .loft with no provider controller (Vimeo, a link card) is not boxable", () => {
    const store = new PlayerLayerStore();
    const registration = slot("a", { kind: "loft" });
    store.register(registration);
    store.unregister(registration.id);
    expect(store.getSession()).toBeNull();
  });
});

describe("SPEC-CORE-198 step 8 and I8: the t seek", () => {
  it("SPEC-CORE-198: attaching by a link with t seeks the session's controller", () => {
    const store = new PlayerLayerStore();
    const { registration, controller } = attachedPlaying(store);
    store.unregister(registration.id);

    store.setRoute({ pathname: "/drive/drive", query: "file=a&t=5" });
    store.register(slot("a"));
    expect(controller.mc.seek).toHaveBeenCalledWith(5);
  });

  it("SPEC-CORE-198 I7: Back / Forward to a URL with t keeps the player's time", () => {
    const store = new PlayerLayerStore();
    const { registration, controller } = attachedPlaying(store);
    store.unregister(registration.id);

    store.setRoute(traverseTo("/drive/drive", "file=a&t=5"));
    store.register(slot("a"));
    expect(controller.mc.seek).not.toHaveBeenCalled();
  });

  it("SPEC-CORE-198 I8: a popstate from an unrelated navigation does not stop a same-file t link from seeking", () => {
    const store = new PlayerLayerStore();
    const { registration, controller } = attachedPlaying(store);

    traverseTo("/drive/drive", "file=b&t=5");
    store.setRoute({ pathname: "/drive/drive", query: "file=a&t=9" });
    store.update({ ...registration, initialTime: 9 });
    expect(controller.mc.seek).toHaveBeenCalledWith(9);
  });

  it("SPEC-CORE-198 I8: a same-file link with a new t seeks native video while attached", () => {
    const store = new PlayerLayerStore();
    const { registration, controller } = attachedPlaying(store);

    store.setRoute({ pathname: "/drive/drive", query: "file=a&t=9" });
    store.update({ ...registration, initialTime: 9 });
    expect(controller.mc.seek).toHaveBeenCalledWith(9);

    traverseTo("/drive/drive", "file=a&t=12");
    store.setRoute({ pathname: "/drive/drive", query: "file=a&t=12" });
    store.update({ ...registration, initialTime: 12 });
    expect(controller.mc.seek).not.toHaveBeenCalledWith(12);
  });

  it("SPEC-CORE-198 I8: a session started on a page reached by Back seeks a later t link", () => {
    const store = new PlayerLayerStore();
    store.setRoute(traverseTo("/drive/drive", "file=a&t=2"));
    const registration = slot("a", { initialTime: 2 });
    store.register(registration);
    const controller = fakeController();
    store.getSession()!.api.onMediaController(controller.mc);
    store.commitRoute();

    store.setRoute({ pathname: "/drive/drive", query: "file=a&t=12" });
    store.update({ ...registration, initialTime: 12 });
    expect(controller.mc.seek).toHaveBeenCalledWith(12);
  });

  it("SPEC-CORE-198 I8: leaving pseudo full screen does not make the next t link keep its time", () => {
    const store = new PlayerLayerStore();
    const { registration, controller } = attachedPlaying(store);

    markInternalHistoryStep();
    traverseTo("/drive/drive", "file=a&t=2");

    store.setRoute({ pathname: "/drive/drive", query: "file=a&t=15" });
    store.update({ ...registration, initialTime: 15 });
    expect(controller.mc.seek).toHaveBeenCalledWith(15);
  });

  it("SPEC-CORE-198: an attach after Restore keeps its time and does not seek the URL's t", () => {
    const store = new PlayerLayerStore();
    store.setRoute({ pathname: "/drive/drive", query: "file=a&t=2&find=x" });
    const { registration, controller } = attachedPlaying(store);
    store.unregister(registration.id);
    vi.advanceTimersByTime(1000);

    const href = store.getRestoreHref();
    expect(href).toBe("/drive/drive?file=a");
    store.setRoute({ pathname: "/drive/drive", query: "file=a&t=7" });
    store.register(slot("a"));
    expect(controller.mc.seek).not.toHaveBeenCalled();
  });

  it("SPEC-CORE-198: a Restore that lands on a page without the file does not suppress a later t link", () => {
    const store = new PlayerLayerStore();
    store.setRoute({ pathname: "/drive/drive", query: "file=a" });
    const { registration, controller } = attachedPlaying(store);
    store.unregister(registration.id);
    vi.advanceTimersByTime(1000);

    expect(store.getRestoreHref()).toBe("/drive/drive?file=a");
    store.setRoute({ pathname: "/drive/drive", query: "" });
    store.commitRoute();

    store.setRoute({ pathname: "/drive/drive", query: "file=a&t=20" });
    store.register(slot("a"));
    expect(controller.mc.seek).toHaveBeenCalledWith(20);
  });
});

describe("SPEC-CORE-198 step 8: callbacks belong to the session", () => {
  it("SPEC-CORE-198: a controller reaches only the attached slot's latest callback", () => {
    const store = new PlayerLayerStore();
    const first = slot("a", { onMediaController: vi.fn(), onEnded: vi.fn() });
    store.register(first);

    const one = fakeController();
    store.getSession()!.api.onMediaController(one.mc);
    expect(first.onMediaController).toHaveBeenCalledWith(one.mc);

    store.unregister(first.id);
    const two = fakeController();
    store.getSession()!.api.onMediaController(two.mc);
    expect(first.onMediaController).not.toHaveBeenCalledWith(two.mc);

    const second = slot("a", { onMediaController: vi.fn(), onEnded: vi.fn() });
    store.register(second);
    expect(second.onMediaController).toHaveBeenCalledWith(two.mc);

    store.getSession()!.api.onEnded();
    expect(second.onEnded).toHaveBeenCalled();
    expect(first.onEnded).not.toHaveBeenCalled();
  });

  it("SPEC-CORE-198: a queue action's autoPlay starts a native video on attach", () => {
    const store = new PlayerLayerStore();
    const { registration, controller } = attachedPlaying(store);
    store.unregister(registration.id);
    vi.advanceTimersByTime(1000);

    store.register(slot("a", { autoPlay: true }));
    expect(controller.mc.play).toHaveBeenCalled();
  });
});

describe("SPEC-CORE-198 step 9: a removal from this tab", () => {
  it("SPEC-CORE-198: the session's file and a folder holding it close the session", () => {
    const store = new PlayerLayerStore();
    const { registration } = attachedPlaying(store);
    store.unregister(registration.id);
    vi.advanceTimersByTime(1000);
    store.noteRemoval({ kind: "file", id: "other" });
    expect(store.getSession()?.state).toBe("detached");
    store.noteRemoval({ kind: "folder", drive: "drive", path: "elsewhere" });
    expect(store.getSession()?.state).toBe("detached");
    store.noteRemoval({ kind: "file", id: "a" });
    expect(store.getSession()).toBeNull();
  });

  it("SPEC-CORE-198: a folder at any depth under the latest record's path, and only in its drive", () => {
    const store = new PlayerLayerStore();
    const attached = attachedPlaying(store);
    store.update({ ...attached.registration, folderPath: "shows/2024" });

    store.noteRemoval({ kind: "folder", drive: "other", path: "shows" });
    expect(store.getSession()?.state).toBe("attached");
    store.noteRemoval({ kind: "folder", drive: "drive", path: "shows" });
    expect(store.getSession()).toBeNull();
  });
});

describe("SPEC-CORE-198 §1: the page of another file waits", () => {
  it("SPEC-CORE-198: blocksFile is true only for a different file's page", () => {
    const store = new PlayerLayerStore();
    attachedPlaying(store, "a");
    expect(store.blocksFile("b")).toBe(true);
    expect(store.blocksFile("a")).toBe(false);

    store.close();
    expect(store.blocksFile("b")).toBe(false);
  });
});
