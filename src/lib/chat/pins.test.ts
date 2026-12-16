import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  loadPinnedMessages,
  normalizePinnedMessage,
  normalizePinnedMessages,
  PinError,
  pinCount,
  pinMessage,
  PINS_MAX_PER_ROOM,
  unpinMessage,
  type PinnedMessage,
} from "./pins";

function createStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => Array.from(data.keys())[index] ?? null,
    removeItem: (key) => {
      data.delete(key);
    },
    setItem: (key, value) => {
      data.set(key, String(value));
    },
  };
}

function validPin(overrides: Partial<PinnedMessage> = {}): PinnedMessage {
  return {
    messageId: "message-1",
    at: 100,
    pinnedAt: 200,
    userId: "user-1",
    authorName: "Аня",
    text: "Привет",
    attachmentName: null,
    attachmentMime: null,
    ...overrides,
  };
}

beforeEach(() => {
  vi.stubGlobal("localStorage", createStorage());
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("normalizePinnedMessage", () => {
  it("normalizes trims and keeps valid attachments", () => {
    const normalized = normalizePinnedMessage({
      ...validPin(),
      authorName: "  Аня 🦜  ",
      attachmentName: "  фото.png  ",
      attachmentMime: " image/png ",
      text: "Строка 1\nСтрока 2",
    });
    expect(normalized).toMatchObject({
      authorName: "Аня 🦜",
      attachmentName: "фото.png",
      attachmentMime: "image/png",
      text: "Строка 1\nСтрока 2",
    });
  });

  it("accepts attachment-only messages and 1000 code points", () => {
    expect(
      normalizePinnedMessage({
        ...validPin({ text: "   ", attachmentName: "image.png", attachmentMime: "image/png" }),
      }),
    ).not.toBeNull();
    expect(normalizePinnedMessage(validPin({ text: "🦜".repeat(1000) }))).not.toBeNull();
    expect(normalizePinnedMessage(validPin({ text: "🦜".repeat(1001) }))).toBeNull();
  });

  it("rejects invalid ids, limits and empty snapshots", () => {
    expect(normalizePinnedMessage(null)).toBeNull();
    expect(normalizePinnedMessage([])).toBeNull();
    expect(normalizePinnedMessage(validPin({ messageId: "bad id" }))).toBeNull();
    expect(normalizePinnedMessage(validPin({ messageId: "bad\nid" }))).toBeNull();
    expect(normalizePinnedMessage(validPin({ messageId: "x".repeat(129) }))).toBeNull();
    expect(normalizePinnedMessage(validPin({ at: 0 }))).toBeNull();
    expect(normalizePinnedMessage(validPin({ pinnedAt: -1 }))).toBeNull();
    expect(normalizePinnedMessage(validPin({ authorName: "   " }))).toBeNull();
    expect(normalizePinnedMessage(validPin({ authorName: "a".repeat(65) }))).toBeNull();
    expect(normalizePinnedMessage(validPin({ text: "  " }))).toBeNull();
    expect(normalizePinnedMessage(validPin({ text: "bad\0text" }))).toBeNull();
    expect(normalizePinnedMessage(validPin({ attachmentName: "   " }))).toBeNull();
    expect(normalizePinnedMessage(validPin({ attachmentName: "a".repeat(256) }))).toBeNull();
    expect(normalizePinnedMessage(validPin({ attachmentMime: "a".repeat(101) }))).toBeNull();
  });

  it("keeps special characters in ids and ids do not become paths", () => {
    const pin = validPin({
      messageId: '../weird:"id\\{}[]',
      userId: 'user/.."\\',
      authorName: "Аня 🦜",
      attachmentName: 'фото "1".PNG',
      attachmentMime: "image/png",
    });
    expect(normalizePinnedMessage(pin)).toEqual(pin);
  });
});

describe("normalizePinnedMessages", () => {
  it("sorts newest pins first, deduplicates and caps at 100", () => {
    const pins = Array.from({ length: PINS_MAX_PER_ROOM + 5 }, (_, index) =>
      validPin({
        messageId: `m${index}`,
        pinnedAt: 1000 + index,
        text: `message ${index}`,
      }),
    );
    const duplicate = validPin({ messageId: "m0", pinnedAt: 5000, text: "dup" });
    const normalized = normalizePinnedMessages([...pins, duplicate, null, { bad: true }]);
    expect(normalized).toHaveLength(PINS_MAX_PER_ROOM);
    expect(normalized[0].pinnedAt).toBe(1000 + PINS_MAX_PER_ROOM + 4);
    expect(normalized.some((pin) => pin.text === "dup")).toBe(false);
    expect(normalized.every((pin) => pin.pinnedAt <= 1000 + PINS_MAX_PER_ROOM + 4)).toBe(true);
  });
});

describe("pins browser fallback", () => {
  it("pins, loads newest first, is idempotent and unpins", async () => {
    const first = validPin({ messageId: "m1", pinnedAt: 100 });
    const second = validPin({ messageId: "m2", pinnedAt: 300, text: "Второе" });
    expect(await pinMessage("room", first)).toEqual(first);
    expect(await pinMessage("room", second)).toEqual(second);

    const duplicate = validPin({ messageId: "m1", pinnedAt: 999, text: "Замена" });
    expect(await pinMessage("room", duplicate)).toEqual(first);
    expect(await pinCount("room")).toBe(2);
    expect((await loadPinnedMessages("room")).map((pin) => pin.messageId)).toEqual(["m2", "m1"]);

    expect(await unpinMessage("room", "m1")).toBe(1);
    expect(await unpinMessage("room", "m1")).toBe(0);
    expect(await loadPinnedMessages("room")).toEqual([second]);
    expect(await loadPinnedMessages("other-room")).toEqual([]);
  });

  it("isolates rooms and recovers from corrupt localStorage", async () => {
    localStorage.setItem("zhako-pins-v1:room", "{not-json");
    expect(await loadPinnedMessages("room")).toEqual([]);
    expect(await pinCount("room")).toBe(0);

    const pin = validPin();
    await pinMessage("room", pin);
    await pinMessage("other-room", validPin({ messageId: "m2" }));
    localStorage.setItem(
      "zhako-pins-v1:room",
      JSON.stringify([pin, null, { ...pin, text: "   " }, pin]),
    );
    expect(await loadPinnedMessages("room")).toEqual([pin]);
    expect(await loadPinnedMessages("other-room")).toHaveLength(1);
  });

  it("enforces the per-room limit for new pins only", async () => {
    for (let index = 0; index < PINS_MAX_PER_ROOM; index += 1) {
      await pinMessage(
        "room",
        validPin({ messageId: `m${index}`, pinnedAt: 100 + index, text: `text ${index}` }),
      );
    }
    await expect(pinMessage("room", validPin({ messageId: "overflow" }))).rejects.toMatchObject({
      name: "PinError",
      code: "limit",
    });
    expect(
      (await pinMessage("room", validPin({ messageId: "m0", pinnedAt: 9999, text: "dup" })))
        .pinnedAt,
    ).toBe(100);
    await expect(
      pinMessage("other-room", validPin({ messageId: "overflow" })),
    ).resolves.toBeTruthy();
  });

  it("rejects invalid snapshots and id without touching storage", async () => {
    await expect(pinMessage("room", validPin({ text: "  " }))).rejects.toBeInstanceOf(PinError);
    await expect(unpinMessage("room", "bad id")).rejects.toMatchObject({ code: "invalid" });
    expect(await loadPinnedMessages("room")).toEqual([]);
  });

  it("maps localStorage write failures to storage errors", async () => {
    vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new Error("quota exceeded");
    });
    await expect(pinMessage("room", validPin())).rejects.toMatchObject({
      name: "PinError",
      code: "storage",
    });
  });
});
