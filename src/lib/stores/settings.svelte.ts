import { invoke, isTauri } from "@tauri-apps/api/core";
import { load, type Store } from "@tauri-apps/plugin-store";
import { normalizeDisplayName } from "../rtc/name";
import { DEFAULT_NOISE_MODE, normalizeNoiseMode, type NoiseMode } from "../rtc/noise";
import { SOUND_CUES, type SoundCue } from "../audio/sound-policy";
import { DEFAULT_PTT_SHORTCUT } from "../rtc/ptt-shortcut";
import {
  CHAT_PANEL_WIDTH,
  MUSIC_PANEL_WIDTH,
  SOUNDBOARD_PANEL_WIDTH,
  clampPanelWidth,
} from "../chat/panel-width";

export type CustomSoundRef = {
  /** File name inside the sounds bucket, never an absolute path. */
  path: string;
  hash: string;
  name: string;
};

export type SoundFolder = {
  id: string;
  name: string;
  createdAt: number;
};

export type UserSoundRef = {
  path: string;
  name: string;
  hash: string;
  size: number;
  addedAt: number;
  folderId: string | null;
};

export const MAX_SOUND_FOLDERS = 30;
export const MAX_FOLDER_NAME = 32;

export type MusicSort = "date" | "name";

export type MusicTrackRef = {
  path: string;
  name: string;
  hash: string;
  size: number;
  addedAt: number;
  duration?: number;
};

export const MAX_MUSIC_TRACKS = 200;
export const MAX_MUSIC_FILE_BYTES = 50 * 1024 * 1024;

export type SoundSettings = {
  enabled: boolean;
  masterVolume: number;
  chat: boolean;
  join: boolean;
  leave: boolean;
  screenStart: boolean;
  screenStop: boolean;
  chatOnlyWhenClosed: boolean;
  custom: Partial<Record<SoundCue, CustomSoundRef>>;
};

export const DEFAULT_SOUND_SETTINGS: SoundSettings = {
  enabled: true,
  masterVolume: 70,
  chat: true,
  join: true,
  leave: true,
  screenStart: true,
  screenStop: true,
  chatOnlyWhenClosed: true,
  custom: {},
};

export type RoomHistoryEntry = {
  roomId: string;
  code: string;
  name: string;
  lastJoinedAt: number;
};

export type SettingsValues = {
  schemaVersion: number;
  inputId: string;
  outputId: string;
  pttShortcut: string;
  lastCode: string;
  noiseMode: NoiseMode;
  displayName: string;
  chatWidth: number;
  soundboardWidth: number;
  musicWidth: number;
  sounds: SoundSettings;
  emoji: { recent: string[] };
  rooms: RoomHistoryEntry[];
  history: { enabled: boolean; retentionDays: number; maxBytes: number };
  avatar: { path: string; hash: string };
  links: { openExternal: boolean };
  soundboard: { sounds: UserSoundRef[]; folders: SoundFolder[]; volume: number };
  screen: { volume: number };
  music: { tracks: MusicTrackRef[]; volume: number; sort: MusicSort; lastHash: string };
};

const DEFAULTS: SettingsValues = {
  schemaVersion: 2,
  inputId: "",
  outputId: "",
  pttShortcut: DEFAULT_PTT_SHORTCUT,
  lastCode: "",
  noiseMode: DEFAULT_NOISE_MODE,
  displayName: "",
  chatWidth: CHAT_PANEL_WIDTH.defaultWidth,
  soundboardWidth: SOUNDBOARD_PANEL_WIDTH.defaultWidth,
  musicWidth: MUSIC_PANEL_WIDTH.defaultWidth,
  sounds: { ...DEFAULT_SOUND_SETTINGS },
  emoji: { recent: [] },
  rooms: [],
  history: { enabled: true, retentionDays: 30, maxBytes: 50 * 1024 * 1024 },
  avatar: { path: "", hash: "" },
  links: { openExternal: true },
  soundboard: { sounds: [], folders: [], volume: 70 },
  screen: { volume: 80 },
  music: { tracks: [], volume: 80, sort: "date", lastHash: "" },
};

function cloneDefaults(): SettingsValues {
  return structuredClone(DEFAULTS);
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function volume(value: unknown, fallback: number): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(100, Math.max(0, Math.round(parsed)));
}

const SAFE_SOUND_FILE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

