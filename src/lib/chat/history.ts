import { isValidChatWire, normalizeChatText, type ChatWire } from "../rtc/chat";
import { isValidAttachmentMeta, type AttachmentMeta, type AttachmentMime } from "./attachment";
import {
  blobRead,
  blobWrite,
  historyDbAppend,
  historyDbClear,
  historyDbContext,
  historyDbCount,
  historyDbMigrate,
  historyDbPage,
  historyDbSearch,
  historyDbTrim,
  historyDbUsage,
  storageAvailable,
  type HistoryMigration,
  type HistoryUsage,
} from "../storage/files";
import { normalizeDisplayName } from "../rtc/name";
import { buildRecordSearchText, normalizeSearchQuery } from "./search";

export const HISTORY_MAX_BYTES = 50 * 1024 * 1024;
export const HISTORY_DEFAULT_DAYS = 30;
export const HISTORY_PAGE_SIZE = 200;

export type HistoryRecord = ChatWire & {
  userId: string;
  name?: string;
};

const LOCAL_PREFIX = "zhako-history-v1:";
const queues = new Map<string, Promise<void>>();

const ATTACHMENT_EXT: Record<AttachmentMime, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
};

function storageKey(roomId: string): string {
  return `${LOCAL_PREFIX}${roomId}`;
}

function normalizeRecord(value: unknown): HistoryRecord | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.userId !== "string" || !candidate.userId) return null;
  if (candidate.userId.length > 128) return null;
  if (candidate.name !== undefined && typeof candidate.name !== "string") return null;

  const wire: ChatWire = {
    id: candidate.id as string,
    at: candidate.at as number,
    text: typeof candidate.text === "string" ? candidate.text : "",
    ...(candidate.attachment !== undefined
      ? { attachment: candidate.attachment as AttachmentMeta }
      : {}),
  };
  if (!isValidChatWire(wire)) return null;
  if (wire.attachment && !isValidAttachmentMeta(wire.attachment)) return null;

  const name = normalizeDisplayName(candidate.name);
  return {
    ...wire,
    text: normalizeChatText(wire.text),
    userId: candidate.userId,
    ...(name ? { name } : {}),
  };
}

const encoder = new TextEncoder();

function recordBytes(record: HistoryRecord): number {
  return encoder.encode(JSON.stringify(record)).byteLength + 1;
}

export function trimHistory(
  records: HistoryRecord[],
  retentionDays: number,
  maxBytes = HISTORY_MAX_BYTES,
  now = Date.now(),
): HistoryRecord[] {
  const cutoff = retentionDays > 0 ? now - retentionDays * 24 * 60 * 60 * 1000 : 0;
  const unique = new Map<string, HistoryRecord>();
  for (const record of records) {
    if (record.at < cutoff) continue;
    unique.set(record.id, record);
  }
  let result = Array.from(unique.values()).sort((a, b) => a.at - b.at);

  while (result.length > 1 && maxBytes > 0) {
    const bytes = result.reduce((total, record) => total + recordBytes(record), 0);
    if (bytes <= maxBytes) break;
    result = result.slice(Math.max(1, Math.floor(result.length * 0.1)));
  }
  return result;
}

export function parseHistory(raw: string, retentionDays: number): HistoryRecord[] {
  const records: HistoryRecord[] = [];
  const trimmed = raw.trim();
  if (trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          const record = normalizeRecord(item);
          if (record) records.push(record);
        }
        return trimHistory(records, retentionDays);
      }
    } catch {
      // Fall through to the line-based format.
    }
  }
  for (const line of raw.split("\n")) {
    if (!line.trim()) continue;
    try {
      const record = normalizeRecord(JSON.parse(line));
      if (record) records.push(record);
    } catch {
      // A corrupt line must not make the whole local history unreadable.
    }
  }
  return trimHistory(records, retentionDays);
}

