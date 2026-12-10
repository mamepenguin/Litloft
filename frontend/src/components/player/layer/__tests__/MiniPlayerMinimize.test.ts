/**
 * SPEC-CORE-200 step 9: the swipe down that minimizes the player — where it
 * may act, what it refuses to do before anything navigates, the one-second
 * mark on the session, and the page it remembers as its destination.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  _resetFileRecordsForTests,
  noteFileRecord,
  noteFileRecordFailed,
} from "@/lib/fileRecordStatus";
import type { MediaController } from "@/lib/mediaController";
import { isNativeShell } from "@/lib/nativeBridge";
import type { FileItem } from "@/types";

import {
  PlayerLayerStore,
  rememberableRoute,
  type PlayerSlotRegistration,
} from "../PlayerLayerContext";
import { litloftControlsTakeSwipe } from "../MiniPlayerBoxContext";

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

function attached(
  store: PlayerLayerStore,
  {
    fileId = "a",
    kind = "video" as PlayerSlotRegistration["kind"],
    paused = false,
    controller = true,
    drive = "drive",
    folderPath = "",
  } = {},
) {
  const registration = slot(fileId, { kind, drive, folderPath });
  store.register(registration);
  if (controller) {
    store.getSession()!.api.onMediaController(fakeController({ paused }).mc);
  }
  return registration;
}

function file(id: string, kind: "video" | "loft" | "audio" | "note"): FileItem {
  return {
    id,
    file_type: kind === "note" ? "document" : kind,
    mime_type:
      kind === "note"
        ? "text/markdown"
        : kind === "loft"
          ? "application/vnd.litloft.loft+json"
          : `${kind}/webm`,
  } as FileItem;
}

const navigate = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(isNativeShell).mockReturnValue(false);
  _resetFileRecordsForTests();
  navigate.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("SPEC-CORE-200 step 9: where the swipe may act", () => {
  it("SPEC-CORE-200 step 9: takes the touch only where Litloft's gesture overlay sits over the picture", () => {
    const frame = document.createElement("div");
    const overlay = document.createElement("div");
    overlay.dataset.playerGestures = "";
    frame.appendChild(overlay);
    document.body.appendChild(frame);

    expect(litloftControlsTakeSwipe(frame), "Litloft controls").toBe(true);

    overlay.style.pointerEvents = "none";
    expect(litloftControlsTakeSwipe(frame), "an ad or the end screen").toBe(false);

    overlay.remove();
    expect(
      litloftControlsTakeSwipe(frame),
      "the browser's controls, YouTube's own UI, an EPUB",
    ).toBe(false);
    expect(litloftControlsTakeSwipe(null), "no player").toBe(false);
    frame.remove();
  });

  it.each([
    ["audio", "audio"],
    ["no kind", null],
  ] as const)(
    "SPEC-CORE-200 step 9: a %s page does not navigate or change the player",
    (_name, kind) => {
      const store = new PlayerLayerStore();
      attached(store, { kind });
      store.minimize("/drive/drive", navigate);
      expect(navigate).not.toHaveBeenCalled();
      expect(store.getSession()?.state).toBe("attached");
    },
  );

  it("SPEC-CORE-200 step 9: a player with no controller is not navigated", () => {
    const store = new PlayerLayerStore();
    attached(store, { controller: false });
    store.minimize("/drive/drive", navigate);
    expect(navigate).not.toHaveBeenCalled();
    expect(store.getSession()?.state).toBe("attached");
  });

  it("SPEC-CORE-200 I8: in the iOS shell the swipe does nothing", () => {
    vi.mocked(isNativeShell).mockReturnValue(true);
    const store = new PlayerLayerStore();
    attached(store);
    store.minimize("/drive/drive", navigate);
    expect(navigate).not.toHaveBeenCalled();
  });

  it("SPEC-CORE-200 step 9: an EPUB has no layer session to minimize", () => {
    const store = new PlayerLayerStore();
    store.minimize("/drive/drive", navigate);
    expect(navigate).not.toHaveBeenCalled();
    expect(litloftControlsTakeSwipe(document.createElement("div"))).toBe(false);
  });

  it("SPEC-CORE-200 step 9: a swipe while Pending or Detached does not navigate", () => {
    for (const state of ["pending", "detached"] as const) {
      const store = new PlayerLayerStore();
      const registration = attached(store);
      store.minimize("/drive/drive", navigate);
      if (state === "pending") {
        store.unregister(registration.id);
      } else {
        store.unregister(registration.id);
        vi.advanceTimersByTime(1000);
      }
      navigate.mockReset();
      store.minimize("/drive/elsewhere", navigate);
      expect(navigate, state).not.toHaveBeenCalled();
    }
  });
});

describe("SPEC-CORE-200 step 9: the destination", () => {
  it("SPEC-CORE-200 I5: pushes the remembered page, and the file's folder without one", () => {
    const store = new PlayerLayerStore();
    attached(store, { drive: "fixture", folderPath: "shows" });
    store.minimize("/drive/fixture?q=keep", navigate);
    expect(navigate).toHaveBeenCalledWith("/drive/fixture?q=keep");

    const second = new PlayerLayerStore();
    attached(second, { drive: "fixture", folderPath: "shows" });
    second.minimize(null, navigate);
    expect(navigate).toHaveBeenLastCalledWith("/drive/fixture/shows");
  });

  it("SPEC-CORE-200 step 9: a second swipe before the leave navigates only once", () => {
    const store = new PlayerLayerStore();
    attached(store);
    store.minimize("/drive/drive", navigate);
    store.minimize("/drive/drive", navigate);
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["a list", { pathname: "/drive/drive", query: "q=keep" }, true],
    ["a search", { pathname: "/drive/drive/search", query: "q=x" }, true],
    ["a non-player file page", { pathname: "/drive/drive", query: "file=note" }, true],
  ])("SPEC-CORE-200 step 9: remembers %s", (_name, route, expected) => {
    noteFileRecord(file("note", "note"));
    expect(rememberableRoute(route)).toBe(expected);
  });

  it.each(["video", "loft", "audio"] as const)(
    "SPEC-CORE-200 step 9: does not remember a %s page",
    (kind) => {
      noteFileRecord(file("played", kind));
      expect(
        rememberableRoute({ pathname: "/drive/drive", query: "file=played" }),
      ).toBe(false);
    },
  );

  it.each(["/files/played", "/files/played/"])(
    "SPEC-CORE-200 I5: %s, which only redirects to a file page, is not remembered",
    (pathname) => {
      noteFileRecord(file("note", "note"));
      expect(rememberableRoute({ pathname, query: "" })).toBe(false);
      expect(rememberableRoute({ pathname, query: "t=12" })).toBe(false);
    },
  );

  it("SPEC-CORE-200 step 9: an unresolved or failed file record is not remembered", () => {
    expect(
      rememberableRoute({ pathname: "/drive/drive", query: "file=pending" }),
    ).toBe(false);
    noteFileRecordFailed("missing");
    expect(
      rememberableRoute({ pathname: "/drive/drive", query: "file=missing" }),
    ).toBe(false);
  });
});

describe("SPEC-CORE-200 step 9: the one-second mark", () => {
  it("SPEC-CORE-200 I5: a paused player whose leave commits within 1 s is boxed and stays paused", () => {
    const store = new PlayerLayerStore();
    const registration = attached(store, { paused: true });
    store.minimize("/drive/drive", navigate);
    expect(navigate).toHaveBeenCalled();
    store.unregister(registration.id);
    expect(store.getSession()?.state).toBe("pending");
    vi.advanceTimersByTime(1000);
    expect(store.getSession()?.state).toBe("detached");
  });

  it("SPEC-CORE-200 step 9 / §2: a leave more than 1 s after the swipe applies the playing gate", () => {
    const store = new PlayerLayerStore();
    const registration = attached(store, { paused: true });
    store.minimize("/drive/drive", navigate);
    vi.advanceTimersByTime(1001);
    store.unregister(registration.id);
    expect(store.getSession()).toBeNull();
  });

  it("SPEC-CORE-200 step 9: a second leave does not reuse the mark", () => {
    const store = new PlayerLayerStore();
    const first = attached(store, { paused: true });
    store.minimize("/drive/drive", navigate);
    store.unregister(first.id);
    expect(store.getSession()?.state).toBe("pending");

    // The paused session is kept by the mark, but a later, unrelated leave
    // must not read it again.
    const second = attached(store, { paused: true });
    store.unregister(second.id);
    expect(store.getSession()).toBeNull();
  });
});
