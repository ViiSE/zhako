import { describe, expect, it } from "vitest";
import {
  CHAT_WIDTH_DEFAULT,
  CHAT_WIDTH_MAX,
  CHAT_WIDTH_MIN,
  CHAT_WIDTH_WIDE,
  clampChatWidth,
  maxChatWidth,
  toggleChatWidth,
} from "./panel-width";

describe("chat panel width", () => {
  it("clamps to the desktop bounds", () => {
    expect(clampChatWidth(100, 1280)).toBe(CHAT_WIDTH_MIN);
    expect(clampChatWidth(1000, 1280)).toBe(CHAT_WIDTH_MAX);
    expect(clampChatWidth("420", 1280)).toBe(420);
    expect(clampChatWidth(Number.NaN, 1280)).toBe(CHAT_WIDTH_DEFAULT);
  });

  it("keeps room for the participant grid", () => {
    expect(maxChatWidth(720)).toBe(360);
    expect(maxChatWidth(1000)).toBe(640);
    expect(maxChatWidth(500)).toBe(CHAT_WIDTH_MIN);
  });

  it("toggles between default and wide", () => {
    expect(toggleChatWidth(CHAT_WIDTH_DEFAULT, 1280)).toBe(CHAT_WIDTH_WIDE);
    expect(toggleChatWidth(CHAT_WIDTH_WIDE, 1280)).toBe(CHAT_WIDTH_DEFAULT);
    expect(toggleChatWidth(CHAT_WIDTH_DEFAULT, 720)).toBe(360);
    expect(toggleChatWidth(CHAT_WIDTH_WIDE, 720)).toBe(CHAT_WIDTH_DEFAULT);
  });
});
