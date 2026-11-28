/**
 * SPEC-CORE-198 I6: while the player is kept in the box, the page's own keys
 * stay exactly as they are and the player's contexts are out of reach until
 * the keyboard focus is inside the box.
 */

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ShortcutsProvider } from "../ShortcutsProvider";
import { useShortcuts } from "@/hooks/useShortcuts";
import {
  PlayerShortcutsScope,
  setMiniPlayerBoxElement,
  setPlayerKeysSuppressed,
} from "@/lib/playerKeyGate";
import enMessages from "@/messages-core/en.json";

function PageKey({ handler }: { handler: () => void }) {
  useShortcuts("global", "Global", [
    { key: "space", label: "Page space", handler },
  ]);
  return null;
}

function PlayerKey({ handler }: { handler: () => void }) {
  useShortcuts("video-player", "Video player", [
    { key: "space", label: "Player space", handler },
  ]);
  return null;
}

function tree(page: () => void, player: () => void) {
  return (
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <ShortcutsProvider>
        <PageKey handler={page} />
        <PlayerShortcutsScope.Provider value={true}>
          <PlayerKey handler={player} />
        </PlayerShortcutsScope.Provider>
      </ShortcutsProvider>
    </NextIntlClientProvider>
  );
}

afterEach(() => {
  cleanup();
  act(() => {
    setPlayerKeysSuppressed(false);
    setMiniPlayerBoxElement(null);
  });
});

describe("SPEC-CORE-198 I6: the player's context while detached", () => {
  it("SPEC-CORE-198: with focus outside the box the page's key acts and the player's does not", () => {
    const page = vi.fn();
    const player = vi.fn();
    render(tree(page, player));

    act(() => setPlayerKeysSuppressed(true));
    fireEvent.keyDown(document, { key: " " });

    expect(page).toHaveBeenCalledTimes(1);
    expect(player).not.toHaveBeenCalled();
  });

  it("SPEC-CORE-198: with focus inside the box the player's key acts", () => {
    const page = vi.fn();
    const player = vi.fn();
    render(tree(page, player));

    const box = document.createElement("div");
    box.tabIndex = 0;
    document.body.appendChild(box);
    act(() => {
      setPlayerKeysSuppressed(true);
      setMiniPlayerBoxElement(box);
      box.focus();
    });
    fireEvent.keyDown(document, { key: " " });

    expect(player).toHaveBeenCalledTimes(1);
    expect(page).not.toHaveBeenCalled();
    box.remove();
  });

  it("SPEC-CORE-198: the cheat sheet lists no player key while the box holds them", () => {
    render(tree(vi.fn(), vi.fn()));
    act(() => setPlayerKeysSuppressed(true));

    fireEvent.keyDown(document, { key: "?" });

    const sheet = screen.getByRole("dialog", { name: "Keyboard Shortcuts" });
    expect(sheet.textContent).toContain("Page space");
    expect(sheet.textContent).not.toContain("Player space");
  });
});
