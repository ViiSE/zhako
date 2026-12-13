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
import {
  decodeAttachmentPacket,
  sha256Hex,
  sniffImageMime,
  type AttachmentMeta,
} from "../chat/attachment";
import {
  appendHistory,
  clearAllHistory as clearAllHistoryFiles,
  clearHistory as clearHistoryFile,
  getHistoryUsage,
  loadHistoryPage,
  loadOlderHistory,
  readHistoryAttachment,
  saveHistoryAttachment,
  type HistoryRecord,
  type HistoryUsageInfo,
} from "../chat/history";
import { peerNameFor, selfNameFor } from "../rtc/name";
import { ru } from "../i18n/ru";
import { session } from "./session.svelte";
import { settings } from "./settings.svelte";

const HISTORY_WINDOW_MAX = 1000;

type OutgoingAttachment = {
  meta: AttachmentMeta;
  previewUrl: string;
  bytes?: Uint8Array;
};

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
  historyRoomId = $state<string | null>(null);
  historyCount = $state(0);
  historyHasMore = $state(false);
  historyLoadingOlder = $state(false);
  historyUsage = $state<HistoryUsageInfo | null>(null);

  private sentAt: number[] = [];
  private rateTimer: ReturnType<typeof setTimeout> | null = null;
  private historySelfId = "";
  private outgoingAttachments = new Map<string, Uint8Array>();
  private attachmentControllers = new Map<string, AbortController>();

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

  canSend(text: string, hasAttachment = false): boolean {
    if (!normalizeChatText(text) && !hasAttachment) return false;
    if (this.rateLimited) return false;
    this.pruneRate(Date.now());
    return this.sentAt.length < CHAT_RATE_LIMIT;
  }

  /** Creates, validates and locally appends an outgoing message. */
  send(text: string, userId: string, attachment?: OutgoingAttachment): ChatWire | null {
    if (!userId || !this.canSend(text, Boolean(attachment))) return null;
    const wire = createChatWire(text, Date.now(), undefined, attachment?.meta);
    if (!wire) return null;

    const message: ChatMessage = {
      ...wire,
      userId,
      self: true,
      name: selfNameFor(settings.values.displayName).name,
      historical: false,
      attachmentUrl: attachment?.previewUrl ?? null,
      attachmentState: wire.attachment ? "ready" : undefined,
      attachmentTransfer: wire.attachment ? "sending" : undefined,
      attachmentProgress: wire.attachment ? 0 : undefined,
    };
    this.append(message);
    this.noteSent(wire.at);
    this.error = null;
    this.persist(message);
    if (attachment?.bytes && wire.attachment) {
      void saveHistoryAttachment(wire.attachment, attachment.bytes).catch(() => {});
    }
    return wire;
  }

  /** Applies a validated message and returns it, or null for invalid/duplicate. */
  receive(wire: unknown, userId: string, selfId: string): ChatMessage | null {
    if (!userId || !isValidChatWire(wire)) return null;
    const text = normalizeChatText(wire.text);
    if (!text && !wire.attachment) return null;

    if (this.messages.some((message) => message.id === wire.id)) return null;

    const peer = session.peers.find((item) => item.userId === userId);
    const message: ChatMessage = {
      ...wire,
      text,
      userId,
      self: userId === selfId,
      name: peer?.name ?? peerNameFor(userId, "").name,
      historical: false,
      attachmentUrl: null,
      attachmentState: wire.attachment ? "loading" : undefined,
    };
    this.append(message);
    if (!message.self && !this.open) this.unread += 1;
    this.persist(message);
    return message;
  }

  /** Completes an incoming attachment after its binary action arrives. */
  async receiveAttachment(packet: Uint8Array | ArrayBuffer, userId: string): Promise<boolean> {
    const decoded = decodeAttachmentPacket(packet);
    if (!decoded) return false;
    const message = this.messages.find((item) => item.id === decoded.id);
    if (!message || message.userId !== userId || !message.attachment) return false;
    if (message.attachmentState === "ready") return false;

    try {
      if (decoded.bytes.byteLength !== message.attachment.size) {
        this.setAttachmentError(decoded.id);
        return false;
      }
      if (sniffImageMime(decoded.bytes) !== message.attachment.mime) {
        this.setAttachmentError(decoded.id);
        return false;
      }
      const hash = await sha256Hex(decoded.bytes);
      if (hash !== message.attachment.sha256) {
        this.setAttachmentError(decoded.id);
        return false;
      }
      const url = URL.createObjectURL(
        new Blob([decoded.bytes as BlobPart], { type: message.attachment.mime }),
      );
      this.setAttachmentUrl(decoded.id, url);
      if (this.historyRoomId && settings.values.history.enabled) {
        void saveHistoryAttachment(message.attachment, decoded.bytes).catch(() => {});
      }
      return true;
    } catch {
      this.setAttachmentError(decoded.id);
      return false;
    }
  }

  async setHistoryContext(roomId: string, selfId: string): Promise<void> {
    this.historyRoomId = roomId;
    this.historyCount = 0;
    this.historyHasMore = false;
    this.historyLoadingOlder = false;
    this.historyUsage = null;
    this.historySelfId = selfId;
    if (!settings.values.history.enabled) return;

    try {
      const page = await loadHistoryPage(
        roomId,
        settings.values.history.retentionDays,
        settings.values.history.maxBytes,
      );
      if (this.historyRoomId !== roomId) return;
      this.historyCount = page.total;
      this.historyHasMore = page.hasMore;
      const known = new Set(this.messages.map((message) => message.id));
      const historical = this.toHistorical(page.records, selfId, known);
      const merged = [...historical, ...this.messages];
      this.messages = merged.slice(-HISTORY_WINDOW_MAX);
      void this.hydrateHistoryAttachments(historical);
      void this.refreshHistoryUsage();
    } catch {
      // History is optional; a broken file must not block the room.
    }
  }

  async loadOlder(): Promise<void> {
    const roomId = this.historyRoomId;
    if (!roomId || !this.historyHasMore || this.historyLoadingOlder || this.messages.length === 0) {
      return;
    }
    this.historyLoadingOlder = true;
    try {
      const oldestAt = this.messages[0]?.at ?? Date.now();
      const records = await loadOlderHistory(roomId, oldestAt, 200);
      if (this.historyRoomId !== roomId) return;
      const known = new Set(this.messages.map((message) => message.id));
      const historical = this.toHistorical(records, this.historySelfId, known);
      const merged = [...historical, ...this.messages];
      this.messages = merged.slice(-HISTORY_WINDOW_MAX);
      this.historyHasMore =
        records.length >= 200 &&
        this.historyCount > this.messages.filter((m) => m.historical).length;
      void this.hydrateHistoryAttachments(historical);
    } catch {
      this.historyHasMore = false;
    } finally {
      this.historyLoadingOlder = false;
    }
  }

  async refreshHistoryUsage(scope: "room" | "all" = "room"): Promise<void> {
    try {
      this.historyUsage = await getHistoryUsage(scope === "room" ? this.historyRoomId : null);
    } catch {
      this.historyUsage = null;
    }
  }

  private toHistorical(
    records: HistoryRecord[],
    selfId: string,
    known: Set<string>,
  ): ChatMessage[] {
    return records
      .filter((record) => !known.has(record.id))
      .map((record) => ({
        ...record,
        self: record.userId === selfId,
        historical: true,
        attachmentUrl: null,
        attachmentState: record.attachment ? "loading" : undefined,
      }));
  }

  async clearCurrentHistory(): Promise<void> {
    const roomId = this.historyRoomId;
    if (!roomId) return;
    await clearHistoryFile(roomId);
    this.dropHistoricalMessages();
    this.historyCount = 0;
    this.historyHasMore = false;
    await this.refreshHistoryUsage();
  }

  async clearAllHistory(): Promise<void> {
    await clearAllHistoryFiles();
    this.dropHistoricalMessages();
    this.historyCount = 0;
    this.historyHasMore = false;
    await this.refreshHistoryUsage("all");
  }

  private persist(message: ChatMessage): void {
    const roomId = this.historyRoomId;
    if (!roomId || !settings.values.history.enabled) return;
    const record: HistoryRecord = {
      id: message.id,
      at: message.at,
      text: message.text,
      userId: message.userId,
      ...(message.name ? { name: message.name } : {}),
      ...(message.attachment ? { attachment: message.attachment } : {}),
    };
    this.historyCount += 1;
    void appendHistory(
      roomId,
      record,
      settings.values.history.maxBytes,
      settings.values.history.retentionDays,
    ).catch(() => {});
  }

  private async hydrateHistoryAttachments(messages: ChatMessage[]): Promise<void> {
    for (const message of messages) {
      if (!message.attachment) continue;
      const bytes = await readHistoryAttachment(message.attachment);
      if (!bytes) {
        this.setAttachmentError(message.id);
        continue;
      }
      const url = URL.createObjectURL(
        new Blob([bytes as BlobPart], { type: message.attachment.mime }),
      );
      this.setAttachmentUrl(message.id, url);
    }
  }

  private dropHistoricalMessages(): void {
    for (const message of this.messages) {
      if (message.historical && message.attachmentUrl) {
        URL.revokeObjectURL(message.attachmentUrl);
      }
    }
    this.messages = this.messages.filter((message) => !message.historical);
  }

  setAttachmentUrl(id: string, url: string): void {
    this.updateAttachment(id, (message) => {
      if (message.attachmentUrl && message.attachmentUrl !== url) {
        URL.revokeObjectURL(message.attachmentUrl);
      }
      return { ...message, attachmentUrl: url, attachmentState: "ready" };
    });
  }

  setAttachmentError(id: string): void {
    this.updateAttachment(id, (message) => ({
      ...message,
      attachmentState: "error",
    }));
  }

  beginAttachmentTransfer(id: string, packet: Uint8Array): AbortSignal {
    this.outgoingAttachments.set(id, packet);
    const controller = new AbortController();
    this.attachmentControllers.set(id, controller);
    this.updateAttachment(id, (message) => ({
      ...message,
      attachmentTransfer: "sending",
      attachmentProgress: 0,
    }));
    return controller.signal;
  }

  retryAttachmentTransfer(id: string): { packet: Uint8Array; signal: AbortSignal } | null {
    const packet = this.outgoingAttachments.get(id);
    if (!packet) return null;
    const controller = new AbortController();
    this.attachmentControllers.set(id, controller);
    this.updateAttachment(id, (message) => ({
      ...message,
      attachmentTransfer: "sending",
      attachmentProgress: 0,
    }));
    return { packet, signal: controller.signal };
  }

  setAttachmentProgress(id: string, progress: number): void {
    const value = Math.max(0, Math.min(100, Math.round(progress)));
    this.updateAttachment(id, (message) =>
      message.attachmentProgress === value ? message : { ...message, attachmentProgress: value },
    );
  }

  completeAttachmentTransfer(id: string): void {
    this.outgoingAttachments.delete(id);
    this.attachmentControllers.delete(id);
    this.updateAttachment(id, (message) => ({
      ...message,
      attachmentTransfer: undefined,
      attachmentProgress: 100,
    }));
  }

  failAttachmentTransfer(id: string): void {
    this.attachmentControllers.delete(id);
    this.updateAttachment(id, (message) => ({
      ...message,
      attachmentTransfer: "error",
    }));
  }

  cancelAttachmentTransfer(id: string): void {
    this.attachmentControllers.get(id)?.abort();
    this.attachmentControllers.delete(id);
    this.updateAttachment(id, (message) => ({
      ...message,
      attachmentTransfer: "canceled",
    }));
  }

  clearAttachmentTransfer(id: string): void {
    this.outgoingAttachments.delete(id);
    this.attachmentControllers.get(id)?.abort();
    this.attachmentControllers.delete(id);
  }

  remove(id: string): void {
    const removed = this.messages.find((message) => message.id === id);
    if (removed?.attachmentUrl) URL.revokeObjectURL(removed.attachmentUrl);
    this.clearAttachmentTransfer(id);
    this.messages = this.messages.filter((message) => message.id !== id);
  }

  failSend(message: string = ru.chat.sendFailed): void {
    this.error = message;
  }

  clearError(): void {
    this.error = null;
  }

  reset(): void {
    for (const controller of this.attachmentControllers.values()) controller.abort();
    this.attachmentControllers.clear();
    this.outgoingAttachments.clear();
    for (const message of this.messages) {
      if (message.attachmentUrl) URL.revokeObjectURL(message.attachmentUrl);
    }
    this.messages = [];
    this.unread = 0;
    this.open = false;
    this.rateLimited = false;
    this.error = null;
    this.historyRoomId = null;
    this.historyCount = 0;
    this.historyHasMore = false;
    this.historyLoadingOlder = false;
    this.historyUsage = null;
    this.historySelfId = "";
    this.sentAt = [];
    if (this.rateTimer) {
      clearTimeout(this.rateTimer);
      this.rateTimer = null;
    }
  }

  private append(message: ChatMessage): void {
    const next = [...this.messages, message];
    const trimmed =
      next.length > CHAT_MAX_MESSAGES ? next.slice(next.length - CHAT_MAX_MESSAGES) : next;
    for (const dropped of next.slice(0, next.length - trimmed.length)) {
      if (dropped.attachmentUrl) URL.revokeObjectURL(dropped.attachmentUrl);
      this.clearAttachmentTransfer(dropped.id);
    }
    this.messages = trimmed;
  }

  private updateAttachment(id: string, update: (message: ChatMessage) => ChatMessage): void {
    this.messages = this.messages.map((message) => (message.id === id ? update(message) : message));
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
