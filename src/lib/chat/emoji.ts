import type { EmojiEntry } from "./emoji-data";

export type EmojiInsert = { text: string; caret: number };

export function insertEmoji(
  text: string,
  selectionStart: number,
  selectionEnd: number,
  emoji: string,
  maxLength: number,
): EmojiInsert | null {
  const start = Math.max(0, Math.min(selectionStart, text.length));
  const end = Math.max(start, Math.min(selectionEnd, text.length));
  const next = text.slice(0, start) + emoji + text.slice(end);
  if (Array.from(next).length > maxLength) return null;
  return { text: next, caret: start + emoji.length };
}

export function pushRecent(recent: string[], char: string, limit = 24): string[] {
  return [char, ...recent.filter((item) => item !== char)].slice(0, limit);
}

export function recentEntries(recent: string[], all: EmojiEntry[]): EmojiEntry[] {
  const byChar = new Map(all.map((entry) => [entry.char, entry]));
  return recent
    .map((char) => byChar.get(char))
    .filter((entry): entry is EmojiEntry => Boolean(entry));
}
