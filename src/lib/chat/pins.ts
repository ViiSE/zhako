import {
  historyDbPin,
  historyDbPinCount,
  historyDbPins,
  historyDbUnpin,
  storageAvailable,
  type HistoryPin,
} from "../storage/files";

export type PinnedMessage = HistoryPin;

export const PINS_MAX_PER_ROOM = 100;
export const PIN_ID_MAX_BYTES = 128;
export const PIN_TEXT_MAX_CHARS = 1000;
export const PIN_AUTHOR_MAX_CHARS = 64;
export const PIN_ATTACHMENT_MAX_CHARS = 255;
export const PIN_MIME_MAX_CHARS = 100;
const PIN_TEXT_MAX_BYTES = 1024 * 1024;
const LOCAL_PREFIX = "zhako-pins-v1:";

export type PinErrorCode = "invalid" | "limit" | "storage";

export class PinError extends Error {
  code: PinErrorCode;

  constructor(code: PinErrorCode, message?: string) {
    super(message ?? PIN_ERROR_MESSAGES[code]);
    this.name = "PinError";
    this.code = code;
  }
}

const PIN_ERROR_MESSAGES: Record<PinErrorCode, string> = {
  invalid: "Некорректное закреплённое сообщение.",
  limit: `Достигнут лимит закреплённых сообщений (${PINS_MAX_PER_ROOM}).`,
  storage: "Не удалось сохранить закреплённые сообщения.",
};

const encoder = new TextEncoder();
const CONTROL_RE = /\p{Cc}/u;
const WHITESPACE_RE = /\s/u;

function charCount(value: string): number {
  return Array.from(value).length;
}

function byteLength(value: string): number {
  return encoder.encode(value).byteLength;
}

function isValidMessageId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    byteLength(value) <= PIN_ID_MAX_BYTES &&
    !CONTROL_RE.test(value) &&
    !WHITESPACE_RE.test(value)
  );
}

function normalizeOptionalString(value: unknown, maxChars: number): string | null | undefined {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed || charCount(trimmed) > maxChars || CONTROL_RE.test(trimmed)) return undefined;
  return trimmed;
}

/** Mirrors the Rust validation in `history_db.rs` so bad snapshots never reach storage. */
export function normalizePinnedMessage(value: unknown): PinnedMessage | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const candidate = value as Record<string, unknown>;
  const messageId = candidate.messageId;
  if (!isValidMessageId(messageId)) return null;

  const { at, pinnedAt, userId, text } = candidate;
  if (typeof at !== "number" || !Number.isSafeInteger(at) || at <= 0) return null;
  if (typeof pinnedAt !== "number" || !Number.isSafeInteger(pinnedAt) || pinnedAt <= 0) return null;
  if (
    typeof userId !== "string" ||
    !userId ||
    byteLength(userId) > PIN_ID_MAX_BYTES ||
    CONTROL_RE.test(userId)
  ) {
    return null;
  }

  if (typeof candidate.authorName !== "string") return null;
  const authorName = candidate.authorName.trim();
  if (!authorName || charCount(authorName) > PIN_AUTHOR_MAX_CHARS || CONTROL_RE.test(authorName)) {
    return null;
  }

  if (typeof text !== "string") return null;
  if (charCount(text) > PIN_TEXT_MAX_CHARS || byteLength(text) > PIN_TEXT_MAX_BYTES) return null;
  if (text.includes("\0")) return null;

  const attachmentName = normalizeOptionalString(
    candidate.attachmentName,
    PIN_ATTACHMENT_MAX_CHARS,
  );
  const attachmentMime = normalizeOptionalString(candidate.attachmentMime, PIN_MIME_MAX_CHARS);
  if (attachmentName === undefined || attachmentMime === undefined) return null;
  if (!text.trim() && attachmentName === null) return null;

  return {
    messageId,
    at,
    pinnedAt,
    userId,
    authorName,
    text,
    attachmentName,
    attachmentMime,
  };
}

function comparePins(a: PinnedMessage, b: PinnedMessage): number {
  if (a.pinnedAt !== b.pinnedAt) return b.pinnedAt - a.pinnedAt;
  return a.messageId < b.messageId ? -1 : a.messageId > b.messageId ? 1 : 0;
}

export function sortPinnedMessages(pins: PinnedMessage[]): PinnedMessage[] {
  return [...pins].sort(comparePins);
}

export function normalizePinnedMessages(value: unknown): PinnedMessage[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: PinnedMessage[] = [];
  for (const item of value) {
    const pin = normalizePinnedMessage(item);
    if (!pin || seen.has(pin.messageId)) continue;
    seen.add(pin.messageId);
    result.push(pin);
  }
  return sortPinnedMessages(result).slice(0, PINS_MAX_PER_ROOM);
}

function storageKey(roomId: string): string {
  return `${LOCAL_PREFIX}${roomId}`;
}

function readLocalPins(roomId: string): PinnedMessage[] {
  try {
    if (typeof localStorage === "undefined") return [];
    const raw = localStorage.getItem(storageKey(roomId));
    if (!raw) return [];
    return normalizePinnedMessages(JSON.parse(raw));
  } catch {
    // Corrupt or unavailable localStorage must not break the chat.
    return [];
  }
}

function writeLocalPins(roomId: string, pins: PinnedMessage[]): void {
  try {
    if (typeof localStorage === "undefined") throw new Error("localStorage unavailable");
    localStorage.setItem(
      storageKey(roomId),
      JSON.stringify(sortPinnedMessages(pins).slice(0, PINS_MAX_PER_ROOM)),
    );
  } catch {
    throw new PinError("storage");
  }
}

function errorText(error: unknown): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  return String(error);
}

function mapStorageError(error: unknown): PinError {
  if (error instanceof PinError) return error;
  const text = errorText(error);
  if (text.includes("limit reached") || text.includes("pin limit")) return new PinError("limit");
  return new PinError("storage");
}

export async function loadPinnedMessages(roomId: string): Promise<PinnedMessage[]> {
  if (!storageAvailable()) return readLocalPins(roomId);
  try {
    return normalizePinnedMessages(await historyDbPins(roomId));
  } catch (error) {
    throw mapStorageError(error);
  }
}

export async function pinMessage(roomId: string, value: unknown): Promise<PinnedMessage> {
  const pin = normalizePinnedMessage(value);
  if (!pin) throw new PinError("invalid");

  if (storageAvailable()) {
    try {
      await historyDbPin(roomId, pin);
      return pin;
    } catch (error) {
      throw mapStorageError(error);
    }
  }

  const pins = readLocalPins(roomId);
  const existing = pins.find((item) => item.messageId === pin.messageId);
  if (existing) return existing;
  if (pins.length >= PINS_MAX_PER_ROOM) throw new PinError("limit");
  writeLocalPins(roomId, [...pins, pin]);
  return pin;
}

export async function unpinMessage(roomId: string, messageId: string): Promise<number> {
  if (!isValidMessageId(messageId)) throw new PinError("invalid");
  if (storageAvailable()) {
    try {
      return await historyDbUnpin(roomId, messageId);
    } catch (error) {
      throw mapStorageError(error);
    }
  }

  const pins = readLocalPins(roomId);
  const next = pins.filter((item) => item.messageId !== messageId);
  if (next.length === pins.length) return 0;
  writeLocalPins(roomId, next);
  return pins.length - next.length;
}

export async function pinCount(roomId: string): Promise<number> {
  if (!storageAvailable()) return readLocalPins(roomId).length;
  try {
    return await historyDbPinCount(roomId);
  } catch (error) {
    throw mapStorageError(error);
  }
}
