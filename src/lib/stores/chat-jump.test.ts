import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createChatStore } from "./chat.svelte";
import { settings } from "./settings.svelte";
import { ru } from "../i18n/ru";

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

function recentAt(index: number): number {
  return Date.now() - 60_000 + index;
}

function historyLines(count: number): string {
  return Array.from({ length: count }, (_, index) =>
    JSON.stringify({
      id: `m${index}`,
      at: recentAt(index),
      text: `message ${index}`,
      userId: "u2",
      name: "Аня",
    }),
  ).join("\n");
}

beforeEach(() => {
  vi.stubGlobal("localStorage", memoryStorage());
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  settings.values.history.enabled = true;
});

describe("chat store jump", () => {
  it("highlights an already loaded message and clears the highlight after 2s", async () => {
    vi.useFakeTimers();
    const store = createChatStore();
    await store.setHistoryContext("room-a", "me");
    const message = store.receive({ id: "live-1", at: Date.now(), text: "Привет" }, "u2", "me");
    expect(message).not.toBeNull();

    expect(await store.jumpToMessage("live-1")).toBe(true);
    expect(store.highlightedId).toBe("live-1");
    expect(store.jumpError).toBeNull();

    vi.advanceTimersByTime(1_999);
    expect(store.highlightedId).toBe("live-1");
    vi.advanceTimersByTime(1);
    expect(store.highlightedId).toBeNull();
  });

  it("loads a context window around an old message and can return to the latest page", async () => {
    localStorage.setItem("zhako-history-v1:room-b", historyLines(250));
    const store = createChatStore();
    await store.setHistoryContext("room-b", "me");
    expect(store.messages).toHaveLength(200);
    expect(store.messages[0]?.id).toBe("m50");
    expect(store.historyHasMore).toBe(true);
    expect(store.historyHasNewer).toBe(false);

    expect(await store.jumpToMessage("m0")).toBe(true);
    expect(store.highlightedId).toBe("m0");
    expect(store.messages).toHaveLength(101);
    expect(store.messages[0]?.id).toBe("m0");
    expect(store.messages[100]?.id).toBe("m100");
    expect(store.messages.every((message) => message.historical)).toBe(true);
    expect(store.historyHasMore).toBe(false);
    expect(store.historyHasNewer).toBe(true);

    await store.loadNewer();
    expect(store.historyHasNewer).toBe(false);
    expect(store.historyHasMore).toBe(true);
    expect(store.messages).toHaveLength(200);
    expect(store.messages[0]?.id).toBe("m50");
    expect(store.messages[199]?.id).toBe("m249");
  });

  it("keeps live messages when jumping and reports when a message is gone", async () => {
    localStorage.setItem("zhako-history-v1:room-c", historyLines(250));
    const store = createChatStore();
    await store.setHistoryContext("room-c", "me");
    const live = store.receive(
      { id: "live-2", at: Date.now() + 1_000, text: "Сейчас" },
      "me",
      "me",
    );
    expect(live).not.toBeNull();

    expect(await store.jumpToMessage("m10")).toBe(true);
    expect(store.messages.map((message) => message.id)).toContain("live-2");
    expect(store.messages.at(-1)?.id).toBe("live-2");
    expect(store.messages.at(-1)?.self).toBe(true);
    expect(store.messages.at(-1)?.historical).toBe(false);

    expect(await store.jumpToMessage("missing")).toBe(false);
    expect(store.jumpError).toBe(ru.chat.messageUnavailable);
    store.clearJumpError();
    expect(store.jumpError).toBeNull();
  });

  it("searches only the current session while history is disabled", async () => {
    settings.values.history.enabled = false;
    localStorage.setItem("zhako-history-v1:room-d", historyLines(5));
    const store = createChatStore();
    await store.setHistoryContext("room-d", "me");
    expect(store.messages).toHaveLength(0);

    store.receive({ id: "live-3", at: Date.now(), text: "Текущее" }, "u2", "me");
    expect(await store.jumpToMessage("live-3")).toBe(true);
    expect(store.highlightedId).toBe("live-3");

    expect(await store.jumpToMessage("m0")).toBe(false);
    expect(store.jumpError).toBe(ru.chat.messageUnavailable);
  });

  it("ignores a jump that finishes after reset", async () => {
    localStorage.setItem("zhako-history-v1:room-e", historyLines(250));
    const store = createChatStore();
    await store.setHistoryContext("room-e", "me");

    const pending = store.jumpToMessage("m0");
    store.reset();
    expect(await pending).toBe(false);
    expect(store.messages).toHaveLength(0);
    expect(store.highlightedId).toBeNull();
    expect(store.jumpError).toBeNull();
  });
});
