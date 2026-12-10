import { isTauri } from "@tauri-apps/api/core";
import { getCurrent, onOpenUrl } from "@tauri-apps/plugin-deep-link";
import { parseJoinDeepLink } from "./rtc/invite";

/**
 * Feeds the initial launch URL and every later `zhako://join/...` event to the
 * app. Returns an unsubscribe function; browser sessions are a no-op.
 */
export async function listenForJoinLinks(handler: (code: string) => void): Promise<() => void> {
  if (!isTauri()) return () => {};

  const consume = (urls: string[] | null) => {
    for (const value of urls ?? []) {
      const code = parseJoinDeepLink(value);
      if (code) {
        handler(code);
        return;
      }
    }
  };

  try {
    consume(await getCurrent());
    return await onOpenUrl(consume);
  } catch (error) {
    console.error("[zhako] deep-link listener failed", error);
    return () => {};
  }
}
