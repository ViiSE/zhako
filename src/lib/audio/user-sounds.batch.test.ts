import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  normalizeSettingsValues,
  settings,
  type SoundFolder,
  type UserSoundRef,
} from "../stores/settings.svelte";

const { decodeMock, blobWriteMock, blobDeleteMock } = vi.hoisted(() => ({
  decodeMock: vi.fn(),
  blobWriteMock: vi.fn(),
  blobDeleteMock: vi.fn(),
}));

vi.mock("./sounds", () => ({
  sounds: { decode: decodeMock },
}));

vi.mock("../storage/files", () => ({
  storageAvailable: () => true,
  blobWrite: blobWriteMock,
  blobDelete: blobDeleteMock,
  blobRead: vi.fn(),
}));

import { importUserSounds } from "./user-sounds";

const folder: SoundFolder = { id: "f1", name: "Розыгрыш", createdAt: 1 };

function existing(hash: string, folderId: string | null, name = hash): UserSoundRef {
  return {
    path: `user-${hash}.wav`,
    name,
    hash,
    size: 10,
    addedAt: 1,
    folderId,
  };
}

function seed(sounds: UserSoundRef[] = [], folders: SoundFolder[] = []): void {
  settings.values = normalizeSettingsValues({
    soundboard: { sounds, folders, volume: 70 },
  } as never);
}

function wav(name: string, duration = 5, id = 1): File {
  return new File([new Uint8Array([duration, id])], name, { type: "audio/wav" });
}

describe("importUserSounds batch", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
    });
    decodeMock.mockReset();
    decodeMock.mockImplementation(async (buffer: ArrayBuffer) => {
      const duration = new Uint8Array(buffer)[0];
      return duration === 0 ? null : { duration };
    });
    blobWriteMock.mockReset();
    blobWriteMock.mockResolvedValue("ok");
    blobDeleteMock.mockReset();
    blobDeleteMock.mockResolvedValue(undefined);
    seed([existing("old", "f1", "old"), existing("root", null, "root")], [folder]);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("imports several files into the target folder in selection order", async () => {
    const result = await importUserSounds([wav("a.wav", 5, 1), wav("b.wav", 6, 2)], {
      folderId: "f1",
    });
    expect(result.added.map((item) => item.name)).toEqual(["a", "b"]);
    expect(result.skipped).toBe(0);
    expect(result.errors).toEqual([]);
    expect(result.added.every((item) => item.folderId === "f1")).toBe(true);
    expect(settings.values.soundboard.sounds.map((item) => item.name)).toEqual([
      "a",
      "b",
      "old",
      "root",
    ]);
    expect(blobWriteMock).toHaveBeenCalledTimes(2);
    expect(blobWriteMock.mock.calls[0][0]).toBe("user-sounds");
    expect(blobWriteMock.mock.calls[0][1]).toBe(`user-${result.added[0].hash.slice(0, 16)}.wav`);
  });

  it("treats an unknown folder as root and skips duplicate hashes", async () => {
    const first = await importUserSounds([wav("a.wav", 5, 1)], { folderId: "missing" });
    expect(first.added).toHaveLength(1);
    expect(first.added[0].folderId).toBeNull();
    expect(
      settings.values.soundboard.sounds.find((item) => item.hash === first.added[0].hash)?.folderId,
    ).toBeNull();

    const second = await importUserSounds([wav("a-copy.wav", 5, 1), wav("b.wav", 5, 2)], {
      folderId: null,
    });
    expect(second.added.map((item) => item.name)).toEqual(["b"]);
    expect(second.skipped).toBe(1);
    expect(settings.values.soundboard.sounds.map((item) => item.name)).toEqual([
      "old",
      "b",
      "a",
      "root",
    ]);
    expect(blobWriteMock).toHaveBeenCalledTimes(2);
  });

  it("keeps valid files when others fail validation", async () => {
    const tooBig = new File([new Uint8Array(5 * 1024 * 1024 + 1)], "big.wav", {
      type: "audio/wav",
    });
    const badType = new File([new Uint8Array([5, 3])], "text.wav", { type: "text/plain" });
    const tooLong = wav("long.wav", 31, 4);
    const badDecode = wav("broken.wav", 0, 5);
    const good = wav("good.wav", 5, 6);
    const result = await importUserSounds([tooBig, badType, tooLong, badDecode, good], {
      folderId: null,
    });
    expect(result.added.map((item) => item.name)).toEqual(["good"]);
    expect(result.errors).toEqual([
      { name: "big.wav", code: "size" },
      { name: "text.wav", code: "type" },
      { name: "long.wav", code: "duration" },
      { name: "broken.wav", code: "decode" },
    ]);
  });

  it("stops adding at the fifty sound limit", async () => {
    seed(
      Array.from({ length: 49 }, (_, index) => existing(`h${index}`, null, `n${index}`)),
      [],
    );
    const result = await importUserSounds([wav("one.wav", 5, 1), wav("two.wav", 5, 2)], {
      folderId: null,
    });
    expect(result.added).toHaveLength(1);
    expect(result.errors).toEqual([{ name: "two.wav", code: "limit" }]);
    expect(settings.values.soundboard.sounds).toHaveLength(50);
  });

  it("reports storage errors per file and continues", async () => {
    blobWriteMock.mockRejectedValueOnce(new Error("disk full"));
    const result = await importUserSounds([wav("a.wav", 5, 1), wav("b.wav", 5, 2)], {
      folderId: null,
    });
    expect(result.added.map((item) => item.name)).toEqual(["b"]);
    expect(result.errors).toEqual([{ name: "a.wav", code: "storage" }]);
    expect(
      settings.values.soundboard.sounds.filter(
        (item) => item.hash !== "old" && item.hash !== "root",
      ),
    ).toHaveLength(1);
  });
});
