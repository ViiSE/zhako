import { blake3 } from "@noble/hashes/blake3.js";
import { utf8ToBytes } from "@noble/hashes/utils.js";

/**
 * 64 visually distinct animal emoji. Six bits select one entry, which gives
 * four emoji (24 bits) per verification string — the same shape as Signal's
 * safety numbers, but easier to compare out loud.
 */
export const SAS_EMOJI = [
  "🐶",
  "🐱",
  "🦊",
  "🐻",
  "🐼",
  "🐨",
  "🐯",
  "🦁",
  "🐮",
  "🐷",
  "🐸",
  "🐵",
  "🐔",
  "🐧",
  "🐦",
  "🦆",
  "🦉",
  "🦇",
  "🐺",
  "🐗",
  "🐴",
  "🦄",
  "🐝",
  "🐛",
  "🦋",
  "🐌",
  "🐞",
  "🐢",
  "🐍",
  "🦎",
  "🐙",
  "🦑",
  "🦐",
  "🦞",
  "🦀",
  "🐡",
  "🐠",
  "🐟",
  "🐬",
  "🐳",
  "🐊",
  "🐅",
  "🐆",
  "🦓",
  "🦍",
  "🦧",
  "🐘",
  "🦛",
  "🦏",
  "🐪",
  "🐫",
  "🦒",
  "🦘",
  "🐃",
  "🐂",
  "🐄",
  "🐎",
  "🐖",
  "🐏",
  "🐑",
  "🦙",
  "🐐",
  "🦌",
  "🐕",
] as const;

// 32 symbols so each character consumes exactly five bits. `0` is display-only
// here; the room code alphabet intentionally excludes it to avoid confusion.
const SHORT_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ234567890";

function digestEmoji(input: string): string[] {
  const digest = blake3(utf8ToBytes(input));
  return Array.from(digest.slice(0, 4), (byte) => SAS_EMOJI[byte & 0x3f]);
}

// Roster updates replace the peer array on every level change. Hashing is cheap
// but not free; these small caches keep SAS/seal work off the 10 Hz VAD path.
const sasCache = new Map<string, string[]>();
const sealCache = new Map<string, string[]>();
const shortIdCache = new Map<string, string>();

function remember<T>(cache: Map<string, T>, key: string, value: T): T {
  if (cache.size >= 128) cache.clear();
  cache.set(key, value);
  return value;
}

/** Per-participant safety code: four emoji derived from room + user id. */
export function sasEmoji(roomId: string, userId: string): string[] {
  const key = `${roomId}:${userId}`;
  const cached = sasCache.get(key);
  return cached ? [...cached] : remember(sasCache, key, digestEmoji(key));
}

/**
 * Roster seal: four emoji over the sorted set of participant ids. When every
 * participant sees the same seal, everyone has the same roster.
 */
export function rosterSeal(roomId: string, userIds: string[]): string[] {
  const sorted = [...new Set(userIds)].sort();
  const key = `${roomId}:seal:${sorted.join(",")}`;
  const cached = sealCache.get(key);
  return cached ? [...cached] : remember(sealCache, key, digestEmoji(key));
}

/** Stable 6-character base32 display id, independent of the room. */
export function shortUserId(userId: string): string {
  const cached = shortIdCache.get(userId);
  if (cached) return cached;

  const digest = blake3(utf8ToBytes(`zhako:user:${userId}`));
  let buffer = 0;
  let bits = 0;
  let out = "";
  for (const byte of digest) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += SHORT_ALPHABET[(buffer >>> (bits - 5)) & 31];
      bits -= 5;
      if (out.length === 6) return remember(shortIdCache, userId, out);
    }
  }
  return remember(shortIdCache, userId, out.padEnd(6, SHORT_ALPHABET[0]));
}
