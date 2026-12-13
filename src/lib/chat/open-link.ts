import { isTauri } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { isSafeHttpUrl } from "./links";

export async function openExternal(url: string): Promise<boolean> {
  if (!isSafeHttpUrl(url)) return false;
  try {
    if (isTauri()) {
      await openUrl(url);
    } else {
      window.open(url, "_blank", "noopener,noreferrer");
    }
    return true;
  } catch {
    return false;
  }
}
