import { describe, expect, it } from "vitest";
import {
  ROOM_NAME_MAX,
  defaultRoomName,
  isNewerRoomName,
  normalizeRoomName,
  normalizeRoomNameState,
  type RoomNameState,
} from "./room-name";

describe("room name", () => {
  it("trims, collapses spaces and strips control characters", () => {
    expect(normalizeRoomName("  Вечерний\u0000   созвон  ")).toBe("Вечерний созвон");
    expect(normalizeRoomName("x".repeat(ROOM_NAME_MAX + 10))).toHaveLength(ROOM_NAME_MAX);
    expect(normalizeRoomName(null)).toBe("");
  });

  it("builds a short default name from the code", () => {
    expect(defaultRoomName("ABCD-EFGH-JKMN-PQRS-TUVW")).toBe("Комната TUVW");
    expect(defaultRoomName("")).toBe("Комната");
  });

  it("validates wire state", () => {
    expect(
      normalizeRoomNameState({ name: "  Созвон ", updatedAt: 10, updatedBy: "user-1" }),
    ).toEqual({ name: "Созвон", updatedAt: 10, updatedBy: "user-1" });
    expect(normalizeRoomNameState({ name: "", updatedAt: 10, updatedBy: "u" })).toBeNull();
    expect(normalizeRoomNameState({ name: "x", updatedAt: 0, updatedBy: "u" })).toBeNull();
  });

  it("prefers the newest timestamp and breaks ties by userId", () => {
    const base: RoomNameState = { name: "A", updatedAt: 10, updatedBy: "a" };
    expect(isNewerRoomName(base, null)).toBe(true);
    expect(isNewerRoomName({ ...base, name: "B" }, base)).toBe(false);
    expect(isNewerRoomName({ ...base, updatedAt: 11 }, base)).toBe(true);
    expect(isNewerRoomName({ ...base, updatedBy: "z" }, base)).toBe(true);
    expect(isNewerRoomName({ ...base, updatedBy: "0" }, base)).toBe(false);
  });
});
