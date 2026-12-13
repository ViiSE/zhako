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
  bucket: "attachments" | "avatars" | "sounds" | "user-sounds",
  name: string,
  data: Uint8Array,
): Promise<string> {
  requireDesktop();
  return invoke<string>("blob_write", { bucket, name, data: Array.from(data) });
}

export async function blobRead(
  bucket: "attachments" | "avatars" | "sounds" | "user-sounds",
  name: string,
): Promise<Uint8Array> {
  requireDesktop();
  const data = await invoke<number[]>("blob_read", { bucket, name });
  return new Uint8Array(data);
}

export async function blobDelete(
  bucket: "attachments" | "avatars" | "sounds" | "user-sounds",
  name: string,
): Promise<void> {
  requireDesktop();
  await invoke("blob_delete", { bucket, name });
}

export async function blobList(
  bucket: "attachments" | "avatars" | "sounds" | "user-sounds",
): Promise<string[]> {
  requireDesktop();
  return invoke<string[]>("blob_list", { bucket });
}

export async function soundRead(name: string): Promise<Uint8Array> {
  requireDesktop();
  const data = await invoke<number[]>("sound_read", { name });
  return new Uint8Array(data);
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
