/**
 * SPEC-CORE-202: the session's gates in a shell. A version-5 shell gets the
 * browser's mini player (a detach that keeps the session, the swipe and `i`);
 * a version-4 shell keeps today's "leaving ends it".
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { MediaController } from "@/lib/mediaController";
import {
  _resetFileRecordsForTests,
  noteFileRecord,
} from "@/lib/fileRecordStatus";
import { resetNavigationKindForTests } from "@/lib/navigationKind";
import { installShellStub } from "@/test/shellStub";

import {
  PlayerLayerStore,
  type PlayerSlotRegistration,
} from "../PlayerLayerContext";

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
    drive: "fixture",
    folderPath: "",
    initialTime: undefined,
    autoPlay: false,
    ...overrides,
  };
}

function attachedPlaying(store: PlayerLayerStore, paused = false) {
  const registration = slot("a");
  store.register(registration);
  const controller = fakeController({ paused });
  store.getSession()!.api.onMediaController(controller.mc);
  return { registration, controller };
}

let shell: ReturnType<typeof installShellStub> | null = null;

beforeEach(() => {
  vi.useFakeTimers();
  _resetFileRecordsForTests();
  resetNavigationKindForTests();
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    writable: true,
    value: 1280,
  });
});

afterEach(() => {
  shell?.remove();
  shell = null;
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("SPEC-CORE-202 step 2 / I1: leaving a shell video's page", () => {
  it("SPEC-CORE-202 I1: in a version-5 shell a playing video's page ending keeps the session, its controller and its load", () => {
    shell = installShellStub(5);
    const store = new PlayerLayerStore();
    const { registration, controller } = attachedPlaying(store);
    const key = store.getSession()!.key;

    store.unregister(registration.id);

    expect(store.getSession()?.state).toBe("pending");
    vi.advanceTimersByTime(1000);
    expect(store.getSession()?.state).toBe("detached");
    expect(store.getSession()?.key).toBe(key);
    expect(store.getSession()?.api.controller).toBe(controller.mc);
  });

  it("SPEC-CORE-202 I10: in a version-4 shell a playing video's page ending still ends the session", () => {
    shell = installShellStub(4);
    const store = new PlayerLayerStore();
    const { registration } = attachedPlaying(store);

    store.unregister(registration.id);

    expect(store.getSession()).toBeNull();
  });

  it("SPEC-CORE-202 Revises SPEC-CORE-198 I3: in a version-5 shell a paused video's page ending leaves no box", () => {
    shell = installShellStub(5);
    const store = new PlayerLayerStore();
    const { registration } = attachedPlaying(store, true);

    store.unregister(registration.id);

    expect(store.getSession()).toBeNull();
  });
});

describe("SPEC-CORE-202 step 3 / I7: the swipe and i in a shell", () => {
  it("SPEC-CORE-202 I7: in a version-5 shell the swipe's gate allows a playing video and pushes the remembered page", () => {
    shell = installShellStub(5);
    const store = new PlayerLayerStore();
    const registration = slot("a");
    store.register(registration);
    store.getSession()!.api.onMediaController(fakeController().mc);

    expect(store.miniPlayerAction()).toBe("minimize");
    const navigate = vi.fn();
    store.minimize("/drive/fixture?q=keep", navigate);

    expect(navigate).toHaveBeenCalledWith("/drive/fixture?q=keep");
  });

  it("SPEC-CORE-202 I7: a Detached shell session offers Restore at the file's page without t and find", () => {
    shell = installShellStub(5);
    const store = new PlayerLayerStore();
    store.setRoute({ pathname: "/drive/fixture", query: "file=a&t=7&find=clip" });
    const { registration } = attachedPlaying(store);
    store.unregister(registration.id);
    vi.advanceTimersByTime(1000);

    expect(store.miniPlayerAction()).toBe("restore");
    expect(store.getRestoreHref()).toBe("/drive/fixture?file=a");
  });

  it("SPEC-CORE-202 I10: in a version-4 shell the swipe's gate allows nothing", () => {
    shell = installShellStub(4);
    const store = new PlayerLayerStore();
    const registration = slot("a");
    store.register(registration);
    store.getSession()!.api.onMediaController(fakeController().mc);

    expect(store.miniPlayerAction()).toBeNull();
    const navigate = vi.fn();
    store.minimize("/drive/fixture", navigate);
    expect(navigate).not.toHaveBeenCalled();
  });
});

describe("SPEC-CORE-202 step 5 / I2: restoring in a shell", () => {
  it("SPEC-CORE-202 I2: a slot that binds after a detach is served by the same session, with its own file only", () => {
    shell = installShellStub(5);
    const store = new PlayerLayerStore();
    const { registration } = attachedPlaying(store);
    const key = store.getSession()!.key;
    store.unregister(registration.id);
    vi.advanceTimersByTime(1000);

    const other = slot("b");
    store.register(other);
    expect(store.getServedId()).toBeNull();
    expect(store.getSession()?.key).toBe(key);

    const again = slot("a");
    store.register(again);
    expect(store.getSession()?.state).toBe("attached");
    expect(store.getSession()?.key).toBe(key);
    expect(store.getServedId()).toBe(again.id);
  });

  it("SPEC-CORE-202 I10: a playing video's page followed straight by another video's closes the first session", () => {
    shell = installShellStub(5);
    const store = new PlayerLayerStore();
    const { registration } = attachedPlaying(store);
    store.unregister(registration.id);
    expect(store.getSession()?.state).toBe("pending");

    noteFileRecord({
      id: "b",
      file_type: "video",
      mime_type: "video/webm",
    } as never);
    store.setRoute({ pathname: "/drive/fixture", query: "file=b" });
    store.resolve();

    expect(store.getSession()).toBeNull();
  });
});