function normalizeCustomSounds(value: unknown): Partial<Record<SoundCue, CustomSoundRef>> {
  if (!value || typeof value !== "object") return {};
  const saved = value as Record<string, unknown>;
  const result: Partial<Record<SoundCue, CustomSoundRef>> = {};

  for (const cue of SOUND_CUES) {
    const ref = saved[cue];
    if (!ref || typeof ref !== "object") continue;
    const item = ref as Partial<CustomSoundRef>;
    if (
      typeof item.path !== "string" ||
      !SAFE_SOUND_FILE.test(item.path) ||
      item.path.includes("..") ||
      typeof item.hash !== "string" ||
      !item.hash ||
      typeof item.name !== "string" ||
      !item.name
    ) {
      continue;
    }
    result[cue] = { path: item.path, hash: item.hash, name: item.name };
  }
  return result;
}

const SAFE_USER_SOUND = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export function normalizeFolderName(value: string): string {
  const clean = value
    .normalize("NFC")
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const chars = Array.from(clean);
  return (chars.length <= MAX_FOLDER_NAME ? chars : chars.slice(0, MAX_FOLDER_NAME)).join("");
}

function folderKey(name: string): string {
  return normalizeFolderName(name).toLowerCase();
}

export function normalizeFolders(value: unknown): SoundFolder[] {
  if (!Array.isArray(value)) return [];
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  const result: SoundFolder[] = [];

  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const folder = entry as Partial<SoundFolder>;
    if (typeof folder.id !== "string" || !folder.id.trim() || folder.id.length > 128) continue;
    const id = folder.id.trim();
    if (typeof folder.name !== "string") continue;
    const name = normalizeFolderName(folder.name);
    if (!name) continue;
    const key = folderKey(name);
    if (seenIds.has(id) || seenNames.has(key)) continue;
    seenIds.add(id);
    seenNames.add(key);
    result.push({
      id,
      name,
      createdAt:
        typeof folder.createdAt === "number" &&
        Number.isFinite(folder.createdAt) &&
        folder.createdAt >= 0
          ? folder.createdAt
          : 0,
    });
    if (result.length >= MAX_SOUND_FOLDERS) break;
  }
  return result;
}

export function normalizeUserSounds(value: unknown, folders?: SoundFolder[]): UserSoundRef[] {
  if (!Array.isArray(value)) return [];
  const validFolders = folders === undefined ? null : new Set(folders.map((folder) => folder.id));
  const seen = new Set<string>();
  const result: UserSoundRef[] = [];

  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const sound = entry as Partial<UserSoundRef>;
    if (
      typeof sound.path !== "string" ||
      !SAFE_USER_SOUND.test(sound.path) ||
      sound.path.includes("..") ||
      typeof sound.name !== "string" ||
      !sound.name.trim() ||
      typeof sound.hash !== "string" ||
      !sound.hash ||
      typeof sound.size !== "number" ||
      !Number.isFinite(sound.size) ||
      sound.size <= 0 ||
      typeof sound.addedAt !== "number" ||
      !Number.isFinite(sound.addedAt)
    ) {
      continue;
    }
    if (seen.has(sound.hash)) continue;
    seen.add(sound.hash);
    const folderId =
      typeof sound.folderId === "string" &&
      sound.folderId &&
      (validFolders === null || validFolders.has(sound.folderId))
        ? sound.folderId
        : null;
    result.push({
      path: sound.path,
      name: sound.name.trim().slice(0, 60),
      hash: sound.hash,
      size: sound.size,
      addedAt: sound.addedAt,
      folderId,
    });
    if (result.length >= 50) break;
  }
  return result;
}

export function normalizeMusicTracks(value: unknown): MusicTrackRef[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: MusicTrackRef[] = [];

  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const track = entry as Partial<MusicTrackRef>;
    if (
      typeof track.path !== "string" ||
      !SAFE_USER_SOUND.test(track.path) ||
      track.path.includes("..") ||
      typeof track.name !== "string" ||
      !track.name.trim() ||
      typeof track.hash !== "string" ||
      !track.hash ||
      typeof track.size !== "number" ||
      !Number.isFinite(track.size) ||
      track.size <= 0 ||
      track.size > MAX_MUSIC_FILE_BYTES ||
      typeof track.addedAt !== "number" ||
      !Number.isFinite(track.addedAt)
    ) {
      continue;
    }
    if (seen.has(track.hash)) continue;
    seen.add(track.hash);
    const cleanName = Array.from(track.name.replace(/\s+/g, " ").trim()).slice(0, 80).join("");
    const duration =
      typeof track.duration === "number" && Number.isFinite(track.duration) && track.duration > 0
        ? track.duration
        : undefined;
    result.push({
      path: track.path,
      name: cleanName || "Трек",
      hash: track.hash,
      size: track.size,
      addedAt: track.addedAt,
      ...(duration !== undefined ? { duration } : {}),
    });
    if (result.length >= MAX_MUSIC_TRACKS) break;
  }
  return result;
}

