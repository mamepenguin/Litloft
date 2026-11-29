import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

interface Sample {
  type?: string;
  loadId?: string;
  box?: unknown;
  hidden?: unknown;
}

const contract = JSON.parse(
  readFileSync(join(__dirname, "fixtures", "shell-contract.json"), "utf-8"),
) as {
  version: number;
  commands: Record<string, Sample>;
  reports: Record<string, Sample>;
};

const samples = (): Sample[] => [
  ...Object.values(contract.commands),
  ...Object.values(contract.reports),
];

const boxes = (): Sample[] => samples().filter((s) => s.type === "media.box");

describe("SPEC-CORE-202 §4: the shared shell contract's mini player", () => {
  it("SPEC-CORE-202 §4: is version 5, so the page may use the layer in the shell", () => {
    expect(contract.version).toBeGreaterThanOrEqual(5);
  });

  it("SPEC-CORE-202 §4: spells the box, and its removal, as the page sends them", () => {
    const withBox = boxes().filter((s) => s.box !== null && typeof s.box === "object");
    const withoutBox = boxes().filter((s) => s.box === null);

    expect(withBox, "a sample of media.box carrying a box").toHaveLength(1);
    expect(withBox[0]).toMatchObject({
      type: "media.box",
      loadId: expect.any(String),
      hidden: false,
      box: {
        width: expect.any(Number),
        height: expect.any(Number),
        right: expect.any(Number),
        bottom: expect.any(Number),
      },
    });
    expect(withoutBox, "a sample of media.box carrying null").toHaveLength(1);
    expect(withoutBox[0]).toMatchObject({
      type: "media.box",
      loadId: expect.any(String),
      box: null,
      hidden: false,
    });
  });

  it.each(["box.tap", "box.close"])(
    "SPEC-CORE-202 §4: spells the app's %s with a loadId",
    (type) => {
      const sample = samples().find((s) => s.type === type);
      expect(sample, type).toMatchObject({ type, loadId: expect.any(String) });
    },
  );
});
