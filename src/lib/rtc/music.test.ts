import { describe, expect, it } from "vitest";
import { isMusicMetadata, isMusicStateNewer, musicMetadata, normalizeMusicState } from "./music";

const base = {
  controllerId: "user-1",
  trackName: "Rain",
  kind: "atmosphere",
  preset: "rain",
  playing: true,
  loop: false,
  updatedAt: 10,
};

describe("music metadata", () => {
  it("recognizes only the music stream marker", () => {
    expect(isMusicMetadata(musicMetadata())).toBe(true);
    expect(isMusicMetadata({ kind: "soundboard" })).toBe(false);
    expect(isMusicMetadata(null)).toBe(false);
  });
});

describe("music state normalization", () => {
  it("accepts a valid state and trims names", () => {
    const state = normalizeMusicState({ ...base, trackName: "  Rain  " });
    expect(state).toMatchObject({ controllerId: "user-1", trackName: "Rain", preset: "rain" });
  });

  it("drops invalid preset and non-finite timestamps", () => {
    expect(normalizeMusicState({ ...base, preset: "lava" })?.preset).toBe("");
    expect(normalizeMusicState({ ...base, updatedAt: Number.NaN })).toBeNull();
    expect(normalizeMusicState(null)).toBeNull();
  });

  it("allows an empty controller as a stop signal", () => {
    expect(normalizeMusicState({ ...base, controllerId: "", playing: false })?.controllerId).toBe(
      "",
    );
  });
});

describe("music state ordering", () => {
  it("prefers newer timestamps", () => {
    const previous = normalizeMusicState(base)!;
    const next = normalizeMusicState({ ...base, updatedAt: 11, playing: false })!;
    expect(isMusicStateNewer(next, previous)).toBe(true);
    expect(isMusicStateNewer(previous, next)).toBe(false);
  });

  it("breaks equal timestamps by controller id", () => {
    const a = normalizeMusicState({ ...base, controllerId: "a" })!;
    const b = normalizeMusicState({ ...base, controllerId: "b" })!;
    expect(isMusicStateNewer(b, a)).toBe(true);
    expect(isMusicStateNewer(a, b)).toBe(false);
  });

  it("accepts anything over no current state", () => {
    expect(isMusicStateNewer(normalizeMusicState(base)!, null)).toBe(true);
  });
});
