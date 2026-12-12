import { normalizeDisplayName } from "./name";

/** Presence payload broadcast to everyone in the room. */
export type RoomPresence = {
  muted: boolean;
  name: string;
};

/**
 * Reads both the current payload and the older `{ muted }` shape. Missing or
 * malformed names normalize to an empty string, which keeps the guest label.
 */
export function presenceFrom(value: Partial<RoomPresence> | null | undefined): RoomPresence {
  return {
    muted: value?.muted === true,
    name: normalizeDisplayName(value?.name),
  };
}
