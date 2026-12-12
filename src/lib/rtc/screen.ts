import type { PeerInfo } from "trystero";
import { ru } from "../i18n/ru";

export type ScreenErrorCode =
  "denied" | "not-found" | "not-readable" | "aborted" | "security" | "unsupported" | "unknown";

export class ScreenError extends Error {
  readonly code: ScreenErrorCode;

  constructor(code: ScreenErrorCode, message: string) {
    super(message);
    this.name = "ScreenError";
    this.code = code;
  }
}

export function mapScreenError(error: unknown): ScreenError {
  if (error instanceof ScreenError) return error;
  const name =
    error instanceof DOMException || error instanceof Error
      ? error.name
      : typeof error === "string"
        ? error
        : "";

  switch (name) {
    case "NotAllowedError":
      return new ScreenError("denied", ru.screen.errors.denied);
    case "NotFoundError":
      return new ScreenError("not-found", ru.screen.errors.notFound);
    case "NotReadableError":
      return new ScreenError("not-readable", ru.screen.errors.notReadable);
    case "AbortError":
      return new ScreenError("aborted", ru.screen.errors.aborted);
    case "SecurityError":
      return new ScreenError("security", ru.screen.errors.security);
    case "TypeError":
      return new ScreenError("unsupported", ru.screen.errors.unsupported);
    default:
      return new ScreenError("unknown", ru.screen.errors.unknown);
  }
}

/** 1080p at 15 fps is the sweet spot for text readability in a mesh call. */
export const SCREEN_CONSTRAINTS: DisplayMediaStreamOptions = {
  video: {
    width: { ideal: 1920, max: 1920 },
    height: { ideal: 1080, max: 1080 },
    frameRate: { ideal: 15, max: 30 },
  },
  audio: false,
};

export type ScreenMetadata = {
  kind: "screen";
  hasAudio: boolean;
};

export function isScreenMetadata(value: unknown): value is ScreenMetadata {
  if (!value || typeof value !== "object") return false;
  const metadata = value as Record<string, unknown>;
  return metadata.kind === "screen" && typeof metadata.hasAudio === "boolean";
}

export function screenMetadata(hasAudio = false): ScreenMetadata {
  return { kind: "screen", hasAudio };
}

/** Requests a display track. Must be called from a user gesture. */
export async function startScreenCapture(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getDisplayMedia) {
    throw new ScreenError("unsupported", ru.screen.errors.unsupported);
  }

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia(SCREEN_CONSTRAINTS);
  } catch (error) {
    throw mapScreenError(error);
  }

  const track = stream.getVideoTracks()[0];
  if (!track) {
    stopScreenCapture(stream);
    throw new ScreenError("not-found", ru.screen.errors.noVideoTrack);
  }

  // Prefer sharp text over motion smoothing for code and slides.
  track.contentHint = "detail";
  return stream;
}

export function stopScreenCapture(stream: MediaStream | null): void {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    try {
      track.stop();
    } catch {
      // A track may already be ended by the browser or the OS picker.
    }
  }
}

/**
 * Caps the screen video bitrate on every peer connection. The transceiver
 * parameters are best-effort: a browser may reject an encoding update while
 * renegotiation is in flight, and the stream still works at its default rate.
 */
export async function applyScreenSenderParams(
  peers: Record<string, PeerInfo>,
  track: MediaStreamTrack | null,
): Promise<void> {
  if (!track) return;

  await Promise.allSettled(
    Object.values(peers).map(async (peer) => {
      const connection = peer.connection;
      if (!connection) return;

      for (const sender of connection.getSenders()) {
        if (sender.track !== track) continue;
        try {
          const params = sender.getParameters();
          if (!params.encodings || params.encodings.length === 0) {
            params.encodings = [{}];
          }
          const encoding = params.encodings[0];
          if (encoding) {
            encoding.maxBitrate = 2_000_000;
            encoding.maxFramerate = 30;
          }
          params.degradationPreference = "maintain-resolution";
          await sender.setParameters(params);
        } catch {
          // Default sender parameters are still valid.
        }
      }
    }),
  );
}

/** Keeps the first active presenter; a second one is ignored by the UI. */
export type ScreenState = {
  active: boolean;
  hasAudio: boolean;
};
