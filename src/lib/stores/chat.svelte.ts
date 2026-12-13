import {
  CHAT_MAX_MESSAGES,
  CHAT_RATE_LIMIT,
  CHAT_RATE_WINDOW_MS,
  createChatWire,
  isValidChatWire,
  normalizeChatText,
  type ChatMessage,
  type ChatWire,
} from "../rtc/chat";
import { ru } from "../i18n/ru";

/**
 * In-memory chat for the current room session. Nothing here is persisted:
 * leaving the room or restarting the app clears the history.
 */
export class ChatStore {
  messages = $state<ChatMessage[]>([]);
  unread = $state(0);
  open = $state(false);
  rateLimited = $state(false);
  error = $state<string | null>(null);

  private sentAt: number[] = [];
  private rateTimer: ReturnType<typeof setTimeout> | null = null;

  toggle(): void {
    this.open = !this.open;
    if (this.open) this.markRead();
  }

  openPanel(): void {
    this.open = true;
    this.markRead();
  }

  closePanel(): void {
    this.open = false;
  }

  markRead(): void {
    this.unread = 0;
  }

  canSend(text: string): boolean {
    if (!normalizeChatText(text)) return false;
    if (this.rateLimited) return false;
    this.pruneRate(Date.now());
    return this.sentAt.length < CHAT_RATE_LIMIT;
  }

  /** Creates, validates and locally appends an outgoing message. */
  send(text: string, userId: string): ChatWire | null {
    if (!userId || !this.canSend(text)) return null;
    const wire = createChatWire(text);
    if (!wire) return null;

    this.append({ ...wire, userId, self: true });
    this.noteSent(wire.at);
    this.error = null;
    return wire;
  }

  /** Applies a validated message and returns it, or null for invalid/duplicate. */
  receive(wire: unknown, userId: string, selfId: string): ChatMessage | null {
    if (!userId || !isValidChatWire(wire)) return null;
    const text = normalizeChatText(wire.text);
    if (!text) return null;

    if (this.messages.some((message) => message.id === wire.id)) return null;

    const message: ChatMessage = {
      id: wire.id,
      at: wire.at,
      text,
      userId,
      self: userId === selfId,
    };
    this.append(message);
    if (!message.self && !this.open) this.unread += 1;
    return message;
  }

  remove(id: string): void {
    this.messages = this.messages.filter((message) => message.id !== id);
  }

  failSend(message = ru.chat.sendFailed): void {
    this.error = message;
  }

  clearError(): void {
    this.error = null;
  }

  reset(): void {
    this.messages = [];
    this.unread = 0;
    this.open = false;
    this.rateLimited = false;
    this.error = null;
    this.sentAt = [];
    if (this.rateTimer) {
      clearTimeout(this.rateTimer);
      this.rateTimer = null;
    }
  }

  private append(message: ChatMessage): void {
    const next = [...this.messages, message];
    this.messages =
      next.length > CHAT_MAX_MESSAGES ? next.slice(next.length - CHAT_MAX_MESSAGES) : next;
  }

  private pruneRate(now: number): void {
    this.sentAt = this.sentAt.filter((at) => now - at < CHAT_RATE_WINDOW_MS);
  }

  private noteSent(now: number): void {
    this.sentAt.push(now);
    this.pruneRate(now);
    this.refreshRateLimit(now);
  }

  private refreshRateLimit(now: number): void {
    if (this.sentAt.length < CHAT_RATE_LIMIT) {
      this.rateLimited = false;
      return;
    }

    this.rateLimited = true;
    if (this.rateTimer) clearTimeout(this.rateTimer);
    const oldest = this.sentAt[0] ?? now;
    const wait = Math.max(0, oldest + CHAT_RATE_WINDOW_MS - now) + 25;
    this.rateTimer = setTimeout(() => {
      this.rateTimer = null;
      this.rateLimited = false;
      this.pruneRate(Date.now());
    }, wait);
  }
}

export function createChatStore(): ChatStore {
  return new ChatStore();
}

export const chat = createChatStore();
