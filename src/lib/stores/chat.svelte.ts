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
  loadHistoryContext,
  loadHistoryPage,
  loadOlderHistory,
  readHistoryAttachment,
  saveHistoryAttachment,
  searchHistory,
  type HistoryRecord,
  type HistoryUsageInfo,
} from "../chat/history";
import {
  buildRecordSearchText,
  normalizeSearchQuery,
  SEARCH_DEBOUNCE_MS,
  SEARCH_PAGE_SIZE,
} from "../chat/search";
import { peerNameFor, selfNameFor } from "../rtc/name";
import {
  PinError,
  loadPinnedMessages as loadStoredPins,
  normalizePinnedMessage,
  pinMessage as savePin,
  sortPinnedMessages,
  unpinMessage as removePin,
  type PinnedMessage,
} from "../chat/pins";
import { ru } from "../i18n/ru";
import { session } from "./session.svelte";
import { settings } from "./settings.svelte";

function pinErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return new PinError("storage").message;
}

const HISTORY_WINDOW_MAX = 1000;
const JUMP_CONTEXT_BEFORE = 100;
const JUMP_CONTEXT_AFTER = 100;
const JUMP_HIGHLIGHT_MS = 2000;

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
  historyHasNewer = $state(false);
  historyLoadingOlder = $state(false);
  historyLoadingNewer = $state(false);
  historyUsage = $state<HistoryUsageInfo | null>(null);
  highlightedId = $state<string | null>(null);
  jumpError = $state<string | null>(null);
  pins = $state<PinnedMessage[]>([]);
  pinsOpen = $state(false);
  pinsLoading = $state(false);
  pinError = $state<string | null>(null);
  searchOpen = $state(false);
  searchQuery = $state("");
  searchResults = $state<ChatMessage[]>([]);
  searchLoading = $state(false);
  searchLoadingMore = $state(false);
  searchHasMore = $state(false);
  searchError = $state<string | null>(null);

  private sentAt: number[] = [];
  private rateTimer: ReturnType<typeof setTimeout> | null = null;
  private historySelfId = "";
  private outgoingAttachments = new Map<string, Uint8Array>();
  private attachmentControllers = new Map<string, AbortController>();
  private highlightTimer: ReturnType<typeof setTimeout> | null = null;
  private jumpToken = 0;
  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  private searchToken = 0;

  toggle(): void {
    this.open = !this.open;
    if (this.open) {
      this.markRead();
    } else {
      this.pinsOpen = false;
      this.closeSearch();
    }
  }

  openPanel(): void {
    this.open = true;
    this.markRead();
  }

  closePanel(): void {
    this.open = false;
    this.pinsOpen = false;
    this.closeSearch();
  }

  markRead(): void {
    this.unread = 0;
  }

  isPinned(messageId: string): boolean {
    return this.pins.some((pin) => pin.messageId === messageId);
  }

  async loadPins(): Promise<void> {
    const roomId = this.historyRoomId;
    if (!roomId) {
      this.pins = [];
      this.pinsLoading = false;
      return;
    }
    this.pinsLoading = true;
    this.pinError = null;
    try {
      const loaded = await loadStoredPins(roomId);
      if (this.historyRoomId !== roomId) return;
      this.pins = loaded;
    } catch (error) {
      if (this.historyRoomId === roomId) {
        this.pins = [];
        this.pinError = pinErrorMessage(error);
      }
    } finally {
      if (this.historyRoomId === roomId) this.pinsLoading = false;
    }
  }

  async pinMessage(message: ChatMessage): Promise<boolean> {
    const roomId = this.historyRoomId;
    if (!roomId) return false;
    if (this.isPinned(message.id)) return true;

    const snapshot = this.pinSnapshot(message);
    if (!snapshot) {
      this.pinError = new PinError("invalid").message;
      return false;
    }
    this.pinError = null;
    try {
      const saved = await savePin(roomId, snapshot);
      if (this.historyRoomId !== roomId) return false;
      this.pins = sortPinnedMessages([
        ...this.pins.filter((pin) => pin.messageId !== saved.messageId),
        saved,
      ]);
      return true;
    } catch (error) {
      if (this.historyRoomId === roomId) this.pinError = pinErrorMessage(error);
      return false;
    }
  }

  async unpinMessage(messageId: string): Promise<boolean> {
    const roomId = this.historyRoomId;
    if (!roomId) return false;
    this.pinError = null;
    try {
      const removed = await removePin(roomId, messageId);
      if (this.historyRoomId !== roomId) return false;
      const wasPinned = this.isPinned(messageId);
      this.pins = this.pins.filter((pin) => pin.messageId !== messageId);
      return removed > 0 || wasPinned;
    } catch (error) {
      if (this.historyRoomId === roomId) this.pinError = pinErrorMessage(error);
      return false;
    }
  }

  async togglePin(message: ChatMessage): Promise<boolean> {
    return this.isPinned(message.id) ? this.unpinMessage(message.id) : this.pinMessage(message);
  }

  clearPinError(): void {
    this.pinError = null;
  }

  clearJumpError(): void {
    this.jumpError = null;
  }

  openSearch(): void {
    this.searchOpen = true;
    this.pinsOpen = false;
    this.jumpError = null;
  }

  closeSearch(): void {
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }
    this.searchToken += 1;
    this.searchOpen = false;
    this.searchQuery = "";
    this.searchResults = [];
    this.searchLoading = false;
    this.searchLoadingMore = false;
    this.searchHasMore = false;
    this.searchError = null;
  }

  clearSearchInput(): void {
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }
    this.searchToken += 1;
    this.searchQuery = "";
    this.searchResults = [];
    this.searchLoading = false;
    this.searchLoadingMore = false;
    this.searchHasMore = false;
    this.searchError = null;
  }

  setSearchQuery(query: string): void {
    this.searchQuery = query;
    this.searchError = null;
    this.jumpError = null;
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }
    const token = ++this.searchToken;
    this.searchResults = [];
    this.searchLoadingMore = false;
    this.searchHasMore = false;
    if (!normalizeSearchQuery(query)) {
      this.searchLoading = false;
      return;
    }
    this.searchLoading = true;
    this.searchTimer = setTimeout(() => {
      this.searchTimer = null;
      void this.executeSearch(token, false);
    }, SEARCH_DEBOUNCE_MS);
  }

  /** Runs the current query immediately (used by tests and retries). */
  async runSearch(): Promise<void> {
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }
    const token = ++this.searchToken;
    this.searchError = null;
    this.searchResults = [];
    this.searchLoadingMore = false;
    this.searchHasMore = false;
    if (!normalizeSearchQuery(this.searchQuery)) {
      this.searchLoading = false;
      return;
    }
    this.searchLoading = true;
    await this.executeSearch(token, false);
  }

  async loadMoreSearchResults(): Promise<void> {
    const roomId = this.historyRoomId;
    if (
      !this.searchOpen ||
      !roomId ||
      this.searchLoading ||
      this.searchLoadingMore ||
      !this.searchHasMore ||
      !settings.values.history.enabled
    ) {
      return;
    }
    this.searchLoadingMore = true;
    await this.executeSearch(this.searchToken, true);
  }

  private async executeSearch(token: number, append: boolean): Promise<void> {
    const roomId = this.historyRoomId;
    const rawQuery = this.searchQuery;
    const normalized = normalizeSearchQuery(rawQuery);
    if (!roomId || !normalized) {
      if (token === this.searchToken) {
        this.searchLoading = false;
        this.searchLoadingMore = false;
      }
      return;
    }

    try {
      if (!settings.values.history.enabled) {
        const results = [...this.messages].reverse().filter((message) =>
          buildRecordSearchText({
            text: message.text,
            name: this.messageAuthorName(message),
            attachmentName: message.attachment?.name,
          }).includes(normalized),
        );
        if (
          token !== this.searchToken ||
          this.historyRoomId !== roomId ||
          this.searchQuery !== rawQuery
        ) {
          return;
        }
        this.searchResults = results;
        this.searchHasMore = false;
        this.searchError = null;
        return;
      }

      const offset = append ? this.searchResults.length : 0;
      const page = await searchHistory(roomId, rawQuery, SEARCH_PAGE_SIZE, offset);
      if (
        token !== this.searchToken ||
        this.historyRoomId !== roomId ||
        this.searchQuery !== rawQuery
      ) {
        return;
      }
      const known = new Set(append ? this.searchResults.map((message) => message.id) : []);
      const incoming = this.toHistorical(
        page.records.filter((record) => !known.has(record.id)),
        this.historySelfId,
        known,
      );
      this.searchResults = append ? [...this.searchResults, ...incoming] : incoming;
      this.searchHasMore = page.hasMore;
      this.searchError = null;
    } catch {
      if (token === this.searchToken && this.historyRoomId === roomId) {
        this.searchError = ru.chat.searchFailed;
        if (!append) {
          this.searchResults = [];
          this.searchHasMore = false;
        }
      }
    } finally {
      if (token === this.searchToken) {
        if (append) this.searchLoadingMore = false;
        else this.searchLoading = false;
      }
    }
  }

  private setHighlight(id: string): void {
    this.highlightedId = id;
    if (this.highlightTimer) clearTimeout(this.highlightTimer);
    this.highlightTimer = setTimeout(() => {
      this.highlightTimer = null;
      if (this.highlightedId === id) this.highlightedId = null;
    }, JUMP_HIGHLIGHT_MS);
  }

  private clearHighlight(): void {
    if (this.highlightTimer) {
      clearTimeout(this.highlightTimer);
      this.highlightTimer = null;
    }
    this.highlightedId = null;
  }

  private revokeHistoricalUrls(): void {
    for (const message of this.messages) {
      if (message.historical && message.attachmentUrl) {
        URL.revokeObjectURL(message.attachmentUrl);
      }
    }
  }

  /**
   * Scrolls to a message that is already loaded, or swaps the history window
   * for a slice from SQLite around the target message.
   */
  async jumpToMessage(messageId: string): Promise<boolean> {
    const id = messageId.trim();
    this.jumpError = null;
    if (!id) return false;
    if (this.messages.some((message) => message.id === id)) {
      this.setHighlight(id);
      return true;
    }
    const roomId = this.historyRoomId;
    if (!roomId || !settings.values.history.enabled) {
      this.jumpError = ru.chat.messageUnavailable;
      return false;
    }

    const token = ++this.jumpToken;
    try {
      const context = await loadHistoryContext(roomId, id, JUMP_CONTEXT_BEFORE, JUMP_CONTEXT_AFTER);
      if (token !== this.jumpToken || this.historyRoomId !== roomId) return false;
      if (!context || context.records.length === 0) {
        this.jumpError = ru.chat.messageUnavailable;
        return false;
      }

      const live = this.messages.filter((message) => !message.historical);
      const known = new Set(live.map((message) => message.id));
      const historical = this.toHistorical(context.records, this.historySelfId, known);
      if (!historical.some((message) => message.id === id)) {
        this.jumpError = ru.chat.messageUnavailable;
        return false;
      }
      this.revokeHistoricalUrls();
      this.messages = [...historical, ...live];
      this.historyHasMore = context.hasOlder;
      this.historyHasNewer = context.hasNewer;
      void this.hydrateHistoryAttachments(historical);
      this.setHighlight(id);
      return true;
    } catch {
      if (token === this.jumpToken && this.historyRoomId === roomId) {
        this.jumpError = ru.chat.messageUnavailable;
      }
      return false;
    }
  }

  /** Returns from a jumped-to context window to the latest history page. */
  async loadNewer(): Promise<void> {
    const roomId = this.historyRoomId;
    if (!roomId || this.historyLoadingNewer) return;
    this.historyLoadingNewer = true;
    try {
      const page = await loadHistoryPage(
        roomId,
        settings.values.history.retentionDays,
        settings.values.history.maxBytes,
      );
      if (this.historyRoomId !== roomId) return;
      const live = this.messages.filter((message) => !message.historical);
      const known = new Set(live.map((message) => message.id));
      const historical = this.toHistorical(page.records, this.historySelfId, known);
      this.revokeHistoricalUrls();
      const merged = [...historical, ...live];
      this.messages = merged.slice(-HISTORY_WINDOW_MAX);
      this.historyCount = page.total;
      this.historyHasMore = page.hasMore;
      this.historyHasNewer = false;
      void this.hydrateHistoryAttachments(historical);
    } catch {
      // Keep the current window when reopening the latest page fails.
    } finally {
      if (this.historyRoomId === roomId) this.historyLoadingNewer = false;
    }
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
    this.jumpToken += 1;
    this.clearHighlight();
    this.jumpError = null;
    this.closeSearch();
    this.historyRoomId = roomId;
    this.historyCount = 0;
    this.historyHasMore = false;
    this.historyHasNewer = false;
    this.historyLoadingOlder = false;
    this.historyLoadingNewer = false;
    this.historyUsage = null;
    this.historySelfId = selfId;
    this.pins = [];
    this.pinsOpen = false;
    this.pinsLoading = false;
    this.pinError = null;
    void this.loadPins();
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

  private messageAuthorName(message: ChatMessage): string {
    if (message.name) return message.name;
    if (message.self) return selfNameFor(settings.values.displayName).name;
    const peer = session.peers.find((item) => item.userId === message.userId);
    return peer?.name ?? peerNameFor(message.userId, "").name;
  }

  private pinSnapshot(message: ChatMessage): PinnedMessage | null {
    return normalizePinnedMessage({
      messageId: message.id,
      at: message.at,
      pinnedAt: Date.now(),
      userId: message.userId,
      authorName: this.messageAuthorName(message),
      text: message.text,
      attachmentName: message.attachment?.name?.trim() || null,
      attachmentMime: message.attachment?.mime?.trim() || null,
    });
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
    this.jumpToken += 1;
    this.clearHighlight();
    this.jumpError = null;
    this.closeSearch();
    this.dropHistoricalMessages();
    this.historyCount = 0;
    this.historyHasMore = false;
    this.historyHasNewer = false;
    await this.refreshHistoryUsage();
  }

  async clearAllHistory(): Promise<void> {
    await clearAllHistoryFiles();
    this.jumpToken += 1;
    this.clearHighlight();
    this.jumpError = null;
    this.closeSearch();
    this.dropHistoricalMessages();
    this.historyCount = 0;
    this.historyHasMore = false;
    this.historyHasNewer = false;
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
    this.jumpToken += 1;
    this.clearHighlight();
    this.jumpError = null;
    this.closeSearch();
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
    this.historyHasNewer = false;
    this.historyLoadingOlder = false;
    this.historyLoadingNewer = false;
    this.historyUsage = null;
    this.historySelfId = "";
    this.pins = [];
    this.pinsOpen = false;
    this.pinsLoading = false;
    this.pinError = null;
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
