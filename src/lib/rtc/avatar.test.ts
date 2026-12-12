import { describe, expect, it } from "vitest";
import { AVATAR_COLORS, avatarColor, avatarColorIndex } from "./avatar";

const INK = "#f4f5f7";

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((offset) => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

describe("avatar colour", () => {
  it("keeps a palette of 8-10 muted colours", () => {
    expect(AVATAR_COLORS.length).toBeGreaterThanOrEqual(8);
    expect(AVATAR_COLORS.length).toBeLessThanOrEqual(10);
    expect(new Set(AVATAR_COLORS).size).toBe(AVATAR_COLORS.length);
  });

  it("is stable for the same user id", () => {
    for (const userId of ["self", "abc123", "ABCD-EFGH", "user-42"]) {
      expect(avatarColorIndex(userId)).toBe(avatarColorIndex(userId));
      expect(avatarColor(userId)).toBe(avatarColor(userId));
    }
  });

  it("spreads different users across the palette", () => {
    const used = new Set(
      Array.from({ length: 100 }, (_, index) => avatarColorIndex(`peer-${index}`)),
    );
    expect(used.size).toBe(AVATAR_COLORS.length);
  });

  it("falls back to the first colour for an empty id", () => {
    expect(avatarColorIndex("")).toBe(0);
    expect(avatarColor("")).toBe(AVATAR_COLORS[0]);
  });

  it("keeps initials readable on every background", () => {
    for (const color of AVATAR_COLORS) {
      expect(contrast(color, INK)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
