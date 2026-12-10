import { describe, expect, it } from "vitest";
import { rosterSeal, sasEmoji, shortUserId } from "./sas";

const ROOM = "0123456789abcdef";

describe("sasEmoji", () => {
  it("matches a fixed vector", () => {
    expect(sasEmoji(ROOM, "user-1")).toEqual(["🦞", "🐔", "🦏", "🐼"]);
  });

  it("is deterministic and room-bound", () => {
    expect(sasEmoji(ROOM, "user-1")).toEqual(sasEmoji(ROOM, "user-1"));
    expect(sasEmoji(ROOM, "user-1")).not.toEqual(sasEmoji("fedcba9876543210", "user-1"));
  });
});

describe("rosterSeal", () => {
  it("matches a fixed vector", () => {
    expect(rosterSeal(ROOM, ["user-2", "user-1", "user-3"])).toEqual(["🦎", "🐆", "🐐", "🐔"]);
  });

  it("does not depend on order or duplicates", () => {
    expect(rosterSeal(ROOM, ["user-1", "user-2", "user-3"])).toEqual(
      rosterSeal(ROOM, ["user-3", "user-1", "user-2", "user-1"]),
    );
  });
});

describe("shortUserId", () => {
  it("matches a fixed vector", () => {
    expect(shortUserId("user-1")).toBe("W484V5");
  });

  it("always returns six base32 characters", () => {
    for (const id of ["a", "user-1", "NcU6V2m0U3Cg1w5z8bQpXw"]) {
      expect(shortUserId(id)).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ234567890]{6}$/);
    }
  });
});
