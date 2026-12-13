import { blobDelete, blobRead, blobWrite, storageAvailable } from "../storage/files";
import { MAX_AVATAR_FILE_BYTES, isAvatarDataUrl, type AvatarWire } from "../rtc/avatar-wire";
import { settings } from "./settings.svelte";

const LOCAL_KEY = "zhako-avatar-v1";
const MIME = new Set(["image/webp", "image/png", "image/jpeg"]);

function bytesToDataUrl(bytes: Uint8Array, mime = "image/webp"): string {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return `data:${mime};base64,${btoa(binary)}`;
}

export async function sha256Hex(data: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export class ProfileStore {
  dataUrl = $state<string | null>(null);
  hash = $state("");
  ready = $state(false);
  error = $state<string | null>(null);

  private initPromise: Promise<void> | null = null;

  init(): Promise<void> {
    if (this.initPromise) return this.initPromise;
    this.initPromise = this.doInit().finally(() => {
      this.ready = true;
    });
    return this.initPromise;
  }

  private async doInit(): Promise<void> {
    this.error = null;
    if (!storageAvailable()) {
      const local = localStorage.getItem(LOCAL_KEY);
      if (isAvatarDataUrl(local)) this.dataUrl = local;
      this.hash = settings.values.avatar.hash;
      return;
    }
    const path = settings.values.avatar.path;
    if (!path) return;
    try {
      const bytes = await blobRead("avatars", path);
      this.dataUrl = bytesToDataUrl(bytes);
      this.hash = settings.values.avatar.hash;
    } catch {
      this.dataUrl = null;
      this.hash = "";
      this.error = "Не удалось загрузить аватарку.";
    }
  }

  async setFromBlob(blob: Blob): Promise<boolean> {
    this.error = null;
    if (blob.size <= 0 || blob.size > MAX_AVATAR_FILE_BYTES) {
      this.error = "Аватарка должна быть не больше 2 МБ.";
      return false;
    }
    const mime = blob.type || "image/webp";
    if (!MIME.has(mime)) {
      this.error = "Поддерживаются только PNG, JPEG и WebP.";
      return false;
    }
    try {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const hash = await sha256Hex(bytes.buffer);
      const dataUrl = bytesToDataUrl(bytes, mime);
      const previous = settings.values.avatar.path;
      if (storageAvailable()) {
        const path = `avatar-${hash.slice(0, 16)}.webp`;
        await blobWrite("avatars", path, bytes);
        if (previous && previous !== path) await blobDelete("avatars", previous).catch(() => {});
        await settings.update({ avatar: { path, hash } });
      } else {
        localStorage.setItem(LOCAL_KEY, dataUrl);
        await settings.update({ avatar: { path: "", hash } });
      }
      this.dataUrl = dataUrl;
      this.hash = hash;
      return true;
    } catch {
      this.error = "Не удалось сохранить аватарку.";
      return false;
    }
  }

  async remove(): Promise<void> {
    const previous = settings.values.avatar.path;
    this.dataUrl = null;
    this.hash = "";
    this.error = null;
    localStorage.removeItem(LOCAL_KEY);
    await settings.update({ avatar: { path: "", hash: "" } });
    if (previous && storageAvailable()) {
      await blobDelete("avatars", previous).catch(() => {});
    }
  }

  wire(): AvatarWire | null {
    if (!this.hash || !this.dataUrl || !isAvatarDataUrl(this.dataUrl)) return null;
    return { version: this.hash, data: this.dataUrl };
  }
}

export function createProfileStore(): ProfileStore {
  return new ProfileStore();
}

export const profile = createProfileStore();
