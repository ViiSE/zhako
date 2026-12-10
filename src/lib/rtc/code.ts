import { blake3 } from "@noble/hashes/blake3.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const ROOM_CODE_LENGTH = 20;
export const ROOM_CODE_GROUPS = 5;

/** Uppercase, strip separators and characters that are easy to confuse (0/O/1/I/L). */
export function normalizeRoomCode(input: string): string {
  return input
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .split("")
    .filter((char) => ALPHABET.includes(char))
    .join("")
    .slice(0, ROOM_CODE_LENGTH);
}

/** XXXX-XXXX-XXXX-XXXX-XXXX */
export function formatRoomCode(input: string): string {
  const code = normalizeRoomCode(input);
  return code.match(/.{1,4}/g)?.join("-") ?? "";
}

export function isValidRoomCode(input: string): boolean {
  return normalizeRoomCode(input).length === ROOM_CODE_LENGTH;
}

export function generateRoomCode(): string {
  const bytes = new Uint8Array(ROOM_CODE_LENGTH);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => ALPHABET[byte % ALPHABET.length]).join("");
}

/**
 * Public discovery id for a room. The code itself never goes to the relay;
 * the full code is used separately as the Trystero password.
 */
export function roomIdForCode(input: string): string {
  const code = normalizeRoomCode(input);
  const digest = blake3(utf8ToBytes(`zhako:room:${code}`));
  return bytesToHex(digest).slice(0, 16);
}
