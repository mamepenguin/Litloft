import { forwardRef, useEffect, type Ref } from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";

import type { MediaController } from "@/lib/mediaController";
import enMessages from "@/messages-core/en.json";

import { PlayerLayerProvider, PlayerSlot } from "..";
import { usePlayerLayerStore } from "../PlayerLayerContext";

const events: string[] = [];

function ThrowingPlayer(): null {
  throw new Error("the player could not render");
}

function WorkingPlayer({ label }: { label: string }) {
  useEffect(() => {
    events.push(`mount-${label}`);
    return () => {
      events.push(`unmount-${label}`);
    };
  }, [label]);
  return <div data-testid={`player-${label}`} />;
}

function withIntl(node: React.ReactNode) {
  return (
    <NextIntlClientProvider locale="en" messages={enMessages}>
      {node}
    </NextIntlClientProvider>
  );
}

afterEach(() => {
  cleanup();
  events.length = 0;
  vi.restoreAllMocks();
});

function playingController(): MediaController {
  return {
    seek: vi.fn(),
    play: vi.fn(),
    pause: vi.fn(),
    togglePlay: vi.fn(),
    toggleMute: vi.fn(),
    toggleFullscreen: vi.fn(),
    getCurrentTime: () => 4,
    getDuration: () => 100,
    isPaused: () => false,
    isMuted: () => false,
    getVolume: () => 1,
    setVolume: vi.fn(),
    getPlaybackRate: () => 1,
    setPlaybackRate: vi.fn(),
    getBufferedFraction: () => 0,
  };
}

function ReportController() {
  const store = usePlayerLayerStore();
  useEffect(() => {
    const session = store?.getSession();
    if (!session || session.api.controller) return;
    session.api.onMediaController(playingController());
  });
  return null;
}

const PlayerStub = forwardRef(function PlayerStub(
  _props: { onMediaController?: unknown; onEnded?: unknown; initialTime?: number },
  _ref: Ref<HTMLVideoElement>,
) {
  return <div data-testid="player" />;
});

function LayoutHarness({ show }: { show: boolean }) {
  return (
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <PlayerLayerProvider
        enabled
        route={{ pathname: "/drive/fixture", query: "file=v" }}
        navigate={() => {}}
        minimizeHref="/drive/fixture"
      >
        {show && (
          <PlayerSlot fileId="v" kind="video" title="Fixture title">
            <PlayerStub />
          </PlayerSlot>
        )}
        {show && <ReportController />}
      </PlayerLayerProvider>
    </NextIntlClientProvider>
  );
}