export type HistoryPage = {
  records: HistoryRecord[];
  total: number;
  hasMore: boolean;
};

export type HistoryUsageInfo = HistoryUsage;

function parseLines(lines: string[]): HistoryRecord[] {
  const records: HistoryRecord[] = [];
  for (const line of lines) {
    try {
      const record = normalizeRecord(JSON.parse(line));
      if (record) records.push(record);
    } catch {
      // A corrupt row must not make the rest of the history unreadable.
    }
  }
  return records;
}

export async function loadHistoryPage(
  roomId: string,
  retentionDays: number,
  maxBytes = HISTORY_MAX_BYTES,
  limit = HISTORY_PAGE_SIZE,
): Promise<HistoryPage> {
  if (storageAvailable()) {
    await historyDbTrim(maxBytes, retentionDays).catch(() => {});
    const [lines, total] = await Promise.all([
      historyDbPage(roomId, null, limit),
      historyDbCount(roomId),
    ]);
    const records = parseLines(lines);
    return { records, total, hasMore: total > records.length };
  }

  const raw = localStorage.getItem(storageKey(roomId)) ?? "";
  const all = trimHistory(parseHistory(raw, retentionDays), retentionDays, maxBytes);
  const records = all.slice(-limit);
  localStorage.setItem(storageKey(roomId), JSON.stringify(all));
  return { records, total: all.length, hasMore: all.length > records.length };
}

export async function loadOlderHistory(
  roomId: string,
  beforeAt: number,
  limit = HISTORY_PAGE_SIZE,
): Promise<HistoryRecord[]> {
  if (storageAvailable()) {
    return parseLines(await historyDbPage(roomId, beforeAt, limit));
  }
  const raw = localStorage.getItem(storageKey(roomId)) ?? "";
  return parseHistory(raw, 0)
    .filter((record) => record.at < beforeAt)
    .slice(-limit);
}

export type HistoryContext = {
  records: HistoryRecord[];
  hasOlder: boolean;
  hasNewer: boolean;
};

export async function loadHistoryContext(
  roomId: string,
  messageId: string,
  before = 100,
  after = 100,
): Promise<HistoryContext | null> {
  if (storageAvailable()) {
    const page = await historyDbContext(roomId, messageId, before, after);
    if (!page) return null;
    return {
      records: parseLines(page.records),
      hasOlder: page.hasOlder,
      hasNewer: page.hasNewer,
    };
  }
  const raw = localStorage.getItem(storageKey(roomId)) ?? "";
  const all = parseHistory(raw, 0);
  const index = all.findIndex((record) => record.id === messageId);
  if (index < 0) return null;
  const start = Math.max(0, index - Math.max(0, before));
  const end = Math.min(all.length, index + Math.max(0, after) + 1);
  return {
    records: all.slice(start, end),
    hasOlder: start > 0,
    hasNewer: end < all.length,
  };
}

export type HistorySearchResult = {
  records: HistoryRecord[];
  hasMore: boolean;
};

