import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createChatStore } from "./chat.svelte";
import { settings } from "./settings.svelte";
import { selfNameFor } from "../rtc/name";
import type { ChatMessage } from "../rtc/chat";
import type { AttachmentMeta } from "../chat/attachment";

function memoryStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => Array.from(values.keys())[index] ?? null,
    removeItem: (key) => {
      values.delete(key);
    },
    setItem: (key, value) => {
      values.set(key, String(value));
    },
  };
}

const meta: AttachmentMeta = {
  name: "photo.png",
  mime: "image/png",
  size: 4,
  width: 1,
  height: 1,
  sha256: "a".repeat(64),
};

beforeEach(() => {
  vi.stubGlobal("localStorage", memoryStorage());
});

afterEach(() => {
  vi.unstubAllGlobals();
  settings.values.history.enabled = true;
  settings.values.displayName = "";
});

describe("chat store pins", () => {
  it("pins a message snapshot, persists it per room and unpins", async () => {
    const store = createChatStore();
    await store.setHistoryContext("room-a", "me");
    await store.loadPins();
    const message = store.receive({ id: "m1", at: 1_000, text: "  Привет  " }, "u2", "me");
    expect(message).not.toBeNull();

    expect(store.isPinned("m1")).toBe(false);
    expect(await store.pinMessage(message!)).toBe(true);
    expect(store.isPinned("m1")).toBe(true);
    expect(store.pins).toHaveLength(1);
    expect(store.pins[0]).toMatchObject({
      messageId: "m1",
      at: 1_000,
      userId: "u2",
      authorName: message!.name,
      text: "Привет",
      attachmentName: null,
      attachmentMime: null,
    });
    expect(store.pins[0]?.pinnedAt).toBeGreaterThan(0);

    const reloaded = createChatStore();
    await reloaded.setHistoryContext("room-a", "me");
    await reloaded.loadPins();
    expect(reloaded.pins.map((pin) => pin.messageId)).toEqual(["m1"]);

    const otherRoom = createChatStore();
    await otherRoom.setHistoryContext("room-b", "me");
    await otherRoom.loadPins();
    expect(otherRoom.pins).toEqual([]);

    expect(await reloaded.togglePin(message!)).toBe(true);
    expect(reloaded.isPinned("m1")).toBe(false);
    expect(reloaded.pins).toEqual([]);

    const afterUnpin = createChatStore();
    await afterUnpin.setHistoryContext("room-a", "me");
    await afterUnpin.loadPins();
    expect(afterUnpin.pins).toEqual([]);
  });

  it("uses the self display name and keeps attachment metadata in the snapshot", async () => {
    settings.values.displayName = "Аня";
    const store = createChatStore();
    await store.setHistoryContext("room-self", "me");
    const message = store.send("", "me", {
      meta,
      previewUrl: "blob:preview",
      bytes: new Uint8Array([1, 2, 3, 4]),
    });
    expect(message).not.toBeNull();

    const sent = store.messages.find((item) => item.id === message!.id)!;
    expect(await store.pinMessage(sent)).toBe(true);
    expect(store.pins[0]).toMatchObject({
      authorName: selfNameFor("Аня").name,
      text: "",
      attachmentName: "photo.png",
      attachmentMime: "image/png",
    });
  });

  it("pins and loads snapshots while history is disabled", async () => {
    settings.values.history.enabled = false;
    const store = createChatStore();
    await store.setHistoryContext("room-no-history", "me");
    const message = store.receive({ id: "m2", at: 2_000, text: "Без истории" }, "u2", "me");
    expect(message).not.toBeNull();

    expect(await store.pinMessage(message!)).toBe(true);
    expect(store.pins).toHaveLength(1);
    expect(localStorage.getItem("zhako-history-v1:room-no-history")).toBeNull();

    const reloaded = createChatStore();
    await reloaded.setHistoryContext("room-no-history", "me");
    await reloaded.loadPins();
    expect(reloaded.pins.map((pin) => pin.text)).toEqual(["Без истории"]);
  });

  it("rejects an empty snapshot and clears pins in memory on reset without deleting storage", async () => {
    const store = createChatStore();
    await store.setHistoryContext("room-reset", "me");
    const empty: ChatMessage = {
      id: "empty",
      at: 3_000,
      text: "",
      userId: "u2",
      self: false,
      name: "Гость",
    };
    expect(await store.pinMessage(empty)).toBe(false);
    expect(store.pinError).not.toBeNull();
    store.clearPinError();
    expect(store.pinError).toBeNull();

    const message = store.receive({ id: "m3", at: 3_000, text: "Останется" }, "u2", "me")!;
    expect(await store.pinMessage(message)).toBe(true);
    store.pinsOpen = true;
    store.reset();
    expect(store.pins).toEqual([]);
    expect(store.pinsOpen).toBe(false);
    expect(store.pinError).toBeNull();

    await store.setHistoryContext("room-reset", "me");
    await store.loadPins();
    expect(store.pins.map((pin) => pin.messageId)).toEqual(["m3"]);
  });
});
