import { describe, expect, it } from "vitest";
import { DEFAULT_SOUND_SETTINGS } from "../stores/settings.svelte";
import { CUE_MIN_INTERVAL_MS, shouldPlayCue } from "./sound-policy";

const base = {
  sounds: DEFAULT_SOUND_SETTINGS,
  now: 10_000,
};

describe("sound policy", () => {
  it("plays a chat sound only while the panel is closed", () => {
    expect(shouldPlayCue({ ...base, cue: "chat", panelOpen: false })).toBe(true);
    expect(shouldPlayCue({ ...base, cue: "chat", panelOpen: true })).toBe(false);
  });

  it("does not play for self or replayed events", () => {
    expect(shouldPlayCue({ ...base, cue: "join", self: true })).toBe(false);
    expect(shouldPlayCue({ ...base, cue: "join", replay: true })).toBe(false);
  });

  it("respects master and per-cue switches", () => {
    expect(
      shouldPlayCue({
        ...base,
        cue: "join",
        sounds: { ...DEFAULT_SOUND_SETTINGS, enabled: false },
      }),
    ).toBe(false);
    expect(
      shouldPlayCue({
        ...base,
        cue: "join",
        sounds: { ...DEFAULT_SOUND_SETTINGS, join: false },
      }),
    ).toBe(false);
    expect(shouldPlayCue({ ...base, cue: "join" })).toBe(true);
  });

  it("throttles repeated cues", () => {
    expect(
      shouldPlayCue({
        ...base,
        cue: "join",
        now: 10_000,
        lastPlayedAt: 10_000 - CUE_MIN_INTERVAL_MS.join + 1,
      }),
    ).toBe(false);
    expect(
      shouldPlayCue({
        ...base,
        cue: "join",
        now: 10_000,
        lastPlayedAt: 10_000 - CUE_MIN_INTERVAL_MS.join,
      }),
    ).toBe(true);
  });

  it("force bypasses settings and throttle but not self/replay", () => {
    expect(
      shouldPlayCue({
        ...base,
        cue: "chat",
        panelOpen: true,
        force: true,
        sounds: { ...DEFAULT_SOUND_SETTINGS, enabled: false, chat: false },
        lastPlayedAt: 10_000,
      }),
    ).toBe(true);
    expect(shouldPlayCue({ ...base, cue: "chat", force: true, self: true })).toBe(false);
  });
});
