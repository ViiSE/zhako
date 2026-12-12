import { describe, expect, it } from "vitest";
import {
  MAX_NAME_LENGTH,
  guestNameForUserId,
  initialsForName,
  normalizeDisplayName,
  peerNameFor,
  selfNameFor,
} from "./name";

describe("display name normalization", () => {
  it("trims and collapses whitespace", () => {
    expect(normalizeDisplayName("  Аня   Петрова \t")).toBe("Аня Петрова");
    expect(normalizeDisplayName("\n\nАня\u00a0Петрова\n")).toBe("Аня Петрова");
  });

  it("strips control and formatting characters", () => {
    expect(normalizeDisplayName("Аня\u0000\u0007Петрова")).toBe("Аня Петрова");
    expect(normalizeDisplayName("Аня\u200bПетрова")).toBe("Аня Петрова");
    expect(normalizeDisplayName("Аня\u202eПетрова")).toBe("Аня Петрова");
  });

  it("ignores non-strings and keeps empty names empty", () => {
    expect(normalizeDisplayName(null)).toBe("");
    expect(normalizeDisplayName(undefined)).toBe("");
    expect(normalizeDisplayName(42)).toBe("");
    expect(normalizeDisplayName("   ")).toBe("");
  });

  it("caps at MAX_NAME_LENGTH code points without splitting emoji", () => {
    expect(MAX_NAME_LENGTH).toBe(32);
    expect(normalizeDisplayName("a".repeat(64))).toHaveLength(MAX_NAME_LENGTH);
    expect(normalizeDisplayName("😀".repeat(40))).toBe("😀".repeat(MAX_NAME_LENGTH));
    expect(normalizeDisplayName(`${"a".repeat(MAX_NAME_LENGTH)} tail`)).toHaveLength(
      MAX_NAME_LENGTH,
    );
  });
});

describe("display name initials", () => {
  it("uses the first letters of two words", () => {
    expect(initialsForName("Аня Петрова")).toBe("АП");
    expect(initialsForName("  аня   петрова ")).toBe("АП");
  });

  it("uses one or two letters for a single word", () => {
    expect(initialsForName("Аня")).toBe("АН");
    expect(initialsForName("Я")).toBe("Я");
  });

  it("keeps emoji intact and handles empty input", () => {
    expect(initialsForName("😀😀")).toBe("😀😀");
    expect(initialsForName("")).toBe("");
    expect(initialsForName("   ")).toBe("");
  });
});

describe("peer names", () => {
  it("uses a nickname for remote peers", () => {
    expect(peerNameFor("abcdef123456", "Аня")).toEqual({ name: "Аня", initials: "АН" });
  });

  it("falls back to the guest label and short id", () => {
    expect(guestNameForUserId("abcdef123456")).toBe("Гость ABCD");
    expect(peerNameFor("abcdef123456", "")).toEqual({ name: "Гость ABCD", initials: "AB" });
    expect(peerNameFor("abcdef123456", "   ")).toEqual({
      name: "Гость ABCD",
      initials: "AB",
    });
  });

  it("keeps the self tile anonymous when the name is empty", () => {
    expect(selfNameFor("")).toEqual({ name: "Вы", initials: "ВЫ" });
    expect(selfNameFor("Аня")).toEqual({ name: "Аня", initials: "АН" });
  });
});
