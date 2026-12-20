import { describe, expect, it } from "vitest";
import {
  DEFAULT_SOUND_SETTINGS,
  MAX_MUSIC_FILE_BYTES,
  normalizeFolders,
  normalizeMusic,
  normalizeRecentEmoji,
  normalizeRooms,
  normalizeSettingsValues,
  normalizeSoundboard,
  normalizeSoundSettings,
  normalizeUserSounds,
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

describe("music library normalization", () => {
  const valid = {
    path: "track-0123456789abcdef.mp3",
    name: "  Evening  Theme  ",
    hash: "h1",
    size: 1024,
    addedAt: 10,
    duration: 120,
  };

  it("keeps safe unique tracks and normalizes fields", () => {
    const value = normalizeMusic({
      tracks: [
        valid,
        { ...valid, name: "duplicate" },
        { ...valid, path: "../evil.mp3", hash: "h2" },
        { ...valid, path: "track-2.ogg", hash: "", name: "empty hash" },
        { ...valid, path: "track-3.ogg", hash: "h3", name: "Third", size: 0 },
      ],
      volume: 150,
      sort: "name",
      lastHash: "h1",
    });
    expect(value.tracks).toEqual([
      {
        path: valid.path,
        name: "Evening Theme",
        hash: "h1",
        size: 1024,
        addedAt: 10,
        duration: 120,
      },
    ]);
    expect(value.volume).toBe(100);
    expect(value.sort).toBe("name");
    expect(value.lastHash).toBe("h1");
  });

  it("resets unknown sort and missing last track", () => {
    const value = normalizeMusic({ tracks: [], sort: "weird", lastHash: "gone", volume: -5 });
    expect(value.sort).toBe("date");
    expect(value.lastHash).toBe("");
    expect(value.volume).toBe(0);
  });

  it("rejects oversized tracks, trims long names and caps the library", () => {
    const oversized = {
      ...valid,
      path: "track-big.mp3",
      hash: "big",
      size: MAX_MUSIC_FILE_BYTES + 1,
    };
    const many = Array.from({ length: 205 }, (_, index) => ({
      ...valid,
      path: `track-${index}.mp3`,
      hash: `h-${index}`,
      name: `Track ${index}`,
    }));
    const value = normalizeMusic({
      tracks: [
        oversized,
        { ...valid, path: "track-long.mp3", hash: "long", name: "x".repeat(120) },
        ...many,
      ],
    });

    expect(value.tracks).toHaveLength(200);
    expect(value.tracks.some((track) => track.hash === "big")).toBe(false);
    expect(value.tracks.find((track) => track.hash === "long")?.name).toHaveLength(80);
  });
});

describe("side panel widths", () => {
  it("defaults and clamps music and soundboard panel widths", () => {
    const defaults = normalizeSettingsValues({});
    expect(defaults.chatWidth).toBe(320);
    expect(defaults.musicWidth).toBe(320);
    expect(defaults.soundboardWidth).toBe(300);

    const narrow = normalizeSettingsValues({ musicWidth: 50, soundboardWidth: 5000 });
    expect(narrow.musicWidth).toBe(280);
    expect(narrow.soundboardWidth).toBe(640);

    const invalid = normalizeSettingsValues({ musicWidth: "wide" as never, soundboardWidth: NaN });
    expect(invalid.musicWidth).toBe(320);
    expect(invalid.soundboardWidth).toBe(300);
  });
});

describe("soundboard folders and sound organization", () => {
  const baseSound = {
    path: "user-abc.wav",
    name: "Барабаны",
    hash: "abc",
    size: 100,
    addedAt: 1,
  };

  it("migrates old soundboard settings without folders and folderId", () => {
    const value = normalizeSettingsValues({
      soundboard: { sounds: [baseSound], volume: 55 } as never,
    });
    expect(value.soundboard.volume).toBe(55);
    expect(value.soundboard.folders).toEqual([]);
    expect(value.soundboard.sounds).toEqual([{ ...baseSound, folderId: null }]);
  });

  it("normalizes folders, names, limits and duplicates", () => {
    const folders = normalizeFolders([
      { id: "a", name: "  Розыгрыш  ", createdAt: 5 },
      { id: "b", name: "розыгрыш", createdAt: 5 },
      { id: "c", name: "  Веселье\n", createdAt: -10 },
      { id: "", name: "Пусто", createdAt: 1 },
      { id: "d", name: "   ", createdAt: 1 },
      { id: "e", name: "😀".repeat(40), createdAt: "x" },
      { id: "a", name: "Дубль id", createdAt: 1 },
    ]);
    expect(folders).toEqual([
      { id: "a", name: "Розыгрыш", createdAt: 5 },
      { id: "c", name: "Веселье", createdAt: 0 },
      { id: "e", name: "😀".repeat(32), createdAt: 0 },
    ]);

    const many = Array.from({ length: 35 }, (_, index) => ({
      id: `f${index}`,
      name: `Папка ${index}`,
      createdAt: index,
    }));
    expect(normalizeFolders(many)).toHaveLength(30);
  });

  it("resets unknown folderId and keeps array order", () => {
    const sounds = normalizeSoundboard({
      folders: [{ id: "a", name: "Папка", createdAt: 1 }],
      volume: 70,
      sounds: [
        { ...baseSound, hash: "h1", folderId: "a" },
        { ...baseSound, hash: "h2", folderId: "missing" },
        { ...baseSound, hash: "h1", folderId: null },
        { ...baseSound, hash: "h3", folderId: "a" },
      ],
    });
    expect(sounds.sounds.map((sound) => sound.hash)).toEqual(["h1", "h2", "h3"]);
    expect(sounds.sounds.map((sound) => sound.folderId)).toEqual(["a", null, "a"]);
  });

  it("caps sounds at fifty and preserves defaults", () => {
    const many = Array.from({ length: 55 }, (_, index) => ({
      ...baseSound,
      path: `user-${index}.wav`,
      hash: `h${index}`,
      folderId: null,
    }));
    const parsed = normalizeUserSounds(many);
    expect(parsed).toHaveLength(50);
    expect(parsed[0].hash).toBe("h0");
    expect(parsed[49].hash).toBe("h49");

    const defaults = normalizeSoundboard(undefined);
    expect(defaults).toEqual({ sounds: [], folders: [], volume: 70 });
  });
});
