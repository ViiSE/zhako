/**
 * Muted avatar backgrounds for the dark theme. Every colour is dark enough for
 * the `ink` foreground (#f4f5f7) to keep initials readable; colour is never the
 * only signal because the initials and name stay visible.
 */
export const AVATAR_COLORS = [
  "#454f8f", // indigo
  "#2f6b63", // teal
  "#8a4b3c", // rust
  "#5f6b35", // olive
  "#704a75", // plum
  "#3b5a78", // steel
  "#7d4359", // rose
  "#7a5a2e", // amber
  "#3f6b4a", // green
  "#505a6b", // slate
] as const;

/** FNV-1a, 32-bit. Stable across platforms and app versions. */
function hashUserId(userId: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < userId.length; index += 1) {
    hash ^= userId.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Palette slot for a user; an empty id resolves to the first colour. */
export function avatarColorIndex(userId: string): number {
  if (!userId) return 0;
  return hashUserId(userId) % AVATAR_COLORS.length;
}

/** Deterministic avatar background, identical for every peer. */
export function avatarColor(userId: string): string {
  return AVATAR_COLORS[avatarColorIndex(userId)];
}
