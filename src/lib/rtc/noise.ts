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
 * microphone stream. Enhanced mode will disable browser NS once RNNoise is
 * wired in; until then it intentionally behaves like standard.
 */
export function browserNoiseSuppression(mode: NoiseMode, processed: boolean): boolean {
  return processed && mode !== "off";
}
