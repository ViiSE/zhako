import { describe, expect, it } from "vitest";
import {
  browserNoiseSuppression,
  DEFAULT_NOISE_MODE,
  fallbackNoiseMode,
  normalizeNoiseMode,
} from "./noise";

describe("normalizeNoiseMode", () => {
  it("keeps valid modes", () => {
    expect(normalizeNoiseMode("off")).toBe("off");
    expect(normalizeNoiseMode("standard")).toBe("standard");
    expect(normalizeNoiseMode("enhanced")).toBe("enhanced");
  });

  it("falls back to standard for unknown values", () => {
    expect(normalizeNoiseMode(undefined)).toBe(DEFAULT_NOISE_MODE);
    expect(normalizeNoiseMode(null)).toBe(DEFAULT_NOISE_MODE);
    expect(normalizeNoiseMode("noise")).toBe(DEFAULT_NOISE_MODE);
    expect(normalizeNoiseMode(1)).toBe(DEFAULT_NOISE_MODE);
  });
});

describe("browserNoiseSuppression", () => {
  it("disables all browser processing for raw streams", () => {
    expect(browserNoiseSuppression("off", false)).toBe(false);
    expect(browserNoiseSuppression("standard", false)).toBe(false);
    expect(browserNoiseSuppression("enhanced", false)).toBe(false);
  });

  it("maps sender modes to the browser constraint", () => {
    expect(browserNoiseSuppression("off", true)).toBe(false);
    expect(browserNoiseSuppression("standard", true)).toBe(true);
    // Enhanced uses RNNoise instead; the browser suppressor stays off.
    expect(browserNoiseSuppression("enhanced", true)).toBe(false);
  });
});

describe("fallbackNoiseMode", () => {
  it("degrades enhanced to standard and leaves other modes alone", () => {
    expect(fallbackNoiseMode("enhanced")).toBe("standard");
    expect(fallbackNoiseMode("standard")).toBe("standard");
    expect(fallbackNoiseMode("off")).toBe("off");
  });
});
