import { invoke, isTauri } from "@tauri-apps/api/core";

export type AppPaths = {
  settings: string;
  dataDir: string;
  portable: boolean;
};

export class StorageUnavailableError extends Error {
  constructor() {
    super("Local file storage is only available in the desktop app.");
    this.name = "StorageUnavailableError";
  }
}

export function storageAvailable(): boolean {
  return isTauri();
}

function requireDesktop(): void {
  if (!isTauri()) throw new StorageUnavailableError();
}

export async function appPaths(): Promise<AppPaths> {
  requireDesktop();
  return invoke<AppPaths>("app_paths");
}

export async function blobWrite(
  bucket: "attachments" | "avatars" | "sounds" | "user-sounds" | "music",
  name: string,
  data: Uint8Array,
): Promise<string> {
  requireDesktop();
  return invoke<string>("blob_write", { bucket, name, data: Array.from(data) });
}

export async function blobRead(
  bucket: "attachments" | "avatars" | "sounds" | "user-sounds" | "music",
  name: string,
): Promise<Uint8Array> {
  requireDesktop();
  const data = await invoke<number[]>("blob_read", { bucket, name });
  return new Uint8Array(data);
}

export async function blobDelete(
  bucket: "attachments" | "avatars" | "sounds" | "user-sounds" | "music",
  name: string,
): Promise<void> {
  requireDesktop();
  await invoke("blob_delete", { bucket, name });
}

export async function blobList(
  bucket: "attachments" | "avatars" | "sounds" | "user-sounds" | "music",
): Promise<string[]> {
  requireDesktop();
  return invoke<string[]>("blob_list", { bucket });
}

export async function soundRead(name: string): Promise<Uint8Array> {
  requireDesktop();
  const data = await invoke<number[]>("sound_read", { name });
  return new Uint8Array(data);
}

export async function musicWrite(name: string, data: Uint8Array): Promise<string> {
  requireDesktop();
  return invoke<string>("music_write", data, { headers: { "x-file-name": name } });
}

export async function musicRead(name: string): Promise<Uint8Array> {
  requireDesktop();
  const buffer = await invoke<ArrayBuffer>("music_read", { name });
  return new Uint8Array(buffer);
}

export async function historyAppend(room: string, line: string): Promise<void> {
  requireDesktop();
  await invoke("history_append", { room, line });
}

export async function historyRead(room: string): Promise<string> {
  requireDesktop();
  return invoke<string>("history_read", { room });
}

export async function historyClear(room: string): Promise<void> {
  requireDesktop();
  await invoke("history_clear", { room });
}

export async function historyReplace(room: string, lines: string[]): Promise<void> {
  requireDesktop();
  await invoke("history_replace", { room, lines });
}

export async function historyClearAll(): Promise<void> {
  requireDesktop();
  await invoke("history_clear_all");
}

export type HistoryUsage = {
  dbBytes: number;
  textBytes: number;
  messageCount: number;
  attachmentBytes: number;
  attachmentCount: number;
};

export type HistoryTrimResult = {
  deleted: number;
  textBytes: number;
};

export type HistoryMigration = {
  files: number;
  imported: number;
  skipped: number;
};

export async function historyDbAppend(
  room: string,
  id: string,
  at: number,
  body: string,
  attachmentPath?: string | null,
): Promise<void> {
  requireDesktop();
  await invoke("history_db_append", { room, id, at, body, attachmentPath: attachmentPath ?? null });
}

export async function historyDbPage(
  room: string,
  beforeAt: number | null,
  limit = 200,
): Promise<string[]> {
  requireDesktop();
  return invoke<string[]>("history_db_page", { room, beforeAt, limit });
}

export type HistoryContextPage = {
  records: string[];
  hasOlder: boolean;
  hasNewer: boolean;
};

export async function historyDbContext(
  room: string,
  messageId: string,
  before = 100,
  after = 100,
): Promise<HistoryContextPage | null> {
  requireDesktop();
  return invoke<HistoryContextPage | null>("history_db_context", {
    room,
    messageId,
    before,
    after,
  });
}

export type HistorySearchPage = {
  records: string[];
  hasMore: boolean;
};

export async function historyDbSearch(
  room: string,
  query: string,
  limit = 50,
  offset = 0,
): Promise<HistorySearchPage> {
  requireDesktop();
  return invoke<HistorySearchPage>("history_db_search", { room, query, limit, offset });
}

export async function historyDbCount(room: string): Promise<number> {
  requireDesktop();
  return invoke<number>("history_db_count", { room });
}

export async function historyDbUsage(room?: string | null): Promise<HistoryUsage> {
  requireDesktop();
  return invoke<HistoryUsage>("history_db_usage", { room: room ?? null });
}

export async function historyDbTrim(
  maxBytes: number,
  retentionDays: number,
): Promise<HistoryTrimResult> {
  requireDesktop();
  return invoke<HistoryTrimResult>("history_db_trim", { maxBytes, retentionDays });
}

export async function historyDbClear(room?: string | null): Promise<number> {
  requireDesktop();
  return invoke<number>("history_db_clear", { room: room ?? null });
}

export type HistoryPin = {
  messageId: string;
  at: number;
  pinnedAt: number;
  userId: string;
  authorName: string;
  text: string;
  attachmentName: string | null;
  attachmentMime: string | null;
};

export async function historyDbPin(room: string, pin: HistoryPin): Promise<void> {
  requireDesktop();
  await invoke("history_db_pin", { room, pin });
}

export async function historyDbUnpin(room: string, messageId: string): Promise<number> {
  requireDesktop();
  return invoke<number>("history_db_unpin", { room, messageId });
}

export async function historyDbPins(room: string): Promise<HistoryPin[]> {
  requireDesktop();
  return invoke<HistoryPin[]>("history_db_pins", { room });
}

export async function historyDbPinCount(room: string): Promise<number> {
  requireDesktop();
  return invoke<number>("history_db_pin_count", { room });
}

export async function historyDbMigrate(): Promise<HistoryMigration> {
  requireDesktop();
  return invoke<HistoryMigration>("history_db_migrate");
}
