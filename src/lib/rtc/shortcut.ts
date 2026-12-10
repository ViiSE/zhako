const NAMED_KEYS: Record<string, string> = {
  Space: "Space",
  ArrowUp: "ArrowUp",
  ArrowDown: "ArrowDown",
  ArrowLeft: "ArrowLeft",
  ArrowRight: "ArrowRight",
  Home: "Home",
  End: "End",
  PageUp: "PageUp",
  PageDown: "PageDown",
  Insert: "Insert",
  Delete: "Delete",
  Tab: "Tab",
  Backspace: "Backspace",
  Enter: "Enter",
};

export type AcceleratorResult = {
  accelerator: string | null;
  needsModifier: boolean;
};

/**
 * Turns a keydown into Tauri's accelerator syntax. Function keys may stand
 * alone; everything else needs Ctrl/Cmd or Alt so the app cannot swallow plain
 * typing.
 */
export function acceleratorFromEvent(event: KeyboardEvent): AcceleratorResult {
  let key: string | null = null;
  if (/^Key[A-Z]$/.test(event.code)) key = event.code.slice(3);
  else if (/^Digit[0-9]$/.test(event.code)) key = event.code.slice(5);
  else if (/^F([1-9]|1[0-9]|2[0-4])$/.test(event.code)) key = event.code;
  else key = NAMED_KEYS[event.code] ?? null;

  if (!key) return { accelerator: null, needsModifier: false };

  const modifiers: string[] = [];
  if (event.ctrlKey || event.metaKey) modifiers.push("CommandOrControl");
  if (event.altKey) modifiers.push("Alt");
  if (event.shiftKey) modifiers.push("Shift");

  const needsModifier = modifiers.length === 0 && !key.startsWith("F");
  if (needsModifier) return { accelerator: null, needsModifier: true };

  return { accelerator: [...modifiers, key].join("+"), needsModifier: false };
}
