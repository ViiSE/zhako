import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDenoisedStream, DenoiseError } from "./denoise";

const packageMock = vi.hoisted(() => ({
  loadRnnoise: vi.fn(async () => new ArrayBuffer(8)),
  nodes: [] as Array<{ args: unknown[]; destroy: ReturnType<typeof vi.fn> }>,
}));

vi.mock("@sapphi-red/web-noise-suppressor", () => {
  class RnnoiseWorkletNode {
    destroy = vi.fn();
    connect = vi.fn(() => this);
    disconnect = vi.fn();

    constructor(...args: unknown[]) {
      packageMock.nodes.push({ args, destroy: this.destroy });
    }
  }
  return { RnnoiseWorkletNode, loadRnnoise: packageMock.loadRnnoise };
});

type FakeTrack = { stop: ReturnType<typeof vi.fn>; enabled: boolean };

function fakeTrack(): FakeTrack {
  return { stop: vi.fn(), enabled: true };
}

function fakeInput(track: FakeTrack): MediaStream {
  return { getAudioTracks: () => [track] } as unknown as MediaStream;
}

type FakeContext = {
  sampleRate: number;
  state: AudioContextState;
  audioWorklet: { addModule: ReturnType<typeof vi.fn> };
  destination: object;
  resume: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
  sources: Array<{
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
  }>;
  destinations: Array<{
    channelCount: number;
    channelCountMode: string;
    stream: unknown;
    disconnect: ReturnType<typeof vi.fn>;
  }>;
};

const contexts: FakeContext[] = [];

class FakeAudioContext {
  sampleRate = 48000;
  state: AudioContextState = "running";
  destination = {};
  sources: FakeContext["sources"] = [];
  destinations: FakeContext["destinations"] = [];
  audioWorklet = { addModule: vi.fn(async () => {}) };
  resume = vi.fn(async () => {
    this.state = "running";
  });
  close = vi.fn(async () => {
    this.state = "closed";
  });

  constructor() {
    contexts.push(this as unknown as FakeContext);
  }

  createMediaStreamSource() {
    const source = {
      connect: vi.fn((target: unknown) => target),
      disconnect: vi.fn(),
    };
    this.sources.push(source);
    return source;
  }

  createMediaStreamDestination() {
    const destination = {
      channelCount: 2,
      channelCountMode: "max",
      stream: { getAudioTracks: () => [outputTrack] },
      disconnect: vi.fn(),
    };
    this.destinations.push(destination);
    return destination;
  }
}

let outputTrack: FakeTrack;

beforeEach(() => {
  contexts.length = 0;
  packageMock.nodes.length = 0;
  packageMock.loadRnnoise.mockClear();
  outputTrack = fakeTrack();
  vi.stubGlobal("AudioContext", FakeAudioContext);
  vi.stubGlobal("AudioWorkletNode", class {});
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("createDenoisedStream", () => {
  it("wires mic -> worklet -> mono destination and disposes everything", async () => {
    const input = fakeInput(fakeTrack());
    const pipeline = await createDenoisedStream(input);

    const context = contexts[0]!;
    expect(context.audioWorklet.addModule).toHaveBeenCalledTimes(1);
    expect(packageMock.loadRnnoise).toHaveBeenCalledTimes(1);
    expect(context.sources[0]!.connect).toHaveBeenCalledTimes(1);
    expect(packageMock.nodes[0]!.args[1]).toMatchObject({ maxChannels: 1 });
    expect(context.destinations[0]!.channelCount).toBe(1);
    expect(context.destinations[0]!.channelCountMode).toBe("explicit");
    expect(pipeline.track).toBe(outputTrack as unknown as MediaStreamTrack);

    pipeline.dispose();

    expect(packageMock.nodes[0]!.destroy).toHaveBeenCalledTimes(1);
    expect(context.destinations[0]!.disconnect).toHaveBeenCalledTimes(1);
    expect(outputTrack.stop).toHaveBeenCalledTimes(1);
    expect(context.close).toHaveBeenCalledTimes(1);
  });

  it("rejects cleanly when AudioWorklet is unavailable", async () => {
    vi.stubGlobal("AudioWorkletNode", undefined);
    await expect(createDenoisedStream(fakeInput(fakeTrack()))).rejects.toBeInstanceOf(DenoiseError);
    expect(contexts).toHaveLength(0);
  });

  it("closes the context if the worklet module cannot load", async () => {
    const failure = new Error("blocked by CSP");
    const pipeline = createDenoisedStream(fakeInput(fakeTrack()));
    const context = contexts[0]!;
    context.audioWorklet.addModule.mockRejectedValueOnce(failure);

    await expect(pipeline).rejects.toThrow("blocked by CSP");
    expect(context.close).toHaveBeenCalledTimes(1);
  });
});
