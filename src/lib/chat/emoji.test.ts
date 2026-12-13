import { describe, expect, it } from "vitest";
import { insertEmoji, pushRecent, recentEntries } from "./emoji";
import { EMOJI, searchEmoji } from "./emoji-data";

describe("insertEmoji", () => {
  it("inserts at the caret", () => {
    expect(insertEmoji("hello world", 5, 5, "🙂", 100)).toEqual({
      text: "hello🙂 world",
      caret: 7,
    });
  });

  it("replaces a selection", () => {
    expect(insertEmoji("hello world", 6, 11, "🙂", 100)).toEqual({
      text: "hello 🙂",
      caret: 8,
    });
  });

  it("rejects insertion over the limit", () => {
    expect(insertEmoji("abc", 3, 3, "🙂", 3)).toBeNull();
  });

  it("counts code points, not UTF-16 units", () => {
    expect(insertEmoji("😀😀", 4, 4, "🙂", 3)).toEqual({
      text: "😀😀🙂",
      caret: 6,
    });
  });
});

describe("recent emoji", () => {
  it("moves an existing emoji to the front and dedupes", () => {
    expect(pushRecent(["🙂", "😀"], "😀")).toEqual(["😀", "🙂"]);
  });

  it("caps the list", () => {
    expect(pushRecent(["a", "b", "c"], "d", 2)).toEqual(["d", "a"]);
  });

  it("maps known chars back to entries", () => {
    const entries = recentEntries(["🙂", "missing"], EMOJI);
    expect(entries).toHaveLength(1);
    expect(entries[0].char).toBe("🙂");
  });
});

describe("emoji data", () => {
  it("contains at least 200 emoji and unique chars", () => {
    expect(EMOJI.length).toBeGreaterThanOrEqual(200);
    expect(new Set(EMOJI.map((entry) => entry.char)).size).toBe(EMOJI.length);
  });

  it("searches by English and Russian keywords", () => {
    expect(searchEmoji("parrot").some((entry) => entry.char === "🦜")).toBe(true);
    expect(searchEmoji("попугай").some((entry) => entry.char === "🦜")).toBe(true);
    expect(searchEmoji("zzzz").length).toBe(0);
  });
});
