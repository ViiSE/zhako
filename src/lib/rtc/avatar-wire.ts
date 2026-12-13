/** Small, validated avatar payload sent over a WebRTC data channel. */
export type AvatarWire = {
  version: string;
  data: string;
};

export const MAX_AVATAR_WIRE_BYTES = 200_000;
export const MAX_AVATAR_FILE_BYTES = 2 * 1024 * 1024;

const DATA_URL = /^data:image\/(?:webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/;
const VERSION = /^[a-f0-9]{8,64}$/;

export function isAvatarDataUrl(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 32 &&
    value.length <= MAX_AVATAR_WIRE_BYTES &&
    DATA_URL.test(value)
  );
}

export function normalizeAvatarWire(value: unknown): AvatarWire | null {
  if (!value || typeof value !== "object") return null;
  const wire = value as Partial<AvatarWire>;
  if (wire.version === "" && wire.data === "") return { version: "", data: "" };
  if (typeof wire.version !== "string" || !VERSION.test(wire.version)) return null;
  if (!isAvatarDataUrl(wire.data)) return null;
  return { version: wire.version, data: wire.data };
}
