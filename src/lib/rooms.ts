import { defaultRoomName, normalizeRoomName } from "./rtc/room-name";
import { settings, type RoomHistoryEntry } from "./stores/settings.svelte";

export const MAX_RECENT_ROOMS = 50;

export type RoomRecordInput = {
  roomId: string;
  code: string;
  name?: string;
  lastJoinedAt?: number;
};

export function roomTitle(record: Pick<RoomHistoryEntry, "code" | "name">): string {
  return normalizeRoomName(record.name) || defaultRoomName(record.code);
}

/** Pure merge used by the store and unit tests. */
export function mergeRoomRecord(
  rooms: RoomHistoryEntry[],
  input: RoomRecordInput,
  now = Date.now(),
): RoomHistoryEntry[] {
  const existing = rooms.find((room) => room.roomId === input.roomId);
  const record: RoomHistoryEntry = {
    roomId: input.roomId,
    code: input.code,
    name: normalizeRoomName(input.name) || existing?.name || defaultRoomName(input.code),
    lastJoinedAt: input.lastJoinedAt ?? now,
  };
  return [record, ...rooms.filter((room) => room.roomId !== input.roomId)]
    .sort((a, b) => b.lastJoinedAt - a.lastJoinedAt)
    .slice(0, MAX_RECENT_ROOMS);
}

export function recentRooms(): RoomHistoryEntry[] {
  return [...settings.values.rooms].sort((a, b) => b.lastJoinedAt - a.lastJoinedAt);
}

export function upsertRoom(input: RoomRecordInput): void {
  void settings.update({ rooms: mergeRoomRecord(settings.values.rooms, input) });
}

export function removeRoom(roomId: string): void {
  void settings.update({
    rooms: settings.values.rooms.filter((room) => room.roomId !== roomId),
  });
}
