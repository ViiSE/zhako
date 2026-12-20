import {
  MAX_FOLDER_NAME,
  MAX_SOUND_FOLDERS,
  normalizeFolderName,
  type SoundFolder,
  type UserSoundRef,
} from "../stores/settings.svelte";
import { normalizeSearchQuery, normalizeSearchText } from "../chat/search";

export type FolderErrorCode = "empty" | "duplicate" | "limit" | "missing";
export type SoundPlacement = "before" | "after";

export type FolderResult =
  { ok: true; folders: SoundFolder[]; folder: SoundFolder } | { ok: false; code: FolderErrorCode };

function folderNameKey(name: string): string {
  return normalizeFolderName(name).toLowerCase();
}

function uniqueId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `folder-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createFolder(
  folders: SoundFolder[],
  rawName: string,
  options: { id?: string; createdAt?: number } = {},
): FolderResult {
  const name = normalizeFolderName(rawName);
  if (!name) return { ok: false, code: "empty" };
  if (folders.length >= MAX_SOUND_FOLDERS) return { ok: false, code: "limit" };
  const key = folderNameKey(name);
  if (folders.some((folder) => folderNameKey(folder.name) === key)) {
    return { ok: false, code: "duplicate" };
  }
  const folder: SoundFolder = {
    id: options.id ?? uniqueId(),
    name,
    createdAt: options.createdAt ?? Date.now(),
  };
  return { ok: true, folders: [...folders, folder], folder };
}

export function renameFolder(folders: SoundFolder[], id: string, rawName: string): FolderResult {
  const index = folders.findIndex((folder) => folder.id === id);
  if (index < 0) return { ok: false, code: "missing" };
  const name = normalizeFolderName(rawName);
  if (!name) return { ok: false, code: "empty" };
  const key = folderNameKey(name);
  if (folders.some((folder) => folder.id !== id && folderNameKey(folder.name) === key)) {
    return { ok: false, code: "duplicate" };
  }
  const folder: SoundFolder = { ...folders[index], name };
  const next = folders.slice();
  next[index] = folder;
  return { ok: true, folders: next, folder };
}

export function deleteFolder(
  folders: SoundFolder[],
  sounds: UserSoundRef[],
  id: string,
): { folders: SoundFolder[]; sounds: UserSoundRef[] } {
  if (!folders.some((folder) => folder.id === id)) {
    return { folders: folders.slice(), sounds: sounds.slice() };
  }
  return {
    folders: folders.filter((folder) => folder.id !== id),
    sounds: sounds.map((sound) => (sound.folderId === id ? { ...sound, folderId: null } : sound)),
  };
}

export function soundsInFolder(sounds: UserSoundRef[], folderId: string | null): UserSoundRef[] {
  return sounds.filter((sound) => sound.folderId === folderId);
}

/** Moves a sound into a folder (or the root) at the top of that folder's group. */
export function moveSoundToFolder(
  sounds: UserSoundRef[],
  hash: string,
  folderId: string | null,
): UserSoundRef[] {
  const active = sounds.find((sound) => sound.hash === hash);
  if (!active) return sounds.slice();
  const next = sounds.slice();
  next.splice(next.indexOf(active), 1);
  const moved = { ...active, folderId };
  const firstIndex = next.findIndex((sound) => sound.folderId === folderId);
  if (firstIndex >= 0) next.splice(firstIndex, 0, moved);
  else next.push(moved);
  return next;
}

function insertRelative(
  sounds: UserSoundRef[],
  active: UserSoundRef,
  targetHash: string,
): UserSoundRef[] {
  return sounds.map((sound) => {
    if (sound.hash !== active.hash) return sound;
    const target = sounds.find((entry) => entry.hash === targetHash);
    return target ? { ...sound, folderId: target.folderId } : sound;
  });
}

/** Reorders a sound next to another one. Works on the filtered list too. */
export function reorderSound(
  sounds: UserSoundRef[],
  activeHash: string,
  targetHash: string,
  placement: SoundPlacement,
): UserSoundRef[] {
  if (activeHash === targetHash) return sounds.slice();
  const active = sounds.find((sound) => sound.hash === activeHash);
  if (!active || !sounds.some((sound) => sound.hash === targetHash)) return sounds.slice();
  const next = sounds.slice();
  next.splice(next.indexOf(active), 1);
  const targetIndex = next.findIndex((sound) => sound.hash === targetHash);
  if (targetIndex < 0) return sounds.slice();
  next.splice(placement === "before" ? targetIndex : targetIndex + 1, 0, active);
  return next;
}

/**
 * Drops a sound onto another sound row. In the normal view this also moves the
 * sound into the target's folder; in search results folderId is unchanged.
 */
export function moveSoundNextTo(
  sounds: UserSoundRef[],
  activeHash: string,
  targetHash: string,
  placement: SoundPlacement,
  options: { changeFolder?: boolean } = {},
): UserSoundRef[] {
  if (activeHash === targetHash) return sounds.slice();
  const target = sounds.find((sound) => sound.hash === targetHash);
  const active = sounds.find((sound) => sound.hash === activeHash);
  if (!active || !target) return sounds.slice();
  const changeFolder = options.changeFolder ?? true;
  if (!changeFolder) return reorderSound(sounds, activeHash, targetHash, placement);
  const reordered = reorderSound(sounds, activeHash, targetHash, placement);
  return insertRelative(reordered, active, targetHash);
}

/** Filters sounds by name across all folders; null when the query is too short. */
export function filterSounds(sounds: UserSoundRef[], query: string): UserSoundRef[] | null {
  const normalized = normalizeSearchQuery(query);
  if (!normalized) return null;
  return sounds.filter((sound) => normalizeSearchText(sound.name).includes(normalized));
}

/** Adds a newly imported sound to the top of its folder group. */
export function addSoundToFolder(
  sounds: UserSoundRef[],
  sound: UserSoundRef,
  offset = 0,
): UserSoundRef[] {
  const next = sounds.slice();
  const firstIndex = next.findIndex((entry) => entry.folderId === sound.folderId);
  if (firstIndex >= 0) next.splice(firstIndex + offset, 0, sound);
  else next.push(sound);
  return next;
}

export { MAX_FOLDER_NAME, MAX_SOUND_FOLDERS };