describe("SPEC-CORE-203 I4: the pointer mode the box is drawn for", () => {
  it("SPEC-CORE-203 I4 / §2: with no matchMedia the pointer is unknown, and the box takes the touch layout", () => {
    vi.useFakeTimers();
    try {
      const { rerender, container } = render(<LayoutHarness show />);
      rerender(<LayoutHarness show={false} />);
      act(() => {
        vi.advanceTimersByTime(1000);
      });

      const box = container.querySelector<HTMLElement>(
        '[data-mini-player-box="true"]',
      );
      expect(box, "the box is drawn").not.toBeNull();
      expect(box!.querySelector('[role="slider"]'), "no seek bar").toBeNull();
      expect(box!.textContent, "no title strip").not.toContain("Fixture title");
      expect(
        box!.querySelector(".bg-white\\/25"),
        "the display-only progress line",
      ).not.toBeNull();
      const labels = [...box!.querySelectorAll("button")].map((button) =>
        button.getAttribute("aria-label"),
      );
      expect(labels).toContain(enMessages.player.miniPlayerRestore);
      expect(labels).toContain(enMessages.player.miniPlayerClose);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("SPEC-CORE-194: the layer provider's element type", () => {
  it("SPEC-CORE-194: turning the layer off keeps the page mounted", () => {
    const mounts: string[] = [];

    function Shell() {
      useEffect(() => {
        mounts.push("mount");
        return () => {
          mounts.push("unmount");
        };
      }, []);
      return <div data-testid="shell" />;
    }

    function Page({ enabled }: { enabled: boolean }) {
      return (
        <PlayerLayerProvider enabled={enabled}>
          <Shell />
        </PlayerLayerProvider>
      );
    }

    const { rerender } = render(<Page enabled />);
    expect(mounts).toEqual(["mount"]);

    rerender(<Page enabled={false} />);
    expect(mounts).toEqual(["mount"]);
    expect(screen.getByTestId("shell")).toBeInTheDocument();
  });
});

describe("SPEC-CORE-194 I12: a player that throws while rendering", () => {
  it("SPEC-CORE-194 I12: leaves the page rendered, draws an error card over the slot, and the next file plays", () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});

    function Page({ file }: { file: "broken" | "next" }) {
      return withIntl(
        <PlayerLayerProvider>
          <div data-testid="page-content">the page</div>
          <PlayerSlot key={file}>
            {file === "broken" ? (
              <ThrowingPlayer />
            ) : (
              <WorkingPlayer label={file} />
            )}
          </PlayerSlot>
        </PlayerLayerProvider>,
      );
    }

    const { rerender } = render(<Page file="broken" />);

    expect(screen.getByTestId("page-content")).toBeInTheDocument();
    const card = screen.getByText(enMessages.player.loadFailed);
    expect(card.closest("[data-player-layer]")).not.toBeNull();
    expect(screen.queryByTestId("player-next")).not.toBeInTheDocument();

    rerender(<Page file="next" />);

    expect(screen.getByTestId("page-content")).toBeInTheDocument();
    expect(screen.getByTestId("player-next")).toBeInTheDocument();
    expect(screen.queryByText(enMessages.player.loadFailed)).not.toBeInTheDocument();
    expect(events).toEqual(["mount-next"]);
    quiet.mockRestore();
  });
});

describe("SPEC-CORE-194 I13: a second slot waits for the served one", () => {
  it("SPEC-CORE-194 I13: draws an empty box without a player, and starts its player only after the first is gone", () => {
    function Page({ first }: { first: boolean }) {
      return withIntl(
        <PlayerLayerProvider>
          {first && (
            <PlayerSlot>
              <WorkingPlayer label="a" />
            </PlayerSlot>
          )}
          <PlayerSlot>
            <WorkingPlayer label="b" />
          </PlayerSlot>
        </PlayerLayerProvider>,
      );
    }

    const { rerender, container } = render(<Page first />);

    expect(screen.getByTestId("player-a")).toBeInTheDocument();
    expect(screen.queryByTestId("player-b")).not.toBeInTheDocument();
    const slots = container.querySelectorAll<HTMLElement>("[data-player-slot]");
    expect(slots).toHaveLength(2);
    expect(slots[1].children).toHaveLength(0);
    expect(slots[1].style.aspectRatio).not.toBe("");
    expect(events).toEqual(["mount-a"]);

    rerender(<Page first={false} />);

    expect(screen.queryByTestId("player-a")).not.toBeInTheDocument();
    expect(screen.getByTestId("player-b")).toBeInTheDocument();
    expect(events).toEqual(["mount-a", "unmount-a", "mount-b"]);
  });
});

describe("SPEC-CORE-194 I11 / SPEC-CORE-128: the layer's reading-anchor id", () => {
  it("SPEC-CORE-194 I11: an attached session names the layer with its slot's id, so a hit on it resolves to the slot", () => {
    const { container } = render(
      withIntl(
        <PlayerLayerProvider>
          <PlayerSlot fileId="file-a" kind="video">
            <WorkingPlayer label="anchored" />
          </PlayerSlot>
        </PlayerLayerProvider>,
      ),
    );

    const layer = container.querySelector<HTMLElement>("[data-player-layer]");
    const slot = container.querySelector<HTMLElement>("[data-player-slot]");
    expect(layer).not.toBeNull();
    expect(slot).not.toBeNull();
    expect(layer!.getAttribute("data-player-layer")).toBe(
      slot!.getAttribute("data-player-slot"),
    );
    expect(layer!.getAttribute("data-player-file")).toBe("file-a");
  });
});
