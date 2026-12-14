import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MusicState } from "../rtc/music";

const mocks = vi.hoisted(() => {
  const stream = { id: "music-stream" } as unknown as MediaStream;
  const engine = {
    stream: stream as MediaStream | null,
    error: null as string | null,
    ended: null as (() => void) | null,
    setEndedHandler: vi.fn((handler: () => void) => {
      engine.ended = handler;
    }),
    loadFile: vi.fn(async () => true),
    loadAtmosphere: vi.fn(async () => true),
    play: vi.fn(async () => true),
    pause: vi.fn(),
    resume: vi.fn(async () => true),
    restart: vi.fn(async () => true),
    setLoop: vi.fn(),
    setStreamVolume: vi.fn(),
    setLocalVolume: vi.fn(),
    stop: vi.fn(),
    dispose: vi.fn(),
  };
  const remote = {
    currentOwner: "",
    ended: null as (() => void) | null,
    setOnEnded: vi.fn((handler: () => void) => {
      remote.ended = handler;
    }),
    attach: vi.fn((userId: string) => {
      remote.currentOwner = userId;
      return true;
    }),
    detach: vi.fn(() => {
      remote.currentOwner = "";
    }),
    setVolume: vi.fn(),
    setMuted: vi.fn(),
  };
  const room = { current: null as unknown };
  return { stream, engine, remote, room };
});

vi.mock("../audio/music.svelte", () => ({ musicEngine: mocks.engine }));
vi.mock("../rtc/remote-music", () => ({ remoteMusic: mocks.remote }));
vi.mock("../rtc/connection", () => ({ activeRoom: mocks.room }));

import { musicStore } from "./music.svelte";

type FakeRoom = {
  addMusicStream: ReturnType<typeof vi.fn>;
  removeMusicStream: ReturnType<typeof vi.fn>;
  publishMusicState: ReturnType<typeof vi.fn>;
  clearMusicState: ReturnType<typeof vi.fn>;
  clearLocalMusicState: ReturnType<typeof vi.fn>;
};

function fakeRoom(): FakeRoom {
  let stamp = 0;
  return {
    addMusicStream: vi.fn(async () => {}),
    removeMusicStream: vi.fn(async () => {}),
    publishMusicState: vi.fn(async (state: Omit<MusicState, "controllerId" | "updatedAt">) => ({
      ...state,
      controllerId: "self",
      updatedAt: ++stamp,
    })),
    clearMusicState: vi.fn(async () => {}),
    clearLocalMusicState: vi.fn(),
  };
}

function incoming(overrides: Partial<MusicState> = {}): MusicState {
  return {
    controllerId: "host",
    trackName: "Rain",
    kind: "atmosphere",
    preset: "rain",
    playing: true,
    loop: false,
    updatedAt: 10,
    ...overrides,
  };
}

