export type SoundboardMetadata = {
  kind: "soundboard";
};

export type SoundboardEvent = {
  id: string;
  name: string;
  at: number;
};

export function isSoundboardMetadata(value: unknown): value is SoundboardMetadata {
  return (
    !!value && typeof value === "object" && (value as { kind?: unknown }).kind === "soundboard"
  );
}

export function normalizeSoundboardEvent(value: unknown): SoundboardEvent | null {
  if (!value || typeof value !== "object") return null;
  const event = value as Partial<SoundboardEvent>;
  if (
    typeof event.id !== "string" ||
    !event.id ||
    event.id.length > 128 ||
    typeof event.name !== "string" ||
    !event.name.trim() ||
    typeof event.at !== "number" ||
    !Number.isFinite(event.at)
  ) {
    return null;
  }
  return {
    id: event.id,
    name: Array.from(event.name.trim()).slice(0, 60).join(""),
    at: event.at,
  };
}
