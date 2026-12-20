import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

class FakeAudio {
  static instances: FakeAudio[] = [];
  srcObject: MediaStream | null = null;
  autoplay = false;
  muted = false;
  volume = 1;
  removed = false;
  attributes = new Map<string, string>();
  play = vi.fn(async () => {});
  remove = vi.fn(() => {
    this.removed = true;
  });

  constructor() {
    FakeAudio.instances.push(this);
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }
}

describe("remote soundboard mute", () => {
  beforeEach(() => {
    FakeAudio.instances = [];
    vi.stubGlobal("Audio", FakeAudio);
  });

  afterEach(async () => {
    const { remoteSoundboard } = await import("./remote-soundboard.svelte");
    remoteSoundboard.stopAll();
    remoteSoundboard.clearMutedUsers();
    vi.unstubAllGlobals();
  });

  it("mutes only the selected participant and keeps mute across reattach", async () => {
    const { remoteSoundboard } = await import("./remote-soundboard.svelte");
    const streamA = { id: "a" } as unknown as MediaStream;
    const streamB = { id: "b" } as unknown as MediaStream;

    remoteSoundboard.attach("user-a", streamA);
    remoteSoundboard.attach("user-b", streamB);
    const audioA = FakeAudio.instances[0];
    const audioB = FakeAudio.instances[1];
    expect(audioA.muted).toBe(false);
    expect(remoteSoundboard.isUserMuted("user-a")).toBe(false);

    remoteSoundboard.toggleUserMuted("user-a");
    expect(remoteSoundboard.isUserMuted("user-a")).toBe(true);
    expect(audioA.muted).toBe(true);
    expect(audioB.muted).toBe(false);

    remoteSoundboard.setVolume(35);
    expect(audioA.volume).toBeCloseTo(0.35);
    expect(audioA.muted).toBe(true);

    remoteSoundboard.detach("user-a");
    expect(remoteSoundboard.isUserMuted("user-a")).toBe(true);
    remoteSoundboard.attach("user-a", streamA);
    const audioA2 = FakeAudio.instances[2];
    expect(remoteSoundboard.isUserMuted("user-a")).toBe(true);
    expect(audioA2.muted).toBe(true);
    expect(FakeAudio.instances).toHaveLength(3);

    remoteSoundboard.setUserMuted("user-a", false);
    expect(audioA2.muted).toBe(false);
    expect(audioB.muted).toBe(false);
  });

  it("clears session mutes and unmutes attached elements", async () => {
    const { remoteSoundboard } = await import("./remote-soundboard.svelte");
    remoteSoundboard.attach("user-a", { id: "a" } as unknown as MediaStream);
    remoteSoundboard.setUserMuted("user-a", true);
    const audioA = FakeAudio.instances[0];
    expect(audioA.muted).toBe(true);

    remoteSoundboard.clearMutedUsers();
    expect(remoteSoundboard.isUserMuted("user-a")).toBe(false);
    expect(audioA.muted).toBe(false);
  });
});
