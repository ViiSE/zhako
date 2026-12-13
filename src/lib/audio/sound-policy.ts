import type { SoundSettings } from "../stores/settings.svelte";

export type SoundCue = "chat" | "join" | "leave" | "screenStart" | "screenStop";

export const SOUND_CUES: SoundCue[] = ["chat", "join", "leave", "screenStart", "screenStop"];

const CUE_TOGGLE: Record<SoundCue, keyof SoundSettings> = {
  chat: "chat",
  join: "join",
  leave: "leave",
  screenStart: "screenStart",
  screenStop: "screenStop",
};

/** Chat is intentionally quieter/less frequent than membership cues. */
export const CUE_MIN_INTERVAL_MS: Record<SoundCue, number> = {
  chat: 1200,
  join: 120,
  leave: 120,
  screenStart: 120,
  screenStop: 120,
};

export type CuePolicy = {
  cue: SoundCue;
  sounds: SoundSettings;
  panelOpen?: boolean;
  self?: boolean;
  replay?: boolean;
  force?: boolean;
  now: number;
  lastPlayedAt?: number;
};

/**
 * Central rule for every notification. `force` is used only by the settings
 * preview and still refuses self/replay events.
 */
export function shouldPlayCue(policy: CuePolicy): boolean {
  const { cue, sounds, panelOpen = false, self = false, replay = false, force = false } = policy;
  if (self || replay) return false;
  if (!force) {
    if (!sounds.enabled) return false;
    if (!sounds[CUE_TOGGLE[cue]]) return false;
    if (cue === "chat" && sounds.chatOnlyWhenClosed && panelOpen) return false;
    if (
      policy.lastPlayedAt !== undefined &&
      policy.now - policy.lastPlayedAt < CUE_MIN_INTERVAL_MS[cue]
    ) {
      return false;
    }
  }
  return true;
}
