import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";

import { usePlayerLayerStore } from "@/components/player/layer/PlayerLayerContext";
import { installShellStub } from "@/test/shellStub";

import { AppShell } from "../AppShell";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("../CurrentDriveProvider", () => ({
  useCurrentDrive: () => null,
}));

vi.mock("../ProfileProvider", () => ({
  useProfile: () => ({ nickname: null }),
}));

vi.mock("../Sidebar", () => ({ Sidebar: () => null }));
vi.mock("../GlobalSearch", () => ({ GlobalSearch: () => null }));
vi.mock("../AddonSlot", () => ({ AddonSlot: () => null }));

vi.mock("@/lib/api", () => ({
  getDrives: vi.fn().mockResolvedValue([]),
  createTextFile: vi.fn(),
}));

function LayerProbe() {
  const store = usePlayerLayerStore();
  return <span data-testid="layer">{store ? "enabled" : "disabled"}</span>;
}

describe("SPEC-CORE-202 step 1: the layer in a shell", () => {
  afterEach(() => {
    cleanup();
  });

  it("SPEC-CORE-202 step 1: a version-5 shell has the player layer on the first client render", () => {
    const shell = installShellStub(5);
    const { getByTestId } = render(
      <AppShell>
        <LayerProbe />
      </AppShell>,
    );

    expect(getByTestId("layer").textContent).toBe("enabled");
    shell.remove();
  });

  it("SPEC-CORE-202 I10: a version-4 shell keeps the layer off, as before", () => {
    const shell = installShellStub(4);
    const { getByTestId } = render(
      <AppShell>
        <LayerProbe />
      </AppShell>,
    );

    expect(getByTestId("layer").textContent).toBe("disabled");
    shell.remove();
  });
});