describe("MusicStore controller", () => {
  let room: FakeRoom;

  beforeEach(() => {
    mocks.room.current = null;
    musicStore.reset();
    vi.clearAllMocks();
    room = fakeRoom();
    mocks.room.current = room;
    mocks.engine.stream = mocks.stream;
    mocks.engine.error = null;
    musicStore.setSelfId("self");
  });

  it("starts a local track and publishes the host state", async () => {
    expect(await musicStore.startAtmosphere("rain")).toBe(true);

    expect(mocks.engine.loadAtmosphere).toHaveBeenCalledWith("rain");
    expect(room.addMusicStream).toHaveBeenCalledWith(mocks.stream);
    expect(room.publishMusicState).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "atmosphere", preset: "rain", playing: true, loop: false }),
    );
    expect(musicStore.role).toBe("host");
    expect(musicStore.status).toBe("playing");
    expect(musicStore.trackName).toBe("rain");
    expect(musicStore.active).toBe(true);
  });

  it("does not start when there is no room or identity", async () => {
    mocks.room.current = null;
    expect(await musicStore.startAtmosphere("rain")).toBe(false);

    mocks.room.current = room;
    musicStore.setSelfId("");
    expect(await musicStore.startFile(new ArrayBuffer(4), "track.mp3")).toBe(false);
    expect(room.addMusicStream).not.toHaveBeenCalled();
  });

  it("publishes pause, resume, restart and loop changes", async () => {
    await musicStore.startAtmosphere("fire");
    vi.clearAllMocks();

    await musicStore.pause();
    expect(mocks.engine.pause).toHaveBeenCalled();
    expect(musicStore.playing).toBe(false);
    expect(musicStore.status).toBe("paused");

    await musicStore.resume();
    expect(mocks.engine.resume).toHaveBeenCalled();
    expect(musicStore.playing).toBe(true);
    expect(musicStore.status).toBe("playing");

    await musicStore.restart();
    expect(mocks.engine.restart).toHaveBeenCalled();
    expect(musicStore.playing).toBe(true);

    await musicStore.setLoop(true);
    expect(mocks.engine.setLoop).toHaveBeenCalledWith(true);
    expect(musicStore.loop).toBe(true);
    expect(room.publishMusicState).toHaveBeenCalledTimes(4);
  });

  it("applies a newer remote state and rejects stale or foreign senders", () => {
    musicStore.onRemoteState("host", incoming());
    expect(musicStore.role).toBe("listener");
    expect(musicStore.controllerId).toBe("host");
    expect(musicStore.status).toBe("playing");

    musicStore.onRemoteState("host", incoming({ updatedAt: 10, trackName: "Stale" }));
    expect(musicStore.trackName).toBe("Rain");

    musicStore.onRemoteState("host", incoming({ updatedAt: 11, controllerId: "other" }));
    expect(musicStore.controllerId).toBe("host");

    musicStore.onRemoteState("host", incoming({ updatedAt: 12, playing: false }));
    expect(musicStore.status).toBe("paused");
    expect(musicStore.playing).toBe(false);
    expect(mocks.remote.setVolume).toHaveBeenCalled();
    expect(mocks.remote.setMuted).toHaveBeenCalled();
  });

  it("takes over from the current host when a newer state arrives", async () => {
    await musicStore.startAtmosphere("rain");
    expect(musicStore.role).toBe("host");
    vi.clearAllMocks();

    musicStore.onRemoteState("other", incoming({ controllerId: "other", updatedAt: 100 }));

    expect(mocks.engine.dispose).toHaveBeenCalled();
    expect(room.removeMusicStream).toHaveBeenCalledWith(mocks.stream);
    expect(room.clearLocalMusicState).toHaveBeenCalled();
    expect(musicStore.role).toBe("listener");
    expect(musicStore.controllerId).toBe("other");
    expect(musicStore.status).toBe("playing");
  });

  it("accepts a stop signal only from the current controller", () => {
    musicStore.onRemoteState("host", incoming());
    vi.clearAllMocks();
    const stop = incoming({ controllerId: "", playing: false, updatedAt: 20 });

    musicStore.onRemoteState("stranger", stop);
    expect(musicStore.controllerId).toBe("host");
    expect(mocks.remote.detach).not.toHaveBeenCalled();

    musicStore.onRemoteState("host", stop);
    expect(musicStore.active).toBe(false);
    expect(musicStore.controllerId).toBe("");
    expect(musicStore.role).toBe("idle");
    expect(mocks.remote.detach).toHaveBeenCalled();
  });

  it("clears the session when the hosting peer leaves", () => {
    musicStore.onRemoteState("host", incoming());
    musicStore.onUserLeave("someone-else");
    expect(musicStore.controllerId).toBe("host");

    musicStore.onUserLeave("host");
    expect(musicStore.active).toBe(false);
    expect(musicStore.role).toBe("idle");
    expect(mocks.remote.detach).toHaveBeenCalled();
  });

  it("marks the host as ended without removing the stream", async () => {
    await musicStore.startAtmosphere("wind");
    vi.clearAllMocks();

    mocks.engine.ended?.();

    expect(musicStore.playing).toBe(false);
    expect(musicStore.status).toBe("ended");
    expect(room.publishMusicState).toHaveBeenCalledWith(
      expect.objectContaining({ playing: false, kind: "atmosphere", preset: "wind" }),
    );
    expect(room.removeMusicStream).not.toHaveBeenCalled();
  });

  it("clamps personal volume and applies it to the right side", async () => {
    musicStore.setVolume(150);
    expect(musicStore.volume).toBe(100);
    expect(mocks.remote.setVolume).toHaveBeenCalledWith(100);

    await musicStore.startAtmosphere("rain");
    vi.clearAllMocks();
    musicStore.setVolume(-20);
    expect(musicStore.volume).toBe(0);
    expect(mocks.engine.setStreamVolume).toHaveBeenCalledWith(0);
    expect(mocks.engine.setLocalVolume).toHaveBeenCalledWith(0);
    expect(mocks.remote.setVolume).not.toHaveBeenCalled();
  });
});
