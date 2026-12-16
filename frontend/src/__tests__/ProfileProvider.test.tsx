import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ProfileProvider, useProfile } from "../components/ProfileProvider";

function TestConsumer() {
  const { nickname, setNickname, clearNickname } = useProfile();
  return (
    <div>
      <span data-testid="nickname">{nickname ?? "none"}</span>
      <button onClick={() => setNickname("Alice")}>Set Alice</button>
      <button onClick={() => clearNickname()}>Clear</button>
    </div>
  );
}

describe("ProfileProvider", () => {
  beforeEach(() => {
    document.cookie = "lit_viewer=; path=/; max-age=0";
  });

  it("reads null when no cookie is set", () => {
    render(
      <ProfileProvider>
        <TestConsumer />
      </ProfileProvider>
    );
    expect(screen.getByTestId("nickname").textContent).toBe("none");
  });

  it("reads existing cookie value", () => {
    document.cookie = "lit_viewer=Bob; path=/; SameSite=Strict";
    render(
      <ProfileProvider>
        <TestConsumer />
      </ProfileProvider>
    );
    expect(screen.getByTestId("nickname").textContent).toBe("Bob");
  });

  it("sets nickname and writes cookie", () => {
    render(
      <ProfileProvider>
        <TestConsumer />
      </ProfileProvider>
    );

    fireEvent.click(screen.getByText("Set Alice"));
    expect(screen.getByTestId("nickname").textContent).toBe("Alice");
    expect(document.cookie).toContain("lit_viewer=Alice");
  });

  it("clears nickname and removes cookie", () => {
    document.cookie = "lit_viewer=Bob; path=/; SameSite=Strict";
    render(
      <ProfileProvider>
        <TestConsumer />
      </ProfileProvider>
    );

    expect(screen.getByTestId("nickname").textContent).toBe("Bob");
    fireEvent.click(screen.getByText("Clear"));
    expect(screen.getByTestId("nickname").textContent).toBe("none");
  });

  it("ignores empty string nicknames", () => {
    function SetEmpty() {
      const { setNickname, nickname } = useProfile();
      return (
        <div>
          <span data-testid="nick">{nickname ?? "none"}</span>
          <button onClick={() => setNickname("   ")}>Set empty</button>
        </div>
      );
    }

    render(
      <ProfileProvider>
        <SetEmpty />
      </ProfileProvider>
    );

    fireEvent.click(screen.getByText("Set empty"));
    expect(screen.getByTestId("nick").textContent).toBe("none");
  });

  it("provides default values outside of provider", () => {
    render(<TestConsumer />);
    expect(screen.getByTestId("nickname").textContent).toBe("none");
  });

  it("reports known false until the mount effect has read the cookie, then true", () => {
    const seen: boolean[] = [];
    function KnownProbe() {
      const { known } = useProfile();
      seen.push(known);
      return <span data-testid="known">{String(known)}</span>;
    }
    render(
      <ProfileProvider>
        <KnownProbe />
      </ProfileProvider>
    );
    expect(seen[0]).toBe(false);
    expect(seen.at(-1)).toBe(true);
    expect(screen.getByTestId("known").textContent).toBe("true");
  });

  it("keeps known true after setNickname and clearNickname", () => {
    function KnownActions() {
      const { nickname, known, setNickname, clearNickname } = useProfile();
      return (
        <div>
          <span data-testid="known">{String(known)}</span>
          <span data-testid="nickname">{nickname ?? "none"}</span>
          <button onClick={() => setNickname("Alice")}>Set</button>
          <button onClick={() => clearNickname()}>Clear</button>
        </div>
      );
    }
    render(
      <ProfileProvider>
        <KnownActions />
      </ProfileProvider>
    );
    expect(screen.getByTestId("known").textContent).toBe("true");
    fireEvent.click(screen.getByText("Set"));
    expect(screen.getByTestId("known").textContent).toBe("true");
    expect(screen.getByTestId("nickname").textContent).toBe("Alice");
    fireEvent.click(screen.getByText("Clear"));
    expect(screen.getByTestId("known").textContent).toBe("true");
    expect(screen.getByTestId("nickname").textContent).toBe("none");
  });

  it("defaults known to true outside a provider", () => {
    function DefaultProbe() {
      const { known } = useProfile();
      return <span data-testid="known">{String(known)}</span>;
    }
    render(<DefaultProbe />);
    expect(screen.getByTestId("known").textContent).toBe("true");
  });

  it("decodes URL-encoded cookie values", () => {
    document.cookie = "lit_viewer=%E5%A4%AA%E9%83%8E; path=/; SameSite=Strict";
    render(
      <ProfileProvider>
        <TestConsumer />
      </ProfileProvider>
    );
    expect(screen.getByTestId("nickname").textContent).toBe("\u592A\u90CE");
  });
});
