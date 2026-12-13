/**
 * Image attachments for ephemeral chat. Files are validated and normalized
 * locally; only the metadata travels in the chat message, the bytes travel in
 * a separate binary action.
 */

export const ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024;
export const ATTACHMENT_MAX_PIXELS = 40_000_000;
export const ATTACHMENT_MAX_DIMENSION = 1920;
export const ATTACHMENT_MAX_NAME = 120;

export type AttachmentMime = "image/png" | "image/jpeg" | "image/webp" | "image/gif";

export type AttachmentMeta = {
  name: string;
  mime: AttachmentMime;
  size: number;
  width: number;
  height: number;
  sha256: string;
};

export type PreparedAttachment = {
  meta: AttachmentMeta;
  bytes: Uint8Array;
  previewUrl: string;
};

export type AttachmentErrorCode =
  "too-large" | "bad-type" | "too-many-pixels" | "decode" | "unsupported";

export class AttachmentError extends Error {
  readonly code: AttachmentErrorCode;

  constructor(code: AttachmentErrorCode, message?: string) {
    super(message ?? code);
    this.name = "AttachmentError";
    this.code = code;
  }
}

const SUPPORTED_MIMES = new Set<string>(["image/png", "image/jpeg", "image/webp", "image/gif"]);

const CONTROL = /[\u0000-\u001f\u007f-\u009f]/g;

export function isSupportedMime(value: unknown): value is AttachmentMime {
  return typeof value === "string" && SUPPORTED_MIMES.has(value);
}

export function sniffImageMime(bytes: Uint8Array): AttachmentMime | null {
  const b = bytes;
  if (
    b.length >= 8 &&
    b[0] === 0x89 &&
    b[1] === 0x50 &&
    b[2] === 0x4e &&
    b[3] === 0x47 &&
    b[4] === 0x0d &&
    b[5] === 0x0a &&
    b[6] === 0x1a &&
    b[7] === 0x0a
  ) {
    return "image/png";
  }
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    return "image/jpeg";
  }
  if (b.length >= 6) {
    const gif = new TextDecoder("ascii").decode(b.subarray(0, 6));
    if (gif === "GIF87a" || gif === "GIF89a") return "image/gif";
  }
  if (b.length >= 12) {
    const riff = new TextDecoder("ascii").decode(b.subarray(0, 4));
    const webp = new TextDecoder("ascii").decode(b.subarray(8, 12));
    if (riff === "RIFF" && webp === "WEBP") return "image/webp";
  }
  return null;
}

function u16be(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] << 8) | bytes[offset + 1];
}

function u16le(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function u32be(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  );
}

function u24le(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16);
}

/**
 * Reads dimensions from headers before any decode. This blocks decompression
 * bombs for the common formats without letting the decoder allocate pixels.
 */
export function probeImageSize(
  bytes: Uint8Array,
  mime: AttachmentMime,
): { width: number; height: number } | null {
  if (mime === "image/png") {
    if (bytes.length < 24 || bytes[12] !== 0x49 || bytes[13] !== 0x48) return null;
    const width = u32be(bytes, 16);
    const height = u32be(bytes, 20);
    return width > 0 && height > 0 ? { width, height } : null;
  }
  if (mime === "image/gif") {
    if (bytes.length < 10) return null;
    const width = u16le(bytes, 6);
    const height = u16le(bytes, 8);
    return width > 0 && height > 0 ? { width, height } : null;
  }
  if (mime === "image/webp") {
    if (bytes.length < 30) return null;
    const chunk = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
    if (chunk === "VP8X") {
      return { width: 1 + u24le(bytes, 24), height: 1 + u24le(bytes, 27) };
    }
    if (chunk === "VP8L" && bytes[20] === 0x2f) {
      const bits = bytes[21] | (bytes[22] << 8) | (bytes[23] << 16) | (bytes[24] << 24);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    return null;
  }
  if (mime === "image/jpeg") {
    let offset = 2;
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      let marker = bytes[offset + 1];
      while (marker === 0xff && offset + 2 < bytes.length) {
        offset += 1;
        marker = bytes[offset + 1];
      }
      if (marker === 0xd8 || marker === 0xd9) break;
      const length = u16be(bytes, offset + 2);
      if (length < 2) break;
      const isFrame =
        marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
      if (isFrame) {
        const height = u16be(bytes, offset + 5);
        const width = u16be(bytes, offset + 7);
        return width > 0 && height > 0 ? { width, height } : null;
      }
      offset += 2 + length;
    }
  }
  return null;
}

export function sanitizeAttachmentName(value: string, fallback = "image"): string {
  const cleaned = value
    .replace(/^.*[\\/]/, "")
    .replace(CONTROL, "")
    .replace(/\s+/g, " ")
    .trim();
  const chars = Array.from(cleaned || fallback);
  return chars.length <= ATTACHMENT_MAX_NAME
    ? chars.join("")
    : chars.slice(0, ATTACHMENT_MAX_NAME).join("");
}

