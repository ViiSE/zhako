import { normalizeDisplayName } from "./name";

/** Presence payload broadcast to everyone in the room. */
export type RoomPresence = {
  muted: boolean;
  name: string;
  avatarVersion?: string;
};

/**
 * Reads both the current payload and the older `{ muted }` shape. Missing or
 * malformed names normalize to an empty string, which keeps the guest label.
 */
export function presenceFrom(value: Partial<RoomPresence> | null | undefined): RoomPresence {
  const avatarVersion =
    typeof value?.avatarVersion === "string" && value.avatarVersion.length > 0
      ? value.avatarVersion.slice(0, 64)
      : "";
  return {
    muted: value?.muted === true,
    name: normalizeDisplayName(value?.name),
    ...(avatarVersion ? { avatarVersion } : {}),
  };
}
