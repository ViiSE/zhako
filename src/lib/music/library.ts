import {
  MAX_MUSIC_FILE_BYTES,
  MAX_MUSIC_TRACKS,
  settings,
  type MusicSort,
  type MusicTrackRef,
} from "../stores/settings.svelte";
import { blobDelete, blobList, musicRead, musicWrite, storageAvailable } from "../storage/files";

export const MAX_MUSIC_SECONDS = 3600;

export type MusicErrorCode =
  "unsupported" | "size" | "type" | "decode" | "duration" | "storage" | "limit";

export class MusicError extends Error {
  readonly code: MusicErrorCode;

  constructor(code: MusicErrorCode, message: string) {
    super(message);
    this.name = "MusicError";
    this.code = code;
  }
}

const EXTENSIONS: Record<string, string> = {
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/ogg": "ogg",
  "audio/opus": "opus",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/wave": "wav",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/aac": "aac",
  "audio/flac": "flac",
  "audio/webm": "webm",
};

const KNOWN_EXTENSIONS = new Set([
  "mp3",
  "ogg",
  "oga",
  "opus",
  "wav",
  "m4a",
  "aac",
  "flac",
  "webm",
]);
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
  const chars = Array.from(clean || "Трек");
  return chars.length <= 80 ? chars.join("") : chars.slice(0, 80).join("");
}

async function sha256Hex(data: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", data as unknown as BufferSource);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Reads only metadata; the full track is never decoded into memory. */
function probeDuration(blob: Blob): Promise<number | undefined> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const audio = new Audio();
    let settled = false;
    const finish = (value?: number) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      audio.removeAttribute("src");
      URL.revokeObjectURL(url);
      resolve(value);
    };
    const timer = setTimeout(() => finish(undefined), 5000);
    audio.preload = "metadata";
    audio.onloadedmetadata = () => {
      const duration = audio.duration;
      finish(Number.isFinite(duration) && duration > 0 ? duration : undefined);
    };
    audio.onerror = () => finish(undefined);
    audio.src = url;
  });
}

function updateMusic(patch: Partial<typeof settings.values.music>): void {
  void settings.update({ music: { ...settings.values.music, ...patch } });
}

export function musicTracks(): MusicTrackRef[] {
  return settings.values.music.tracks;
}

export function findMusicTrack(hash: string): MusicTrackRef | undefined {
  return musicTracks().find((track) => track.hash === hash);
}

export function sortMusicTracks(
  tracks: readonly MusicTrackRef[],
  sort: MusicSort,
): MusicTrackRef[] {
  return [...tracks].sort((a, b) => {
    if (sort === "name") {
      const byName = a.name.localeCompare(b.name, "ru", { sensitivity: "base", numeric: true });
      if (byName !== 0) return byName;
    }
    return b.addedAt - a.addedAt || a.name.localeCompare(b.name, "ru", { sensitivity: "base" });
  });
}

/** Imports a local music file into `music/`. */
export async function importMusicTrack(file: File): Promise<MusicTrackRef> {
  if (!storageAvailable()) {
    throw new MusicError("unsupported", "Music library is only available in the desktop app.");
  }
  if (file.size <= 0 || file.size > MAX_MUSIC_FILE_BYTES) {
    throw new MusicError("size", "Track is larger than 50 MB.");
  }
  if (file.type && !file.type.startsWith("audio/")) {
    throw new MusicError("type", "Not an audio file.");
  }

  const ext = extensionFor(file, file.name);
  if (ext === "bin") throw new MusicError("type", "Unsupported audio format.");

  const data = new Uint8Array(await file.arrayBuffer());
  const duration = await probeDuration(new Blob([data], { type: file.type || "audio/mpeg" }));
  if (duration !== undefined && duration > MAX_MUSIC_SECONDS + 0.5) {
    throw new MusicError("duration", "Track is longer than 60 minutes.");
  }

  const hash = await sha256Hex(data);
  const previous = findMusicTrack(hash);
  if (previous) return previous;
  if (musicTracks().length >= MAX_MUSIC_TRACKS) {
    throw new MusicError("limit", "Music library is full.");
  }

  const path = `track-${hash.slice(0, 16)}.${ext}`;
  if (!SAFE_NAME.test(path)) throw new MusicError("storage", "Unsafe file name.");
  await musicWrite(path, data);

  const ref: MusicTrackRef = {
    path,
    name: displayName(file),
    hash,
    size: data.length,
    addedAt: Date.now(),
    ...(duration !== undefined ? { duration } : {}),
  };
  updateMusic({ tracks: [ref, ...musicTracks()].slice(0, MAX_MUSIC_TRACKS) });
  return ref;
}

export async function renameMusicTrack(hash: string, name: string): Promise<void> {
  const clean = Array.from(
    name
      .replace(/[\u0000-\u001f\u007f]/g, "")
      .replace(/\s+/g, " ")
      .trim(),
  )
    .slice(0, 80)
    .join("");
  if (!clean) return;
  updateMusic({
    tracks: musicTracks().map((track) => (track.hash === hash ? { ...track, name: clean } : track)),
  });
}

export async function removeMusicTrack(hash: string): Promise<void> {
  const ref = findMusicTrack(hash);
  if (!ref) return;
  const next = musicTracks().filter((track) => track.hash !== hash);
  updateMusic({
    tracks: next,
    ...(settings.values.music.lastHash === hash ? { lastHash: "" } : {}),
  });
  await blobDelete("music", ref.path).catch(() => {});
}

export function rememberLastMusic(hash: string): void {
  if (!findMusicTrack(hash)) return;
  updateMusic({ lastHash: hash });
}

export async function readMusicTrack(ref: MusicTrackRef): Promise<ArrayBuffer> {
  const data = await musicRead(ref.path);
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
}

/**
 * Removes files not referenced by the library and drops library entries whose
 * file disappeared. Runs once on startup after settings are restored.
 */
export async function cleanupMusicLibrary(): Promise<{
  removedFiles: number;
  removedTracks: number;
}> {
  if (!storageAvailable()) return { removedFiles: 0, removedTracks: 0 };
  const files = await blobList("music");
  const fileSet = new Set(files);
  const tracks = musicTracks();
  const kept = tracks.filter((track) => fileSet.has(track.path));
  const referenced = new Set(kept.map((track) => track.path));
  const orphans = files.filter((name) => !referenced.has(name));
  await Promise.all(orphans.map((name) => blobDelete("music", name).catch(() => {})));

  const removedTracks = tracks.length - kept.length;
  if (removedTracks > 0) {
    const lastHash =
      settings.values.music.lastHash &&
      kept.some((track) => track.hash === settings.values.music.lastHash)
        ? settings.values.music.lastHash
        : "";
    updateMusic({ tracks: kept, lastHash });
  }
  return { removedFiles: orphans.length, removedTracks };
}
