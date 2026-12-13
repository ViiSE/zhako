import { settings, type CustomSoundRef } from "../stores/settings.svelte";
import { blobDelete, blobWrite, soundRead, storageAvailable } from "../storage/files";
import { sounds } from "./sounds";
import type { SoundCue } from "./sound-policy";

export const MAX_CUSTOM_SOUND_BYTES = 1024 * 1024;
export const MAX_CUSTOM_SOUND_SECONDS = 10;

export type CustomSoundErrorCode =
  "unsupported" | "size" | "type" | "decode" | "duration" | "storage";

export class CustomSoundError extends Error {
  readonly code: CustomSoundErrorCode;

  constructor(code: CustomSoundErrorCode, message: string) {
    super(message);
    this.name = "CustomSoundError";
    this.code = code;
  }
}

const AUDIO_EXTENSIONS = new Set(["mp3", "ogg", "oga", "wav", "m4a", "aac", "flac", "webm"]);

function extensionFor(file: File): string {
  const fromName = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (AUDIO_EXTENSIONS.has(fromName)) return fromName;
  switch (file.type) {
    case "audio/mpeg":
      return "mp3";
    case "audio/ogg":
      return "ogg";
    case "audio/wav":
    case "audio/x-wav":
      return "wav";
    case "audio/mp4":
    case "audio/aac":
      return "m4a";
    case "audio/webm":
      return "webm";
    case "audio/flac":
      return "flac";
    default:
      return "bin";
  }
}

async function sha256Hex(data: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function currentRef(cue: SoundCue): CustomSoundRef | null {
  return settings.values.sounds.custom[cue] ?? null;
}

async function patchCustom(cue: SoundCue, ref: CustomSoundRef | null): Promise<void> {
  const current = settings.values.sounds;
  const custom = { ...current.custom };
  if (ref) custom[cue] = ref;
  else delete custom[cue];
  await settings.update({ sounds: { ...current, custom } });
}

/** Validates, decodes and persists a user sound, then activates it. */
export async function importCustomSound(cue: SoundCue, file: File): Promise<CustomSoundRef> {
  if (!storageAvailable()) {
    throw new CustomSoundError("unsupported", "Custom sounds require the desktop app.");
  }
  if (file.size === 0 || file.size > MAX_CUSTOM_SOUND_BYTES) {
    throw new CustomSoundError("size", "Sound file is too large.");
  }
  if (file.type && !file.type.startsWith("audio/")) {
    throw new CustomSoundError("type", "Not an audio file.");
  }

  const extension = extensionFor(file);
  if (extension === "bin") {
    throw new CustomSoundError("type", "Unsupported audio format.");
  }

  const data = await file.arrayBuffer();
  const buffer = await sounds.decode(data);
  if (!buffer) {
    throw new CustomSoundError("decode", "Could not decode the audio file.");
  }
  if (buffer.duration > MAX_CUSTOM_SOUND_SECONDS + 0.05) {
    throw new CustomSoundError("duration", "Sound is longer than 10 seconds.");
  }

  const hash = await sha256Hex(data);
  const fileName = `${cue}-${hash.slice(0, 16)}.${extension}`;
  const ref: CustomSoundRef = { path: fileName, hash, name: file.name };

  try {
    await blobWrite("sounds", fileName, new Uint8Array(data));
  } catch {
    throw new CustomSoundError("storage", "Could not save the sound file.");
  }

  const previous = currentRef(cue);
  sounds.setCustom(cue, buffer);
  try {
    await patchCustom(cue, ref);
  } catch {
    sounds.clearCustom(cue);
    await blobDelete("sounds", fileName).catch(() => {});
    throw new CustomSoundError("storage", "Could not save the sound setting.");
  }

  if (previous && previous.path !== fileName) {
    void blobDelete("sounds", previous.path).catch(() => {});
  }
  return ref;
}

export async function removeCustomSound(cue: SoundCue): Promise<void> {
  const previous = currentRef(cue);
  sounds.clearCustom(cue);
  await patchCustom(cue, null);
  if (previous) await blobDelete("sounds", previous.path).catch(() => {});
}

export async function clearAllCustomSounds(): Promise<void> {
  const refs = Object.values(settings.values.sounds.custom);
  for (const cue of Object.keys(settings.values.sounds.custom) as SoundCue[]) {
    sounds.clearCustom(cue);
  }
  await patchCustomAll({});
  await Promise.allSettled(refs.map((ref) => blobDelete("sounds", ref.path)));
}

async function patchCustomAll(custom: Partial<Record<SoundCue, CustomSoundRef>>): Promise<void> {
  await settings.update({ sounds: { ...settings.values.sounds, custom } });
}

/** Loads persisted custom buffers after settings are ready. Missing files fall back. */
export async function restoreCustomSounds(): Promise<{ loaded: number; failed: number }> {
  if (!storageAvailable()) return { loaded: 0, failed: 0 };

  let loaded = 0;
  let failed = 0;
  for (const [cue, ref] of Object.entries(settings.values.sounds.custom) as Array<
    [SoundCue, CustomSoundRef]
  >) {
    try {
      const data = await soundRead(ref.path);
      const copy = new Uint8Array(data);
      const ok = await sounds.loadCustom(cue, copy.buffer as ArrayBuffer);
      if (ok) loaded += 1;
      else failed += 1;
    } catch {
      failed += 1;
    }
  }
  return { loaded, failed };
}