export function isValidAttachmentMeta(value: unknown): value is AttachmentMeta {
  if (!value || typeof value !== "object") return false;
  const meta = value as Partial<AttachmentMeta>;
  if (typeof meta.name !== "string" || meta.name.length === 0) return false;
  if (Array.from(meta.name).length > ATTACHMENT_MAX_NAME) return false;
  if (!isSupportedMime(meta.mime)) return false;
  if (
    typeof meta.size !== "number" ||
    !Number.isInteger(meta.size) ||
    meta.size < 1 ||
    meta.size > ATTACHMENT_MAX_BYTES
  ) {
    return false;
  }
  if (
    typeof meta.width !== "number" ||
    !Number.isInteger(meta.width) ||
    meta.width < 1 ||
    meta.width > ATTACHMENT_MAX_DIMENSION * 4
  ) {
    return false;
  }
  if (
    typeof meta.height !== "number" ||
    !Number.isInteger(meta.height) ||
    meta.height < 1 ||
    meta.height > ATTACHMENT_MAX_DIMENSION * 4
  ) {
    return false;
  }
  if (meta.width * meta.height > ATTACHMENT_MAX_PIXELS) return false;
  return typeof meta.sha256 === "string" && /^[a-f0-9]{64}$/.test(meta.sha256);
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest("SHA-256", copy);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function bitmapSize(bitmap: ImageBitmap): { width: number; height: number } {
  return { width: bitmap.width, height: bitmap.height };
}

async function decodeBitmap(blob: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(blob, { imageOrientation: "from-image" });
  } catch {
    throw new AttachmentError("decode");
  }
}

async function encodeStatic(
  bitmap: ImageBitmap,
): Promise<{ bytes: Uint8Array; width: number; height: number }> {
  const scale = Math.min(1, ATTACHMENT_MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new AttachmentError("decode");
  context.drawImage(bitmap, 0, 0, width, height);

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, "image/webp", 0.85);
  });
  if (!blob) throw new AttachmentError("decode");
  return { bytes: new Uint8Array(await blob.arrayBuffer()), width, height };
}

/** Validates, strips metadata and resizes static images; GIF bytes stay intact. */
export async function prepareAttachment(file: File): Promise<PreparedAttachment> {
  if (!file.size || file.size > ATTACHMENT_MAX_BYTES) {
    throw new AttachmentError("too-large");
  }
  const original = new Uint8Array(await file.arrayBuffer());
  const sniffed = sniffImageMime(original);
  if (!sniffed) throw new AttachmentError("bad-type");

  const probed = probeImageSize(original, sniffed);
  if (probed && probed.width * probed.height > ATTACHMENT_MAX_PIXELS) {
    throw new AttachmentError("too-many-pixels");
  }

  const sourceBlob = new Blob([original], { type: sniffed });
  const bitmap = await decodeBitmap(sourceBlob);
  try {
    const sourceSize = bitmapSize(bitmap);
    if (sourceSize.width * sourceSize.height > ATTACHMENT_MAX_PIXELS) {
      throw new AttachmentError("too-many-pixels");
    }

    const isGif = sniffed === "image/gif";
    const encoded = isGif
      ? { bytes: original, width: sourceSize.width, height: sourceSize.height }
      : await encodeStatic(bitmap);

    // A big static image may grow after re-encoding; fall back to the original.
    const final =
      encoded.bytes.byteLength > ATTACHMENT_MAX_BYTES
        ? { bytes: original, width: sourceSize.width, height: sourceSize.height }
        : encoded;
    const mime = isGif ? "image/gif" : "image/webp";
    const sha256 = await sha256Hex(final.bytes);
    const meta: AttachmentMeta = {
      name: sanitizeAttachmentName(file.name),
      mime,
      size: final.bytes.byteLength,
      width: final.width,
      height: final.height,
      sha256,
    };
    return {
      meta,
      bytes: final.bytes,
      previewUrl: URL.createObjectURL(new Blob([new Uint8Array(final.bytes)], { type: mime })),
    };
  } finally {
    bitmap.close();
  }
}

const PACKET_MAGIC = [0x5a, 0x49, 0x4d, 0x47]; // ZIMG
const PACKET_VERSION = 1;
const PACKET_HEADER = 7;
const MAX_ID_BYTES = 128;
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

/** Binary action payload: magic, version, uint16 id length, id, image bytes. */
export function encodeAttachmentPacket(id: string, bytes: Uint8Array): Uint8Array {
  const idBytes = textEncoder.encode(id);
  if (idBytes.byteLength < 1 || idBytes.byteLength > MAX_ID_BYTES) {
    throw new AttachmentError("unsupported");
  }
  const packet = new Uint8Array(PACKET_HEADER + idBytes.byteLength + bytes.byteLength);
  packet.set(PACKET_MAGIC, 0);
  packet[4] = PACKET_VERSION;
  packet[5] = idBytes.byteLength >> 8;
  packet[6] = idBytes.byteLength & 0xff;
  packet.set(idBytes, PACKET_HEADER);
  packet.set(bytes, PACKET_HEADER + idBytes.byteLength);
  return packet;
}

export function decodeAttachmentPacket(
  value: Uint8Array | ArrayBuffer,
): { id: string; bytes: Uint8Array } | null {
  const bytes = value instanceof Uint8Array ? value : new Uint8Array(value);
  if (bytes.byteLength < PACKET_HEADER) return null;
  if (PACKET_MAGIC.some((byte, index) => bytes[index] !== byte)) return null;
  if (bytes[4] !== PACKET_VERSION) return null;
  const idLength = (bytes[5] << 8) | bytes[6];
  if (idLength < 1 || idLength > MAX_ID_BYTES) return null;
  if (bytes.byteLength <= PACKET_HEADER + idLength) return null;
  const id = textDecoder.decode(bytes.subarray(PACKET_HEADER, PACKET_HEADER + idLength));
  if (!id) return null;
  return { id, bytes: bytes.subarray(PACKET_HEADER + idLength) };
}
