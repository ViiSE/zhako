export const CHAT_WIDTH_MIN = 280;
export const CHAT_WIDTH_MAX = 640;
export const CHAT_WIDTH_DEFAULT = 320;
export const CHAT_WIDTH_WIDE = 520;

/** The grid needs at least ~360 px next to the panel on desktop. */
export function maxChatWidth(viewportWidth: number): number {
  if (!Number.isFinite(viewportWidth)) return CHAT_WIDTH_MAX;
  return Math.max(CHAT_WIDTH_MIN, Math.min(CHAT_WIDTH_MAX, Math.round(viewportWidth) - 360));
}

export function clampChatWidth(value: unknown, viewportWidth = CHAT_WIDTH_MAX + 360): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) return CHAT_WIDTH_DEFAULT;
  return Math.min(maxChatWidth(viewportWidth), Math.max(CHAT_WIDTH_MIN, Math.round(parsed)));
}

export function toggleChatWidth(current: number, viewportWidth: number): number {
  return current < (CHAT_WIDTH_DEFAULT + CHAT_WIDTH_WIDE) / 2
    ? clampChatWidth(CHAT_WIDTH_WIDE, viewportWidth)
    : clampChatWidth(CHAT_WIDTH_DEFAULT, viewportWidth);
}
