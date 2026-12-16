import { describe, expect, it } from "vitest";
import {
  buildRecordSearchText,
  buildSnippet,
  normalizeSearchQuery,
  normalizeSearchText,
  splitHighlight,
} from "./search";

describe("search query normalization", () => {
  it("trims, lowercases and normalizes unicode", () => {
    expect(normalizeSearchQuery("  ПРиВеТ  ")).toBe("привет");
    expect(normalizeSearchQuery("Ёжик")).toBe("ёжик");
  });

  it("requires 2..200 code points and rejects control characters", () => {
    expect(normalizeSearchQuery("")).toBeNull();
    expect(normalizeSearchQuery(" a ")).toBeNull();
    expect(normalizeSearchQuery("аб")).toBe("аб");
    expect(normalizeSearchQuery("🦜🦜")).toBe("🦜🦜");
    expect(normalizeSearchQuery("x".repeat(200))).toBe("x".repeat(200));
    expect(normalizeSearchQuery("x".repeat(201))).toBeNull();
    expect(normalizeSearchQuery("abc\ndef")).toBeNull();
    expect(normalizeSearchQuery("abc\tdef")).toBeNull();
  });

  it("builds a normalized searchable field for text, author and attachment", () => {
    const value = buildRecordSearchText({
      text: "Привет Мир",
      name: "Аня",
      attachmentName: "Фото.PNG",
    });
    expect(value).toBe("привет мир\nаня\nфото.png");
    expect(normalizeSearchText("ЁЛКА")).toBe("ёлка");
  });
});

describe("search highlighting", () => {
  it("splits a field into plain and matched segments for every occurrence", () => {
    expect(splitHighlight("Аня и аня", "АНЯ")).toEqual([
      { text: "Аня", match: true },
      { text: " и ", match: false },
      { text: "аня", match: true },
    ]);
    expect(splitHighlight("hello", "xyz")).toEqual([{ text: "hello", match: false }]);
    expect(splitHighlight("", "hello")).toEqual([]);
  });

  it("never breaks emoji surrogate pairs", () => {
    const segments = splitHighlight("😀😀Привет", "привет");
    expect(segments).toEqual([
      { text: "😀😀", match: false },
      { text: "Привет", match: true },
    ]);
    expect(segments.map((segment) => segment.text).join("")).toBe("😀😀Привет");
  });
});

describe("search snippets", () => {
  it("returns a short snippet around the match with ellipsis", () => {
    const text = `${"а".repeat(80)} Совпадение ${"б".repeat(80)}`;
    const segments = buildSnippet(text, "совпадение", 10);
    expect(segments[0]).toEqual({ text: "…" + "а".repeat(9) + " ", match: false });
    expect(segments[1]).toEqual({ text: "Совпадение", match: true });
    expect(segments[2]).toEqual({ text: " " + "б".repeat(9) + "…", match: false });
  });

  it("returns the original text when there is no match", () => {
    expect(buildSnippet("hello", "world")).toEqual([{ text: "hello", match: false }]);
    expect(buildSnippet("", "hello")).toEqual([]);
  });
});
