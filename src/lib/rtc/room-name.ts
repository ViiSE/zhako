export const ROOM_NAME_MAX = 32;

export type RoomNameState = {
  name: string;
  updatedAt: number;
  updatedBy: string;
};

/** Keeps room names short, single-line and free of control characters. */
export function normalizeRoomName(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .normalize("NFKC")
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, ROOM_NAME_MAX)
    .trim();
}

export function defaultRoomName(code: string): string {
  const tail = code
    .replace(/[^A-Za-z0-9]/g, "")
    .slice(-4)
    .toUpperCase();
  return tail ? `Комната ${tail}` : "Комната";
}

export function normalizeRoomNameState(value: unknown): RoomNameState | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const name = normalizeRoomName(raw.name);
  const updatedAt =
    typeof raw.updatedAt === "number" && Number.isFinite(raw.updatedAt) ? raw.updatedAt : 0;
  const updatedBy = typeof raw.updatedBy === "string" ? raw.updatedBy.slice(0, 128) : "";
  if (!name || updatedAt <= 0 || !updatedBy) return null;
  return { name, updatedAt, updatedBy };
}

/** Last-write-wins by timestamp; equal timestamps fall back to userId. */
export function isNewerRoomName(next: RoomNameState, current: RoomNameState | null): boolean {
  if (!current) return true;
  if (next.updatedAt !== current.updatedAt) return next.updatedAt > current.updatedAt;
  return next.updatedBy > current.updatedBy;
}