export function normalizeMusicSort(value: unknown): MusicSort {
  return value === "name" ? "name" : "date";
}

export function normalizeMusic(value: unknown): SettingsValues["music"] {
  const saved =
    value && typeof value === "object" ? (value as Partial<SettingsValues["music"]>) : {};
  const tracks = normalizeMusicTracks(saved.tracks);
  const lastHash =
    typeof saved.lastHash === "string" && tracks.some((track) => track.hash === saved.lastHash)
      ? saved.lastHash
      : "";
  return {
    tracks,
    volume: volume(saved.volume, DEFAULTS.music.volume),
    sort: normalizeMusicSort(saved.sort),
    lastHash,
  };
}

export function normalizeSoundSettings(value: unknown): SoundSettings {
  const saved = value && typeof value === "object" ? (value as Partial<SoundSettings>) : {};
  return {
    enabled: bool(saved.enabled, DEFAULT_SOUND_SETTINGS.enabled),
    masterVolume: volume(saved.masterVolume, DEFAULT_SOUND_SETTINGS.masterVolume),
    chat: bool(saved.chat, DEFAULT_SOUND_SETTINGS.chat),
    join: bool(saved.join, DEFAULT_SOUND_SETTINGS.join),
    leave: bool(saved.leave, DEFAULT_SOUND_SETTINGS.leave),
    screenStart: bool(saved.screenStart, DEFAULT_SOUND_SETTINGS.screenStart),
    screenStop: bool(saved.screenStop, DEFAULT_SOUND_SETTINGS.screenStop),
    chatOnlyWhenClosed: bool(saved.chatOnlyWhenClosed, DEFAULT_SOUND_SETTINGS.chatOnlyWhenClosed),
    custom: normalizeCustomSounds(saved.custom),
  };
}

export function normalizeRecentEmoji(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of value) {
    if (typeof item !== "string" || !item || seen.has(item)) continue;
    seen.add(item);
    result.push(item);
    if (result.length >= 32) break;
  }
  return result;
}

export function normalizeRooms(value: unknown): RoomHistoryEntry[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((entry): entry is RoomHistoryEntry => {
      if (!entry || typeof entry !== "object") return false;
      const room = entry as Partial<RoomHistoryEntry>;
      return (
        typeof room.roomId === "string" &&
        typeof room.code === "string" &&
        typeof room.name === "string" &&
        typeof room.lastJoinedAt === "number"
      );
    })
    .slice(0, 50);
}

export const HISTORY_SIZE_MB = [0, 50, 100, 200, 500, 1000] as const;
export const HISTORY_DAY_OPTIONS = [0, 7, 30, 90, 365] as const;

export function normalizeHistoryDays(value: unknown): number {
  const days = typeof value === "number" && Number.isFinite(value) ? Math.round(value) : 30;
  if (days === 0) return 0;
  return (HISTORY_DAY_OPTIONS as readonly number[]).includes(days) ? days : 30;
}

export function normalizeHistoryMaxBytes(value: unknown): number {
  const mb =
    typeof value === "number" && Number.isFinite(value) ? Math.round(value / (1024 * 1024)) : 50;
  const safe = (HISTORY_SIZE_MB as readonly number[]).includes(mb) ? mb : 50;
  return safe * 1024 * 1024;
}

/** Migrates a persisted (possibly old or corrupt) settings object. */
export function normalizeSoundboard(value: unknown): SettingsValues["soundboard"] {
  const saved = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const folders = normalizeFolders(saved.folders);
  return {
    sounds: normalizeUserSounds(saved.sounds, folders),
    folders,
    volume: volume(saved.volume, DEFAULTS.soundboard.volume),
  };
}

