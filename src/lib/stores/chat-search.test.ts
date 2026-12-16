import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createChatStore } from "./chat.svelte";
import { settings } from "./settings.svelte";
import { ru } from "../i18n/ru";
import { SEARCH_DEBOUNCE_MS } from "../chat/search";
import type { HistoryRecord } from "../chat/history";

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

function attachment(name: string): NonNullable<HistoryRecord["attachment"]> {
  return {
    name,
    mime: "image/png",
    size: 10,
    width: 1,
    height: 1,
    sha256: "a".repeat(64),
  };
}

function historyLines(records: HistoryRecord[]): string {
  return records.map((record) => JSON.stringify(record)).join("\n");
}

function at(offset: number): number {
  return Date.now() - 60_000 + offset;
}

beforeEach(() => {
  vi.stubGlobal("localStorage", memoryStorage());
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  settings.values.history.enabled = true;
  settings.values.displayName = "";
});

describe("chat store search", () => {
  it("searches text, author and attachment names with a debounce", async () => {
    vi.useFakeTimers();
    const lines = historyLines([
      { id: "m0", at: at(0), text: "Привет из архива", userId: "u2", name: "Аня" },
      {
        id: "m1",
        at: at(1000),
        text: "hello",
        userId: "u3",
        name: "Борис",
        attachment: attachment("Фото.PNG"),
      },
      { id: "m2", at: at(2000), text: "обычное", userId: "u2", name: "Аня" },
    ]);
    localStorage.setItem("zhako-history-v1:room-a", lines);
    const store = createChatStore();
    await store.setHistoryContext("room-a", "me");
    store.openSearch();

    store.setSearchQuery("привет");
    expect(store.searchLoading).toBe(true);
    expect(store.searchResults).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS - 1);
    expect(store.searchResults).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(store.searchLoading).toBe(false);
    expect(store.searchResults.map((message) => message.id)).toEqual(["m0"]);
    expect(store.searchResults[0]?.historical).toBe(true);

    store.setSearchQuery("аня");
    await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS);
    expect(store.searchResults.map((message) => message.id)).toEqual(["m2", "m0"]);

    store.setSearchQuery("фото");
    await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS);
    expect(store.searchResults.map((message) => message.id)).toEqual(["m1"]);

    store.setSearchQuery("hello");
    await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS);
    expect(store.searchResults.map((message) => message.id)).toEqual(["m1"]);

    store.setSearchQuery("нет такого");
    await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS);
    expect(store.searchResults).toHaveLength(0);
    expect(store.searchHasMore).toBe(false);
  });

  it("ignores stale debounced queries and clears incomplete queries", async () => {
    vi.useFakeTimers();
    const lines = historyLines([
      { id: "m0", at: at(0), text: "Привет", userId: "u2", name: "Аня" },
      { id: "m1", at: at(1000), text: "Привет ещё раз", userId: "u2", name: "Аня" },
    ]);
    localStorage.setItem("zhako-history-v1:room-b", lines);
    const store = createChatStore();
    await store.setHistoryContext("room-b", "me");
    store.openSearch();

    store.setSearchQuery("при");
    store.setSearchQuery("привет ещё");
    await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS);
    expect(store.searchResults.map((message) => message.id)).toEqual(["m1"]);

    store.setSearchQuery("п");
    expect(store.searchLoading).toBe(false);
    expect(store.searchResults).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS);
    expect(store.searchResults).toHaveLength(0);
  });

  it("paginates results with loadMoreSearchResults and deduplicates", async () => {
    const records: HistoryRecord[] = Array.from({ length: 60 }, (_, index) => ({
      id: `p${index}`,
      at: at(index * 10),
      text: `поиск ${index}`,
      userId: "u2",
      name: "Аня",
    }));
    localStorage.setItem("zhako-history-v1:room-c", historyLines(records));
    const store = createChatStore();
    await store.setHistoryContext("room-c", "me");
    store.openSearch();
    store.setSearchQuery("поиск");
    await store.runSearch();
    expect(store.searchResults).toHaveLength(50);
    expect(store.searchResults[0]?.id).toBe("p59");
    expect(store.searchHasMore).toBe(true);

    await store.loadMoreSearchResults();
    expect(store.searchResults).toHaveLength(60);
    expect(new Set(store.searchResults.map((message) => message.id)).size).toBe(60);
    expect(store.searchResults.at(-1)?.id).toBe("p0");
    expect(store.searchHasMore).toBe(false);
    expect(store.searchLoadingMore).toBe(false);
  });

  it("searches only the current session when history is disabled", async () => {
    settings.values.history.enabled = false;
    settings.values.displayName = "Аня";
    localStorage.setItem(
      "zhako-history-v1:room-d",
      historyLines([{ id: "old", at: at(0), text: "Старое яблоко", userId: "u2", name: "Аня" }]),
    );
    const store = createChatStore();
    await store.setHistoryContext("room-d", "me");
    store.receive({ id: "live-1", at: at(1000), text: "Текущее яблоко" }, "u2", "me");
    store.receive({ id: "live-2", at: at(2000), text: "Текущая груша" }, "u3", "me");
    store.send("Моё сообщение", "me");
    store.openSearch();
    store.setSearchQuery("яблоко");
    await store.runSearch();
    expect(store.searchResults.map((message) => message.id)).toEqual(["live-1"]);
    expect(store.searchResults[0]?.historical).toBe(false);

    store.setSearchQuery("аня");
    await store.runSearch();
    expect(store.searchResults).toHaveLength(1);
    expect(store.searchResults[0]?.text).toBe("Моё сообщение");
    expect(store.searchResults[0]?.self).toBe(true);

    store.setSearchQuery("старое");
    await store.runSearch();
    expect(store.searchResults).toHaveLength(0);
  });

  it("jumps from an old search result, reports errors and resets on close", async () => {
    localStorage.setItem(
      "zhako-history-v1:room-e",
      historyLines([
        { id: "m0", at: at(0), text: "Самое старое совпадение", userId: "u2", name: "Аня" },
        { id: "m1", at: at(1000), text: "свежее", userId: "u2", name: "Аня" },
      ]),
    );
    const store = createChatStore();
    await store.setHistoryContext("room-e", "me");
    store.openSearch();
    store.setSearchQuery("совпадение");
    await store.runSearch();
    expect(store.searchResults.map((message) => message.id)).toEqual(["m0"]);

    expect(await store.jumpToMessage("m0")).toBe(true);
    expect(store.highlightedId).toBe("m0");
    store.closeSearch();
    expect(store.searchOpen).toBe(false);
    expect(store.searchQuery).toBe("");
    expect(store.searchResults).toHaveLength(0);

    store.openPanel();
    store.setSearchQuery("свежее");
    await store.runSearch();
    expect(store.searchResults.map((message) => message.id)).toEqual(["m1"]);
    vi.spyOn(localStorage, "getItem").mockImplementationOnce(() => {
      throw new Error("storage failed");
    });
    await store.runSearch();
    expect(store.searchError).toBe(ru.chat.searchFailed);
    expect(store.searchResults).toHaveLength(0);

    store.closePanel();
    expect(store.searchOpen).toBe(false);
    expect(store.searchQuery).toBe("");
  });
});
