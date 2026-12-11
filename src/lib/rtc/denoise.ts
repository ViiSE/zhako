import { RnnoiseWorkletNode, loadRnnoise } from "@sapphi-red/web-noise-suppressor";
// Vite emits these files into dist/assets in production and serves them from
// the dev server in development. No CDN or runtime network request is involved.
import rnnoiseWorkletUrl from "@sapphi-red/web-noise-suppressor/rnnoiseWorklet.js?url";
import rnnoiseWasmUrl from "@sapphi-red/web-noise-suppressor/rnnoise.wasm?url";
import rnnoiseSimdWasmUrl from "@sapphi-red/web-noise-suppressor/rnnoise_simd.wasm?url";

/** RNNoise is trained for 48 kHz mono; the AudioContext resamples the mic. */
export const DENOISE_SAMPLE_RATE = 48000;

export type DenoisePipeline = {
  /** Processed mono stream that can be sent to peers or an analyser. */
  stream: MediaStream;
  track: MediaStreamTrack;
  dispose: () => void;
};

export class DenoiseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DenoiseError";
  }
}

let wasmBinary: Promise<ArrayBuffer> | null = null;

/** The 150 kB model is immutable, so fetch it once per app session. */
function loadWasmBinary(): Promise<ArrayBuffer> {
  wasmBinary ??= loadRnnoise({
    url: rnnoiseWasmUrl,
    simdUrl: rnnoiseSimdWasmUrl,
  }).catch((error) => {
    wasmBinary = null;
    throw error;
  });
  return wasmBinary;
}

/**
 * Builds mic -> MediaStreamAudioSourceNode -> RNNoise AudioWorklet ->
 * MediaStreamAudioDestinationNode. The pipeline owns its AudioContext and the
 * processed track; the caller keeps ownership of the input stream.
 */
export async function createDenoisedStream(input: MediaStream): Promise<DenoisePipeline> {
  if (typeof AudioContext === "undefined" || typeof AudioWorkletNode === "undefined") {
    throw new DenoiseError("AudioWorklet is not supported");
  }
  if (!input.getAudioTracks().length) {
    throw new DenoiseError("Input stream has no audio track");
  }

  const context = new AudioContext({
    sampleRate: DENOISE_SAMPLE_RATE,
    latencyHint: "interactive",
  });
  let source: MediaStreamAudioSourceNode | null = null;
  let node: RnnoiseWorkletNode | null = null;
  let destination: MediaStreamAudioDestinationNode | null = null;
  let track: MediaStreamTrack | null = null;

  const dispose = () => {
    try {
      source?.disconnect();
    } catch {
      // Already disconnected.
    }
    try {
      destination?.disconnect();
    } catch {
      // Already disconnected.
    }
    try {
      node?.disconnect();
    } catch {
      // Already disconnected.
    }
    try {
      node?.destroy();
    } catch {
      // Worklet may not have finished loading.
    }
    track?.stop();
    source = null;
    node = null;
    destination = null;
    track = null;
    if (context.state !== "closed") void context.close().catch(() => {});
  };

  try {
    // The app starts audio after a click; resume also covers mode switches.
    await context.resume();
    if (context.state !== "running") {
      throw new DenoiseError("AudioContext did not start");
    }
    if (context.sampleRate !== DENOISE_SAMPLE_RATE) {
      throw new DenoiseError(`Unexpected AudioContext sample rate: ${context.sampleRate}`);
    }

    const binary = await loadWasmBinary();
    await context.audioWorklet.addModule(rnnoiseWorkletUrl);

    source = context.createMediaStreamSource(input);
    node = new RnnoiseWorkletNode(context, { wasmBinary: binary, maxChannels: 1 });
    destination = context.createMediaStreamDestination();
    // Keep the outgoing track mono; the worklet processes a single channel.
    destination.channelCount = 1;
    destination.channelCountMode = "explicit";
    source.connect(node).connect(destination);

    track = destination.stream.getAudioTracks()[0] ?? null;
    if (!track) throw new DenoiseError("RNNoise did not produce an audio track");

    return { stream: destination.stream, track, dispose };
  } catch (error) {
    dispose();
    if (error instanceof DenoiseError) throw error;
    throw new DenoiseError(error instanceof Error ? error.message : String(error));
  }
}
