import { describe, expect, it } from "vitest";
import {
  CHAT_PANEL_WIDTH,
  CHAT_WIDTH_DEFAULT,
  CHAT_WIDTH_MAX,
  CHAT_WIDTH_MIN,
  CHAT_WIDTH_WIDE,
  MUSIC_PANEL_WIDTH,
  SOUNDBOARD_PANEL_WIDTH,
  clampChatWidth,
  clampPanelWidth,
  isPanelWide,
  maxChatWidth,
  maxPanelWidth,
  toggleChatWidth,
  togglePanelWidth,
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

describe("music and soundboard panel width", () => {
  it("uses the same resize rules with their own defaults", () => {
    expect(clampPanelWidth(undefined, MUSIC_PANEL_WIDTH, 1280)).toBe(320);
    expect(clampPanelWidth(10, SOUNDBOARD_PANEL_WIDTH, 1280)).toBe(280);
    expect(clampPanelWidth(1000, SOUNDBOARD_PANEL_WIDTH, 1280)).toBe(640);
    expect(maxPanelWidth(MUSIC_PANEL_WIDTH, 720)).toBe(360);
    expect(maxPanelWidth(SOUNDBOARD_PANEL_WIDTH, 720)).toBe(360);
  });

  it("toggles between default and wide and reports the wide state", () => {
    expect(togglePanelWidth(320, MUSIC_PANEL_WIDTH, 1280)).toBe(520);
    expect(togglePanelWidth(520, MUSIC_PANEL_WIDTH, 1280)).toBe(320);
    expect(togglePanelWidth(300, SOUNDBOARD_PANEL_WIDTH, 1280)).toBe(520);
    expect(togglePanelWidth(520, SOUNDBOARD_PANEL_WIDTH, 1280)).toBe(300);
    expect(togglePanelWidth(300, SOUNDBOARD_PANEL_WIDTH, 720)).toBe(360);
    expect(isPanelWide(420, CHAT_PANEL_WIDTH)).toBe(true);
    expect(isPanelWide(419, CHAT_PANEL_WIDTH)).toBe(false);
    expect(isPanelWide(300, SOUNDBOARD_PANEL_WIDTH)).toBe(false);
    expect(isPanelWide(520, SOUNDBOARD_PANEL_WIDTH)).toBe(true);
  });
});