export function normalizeSettingsValues(
  saved: Partial<SettingsValues> | null | undefined,
): SettingsValues {
  const value = saved ?? {};
  return {
    ...cloneDefaults(),
    ...value,
    schemaVersion: 2,
    noiseMode: normalizeNoiseMode(value.noiseMode),
    displayName: normalizeDisplayName(value.displayName),
    chatWidth: clampPanelWidth(value.chatWidth, CHAT_PANEL_WIDTH, 1280),
    soundboardWidth: clampPanelWidth(value.soundboardWidth, SOUNDBOARD_PANEL_WIDTH, 1280),
    musicWidth: clampPanelWidth(value.musicWidth, MUSIC_PANEL_WIDTH, 1280),
    sounds: normalizeSoundSettings(value.sounds),
    emoji: { recent: normalizeRecentEmoji(value.emoji?.recent) },
    rooms: normalizeRooms(value.rooms),
    history: {
      enabled: bool(value.history?.enabled, DEFAULTS.history.enabled),
      retentionDays: normalizeHistoryDays(value.history?.retentionDays),
      maxBytes: normalizeHistoryMaxBytes(value.history?.maxBytes),
    },
    avatar: {
      path: typeof value.avatar?.path === "string" ? value.avatar.path : "",
      hash: typeof value.avatar?.hash === "string" ? value.avatar.hash : "",
    },
    links: { openExternal: bool(value.links?.openExternal, DEFAULTS.links.openExternal) },
    soundboard: normalizeSoundboard(value.soundboard),
    screen: {
      volume: volume(
        (value.screen as { volume?: unknown } | undefined)?.volume,
        DEFAULTS.screen.volume,
      ),
    },
    music: normalizeMusic(value.music),
  };
}

const LOCAL_KEY = "zhako-settings-v1";

type SettingsPath = { path: string; portable: boolean };

class SettingsStore {
  values = $state<SettingsValues>(cloneDefaults());
  ready = $state(false);
  path = $state("");
  portable = $state(false);
  error = $state<string | null>(null);

  private store: Store | null = null;
  private initPromise: Promise<void> | null = null;
  private saving: Promise<void> = Promise.resolve();

  init(): Promise<void> {
    if (this.ready) return Promise.resolve();
    if (this.initPromise) return this.initPromise;
    this.initPromise = this.doInit().finally(() => {
      this.initPromise = null;
      this.ready = true;
    });
    return this.initPromise;
  }

  private normalizeValues(saved: Partial<SettingsValues> | null | undefined): SettingsValues {
    return normalizeSettingsValues(saved);
  }

  private async doInit(): Promise<void> {
    if (!isTauri()) {
      this.restoreLocal();
      return;
    }
    try {
      const info = await invoke<SettingsPath>("settings_path");
      this.path = info.path;
      this.portable = info.portable;
      const store = await load(info.path, { autoSave: 200 });
      this.store = store;
      const saved = await store.get<Partial<SettingsValues>>("settings");
      this.values = this.normalizeValues(saved);
    } catch (error) {
      this.error = error instanceof Error ? error.message : String(error);
      console.error("[zhako] settings load failed", error);
      this.restoreLocal();
    }
  }

  private restoreLocal(): void {
    try {
      const raw = localStorage.getItem(LOCAL_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as Partial<SettingsValues>;
      this.values = this.normalizeValues(saved);
    } catch {
      // A corrupt local blob should never block startup.
    }
  }

  async update(patch: Partial<SettingsValues>): Promise<void> {
    const next = this.normalizeValues({ ...this.values, ...patch });
    if (JSON.stringify(next) === JSON.stringify(this.values)) return;
    this.values = next;
    await this.persist();
  }

  async reset(): Promise<void> {
    this.values = cloneDefaults();
    await this.persist();
  }

  private persist(): Promise<void> {
    const snapshot = { ...this.values };
    this.saving = this.saving
      .then(async () => {
        if (this.store) {
          await this.store.set("settings", snapshot);
          await this.store.save();
        } else {
          localStorage.setItem(LOCAL_KEY, JSON.stringify(snapshot));
        }
      })
      .catch((error) => {
        this.error = error instanceof Error ? error.message : String(error);
        console.error("[zhako] settings save failed", error);
      });
    return this.saving;
  }
}

export const settings = new SettingsStore();
