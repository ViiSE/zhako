import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MusicEngine, mimeForMusicName } from "./music.svelte";

type Listener = () => void;

class FakeAudio {
  static failNextLoad = false;
  static rejectNextPlay = false;

  src = "";
  preload = "";
  loop = false;
  currentTime = 0;
  duration = 0;
  readyState = 0;
  paused = true;
  ended = false;
  private listeners = new Map<string, Set<Listener>>();

  addEventListener(type: string, listener: Listener): void {
    const set = this.listeners.get(type) ?? new Set<Listener>();
    set.add(listener);
    this.listeners.set(type, set);
  }

  removeEventListener(type: string, listener: Listener): void {
    this.listeners.get(type)?.delete(listener);
  }

  dispatch(type: string): void {
    for (const listener of [...(this.listeners.get(type) ?? [])]) listener();
  }

  removeAttribute(name: string): void {
    if (name === "src") this.src = "";
  }

  load(): void {
    const fail = FakeAudio.failNextLoad;
    queueMicrotask(() => {
      if (fail) {
        this.dispatch("error");
        return;
      }
      this.readyState = 4;
      this.duration = 120;
      this.dispatch("loadedmetadata");
    });
  }

  async play(): Promise<void> {
    if (FakeAudio.rejectNextPlay) throw new Error("NotAllowedError");
    this.paused = false;
    this.ended = false;
  }

  pause(): void {
    this.paused = true;
  }
}

class FakeGain {
  gain = { value: 1 };
  connect(): void {}
  disconnect(): void {}
}

class FakeMediaSource {
  connect(): void {}
  disconnect(): void {}
}

class FakeBufferSource {
  buffer: unknown = null;
  loop = false;
  onended: Listener | null = null;
  startedAt: number | null = null;

  connect(): void {}
  disconnect(): void {}

  start(_when?: number, offset?: number): void {
    this.startedAt = offset ?? 0;
  }

  stop(): void {}
}

class FakeDestination {
  stream = { id: "music-stream" };
}

class FakeAudioContext {
  sampleRate = 48000;
  currentTime = 0;
  state: "running" | "suspended" | "closed" = "running";
  destination = {} as AudioDestinationNode;
  sources: FakeBufferSource[] = [];

  createGain(): GainNode {
    return new FakeGain() as unknown as GainNode;
  }

  createMediaStreamDestination(): MediaStreamAudioDestinationNode {
    return new FakeDestination() as unknown as MediaStreamAudioDestinationNode;
  }

  createMediaElementSource(): MediaElementAudioSourceNode {
    return new FakeMediaSource() as unknown as MediaElementAudioSourceNode;
  }

  createBufferSource(): AudioBufferSourceNode {
    const source = new FakeBufferSource();
    this.sources.push(source);
    return source as unknown as AudioBufferSourceNode;
  }

  createBuffer(_channels: number, length: number, sampleRate: number): AudioBuffer {
    return {
      duration: length / sampleRate,
      length,
      numberOfChannels: 2,
      sampleRate,
      getChannelData: () => new Float32Array(length),
      copyToChannel: () => {},
      copyFromChannel: () => {},
    } as unknown as AudioBuffer;
  }

  async resume(): Promise<void> {
    this.state = "running";
  }

  async close(): Promise<void> {
    this.state = "closed";
  }
}

type Internals = {
  context: FakeAudioContext;
  streamGain: FakeGain;
  localGain: FakeGain;
  audio: FakeAudio | null;
  blobUrl: string | null;
};

function internals(engine: MusicEngine): Internals {
  return engine as unknown as Internals;
}

