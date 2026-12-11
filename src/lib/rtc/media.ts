import { ru } from "../i18n/ru";
import { browserNoiseSuppression, normalizeNoiseMode, type NoiseMode } from "./noise";

export type MicErrorCode =
  "denied" | "not-found" | "busy" | "insecure" | "overconstrained" | "unknown";

export class MicError extends Error {
  code: MicErrorCode;

  constructor(code: MicErrorCode, message: string) {
    super(message);
    this.name = "MicError";
    this.code = code;
  }
}

const MESSAGES: Record<MicErrorCode, string> = {
  denied: ru.errors.micDenied,
  "not-found": ru.errors.micNotFound,
  busy: ru.errors.micBusy,
  insecure: ru.errors.micInsecure,
  overconstrained: ru.errors.micOverconstrained,
  unknown: ru.errors.micUnknown,
};

export function mapMediaError(error: unknown): MicError {
  if (error instanceof MicError) return error;
  const name = error instanceof DOMException ? error.name : "";
  switch (name) {
    case "NotAllowedError":
    case "SecurityError":
      return new MicError("denied", MESSAGES.denied);
    case "NotFoundError":
    case "DevicesNotFoundError":
      return new MicError("not-found", MESSAGES["not-found"]);
    case "NotReadableError":
    case "TrackStartError":
      return new MicError("busy", MESSAGES.busy);
    case "OverconstrainedError":
    case "ConstraintNotSatisfiedError":
      return new MicError("overconstrained", MESSAGES.overconstrained);
    default:
      return new MicError("unknown", MESSAGES.unknown);
  }
}

export type MicOptions = {
  deviceId?: string;
  /** false disables AEC/NS/AGC for a clean loopback monitor. */
  processed?: boolean;
  /** Browser noise suppression mode; ignored when processed=false. */
  noiseMode?: NoiseMode;
};

export async function getMicStream(options: MicOptions = {}): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new MicError("insecure", MESSAGES.insecure);
  }

  const processed = options.processed ?? true;
  const noiseMode = normalizeNoiseMode(options.noiseMode);
  const audio: MediaTrackConstraints = {
    channelCount: 1,
    sampleRate: 48000,
    echoCancellation: processed,
    noiseSuppression: browserNoiseSuppression(noiseMode, processed),
    autoGainControl: processed,
  };
  if (options.deviceId) audio.deviceId = { exact: options.deviceId };

  try {
    return await navigator.mediaDevices.getUserMedia({ audio, video: false });
  } catch (error) {
    throw mapMediaError(error);
  }
}

export async function listDevices(): Promise<{
  inputs: MediaDeviceInfo[];
  outputs: MediaDeviceInfo[];
}> {
  if (!navigator.mediaDevices?.enumerateDevices) {
    return { inputs: [], outputs: [] };
  }
  const devices = await navigator.mediaDevices.enumerateDevices();
  return {
    inputs: devices.filter((device) => device.kind === "audioinput"),
    outputs: devices.filter((device) => device.kind === "audiooutput"),
  };
}

export function stopStream(stream: MediaStream | null): void {
  stream?.getTracks().forEach((track) => track.stop());
}

export function setStreamEnabled(stream: MediaStream | null, enabled: boolean): void {
  stream?.getAudioTracks().forEach((track) => {
    track.enabled = enabled;
  });
}
