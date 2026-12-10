import { describe, expect, it } from "vitest";
import {
  ROOM_CODE_LENGTH,
  formatRoomCode,
  generateRoomCode,
  isValidRoomCode,
  normalizeRoomCode,
  roomIdForCode,
} from "./code";

describe("room code", () => {
  it("normalizes case, separators and ambiguous characters", () => {
    expect(normalizeRoomCode(" abcd-efgh ijkl mnop qrst ")).toBe("ABCDEFGHJKMNPQRST");
    expect(normalizeRoomCode("A0B1C2D3E4F5G6H7J8K9")).toBe("ABC2D3E4F5G6H7J8K9");
    expect(normalizeRoomCode("a-b c_d")).toBe("ABCD");
  });

  it("formats in groups of four", () => {
    expect(formatRoomCode("ABCDEFGHJKMNPQRSTUVWX")).toBe("ABCD-EFGH-JKMN-PQRS-TUVW");
    expect(formatRoomCode("ABCD")).toBe("ABCD");
    expect(formatRoomCode("")).toBe("");
  });

  it("validates exactly 20 significant characters", () => {
    expect(isValidRoomCode(generateRoomCode())).toBe(true);
    expect(isValidRoomCode("ABCD")).toBe(false);
    expect(isValidRoomCode("ABCD-EFGH-JKMN-PQRS-TUVW")).toBe(true);
  });

  it("generates codes from the safe alphabet", () => {
    for (let i = 0; i < 32; i += 1) {
      const code = generateRoomCode();
      expect(code).toHaveLength(ROOM_CODE_LENGTH);
      expect(code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]+$/);
    }
  });
});

describe("roomIdForCode", () => {
  it("is stable for equivalent codes", () => {
    const code = "ABCD-EFGH-JKMN-PQRS-TUVW";
    expect(roomIdForCode(code)).toBe(roomIdForCode("abcdefghjkmnpqrstuvwx"));
  });

  it("is a 16-char hex id and differs between rooms", () => {
    const first = roomIdForCode("ABCD-EFGH-JKMN-PQRS-TUVW");
    const second = roomIdForCode("ABCD-EFGH-JKMN-PQRS-TUVX");
    expect(first).toMatch(/^[0-9a-f]{16}$/);
    expect(first).not.toBe(second);
  });
});
