import { describe, expect, it } from "vitest";
import type { SoundFolder, UserSoundRef } from "../stores/settings.svelte";
import {
  addSoundToFolder,
  createFolder,
  deleteFolder,
  filterSounds,
  moveSoundNextTo,
  moveSoundToFolder,
  renameFolder,
  reorderSound,
  soundsInFolder,
} from "./soundboard-organize";

function sound(hash: string, folderId: string | null, name = hash): UserSoundRef {
  return {
    path: `user-${hash}.wav`,
    name,
    hash,
    size: 100,
    addedAt: 1,
    folderId,
  };
}

const folderA: SoundFolder = { id: "a", name: "Розыгрыш", createdAt: 1 };
const folderB: SoundFolder = { id: "b", name: "Веселье", createdAt: 2 };

describe("soundboard folders", () => {
  it("creates folders with trimmed unique names and validates limits", () => {
    const first = createFolder([folderA], "  Веселье  ", { id: "b", createdAt: 2 });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.folder).toEqual(folderB);
    expect(first.folders).toHaveLength(2);

    expect(createFolder([folderA], "  розыгрыш ", { id: "x" })).toEqual({
      ok: false,
      code: "duplicate",
    });
    expect(createFolder([], "   ")).toEqual({ ok: false, code: "empty" });
    expect(createFolder([], "😀".repeat(40)).ok).toBe(true);
    const long = createFolder([], "😀".repeat(40));
    if (long.ok) expect(Array.from(long.folder.name)).toHaveLength(32);

    const full = Array.from({ length: 30 }, (_, index) => ({
      id: `f${index}`,
      name: `Папка ${index}`,
      createdAt: index,
    }));
    expect(createFolder(full, "Лишняя")).toEqual({ ok: false, code: "limit" });
  });

  it("renames folders and checks duplicates", () => {
    const renamed = renameFolder([folderA, folderB], "a", "Новое имя");
    expect(renamed.ok).toBe(true);
    if (renamed.ok) {
      expect(renamed.folders[0].name).toBe("Новое имя");
      expect(renamed.folders[1]).toEqual(folderB);
    }
    expect(renameFolder([folderA, folderB], "a", "веселье")).toEqual({
      ok: false,
      code: "duplicate",
    });
    expect(renameFolder([folderA], "missing", "Имя")).toEqual({ ok: false, code: "missing" });
  });

  it("deletes folders without losing sounds", () => {
    const result = deleteFolder([folderA, folderB], [sound("x", "a"), sound("y", "b")], "a");
    expect(result.folders).toEqual([folderB]);
    expect(result.sounds).toEqual([sound("x", null), sound("y", "b")]);
  });
});

describe("soundboard ordering", () => {
  const list = [sound("1", null), sound("2", "a"), sound("3", "a"), sound("4", null)];

  it("reorders before/after and ignores invalid requests", () => {
    expect(reorderSound(list, "1", "3", "after").map((item) => item.hash)).toEqual([
      "2",
      "3",
      "1",
      "4",
    ]);
    expect(reorderSound(list, "4", "1", "before").map((item) => item.hash)).toEqual([
      "4",
      "1",
      "2",
      "3",
    ]);
    expect(reorderSound(list, "1", "1", "before")).toEqual(list);
    expect(reorderSound(list, "missing", "3", "before")).toEqual(list);
    expect(reorderSound(list, "1", "missing", "after")).toEqual(list);
  });

  it("moves sounds into folders and to the top of a group", () => {
    const next = moveSoundToFolder(list, "4", "a");
    expect(next.map((item) => item.hash)).toEqual(["1", "4", "2", "3"]);
    expect(next.find((item) => item.hash === "4")?.folderId).toBe("a");
    expect(next.find((item) => item.hash === "4")?.name).toBe("4");
    const root = moveSoundToFolder(next, "2", null);
    expect(root.map((item) => item.hash)).toEqual(["2", "1", "4", "3"]);
    expect(root.find((item) => item.hash === "2")?.folderId).toBeNull();
    expect(moveSoundToFolder(list, "missing", "a")).toEqual(list);
  });

  it("moves next to a target sound, optionally changing its folder", () => {
    const moved = moveSoundNextTo(list, "1", "3", "after");
    expect(moved.map((item) => item.hash)).toEqual(["2", "3", "1", "4"]);
    expect(moved.find((item) => item.hash === "1")?.folderId).toBe("a");

    const searchMove = moveSoundNextTo(list, "1", "3", "before", { changeFolder: false });
    expect(searchMove.map((item) => item.hash)).toEqual(["2", "1", "3", "4"]);
    expect(searchMove.find((item) => item.hash === "1")?.folderId).toBeNull();
  });

  it("groups sounds and inserts new sounds at the top of a folder", () => {
    expect(soundsInFolder(list, "a").map((item) => item.hash)).toEqual(["2", "3"]);
    expect(soundsInFolder(list, null).map((item) => item.hash)).toEqual(["1", "4"]);
    const added = addSoundToFolder(list, sound("5", "a"), 0);
    expect(added.map((item) => item.hash)).toEqual(["1", "5", "2", "3", "4"]);
    const second = addSoundToFolder(added, sound("6", "a"), 1);
    expect(second.map((item) => item.hash)).toEqual(["1", "5", "6", "2", "3", "4"]);
    const emptyFolder = addSoundToFolder(list, sound("7", "b"), 0);
    expect(emptyFolder.map((item) => item.hash)).toEqual(["1", "2", "3", "4", "7"]);
  });
});

describe("soundboard search filter", () => {
  const list = [
    sound("1", "a", "Барабаны"),
    sound("2", null, "Drum Roll"),
    sound("3", "b", "барабанный бой"),
    sound("4", "a", "🦜🦜 Попугай"),
  ];

  it("requires at least two characters", () => {
    expect(filterSounds(list, "")).toBeNull();
    expect(filterSounds(list, "б")).toBeNull();
    expect(filterSounds(list, "   б  ")).toBeNull();
  });

  it("searches across folders without changing order or folderId", () => {
    const hashes = (query: string) => (filterSounds(list, query) ?? []).map((item) => item.hash);
    expect(hashes("БАРАБ")).toEqual(["1", "3"]);
    expect(hashes("drum")).toEqual(["2"]);
    expect(hashes("попуг")).toEqual(["4"]);
    expect(hashes("🦜🦜")).toEqual(["4"]);
    expect(hashes("нет")).toEqual([]);
    expect(list.map((item) => item.folderId)).toEqual(["a", null, "b", "a"]);
  });
});
