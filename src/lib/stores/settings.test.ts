import { describe, expect, it } from "vitest";
import {
  DEFAULT_SOUND_SETTINGS,
  normalizeRecentEmoji,
  normalizeRooms,
  normalizeSettingsValues,
  normalizeSoundSettings,
} from "./settings.svelte";

describe("settings migration", () => {
  it("fills new sections for an old settings object", () => {
    const value = normalizeSettingsValues({
      inputId: "mic",
      outputId: "speaker",
      pttShortcut: "Ctrl+Shift+Space",
      lastCode: "ABCD",
      noiseMode: "off",
      displayName: "  Аня  ",
    });

    expect(value.schemaVersion).toBe(2);
    expect(value.inputId).toBe("mic");
    expect(value.displayName).toBe("Аня");
    expect(value.sounds).toEqual(DEFAULT_SOUND_SETTINGS);
    expect(value.emoji.recent).toEqual([]);
    expect(value.rooms).toEqual([]);
    expect(value.history.enabled).toBe(true);
    expect(value.links.openExternal).toBe(true);
  });

  it("survives corrupt/missing sections", () => {
    const value = normalizeSettingsValues({
      sounds: null as never,
      emoji: { recent: "no" } as never,
      rooms: [{ bad: true }] as never,
      history: { enabled: "yes", retentionDays: -5 } as never,
      avatar: { path: 42 } as never,
      links: { openExternal: "no" } as never,
    });

    expect(value.sounds).toEqual(DEFAULT_SOUND_SETTINGS);
    expect(value.emoji.recent).toEqual([]);
    expect(value.rooms).toEqual([]);
    expect(value.history).toEqual({
      enabled: true,
      retentionDays: 30,
      maxBytes: 50 * 1024 * 1024,
    });
    expect(value.avatar).toEqual({ path: "", hash: "" });
    expect(value.links.openExternal).toBe(true);
  });
});

describe("sound settings normalization", () => {
  it("clamps volume and keeps known booleans", () => {
    expect(normalizeSoundSettings({ masterVolume: 150, enabled: false })).toEqual({
      ...DEFAULT_SOUND_SETTINGS,
      masterVolume: 100,
      enabled: false,
    });
    expect(normalizeSoundSettings({ masterVolume: -5 }).masterVolume).toBe(0);
  });

  it("rejects wrong types", () => {
    expect(normalizeSoundSettings("loud")).toEqual(DEFAULT_SOUND_SETTINGS);
  });
});

describe("emoji and room normalization", () => {
  it("deduplicates recent emoji and caps the list", () => {
    const emoji = Array.from({ length: 40 }, (_, index) => String.fromCodePoint(0x1f600 + index));
    const normalized = normalizeRecentEmoji([...emoji, ...emoji]);
    expect(normalized).toHaveLength(32);
    expect(new Set(normalized).size).toBe(32);
  });

  it("drops malformed room entries and keeps valid ones", () => {
    const rooms = normalizeRooms([
      { roomId: "abc", code: "ABCD", name: "Дом", lastJoinedAt: 1 },
      { roomId: "bad", code: 1, name: "x", lastJoinedAt: 1 },
      null,
    ]);
    expect(rooms).toEqual([{ roomId: "abc", code: "ABCD", name: "Дом", lastJoinedAt: 1 }]);
  });
});

describe("custom sound normalization", () => {
  it("keeps only safe refs for known cues", () => {
    const value = normalizeSoundSettings({
      custom: {
        chat: { path: "chat-abc.mp3", hash: "abc", name: "one.mp3" },
        join: { path: "../evil.mp3", hash: "abc", name: "evil.mp3" },
        leave: { path: "leave.mp3", hash: "", name: "empty.mp3" },
        nope: { path: "x.mp3", hash: "a", name: "x.mp3" },
      },
    });
    expect(value.custom.chat?.path).toBe("chat-abc.mp3");
    expect(value.custom.join).toBeUndefined();
    expect(value.custom.leave).toBeUndefined();
    expect(Object.keys(value.custom)).toEqual(["chat"]);
  });
});
