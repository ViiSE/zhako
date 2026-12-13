import { settings, type UserSoundRef } from "../stores/settings.svelte";
import { blobDelete, blobRead, blobWrite, storageAvailable } from "../storage/files";
import { sounds } from "./sounds";

export const MAX_USER_SOUND_BYTES = 5 * 1024 * 1024;
export const MAX_USER_SOUND_SECONDS = 30;
export const MAX_USER_SOUNDS = 50;

export type UserSoundErrorCode =
  "unsupported" | "size" | "type" | "decode" | "duration" | "storage";

export class UserSoundError extends Error {
  readonly code: UserSoundErrorCode;

  constructor(code: UserSoundErrorCode, message: string) {
    super(message);
    this.name = "UserSoundError";
    this.code = code;
  }
}

const EXTENSIONS: Record<string, string> = {
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/ogg": "ogg",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/wave": "wav",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/aac": "aac",
  "audio/flac": "flac",
  "audio/webm": "webm",
};

const KNOWN_EXTENSIONS = new Set(["mp3", "ogg", "oga", "wav", "m4a", "aac", "flac", "webm"]);
const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

function extensionFor(file: File, name: string): string {
  const fromName = name.split(".").pop()?.toLowerCase() ?? "";
  if (KNOWN_EXTENSIONS.has(fromName)) return fromName === "oga" ? "ogg" : fromName;
  return EXTENSIONS[file.type] ?? "bin";
}

function displayName(file: File): string {
  const base = file.name.replace(/\.[^.]+$/, "");
  const clean = base
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const chars = Array.from(clean || "Звук");
  return chars.length <= 60 ? chars.join("") : chars.slice(0, 60).join("");
}

async function sha256Hex(data: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", data as unknown as BufferSource);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function updateSounds(next: UserSoundRef[]): void {
  void settings.update({
    soundboard: {
      sounds: next.slice(0, MAX_USER_SOUNDS),
      volume: settings.values.soundboard.volume,
    },
  });
}

export function userSounds(): UserSoundRef[] {
  return settings.values.soundboard.sounds;
}

export function findUserSound(hash: string): UserSoundRef | undefined {
  return userSounds().find((sound) => sound.hash === hash);
}

/** Imports a local soundboard file into `user-sounds/`. */
export async function importUserSound(file: File): Promise<UserSoundRef> {
  if (!storageAvailable()) {
    throw new UserSoundError("unsupported", "Soundboard is only available in the desktop app.");
  }
  if (file.size <= 0 || file.size > MAX_USER_SOUND_BYTES) {
    throw new UserSoundError("size", "Sound is larger than 5 MB.");
  }
  if (file.type && !file.type.startsWith("audio/")) {
    throw new UserSoundError("type", "Not an audio file.");
  }

  const ext = extensionFor(file, file.name);
  if (ext === "bin") throw new UserSoundError("type", "Unsupported audio format.");

  const data = new Uint8Array(await file.arrayBuffer());
  const decoded = await sounds.decode(data.buffer as ArrayBuffer);
  if (!decoded) throw new UserSoundError("decode", "Cannot decode audio.");
  if (decoded.duration > MAX_USER_SOUND_SECONDS + 0.05) {
    throw new UserSoundError("duration", "Sound is longer than 30 seconds.");
  }

  const hash = await sha256Hex(data);
  const path = `user-${hash.slice(0, 16)}.${ext}`;
  if (!SAFE_NAME.test(path)) throw new UserSoundError("storage", "Unsafe file name.");
  const name = displayName(file);

  const previous = findUserSound(hash);
  if (!previous) {
    await blobWrite("user-sounds", path, data);
  }

  const ref: UserSoundRef = {
    path,
    name: previous?.name && previous.name !== "" ? previous.name : name,
    hash,
    size: data.length,
    addedAt: previous?.addedAt ?? Date.now(),
  };
  const next = previous
    ? userSounds().map((sound) => (sound.hash === hash ? ref : sound))
    : [ref, ...userSounds()].slice(0, MAX_USER_SOUNDS);

  updateSounds(next);

  if (previous && previous.path !== path) {
    await blobDelete("user-sounds", previous.path).catch(() => {});
  }
  return ref;
}

export async function renameUserSound(hash: string, name: string): Promise<void> {
  const clean = Array.from(name.replace(/\s+/g, " ").trim()).slice(0, 60).join("");
  if (!clean) return;
  updateSounds(
    userSounds().map((sound) => (sound.hash === hash ? { ...sound, name: clean } : sound)),
  );
}

export async function removeUserSound(hash: string): Promise<void> {
  const ref = findUserSound(hash);
  if (!ref) return;
  updateSounds(userSounds().filter((sound) => sound.hash !== hash));
  await blobDelete("user-sounds", ref.path).catch(() => {});
}

export async function readUserSound(ref: UserSoundRef): Promise<ArrayBuffer> {
  const data = await blobRead("user-sounds", ref.path);
  const copy = new Uint8Array(data);
  return copy.buffer as ArrayBuffer;
}
