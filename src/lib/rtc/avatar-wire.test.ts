import { describe, expect, it } from "vitest";
import { MAX_AVATAR_WIRE_BYTES, isAvatarDataUrl, normalizeAvatarWire } from "./avatar-wire";

const VERSION = "a".repeat(64);
const DATA = `data:image/webp;base64,${"A".repeat(80)}`;

describe("avatar wire", () => {
  it("accepts a small webp payload", () => {
    expect(normalizeAvatarWire({ version: VERSION, data: DATA })).toEqual({
      version: VERSION,
      data: DATA,
    });
  });

  it("accepts the explicit clear payload", () => {
    expect(normalizeAvatarWire({ version: "", data: "" })).toEqual({ version: "", data: "" });
  });

  it("rejects non-image and svg data urls", () => {
    expect(isAvatarDataUrl("data:image/svg+xml;base64,AAAA")).toBe(false);
    expect(
      normalizeAvatarWire({ version: VERSION, data: "data:text/html;base64,AAAA" }),
    ).toBeNull();
  });

  it("rejects an invalid version", () => {
    expect(normalizeAvatarWire({ version: "nope", data: DATA })).toBeNull();
  });

  it("rejects oversized payloads", () => {
    const huge = `data:image/webp;base64,${"A".repeat(MAX_AVATAR_WIRE_BYTES)}`;
    expect(normalizeAvatarWire({ version: VERSION, data: huge })).toBeNull();
  });
});
