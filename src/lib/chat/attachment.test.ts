import { describe, expect, it } from "vitest";
import {
  ATTACHMENT_MAX_BYTES,
  decodeAttachmentPacket,
  encodeAttachmentPacket,
  isValidAttachmentMeta,
  probeImageSize,
  sanitizeAttachmentName,
  sniffImageMime,
  type AttachmentMeta,
} from "./attachment";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
const GIF = new TextEncoder().encode("GIF89a....");
const WEBP = new Uint8Array([
  ...new TextEncoder().encode("RIFF"),
  0,
  0,
  0,
  0,
  ...new TextEncoder().encode("WEBP"),
]);

const meta: AttachmentMeta = {
  name: "photo.png",
  mime: "image/png",
  size: 123,
  width: 640,
  height: 480,
  sha256: "a".repeat(64),
};

describe("image sniffing", () => {
  it("recognizes png, jpeg, gif and webp", () => {
    expect(sniffImageMime(PNG)).toBe("image/png");
    expect(sniffImageMime(JPEG)).toBe("image/jpeg");
    expect(sniffImageMime(GIF)).toBe("image/gif");
    expect(sniffImageMime(WEBP)).toBe("image/webp");
  });

  it("rejects svg and unknown bytes", () => {
    expect(sniffImageMime(new TextEncoder().encode("<svg></svg>"))).toBeNull();
    expect(sniffImageMime(new Uint8Array([1, 2, 3]))).toBeNull();
  });
});

describe("attachment packet", () => {
  it("round-trips the message id and bytes", () => {
    const payload = new Uint8Array([1, 2, 3, 4, 5]);
    const packet = encodeAttachmentPacket("message-1", payload);
    const decoded = decodeAttachmentPacket(packet);
    expect(decoded?.id).toBe("message-1");
    expect(decoded && Array.from(decoded.bytes)).toEqual([1, 2, 3, 4, 5]);
  });

  it("rejects corrupt or truncated packets", () => {
    expect(decodeAttachmentPacket(new Uint8Array([1, 2, 3]))).toBeNull();
    const packet = encodeAttachmentPacket("id", new Uint8Array([9]));
    const badMagic = packet.slice();
    badMagic[0] = 0;
    expect(decodeAttachmentPacket(badMagic)).toBeNull();
    expect(decodeAttachmentPacket(packet.slice(0, 6))).toBeNull();
  });
});

describe("attachment metadata", () => {
  it("accepts a valid descriptor", () => {
    expect(isValidAttachmentMeta(meta)).toBe(true);
  });

  it("rejects oversized files, unsupported mime, bad dimensions and hash", () => {
    expect(isValidAttachmentMeta({ ...meta, size: ATTACHMENT_MAX_BYTES + 1 })).toBe(false);
    expect(isValidAttachmentMeta({ ...meta, mime: "image/svg+xml" })).toBe(false);
    expect(isValidAttachmentMeta({ ...meta, width: 0 })).toBe(false);
    expect(isValidAttachmentMeta({ ...meta, sha256: "nope" })).toBe(false);
  });
});

describe("attachment name", () => {
  it("strips directories and control characters", () => {
    expect(sanitizeAttachmentName("C:\\photos\\cat.png")).toBe("cat.png");
    expect(sanitizeAttachmentName("line\nbreak.png")).toBe("linebreak.png");
  });
});

describe("image header probing", () => {
  it("reads png dimensions without decoding", () => {
    const png = new Uint8Array(24);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    png[12] = 0x49;
    png[13] = 0x48;
    const view = new DataView(png.buffer);
    view.setUint32(16, 640);
    view.setUint32(20, 480);
    expect(probeImageSize(png, "image/png")).toEqual({ width: 640, height: 480 });
  });

  it("reads gif and jpeg dimensions", () => {
    const gif = new Uint8Array(10);
    gif.set(new TextEncoder().encode("GIF89a"));
    gif[6] = 0x40;
    gif[7] = 0x01;
    gif[8] = 0xc8;
    expect(probeImageSize(gif, "image/gif")).toEqual({ width: 320, height: 200 });

    const jpeg = new Uint8Array(16);
    jpeg.set([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x20, 0x00, 0x10]);
    expect(probeImageSize(jpeg, "image/jpeg")).toEqual({ width: 16, height: 32 });
  });
});
