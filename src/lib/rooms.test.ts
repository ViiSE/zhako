import { describe, expect, it } from "vitest";
import { MAX_RECENT_ROOMS, mergeRoomRecord } from "./rooms";
import type { RoomHistoryEntry } from "./stores/settings.svelte";

const room = (id: string, code: string, name: string, at: number): RoomHistoryEntry => ({
  roomId: id,
  code,
  name,
  lastJoinedAt: at,
});

describe("recent rooms", () => {
  it("adds a room with a default name and puts it first", () => {
    const result = mergeRoomRecord([room("old", "AAAA-BBBB-CCCC-DDDD-EEEE", "Old", 1)], {
      roomId: "new",
      code: "FFFF-GGGG-HHHH-JJJJ-KKKK",
    });
    expect(result[0]).toEqual({
      roomId: "new",
      code: "FFFF-GGGG-HHHH-JJJJ-KKKK",
      name: "Комната KKKK",
      lastJoinedAt: expect.any(Number),
    });
    expect(result[1]?.roomId).toBe("old");
  });

  it("updates the same room without duplicating it", () => {
    const result = mergeRoomRecord([room("one", "code", "Old name", 1)], {
      roomId: "one",
      code: "code",
      name: "New name",
      lastJoinedAt: 2,
    });
    expect(result).toHaveLength(1);
    expect(result[0]?.name).toBe("New name");
    expect(result[0]?.lastJoinedAt).toBe(2);
  });

  it("keeps the existing name when a rename payload is empty", () => {
    const result = mergeRoomRecord([room("one", "code", "Saved", 1)], {
      roomId: "one",
      code: "code",
      name: "",
    });
    expect(result[0]?.name).toBe("Saved");
  });

  it("sorts and caps the list", () => {
    const rooms = Array.from({ length: MAX_RECENT_ROOMS + 5 }, (_, index) =>
      room(`r${index}`, `code-${index}`, `Room ${index}`, index),
    );
    const result = mergeRoomRecord(rooms, { roomId: "newest", code: "code-x", name: "Newest" });
    expect(result).toHaveLength(MAX_RECENT_ROOMS);
    expect(result[0]?.roomId).toBe("newest");
  });
});
