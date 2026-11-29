/**
 * SPEC-CORE-201: the `i` key's own shortcut context in the layer — the row it
 * lists for each session state, the press it acts on once, and what makes it
 * leave the key to the page.
 */

import { useEffect, type ReactNode } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ShortcutsProvider } from "@/components/ShortcutsProvider";
import type { MediaController } from "@/lib/mediaController";
import enMessages from "@/messages-core/en.json";

import { PlayerLayerProvider, PlayerSlot } from "..";
import { usePlayerLayerStore, type PlayerLayerStore } from "../PlayerLayerContext";

const ROUTE = { pathname: "/drive/fixture", query: "file=v" };
const LISTING = { pathname: "/drive/fixture", query: "" };

const MINI_SECTION = enMessages.shortcuts.miniPlayerSection;
const MINIMIZE_ROW = enMessages.shortcuts.miniPlayerMinimize;
const RETURN_ROW = enMessages.shortcuts.miniPlayerReturn;

function fakeController({ paused = false } = {}): MediaController {
  const state = { paused };
  return {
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
}

function Controller({ paused }: { paused: boolean }) {
  const store = usePlayerLayerStore();
  useEffect(() => {
    const session = store?.getSession();
    if (!session || session.api.controller) return;
    session.api.onMediaController(fakeController({ paused }));
  });
  return null;
}

function StoreProbe({
  storeRef,
}: {
  storeRef: { current: PlayerLayerStore | null };
}) {
  const store = usePlayerLayerStore();
  useEffect(() => {
    storeRef.current = store;
  }, [store, storeRef]);
  return null;
}

function StubPlayer(): ReactNode {
  return <div data-testid="player" />;
}

const navigate = vi.fn();

function tree({
  show,
  kind = "video" as const,
  controller = true,
  paused = false,
  storeRef,
}: {
  show: boolean;
  kind?: "video" | "loft" | "audio";
  controller?: boolean;
  paused?: boolean;
  storeRef: { current: PlayerLayerStore | null };
}): ReactNode {
  return (
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <ShortcutsProvider>
        <PlayerLayerProvider
          enabled
          route={ROUTE}
          navigate={navigate}
          minimizeHref="/drive/fixture"
        >
          {show && (
            <PlayerSlot fileId="v" kind={kind}>
              <StubPlayer />
            </PlayerSlot>
          )}
          {show && controller && <Controller paused={paused} />}
          <StoreProbe storeRef={storeRef} />
        </PlayerLayerProvider>
      </ShortcutsProvider>
    </NextIntlClientProvider>
  );
}

function setup(options: Partial<Parameters<typeof tree>[0]> = {}) {
  const storeRef: { current: PlayerLayerStore | null } = { current: null };
  const utils = render(tree({ show: true, storeRef, ...options }));
  const hide = () => utils.rerender(tree({ show: false, storeRef, ...options }));
  return { ...utils, hide, storeRef };
}

/** A press of `i`; true when a shortcut consumed it. */
function pressI(
  init: KeyboardEventInit = {},
  target: Element | Document = document.body,
) {
  return !fireEvent.keyDown(target, { key: "i", ...init });
}

/** A whole press: keydown and keyup, as a person types it. */
function tapI(
  init: KeyboardEventInit = {},
  target: Element | Document = document.body,
) {
  const consumed = pressI(init, target);
  fireEvent.keyUp(target, { key: "i" });
  return consumed;
}

function openSheet(): HTMLElement {
  fireEvent.keyDown(document, { key: "?" });
  return screen.getByRole("dialog", { name: enMessages.shortcuts.title });
}

function closeSheet(): void {
  fireEvent.keyDown(document, { key: "escape" });
}

function listedRows(sheet: HTMLElement): string[] {
  return [MINIMIZE_ROW, RETURN_ROW].filter(
    (label) => within(sheet).queryByText(label) !== null,
  );
}

/** Presses `i`, then commits the leave and the destination: the box is up. */
function boxTheSession(store: PlayerLayerStore, hide: () => void) {
  expect(tapI()).toBe(true);
  expect(navigate).toHaveBeenLastCalledWith("/drive/fixture");
  hide();
  act(() => {
    store.setRoute(LISTING);
    store.resolve();
  });
  expect(store.getSession()?.state).toBe("detached");
}

afterEach(() => {
  cleanup();
  navigate.mockReset();
  vi.restoreAllMocks();
});

describe("SPEC-CORE-201 I5: the shortcut sheet's Mini player section", () => {
  it("SPEC-CORE-201 I5: an attached boxable player lists the section with the minimize row only", () => {
    setup();
    const sheet = openSheet();

    expect(within(sheet).queryByText(MINI_SECTION)).not.toBeNull();
    expect(listedRows(sheet)).toEqual([MINIMIZE_ROW]);
  });

  it("SPEC-CORE-201 I5: an attached player lists the minimize row while paused", () => {
    setup({ paused: true });
    const sheet = openSheet();
    expect(listedRows(sheet)).toEqual([MINIMIZE_ROW]);
  });

  it.each([
    ["an audio file", { kind: "audio" as const }],
    ["a player with no controller", { controller: false }],
    ["no session", { show: false }],
  ])("SPEC-CORE-201 I5: %s has no Mini player section", (_label, options) => {
    setup(options);
    const sheet = openSheet();
    expect(within(sheet).queryByText(MINI_SECTION)).toBeNull();
    expect(listedRows(sheet)).toEqual([]);
  });

  it("SPEC-CORE-201 I5: a Detached session lists the return row only", () => {
    const { storeRef, hide } = setup();
    boxTheSession(storeRef.current!, hide);

    const sheet = openSheet();
    expect(within(sheet).queryByText(MINI_SECTION)).not.toBeNull();
    expect(listedRows(sheet)).toEqual([RETURN_ROW]);
    closeSheet();
  });
});

describe("SPEC-CORE-201 step 1: what i does", () => {
  it("SPEC-CORE-201 I1: an attached player minimizes to the remembered page, and the box comes up with the session", () => {
    const { storeRef, hide } = setup({ paused: true });
    boxTheSession(storeRef.current!, hide);
    expect(screen.getByTestId("player")).toBeInTheDocument();
  });

  it("SPEC-CORE-201 I2: a Detached session navigates to getRestoreHref, without t and find", () => {
    const { storeRef, hide } = setup();
    const store = storeRef.current!;
    act(() => {
      store.setRoute({ pathname: "/drive/fixture", query: "file=v&t=12&find=clip" });
      store.resolve();
    });
    boxTheSession(store, hide);
    navigate.mockReset();

    expect(pressI()).toBe(true);
    expect(navigate).toHaveBeenCalledWith("/drive/fixture?file=v");
  });
});

describe("SPEC-CORE-201 I4: the presses i leaves alone", () => {
  it("SPEC-CORE-201 I4: a repeated keydown of a held i acts once, and the repeats are not consumed", () => {
    const { storeRef, hide } = setup();
    boxTheSession(storeRef.current!, hide);
    navigate.mockReset();

    expect(pressI(), "the first press acts").toBe(true);
    expect(navigate).toHaveBeenCalledTimes(1);

    expect(pressI(), "a second keydown without the keyup").toBe(false);
    expect(pressI({ repeat: true }), "a repeat").toBe(false);
    expect(navigate).toHaveBeenCalledTimes(1);

    fireEvent.keyUp(document.body, { key: "i" });
    expect(pressI(), "the next press acts").toBe(true);
    expect(navigate).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["an input", () => document.createElement("input")],
    ["a textarea", () => document.createElement("textarea")],
    ["a select", () => document.createElement("select")],
    [
      "a content-editable element",
      () => {
        const el = document.createElement("div");
        el.setAttribute("contenteditable", "true");
        return el;
      },
    ],
  ])(
    "SPEC-CORE-201 I4: with focus in %s i does nothing and is not consumed",
    (_label, make) => {
      setup();
      const editor = make();
      document.body.append(editor);
      editor.focus();
      expect(tapI({}, editor)).toBe(false);
      expect(navigate).not.toHaveBeenCalled();
    },
  );

  it("SPEC-CORE-201 I4: an aria-modal surface, a header menu and the player's settings panel block i; the overlay sidebar does not", () => {
    setup();

    const modal = document.createElement("div");
    modal.setAttribute("aria-modal", "true");
    document.body.append(modal);
    expect(tapI(), "aria-modal").toBe(false);
    modal.remove();

    const header = document.createElement("header");
    const menu = document.createElement("button");
    menu.setAttribute("aria-expanded", "true");
    header.append(menu);
    document.body.append(header);
    expect(tapI(), "header menu").toBe(false);
    header.remove();

    const settings = document.createElement("div");
    settings.setAttribute("data-testid", "settings-sheet");
    document.body.append(settings);
    expect(tapI(), "settings panel").toBe(false);
    settings.remove();

    const sidebar = document.createElement("aside");
    sidebar.setAttribute("data-app-sidebar", "");
    sidebar.setAttribute("aria-modal", "true");
    document.body.append(sidebar);
    expect(tapI(), "the overlay sidebar leaves the key to the page").toBe(true);
    expect(navigate).toHaveBeenCalledWith("/drive/fixture");
  });

  it("SPEC-CORE-201 I4 / step 6: with the primary modifier or Alt held i is another key, Shift is not; while Pending it does nothing", () => {
    const { storeRef, hide } = setup();
    expect(tapI({ ctrlKey: true }), "ctrl+i").toBe(false);
    expect(tapI({ altKey: true }), "alt+i").toBe(false);
    expect(navigate).not.toHaveBeenCalled();
    expect(tapI({ shiftKey: true }), "shift+i").toBe(true);
    expect(navigate).toHaveBeenCalledTimes(1);

    hide();
    expect(storeRef.current!.getSession()?.state).toBe("pending");
    navigate.mockReset();
    expect(pressI(), "while Pending").toBe(false);
    expect(navigate).not.toHaveBeenCalled();
  });
});