export async function searchHistory(
  roomId: string,
  query: string,
  limit = 50,
  offset = 0,
): Promise<HistorySearchResult> {
  const normalized = normalizeSearchQuery(query);
  if (!normalized) throw new Error("invalid search query");
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
  const safeOffset = Math.max(0, Math.floor(offset));

  if (storageAvailable()) {
    const page = await historyDbSearch(roomId, query, safeLimit, safeOffset);
    return { records: parseLines(page.records), hasMore: page.hasMore };
  }

  const raw = localStorage.getItem(storageKey(roomId)) ?? "";
  const matches = parseHistory(raw, 0)
    .filter(
      (record) =>
        buildRecordSearchText({
          text: record.text,
          name: record.name,
          attachmentName: record.attachment?.name,
        }).includes(normalized) === true,
    )
    .sort((a, b) => b.at - a.at || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
  return {
    records: matches.slice(safeOffset, safeOffset + safeLimit),
    hasMore: matches.length > safeOffset + safeLimit,
  };
}

export async function loadHistory(roomId: string, retentionDays: number): Promise<HistoryRecord[]> {
  return (await loadHistoryPage(roomId, retentionDays)).records;
}

const appendCounts = new Map<string, number>();

export function appendHistory(
  roomId: string,
  record: HistoryRecord,
  maxBytes = HISTORY_MAX_BYTES,
  retentionDays = HISTORY_DEFAULT_DAYS,
): Promise<void> {
  const previous = queues.get(roomId) ?? Promise.resolve();
  const next = previous
    .catch(() => {})
    .then(async () => {
      if (storageAvailable()) {
        await historyDbAppend(
          roomId,
          record.id,
          record.at,
          JSON.stringify(record),
          record.attachment ? attachmentFileName(record.attachment) : null,
        );
        const count = (appendCounts.get(roomId) ?? 0) + 1;
        appendCounts.set(roomId, count);
        if (count % 50 === 0) {
          await historyDbTrim(maxBytes, retentionDays).catch(() => {});
        }
        return;
      }
      const raw = localStorage.getItem(storageKey(roomId)) ?? "";
      const records = trimHistory([...parseHistory(raw, 0), record], retentionDays, maxBytes);
      localStorage.setItem(storageKey(roomId), JSON.stringify(records));
    });
  queues.set(roomId, next);
  return next.finally(() => {
    if (queues.get(roomId) === next) queues.delete(roomId);
  });
}

export async function clearHistory(roomId: string): Promise<void> {
  queues.delete(roomId);
  appendCounts.delete(roomId);
  if (storageAvailable()) {
    await historyDbClear(roomId);
    return;
  }
  localStorage.removeItem(storageKey(roomId));
}

export async function clearAllHistory(): Promise<void> {
  queues.clear();
  appendCounts.clear();
  if (storageAvailable()) {
    await historyDbClear(null);
    return;
  }
  for (let index = localStorage.length - 1; index >= 0; index -= 1) {
    const key = localStorage.key(index);
    if (key?.startsWith(LOCAL_PREFIX)) localStorage.removeItem(key);
  }
}

export async function getHistoryUsage(roomId?: string | null): Promise<HistoryUsageInfo> {
  if (storageAvailable()) return historyDbUsage(roomId ?? null);
  const prefix = roomId ? `${LOCAL_PREFIX}${roomId}` : LOCAL_PREFIX;
  let textBytes = 0;
  let messageCount = 0;
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (!key?.startsWith(prefix)) continue;
    const records = parseHistory(localStorage.getItem(key) ?? "", 0);
    messageCount += records.length;
    textBytes += records.reduce((total, record) => total + recordBytes(record), 0);
  }
  return {
    dbBytes: textBytes,
    textBytes,
    messageCount,
    attachmentBytes: 0,
    attachmentCount: 0,
  };
}

export async function migrateHistory(): Promise<HistoryMigration> {
  if (!storageAvailable()) return { files: 0, imported: 0, skipped: 0 };
  return historyDbMigrate();
}

export function attachmentFileName(meta: AttachmentMeta): string {
  return `${meta.sha256}.${ATTACHMENT_EXT[meta.mime]}`;
}

/** Tauri keeps attachment bytes next to the exe; browser history stays text-only. */
export async function saveHistoryAttachment(
  meta: AttachmentMeta,
  bytes: Uint8Array,
): Promise<boolean> {
  if (!storageAvailable()) return false;
  try {
    await blobWrite("attachments", attachmentFileName(meta), bytes);
    return true;
  } catch {
    return false;
  }
}

export async function readHistoryAttachment(meta: AttachmentMeta): Promise<Uint8Array | null> {
  if (!storageAvailable()) return null;
  try {
    return await blobRead("attachments", attachmentFileName(meta));
  } catch {
    return null;
  }
}
