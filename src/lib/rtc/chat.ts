/**
 * Ephemeral chat wire format and validation. Messages are intentionally not
 * persisted: they live only in the current room session.
 */

import { isValidAttachmentMeta, type AttachmentMeta } from "../chat/attachment";

export const CHAT_MAX_LENGTH = 1000;
export const CHAT_MAX_MESSAGES = 200;
export const CHAT_RATE_LIMIT = 5;
export const CHAT_RATE_WINDOW_MS = 3000;

export type ChatWire = {
  id: string;
  at: number;
  text: string;
  attachment?: AttachmentMeta;
};

export type AttachmentState = "loading" | "ready" | "error";
export type AttachmentTransfer = "sending" | "error" | "canceled";

export type ChatMessage = ChatWire & {
  userId: string;
  self: boolean;
  name?: string;
  historical?: boolean;
  attachmentUrl?: string | null;
  attachmentState?: AttachmentState;
  attachmentTransfer?: AttachmentTransfer;
  attachmentProgress?: number;
};

// C0/C1 controls except newline and tab. CR is normalized to LF before this
// runs, so it is removed as well.
const CONTROL_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/g;
const LINE_SEPARATORS = /[\u2028\u2029]/g;

function truncateCodePoints(value: string, max: number): string {
  const chars = Array.from(value);
  return chars.length <= max ? value : chars.slice(0, max).join("");
}

/**
 * Canonical chat body: LF line endings, no control/invisible characters,
 * trimmed, at most `CHAT_MAX_LENGTH` code points. An empty result means there
 * is nothing to send.
 */
export function normalizeChatText(value: unknown): string {
  if (typeof value !== "string") return "";
  const cleaned = value
    .replace(/\r\n?/g, "\n")
    .replace(LINE_SEPARATORS, "\n")
    .replace(CONTROL_CHARS, "")
    .trim();
  return truncateCodePoints(cleaned, CHAT_MAX_LENGTH);
}

export function createChatWire(
  text: string,
  now = Date.now(),
  id: string = crypto.randomUUID(),
  attachment?: AttachmentMeta,
): ChatWire | null {
  const normalized = normalizeChatText(text);
  if (!normalized && !attachment) return null;
  if (attachment && !isValidAttachmentMeta(attachment)) return null;
  return attachment
    ? { id, at: now, text: normalized, attachment }
    : { id, at: now, text: normalized };
}

/**
 * Validates an incoming wire enough to render it safely. The text is
 * normalized rather than trusted, so a malformed peer cannot inject control
 * characters or an unbounded payload.
 */
export function isValidChatWire(value: unknown): value is ChatWire {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<ChatWire>;
  if (typeof candidate.id !== "string" || candidate.id.length === 0) return false;
  if (candidate.id.length > 128) return false;
  if (typeof candidate.at !== "number" || !Number.isFinite(candidate.at)) return false;
  if (candidate.at <= 0) return false;
  if (typeof candidate.text !== "string") return false;
  const text = normalizeChatText(candidate.text);
  if (text.length > 0) return true;
  return candidate.attachment !== undefined && isValidAttachmentMeta(candidate.attachment);
}
