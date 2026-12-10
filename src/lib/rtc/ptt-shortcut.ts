import { isTauri } from "@tauri-apps/api/core";
import { register, unregister } from "@tauri-apps/plugin-global-shortcut";

export const DEFAULT_PTT_SHORTCUT = "CommandOrControl+Shift+Space";

type PttHandlers = {
  onPress: () => void;
  onRelease: () => void;
};

/**
 * Registers push-to-talk globally. Returns an unregister function. Browser dev
 * sessions (outside Tauri) intentionally get a no-op.
 */
export async function registerPttShortcut(
  shortcut: string,
  handlers: PttHandlers,
): Promise<() => Promise<void>> {
  if (!isTauri()) return async () => {};

  let pressed = false;
  await register(shortcut, (event) => {
    if (event.state === "Pressed") {
      if (pressed) return;
      pressed = true;
      handlers.onPress();
      return;
    }
    if (!pressed) return;
    pressed = false;
    handlers.onRelease();
  });

  return async () => {
    if (pressed) {
      pressed = false;
      handlers.onRelease();
    }
    await unregister(shortcut);
  };
}