describe("MusicEngine", () => {
  let createdUrls: string[];
  let revokedUrls: string[];

  beforeEach(() => {
    createdUrls = [];
    revokedUrls = [];
    FakeAudio.failNextLoad = false;
    FakeAudio.rejectNextPlay = false;
    vi.stubGlobal("Audio", FakeAudio);
    vi.stubGlobal("AudioContext", FakeAudioContext);
    vi.spyOn(URL, "createObjectURL").mockImplementation(() => {
      const url = `blob:music-${createdUrls.length + 1}`;
      createdUrls.push(url);
      return url;
    });
    vi.spyOn(URL, "revokeObjectURL").mockImplementation((url: string) => {
      revokedUrls.push(url);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("loads a file through a Blob URL and runs the play state machine", async () => {
    const engine = new MusicEngine();
    expect(await engine.loadFile(new ArrayBuffer(16), { name: "track.mp3" })).toBe(true);
    expect(engine.status).toBe("paused");
    expect(engine.kind).toBe("file");
    expect(engine.duration).toBe(120);
    expect(engine.stream).not.toBeNull();
    expect(internals(engine).blobUrl).toBe("blob:music-1");

    expect(await engine.play()).toBe(true);
    expect(engine.status).toBe("playing");
    expect(engine.playing).toBe(true);

    internals(engine).audio!.currentTime = 30;
    engine.pause();
    expect(engine.status).toBe("paused");
    expect(engine.position).toBe(30);
    expect(internals(engine).audio!.paused).toBe(true);

    expect(await engine.resume()).toBe(true);
    expect(engine.status).toBe("playing");

    internals(engine).audio!.currentTime = 42;
    expect(await engine.restart()).toBe(true);
    expect(internals(engine).audio!.currentTime).toBe(0);
    expect(engine.position).toBe(0);
    expect(engine.status).toBe("playing");
  });

  it("moves to ended when loop is off and keeps playing when loop is on", async () => {
    const engine = new MusicEngine();
    await engine.loadFile(new ArrayBuffer(8), { name: "track.ogg" });
    await engine.play();

    engine.setLoop(false);
    internals(engine).audio!.dispatch("ended");
    expect(engine.status).toBe("ended");

    expect(await engine.play()).toBe(true);
    expect(internals(engine).audio!.currentTime).toBe(0);

    engine.setLoop(true);
    expect(internals(engine).audio!.loop).toBe(true);
    internals(engine).audio!.dispatch("ended");
    expect(engine.status).toBe("playing");
  });

  it("keeps the shared stream volume independent from the local monitor and mute", async () => {
    const engine = new MusicEngine();
    engine.ensureStream();
    const state = internals(engine);
    expect(state.streamGain.gain.value).toBeCloseTo(0.8);
    expect(state.localGain.gain.value).toBeCloseTo(0.64);

    engine.setStreamVolume(25);
    expect(state.streamGain.gain.value).toBeCloseTo(0.25);
    expect(state.localGain.gain.value).toBeCloseTo(0.64);

    engine.setLocalVolume(50);
    expect(state.localGain.gain.value).toBeCloseTo(0.4);
    engine.setLocalMuted(true);
    expect(state.localGain.gain.value).toBe(0);
    expect(state.streamGain.gain.value).toBeCloseTo(0.25);
    engine.setLocalMuted(false);
    expect(state.localGain.gain.value).toBeCloseTo(0.4);
  });

  it("handles load and play rejections without leaving a half-loaded source", async () => {
    const engine = new MusicEngine();
    FakeAudio.failNextLoad = true;
    expect(await engine.loadFile(new ArrayBuffer(8), { name: "broken.mp3" })).toBe(false);
    expect(engine.status).toBe("error");
    expect(engine.error).toBe("load");
    expect(revokedUrls).toEqual(["blob:music-1"]);

    FakeAudio.failNextLoad = false;
    expect(await engine.loadFile(new ArrayBuffer(8), { name: "fine.mp3" })).toBe(true);
    FakeAudio.rejectNextPlay = true;
    expect(await engine.play()).toBe(false);
    expect(engine.status).toBe("paused");
    expect(engine.error).toBe("play");

    FakeAudio.rejectNextPlay = false;
    expect(await engine.play()).toBe(true);
    expect(engine.error).toBeNull();
  });

  it("releases the Blob URL and closes the AudioContext on dispose", async () => {
    const engine = new MusicEngine();
    await engine.loadFile(new ArrayBuffer(8), { name: "track.wav" });
    await engine.play();
    const context = internals(engine).context;

    engine.dispose();
    expect(engine.status).toBe("idle");
    expect(engine.stream).toBeNull();
    expect(engine.kind).toBeNull();
    expect(context.state).toBe("closed");
    expect(revokedUrls).toEqual(["blob:music-1"]);
  });

  it("loads, pauses and restarts bundled ambience through the file pipeline", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      arrayBuffer: async () => new ArrayBuffer(16),
    }));
    vi.stubGlobal("fetch", fetchMock);
    const engine = new MusicEngine();

    expect(await engine.loadAtmosphere("rain")).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(engine.kind).toBe("atmosphere");
    expect(engine.preset).toBe("rain");
    expect(engine.status).toBe("paused");
    expect(engine.duration).toBe(120);

    expect(await engine.play()).toBe(true);
    expect(engine.status).toBe("playing");
    engine.pause();
    expect(engine.status).toBe("paused");

    expect(await engine.restart()).toBe(true);
    expect(internals(engine).audio!.currentTime).toBe(0);
    expect(engine.status).toBe("playing");
  });

  it("reports load error when a bundled ambience asset cannot be fetched", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, arrayBuffer: async () => new ArrayBuffer(0) })),
    );
    const engine = new MusicEngine();
    expect(await engine.loadAtmosphere("fire")).toBe(false);
    expect(engine.status).toBe("error");
    expect(engine.error).toBe("load");
  });

  it("maps music file extensions to MIME types", () => {
    expect(mimeForMusicName("track.mp3")).toBe("audio/mpeg");
    expect(mimeForMusicName("track.ogg")).toBe("audio/ogg");
    expect(mimeForMusicName("track.m4a")).toBe("audio/mp4");
    expect(mimeForMusicName("unknown")).toBe("audio/mpeg");
  });
});
