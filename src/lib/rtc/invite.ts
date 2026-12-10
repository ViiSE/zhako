import { isValidRoomCode, normalizeRoomCode } from "./code";

/** Deep link that opens the join screen with the room code prefilled. */
export function inviteUrl(code: string): string {
  return `zhako://join/${normalizeRoomCode(code)}`;
}

/**
 * Accept only `zhako://join/<code>`. Also tolerates `zhako:///join/<code>` and
 * `zhako:join/<code>` because browsers and shells normalize custom schemes
 * differently. Everything else is ignored.
 */
export function parseJoinDeepLink(value: string): string | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "zhako:") return null;

  const parts = `${url.hostname}/${url.pathname}`.split("/").filter(Boolean);
  if (parts[0]?.toLowerCase() !== "join") return null;

  const code = normalizeRoomCode(parts.slice(1).join(""));
  return isValidRoomCode(code) ? code : null;
}
