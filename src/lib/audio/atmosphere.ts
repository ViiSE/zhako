import fireUrl from "./ambience/fire.ogg?url";
import rainUrl from "./ambience/rain.ogg?url";
import windUrl from "./ambience/wind.ogg?url";

export const ATMOSPHERE_PRESETS = ["rain", "fire", "wind"] as const;
export type AtmospherePreset = (typeof ATMOSPHERE_PRESETS)[number];

export const ATMOSPHERE_SECONDS = 60;

const ATMOSPHERE_URLS: Record<AtmospherePreset, string> = {
  rain: rainUrl,
  fire: fireUrl,
  wind: windUrl,
};

/** Bundled CC0 seamless loops (see THIRD_PARTY_NOTICES.md). */
export function atmosphereUrl(preset: AtmospherePreset): string {
  return ATMOSPHERE_URLS[preset];
}
