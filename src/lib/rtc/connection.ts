import type { ZhakoRoom } from "./room";

/** Shared handle for UI-driven actions (mute state, stats). */
export const activeRoom: { current: ZhakoRoom | null } = { current: null };
