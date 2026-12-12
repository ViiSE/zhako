import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen } from "./screen.svelte";
import { session } from "./session.svelte";

function fakeStream(): { stream: MediaStream; stop: ReturnType<typeof vi.fn> } {
  const stop = vi.fn();
  const track = { stop, onended: null };
  const stream = {
    getTracks: () => [track],
    getVideoTracks: () => [track],
  } as unknown as MediaStream;
  return { stream, stop };
}

describe("ScreenStore", () => {
  beforeEach(() => {
    screen.reset();
    session.userId = "";
  });

  it("accepts a remote state before the stream and shows a waiting stage", () => {
    screen.setRemoteState("remote-1", { active: true, hasAudio: false });

    expect(screen.presenterId).toBe("remote-1");
    expect(screen.presenterStream).toBeNull();
    expect(screen.canStart).toBe(false);
  });

  it("uses the first active presenter and ignores a second one", () => {
    screen.setRemoteState("remote-1", { active: true, hasAudio: false });
    screen.setRemoteState("remote-2", { active: true, hasAudio: false });

    expect(screen.presenterId).toBe("remote-1");
  });

  it("attaches the stream to the active presenter", () => {
    const { stream } = fakeStream();
    screen.setRemoteState("remote-1", { active: true, hasAudio: false });
    screen.attachRemote("remote-1", stream, false);

    expect(screen.presenterStream).toBe(stream);
  });

  it("detaches the stage when the presenter stops", () => {
    const { stream, stop } = fakeStream();
    screen.attachRemote("remote-1", stream, false);
    screen.setRemoteState("remote-1", { active: false, hasAudio: false });

    expect(screen.presenterId).toBeNull();
    expect(screen.presenterStream).toBeNull();
    expect(stop).toHaveBeenCalled();
  });

  it("is self-presenter only for the local user", () => {
    session.userId = "self";
    const { stream } = fakeStream();
    screen.selfStream = stream;
    screen.presenterId = "self";

    expect(screen.isSelfPresenter).toBe(true);
    expect(screen.presenterStream).toBe(stream);
  });
});
