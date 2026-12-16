/**
 * SPEC-CORE-207 step 3: a file item's thumbnail is drawn from the URL the
 * server built for it, and from the plain per-id URL only when it built none.
 */

import { describe, it, expect } from "vitest";

import { getThumbnailUrl, thumbnailSrc } from "../api";

// Only the two fields the helper reads; null and undefined stand for items
// from surfaces that do not fill the field.
const item = (id: string, thumbnail_url: string | null | undefined) =>
  ({ id, thumbnail_url }) as unknown as Parameters<typeof thumbnailSrc>[0];

describe("SPEC-CORE-207 thumbnailSrc", () => {
  it("SPEC-CORE-207 returns the item's versioned thumbnail_url unchanged", () => {
    expect(thumbnailSrc(item("f1", "/api/files/f1/thumbnail?v=abc123"))).toBe(
      "/api/files/f1/thumbnail?v=abc123",
    );
  });

  it("SPEC-CORE-207 returns any non-empty thumbnail_url as it is", () => {
    expect(thumbnailSrc(item("f1", "/api/files/f1/thumbnail"))).toBe("/api/files/f1/thumbnail");
  });

  it.each([
    ["an empty string", ""],
    ["null", null],
    ["absent", undefined],
  ])("SPEC-CORE-207 falls back to getThumbnailUrl(id) when thumbnail_url is %s", (_label, value) => {
    expect(thumbnailSrc(item("f9", value))).toBe(getThumbnailUrl("f9"));
  });
});
