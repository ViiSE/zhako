import { describe, expect, it } from "vitest";
import type { MusicTrackRef } from "../stores/settings.svelte";
import { sortMusicTracks } from "./library";

function track(name: string, addedAt: number, hash: string): MusicTrackRef {
  return { path: `track-${hash}.mp3`, name, hash, size: 10, addedAt };
}

describe("music track sorting", () => {
  const tracks = [track("Beta", 10, "b"), track("alpha", 30, "a"), track("Gamma", 20, "g")];

  it("sorts by date, newest first", () => {
    expect(sortMusicTracks(tracks, "date").map((item) => item.hash)).toEqual(["a", "g", "b"]);
  });

  it("sorts by name with locale rules", () => {
    expect(sortMusicTracks(tracks, "name").map((item) => item.name)).toEqual([
      "alpha",
      "Beta",
      "Gamma",
    ]);
  });

  it("does not mutate the input", () => {
    const copy = [...tracks];
    sortMusicTracks(tracks, "date");
    expect(tracks).toEqual(copy);
  });
});
