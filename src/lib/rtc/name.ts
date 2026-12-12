import { ru } from "../i18n/ru";

/** Longest nickname kept by settings, UI and the presence payload. */
export const MAX_NAME_LENGTH = 32;

// Control characters and invisible formatting marks would let a name render as
// blank or reorder neighbouring text; both are replaced with a space.
const INVISIBLE = /[\p{Cc}\p{Cf}]/gu;

/**
 * Canonical nickname: no surrounding/repeated whitespace, no control or
 * formatting characters, at most `MAX_NAME_LENGTH` code points. An empty
 * result means "no nickname", never an error.
 */
export function normalizeDisplayName(value: unknown): string {
  if (typeof value !== "string") return "";
  const cleaned = value.replace(INVISIBLE, " ").replace(/\s+/gu, " ").trim();
  return Array.from(cleaned).slice(0, MAX_NAME_LENGTH).join("").trim();
}

/** Avatar initials: first letters of the first two words, or two letters. */
export function initialsForName(value: string): string {
  const name = normalizeDisplayName(value);
  if (!name) return "";
  const words = name.split(" ").filter(Boolean);
  if (words.length >= 2) {
    return `${Array.from(words[0])[0] ?? ""}${Array.from(words[1])[0] ?? ""}`.toUpperCase();
  }
  return Array.from(words[0] ?? "")
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

/** Stable anonymous label used when no nickname was broadcast. */
export function guestNameForUserId(userId: string): string {
  return ru.peer.guest(userId.slice(0, 4).toUpperCase());
}

/** Maps a broadcast nickname to the fields shown on a remote tile. */
export function peerNameFor(
  userId: string,
  displayName: unknown,
): { name: string; initials: string } {
  const normalized = normalizeDisplayName(displayName);
  if (normalized) return { name: normalized, initials: initialsForName(normalized) };
  const short = userId.slice(0, 4).toUpperCase();
  return {
    name: guestNameForUserId(userId),
    initials: short.slice(0, 2),
  };
}

/** Maps the local nickname to the fields shown on the self tile. */
export function selfNameFor(displayName: unknown): { name: string; initials: string } {
  const normalized = normalizeDisplayName(displayName);
  if (normalized) return { name: normalized, initials: initialsForName(normalized) };
  return { name: ru.peer.you, initials: "ВЫ" };
}
