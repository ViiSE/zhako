export type NoiseMode = "off" | "standard" | "enhanced";

export const DEFAULT_NOISE_MODE: NoiseMode = "standard";

export const NOISE_MODES: NoiseMode[] = ["off", "standard", "enhanced"];

export function normalizeNoiseMode(value: unknown): NoiseMode {
  return value === "off" || value === "standard" || value === "enhanced"
    ? value
    : DEFAULT_NOISE_MODE;
}

/**
 * Whether the browser/WebView noise suppressor should be requested for a
 * microphone stream. Enhanced mode runs RNNoise instead, so the built-in
 * suppressor is disabled there to avoid double processing.
 */
export function browserNoiseSuppression(mode: NoiseMode, processed: boolean): boolean {
  return processed && mode === "standard";
}

/** Mode to use when RNNoise initialization fails: enhanced degrades to standard. */
export function fallbackNoiseMode(mode: NoiseMode): NoiseMode {
  return mode === "enhanced" ? "standard" : mode;
}
