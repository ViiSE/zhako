import { describe, expect, it } from "vitest";
import { CHAT_MAX_LENGTH, createChatWire, isValidChatWire, normalizeChatText } from "./chat";

describe("chat text", () => {
  it("trims and normalizes line endings", () => {
    expect(normalizeChatText("  привет\r\nмир  ")).toBe("привет\nмир");
  });

  it("removes control characters but keeps newline and tab", () => {
    expect(normalizeChatText("a\u0000b\u0007c\td\ne\u007f")).toBe("abc\td\ne");
  });

  it("limits the body by code points, not UTF-16 units", () => {
    const text = "🙂".repeat(CHAT_MAX_LENGTH + 5);
    const normalized = normalizeChatText(text);
    expect(Array.from(normalized)).toHaveLength(CHAT_MAX_LENGTH);
  });

  it("returns an empty string for non-string and blank input", () => {
    expect(normalizeChatText(undefined)).toBe("");
    expect(normalizeChatText(42)).toBe("");
    expect(normalizeChatText(" \n\t ")).toBe("");
  });
});

describe("chat wire", () => {
  it("creates a wire from non-empty text", () => {
    expect(createChatWire("  привет  ", 123, "id-1")).toEqual({
      id: "id-1",
      at: 123,
      text: "привет",
    });
  });

  it("rejects empty text", () => {
    expect(createChatWire("   ", 123, "id-1")).toBeNull();
  });

  it("accepts a valid wire", () => {
    expect(isValidChatWire({ id: "id-1", at: 123, text: "привет" })).toBe(true);
  });

  it("rejects malformed wires", () => {
    expect(isValidChatWire(null)).toBe(false);
    expect(isValidChatWire({ id: "", at: 123, text: "x" })).toBe(false);
    expect(isValidChatWire({ id: "id", at: 0, text: "x" })).toBe(false);
    expect(isValidChatWire({ id: "id", at: Number.NaN, text: "x" })).toBe(false);
    expect(isValidChatWire({ id: "id", at: 123, text: " \u0000 " })).toBe(false);
    expect(isValidChatWire({ id: "id", at: 123, text: 42 })).toBe(false);
  });

  it("accepts an attachment with empty text", () => {
    const attachment = {
      name: "cat.png",
      mime: "image/png" as const,
      size: 100,
      width: 10,
      height: 10,
      sha256: "a".repeat(64),
    };
    expect(createChatWire("", 123, "id-2", attachment)).toEqual({
      id: "id-2",
      at: 123,
      text: "",
      attachment,
    });
    expect(isValidChatWire({ id: "id-2", at: 123, text: "", attachment })).toBe(true);
    expect(createChatWire("", 123, "id-3", { ...attachment, size: 0 })).toBeNull();
  });
});
