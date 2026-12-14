import { isAtmospherePreset } from "../audio/music.svelte";
import type { AtmospherePreset } from "../audio/atmosphere";

export type MusicKind = "file" | "atmosphere";

export type MusicState = {
  controllerId: string;
  trackName: string;
  kind: MusicKind;
  preset: AtmospherePreset | "";
  playing: boolean;
  loop: boolean;
  updatedAt: number;
};

export type MusicMetadata = { kind: "music" };

export type MusicStateInput = Omit<MusicState, "controllerId" | "updatedAt">;

export function musicMetadata(): MusicMetadata {
  return { kind: "music" };
}

export function isMusicMetadata(metadata: unknown): metadata is MusicMetadata {
  return (
    typeof metadata === "object" &&
    metadata !== null &&
    (metadata as { kind?: unknown }).kind === "music"
  );
}

function bool(value: unknown, fallback = false): boolean {
  return typeof value === "boolean" ? value : fallback;
}

export function normalizeMusicState(value: unknown): MusicState | null {
  if (typeof value !== "object" || value === null) return null;
  const raw = value as Record<string, unknown>;
  const controllerId = typeof raw.controllerId === "string" ? raw.controllerId.trim() : "";
  if (controllerId.length > 128) return null;
  const trackName = typeof raw.trackName === "string" ? raw.trackName.trim().slice(0, 80) : "";
  const kind: MusicKind = raw.kind === "atmosphere" ? "atmosphere" : "file";
  const preset: AtmospherePreset | "" =
    kind === "atmosphere" && isAtmospherePreset(raw.preset) ? raw.preset : "";
  const updatedAt = Number(raw.updatedAt);
  if (!Number.isFinite(updatedAt) || updatedAt < 0) return null;
  return {
    controllerId,
    trackName,
    kind,
    preset,
    playing: bool(raw.playing),
    loop: bool(raw.loop),
    updatedAt,
  };
}

/** Last-write-wins ordering: newer timestamp, then controller id as tie-break. */
export function isMusicStateNewer(next: MusicState, previous: MusicState | null): boolean {
  if (!previous) return true;
  if (next.updatedAt !== previous.updatedAt) return next.updatedAt > previous.updatedAt;
  return next.controllerId > previous.controllerId;
}

export function isSameMusicState(a: MusicState, b: MusicState): boolean {
  return (
    a.controllerId === b.controllerId &&
    a.trackName === b.trackName &&
    a.kind === b.kind &&
    a.preset === b.preset &&
    a.playing === b.playing &&
    a.loop === b.loop &&
    a.updatedAt === b.updatedAt
  );
}
